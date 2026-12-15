import { readFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { strict as assert } from 'node:assert'
import { checkArt } from './art.test.mjs'
import { checkDetails } from './detail.test.mjs'
import { checkRanges } from './range.test.mjs'
import { checkLandscapes } from './landscape.test.mjs'
import { checkCity } from './city.test.mjs'
import { checkShore } from './shore.test.mjs'
import { build } from 'esbuild'
mkdirSync('.cache', { recursive: true })
await build({
  stdin: {
    contents: `export * from './src/shore/range';export {placements} from './src/shore/detail';export {avatar} from './src/actors';export {resident} from './src/actors/resident';export {cypressShape} from './src/shore/cypress';export {treeShape,roadside} from './src/shore/grove';export {neighborhood} from './src/shore/quarter';export {character,placeSeed} from './src/shore/style';export {handsetLayout,screenAction} from './src/handset';export * from './src/shore/residences';export * from './src/shore/physics';export {Travel} from './src/shore/travel';export {Route} from './src/shore/route';export {lots} from './src/shore/lots';export * from './src/regions.ts';export {Sky} from './src/sky.ts'; export * from './shared/flight.ts';export {Presence} from './src/presence.ts';export {Town} from './src/town.ts';export {catalogue,matches,closestStreet} from './src/explore.ts';export { World } from './src/land.ts'; export {Pilot,stops} from './src/pilot.ts'`,
    resolveDir: process.cwd(),
  },
  define: { 'import.meta.env.BASE_URL': '"/"' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.cache/pilot.mjs',
})
const {
  World,
  Route,
  handsetLayout,
  screenAction,
  Pilot,
  stops,
  loadRegions,
  canEnter,
  Sky,
  cellsAt,
  cellAt,
  intervalFor,
} = await import('../.cache/pilot.mjs')
for (const [width, height] of [
  [320, 568],
  [393, 852],
  [430, 932],
  [412, 915],
]) {
  assert.equal(handsetLayout(width, height, true), 'portrait')
  assert.equal(handsetLayout(height, width, true), 'landscape')
  assert.equal(handsetLayout(width, height, false), 'regular')
}
assert.equal(handsetLayout(768, 1024, true), 'regular')
assert.equal(handsetLayout(1280, 720, false), 'regular')
// Browser tabs, iOS Home Screen, and active native fullscreen sessions.
assert.equal(screenAction(false, false, false, true), 'guide')
assert.equal(screenAction(false, true, false, true), 'hide')
assert.equal(screenAction(false, false, true, true), 'enter')
assert.equal(screenAction(false, false, true, false), 'enter')
assert.equal(screenAction(true, true, true, false), 'exit')
assert.equal(screenAction(false, false, false, false), 'hide')
const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
assert.equal(manifest.display, 'standalone')
assert.equal(manifest.orientation, 'landscape')
for (const file of [
  ...manifest.icons,
  { src: 'apple-touch-icon.png', sizes: '180x180' },
]) {
  const bytes = readFileSync('public/' + file.src)
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
  assert.equal(
    bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20),
    file.sizes,
  )
}
console.log('手机横竖屏、主屏幕启动配置、全屏入口及平板与桌面布局判定通过')
const h = new Int16Array(
  Uint8Array.from(gunzipSync(readFileSync('public/world/terrain.bin'))).buffer,
)
assert.equal(h.length, 2049 ** 2)
for (let i = 1; i < h.length; i++) if (i % 2049) h[i] += h[i - 1]
const world = new World(h, new Int16Array())
const dir = 'public/world/regions/'
const get = async (name) => JSON.parse(readFileSync(dir + name))
const denied = []
const trial = async (path) => {
  denied.push(path)
  if (path === 'access.json')
    return { version: 1, locked: ['dali.longkan'], unlocked: [] }
  return get(path)
}
await loadRegions([], trial)
const idx = stops.findIndex((s) => s.id === 'longkan')
assert(!canEnter(stops[idx]))
assert(!denied.includes('longkan/streets.json'))
const locked = new Pilot(world)
assert(!locked.visit(idx) && !locked.flyTo(idx))
await loadRegions(['dali.longkan'], trial)
assert(canEnter(stops[idx]))
await loadRegions([], get)
checkRanges(await import('../.cache/pilot.mjs'), world)
await checkArt(await import('../.cache/pilot.mjs'))
await checkShore(await import('../.cache/pilot.mjs'), world)
await checkCity(await import('../.cache/pilot.mjs'), world)
await checkDetails(await import('../.cache/pilot.mjs'), world)
await checkLandscapes(await import('../.cache/pilot.mjs'), world)
const p = new Pilot(world)
const oldTown = stops.findIndex((r) => r.id === 'old-town')
const lake = stops.findIndex((r) => r.id === 'erhai')

assert.equal(world.floor(0, 0), 0)
let clear = 1e8,
  peak = 0,
  steps = 0
function step(dt) {
  p.step(dt)
  steps++
  for (const n of [p.x, p.y, p.z, p.pitch, p.roll, p.yaw, p.speed])
    assert(Number.isFinite(n))
  assert(Math.hypot(p.x / 15700, p.z / 21100) <= 1.0001)
  assert(p.y >= p.ground + 81.99)
  clear = Math.min(clear, p.y - p.ground)
  peak = Math.max(peak, p.y)
}
for (const [i, s] of stops.entries()) {
  p.visit(i)
  assert.equal(p.locality, i)
  console.log(s.name, Math.round(p.y - p.ground), 'm', stops[p.locality].name)
  for (let f = 0; f < 3000; f++) step(0.033)
}
p.visit(lake)
let old = 0
for (let i = 0; i < 200000; i++) {
  step(1 / 30)
  if (p.phase < old) {
    console.log('巡航闭环秒数', i / 30)
    break
  }
  old = p.phase
}
assert(p.phase < old)
p.visit(idx)
p.keys.add('KeyW')
p.keys.add('KeyQ')
p.keys.add('ShiftLeft')
let turns = 0
for (let i = 0; i < 15000; i++) {
  const prev = p.returning
  step(0.045)
  if (!prev && p.returning) turns++
}
assert(turns > 0)
p.paused = true
const before = JSON.stringify(p)
step(1 / 30)
assert.equal(before, JSON.stringify(p))
console.log({ steps, turns, minClearance: clear, peak })

const streets = stops[oldTown].streets
const city = JSON.parse(gunzipSync(readFileSync(dir + 'old-town/town.bin')))
const { catalogue, matches, closestStreet, Presence, Town } = await import(
  '../.cache/pilot.mjs'
)
const places = catalogue(streets, stops[oldTown])
assert.equal(new Set(places.map((s) => s.id)).size, places.length)
assert.equal(places.find((s) => matches(s, '早市')).name, '大理古城集贸市场')
for (const term of [
  '烤乳扇',
  '米线',
  '复兴路',
  '平等路',
  '咖啡',
  '苍坪街',
  '博爱路',
])
  assert(places.some((s) => matches(s, term)))
assert.equal(closestStreet(streets, -3495, 7702).name, '复兴路')
assert(city.gates.some(([k]) => k === 'w696847065'))
assert(city.plans.length > 1000)
assert(city.stands.length > 50)
const town = new Town(world, city, {}, '', stops[oldTown])
town.tick(-3406, 7894)
assert(town.group.visible)
for (const m of town.group.children) {
  for (const a of Object.values(m.geometry.attributes))
    assert(a.array.every(Number.isFinite))
}
town.tick(3120, 9370)
assert(!town.group.visible)

p.visit(oldTown)
const origin = [p.x, p.y, p.z]
p.flyTo(idx)
assert.deepEqual([p.x, p.y, p.z], origin)
step(0.05)
assert.notDeepEqual([p.x, p.y, p.z], origin)
p.paused = true
const elapsed = p.flight.elapsed
step(0.05)
assert.equal(p.flight.elapsed, elapsed)
p.paused = false
p.keys.add('KeyW')
step(0.05)
assert(!p.flight && !p.cruise)
p.flyTo(idx)
step(0.012)
p.look(20, 4)
assert(!p.flight)
let points = 0,
  food = 0,
  streetsCount = 0,
  measured = 0
for (const [i, r] of stops.entries()) {
  p.flyTo(i)
  while (p.flight) step(0.05)
  assert.equal(p.locality, i)
  if (!r.streets) continue
  const { center, size } = r.area
  for (const [line, area] of r.streets.water)
    if (area && line[0].some((v, i) => v !== line.at(-1)[i]))
      for (const point of line)
        assert(
          point.every((v, i) => Math.abs(v - center[i]) <= size / 2 + 0.1),
          '水域轮廓越界 ' + r.id,
        )
  const pack = JSON.parse(gunzipSync(readFileSync(dir + r.id + '/town.bin')))
  const mesh = new Town(world, pack, {}, '', r)
  mesh.tick(p.x, p.z)
  for (const m of mesh.group.children)
    for (const a of Object.values(m.geometry.attributes))
      assert(a.array.every(Number.isFinite))
  const list = catalogue(r.streets, r)
  assert(new Set(list.map((s) => s.id)).size === list.length, r.id)
  points += r.guide.length
  food += Object.keys(r.streets.food).length
  streetsCount += r.streets.roads.length
  measured += pack.plans.length
  for (const spot of list) {
    p.flyTo(i, spot)
    while (p.flight) step(0.04)
    const before = [p.x, p.z]
    for (let j = 0; j < 40; j++) step(0.04)
    assert.deepEqual([p.x, p.z], before)
    assert.equal(p.locality, i, r.id + spot.name)
    const d = Math.hypot(p.x - spot.x, p.z - spot.z)
    assert(d <= 147.01)
    const key = r.promenade?.arrivals?.[spot.id]
    if (key) {
      const [x, s] = r.promenade.scenes[key]
      const [a, b] = new Route(r).world(x, s)
      assert(Math.hypot(a - p.x, b - p.z) < 0.01, spot.name + ' 未抵达配置机位')
    }
    assert(
      Math.abs(p.x + d * Math.sin(p.yaw) - spot.x) < 0.01,
      JSON.stringify({
        spot,
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        returning: p.returning,
      }),
    )
    assert(Math.abs(p.z - d * Math.cos(p.yaw) - spot.z) < 0.01)
  }
}
console.log({ points, food, streetsCount, measured })
p.visit(oldTown)
let crossed = false
for (let i = 0; i < 52000; i++) {
  const phase = p.phase
  step(0.033)
  if (phase > p.phase) {
    crossed = true
    break
  }
  assert(p.locality === oldTown && p.y - p.ground < 142)
}
assert(crossed)
p.keys.add('KeyW')
step(0.05)
assert(!p.touring)
const stream = new Presence()
const sent = []
let receive
let detached = false
stream.attach({
  send: (v) => sent.push(v),
  subscribe: (f) => {
    receive = f
    return () => {
      detached = true
    }
  },
})
for (let i = 0; i < 60; i++) stream.tick(p, i / 60, false)
assert(sent.length > 7 && sent.length <= 10)
assert(sent.every((state) => state.skin === 'cloud'))
const { avatar, resident, validState } = await import('../.cache/pilot.mjs')
assert(!validState({ ...sent[0], skin: 'unknown' }))
// The far rig needs no browser texture canvas. Sharing its geometry must not
// couple animated poses across instances or allow an outfit to move the pilot.
const firstRig = avatar('cloud', true),
  secondRig = avatar('cloud', true)
const leftWing = (rig) => rig.body.getObjectByName('left')
assert.notEqual(leftWing(firstRig), leftWing(secondRig))
assert.equal(leftWing(firstRig).geometry, leftWing(secondRig).geometry)
firstRig.update(1 / 30, 15, 0.16, 0.25)
assert.notEqual(leftWing(firstRig).rotation.z, leftWing(secondRig).rotation.z)
const villager = resident(42, true)
villager.userData.visibility(1, 5)
const fine = villager.children[0].geometry.index.count
villager.userData.visibility(1, 35)
assert(villager.children[0].geometry.index.count < fine)
villager.userData.free()
const meshIndex = JSON.parse(readFileSync('src/shore/meshes.json'))
const dataSize = readFileSync('public/world/promenade/scene.bin').byteLength
assert.deepEqual(Object.keys(meshIndex).sort(), [
  'Hatchback',
  'Saloon',
  'Van',
  'bike',
  'dem',
])
const dem = meshIndex.dem
assert.equal(dem.p + dem.w * dem.h * 2, dataSize)
for (const key of ['Hatchback', 'Saloon', 'Van', 'bike']) {
  const { p, v, n, i, c } = meshIndex[key]
  assert(p + v * 6 <= i && i + n * 2 <= c && c + v <= dem.p)
}
console.log('精灵共享网格、独立动画、居民细节切换、打包偏移与外观 ID 通过')

receive('one', sent[3])
receive('one', sent[1])
assert.deepEqual(stream.remote.get('one'), sent[3])
receive('one', null)
assert.equal(stream.remote.size, 0)
stream.attach()
assert(detached)
for (const s of ['street', 'water', 'garden', 'ripples'])
  assert(readFileSync('public/sound/' + s + '.mp3').length > 500000)
console.log('古城导览、巡航、网格、音轨及多人接口通过', {
  places: places.length,
  guides: places.filter((s) => !s.listed).length,
  food: Object.keys(streets.food).length,
  streets: places.filter((s) => s.street).length,
})

// Check both sides of every cell seam and the corners at a range of angles.
for (let x = -15500; x <= 15500; x += 700)
  for (let z = -21000; z <= 21000; z += 870) {
    const cells = cellsAt(x, z)
    assert(cells.length <= 4 && new Set(cells).size === cells.length)
    for (let angle = 0; angle < 2 * Math.PI; angle += 0.15) {
      const tx = x + 5000 * Math.cos(angle),
        tz = z + 5000 * Math.sin(angle)
      if (Math.hypot(tx / 15700, tz / 21100) <= 1)
        assert(cells.includes(cellAt(tx, tz)))
    }
  }
p.visit(oldTown)
const leader = { ...sent[3], x: p.x + 300, y: p.y, z: p.z, yaw: 0 }
assert(p.follow('one', '白鹭', leader))
for (let i = 0; i < 600; i++) {
  leader.z -= 0.35
  p.step(1 / 60, leader)
  assert(p.y >= p.ground + 81.99)
}
assert(!p.flight && p.following && Math.abs(p.z - leader.z - 33) < 10)
p.look(2, 1)
assert(!p.following && !p.cruise)
assert(p.follow('one', '白鹭', leader))
p.step(1 / 60)
assert(!p.following && !p.flight)
assert(!p.follow('two', '白鹭', { ...leader, distant: true }))

// Simulate a minute at each server-requested interval.
const packets = []
const links = new Map()
globalThis.WebSocket = class {
  static OPEN = 1
  readyState = 1
  bufferedAmount = 0
  constructor(url, protocol) {
    this.key = url.searchParams.get('cell')
    assert.match(protocol, /^dali\.[a-f0-9]{32}$/)
    assert(!url.searchParams.has('room'))
    links.set(this.key, this)
  }
  send(s) {
    if (this.key !== null) packets.push(JSON.parse(s))
  }
  push(msg) {
    this.onmessage({ data: JSON.stringify({ t: 'sky', ...msg }) })
  }
  close() {
    this.readyState = 3
    links.delete(this.key)
  }
}
const target = new EventTarget()
globalThis.addEventListener = target.addEventListener.bind(target)
globalThis.removeEventListener = target.removeEventListener.bind(target)
globalThis.window = globalThis
globalThis.document = Object.assign(new EventTarget(), { hidden: false })
globalThis.location = { href: 'http://localhost:4190/', protocol: 'http:' }
const sky = new Sky(
  () => {},
  () => 'old-town',
  () => {},
)
stream.attach(sky)
let clock = 0
function runMinute(moving, paused = false) {
  packets.length = 0
  for (let i = 0; i < 3600; i++) {
    if (moving) p.x += 1 / 60
    stream.tick(p, ++clock / 60, paused)
  }
  return packets.length
}
p.visit(oldTown)
stream.tick(p, 0, false)
assert.equal(links.size, 1)
const main = links.get(cellAt(p.x, p.z))
main.onopen()
assert.equal(packets.length, 1)
main.push({ self: 'a', reset: true, interval: 0 })
const count = links.get(null)
count.onopen()
count.onmessage({ data: '{"total":11}' })
assert.equal(sky.directory.total, 11)
assert.equal(stream.remote.size, 0)
const alone = runMinute(true)
assert.equal(alone, 0)
main.push({ interval: intervalFor(300), sample: true })
const nearby = runMinute(true)
assert(nearby > 210 && nearby <= 300)
main.push({ interval: intervalFor(2000) })
const middle = runMinute(true)
assert(middle > 60 && middle <= 75)
main.push({ interval: intervalFor(4500) })
const distant = runMinute(true)
assert(distant > 25 && distant <= 30)
p.speed = 0
const still = runMinute(false),
  paused = runMinute(false, true)
assert(still <= 1 && paused <= 1)

p.x = 3990
p.z = 8000
stream.tick(p, ++clock, false)
const other = links.get('0,0')
other.onopen()
other.push({ interval: 0, reset: true, self: 'a' })
const remote = { ...leader, x: 3998, y: p.y, z: p.z, sequence: 7 }
main.push({ updates: [['b', remote]] })
assert.equal(stream.remote.size, 1)
main.push({ gone: ['b'] })
assert.equal(stream.remote.size, 1)
other.push({ updates: [['b', { ...remote, sequence: 8, x: 4002 }]] })
main.push({ updates: [['b', remote]] })
assert.equal(stream.remote.get('b').x, 4002)
assert.equal(stream.remote.size, 1)
p.x = 4020
stream.tick(p, ++clock, false)
assert.equal(packets.at(-1).x, p.x)
assert.equal(links.get(null), count)
stream.attach()
assert.equal(sky.directory.total, undefined)
assert.equal(links.size, 0)
assert.equal(stream.remote.size, 0)
console.log('跟随、手动接管、跨区接力通过。每分钟位置消息数（模拟 60 FPS）', {
  alone,
  nearby,
  middle,
  distant,
  still,
  paused,
})
