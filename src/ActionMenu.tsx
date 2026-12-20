import { useLayoutEffect, useRef } from 'react'
import { useClampedMenu, type HostStore } from './host'

type Row = { label: { zh: string; en: string }; run(): void; shortcut?: string; danger?: boolean }
declare const ctx: { ui?: { icon?: unknown; contextMenu?(x: number, y: number, rows: Row[], opts: { onClose(): void }): () => void } }
export const action = (zh: string, en: string, run: () => void, shortcut?: string, danger?: boolean): Row =>
  ({ label: { zh, en }, run, shortcut, danger })

/** Page tokens survive same-page edits. An object ID can be reused after undo or deletion. */
export function watchMenuTarget(store: Pick<HostStore, 'getState' | 'subscribe'>, close: () => void) {
  const before = store.getState()
  let expired = false
  const valid = () => {
    const now = store.getState()
    return !expired && before.token === now.token && before.manifest === now.manifest
      && before.blocks === now.blocks && before.order === now.order
  }
  const stop = store.subscribe(() => {
    if (expired || valid()) return
    expired = true
    close()
  })
  return { valid, stop }
}

/** The host keeps the opening labels and coordinates. Both renderers use current callbacks. */
export function ActionMenu({ at, rows, store, close }: {
  at: { x: number; y: number }; rows: Row[]; store: HostStore; close(): void
}) {
  // Hosts predating the icon vocabulary only accept plain string labels.
  const open = ctx.ui?.icon ? ctx.ui.contextMenu : undefined
  const pos = useClampedMenu(at.x, at.y)
  const latest = useRef(rows)
  useLayoutEffect(() => { latest.current = rows })
  useLayoutEffect(() => {
    const target = watchMenuTarget(store, close)
    let mounted = true
    const dismiss = open?.(at.x, at.y, rows.map((row, index) => ({ ...row, run: () => {
      const current = latest.current[index]
      if (target.valid() && current?.label.en === row.label.en) current.run()
    } })), { onClose: () => { if (mounted) close() } })
    return () => { mounted = false; target.stop(); dismiss?.() }
  }, [at, store, open, close])
  if (open) return null
  return (
    <div className="ctx-menu mmv-menu" ref={pos.ref} style={pos.style} onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      {rows.map(row => <button key={row.label.en} className={row.danger ? 'danger' : undefined}
        onClick={() => { close(); row.run() }}>
        {row.label.zh}{row.shortcut && <span className="mmv-kbd">{row.shortcut}</span>}
      </button>)}
    </div>
  )
}
