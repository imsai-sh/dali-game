import { shoreMask, relief, type Landscape } from './landscape'
import { placements } from './detail'
import { Survey, type Waterfront } from './survey'
import type { Region } from '../regions'
import type { XZ } from '../town'
export type Promenade = {
  detail?: import('./detail').Detail
  way: string
  first: number
  last: number
  anchor: XZ
  rotation: number
  bounds: XZ
  deck: number
  bank?: number[]
  city?: Landscape & {
    avenue: string
    links: string[]
    through: string[]
    width: number
    extent: [number, number, number, number]
    plaques: Record<string, string>
    gatePlans?: Record<string, string>
    crossings?: { ways: string[]; offsets?: [string, number, number][] }[]
  }
  seed: number
  signs: string[]
  shopNames?: string[]
  homeNames?: string[]
  title: string
  architecture?: 'lakeside' | 'courtyard'
  waterfront?: Waterfront
  arrivals?: Record<string, string>
  scenes?: Record<string, [number, number, number, number, number]>
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export function monotone(points: XZ[]) {
  if (points.length < 2 || points.some((v, i) => i && v[1] <= points[i - 1][1]))
    throw Error('街区路径需要沿纵轴单调')
  return (s: number) => {
    let i = 0,
      j = points.length - 1
    while (j - i > 1) {
      const m = (i + j) >> 1
      if (points[m][1] > s) j = m
      else i = m
    }
    return mix(
      points[i][0],
      points[j][0],
      clamp((s - points[i][1]) / (points[j][1] - points[i][1]), 0, 1),
    )
  }
}
export function stream(seed: number) {
  return (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647
    return a + ((b - a) * seed) / 2147483647
  }
}
// Each spine segment is sourced from the street pack. It may be reversed
// in OSM. Bridge interruptions at surveyed gate centres, not through buildings.
export function spine(q: Promenade, data: NonNullable<Region['streets']>) {
  const project = ([x, z]: XZ): XZ => {
    const dx = x - q.anchor[0],
      dz = z - q.anchor[1],
      c = Math.cos(q.rotation),
      s = Math.sin(q.rotation)
    return [-dx * c + dz * s, dx * s + dz * c]
  }
  const roads = new Map(data.roads.map(([id, , points]) => [id, points]))
  const nodes = roads
    .get(q.way)!
    .slice(q.first, q.last + 1)
    .map(project)
  if (q.city) {
    for (const id of q.city.links) nodes.push(...roads.get(id)!.map(project))
    for (const id of q.city.through) {
      const [, x, z] = data.places[id]
      nodes.push(project([x, z]))
    }
    nodes.sort((a, b) => a[1] - b[1])
    for (let i = nodes.length - 1; i > 0; i--)
      if (
        Math.hypot(
          nodes[i][0] - nodes[i - 1][0],
          nodes[i][1] - nodes[i - 1][1],
        ) < 0.05
      )
        nodes.splice(i, 1)
  }
  return nodes
}
// Cross streets use the same map frame, with lateral distance as the
// longitudinal axis. Offsets shift the walking line only, never the map.
export function crossStreets(
  q: Promenade,
  streets: NonNullable<Region['streets']>,
) {
  return (q.city?.crossings ?? []).map(({ ways, offsets = [] }) => {
    const nodes: XZ[] = []
    const cs = Math.cos(q.rotation),
      sn = Math.sin(q.rotation)
    for (const key of ways) {
      const road = streets.roads.find(([id]) => id === key)
      if (!road) throw Error('支路数据缺失 ' + key)
      const path = road[2].map(([x, z], j): XZ => {
        const dx = x - q.anchor[0],
          dz = z - q.anchor[1]
        const adjustment =
          offsets.find(([id, i]) => id === key && i === j)?.[2] ?? 0
        if (!Number.isFinite(adjustment) || Math.abs(adjustment) > road[3] / 2)
          throw Error('行走路线超出道路 ' + key)
        return [dx * sn + dz * cs + adjustment, -dx * cs + dz * sn]
      })
      if (path[0][1] > path.at(-1)![1]) path.reverse()
      if (nodes.length) {
        const last = nodes.at(-1)!
        if (Math.hypot(last[0] - path[0][0], last[1] - path[0][1]) > 0.3)
          throw Error('支路断开 ' + key)
        path.shift()
      }
      nodes.push(...path)
    }
    const at = monotone(nodes)
    return { at, min: nodes[0][1], max: nodes.at(-1)![1] }
  })
}
export function worldPoint(
  q: Promenade,
  x: number,
  s: number,
  cs = Math.cos(q.rotation),
  sn = Math.sin(q.rotation),
): XZ {
  const [a, b] = q.anchor
  return [a - x * cs + s * sn, b + x * sn + s * cs]
}
export class Route {
  readonly crossings: ReturnType<typeof crossStreets>
  readonly survey?: Survey
  readonly config: Promenade
  landmarks: ReturnType<typeof placements>
  readonly min: number
  readonly max: number
  readonly heading: number
  readonly bend: (s: number) => number
  readonly shore: (s: number) => number
  readonly metres: number[] = [0]
  private widths: number[] = []
  readonly length: number
  // Shared envelope for lot selection, walkable ground and the flight fade.
  readonly district: { first: number; last: number; inland: number }
  private cs: number
  private sn: number
  readonly wet: (x: number, s: number) => boolean
  readonly level: (x: number, s: number) => number
  constructor(
    public region: Region,
    readonly worldData?: import('../land').World,
  ) {
    const q = (this.config = region.promenade!)
    this.wet = shoreMask(q.city)
    this.level = relief(this, worldData)
    this.cs = Math.cos(q.rotation)
    this.sn = Math.sin(q.rotation)
    this.heading = Math.PI - q.rotation
    ;[this.min, this.max] = q.bounds
    this.district = { first: this.min - 270, last: this.max + 440, inland: 840 }
    if (q.city) {
      const [, inland, first, last] = q.city.extent
      this.district = { inland, first, last }
    }
    this.crossings = crossStreets(q, region.streets!)
    const nodes = spine(q, region.streets!)
    const raw = monotone(nodes)
    // Smooth sub-metre kinks at survey vertices without flattening the bays.
    this.bend = (s) => (raw(s - 2) + 2 * raw(s) + raw(s + 2)) * 0.25
    // Sections are cut on constant-s planes. Their horizontal extent must
    // grow by sec(theta) on sharp bends to preserve a driveable road width.
    for (let s = this.min; s <= this.max; s++) {
      const slope = (this.bend(s + 4) - this.bend(s - 4)) * 0.125
      this.widths.push(Math.max(1, Math.hypot(1, slope) / 1.05))
    }
    const mask = q.city
      ? () => q.city!.extent[0]
      : monotone(q.bank!.map((v, i) => [v, this.min + i * 10]))
    const coarse = (s: number) => {
      const edge = this.road(s, -5.22)
      // Satellite pixels cover 20 m. Snap the embankment to the path where
      // they overlap; preserve wider parcels, reeds and bays elsewhere.
      return q.city ? mask(s) : Math.min(edge, mask(s) + 13)
    }
    if (q.waterfront) this.survey = new Survey(this, q.waterfront, coarse)
    const bank = this.survey?.shore ?? coarse
    // The survey stops just beyond the street. Continue it to the edge of
    // the district using the DEM waterline. Sample once, so both collision
    // and rendering see the same coast without tracing it on each frame.
    if (!q.city && worldData) {
      const samples: XZ[] = []
      for (
        let s = this.district.first - 600;
        s <= this.district.last + 624;
        s += 24
      ) {
        if (s > this.min && s < this.max) continue
        const level = (x: number) => worldData.level(...this.world(x, s))
        let x = bank(s) - 160
        while (x < this.district.inland && level(x) < 0) x += 24
        const a = level(x - 24),
          b = level(x)
        if (a < 0 && b >= 0) x -= (24 * b) / (b - a)
        samples.push([x, s])
      }
      const beyond = monotone(samples)
      this.shore = (s: number) => {
        const d = Math.max(this.min - s, s - this.max)
        const t = clamp((d - 40) / 185, 0, 1)
        return t === 0 ? bank(s) : mix(bank(s), beyond(s), t * t * (3 - 2 * t))
      }
    } else this.shore = bank
    let m = 0
    for (let s = this.min + 1; s <= this.max; s++) {
      m += Math.hypot(1, this.bend(s) - this.bend(s - 1))
      this.metres.push(m)
    }
    this.length = m
    this.landmarks = placements(this)
  }
  margin(x: number, s: number) {
    const city = this.config.city
    if (city) {
      const [west, east, south, north] = city.extent
      return Math.min(x - west, east - x, s - south, north - s) + 94
    }
    return Math.min(
      s - this.district.first + 158,
      this.district.last + 158 - s,
      this.district.inland + 158 - x,
      x - this.shore(s) + 490,
    )
  }
  terrain(s: number) {
    const { first, last } = this.district
    return -0.092 + Math.max(0, first - 110 - s, s - last - 110) * 0.003
  }
  world(x: number, s: number): XZ {
    return worldPoint(this.config, x, s, this.cs, this.sn)
  }
  local(east: number, south: number): XZ {
    const [a, b] = this.config.anchor,
      x = east - a,
      z = south - b
    return [-x * this.cs + z * this.sn, x * this.sn + z * this.cs]
  }
  yaw(s: number) {
    return Math.atan((this.bend(s + 2) - this.bend(s - 2)) * 0.25)
  }
  private sample(series: number[], s: number) {
    const u = clamp(s - this.min, 0, series.length - 1),
      i = Math.floor(u)
    return mix(series[i], series[Math.min(i + 1, series.length - 1)], u - i)
  }
  along(s: number) {
    return this.sample(this.metres, s)
  }
  width(s: number) {
    return this.sample(this.widths, s)
  }
  road(s: number, offset: number) {
    return this.bend(s) + offset * this.width(s)
  }
  lateral(x: number, s: number) {
    return (x - this.bend(s)) / this.width(s)
  }
  nearest(x: number, s: number) {
    let best = Infinity,
      foot = clamp(s, this.min, this.max)
    const check = (t: number) => {
      const d = Math.hypot(this.bend(t) - x, t - s)
      if (d < best) {
        foot = t
        best = d
      }
    }
    check(foot)
    for (let t = this.min; t <= this.max; t += 5) check(t)
    const near = foot
    for (
      let t = Math.max(this.min, near - 6);
      t <= Math.min(this.max, near + 6);
      t += 0.25
    )
      check(t)
    return { s: foot, d: best }
  }
}
