import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import * as T from 'three'

export async function checkCity(
  {
    stops,
    validateStreets,
    Route,
    lots,
    neighborhood,
    Physics,
    initPhysics,
    Pilot,
    Travel,
  },
  world,
) {
  const region = stops.find((r) => r.id === 'old-town')
  const route = new Route(region),
    q = route.config
  assert.throws(() =>
    validateStreets(region, {
      ...region.streets,
      roads: region.streets.roads.filter(([id]) => id !== q.city.links[0]),
    }),
  )
  assert(route.length > 1450 && route.length < 1490)
  const pack = JSON.parse(
    gunzipSync(readFileSync('public/world/regions/old-town/town.bin')),
  )
  const blocks = lots(route, pack)
  const rebuilt = lots(route, { ...pack, trees: pack.trees.slice().reverse() })
  assert.deepEqual(blocks.shops, rebuilt.shops)
  assert(blocks.shops.length > 110 && blocks.plans.length > 950)
  assert(
    blocks.shops.some((b) => b.side === -1) &&
      blocks.shops.some((b) => b.side === 1),
  )
  assert.equal(blocks.gates.length, 7)
  for (const [plan, id] of Object.entries(q.city.gatePlans)) {
    assert(blocks.gates.some((g) => g.id === id && g.plan === plan))
    assert(!blocks.plans.some((p) => p.id === plan))
  }
  for (const name of ['人民路', '洋人街', '玉洱路', '红龙井'])
    assert(
      blocks.junctions.some((j) => j.name === name),
      name,
    )
  const scene = new T.Scene()
  const doc = globalThis.document
  await initPhysics()
  const physics = new Physics(route)
  try {
    // Occlusion is a canvas drawing, the geometry and colliders are real.
    globalThis.document = {
      createElement: () => ({
        getContext: () => new Proxy({}, { get: () => () => {} }),
      }),
    }
    const town = neighborhood(
      scene,
      route,
      blocks,
      '',
      {},
      physics,
      new T.MeshBasicMaterial(),
    )
    physics.populate({ ...blocks, copse: town.copse })
    for (const { x, s } of blocks.junctions) physics.box(x, s, 0.11, 0.11, 3.25)
    const pilot = new Pilot(world)
    const travel = new Travel(pilot, route, () => {}, physics)
    for (const view of [...Object.keys(q.scenes), 'home']) {
      travel.start(view, 0)
      assert(physics.clear(travel.at), view)
      assert(travel.overDistrict)
      if (view === 'renmin') assert(travel.surface.includes('人民路'))
    }
    const clear = (x, s) => {
      const pose = { x, s, y: 0.024, yaw: 0 }
      physics.stream(pose)
      assert(physics.clear(pose), '通道被堵 ' + JSON.stringify(pose))
    }
    for (const b of blocks.shops) {
      for (let u = -1.2; u < b.depth - 0.41; u += 0.19)
        clear(b.x + b.side * u, b.s)
      assert.equal(physics.surface(b.x + b.side, b.s).name, b.label + ' · 店内')
    }
    for (const g of blocks.gates) {
      for (let u = -g.l / 2; u <= g.l / 2; u += 0.2)
        clear(g.x + Math.sin(g.a) * u, g.s + Math.cos(g.a) * u)
      const d = (g.opening + g.d / 2) * 0.5
      assert(
        !physics.clear({
          x: g.x + Math.cos(g.a) * d,
          s: g.s - Math.sin(g.a) * d,
          y: 0.024,
          yaw: 0,
        }),
      )
    }
    // Use the same automatic movement as the F key, including stepping,
    // streaming and the turn at the far end.
    travel.start('south-gate', 0)
    travel.toggle()
    let peak = -Infinity
    for (let frame = 0; frame < 7000; frame++) {
      travel.step(0.08)
      peak = Math.max(peak, travel.at.s)
      if (peak > route.max - 2 && travel.at.s < route.max - 8) break
    }
    assert(peak > route.max - 2, '自动漫游中断 ' + peak)
    assert.equal(pilot.mode, 'walk')
    travel.start('renmin', 0)
    travel.toggle()
    for (let j = 0; j < 5100 && travel.at.x < 1040; j++) travel.step(0.08)
    assert(travel.at.x >= 1040, '人民路东行受阻 ' + JSON.stringify(travel.at))
    assert.equal(pilot.mode, 'walk')
    travel.start('old-town', 0)
    travel.lift(100, false, true)
    assert.equal(pilot.mode, 'fly')
    travel.land(true)
    assert.equal(pilot.mode, 'walk')
    assert(physics.clear(travel.at))
    console.log('古城南北穿行、人民路至洱海门、门洞、店铺与起降通过', {
      metres: Math.round(route.length),
      plans: blocks.plans.length,
      gates: blocks.gates.length,
      shops: blocks.shops.length,
      homes: physics.sites.length,
    })
  } finally {
    if (doc === undefined) delete globalThis.document
    else globalThis.document = doc
    physics.dispose()
  }
}
