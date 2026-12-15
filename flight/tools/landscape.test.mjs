import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import * as T from 'three'

export async function checkLandscapes(api, world) {
  const {
    initPhysics,
    Route,
    Physics,
    Travel,
    Pilot,
    stops,
    lots,
    neighborhood,
    validate,
  } = api
  const original = globalThis.document
  await initPhysics()
  const destinations = [
    'old-town',
    'xizhou',
    'longkan',
    'putuo',
    'caicun',
    'xiaguan',
    'wase',
    'shuanglang',
    'haishe',
    'cangshan',
    'erhai',
  ]
  for (const id of destinations) {
    const region = stops.find((r) => r.id === id)
    assert(region && (region.promenade || region.skim), id)
  }
  const lake = stops.find((r) => r.id === 'erhai')
  assert.throws(() => validate({ ...lake, skim: [90000, 0, 0] }, lake.id))
  let length = 0,
    scenes = 0
  for (const r of stops) {
    const q = r.promenade
    if (!q?.city?.setting) continue
    for (const bad of [
      { ground: [] },
      { ground: [[[1, 2, 3, 4, 5, 6]]] },
      { ground: [[[0, 1, 0, 1, 0, 1, 0]]] },
      { sides: [1, 1] },
      { setting: 'unknown' },
    ]) {
      assert.throws(() =>
        validate(
          { ...r, promenade: { ...q, city: { ...q.city, ...bad } } },
          r.id,
        ),
      )
    }
    const d = JSON.parse(
      gunzipSync(readFileSync('public/world/regions/' + r.id + '/town.bin')),
    )
    const route = new Route(r, world)
    length += route.length
    const blocks = lots(route, d)
    const again = lots(route, { ...d, trees: d.trees.slice().reverse() })
    assert.deepEqual(again.shops, blocks.shops)
    if (q.city.sides.length) assert(blocks.shops.length, r.id)
    else assert.equal(blocks.shops.length, 0)
    const physics = new Physics(route)
    try {
      globalThis.document = {
        createElement: () => ({
          getContext: () => new Proxy({}, { get: () => () => {} }),
        }),
      }
      const scene = new T.Scene()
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
      if (q.city.setting === 'river') {
        assert(blocks.bridges.length)
        for (const deck of blocks.bridges) {
          const [x, s] = deck
            .slice(0, 4)
            .reduce(([a, b], [e, n]) => [a + e / 4, b + n / 4], [0, 0])
          assert(blocks.onBridge(x, s))
          assert.equal(physics.surface(x, s).name, '桥面')
          assert(
            !blocks.copse.some((tree) => blocks.onBridge(tree.x, tree.s, 0)),
          )
        }
      }
      const pilot = new Pilot(world),
        travel = new Travel(pilot, route, () => {}, physics)
      for (const view of Object.keys(q.scenes)) {
        travel.start(view, 0)
        const a = travel.at
        assert(physics.clear(a) && travel.overDistrict, view)
        assert(
          Math.abs(a.y - route.level(a.x, a.s)) < 1 &&
            !physics.surface(a.x, a.s).water,
          view,
        )
        scenes++
      }
      travel.start(r.id, 0)
      travel.lift(100, false, true)
      assert.equal(pilot.mode, 'fly', r.id)
      travel.descend(true)
      assert.equal(pilot.mode, 'walk', r.id)
      // Use the actual world-space approach and let the full transfer run.
      assert(pilot.flyTo(stops.indexOf(r), undefined, true))
      for (let i = 0; i < 420 && pilot.flight; i++) travel.step(0.04)
      assert(!pilot.flight && travel.overDistrict, r.id)
      travel.descend()
      for (let i = 0; i < 320 && travel.transfer; i++) travel.step(0.04)
      assert.equal(pilot.mode, 'walk', r.id)
      assert(physics.clear(travel.at), r.id)
      for (let s = route.min; s <= route.max; s += 0.5) {
        const x = route.bend(s),
          a = { s, x, y: physics.surface(x, s).y, yaw: 0 }
        physics.stream(a)
        assert(physics.clear(a), r.id + ' at ' + s)
      }
      // An open-water descent must not teleport back into the last town.
      const [x, z] = lake.skim
      pilot.x = x
      pilot.z = z
      pilot.y = 100
      travel.descend(true)
      assert(travel.outside && pilot.mode === 'walk')
      assert.equal(pilot.y, 0)
      travel.lift(50, false, true)
      assert.deepEqual([pilot.x, pilot.y, pilot.z], [x, 50, z])
    } finally {
      globalThis.document = original
      physics.dispose()
    }
  }
  assert(length > 6000 && scenes >= 40)
  console.log('街景与步道新增主线', Math.round(length), '米，地面机位', scenes)
}
