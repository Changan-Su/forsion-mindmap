// 大纲侧栏:与画布**同一份数据**的另一种投影(原型分析文档 §6.8 —— 大纲和导图绝不能各存一套)。
// 这里只做导航与结构:点=选中(画布同步高亮)、双击=跳到画布里编辑、折叠开关共用同一个 `c` 位、
// 选中后 Tab/Enter/Delete 等键仍由画布的键盘层处理(焦点点完就还给画布根)。
// 文字编辑不在大纲里做:节点正文是完整的 Amadeus 块(可含嵌入/图片/数据库),塞进一行输入框只会失真。
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

export interface OutlineRow {
  id: string
  depth: number
  label: string
  kids: number
  collapsed: boolean
  kind: 'node' | 'summary'
}

export type OutlineKeyEvent = Pick<KeyboardEvent<HTMLDivElement>, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'preventDefault' | 'stopPropagation'>

/** Keep the roving tab stop valid when the outline shrinks or its rows are rebuilt. */
export function clampOutlineActiveIndex(activeIndex: number, rowCount: number): number {
  if (rowCount <= 0) return -1
  return Math.max(0, Math.min(activeIndex, rowCount - 1))
}

/** Stable row identity used to detect same-length outline rebuilds. */
export function outlineRowIdentity(rows: readonly Pick<OutlineRow, 'id'>[]): string {
  return JSON.stringify(rows.map((row) => row.id))
}

export function handleOutlineKeyDown({
  event,
  row,
  index,
  rowCount,
  onSelect,
  onEdit,
  onToggle,
  onFocusCanvas,
  focusRow,
}: {
  event: OutlineKeyEvent
  row: OutlineRow
  index: number
  rowCount: number
  onSelect: (id: string, additive: boolean) => void
  onEdit: (id: string) => void
  onToggle: (id: string) => void
  onFocusCanvas: () => void
  focusRow: (index: number) => void
}) {
  if (event.key === 'Enter') { event.preventDefault(); onEdit(row.id); return }
  if (event.key === ' ') { event.preventDefault(); onSelect(row.id, event.metaKey || event.ctrlKey || event.shiftKey); return }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    focusRow(Math.max(0, Math.min(rowCount - 1, index + (event.key === 'ArrowUp' ? -1 : 1))))
    return
  }
  if (row.kids > 0 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    const shouldToggle = event.key === 'ArrowLeft' ? !row.collapsed : row.collapsed
    if (shouldToggle) {
      event.preventDefault()
      event.stopPropagation()
      onToggle(row.id)
      onFocusCanvas()
    }
  }
}

export function MindmapOutline({
  rows,
  selected,
  onSelect,
  onEdit,
  onToggle,
  onFocusCanvas,
  onClose,
}: {
  rows: OutlineRow[]
  selected: Set<string>
  onSelect: (id: string, additive: boolean) => void
  onEdit: (id: string) => void
  onToggle: (id: string) => void
  onFocusCanvas: () => void
  onClose: () => void
}) {
  const [activeIndex, setActiveIndex] = useState(0)
  const activeIndexRef = useRef(activeIndex)
  const rowRefs = useRef<Array<HTMLDivElement | null>>([])
  const safeActiveIndex = clampOutlineActiveIndex(activeIndex, rows.length)
  const rowIdentity = outlineRowIdentity(rows)
  const previousRowIdentity = useRef(rowIdentity)
  const rowIdentityRef = useRef(rowIdentity)
  rowIdentityRef.current = rowIdentity

  const updateActiveIndex = (next: number) => {
    activeIndexRef.current = next
    setActiveIndex(next)
  }

  const scheduleFocus = (index: number, identity?: string) => {
    requestAnimationFrame(() => {
      if (activeIndexRef.current !== index) return
      if (identity !== undefined && rowIdentityRef.current !== identity) return
      rowRefs.current[index]?.focus()
    })
  }

  useEffect(() => {
    const identityChanged = previousRowIdentity.current !== rowIdentity
    previousRowIdentity.current = rowIdentity
    if (!rows.length) {
      if (activeIndex !== 0) updateActiveIndex(0)
      rowRefs.current = []
      return
    }
    if (safeActiveIndex !== activeIndex) {
      updateActiveIndex(safeActiveIndex)
      scheduleFocus(safeActiveIndex)
    } else if (identityChanged) {
      // React may unmount the previously focused treeitem when ids change while
      // the row count stays constant. Restore focus to the new roving tab stop.
      scheduleFocus(safeActiveIndex, rowIdentity)
    }
  }, [activeIndex, rowIdentity, rows.length, safeActiveIndex])

  const focusRow = (index: number) => {
    const next = clampOutlineActiveIndex(index, rows.length)
    if (next < 0) return
    updateActiveIndex(next)
    // Keep the roving tabindex update and the focus move in the same frame so
    // keyboard users never land on a stale treeitem after the list rerenders.
    scheduleFocus(next)
  }

  return (
    <div className="mmv-outline" role="region" aria-label="思维导图大纲" onPointerDown={(e) => e.stopPropagation()}>
      <div className="mmv-outline-head">
        <span>大纲</span>
        <button type="button" aria-label="关闭大纲" title="关闭大纲" onClick={onClose}>✕</button>
      </div>
      <div className="mmv-outline-body" role="tree" aria-label="思维导图节点" aria-multiselectable="true">
        {rows.map((r, index) => (
          <div
            key={r.id}
            ref={(el) => { rowRefs.current[index] = el }}
            className="mmv-outline-row"
            role="treeitem"
            data-row-id={r.id}
            tabIndex={index === safeActiveIndex ? 0 : -1}
            aria-label={`节点：${r.label || '空节点'}${r.kids > 0 ? `（${r.collapsed ? '已折叠' : '已展开'}）` : ''}`}
            aria-selected={selected.has(r.id)}
            aria-expanded={r.kids > 0 ? !r.collapsed : undefined}
            aria-level={r.depth + 1}
            data-selected={selected.has(r.id) || undefined}
            style={{ paddingLeft: 6 + r.depth * 14 }}
            onFocus={() => updateActiveIndex(index)}
            onClick={(e) => {
              const target = e.target as HTMLElement
              if (r.kids > 0 && target.closest('.mmv-outline-caret')) {
                onToggle(r.id)
                onFocusCanvas()
                return
              }
              onSelect(r.id, e.metaKey || e.ctrlKey || e.shiftKey)
            }}
            onDoubleClick={() => onEdit(r.id)}
            onKeyDown={(event) => handleOutlineKeyDown({ event, row: r, index, rowCount: rows.length, onSelect, onEdit, onToggle, onFocusCanvas, focusRow })}
            title={r.label}
          >
            {r.kids > 0 ? (
              <span
                className="mmv-outline-caret"
                aria-hidden="true"
              >
                {r.collapsed ? '›' : '⌄'}
              </span>
            ) : (
              <span className="mmv-outline-dot">·</span>
            )}
            {/* 「概要」徽标放在 label 之外:label 里只留节点文本本身(否则任何按文本比对的地方
                —— 搜索、断言、复制 —— 都会把徽标当成内容的一部分)。 */}
            {r.kind === 'summary' && <span className="mmv-outline-tag">概要</span>}
            <span className="mmv-outline-label">{r.label || <i>空节点</i>}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
