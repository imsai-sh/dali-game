import type { Region } from '../regions'
import type { XZ } from '../town'
export type Promenade = {
  way: string
  first: number
  last: number
  anchor: XZ
  rotation: number
  bounds: XZ
  deck: number
  bank: number[]
  seed: number
  signs: string[]
  shopNames?: string[]
  homeNames?: string[]
  title: string
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export function monotone(points: XZ[]) {
  if (points.length < 2 || points.some((v, i) => i && v[1] <= points[i - 1][1]))
    throw Error('湖岸路径需要沿纵轴单调')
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
export class Route {
  readonly config: Promenade
  readonly min: number
  readonly max: number
  readonly heading: number
  readonly bend: (s: number) => number
  readonly shore: (s: number) => number
  readonly metres: number[] = [0]
  private widths: number[] = []
  readonly length: number
  // Shared envelope for lot selection, walkable ground and the flight fade.
  readonly district:{first:number;last:number;inland:number}
  private cs: number
  private sn: number
  constructor(public region: Region) {
    const q = (this.config = region.promenade!)
    this.cs = Math.cos(q.rotation)
    this.sn = Math.sin(q.rotation)
    this.heading = Math.PI - q.rotation
    ;[this.min, this.max] = q.bounds
    this.district={first:this.min-270,last:this.max+440,inland:840}
    const path = region
      .streets!.roads.find(([id]) => id === q.way)![2]
      .slice(q.first, q.last + 1)
    const nodes = path.map(([x, z]) => this.local(x, z))
    const raw = monotone(nodes)
    // Smooth sub-metre kinks at survey vertices without flattening the bays.
    this.bend = (s) => (raw(s - 2) + 2 * raw(s) + raw(s + 2)) * 0.25
    // Sections are cut on constant-s planes. Their horizontal extent must
    // grow by sec(theta) on sharp bends to preserve a driveable road width.
    for (let s = this.min; s <= this.max; s++) {
      const slope = (this.bend(s + 4) - this.bend(s - 4)) * 0.125
      this.widths.push(Math.max(1, Math.hypot(1, slope) / 1.05))
    }
    const mask = monotone(q.bank.map((v, i) => [v, this.min + i * 10]))
    this.shore = (s) => {
      const edge = this.road(s, -5.22)
      // Satellite pixels cover 20 m. Snap the embankment to the path where
      // they overlap; preserve wider parcels, reeds and bays elsewhere.
      return Math.min(edge, mask(s) + 13)
    }
    let m = 0
    for (let s = this.min + 1; s <= this.max; s++) {
      m += Math.hypot(1, this.bend(s) - this.bend(s - 1))
      this.metres.push(m)
    }
    this.length = m
  }
  terrain(s:number){
    const {first,last}=this.district
    return -.092+Math.max(0,first-110-s,s-last-110)*.003
  }
  world(x: number, s: number): XZ {
    const [a, b] = this.config.anchor
    return [a - x * this.cs + s * this.sn, b + x * this.sn + s * this.cs]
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
