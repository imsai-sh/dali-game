import { character, windowBays } from './style'
import { stream } from './route'

export type XY = { x: number; s: number }
export type Footprint = XY & {
  a: number
  d: number
  l: number
  h: number
  seed: number
}
type Decor = { finish?: import('./detail').Finishes }
export type Home = Footprint & Decor & { site?: Site; lakeside?: boolean }
type Lane = { path: [number, number][]; w: number }
export type Site = XY &
  Decor & {
    lakeside?: boolean
    yaw: number
    width: number
    depth: number
    floors: number
    rise: number
    floor: number
    start: number
    end: number
    axis: number
    half: number
    entry: number
    seed: number
    name: string
    garden: number
    road: number
    flip: number
  }
type Parcel = XY & { a: number; d: number; l: number }
const clamp = (x: number, l: number, h: number) => Math.max(l, Math.min(h, x))
const tau = Math.PI * 2
const cell = (x: number, s: number) =>
  Math.floor(x / 32) + Math.floor(s / 32) * 65536
export function around<T extends XY>(list: T[]) {
  const buckets = new Map<number, T[]>()
  for (const b of list) {
    const id = cell(b.x, b.s),
      items = buckets.get(id) ?? []
    items.push(b)
    buckets.set(id, items)
  }
  return (x: number, s: number, r = 1) => {
    const center = cell(x, s),
      result: T[] = []
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const a = buckets.get(center + i + j * 65536)
        if (a) result.push(...a)
      }
    return result
  }
}
export function point(h: Site, u: number, v: number) {
  const k = Math.sin(h.yaw),
    c = Math.cos(h.yaw),
    z = v - h.depth / 2
  return { x: h.x + c * u + k * z, s: h.s - k * u + c * z }
}
export function local(h: Site, x: number, s: number) {
  const k = Math.sin(h.yaw),
    c = Math.cos(h.yaw)
  return {
    u: (x - h.x) * c - (s - h.s) * k,
    v: (x - h.x) * k + (s - h.s) * c + h.depth / 2,
  }
}
function distance(b: Parcel, x: number, s: number) {
  const c = Math.cos(b.a),
    k = Math.sin(b.a)
  return Math.max(
    Math.abs((x - b.x) * c - (s - b.s) * k) - b.d / 2,
    Math.abs((x - b.x) * k + (s - b.s) * c) - b.l / 2,
  )
}
function overlaps(a: Parcel, b: Parcel) {
  if (
    Math.abs(a.x - b.x) + Math.abs(a.s - b.s) >
    (a.l + a.d + b.l + b.d) * 0.76
  )
    return false
  const c = Math.abs(Math.cos(a.a - b.a)),
    k = Math.abs(Math.sin(a.a - b.a))
  const separate = (m: Parcel, n: Parcel) => {
    const dx = n.x - m.x,
      ds = n.s - m.s,
      sn = Math.sin(m.a),
      cs = Math.cos(m.a)
    return (
      Math.abs(dx * cs - ds * sn) > (m.d + c * n.d + k * n.l) * 0.5 + 0.05 ||
      Math.abs(dx * sn + ds * cs) > (m.l + c * n.l + k * n.d) * 0.5 + 0.05
    )
  }
  return !separate(a, b) && !separate(b, a)
}

// Choose a facade in local metres. No street ids, coordinates or individual
// house fixes here. Reject a lot before fitting a room through a neighbour.
export function prepareHomes(
  homes: Home[],
  lanes: Lane[],
  fixed: Parcel[],
  trees: (XY & { canopy?: number })[],
  names: string[],
) {
  const nearby = around([...fixed, ...homes])
  const segments = lanes.flatMap(({ path, w }) =>
    path.slice(1).map(([x, s], i) => {
      const [a, b] = path[i]
      return { a, b, dx: x - a, ds: s - b, w }
    }),
  )
  // Only segments within 60 m of a potential front door can influence
  // its orientation. Keep long segments in all intersected buckets.
  const streets = new Map<number, typeof segments>()
  for (const segment of segments) {
    const { a, b, dx, ds } = segment
    for (
      let x = Math.min(a, a + dx) - 60;
      x <= Math.max(a, a + dx) + 92;
      x += 32
    )
      for (
        let s = Math.min(b, b + ds) - 60;
        s <= Math.max(b, b + ds) + 92;
        s += 32
      ) {
        const id = cell(x, s),
          bucket = streets.get(id) ?? []
        bucket.push(segment)
        streets.set(id, bucket)
      }
  }
  for (const h of homes) {
    const { x, s, h: height, d, l } = h
    const others = nearby(x, s, 2).filter((b) => b !== h)
    if (
      Math.min(d, l) < 4.8 ||
      height < 2.7 ||
      others.some((b) => overlaps(h, b))
    )
      continue
    const floors = Math.max(
      1,
      Math.min(Math.round(height / 3.3), Math.floor((height - 0.08) / 2.78)),
    )
    const seed = h.seed
    const rnd = stream((seed % 2147483646) + 1)
    const flip = rnd() < 0.5 ? -1 : 1
    let best: Site | undefined,
      score = Infinity
    for (let side = 0; side < 4; side++) {
      const width = side % 2 ? l : d,
        depth = side % 2 ? d : l
      if (floors > 1 && depth < 6.4) continue
      const yaw = (h.a + (side * tau) / 4) % tau
      const axis = width < 6.65 ? flip * (width / 2 - 1.08) : 0
      const start = 1.38,
        end = Math.min(depth - 1.38, start + 4.96)
      const half = width >= 8 ? 0.84 : 0.68
      const candidate: Site = {
        x,
        s,
        yaw,
        width,
        depth,
        axis,
        half,
        floors,
        floor: 0.101,
        rise: (height - 0.1) / floors,
        start,
        end,
        seed,
        flip,
        entry: axis ? 0.86 : width > 9.8 && seed % 3 === 0 ? 1.28 : 1.01,
        name: names[seed % names.length] || '民居',
        garden: 0,
        road: 80,
      }
      let clearance = 6
      for (let j = 1; j <= 12; j++) {
        const p = point(candidate, axis, -j * 0.5)
        if (others.some((b) => distance(b, p.x, p.s) < 0.64)) {
          clearance = (j - 1) * 0.5
          break
        }
      }
      if (clearance < 1) continue
      const p = point(candidate, axis, 0),
        sn = Math.sin(yaw),
        cs = Math.cos(yaw)
      let street = 65
      for (const { a, b, dx, ds, w } of streets.get(cell(p.x, p.s)) ?? []) {
        const t = clamp(
          ((p.x - a) * dx + (p.s - b) * ds) / (dx * dx + ds * ds || 1),
          0,
          1,
        )
        const u = a + dx * t - p.x,
          v = b + ds * t - p.s
        if (Math.abs(u) > 60 || Math.abs(v) > 60) continue
        const dot = -(u * sn + v * cs)
        if (dot < 0) continue
        const dist = Math.hypot(u, v)
        street = Math.min(street, dist + 0.7 * (dist - dot))
        candidate.road = Math.min(candidate.road, dist - w * 0.5)
      }
      candidate.garden = Math.max(0, Math.min(clearance, candidate.road - 0.25))
      const cost =
        street +
        Math.max(0, 4.5 - clearance) * 7 +
        (width < 6.65 ? 9 : 0) +
        Math.max(0, depth - 10) * 1.45 +
        side * 0.01
      if (cost < score) {
        best = candidate
        score = cost
      }
    }
    if (best) {
      if (h.lakeside) best.lakeside = true
      if (h.finish) best.finish = h.finish
      h.site = best
    }
  }
  for (let i = trees.length - 1; i >= 0; i--) {
    const tree = trees[i]
    const { x, s } = tree
    // Shrink neighboring crowns before scattering clumps and leaves.
    // Allow room for the full diagonal of the outer cards and branches.
    let gap = Infinity
    const neighbors = nearby(x, s)
    for (const b of neighbors) gap = Math.min(gap, distance(b, x, s))
    if (Number.isFinite(gap)) tree.canopy = gap * 0.48
    if (
      gap < 1.21 ||
      neighbors.some((b) => {
        if (!('site' in b) || !b.site) return false
        const h = b.site as Site,
          { u, v } = local(h, x, s)
        return Math.abs(u - h.axis) < h.entry + 0.59 && v > -5.68 && v < 0
      })
    )
      trees.splice(i, 1)
  }
}

export type PartKind =
  | 'plaster'
  | 'floor'
  | 'ceiling'
  | 'lintel'
  | 'glass'
  | 'partition'
  | 'rail'
  | 'sofa'
  | 'tea'
  | 'nightstand'
  | 'bed'
  | 'single'
  | 'desk'
  | 'kitchen'
  | 'shelf'
  | 'bath'
  | 'cabinet'
  | 'plant'
  | 'bench'
  | 'table'
export type Part = {
  kind: PartKind
  u: number
  v: number
  y: number
  w: number
  d: number
  h: number
  turn: number
}
export type Space = {
  title: string
  left: number
  right: number
  front: number
  back: number
  level: number
}
export type Plan = {
  site: Site
  parts: Part[]
  rooms: Space[]
  stairs: number[]
  windows: Part[]
}
export function planHouse(site: Site): Plan {
  const {
    width: W,
    depth: D,
    floors,
    rise,
    floor,
    entry,
    axis,
    half,
    start,
    end,
    flip,
  } = site
  const width = W / 2
  const parts: Part[] = [],
    rooms: Space[] = [],
    stairs: number[] = [],
    windows: Part[] = []
  function add(
    kind: PartKind,
    u: number,
    v: number,
    y: number,
    w: number,
    d: number,
    h: number,
    turn = 0,
  ) {
    if (Math.min(w, d, h) < 0.001) return
    const p = { kind, u, v, y, w, d, h, turn }
    parts.push(p)
    if (kind === 'glass') windows.push(p)
  }
  const span = (
    kind: PartKind,
    a: number,
    b: number,
    v: number,
    y: number,
    h: number,
    d = 0.16,
  ) => add(kind, (a + b) / 2, v, y, b - a, d, h)
  const style = character(site.seed, false, site.lakeside, site.finish)
  function facade(a: number, b: number, v: number, y: number) {
    for (const { left, right, u: m, w: win } of windowBays(style, a, b)) {
      if (!win) {
        span('plaster', left, right, v, y, rise)
        continue
      }
      span('plaster', left, m - win / 2, v, y, rise)
      span('plaster', m + win / 2, right, v, y, rise)
      span('plaster', m - win / 2, m + win / 2, v, y, 0.81)
      span('plaster', m - win / 2, m + win / 2, v, y + 2.28, rise - 2.28)
      span('glass', m - win / 2, m + win / 2, v, y + 0.81, 1.47, 0.055)
    }
  }
  for (let level = 0; level < floors; level++) {
    const y = floor + level * rise,
      upper = level > 0
    const slab = (a: number, b: number, l: number, r: number) =>
      add('floor', (a + b) / 2, (l + r) / 2, y - 0.2, b - a, r - l, 0.2)
    if (upper) {
      slab(-width, axis - half, 0, D)
      slab(axis + half, width, 0, D)
      slab(axis - half, axis + half, 0, start)
      slab(axis - half, axis + half, end, D)
      facade(-width, width, 0.08, y)
    } else {
      slab(-width, width, 0, D)
      facade(-width, axis - entry, 0.08, y)
      facade(axis + entry, width, 0.08, y)
      span('lintel', axis - entry, axis + entry, 0.08, y + 2.44, rise - 2.44)
    }
    facade(-width, width, D - 0.08, y)
    if (level === floors - 1)
      add('ceiling', 0, D / 2, y + rise - 0.15, W, D, 0.15)
    if (level < floors - 1) stairs.push(y)
    for (const sign of [-1, 1]) {
      add('plaster', sign * (width - 0.08), D / 2, y, 0.16, D - 0.32, rise)
      if (floors > 1) {
        const rail = axis + sign * (half + 0.046)
        if (level < floors - 1)
          add('rail', rail, (start + end) / 2, y, 0.092, end - start, rise)
        else add('rail', rail, (start + end) / 2, y, 0.092, end - start, 0.98)
      }
      const inner = axis + sign * (floors > 1 ? half + 0.13 : 1.03)
      const outer = sign * (width - 0.2),
        w = Math.abs(outer - inner)
      if (w < 1.35) continue
      const left = Math.min(inner, outer),
        right = Math.max(inner, outer)
      const split = w > 2.23 && D >= 6.8,
        mid = Math.min(D - 3.12, Math.max(3.18, D * 0.52))
      const main = axis ? sign * axis < 0 : sign === flip
      const zones = split
        ? [
            [0.18, mid - 0.08],
            [mid + 0.08, D - 0.18],
          ]
        : [[0.18, D - 0.18]]
      if (split) {
        // Leave a doorway next to the gallery and a full-width rear landing.
        const n = inner + sign * 1.12
        span(
          'partition',
          Math.min(n, outer),
          Math.max(n, outer),
          mid,
          y,
          rise - 0.18,
          0.12,
        )
        span(
          'lintel',
          Math.min(n, inner),
          Math.max(n, inner),
          mid,
          y + 2.31,
          rise - 2.49,
          0.12,
        )
      }
      for (const [index, [front, back]] of zones.entries()) {
        const length = back - front,
          center = (front + back) / 2
        // Match the program to usable floor area. Put a sleeping area
        // on a single storey even if only one wing fits beside the door.
        let title: string
        if (upper) {
          const sleeping = axis || level % 2 === 1 ? main : !main
          title = sleeping
            ? index
              ? '书房'
              : '卧房'
            : index
              ? '盥洗间'
              : '茶室'
        } else if (floors === 1 && axis) {
          title = index ? '餐厨' : '卧房'
        } else if (main) {
          title = index ? '餐厨' : '会客厅'
        } else if (floors === 1) {
          title = !split || index ? '卧房' : '茶室'
        } else title = index ? '盥洗间' : '茶室'
        rooms.push({ left, right, front, back, level, title })
        const put = (
          kind: PartKind,
          offset: number,
          v: number,
          d: number,
          l: number,
          h: number,
        ) => {
          add(kind, outer - sign * (offset + d / 2), v, y, d, l, h, sign)
        }
        const size = Math.min(length - 0.54, 2.44)
        if (title === '会客厅' || title === '茶室') {
          put(
            title === '会客厅' ? 'sofa' : 'bench',
            0.03,
            center,
            0.79,
            size,
            0.89,
          )
          if (w >= 2.5)
            put('tea', 1.09, center, Math.min(0.76, w - 2.05), 1.33, 0.45)
        } else if (title === '卧房') {
          if (w < 2.6)
            put('single', 0.04, center, Math.min(1.2, w - 0.72), 2.04, 0.59)
          else
            put(
              'bed',
              0.03,
              center,
              Math.min(2.07, w - 0.72),
              Math.min(1.74, size),
              0.62,
            )
          if (w >= 2.6 && length > 3.28 && length < 4.85) {
            for (const i of [-1, 1])
              put('nightstand', 0.04, center + i * 1.224, 0.54, 0.53, 0.58)
          }
        } else if (title === '餐厨') {
          put('kitchen', 0.02, center, 0.72, size, 0.94)
          if (w > 3.57) put('table', 1.54, center, 0.88, 1.46, 0.79)
        } else if (title === '书房') put('desk', 0.04, center, 0.92, size, 0.81)
        else put('bath', 0.03, center, 0.74, 1.65, 0.92)
        if (length > 4.86) {
          put(
            index || upper ? 'shelf' : 'cabinet',
            0.025,
            front + 0.65,
            0.48,
            0.96,
            upper ? 2.12 : 1.12,
          )
          put('plant', 0.09, back - 0.56, 0.54, 0.54, 0.82)
        }
        if (split && w >= 3.5 && length > 3.2 && !index) {
          const pos = outer - sign * 1.62
          add('shelf', pos, back - 0.212, y, 1.29, 0.375, 1.66, 0)
        } else if (split && w > 4.64)
          add(
            'shelf',
            outer - 1.95 * sign,
            index ? front + 0.2 : back - 0.2,
            y,
            1.82,
            0.37,
            1.98,
            0,
          )
      }
    }
    if (level === floors - 1 && upper)
      add('rail', axis, start, y, half * 2, 0.085, 0.98)
  }
  return { site, parts, rooms, stairs, windows }
}
export function roomAt(plan: Plan, x: number, s: number, y: number) {
  const h = plan.site,
    { u, v } = local(h, x, s)
  if (
    Math.abs(u) > h.width / 2 ||
    v < 0 ||
    v > h.depth ||
    y > h.floor + h.rise * h.floors - 0.01
  )
    return
  const level = clamp(
    Math.floor((y - h.floor + 0.11) / h.rise),
    0,
    h.floors - 1,
  )
  const stair =
    h.floors > 1 &&
    y > h.floor + 0.03 &&
    Math.abs(u - h.axis) < h.half + 0.1 &&
    v >= h.start &&
    v < h.end
  const title = stair
    ? '楼梯'
    : plan.rooms.find(
        (r) =>
          r.level === level &&
          u >= r.left &&
          u <= r.right &&
          v >= r.front &&
          v <= r.back,
      )?.title || (v < h.start ? '门厅' : '过厅')
  return { title, stair, level, site: h, u, v }
}
