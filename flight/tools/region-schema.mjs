// Compile the browser's data contract for the import, draft and sync tools.
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { checkModel } from '../src/shore/glb.mjs'

mkdirSync('.cache', { recursive: true })
await build({
  stdin: {
    contents: `
    export {validate,validateStreets,validId} from './src/regions'
    export {World} from './src/land'
    export {Route} from './src/shore/route'
    export {lots} from './src/shore/lots'
    export {placements} from './src/shore/detail'`,
    resolveDir: process.cwd(),
  },
  define: { 'import.meta.env.BASE_URL': '"/"' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: '.cache/region-schema.mjs',
})
const { validate, validateStreets, validId, World, Route, lots, placements } =
  await import('../.cache/region-schema.mjs')
export { validate, validateStreets, validId, World, Route, lots }

export function checkDetailPack(region, streets, read) {
  const detail = region.promenade?.detail
  const files = new Map()
  if (!detail) return files
  const route = new Route({ ...region, streets })
  const entries = placements(route)
  if (detail.overrides || entries.some(({ m }) => m.replaces)) {
    const town = JSON.parse(
      gunzipSync(read('town.bin'), { maxOutputLength: 64 * 1024 ** 2 }),
    )
    const plans = new Map(town.plans.map(([id], i) => [id, town.houses[i]]))
    for (const { m, inside } of entries)
      if (m.replaces) {
        const house = plans.get(m.replaces)
        assert(
          house && inside(...route.local(house[0], house[1])),
          '地标替换的建筑不在预留范围 ' + m.replaces,
        )
        plans.delete(m.replaces)
      }
    for (const key of Object.keys(detail.overrides ?? {}))
      assert(plans.has(key), '未知建筑轮廓 ' + key)
  }
  let total = 0
  for (const { m, outline } of entries) {
    assert(
      outline.every(([x, s]) => route.margin(x, s) > 0),
      '地标超出可见范围 ' + m.name,
    )
    if (files.has(m.file)) continue
    const bytes = read(m.file)
    total += bytes.byteLength
    assert(total <= 64 * 1024 ** 2, '区域地标文件过大')
    checkModel(bytes)
    files.set(m.file, bytes)
  }
  return files
}
