// Developer-side installer. Only data files are accepted. Nothing in a pack is executed.
import {
  validate,
  validateStreets,
  validId,
  checkDetailPack,
} from './region-schema.mjs'
import { gunzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  lstatSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
const root = resolve('public/world/regions')
const file = (dir, name) => {
  const path = join(dir, name),
    stat = lstatSync(path)
  assert(
    stat.isFile() && stat.size > 0 && stat.size <= 24 * 1024 ** 2,
    '无效的区域文件 ' + name,
  )
  return readFileSync(path)
}
const json = (dir, name) => JSON.parse(file(dir, name))
const args = process.argv.slice(2)
const check = args.includes('--check'),
  lock = args.includes('--locked')
assert(
  args.every((a) => !a.startsWith('-') || ['--check', '--locked'].includes(a)),
  '仅支持 --check 和 --locked',
)
const inputs = args.filter((a) => !a.startsWith('-'))
assert(inputs.length === 1, '请指定一个区域目录')
const src = resolve(inputs[0]),
  r = json(src, 'region.json')
validate(r, r.id)
const index = json(root, 'index.json')
assert(index.version === 1 && index.packs.every(validId), '目录格式无效')
const dest = join(root, r.id)
const files = {}
if (r.area) {
  const streets = file(src, 'streets.json')
  const roads = JSON.parse(streets)
  validateStreets(r, roads)
  const bin = file(src, 'town.bin')
  const district = JSON.parse(
    gunzipSync(bin, { maxOutputLength: 64 * 1024 ** 2 }),
  )
  for (const key of [
    'stands',
    'aisles',
    'houses',
    'plans',
    'trees',
    'gates',
    'walls',
    'docks',
    'terraces',
    'rails',
    'bridges',
    'cables',
    'pavilions',
  ])
    assert(Array.isArray(district[key]), '缺少几何图层 ' + key)
  for (const [key, n] of [
    ['houses', 8],
    ['trees', 5],
    ['pavilions', 5],
    ['stands', 4],
  ])
    assert(
      district[key].every((v) => v.length === n && v.every(Number.isFinite)),
      key + ' 数据错误',
    )
  for (const [layer, min] of [
    ['bridges', 4],
    ['docks', 2],
  ]) {
    assert(
      district[layer].every(
        (path) =>
          Array.isArray(path) &&
          path.length >= min &&
          path.every(
            (xy) =>
              Array.isArray(xy) && xy.length === 2 && xy.every(Number.isFinite),
          ),
      ),
      layer + ' 路径数据错误',
    )
  }
  for (const [name, bytes] of checkDetailPack(r, roads, (k) =>
    k === 'town.bin' ? bin : file(src, k),
  ))
    files[name] = bytes
  const lanes = file(src, 'lanes.jpg')
  assert(
    lanes.readUInt16BE(0) === 0xffd8 &&
      lanes.readUInt16BE(lanes.length - 2) === 0xffd9,
    '地表文件必须是 JPEG',
  )
  Object.assign(files, {
    'streets.json': streets,
    'town.bin': bin,
    'lanes.jpg': lanes,
  })
}
if (lock) r.requiresUnlock = true
delete r.streets
const pretty = (v) => JSON.stringify(v, null, 2) + '\n'
files['region.json'] = pretty(r)
for (const id of index.packs) {
  if (check && src === dest && id === r.id) continue
  const existing = json(join(root, id), 'region.json')
  assert(
    id !== r.id && existing.unlockId !== r.unlockId,
    '已有同名区域或解锁标识，拒绝覆盖',
  )
}
if (!check) {
  assert(!existsSync(dest), '目标目录已存在，拒绝覆盖')
  const tmp = join(root, '.index-' + randomUUID())
  mkdirSync(dest)
  try {
    for (const [name, body] of Object.entries(files))
      writeFileSync(join(dest, name), body, { flag: 'wx' })
    index.packs.push(r.id)
    writeFileSync(tmp, pretty(index), { flag: 'wx' })
    renameSync(tmp, join(root, 'index.json'))
  } catch (e) {
    rmSync(tmp, { force: true })
    rmSync(dest, { recursive: true, force: true })
    throw e
  }
}
console.log(
  check ? '校验通过' : '已导入',
  r.id,
  r.name,
  r.requiresUnlock ? '需解锁' : '默认开放',
)
