// Draft a two-sided street from an installed road. This never overwrites a
// hand-authored promenade. It does not infer shorelines, addresses or shops.
import {
  validate,
  validateStreets,
  validId,
  World,
  Route,
  lots,
} from './region-schema.mjs'
import { parseArgs } from 'node:util'
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash, randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    apply: { type: 'boolean' },
    template: { type: 'string', default: 'old-town' },
  },
})
const [id, way, from, to] = positionals
assert(
  [2, 4].includes(positionals.length),
  '用法 npm run detail -- 区域ID 道路ID [起点序号 终点序号] [--template 风格来源区域] [--apply]',
)
assert(validId(id) && validId(values.template), '无效的区域标识')
const base = 'public/world/regions',
  dir = join(base, id)
const json = (dir, file) => JSON.parse(readFileSync(join(dir, file)))
const r = json(dir, 'region.json')
const streets = json(dir, 'streets.json')
assert(
  !r.promenade || !values.apply,
  '已有街景，拒绝覆盖。移除 --apply 可单独生成草稿',
)
const source = json(join(base, values.template), 'region.json').promenade
assert(source?.city, '请选择包含双侧街道的区域作风格参考')
const road = streets.roads.find((v) => v[0] === way)
assert(road && !road[5], '道路 ID 无效或指向面状广场')
const [, name, path, width] = road
const first = Number(from ?? 0),
  last = Number(to ?? path.length - 1)
assert(
  Number.isInteger(first) &&
    Number.isInteger(last) &&
    first >= 0 &&
    first < last &&
    last < path.length,
  '无效的道路起止序号',
)
const line = path.slice(first, last + 1)
const [a, b] = line[0],
  [c, d] = line.at(-1)
const rotation = Math.atan2(c - a, d - b)
const sin = Math.sin(rotation),
  cos = Math.cos(rotation)
const axis = line.map(([x, z]) => (x - a) * sin + (z - b) * cos)
const length = axis.at(-1)
assert(length >= 50 && length <= 3500, '请选取 50 至 3500 米的连续路段')
const j = axis.findIndex((v, i) => i > 0 && v - axis[i - 1] < 0.05)
assert(j < 0, '道路折返，请选取单调路段，检查节点 ' + (j + first))
const mid = axis.findIndex((v) => v >= length * 0.5)
const u = (length * 0.5 - axis[mid - 1]) / (axis[mid] - axis[mid - 1])
const anchor = line[mid - 1].map((v, k) => v + (line[mid][k] - v) * u)
const dem = new Int16Array(
  Uint8Array.from(gunzipSync(readFileSync('public/world/terrain.bin'))).buffer,
)
for (let i = 1; i < dem.length; i++) if (i % 2049) dem[i] += dem[i - 1]
const deck = Math.round(new World(dem, new Int16Array()).floor(...anchor))
const span = Math.floor(length / 2)
const side = Math.ceil(
  Math.max(
    180,
    ...line.map(
      ([x, z]) => Math.abs((z - anchor[1]) * sin - (x - anchor[0]) * cos) + 125,
    ),
  ),
)
const { finishes, frontage, soil, paving, planting } = source.detail ?? {}
const q = (r.promenade = {
  title: r.name,
  architecture: source.architecture,
  way,
  first,
  last,
  rotation,
  anchor,
  deck,
  seed:
    1 +
    (createHash('sha256')
      .update(id + '/' + way)
      .digest()
      .readUInt32BE(0) %
      2147483646),
  bounds: [-span, span],
  city: {
    avenue: name || r.name,
    links: [],
    through: [],
    width: Math.max(8, Math.min(width + 2, 24)),
    extent: [-side, side, -span - 128, span + 128],
    plaques: {},
  },
  signs: source.signs,
  shopNames: source.shopNames,
  homeNames: source.homeNames,
  detail: { version: 1, finishes, frontage, soil, paving, planting },
})
validate(r, id)
validateStreets(r, streets)
const route = new Route({ ...r, streets })
q.scenes = { [id]: [route.bend(0), 0, 0, route.yaw(0), -0.045] }
// Keep the first cruise point and the map arrival on the generated lane.
const [entryX, entryZ] = route.world(route.bend(0), 0)
r.view = [
  entryX,
  0,
  entryZ,
  ((route.heading + route.yaw(0)) * 180) / Math.PI,
  -38,
]
r.cruise.path[0] =
  r.cruise.mode === 'terrain' ? [entryX, entryZ] : [entryX, deck + 120, entryZ]
validate(r, id)
const district = JSON.parse(gunzipSync(readFileSync(join(dir, 'town.bin'))))
const layout = lots(route, district)
const draft = join('.cache', 'details', id)
mkdirSync(draft, { recursive: true })
const data = JSON.stringify(r, null, 2) + '\n'
writeFileSync(join(draft, 'region.json'), data)
console.log('草稿已生成', draft, q.city.avenue, {
  metres: Math.round(route.length),
  deck,
  plans: layout.plans.length,
  shops: layout.shops.length,
  homes: layout.homes.filter((h) => h.site).length,
})
if (values.apply) {
  const temp = join(dir, '.detail-' + randomUUID())
  writeFileSync(temp, data, { flag: 'wx' })
  renameSync(temp, join(dir, 'region.json'))
  console.log('已写入区域包', id)
}
