// The plugin keeps this source-level contract test next to the TypeScript suite.
// The repository intentionally does not depend on @types/node, while Vitest runs
// in Node. Keep the import runtime-only and use Vitest's typed assertions below.
// @ts-expect-error Vitest's Node runtime provides this module without Node typings.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const outline = readFileSync(new URL('../src/MindmapOutline.tsx', import.meta.url), 'utf8')
const canvas = readFileSync(new URL('../src/MindmapCanvas.tsx', import.meta.url), 'utf8')

describe('mindmap accessibility semantics', () => {
  it('uses treeitems without nested interactive caret controls', () => {
    expect(outline).toMatch(/className="mmv-outline-body" role="tree"/)
    expect(outline).toMatch(/className="mmv-outline-row"\s+role="treeitem"/)
    expect(outline).toMatch(/aria-expanded=\{r\.kids > 0 \? !r\.collapsed : undefined\}/)
    expect(outline).toMatch(/className="mmv-outline-caret"\s+aria-hidden="true"/)
    expect(outline).not.toMatch(/className="mmv-outline-caret"[\s\S]*?<button/)
    expect(outline).toMatch(/target\.closest\('\.mmv-outline-caret'\)[\s\S]*?onFocusCanvas\(\)/)
  })

  it('returns focus to the canvas after outline actions', () => {
    expect(outline).toMatch(/onKeyDown=\{\(e\) => \{[\s\S]*?onFocusCanvas\(\)/)
    expect(canvas).toMatch(/rootRef\.current\?\.focus\(\)/)
  })

  it('does not expose aria-selected on a presentational node card group', () => {
    const nodeCard = canvas.slice(canvas.indexOf('function NodeCard('))
    expect(nodeCard).toMatch(/role="group"/)
    expect(nodeCard).not.toMatch(/role="group"[\s\S]*?aria-selected=/)
  })
})
