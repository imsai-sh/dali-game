import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'

export async function checkShore(
  {
    Physics,
    initPhysics,
    nearPedestrian,
    Route,
    Travel,
    lots,
    Pilot,
    stops,
    validate,
    validateStreets,
    validState,
    point,
    local,
  },
  world,
) {
  const region = stops.find((r) => r.id === 'longkan')
  const q = region.promenade
  const pack = JSON.parse(
    gunzipSync(readFileSync('public/world/regions/longkan/town.bin')),
  )
  const r = new Route(region),
    base = lots(r, pack)
  assert.deepEqual(lots(r, pack), base)
  assert.equal(base.plans.length, pack.plans.length)
  const alternate = lots(
    new Route({ ...region, promenade: { ...q, architecture: undefined } }),
    pack,
  )
  assert(alternate.shops.every((b) => !b.facade))
  assert.deepEqual(
    base.shops.map((b) => ({ ...b, facade: undefined })),
    alternate.shops,
  )
  assert.equal(new Set(base.shops.map((b) => b.facade.family)).size, 5)
  assert.equal(new Set(base.shops.map((b) => b.facade.roof)).size, 3)
  assert(
    base.plans.find((b) => b.id === q.waterfront.design.wharfHouse)?.lakeside,
  )
  assert(
    base.homes.some((b) => b.site?.lakeside) &&
      base.homes.some((b) => !b.lakeside),
  )
  assert.throws(() =>
    validate(
      { ...region, promenade: { ...q, architecture: 'unknown' } },
      region.id,
    ),
  )
  const legacy = new Route({
    ...region,
    promenade: { ...q, waterfront: undefined },
  })
  const oldLots = lots(legacy, pack)
  assert(
    oldLots.shops.length > 55 &&
      oldLots.pleins.length > 30 &&
      oldLots.lanes.length > 90,
  )
  assert(r.survey && !legacy.survey)
  const allowed = oldLots.shops.filter(
    (b) => !r.survey.inPark(b.x + b.depth / 2, b.s),
  )
  assert.deepEqual(base.shops, allowed)
  assert.equal(base.pleins.length, allowed.filter((b) => b.yard).length)
  assert(base.lanes.length > 90 && allowed.length < oldLots.shops.length)
  assert(base.homes.every((h) => !r.survey.inPark(h.x, h.s)))
  assert(base.plans.every((p) => p.outline.every(([x, s]) => x >= r.shore(s))))
  assert.throws(() =>
    validate(
      {
        ...region,
        promenade: { ...q, waterfront: { ...q.waterfront, openWater: [] } },
      },
      region.id,
    ),
  )
  assert.equal(r.survey.trees.length, 16)
  for (const { id, x, s } of r.survey.trees) {
    const [, u, v] = q.waterfront.trees.find((t) => t[0] === id)
    const [a, b] = r.world(x, s)
    assert(Math.hypot(a - u, b - v) < 1e-6)
    assert(!base.copse.some((t) => Math.hypot(t.x - x, t.s - s) < 4))
  }
  assert(r.length > 1300 && r.length < 1350)
  assert.throws(() =>
    validate({ ...region, promenade: { ...q, bank: [] } }, region.id),
  )
  assert.throws(() =>
    validateStreets(
      { ...region, promenade: { ...q, way: 'missing' } },
      region.streets,
    ),
  )
  for (const [i, plan] of base.plans.entries()) {
    const [id, ring] = pack.plans[i]
    assert.equal(id, plan.id)
    for (const [j, corner] of plan.outline.entries()) {
      const [a, b] = r.world(...corner)
      assert(Math.hypot(a - ring[j][0], b - ring[j][1]) < 1e-6)
    }
  }
  for (const [x, z] of region.streets.roads
    .find(([id]) => id === q.way)[2]
    .slice(q.first, q.last + 1)) {
    const [u, s] = r.local(x, z)
    assert(Math.abs(u - r.bend(s)) < 1.25)
    assert(Math.abs(r.lateral(r.road(s, 1.35), s) - 1.35) < 1e-6)
    assert(r.shore(s) <= r.road(s, -5.2))
  }
  await initPhysics()
  const physics = new Physics(r)
  physics.populate(base)
  for (const { x, s, h, depth, facade } of base.shops) {
    const roof = physics.support(x + depth / 2, s, 40)
    assert(
      Math.abs(roof - (h + facade.rise)) < 0.03,
      'roof ' + s + ' ' + roof + ' vs ' + (h + facade.rise),
    )
    for (const y of facade.balconies) {
      assert(
        Math.abs(
          physics.support(x - facade.projection * 0.55, s, y + 0.6) - y,
        ) < 0.03,
      )
    }
  }
  const { survey } = r
  assert.equal(physics.surface(...survey.lookout).name, '观景台')
  assert.equal(physics.surface(...survey.wallPoint(0, 4)).name, '古渡广场')
  const across = (u, y) => {
    const [x, s] = survey.wallPoint(u, 2),
      a = survey.wall[2]
    return physics.ray(x, y, s, -Math.cos(a), 0, Math.sin(a), 4)
  }
  assert(across(0, 0.65) < 2 && across(0, 0.65) > 1)
  for (const u of [-4.7, 4.7]) {
    assert.equal(across(u, 0.65), 4)
    assert(across(u, 3.6) < 2)
  }
  const p = new Pilot(world),
    travel = new Travel(p, r, () => {}, physics)
  const step = (dt = 1 / 60) => {
    travel.step(dt)
    const a = travel.at
    assert(
      validState({
        mode: p.mode,
        skin: p.skin,
        version: 1,
        sequence: 1,
        time: 0,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        roll: p.roll,
        speed: p.speed,
        paused: p.paused,
      }),
    )
    assert(Number.isFinite(a.y) && a.y >= -r.config.deck)
    return a
  }
  const run = (n) => {
    for (let i = 0; i < n; i++) step()
  }
  travel.start('', 0)
  assert.equal(p.mode, 'walk')
  const opening = travel.camera(1.6)
  assert(r.lateral(opening.actor.x, opening.actor.s) < -3.1)
  assert(!opening.hideActor && opening.s < opening.actor.s - 2)
  assert.equal(p.skin, 'cloud')
  const startYaw = p.yaw
  travel.view(100, 20)
  assert.equal(startYaw, p.yaw)
  step()
  assert(p.yaw > startYaw && p.yaw < p.heading, '拖动视角需有阻尼')
  run(72)
  assert(Math.abs(p.heading - p.yaw) < 0.001)
  travel.start('', 0)

  const press = (key, frames) => {
    p.keys.add(key)
    run(frames)
    p.clear()
  }
  // Stream every eligible lot once. Sample the entire flight and the
  // return gallery for the next flight, including the smallest houses.
  assert(physics.sites.length > base.homes.length * 0.93)
  assert.throws(() =>
    validate({ ...region, promenade: { ...q, homeNames: [''] } }, region.id),
  )
  const originalSize = physics.world.colliders.len()
  let flights = 0,
    maxActive = 0,
    rooms = 0
  const pose = (h, u, v, y = h.floor) => ({
    ...point(h, u, v),
    y,
    yaw: h.yaw,
    pitch: 0,
  })
  for (const h of physics.sites) {
    physics.stream({ ...h, y: 0 })
    const a = Array.from(physics.active.values()).find((a) => a.plan.site === h)
    assert(a && a.plan.stairs.length === h.floors - 1)
    const plan = a.plan
    const furnishing = plan.parts.filter((p) =>
      [
        'sofa',
        'tea',
        'bed',
        'single',
        'nightstand',
        'desk',
        'kitchen',
        'shelf',
        'bath',
        'cabinet',
        'plant',
        'bench',
        'table',
      ].includes(p.kind),
    )
    assert(
      furnishing.some((p) => p.kind === 'bed' || p.kind === 'single'),
      '保留可睡眠空间',
    )
    for (const [i, item] of furnishing.entries()) {
      for (const other of furnishing.slice(i + 1)) {
        if (other.y !== item.y) continue
        assert(
          Math.abs(item.u - other.u) >= (item.w + other.w) * 0.5 - 0.01 ||
            Math.abs(item.v - other.v) >= (item.d + other.d) * 0.5 - 0.01,
          '家具重叠 ' + item.kind + ' ' + other.kind,
        )
      }
    }
    maxActive = Math.max(maxActive, physics.active.size)
    rooms += plan.rooms.length
    const { start, end, axis, half, rise, floor, depth, floors } = h
    const porch = point(h, axis, -0.65)
    const entrance = pose(h, axis, -0.65, physics.surface(porch.x, porch.s).y)
    assert(physics.clear(entrance, false), '门前应留出步行空间')
    assert(travel.edge(entrance) > 110)
    const check = (u, v, y) => {
      const position = pose(h, u, v, y)
      assert(
        physics.clear(position, false),
        h.name + ' 通道阻挡 ' + [h.x, h.s, u, v, y],
      )
      const support = physics.support(position.x, position.s, y + 0.23)
      assert(Math.abs(y - support) < 0.012, '落脚面与楼层不符')
    }
    for (let l = 0; l < floors; l++) {
      const base = floor + l * rise,
        side = axis ? -Math.sign(axis) : h.flip
      if (l < floors - 1) flights++
      for (let v = 0.55; v < depth - 0.46; v += 0.24) {
        if (l < floors - 1 || l === 0)
          check(
            axis,
            v,
            base +
              (floors === 1
                ? 0
                : rise * Math.max(0, Math.min(1, (v - start) / (end - start)))),
          )
        if (l > 0 && l < floors - 1) check(axis + side * (half + 0.54), v, base)
      }
      if (l > 0)
        for (let u = 0; u < half + 0.61; u += 0.18)
          check(axis + side * u, end + 0.62, base)
    }
  }
  physics.stream({ x: 0, s: 0, y: 100 })
  assert.equal(physics.active.size, 0)
  assert.equal(physics.world.colliders.len(), originalSize)
  assert(maxActive < 24)
  console.log(
    '住宅布局',
    physics.sites.length,
    '栋，空间',
    rooms,
    '个，楼梯',
    flights,
    '段，静态抽样时最多同时载入',
    maxActive,
    '栋',
  )
  for (const view of ['grove', 'courts']) {
    travel.start(view, 0)
    assert.equal(p.mode, 'walk')
    assert(physics.clear(travel.at, false), view + ' 机位应可步行')
    const { x, s } = travel.at
    press('KeyW', 18)
    assert(Math.hypot(travel.at.x - x, travel.at.s - s) > 0.12)
  }
  travel.start('home', 0)
  const front = travel.at
  press('KeyW', 87)
  run(30)
  const entrance = travel.at
  const h = physics.doorAt(entrance).a.plan.site
  const where = () => local(h, travel.at.x, travel.at.s)
  assert(travel.interact() && physics.doorAt(entrance).closed)
  press('KeyW', 86)
  run(24)
  assert(where().v < 0 && where().v > -0.5)
  travel.place({ ...front, y: 65 })
  assert.equal(physics.active.size, 0)
  travel.place(entrance)
  assert(physics.doorAt(entrance).closed)
  assert(travel.interact())
  travel.place(pose(h, h.axis, 0.03))
  travel.interact()
  assert(!physics.doorAt(travel.at).closed, '人在门洞时不应被门夹住')
  travel.place(front)
  p.touch.thrust = 1
  run(328)
  p.clear()
  run(30)
  assert.equal(physics.location(travel.at)?.level, 1)
  travel.lift()
  assert(!travel.transfer && p.mode === 'walk')
  press('KeyS', 336)
  run(30)
  assert(where().v < -3.9 && travel.at.y < 0.1)
  travel.visitHome()
  run(440)
  assert.equal(p.mode, 'walk')
  assert(Math.hypot(travel.at.x - front.x, travel.at.s - front.s) > 10)
  for (const [view, title] of [
    ['lounge', '会客厅'],
    ['upstairs', '卧房'],
  ]) {
    travel.start(view, 0)
    assert.equal(physics.location(travel.at)?.title, title)
    assert(physics.clear(travel.at, false), '室内需要留出精灵净空')
  }
  travel.start('loft', 0)
  press('KeyW', 76)
  run(20)
  const loft = physics.doorAt(travel.at).a.plan.site
  assert(loft.floors >= 3)
  const floorAt = () => physics.location(travel.at)?.level
  const walkTo = (key, coord, target) => {
    const value = () => local(loft, travel.at.x, travel.at.s)[coord]
    const direction = Math.sign(target - value())
    p.keys.add(key)
    for (let i = 0; i < 400 && direction * (target - value()) > 0.018; i++)
      step()
    p.clear()
    run(20)
    assert(
      Math.abs(value() - target) < 0.23,
      '三层住宅通行 ' + [key, coord, target, value()],
    )
  }
  walkTo('KeyW', 'v', loft.end + 0.52)
  assert.equal(floorAt(), 1)
  walkTo('KeyD', 'u', loft.half + 0.65)
  walkTo('KeyS', 'v', 0.91)
  walkTo('KeyA', 'u', 0)
  walkTo('KeyW', 'v', loft.end + 0.52)
  assert.equal(floorAt(), 2)
  for (const wide of [true, false]) {
    const site = physics.sites.find(
      (h) =>
        h.floors === 1 &&
        h.depth > 7 &&
        h.garden >= 5 &&
        (wide ? h.entry > 1.1 : h.entry < 0.9),
    )
    assert(site)
    const start = pose(site, site.axis, -3)
    travel.start('', 0)
    travel.place(start)
    travel.place({ ...start, y: physics.surface(start.x, start.s).y })
    press('KeyW', 175)
    assert(local(site, travel.at.x, travel.at.s).v > 1.5, '精灵穿过宽窄门洞')
  }
  travel.start('', 0)
  const stopped = { x: 0, s: 0, y: 0.114, yaw: 0 }
  assert(nearPedestrian(stopped, 0.5, 0.1))
  assert(!nearPedestrian(stopped, 1.2, 0))
  assert(!nearPedestrian({ ...stopped, y: 2 }, 0, 0))
  const wall = physics.box(0, 1.8, 7, 0.1, 4)
  press('KeyW', 150)
  assert(travel.at.s < 1.46 && travel.at.s > 1.33)
  physics.remove(wall)
  press('Space', 20)
  run(65)
  const hover = travel.at.y
  assert(hover > 0.95 && p.mode === 'fly')
  run(45)
  assert(Math.abs(travel.at.y - hover) < 0.0001, '悬停不漂移')
  p.touch.lift = -1
  run(45)
  p.clear()
  assert(Math.abs(travel.at.y - 0.114) < 0.002 && p.mode === 'walk')
  p.touch.turn = -1
  run(250)
  p.clear()
  assert(r.lateral(travel.at.x, travel.at.s) < -6.5)
  assert(travel.surface.includes('掠水'))
  press('KeyD', 235)
  assert(travel.at.y >= 0)
  travel.start('lane', 0)
  assert.equal(p.mode, 'walk')
  const startLane = travel.at
  p.keys.add('ShiftLeft')
  press('KeyW', 212)
  assert(Math.hypot(travel.at.x - startLane.x, travel.at.s - startLane.s) > 14)
  travel.start('cafe', 0)
  press('KeyW', 188)
  assert.equal(travel.surface, '村巷')
  const inn = base.shops.find(
    (b) => b.s > 0 && !b.yard && !b.arcade && b.i % 3 !== 1,
  )
  const narrow = base.shops.find((b) => b.s > 0 && !b.arcade && b.i % 3 === 1)
  travel.start('inn', 0)
  p.keys.add('ShiftLeft')
  press('KeyW', 140)
  const insideX = travel.at.x - inn.x
  assert(insideX > 5.9 && insideX < 8.38, '店内后墙 ' + insideX)
  assert(travel.surface.includes('店内'))
  travel.lift()
  assert.equal(p.mode, 'walk')
  const ceiling =
    physics.ray(travel.at.x, travel.at.y + 0.474, travel.at.s, 0, 1, 0, 20) +
    travel.at.y +
    0.474
  press('Space', 180)
  assert(travel.at.y + 0.73 <= ceiling + 0.025, '不能飞穿天花板')
  press('KeyQ', 170)
  press('KeyS', 290)
  assert(travel.at.x < inn.x)
  travel.start('narrow', 0)
  press('KeyW', 130)
  assert(travel.at.x > narrow.x)
  travel.start('yard', 0)
  press('KeyW', 274)
  assert(travel.surface.includes('店内'))
  travel.start('yard', 0)
  const yard = travel.at
  travel.lift(50, false, true)
  travel.land()
  run(240)
  assert(Math.hypot(travel.at.x - yard.x, travel.at.s - yard.s) < 0.01)
  assert(travel.surface.includes('后院'))
  travel.place({ ...yard, y: 800 })
  p.mode = 'fly'
  travel.land()
  run(380)
  assert.equal(travel.surface, '花房 · 后院')
  assert.equal(p.mode, 'walk')
  travel.start('inside', 0)
  const roof = travel.at
  travel.place({ ...roof, y: 60 })
  p.mode = 'fly'
  travel.land(true)
  assert.equal(travel.surface, '屋顶')
  press('KeyW', 240)
  run(120)
  assert(travel.at.y < 0.2, '从屋顶自由落地')
  travel.start('', 0)
  travel.place({ x: 500, s: 2, y: -0.092, pitch: 0, yaw: 0 })
  const fence = physics.box(500, 11, 10, 0.025, 2)
  p.keys.add('ShiftLeft')
  p.keys.add('KeyW')
  for (let i = 0; i < 45; i++) step(0.08)
  assert(travel.at.s < 10.8 && travel.at.s > 10.5, '快速移动撞薄墙')
  p.clear()
  physics.remove(fence)
  press('KeyW', 80)
  assert(travel.at.s > 11)
  travel.start('', 0)
  p.touch.lift = 1
  run(60)
  p.clear()
  run(70)
  assert(p.mode === 'fly' && travel.at.y > 3)
  const air = travel.at
  p.touch.turn = 1
  run(24)
  p.clear()
  assert(
    travel.at.x > air.x + 0.5 && Math.abs(travel.at.yaw - air.yaw) < 0.001,
    '空中横移',
  )
  travel.start('', 0)
  travel.toggle()
  let north = Infinity,
    south = -Infinity,
    blocks = new Set(),
    last = travel.at.s
  for (let frame = 0; frame < 30000; frame++) {
    const { s } = step(1 / 30)
    blocks.add(Math.floor(s / 64))
    if (Math.abs(s - last) > 1) throw Error('精灵位置跳跃')
    north = Math.min(s, north)
    south = Math.max(s, south)
    last = s
  }
  assert(north < r.min + 4 && south > r.max - 4 && last > 0)
  assert.equal(blocks.size, 20)
  p.paused = true
  run(30)
  assert.equal(travel.at.s, last)
  p.paused = false
  travel.lift(75, true)
  run(240)
  assert.equal(p.mode, 'fly')
  assert.equal(travel.at.y, 75)
  assert(travel.at.x < r.shore(travel.at.s))
  travel.land()
  run(240)
  assert.equal(p.mode, 'walk')
  assert(Math.abs(r.lateral(travel.at.x, travel.at.s)) > 3)
  for (const y of [50, 100, 300]) {
    travel.lift(y)
    run(240)
    assert(Math.abs(travel.at.y - y) < 0.001)
  }
  assert(p.flyTo(stops.findIndex((a) => a.id === 'old-town')))
  run(1000)
  assert(!travel.close)
  travel.land()
  run(1000)
  assert(travel.close && p.mode === 'walk')
  physics.dispose()
  console.log(
    '龙龛体验段',
    r.length.toFixed(1),
    'm，地图轮廓',
    base.plans.length,
    '，推断民居',
    base.homes.length,
    '，沿街铺面',
    base.shops.length,
    '，往返覆盖',
    blocks.size,
    '个街块，触控、碰撞、升空、降落、全图往返通过',
  )
}
