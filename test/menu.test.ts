import { expect, it, vi } from 'vitest'
import { watchMenuTarget } from '../src/ActionMenu'
import type { PageState } from '../src/host'

it('invalidates a menu across same-page edits even when undo restores the snapshot', () => {
  const original = { token: 'page', manifest: { fmExtra: 'initial' }, blocks: {}, order: [] } as unknown as PageState
  let state = original
  let changed!: () => void
  const close = vi.fn(), stop = vi.fn()
  const target = watchMenuTarget({ getState: () => state, subscribe(cb) { changed = cb; return stop } }, close)
  state = { ...state, status: 'saving' }
  changed()
  expect(target.valid()).toBe(true)
  state = { ...state, manifest: { fmExtra: 'removed' } }
  changed()
  state = original
  changed()
  expect(target.valid()).toBe(false)
  expect(close).toHaveBeenCalledTimes(1)
  target.stop()
  expect(stop).toHaveBeenCalledTimes(1)
})
