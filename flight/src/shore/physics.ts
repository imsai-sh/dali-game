import {
  around,
  type Home,
  type Plan,
  type Site,
  planHouse,
  point,
  local,
  roomAt,
} from './residences'
import { bridgeAxes } from './landscape'
import R from '@dimforge/rapier3d-compat'
import { room, type Shop } from './rooms'
import { Route, stream } from './route'

let ready: Promise<void> | undefined
export function initPhysics() {
  return (ready ??= R.init())
}

export type Pose = { x: number; s: number; y: number; yaw: number }
type Node = [number, number]
type Vertex = [number, number, number]
type District = {
  homes: Home[]
  copse: { x: number; s: number; h: number }[]
  shops: Shop[]
  lanes: { path: Node[]; w: number; name?: string }[]
  bridges?: Node[][]
  piers: Node[][]
}
type Surface = { y: number; name: string; grip: number; water?: boolean }
const rot = (a: number) => ({
  x: 0,
  y: Math.sin(a / 2),
  z: 0,
  w: Math.cos(a / 2),
})
const down = { x: 0, y: -1, z: 0 }
// The spirit always uses the same volume, from doorways to the sky.
// The pose is its support point. The visible body floats above it.
const body = { shape: new R.Ball(0.273), middle: 0.474, radius: 0.273 }
export function nearPedestrian(at: Pose, x: number, s: number, pad = 0.34) {
  return at.y < 1.12 && Math.hypot(x - at.x, s - at.s) < body.radius + pad
}
function onPath(x: number, s: number, path: Node[], width: number) {
  for (let i = 1; i < path.length; i++) {
    const [a, b] = path[i - 1],
      [c, d] = path[i]
    if (
      s < Math.min(b, d) - width ||
      s > Math.max(b, d) + width ||
      x < Math.min(a, c) - width ||
      x > Math.max(a, c) + width
    )
      continue
    const dx = c - a,
      ds = d - b
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * dx + (s - b) * ds) / (dx * dx + ds * ds || 1)),
    )
    if ((a + t * dx - x) ** 2 + (b + t * ds - s) ** 2 <= width * width)
      return true
  }
  return false
}

// Local metres: +s points down the street, +x towards the shops. Only
// rendering flips the s axis. Static colliders outlive nearby detail meshes.
export class Physics {
  private world = new R.World({ x: 0, y: -9.81, z: 0 })
  private dirty = true
  private lanes = new Map<number, District['lanes']>()
  private bridges: ReturnType<typeof bridgeAxes>[] = []
  private piers: Node[][] = []
  shops: Shop[] = []
  traffic: (at: Pose, halfWidth: number, halfLength: number) => boolean = () =>
    false
  constructor(private r: Route) {}
  dispose() {
    this.world.free()
  }
  private flush() {
    if (this.dirty) {
      this.world.updateSceneQueries()
      this.dirty = false
    }
  }
  box(
    x: number,
    s: number,
    rx: number,
    rs: number,
    top: number,
    bottom = -0.16,
    yaw = 0,
  ) {
    this.dirty = true
    return this.world.createCollider(
      R.ColliderDesc.cuboid(rx, (top - bottom) * 0.5, rs)
        .setTranslation(x, (top + bottom) * 0.5, s)
        .setRotation(rot(yaw)),
    )
  }
  remove(c: R.Collider) {
    this.world.removeCollider(c, false)
    this.dirty = true
  }
  wall(a: Vertex, b: Vertex, h: number, r = 0.11, bottom = -0.14) {
    const x = b[0] - a[0],
      s = b[2] - a[2]
    this.box(
      a[0] + x / 2,
      a[2] + s / 2,
      r,
      Math.hypot(x, s) / 2,
      h,
      bottom,
      Math.atan2(x, s),
    )
  }
  // Center the hull before computing it, keeping thin walls accurate far
  // from the origin. A sloped roof uses the same ridge as the display mesh.
  hull(top: Vertex[], bottom = -0.16, ridge: Vertex[] = []) {
    const [x, , s] = top[0]
    const points = [...top, ...ridge, ...top.map(([a, , b]) => [a, bottom, b])]
    const desc = R.ColliderDesc.convexHull(
      new Float32Array(points.flatMap(([a, y, b]) => [a - x, y, b - s])),
    )
    if (desc) {
      this.dirty = true
      return this.world.createCollider(desc.setTranslation(x, 0, s))
    }
  }
  populate(data: District) {
    for (const { point, m } of this.r.landmarks) {
      const k = m.scale
      for (const [x, s, w, d, b, t] of m.boxes) {
        const [a, z] = point(x * k, s * k)
        this.box(a, z, w * k, d * k, t * k, b * k, m.yaw)
      }
    }
    this.shops = data.shops
    this.bridges = (data.bridges ?? []).map(bridgeAxes)
    this.piers = data.piers
    const survey = this.r.survey
    if (survey) {
      for (const { x, s } of survey.trees) this.box(x, s, 0.2, 0.2, 7.6, -1.5)
      const segment = (a: number, b: number, top: number, bottom: number) => {
        const [x, s] = survey.wallPoint((a + b) / 2, 0)
        this.box(x, s, 0.31, (b - a) / 2, top, bottom, survey.wall[2])
      }
      segment(-3.18, 3.18, 5.58, -0.15)
      for (const d of [-1, 1]) {
        segment(d * 6.84 - 0.65, d * 6.84 + 0.65, 4.17, -0.15)
        segment(d * 4.7 - 1.52, d * 4.7 + 1.52, 4.17, 3.32)
        // Approximate the jambs of the two circular openings in thin bands.
        for (let i = 0; i < 16; i++) {
          const lo = 0.07 + i * 0.203,
            mid = lo + 0.1015
          const gap = Math.sqrt(Math.max(0, 1.63 ** 2 - (mid - 1.69) ** 2))
          if (gap >= 1.52) continue
          const c = d * 4.7
          segment(c - 1.52, c - gap, lo + 0.203, lo)
          segment(c + gap, c + 1.52, lo + 0.203, lo)
        }
      }
    }
    for (const lane of data.lanes) {
      const all = lane.path.map((p) => p[1])
      for (
        let n = Math.floor((Math.min(...all) - lane.w) / 32);
        n <= Math.floor((Math.max(...all) + lane.w) / 32);
        n++
      ) {
        const list = this.lanes.get(n) ?? []
        list.push(lane)
        this.lanes.set(n, list)
      }
    }
    for (const { x, s, h } of data.copse) {
      const radius = Math.min(0.37, Math.max(0.09, h * 0.031))
      this.box(x, s, radius, radius, h * 0.7)
    }
    const fitted: Home[] = []
    for (const h of data.homes) {
      const shell = this.shell(h)
      if (h.site && shell) {
        this.shells.set(h, shell)
        fitted.push(h)
        this.sites.push(h.site)
      }
    }
    this.findHomes = around(fitted)
    for (const shop of data.shops) {
      const { x, s, depth, skew, h, width, yard } = shop
      const at = (u: number, v: number, y: number): Vertex => [
        x + (shop.side ?? 1) * (u <= 0 ? u : (u * depth) / 8.7) - skew * v,
        y,
        s + v,
      ]
      const rect = (a: number, b: number, m: number, n: number, y: number) => [
        at(a, m, y),
        at(b, m, y),
        at(b, n, y),
        at(a, n, y),
      ]
      const l = width / 2
      const f = shop.facade
      const ridge = !f
        ? [at(1.8, -l, h + 0.99), at(1.8, l, h + 0.99)]
        : f.roof === 'terrace'
          ? []
          : f.roof === 'gable'
            ? [at(0, 0, h + f.rise), at(8.7, 0, h + f.rise)]
            : [at(4.35, -l, h + f.rise), at(4.35, l, h + f.rise)]
      this.hull(rect(0, 8.7, -l, l, h), 3.12, ridge)
      if (f) {
        const w = f.balconyWidth / 2
        for (const y of f.balconies) {
          this.hull(rect(-f.projection, 0, -w, w, y), y - 0.16)
          this.wall(
            at(-f.projection + 0.06, -w, y),
            at(-f.projection + 0.06, w, y),
            y + 0.97,
            0.046,
            y,
          )
          for (const t of [-w, w])
            this.wall(at(-f.projection, t, y), at(0, t, y), y + 0.97, 0.046, y)
        }
        if (f.roof === 'terrace') {
          for (const u of [0.08, 8.62])
            this.wall(at(u, -l, h), at(u, l, h), h + 0.74, 0.09, h)
          for (const t of [0.085 - l, l - 0.085])
            this.wall(at(0, t, h), at(8.7, t, h), h + 0.74, 0.09, h)
        }
      }
      for (const { u, v, w, d, top, bottom } of room(shop))
        this.hull(rect(u - w / 2, u + w / 2, v - d / 2, v + d / 2, top), bottom)
      if (yard)
        for (const sign of [-1, 1]) {
          this.wall(at(8.78, sign * l, 0), at(18.18, sign * l, 0), 2.15)
          this.wall(at(18.18, sign * 1.15, 0), at(18.18, sign * l, 0), 2.15)
        }
    }
    if (this.r.config.city) {
      this.flush()
      return
    }
    const x = this.r.bend(-12)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++)
        this.box(
          x - 5.23 - i * 1.86,
          -12 + side * (i < 5 ? 1.397 : 2.68),
          0.1,
          0.1,
          0.91,
        )
      this.box(x - 8.95, -12 + side * 1.397, 3.72, 0.036, 0.69, 0.47)
      this.box(x - 15.46, -12 + side * 2.68, 0.93, 0.036, 0.69, 0.47)
    }
    this.flush()
  }

  readonly sites: Site[] = []
  readonly active = new Map<
    Home,
    { plan: Plan; colliders: R.Collider[]; door?: R.Collider }
  >()
  private shells = new Map<Home, R.Collider>()
  // The scene can be unloaded on a flight. Keep only stable door keys.
  closed = new Set<number>()
  private findHomes = around<Home>([])
  private last?: { x: number; s: number; near: boolean }
  private shell({ x, s, d, l, h, a, seed }: Home, bottom = -0.16) {
    const c = Math.cos(a),
      k = Math.sin(a),
      w = d / 2,
      t = l / 2
    const at = (u: number, v: number, y: number): Vertex => [
      x + c * u + k * v,
      y,
      s - k * u + c * v,
    ]
    const high = h + Math.min(2.2, w * stream(seed)(0.26, 0.49))
    return this.hull(
      [at(-w, -t, h), at(w, -t, h), at(w, t, h), at(-w, t, h)],
      bottom,
      [at(0, -t, high), at(0, t, high)],
    )
  }
  private flight(
    site: Site,
    y: number,
    center = site.axis,
    radius = site.half,
    guard = 0,
  ) {
    // Sloped underside as well as top. Stacked flights need headroom below.
    const { start, end, rise, x, s } = site,
      pts: number[] = []
    for (const u of [center - radius, center + radius])
      for (const v of [start, end]) {
        const p = point(site, u, v),
          top = v === start ? y : y + rise
        for (const offset of [guard, -0.15])
          pts.push(p.x - x, top + offset, p.s - s)
      }
    const desc = R.ColliderDesc.convexHull(new Float32Array(pts))
    if (!desc) throw Error('楼梯尺寸无效')
    this.dirty = true
    return this.world.createCollider(desc.setTranslation(x, 0, s))
  }
  private panel(site: Site) {
    const p = point(site, site.axis, -0.062)
    return this.box(
      p.x,
      p.s,
      site.entry,
      0.06,
      site.floor + 2.44,
      site.floor,
      site.yaw,
    )
  }
  // Only switch the shell when outside the footprint. The unload band
  // prevents rebuilding on every step around a grid boundary.
  stream({ x, s, y }: { x: number; s: number; y: number }) {
    const near = y < 30,
      last = this.last
    if (
      last &&
      near === last.near &&
      (!near || (x - last.x) ** 2 + (s - last.s) ** 2 < 1.44)
    )
      return
    this.last = { x, s, near }
    for (const [home, a] of this.active) {
      if (near && (x - home.x) ** 2 + (s - home.s) ** 2 < 30 ** 2) continue
      if (a.door) this.remove(a.door)
      for (const c of a.colliders) this.remove(c)
      this.active.delete(home)
      const shell = this.shell(home)
      if (shell) this.shells.set(home, shell)
    }
    if (!near) return
    for (const home of this.findHomes(x, s)) {
      if (
        (x - home.x) ** 2 + (s - home.s) ** 2 > 23 ** 2 ||
        this.active.has(home)
      )
        continue
      const site = home.site!,
        old = this.shells.get(home)
      if (!old) continue
      const plan = planHouse(site)
      const colliders: R.Collider[] = []
      const roof = this.shell(home, home.h - 0.08)
      if (roof) colliders.push(roof)
      for (const part of plan.parts) {
        const { u, v, y, w, d, h, kind } = part
        // Ground floor height is sampled directly so tyres can roll
        // across the threshold instead of hitting the lip of a slab.
        if (kind === 'floor' && y < 0) continue
        if (kind === 'rail' && h > 1.5) {
          colliders.push(this.flight(site, y, u, w / 2, 0.986))
          for (const z of [site.start, site.end]) {
            const post = point(site, u, z)
            colliders.push(
              this.box(post.x, post.s, 0.064, 0.064, y + h, y, site.yaw),
            )
          }
          continue
        }
        const p = point(site, u, v)
        colliders.push(this.box(p.x, p.s, w / 2, d / 2, y + h, y, site.yaw))
      }
      for (const base of plan.stairs) colliders.push(this.flight(site, base))
      this.remove(old)
      this.shells.delete(home)
      this.active.set(home, {
        plan,
        colliders,
        door: this.closed.has(home.seed) ? this.panel(site) : undefined,
      })
    }
  }
  location(at: { x: number; s: number; y: number }) {
    for (const { plan } of this.active.values()) {
      const info = roomAt(plan, at.x, at.s, at.y)
      if (info) return info
    }
  }
  doorAt(at: Pose, approach = 2.9) {
    let best,
      nearest = Infinity
    for (const [home, a] of this.active) {
      const h = a.plan.site
      const { u, v } = local(h, at.x, at.s)
      if (
        Math.abs(u - h.axis) < h.entry + 0.76 &&
        v >= -approach &&
        v <= 1.85 &&
        at.y < 1.18
      ) {
        const range = (u - h.axis) ** 2 + v * v
        if (range < nearest) {
          nearest = range
          best = { home, a, closed: !!a.door }
        }
      }
    }
    return best
  }
  toggleDoor(at: Pose) {
    const match = this.doorAt(at)
    if (!match) return false
    const { home, a } = match
    if (a.door) {
      this.remove(a.door)
      this.closed.delete(home.seed)
      a.door = undefined
    } else {
      const door = this.panel(a.plan.site)
      if (!this.clear(at, false)) {
        this.remove(door)
        return false
      }
      a.door = door
      this.closed.add(home.seed)
    }
    return true
  }
  villageStart() {
    // Prefer an unobstructed cross street close to the default arrival.
    const candidates = []
    for (const { path, w } of new Set([...this.lanes.values()].flat())) {
      if (w < 3.2) continue
      for (let i = 1; i < path.length; i++) {
        const [a, b] = path[i - 1],
          [c, d] = path[i]
        if (Math.abs(c - a) < 38 || Math.abs(d - b) > Math.abs(c - a) * 0.35)
          continue
        const yaw = Math.atan2(c - a, d - b)
        const spot = (t: number) => ({
          x: a + Math.sin(yaw) * t,
          s: b + Math.cos(yaw) * t,
          y: -0.008,
          yaw,
        })
        const q = spot(7)
        if (q.x < 20 || q.x > 190 || Math.abs(q.s) > 310) continue
        if (
          Array.from({ length: 29 }, (_, j) => this.clear(spot(j + 4))).every(
            Boolean,
          )
        )
          candidates.push(q)
      }
    }
    return candidates.sort(
      (a, b) => Math.hypot(a.x, a.s) - Math.hypot(b.x, b.s),
    )[0]
  }
  surface(x: number, s: number): Surface {
    const r = this.r
    for (const {
      plan: { site: h },
    } of this.active.values()) {
      const { u, v } = local(h, x, s)
      if (Math.abs(u) <= h.width / 2 && v >= 0 && v <= h.depth)
        return { name: h.name, y: h.floor, grip: 0.82 }
      if (v < 0 && v > -0.49 && Math.abs(u - h.axis) < h.entry + 0.15)
        return { name: h.name + ' · 门阶', y: 0.024, grip: 0.85 }
    }
    const city = r.config.city
    if (city) {
      for (const deck of this.bridges) {
        if (!deck.contains(x, s)) continue
        const walk = Math.abs(deck.local(x, s)[0]) > deck.width / 2 - 3.8
        return { name: '桥面', y: walk ? 0.17 : 0.146, grip: 0.96 }
      }
      for (const path of this.piers)
        if (onPath(x, s, path, 2.1))
          return { name: '码头栈桥', y: 0.139, grip: 0.95 }
      const y = r.level(x, s)
      for (const b of this.shops) {
        if (Math.abs(s - b.s) > b.width / 2) continue
        const d = (x - b.x + b.skew * (s - b.s)) * (b.side ?? 1)
        if (d >= 0 && d <= b.depth)
          return { name: b.label + ' · 店内', y: 0.129, grip: 0.8 }
      }
      const main =
        s >= r.min - 8 &&
        s <= r.max + 8 &&
        Math.abs(r.lateral(x, s)) <= city.width / 2 + 0.55
      for (const { path, w, name } of this.lanes.get(Math.floor(s / 32)) ??
        []) {
        if (
          (name || (city.setting && !main)) &&
          name !== city.avenue &&
          onPath(x, s, path, w / 2)
        )
          return {
            name: main
              ? city.avenue + ' · ' + name
              : name || r.config.title + ' · 小径',
            y: y + (main ? 0.024 : -0.008),
            grip: 0.9,
          }
      }
      if (!main && r.wet(x, s))
        return {
          name: city.setting === 'summit' ? '山间水面' : '湖岸水面',
          water: true,
          y: -0.16,
          grip: 0.78,
        }
      if (city.setting === 'marsh' || city.setting === 'summit')
        return {
          name: main
            ? city.avenue
            : r.config.title +
              ' · ' +
              (city.setting === 'marsh' ? '林地' : '山坡'),
          y: y + (main ? 0.024 : -0.029),
          grip: 0.87,
        }
      return main
        ? {
            name:
              city.avenue +
              (city.setting && city.width >= 12 ? ' · 路面' : ' · 青石板路'),
            y: 0.024,
            grip: 0.94,
          }
        : { name: r.config.title + ' · 街巷', y: -0.008, grip: 0.9 }
    }
    const pier = r.bend(-12) - x
    if (
      pier >= 4.97 &&
      pier < 16.4 &&
      Math.abs(s + 12) < (pier < 12.81 ? 1.47 : 2.785)
    )
      return { name: '木栈桥', y: 0.193, grip: 0.82 }
    if (x < r.bend(s) + 8)
      for (const path of this.piers)
        if (onPath(x, s, path, 2.1))
          return { name: '码头', y: 0.14, grip: 0.82 }
    if (r.survey) {
      const [back, front, w] = r.survey.platform
      if (x >= front && x <= back && Math.abs(s - r.survey.lookout[1]) <= w)
        return { name: '观景台', y: 0.114, grip: 0.91 }
    }
    if (r.survey?.inPlaza(x, s))
      return { name: '古渡广场', y: 0.074, grip: 0.89 }
    if (x < r.shore(s))
      return { name: '洱海 · 掠水', y: -r.config.deck, water: true, grip: 0.51 }
    const u = r.lateral(x, s)
    if (s >= r.min - 14 && s <= r.max + 15 && u >= -5.22 && u < 5.6) {
      if (Math.abs(u) < 2.72) return { name: '临湖街道', y: 0.016, grip: 1 }
      return {
        name:
          u < 0 &&
          r.survey?.quiet(s) &&
          r.config.waterfront?.surfaces[1] === 'wood'
            ? '湖畔木栈道'
            : '湖畔石板路',
        y: 0.114,
        grip: 0.89,
      }
    }
    for (const b of this.shops) {
      if (Math.abs(s - b.s) > b.width / 2) continue
      const d = x - b.x + b.skew * (s - b.s)
      if (d >= 0 && d <= b.depth)
        return { name: b.label + ' · 店内', y: 0.129, grip: 0.8 }
      if (b.yard && d > b.depth && d < 18.18)
        return { name: b.label + ' · 后院', y: 0.04, grip: 0.72 }
    }
    if (s >= r.min - 14 && s <= r.max + 15 && u >= 5.6 && u < 8.05)
      return { name: '湖畔石板路', y: 0.114, grip: 0.89 }
    for (const { path, w } of this.lanes.get(Math.floor(s / 32)) ?? [])
      if (onPath(x, s, path, w / 2))
        return { name: '村巷', y: -0.008, grip: 0.91 }
    return {
      name: '林地与田野',
      y: r.terrain(s),
      grip: 0.56,
    }
  }
  ray(
    x: number,
    y: number,
    s: number,
    dx: number,
    dy: number,
    ds: number,
    length: number,
  ) {
    this.flush()
    return (
      this.world.castRay(
        new R.Ray({ x, y, z: s }, { x: dx, y: dy, z: ds }),
        length,
        true,
      )?.toi ?? length
    )
  }
  support(x: number, s: number, from: number, ground = this.surface(x, s)) {
    this.flush()
    if (from <= ground.y) return ground.y
    const hit = this.world.castRay(
      new R.Ray({ x, y: from, z: s }, down),
      from - ground.y,
      true,
    )
    return hit && hit.toi > 0.0001 ? from - hit.toi : ground.y
  }
  clear({ x, s, y, yaw }: Pose, actors = true) {
    this.flush()
    const b = body
    const center = { x, y: y + b.middle, z: s },
      rotation = rot(yaw)
    const bounds = { x: b.radius, y: b.radius, z: b.radius }
    let hit = false
    // Query the BVH once, then test only overlapping bounds against the
    // rotated body. Keep narrow-phase calls independent of town size.
    this.world.collidersWithAabbIntersectingAabb(center, bounds, (c) => {
      hit = c.intersectsShape(b.shape, center, rotation)
      return !hit
    })
    if (hit) return false
    if (!actors || y > 2.35) return true
    return !this.traffic({ x, s, y, yaw }, b.radius, b.radius)
  }
}
