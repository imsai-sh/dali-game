// Check the shipping notices offline. New licenses still need human review.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = process.argv.includes('--dist')
const base = dist ? 'dist' : 'public'
const text = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const data = (file) => text(join(base, file))
const check = (body, expected) => {
  for (const item of expected)
    assert(body.includes(item), '缺少署名或许可信息 ' + item)
}
const credits = data('credits.txt')
const models = data('world/promenade/credits.txt')
const browser = data('licenses/browser.txt')
const osm = 'https://www.openstreetmap.org/copyright'
const odbl = 'https://opendatacommons.org/licenses/odbl/1-0/'
check(text(dist ? 'dist/index.html' : 'index.html'), ['./credits.txt', osm])
check(credits, [
  osm,
  odbl,
  './world/regions/index.json',
  './world/promenade/credits.txt',
  'produced using Copernicus WorldDEM-30',
  'Contains modified Copernicus Sentinel data',
  'Alexander Holm',
  'https://creativecommons.org/licenses/by/3.0/',
  text('../LICENSE').trim(),
  text('node_modules/three/LICENSE').trim(),
])
check(models, [
  'w1379/Edinburgh-Through-the-Lens',
  'https://creativecommons.org/licenses/by/4.0/',
  'https://polyhaven.com/license',
  'U.S. Geological Survey',
])
const notices = ['credits.txt', 'world/promenade/credits.txt']
for (const file of readdirSync('public/licenses').filter((name) =>
  name.endsWith('.txt'),
)) {
  const path = 'licenses/' + file
  check(credits, ['./' + path])
  notices.push(path)
}
if (dist) {
  for (const path of notices) {
    assert(
      data(path) === text(join('public', path)),
      '构建后署名内容不同 ' + path,
    )
  }
}
check(data('licenses/Edinburgh-MIT.txt'), [
  'Edinburgh Through the Lens contributors',
])
check(data('licenses/CC-BY-4.0.txt'), [
  'Creative Commons Attribution 4.0 International',
])
check(data('licenses/rapier-deps.txt'), ['nalgebra', 'parry3d', 'libm'])
assert.equal(
  data('licenses/Apache-2.0.txt'),
  text('node_modules/@dimforge/rapier3d-compat/LICENSE'),
)
check(browser, ['Earcut', 'tslib', 'base64-js'])

const lock = JSON.parse(text('package-lock.json')).packages
const runtime = Object.keys(lock).filter((key) => key && !lock[key].dev)
assert.deepEqual(
  runtime.sort(),
  ['node_modules/@dimforge/rapier3d-compat', 'node_modules/three'],
  '运行依赖有变化，请复核网页分发的许可',
)
for (const [pkg, label, body] of [
  ['three', 'Three.js', credits],
  ['@dimforge/rapier3d-compat', '@dimforge/rapier3d-compat', credits],
  ['vite', 'Vite', browser],
]) {
  const version = lock['node_modules/' + pkg].version
  assert.equal(
    JSON.parse(text('node_modules/' + pkg + '/package.json')).version,
    version,
  )
  check(body, [label + ' ' + version])
}

const root = 'world/regions'
const { packs } = JSON.parse(data(join(root, 'index.json')))
if (dist) {
  assert.deepEqual(
    packs,
    JSON.parse(text(join('public', root, 'index.json'))).packs,
    '发布目录缺少区域',
  )
}
let maps = 0
for (const id of packs) {
  const dir = join(root, id)
  const pack = JSON.parse(data(join(dir, 'region.json')))
  if (!pack.area) continue
  const db = pack.mapDatabase
  assert(
    db?.attribution && db.source && db.license,
    id + ' 缺少 mapDatabase 署名',
  )
  if (db.attribution.includes('OpenStreetMap')) {
    assert.equal(db.source, osm)
    assert.equal(db.license, odbl)
  }
  check(credits, [db.attribution, db.source, db.license])
  for (const file of ['streets.json', 'town.bin', 'lanes.jpg']) {
    const path = join(base, dir, file)
    assert(statSync(path).size > 0, path)
  }
  maps++
}
console.log(`署名与许可文件检查通过 · ${base} · ${maps} 个街区数据库`)
