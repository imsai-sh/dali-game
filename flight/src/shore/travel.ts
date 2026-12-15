import { point, type Site, local } from './residences'
import { clamp, mix, gap } from '../land'
import { input, easeRate } from '../motion'
import { Pilot, stops } from '../pilot'
import type { Physics } from './physics'
import { Route } from './route'
import type { Motion, Track } from '../../shared/flight'
import type { Avatar, StreetCamera } from './paint'

type Point = { x: number; s: number; y: number; yaw: number; pitch: number }
type Transfer = {
  from: Point
  to: Point
  mode: Motion
  arc: number
  time: number
  duration: number
}
const ease = (t: number) => t * t * (3 - 2 * t)
export class Travel {
  transfer?: Transfer
  // Outside a loaded street there is no local deck. Retain the same
  // drift controller, changing only the height provider and camera.
  outside = false
  private targetHeight?: number
  get clearance() {
    if (this.outside)
      return Math.max(0, this.p.y - this.p.world.surface(this.p.x, this.p.z))
    const a = this.at
    return a.y - this.route.level(a.x, a.s)
  }
  private stride = 0
  private sign = 1
  private guiding = false
  private cross?: Route['crossings'][number]
  private wide = 0
  private stairLook = 0
  private boom = Infinity
  private reverse = 0
  private fall = 0
  private visited = new Set<Site>()
  get distance() {
    return this.stride
  }
  get surface() {
    const a = this.at
    const room = this.physics.location(a)
    if (room) return room.level + 1 + ' 楼 · ' + room.title
    if (this.p.mode === 'fly') return '空中漫游'
    if (this.clearance > 3.2) return '屋顶'
    return this.physics.surface(a.x, a.s).name
  }
  auto = false
  zoom = 0
  constructor(
    readonly p: Pilot,
    readonly route: Route,
    private hint: (line: string) => void,
    readonly physics: Physics,
  ) {}
  get at(): Point {
    const { p, route } = this
    const [x, s] = route.local(p.x, p.z)
    return {
      x,
      s,
      y: p.y - route.config.deck,
      yaw: p.yaw - route.heading,
      pitch: p.pitch,
    }
  }
  private edge({ x, s }: Point) {
    return this.route.margin(x, s)
  }
  get overDistrict() {
    return this.edge(this.at) >= 94
  }
  get margin() {
    const at = this.at
    return Math.min(420 - at.y + this.route.level(at.x, at.s), this.edge(at))
  }
  get close() {
    return this.margin > 0
  }
  private place(q: Point) {
    const { p, route } = this
    this.physics.stream(q)
    ;[p.x, p.z] = route.world(q.x, q.s)
    p.y = Math.max(0, route.config.deck + q.y)
    p.heading = p.yaw = route.heading + q.yaw
    p.tilt = p.pitch = q.pitch
  }
  start(view: string, alt: number) {
    const { p, route: r } = this
    p.manual()
    this.outside = false
    p.startIndex = stops.indexOf(r.region)
    p.mode = 'walk'
    this.cancel()
    this.stride = 0
    this.boom = Infinity
    this.reverse = this.stairLook = this.wide = 0
    this.visited.clear()
    p.speed = p.throttle = 0
    p.roll = p.rush = p.rising = 0
    p.view = 0
    this.zoom = 0
    this.place({
      x: r.road(0, -3.48),
      s: 0,
      y: 0.114,
      yaw: r.yaw(0) - 0.023,
      pitch: -0.133,
    })
    if (view === 'grove' || view === 'courts') {
      const trees = view === 'grove',
        s = trees ? 66.1 : 56,
        x = r.road(s, trees ? 4.87 : 3.34)
      this.place({
        x,
        s,
        y: this.physics.surface(x, s).y,
        yaw: trees ? r.yaw(s) - 0.137 : 1.15,
        pitch: trees ? -0.065 : -0.09,
      })
    }
    const shop = this.physics.shops.find(
      (b) =>
        b.s > 0 &&
        (view === 'yard'
          ? b.yard && b.i % 3 !== 1
          : view === 'narrow'
            ? b.i % 3 === 1 && !b.arcade
            : view === 'cafe'
              ? b.arcade && b.i === 0
              : (view === 'inn' || view === 'inside') &&
                !b.yard &&
                !b.arcade &&
                b.i % 3 !== 1),
    )
    if (shop) {
      const x =
        shop.x +
        (view === 'inside'
          ? shop.depth * 0.69
          : view === 'yard'
            ? 14.55
            : shop.arcade
              ? -2.58
              : -2.91)
      this.place({
        x,
        s: shop.s,
        y: this.physics.surface(x, shop.s).y,
        yaw: view === 'inside' || view === 'yard' ? -pi / 2 : pi / 2,
        pitch: -0.056,
      })
    }
    if (['home', 'lounge', 'upstairs', 'loft', 'garage'].includes(view))
      this.visitHome(view)
    const scenes = r.config.scenes
    if (
      r.config.city &&
      scenes &&
      !Object.hasOwn(scenes, view) &&
      !['home', 'lounge', 'upstairs', 'loft', 'garage', 'lane'].includes(view)
    )
      view = r.region.id
    if (scenes && Object.hasOwn(scenes, view)) {
      const [x, s, y, yaw, pitch] = scenes[view]
      const floor = this.physics.surface(x, s).y
      const flying = y > 0.7 && y > floor + 0.7
      p.mode = flying ? 'fly' : 'walk'
      this.place({ x, s, y: flying ? y : floor, yaw, pitch })
    }
    if (view === 'lane') {
      const q = this.physics.villageStart()
      if (q) {
        this.place({ ...q, pitch: -0.045 })
      }
    }
    if (view === 'bay' || alt >= 10) this.lift(alt || 75, view === 'bay', true)
    if (view === 'cloud') p.view = 1
  }

  visitHome(view = '') {
    const a = this.at,
      physics = this.physics
    if (
      !view &&
      a.y < 20 &&
      physics.ray(a.x, a.y + 0.474, a.s, 0, 1, 0, 20) < 20
    ) {
      this.hint('请先走到室外，再飞往下一户')
      return
    }
    if (!this.overDistrict || !physics.sites.length) {
      this.hint('附近暂无可拜访的民居')
      return
    }
    const choices = physics.sites.filter(
      (h) =>
        h.garden >= 5 &&
        (view === 'garage'
          ? h.width >= 10 && h.depth > 7 && h.entry > 1.1 && h.floors === 1
          : h.width >= 9.8 &&
            h.width < 14 &&
            h.depth >= 7.8 &&
            h.depth <= 11 &&
            h.floors >= (view === 'loft' ? 3 : 2)) &&
        this.edge({ ...a, ...h }) > 105,
    )
    const dist = (h: Site) => Math.hypot(a.x - h.x, a.s - h.s)
    choices.sort((a, b) => dist(a) - dist(b))
    const home =
      choices.find((h) => !this.visited.has(h) && dist(h) > 12) ?? choices[0]
    if (!home) {
      this.hint('此处没有合适的落点')
      return
    }
    this.visited.add(home)
    const { flip, yaw, floor, rise, axis } = home
    const outside = point(home, axis, -4.65)
    let q = {
      ...outside,
      yaw,
      y: physics.surface(outside.x, outside.s).y,
      pitch: 0.045,
    }
    if (!view) {
      this.zoom = 0
      this.glide(q, 'walk', false)
      this.hint('飞往' + home.name + ' · 从门厅直行上楼，两侧进入房间')
      return
    }
    if (view === 'lounge' || view === 'upstairs') {
      const upper = view === 'upstairs'
      q = {
        ...point(home, flip * 1.59, 0.76),
        y: floor + (upper ? rise : 0),
        yaw: yaw + flip * 0.89,
        pitch: -0.235,
      }
    }
    this.place(q)
    this.wide = 1
  }
  interact() {
    if (!this.physics.doorAt(this.at)) return false
    if (!this.physics.toggleDoor(this.at))
      this.hint('门口有遮挡，退后一点再关门')
    return true
  }
  cancel() {
    this.transfer = undefined
    this.targetHeight = undefined
    this.auto = false
    this.p.manual()
    this.p.throttle = this.p.speed = 0
    this.p.drift.stop()
    this.fall = 0
  }
  private glide(to: Point, mode: Motion, instant: boolean) {
    const { p } = this,
      from = this.at
    this.cancel()
    p.paused = false
    p.clear()
    p.roll = p.rush = p.rising = 0
    p.mode = 'fly'
    const span = Math.hypot(from.x - to.x, from.s - to.s),
      vertical = Math.abs(from.y - to.y)
    const arc = span < 8 ? 0 : Math.min(1050, Math.sqrt(span) * 6)
    this.transfer = {
      from,
      to,
      time: 0,
      duration: instant
        ? 0
        : clamp(1.42 + Math.sqrt(span + vertical) * 0.106, 1.65, 14),
      mode,
      arc,
    }
    this.advance(0)
  }
  private advance(dt: number) {
    const f = this.transfer!
    const u = f.duration ? clamp((f.time += dt) / f.duration, 0, 1) : 1
    const t = ease(u),
      { from: a, to: b } = f
    const prev = this.at
    const q = {
      x: mix(a.x, b.x, t),
      s: mix(a.s, b.s, t),
      y: mix(a.y, b.y, t) + f.arc * 4 * t * (1 - t),
      yaw: a.yaw + gap(a.yaw, b.yaw) * t,
      pitch:
        mix(a.pitch, b.pitch, t) -
        Math.min(f.arc * 0.003, 0.35) * Math.sin(pi * t),
    }
    const [x, z] = this.route.world(q.x, q.s)
    if (f.arc > 0 && !this.close && t > 0 && t < 1)
      q.y = Math.max(
        q.y,
        (this.p.world.floor(x, z) + 92 - this.route.config.deck) *
          Math.min(1, 10 * t, 10 * (1 - t)),
      )
    q.y = Math.min(q.y, 4990 - this.route.config.deck)
    this.p.speed = dt
      ? Math.min(
          4700,
          Math.hypot(q.x - prev.x, q.s - prev.s, q.y - prev.y) / dt,
        )
      : 0
    this.place(q)
    if (u === 1) {
      this.transfer = undefined
      this.p.mode = f.mode
      this.p.speed = this.p.throttle = 0
      this.p.startIndex = stops.indexOf(this.route.region)
      if (f.mode !== 'fly') {
        // A streamed prop or traffic may have moved into the landing spot.
        if (!this.physics.clear(b)) {
          this.makeRoom(b)
          this.place(b)
        }
        if (!this.physics.clear(b)) {
          this.p.mode = 'fly'
          this.place({
            ...b,
            y: Math.max(b.y + 3, this.physics.support(b.x, b.s, 50) + 2),
          })
          this.hint('落点被占用，已在上方悬停')
        }
      }
    }
  }
  // Zero and the touch action always descend locally. Keep the explicit
  // return-to-street transfer separate from a descent in the open world.
  descend(instant = false) {
    if (this.overDistrict) return this.land(instant)
    if (this.close) {
      this.hint('正在过渡到开阔地带，请飞离街区边缘后降落')
      return
    }
    this.openTerrain(0, instant)
  }
  openTerrain(height: number, instant = false) {
    const p = this.p
    this.cancel()
    p.clear()
    p.paused = false
    this.outside = true
    p.mode = 'fly'
    this.targetHeight = height
    p.tilt = height > 50 ? -0.72 : -0.107
    if (instant) {
      p.y = p.world.surface(p.x, p.z) + height
      p.pitch = p.tilt
      this.targetHeight = undefined
      if (!height) p.mode = 'walk'
    }
  }
  private outdoors(dt: number, keys: ReturnType<typeof input>) {
    const p = this.p,
      m = p.drift
    if (keys.active) this.targetHeight = undefined
    m.update(p, dt, this.clearance, keys, this.auto)
    const dx = (Math.sin(p.yaw) * m.forward + Math.cos(p.yaw) * m.right) * dt
    const dz = (-Math.cos(p.yaw) * m.forward + Math.sin(p.yaw) * m.right) * dt
    const radius = Math.max(
      1,
      Math.hypot((p.x + dx) / 15700, (p.z + dz) / 21100),
    )
    const x = (p.x + dx) / radius,
      z = (p.z + dz) / radius
    this.stride += Math.hypot(x - p.x, z - p.z)
    p.x = x
    p.z = z
    const floor = p.world.surface(x, z)
    if (keys.lift > 0) p.mode = 'fly'
    let y = p.mode === 'walk' ? floor : Math.max(floor, p.y + m.up * dt)
    if (this.targetHeight !== undefined) {
      const d = floor + this.targetHeight - p.y
      const step = Math.min(Math.abs(d), dt * (6 + Math.abs(d) * 1.88))
      y = p.y + Math.sign(d) * step
      if (step >= Math.abs(d)) this.targetHeight = undefined
    }
    if (
      y <= floor + 0.001 &&
      keys.lift <= 0 &&
      this.targetHeight === undefined
    ) {
      p.mode = 'walk'
      y = floor
      m.up = 0
    }
    if (this.edge(this.at) > -94) {
      const blend = clamp((this.edge(this.at) + 94) / 94, 0, 1)
      y = Math.max(y, floor + blend * 145)
      p.mode = 'fly'
      this.targetHeight = undefined
    }
    p.speed = p.throttle = Math.hypot(dx, dz, y - p.y) / dt
    p.y = Math.min(4990, Math.max(y, floor))
    if (
      (this.clearance > 406 && this.targetHeight === undefined) ||
      this.close
    ) {
      this.outside = false
      p.mode = 'fly'
    }
  }
  lift(height = 70, bay = false, instant = false) {
    if (!this.close && !this.overDistrict)
      return this.openTerrain(height, instant)
    const a = this.at,
      r = this.route
    const here = this.overDistrict
    if (
      here &&
      a.y < 20 &&
      this.physics.ray(a.x, a.y + 0.474, a.s, 0, 1, 0, 20) < 20
    ) {
      this.hint('头顶有遮挡，移到露天再起飞')
      return
    }
    if (r.config.city) bay = false
    const s = bay ? -42 : here ? a.s : 0
    this.glide(
      {
        x: bay ? r.bend(s) - 95 : here ? a.x : r.bend(0),
        s,
        y: bay ? 75 : height + (here ? r.level(a.x, a.s) : 0),
        yaw: bay ? 1.15 : here ? a.yaw : r.yaw(0),
        pitch: bay
          ? -0.56
          : height >= 250
            ? -0.91
            : height >= 100
              ? -0.828
              : -0.71,
      },
      'fly',
      instant,
    )
  }
  // Choose a clear spot a few metres away and turn toward the other
  // spirit. Never descend through a roof to reach an indoor player.
  meet(other: Track) {
    const r = this.route
    const [x, s] = r.local(other.x, other.z)
    if (r.margin(x, s) < 100 || other.y - r.config.deck > 360 || !this.close)
      return false
    const a = this.at
    if (this.physics.ray(a.x, a.y + 0.5, a.s, 0, 1, 0, 25) < 25) {
      this.hint('头顶有遮挡，移到露天再起飞')
      return true
    }
    for (const turn of [0, 1.57, -1.57, Math.PI, 0.785, -0.785]) {
      const yaw = other.yaw - r.heading + turn
      const q = {
        x: x - Math.sin(yaw) * 3.8,
        s: s - Math.cos(yaw) * 3.8,
        y: other.y - r.config.deck,
        yaw,
        pitch: -0.12,
      }
      this.physics.stream(q)
      const floor = this.physics.support(q.x, q.s, q.y + 1)
      const walk = other.mode === 'walk'
      if (walk && Math.abs(q.y - floor) > 0.8) continue
      q.y = walk ? floor : Math.max(floor, q.y)
      if (
        !this.physics.clear(q) ||
        this.physics.ray(q.x, q.y + 0.5, q.s, 0, 1, 0, 35) < 35
      )
        continue
      this.glide(q, walk ? 'walk' : 'fly', false)
      return true
    }
    return false
  }
  land(instant = false) {
    const a = this.at,
      r = this.route
    const here = this.overDistrict
    if (here && this.p.mode === 'walk' && !this.transfer) return
    const q = here
      ? { ...a }
      : { x: r.road(0, -3.48), s: 0, y: 40, yaw: r.yaw(0), pitch: 0 }
    if (!here && r.config.city) {
      const v = r.config.scenes?.[r.region.id]
      if (v) Object.assign(q, { x: v[0], s: v[1], yaw: v[3] })
    }
    this.physics.stream(q)
    q.y = this.physics.support(q.x, q.s, q.y + 0.08)
    // Reserve space on the same surface if a moving actor is directly
    // beneath the target. Never move the landing through a wall.
    this.makeRoom(q)
    if (!this.physics.clear(q) || (here && q.y > a.y + 0.1)) {
      this.hint('下方有遮挡，挪一点再降落')
      return
    }
    q.pitch = -0.13
    this.zoom = 0
    this.glide(q, 'walk', instant)
  }
  private makeRoom(q: Point) {
    if (
      !this.route.config.city?.setting ||
      this.physics.clear(q) ||
      !this.physics.clear(q, false)
    )
      return
    for (const radius of [0.72, 1.36, 2.06])
      for (let i = 0; i < 10; i++) {
        const dx = Math.sin((i * Math.PI) / 5),
          ds = Math.cos((i * Math.PI) / 5)
        const next = { ...q, x: q.x + dx * radius, s: q.s + ds * radius }
        next.y = this.physics.surface(next.x, next.s).y
        if (Math.abs(next.y - q.y) > 0.13 || !this.physics.clear(next)) continue
        if (this.physics.ray(q.x, q.y + 0.47, q.s, dx, 0, ds, radius) < radius)
          continue
        Object.assign(q, next)
        return
      }
  }
  view(dx: number, dy: number) {
    if (this.transfer) this.cancel()
    this.targetHeight = undefined
    this.auto = false
    this.p.look(dx, dy)
  }
  toggle() {
    if (this.transfer) {
      this.cancel()
      return
    }
    this.targetHeight = undefined
    this.auto = !this.auto
    this.p.paused = false
    const a = this.at,
      r = this.route
    const facing = Math.cos(a.yaw - r.yaw(a.s))
    this.sign = facing < 0 ? -1 : 1
    this.cross = undefined
    if (
      r.config.city &&
      Math.abs(facing) < 0.707 &&
      this.p.mode === 'walk' &&
      a.y < 0.3
    ) {
      this.cross = r.crossings.find(
        (c) => a.x >= c.min && a.x <= c.max && Math.abs(a.s - c.at(a.x)) < 4,
      )
      this.sign = Math.sin(a.yaw) < 0 ? -1 : 1
      this.guiding = !!this.cross
      return
    }
    this.guiding =
      this.p.mode === 'walk' &&
      a.s >= r.min - 0.001 &&
      a.s <= r.max + 0.001 &&
      Math.abs(r.lateral(a.x, a.s)) < 4.75 &&
      a.y < 0.3
  }
  private framing(dt: number, here: Point) {
    let wide = 0,
      tilt = 0
    for (const {
      plan: { site },
    } of this.physics.active.values()) {
      const { u, v } = local(site, here.x, here.s)
      const outside = Math.max(-v, v - site.depth, Math.abs(u) - site.width / 2)
      if (here.y > site.floor + site.rise * site.floors - 0.1) continue
      wide = Math.max(wide, clamp((7 - outside) / 4, 0, 1))
      if (
        site.floors > 1 &&
        Math.abs(u - site.axis) < site.half &&
        v > 0 &&
        v < site.end + 1.25
      ) {
        const direction = Math.cos(here.yaw - site.yaw)
        const ascent = clamp(
          Math.min(v / site.start, (site.end - v) / 1.2),
          0,
          1,
        )
        if (direction > 0.3) tilt = 0.28 * direction * ascent
        else if (direction < -0.3 && here.y > site.floor + 0.1)
          tilt = 0.43 * direction * clamp(v / site.start, 0, 1)
      }
    }
    const t = easeRate(dt, 5)
    this.wide = mix(this.wide, wide, t)
    this.stairLook = mix(this.stairLook, tilt, t)
    this.reverse = mix(this.reverse, this.p.view === 1 ? 1 : 0, t)
    this.boom = Math.min(5, this.boom + dt * 4)
  }
  step(dt: number, leader?: Track) {
    const { p, route: r, physics } = this
    if (p.paused || dt <= 0) return
    const here = this.at
    physics.stream(here)
    this.framing(dt, here)
    const keys = input(p)
    if (keys.active) {
      if (this.transfer) this.cancel()
      this.auto = false
      p.manual()
    }
    if (this.transfer && !p.flight && !p.following) return this.advance(dt)
    if (p.flight || p.following || p.cruise || this.close) {
      this.outside = false
      this.targetHeight = undefined
    } else if (this.outside || keys.lift < 0) {
      this.outside = true
      return this.outdoors(dt, keys)
    }
    if (p.flight || p.following || p.cruise || !this.close) {
      this.transfer = undefined
      if (p.flight || p.following || p.cruise) this.auto = false
      if (this.auto && !this.close) {
        this.auto = false
        p.toggle()
      }
      return p.step(dt, leader)
    }
    const m = p.drift
    const startFloor =
      this.clearance > 32
        ? r.level(here.x, here.s)
        : physics.support(here.x, here.s, here.y + 0.055)
    m.update(p, dt, Math.max(0, here.y - startFloor), keys, this.auto)
    const a = this.at,
      start = { ...a }
    if (keys.lift > 0) {
      p.mode = 'fly'
      this.fall = 0
    } else if (p.mode === 'walk') m.up = 0
    // Sweep small segments through the street colliders even during a slow frame.
    const n =
      this.clearance + Math.min(0, m.up * dt) > 34
        ? 1
        : Math.max(
            1,
            Math.ceil(
              (dt * Math.hypot(m.forward, m.right, m.up, this.fall)) / 0.075,
            ),
          )
    const h = dt / n
    for (let i = 0; i < n; i++) {
      const ds = m.forward * h,
        side = m.right * h
      const q = { ...a }
      if (this.auto && this.guiding && this.cross) {
        const { at, min, max } = this.cross
        const yaw = Math.atan2(4, at(a.x + 2) - at(a.x - 2))
        q.x = clamp(a.x + this.sign * ds * Math.sin(yaw), min, max)
        q.s = at(q.x) + (a.s - at(a.x)) * Math.exp(-2 * h)
        p.heading = r.heading + yaw + (this.sign < 0 ? pi : 0)
        if (q.x === min || q.x === max) {
          this.sign = q.x === min ? 1 : -1
          m.forward = 0
        }
      } else if (this.auto && this.guiding) {
        const end = r.max,
          begin = r.min
        q.s = clamp(a.s + this.sign * ds * Math.cos(r.yaw(a.s)), begin, end)
        q.x = r.road(
          q.s,
          mix(
            r.lateral(a.x, a.s),
            r.config.city ? 0 : -3.48 * this.sign,
            easeRate(h, 2),
          ),
        )
        p.heading = r.heading + r.yaw(q.s) + (this.sign < 0 ? pi : 0)
        if (q.s === begin || q.s === end) {
          this.sign = q.s === begin ? 1 : -1
          m.forward = 0
        }
      } else {
        q.x += Math.sin(a.yaw) * ds + Math.cos(a.yaw) * side
        q.s += Math.cos(a.yaw) * ds - Math.sin(a.yaw) * side
      }
      if (ds || side) {
        if (a.y - r.level(a.x, a.s) > 32 || this.accept(a, q))
          Object.assign(a, q)
        else {
          const xOnly = { ...a, x: q.x },
            sOnly = { ...a, s: q.s }
          if (a.x !== q.x && this.accept(a, xOnly)) Object.assign(a, xOnly)
          else if (a.s !== q.s && this.accept(a, sOnly)) Object.assign(a, sOnly)
        }
      }
      if (p.mode === 'fly' || this.fall) {
        const low = a.y - r.level(a.x, a.s) < 34
        const floor = low ? physics.support(a.x, a.s, a.y + 0.07) : -Infinity
        if (this.fall) this.fall = Math.max(-10, this.fall - 9.81 * h)
        const y = Math.max(floor, a.y + (this.fall || m.up) * h)
        if (
          !low ||
          physics.clear({ ...a, y }) ||
          (!physics.clear(a) && physics.clear({ ...a, y }, false))
        ) {
          a.y = y
          if (y <= floor + 0.001 && keys.lift <= 0) {
            p.mode = 'walk'
            m.up = this.fall = 0
          }
        } else {
          this.fall = m.up = 0
          p.mode = 'fly'
        }
      }
    }
    // Preserve the regional terrain safety margin through the blended perimeter.
    const edge = this.edge(a)
    if (edge < 94) {
      p.mode = 'fly'
      a.y = Math.max(
        a.y,
        r.level(a.x, a.s) + clamp((94 - edge) / 94, 0, 1) * 145,
      )
    }
    const [x, z] = r.world(a.x, a.s)
    p.x = x
    p.z = z
    p.y = Math.max(0, r.config.deck + a.y)
    p.speed = Math.hypot(a.x - start.x, a.s - start.s, a.y - start.y) / dt
    this.stride += Math.hypot(a.x - start.x, a.s - start.s)
    p.throttle = p.speed
    if (!this.close) {
      p.mode = 'fly'
      this.guiding = false
    }
  }
  private accept(a: Point, q: Point) {
    const { physics, p } = this,
      base = physics.surface(q.x, q.s)
    const onGround = p.mode === 'walk' && !this.fall
    const step = onGround
      ? physics.surface(a.x, a.s).water
        ? 1.1
        : 0.29
      : 0.02
    const floor = physics.support(q.x, q.s, a.y + step, base)
    if (floor > a.y + step + 0.001) return false
    if (floor > q.y || (onGround && a.y - floor < 0.26)) q.y = floor
    if (!physics.clear(q) && (!physics.clear(q, false) || physics.clear(a)))
      return false
    if (onGround && a.y - floor >= 0.26) this.fall = -0.001
    return true
  }
  camera(aspect: number): StreetCamera {
    const { p } = this,
      a = this.at
    const actor: Avatar = {
      auto: this.auto,
      id: 'local',
      mode: p.mode,
      ...a,
      speed: p.speed,
    }
    let { x, s, y, yaw, pitch } = a
    const fov = clamp(
      52 + this.wide * 14 + this.zoom + Math.max(0, 1.16 - aspect) * 25,
      30,
      84,
    )
    let hideActor = p.view === 2
    pitch += this.stairLook * clamp(1 - Math.abs(pitch) * 1.3, 0, 1)
    if (!hideActor) {
      // Aim slightly above the spirit. Stop the camera before the first wall,
      // and ease back out after clearing a lintel or moving away from a tree.
      // Keep the chase camera above the low rail on narrow boardwalks.
      const trail = this.route.config.city?.setting === 'summit'
      if (trail && this.clearance < 3)
        pitch -= 0.15 * (1 - clamp(this.clearance / 3, 0, 1))
      const angle =
        pitch -
        Math.atan((0.273 - 0.12 * this.reverse) * Math.tan((fov * pi) / 360))
      const dx = -Math.sin(yaw) * Math.cos(angle),
        ds = -Math.cos(yaw) * Math.cos(angle),
        dy = -Math.sin(angle)
      const dist = 3.66 - this.wide * 0.82 - this.reverse * 1.4
      let limit = dist
      if (this.clearance < 30) {
        for (const [offset, h] of [
          [0, 0],
          [0.13, 0.08],
          [-0.13, 0.08],
          [0.12, -0.09],
          [-0.12, -0.09],
        ]) {
          const ray = this.physics.ray(
            x + offset * Math.cos(yaw),
            y + 0.474 + h,
            s - offset * Math.sin(yaw),
            dx,
            dy,
            ds,
            dist + 0.2,
          )
          limit = Math.min(limit, Math.max(0, ray - 0.2))
        }
        if (dy < 0)
          limit = Math.min(
            limit,
            Math.max(0, (y + 0.33 - this.physics.surface(x, s).y) / -dy),
          )
      }
      const boom = (this.boom = Math.min(this.boom, limit))
      if (boom < 1.06) hideActor = true
      else {
        x += dx * boom
        s += ds * boom
        y += 0.474 + dy * boom
      }
    }
    if (hideActor) y += 0.59
    return { x, s, y, yaw, pitch, aspect, actor, hideActor, fov }
  }
}
const pi = Math.PI
