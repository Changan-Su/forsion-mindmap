// The outline is rendered with React's server renderer here so the assertions
// exercise the component output. Event tests call the same handler used by the
// rendered treeitems, which keeps keyboard and focus behavior executable without
// adding a browser DOM dependency to the plugin's small test package.
// @ts-expect-error Vitest's Node runtime provides this module without Node typings.
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { clampOutlineActiveIndex, handleOutlineKeyDown, MindmapOutline, outlineRowIdentity, type OutlineKeyEvent, type OutlineRow } from '../src/MindmapOutline'

const canvas = readFileSync(new URL('../src/MindmapCanvas.tsx', import.meta.url), 'utf8')
const rows: OutlineRow[] = [
  { id: 'root', depth: 0, label: 'Root', kids: 1, collapsed: false, kind: 'node' },
  { id: 'child', depth: 1, label: 'Child', kids: 0, collapsed: false, kind: 'node' },
]

function renderOutline() {
  return renderToStaticMarkup(createElement(MindmapOutline, {
    rows,
    selected: new Set(['root']),
    onSelect: vi.fn(),
    onEdit: vi.fn(),
    onToggle: vi.fn(),
    onFocusCanvas: vi.fn(),
    onClose: vi.fn(),
  }))
}

function keyEvent(key: string): OutlineKeyEvent {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

describe('mindmap accessibility semantics', () => {
  it('renders a multiselectable tree with one roving tab stop', () => {
    const html = renderOutline()
    expect(html).toContain('role="tree"')
    expect(html).toContain('aria-multiselectable="true"')
    expect((html.match(/role="treeitem"/g) ?? []).length).toBe(2)
    expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1)
    expect((html.match(/tabindex="-1"/g) ?? []).length).toBe(1)
    expect(html).toContain('class="mmv-outline-caret" aria-hidden="true"')
  })

  it('moves focus through rows and returns focus to the canvas after folding', () => {
    const focusRow = vi.fn()
    const down = keyEvent('ArrowDown')
    handleOutlineKeyDown({
      event: down,
      row: rows[0],
      index: 0,
      rowCount: rows.length,
      onSelect: vi.fn(),
      onEdit: vi.fn(),
      onToggle: vi.fn(),
      onFocusCanvas: vi.fn(),
      focusRow,
    })
    expect(down.preventDefault).toHaveBeenCalledOnce()
    expect(focusRow).toHaveBeenCalledWith(1)

    const onToggle = vi.fn()
    const onFocusCanvas = vi.fn()
    const right = keyEvent('ArrowRight')
    handleOutlineKeyDown({
      event: right,
      row: { ...rows[0], collapsed: true },
      index: 0,
      rowCount: rows.length,
      onSelect: vi.fn(),
      onEdit: vi.fn(),
      onToggle,
      onFocusCanvas,
      focusRow: vi.fn(),
    })
    expect(onToggle).toHaveBeenCalledWith('root')
    expect(onFocusCanvas).toHaveBeenCalledOnce()
    expect(right.stopPropagation).toHaveBeenCalledOnce()
  })

  it('keeps the roving tab stop valid when rows are deleted or rebuilt', () => {
    expect(clampOutlineActiveIndex(2, 3)).toBe(2)
    expect(clampOutlineActiveIndex(2, 2)).toBe(1)
    expect(clampOutlineActiveIndex(99, 1)).toBe(0)
    expect(clampOutlineActiveIndex(-1, 2)).toBe(0)
    expect(clampOutlineActiveIndex(0, 0)).toBe(-1)
  })

  it('detects same-length row rebuilds so the new treeitem can reclaim focus', () => {
    const before = outlineRowIdentity([{ id: 'old-a' }, { id: 'old-b' }])
    const after = outlineRowIdentity([{ id: 'new-a' }, { id: 'new-b' }])
    expect(outlineRowIdentity([{ id: 'old-a' }, { id: 'old-b' }])).toBe(before)
    expect(after).not.toBe(before)
  })

  it('does not expose aria-selected on a presentational node card group', () => {
    const nodeCard = canvas.slice(canvas.indexOf('function NodeCard('))
    expect(nodeCard).toMatch(/role="group"/)
    expect(nodeCard).not.toMatch(/role="group"[\s\S]*?aria-selected=/)
  })
})
