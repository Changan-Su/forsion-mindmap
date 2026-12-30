// The outline is rendered with React's server renderer here so the assertions
// exercise the component output. Focus tests use happy-dom with ReactDOM so
// rebuilt treeitems and the browser's activeElement are exercised together.
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { clampOutlineActiveIndex, handleOutlineKeyDown, MindmapOutline, outlineRowIdentity, type OutlineKeyEvent, type OutlineRow } from '../src/MindmapOutline'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const canvas = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/MindmapCanvas.tsx'), 'utf8')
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

  it('restores focus to the rebuilt treeitem and ignores a stale RAF after navigation', async () => {
    const oldRows: OutlineRow[] = [
      { id: 'old-a', depth: 0, label: 'Old A', kids: 0, collapsed: false, kind: 'node' },
      { id: 'old-b', depth: 0, label: 'Old B', kids: 0, collapsed: false, kind: 'node' },
    ]
    const rebuiltRows: OutlineRow[] = [
      { id: 'new-a', depth: 0, label: 'New A', kids: 0, collapsed: false, kind: 'node' },
      { id: 'new-b', depth: 0, label: 'New B', kids: 0, collapsed: false, kind: 'node' },
    ]
    const rafCallbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafCallbacks.push(callback)
      return rafCallbacks.length
    })
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const props = (nextRows: OutlineRow[]) => ({
      rows: nextRows,
      selected: new Set<string>(),
      onSelect: vi.fn(),
      onEdit: vi.fn(),
      onToggle: vi.fn(),
      onFocusCanvas: vi.fn(),
      onClose: vi.fn(),
    })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(createElement(MindmapOutline, props(oldRows)))
        await Promise.resolve()
      })
      await act(async () => {
        root.render(createElement(MindmapOutline, props(rebuiltRows)))
        await Promise.resolve()
      })
      const rebuiltItems = Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"]'))
      expect(rebuiltItems.map((item) => item.dataset.rowId)).toEqual(['new-a', 'new-b'])
      expect(rebuiltItems.filter((item) => item.tabIndex === 0)).toHaveLength(1)

      await act(async () => {
        rebuiltItems[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        await Promise.resolve()
      })
      expect(rafCallbacks).toHaveLength(2)
      await act(async () => {
        rafCallbacks.splice(0).forEach((callback) => callback(0))
        await Promise.resolve()
      })
      expect(document.activeElement?.getAttribute('data-row-id')).toBe('new-b')
      const navigatedItems = Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"]'))
      expect(navigatedItems.filter((item) => item.tabIndex === 0)).toHaveLength(1)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
      vi.unstubAllGlobals()
    }
  })

  it('returns focus to the new same-index row when a rebuild has no navigation', async () => {
    const rafCallbacks: FrameRequestCallback[] = []
    const oldRows: OutlineRow[] = [
      { id: 'old-a', depth: 0, label: 'Old A', kids: 0, collapsed: false, kind: 'node' },
      { id: 'old-b', depth: 0, label: 'Old B', kids: 0, collapsed: false, kind: 'node' },
    ]
    const rebuiltRows: OutlineRow[] = [
      { id: 'new-a', depth: 0, label: 'New A', kids: 0, collapsed: false, kind: 'node' },
      { id: 'new-b', depth: 0, label: 'New B', kids: 0, collapsed: false, kind: 'node' },
    ]
    const props = (nextRows: OutlineRow[]) => ({
      rows: nextRows,
      selected: new Set<string>(),
      onSelect: vi.fn(),
      onEdit: vi.fn(),
      onToggle: vi.fn(),
      onFocusCanvas: vi.fn(),
      onClose: vi.fn(),
    })
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafCallbacks.push(callback)
      return rafCallbacks.length
    })
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(createElement(MindmapOutline, props(oldRows)))
        await Promise.resolve()
      })
      await act(async () => {
        root.render(createElement(MindmapOutline, props(rebuiltRows)))
        await Promise.resolve()
      })
      expect(rafCallbacks).toHaveLength(1)
      await act(async () => {
        rafCallbacks.splice(0).forEach((callback) => callback(0))
        await Promise.resolve()
      })
      expect(document.activeElement?.getAttribute('data-row-id')).toBe('new-a')
      const rebuiltItems = Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"]'))
      expect(rebuiltItems.filter((item) => item.tabIndex === 0)).toHaveLength(1)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
      vi.unstubAllGlobals()
    }
  })

  it('does not expose aria-selected on a presentational node card group', () => {
    const nodeCard = canvas.slice(canvas.indexOf('function NodeCard('))
    expect(nodeCard).toMatch(/role="group"/)
    expect(nodeCard).not.toMatch(/role="group"[\s\S]*?aria-selected=/)
  })
})
