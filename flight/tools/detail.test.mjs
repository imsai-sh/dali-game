import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { checkModel } from '../src/shore/glb.mjs'

export async function checkDetails(api, world) {
  const {
    stops,
    validate,
    validateStreets,
    placements,
    character,
    Route,
    lots,
    Physics,
    initPhysics,
    neighborhood,
    Pilot,
    Travel,
  } = api
  const r = stops.find((r) => r.id === 'xizhou')
  const q = r.promenade
  const detail = q.detail
  const model = detail.models[0]
  const dir = 'public/world/regions/' + r.id + '/'
  const town = JSON.parse(gunzipSync(readFileSync(dir + 'town.bin')))
  for (const patch of [
    { version: 2 },
    { frontage: { width: [0, 0] } },
    { planting: { spacing: [-2, 5], flowering: 2 } },
    { finishes: { walls: ['red'] } },
    { models: [{ ...model, file: '../a.glb' }] },
    { models: [{ ...model, boxes: [[0, 0, 1, 1, 10, 0]] }] },
  ])
    assert.throws(() =>
      validate(
        { ...r, promenade: { ...q, detail: { ...detail, ...patch } } },
        r.id,
      ),
    )
  const missing = { ...r.streets.places }
  delete missing[model.at]
  assert.throws(() => validateStreets(r, { ...r.streets, places: missing }))
  const bytes = readFileSync(dir + model.file)
  checkModel(bytes)
  assert.throws(() => checkModel(bytes.subarray(0, 30)))
  const glb = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    '',
  )
  const bounds = new T.Box3().setFromObject(glb.scene)
  assert(bounds.max.y > 7 && bounds.max.x < model.reserve[0])
  const route = new Route(r)
  const [arch] = placements(route)
  const [e, n] = route.world(arch.x, arch.s)
  assert(
    Math.hypot(
      e - r.streets.places[model.at][1],
      n - r.streets.places[model.at][2],
    ) < 0.001,
  )
  const records = lots(route, town)
  assert(records.shops.length > 65 && records.plans.length >= 270)
  assert(!records.homes.some((h) => arch.inside(h.x, h.s)))
  const measured = records.plans.find((p) => detail.overrides[p.id])
  assert.equal(
    character(measured.seed, false, false, measured.finish).lime,
    0xfffbec,
  )
  const alt = structuredClone(r)
  alt.promenade.detail.frontage.modern = 1
  alt.promenade.detail.frontage.thirdFloor = 1
  alt.promenade.detail.finishes.walls = ['#f5eace']
  const alternate = lots(new Route(alt), town)
  assert.deepEqual(
    alternate.shops.map((b) => [b.x, b.s, b.seed]),
    records.shops.map((b) => [b.x, b.s, b.seed]),
  )
  assert(
    alternate.shops.every(
      (b) =>
        !b.facade.historic && b.floors === 3 && b.facade.plaster === 0xf5eace,
    ),
  )
  assert.deepEqual(
    lots(new Route(structuredClone(r)), town).shops,
    records.shops,
  )
  // Dropping an unavailable optional asset must remove all associated solids.
  const omitted = new Route(r)
  omitted.landmarks = []
  const doc = globalThis.document
  await initPhysics()
  const empty = new Physics(omitted)
  try {
    empty.populate({
      shops: [],
      homes: [],
      piers: [],
      lanes: [],
      copse: [],
      plans: [],
    })
    const [x, s] = arch.point(2.14, 0)
    assert(empty.clear({ x, s, y: 0.024, yaw: 0 }))
  } finally {
    empty.dispose()
  }
  const physics = new Physics(route)
  try {
    globalThis.document = {
      createElement: () => ({
        getContext: () => new Proxy({}, { get: () => () => {} }),
      }),
    }
    const view = neighborhood(
      new T.Scene(),
      route,
      records,
      '',
      {},
      physics,
      new T.MeshBasicMaterial(),
    )
    physics.populate({ ...records, copse: view.copse })
    for (const { x, s } of records.junctions)
      physics.box(x, s, 0.11, 0.11, 3.25)
    const pilot = new Pilot(world)
    const travel = new Travel(pilot, route, () => {}, physics)
    for (const key of [...Object.keys(q.scenes), 'home']) {
      travel.start(key, 0)
      assert(
        travel.overDistrict && physics.clear(travel.at),
        '出生点被挡 ' + key,
      )
    }
    const pass = (x, s, y = 0.024) => {
      const pose = { x, s, y, yaw: 0 }
      physics.stream(pose)
      return physics.clear(pose)
    }
    for (const u of [-3.62, 0, 3.62])
      for (let v = -2; v < 2; v += 0.1)
        assert(pass(...arch.point(u, v)), '门洞受阻 ' + u)
    for (const u of [-5.1, -2.14, 2.14, 5.1]) assert(!pass(...arch.point(u, 0)))
    assert(!pass(arch.x, arch.s, 6))
    for (const b of records.shops)
      for (let u = -0.81; u < b.depth - 0.4; u += 0.19)
        assert(pass(b.x + b.side * u, b.s), '商铺通行失败 ' + [b.x, b.s, u])
    const [fx, , fz] = r.view
    const [ax, az] = route.local(fx, fz)
    assert(
      arch.inside(ax, az) && pass(ax, az) && physics.support(ax, az, 80) < 0.2,
      '地图到达点未对准广场',
    )
    travel.start(r.id, 0)
    travel.lift(100, false, true)
    assert.equal(pilot.mode, 'fly')
    travel.land(true)
    assert.equal(pilot.mode, 'walk')
    assert(physics.clear(travel.at))
    for (const sign of [-1, 1]) {
      travel.start('shishang', 0)
      pilot.yaw = pilot.heading = route.heading + (sign < 0 ? Math.PI : 0)
      travel.toggle()
      let best = 0
      for (let j = 0; j < 2300; j++) {
        travel.step(0.08)
        best = Math.max(best, sign * travel.at.s)
        if (best > Math.abs(sign > 0 ? route.max : route.min) - 1) break
      }
      assert(
        best > Math.abs(sign > 0 ? route.max : route.min) - 1,
        '市上街自动漫游受阻 ' + best,
      )
    }
    console.log(
      '喜洲街区、数据换装、地标三门通行及碰撞、商铺、双向漫游及起降通过',
      {
        metres: Math.round(route.length),
        plans: records.plans.length,
        shops: records.shops.length,
        homes: physics.sites.length,
      },
    )
  } finally {
    physics.dispose()
    if (doc === undefined) delete globalThis.document
    else globalThis.document = doc
  }
}
