import type { XZ } from '../town'
import type { Route } from './route'

export type Waterfront = {
  source: {
    tile: string
    path: string
    range: XZ
    marsh: string
    plaza: string
    lookout: string
    park: string
    dryBuilding: string
  }
  design: {
    wall: [number, number, number, string]
    quiet: XZ[]
    wharfHouse: string
    lookoutLabel?: string
  }
  surfaces: [string, string]
  trees: [string, number, number][]
  park: XZ[]
  dryBuilding: XZ[]
  marsh: XZ[]
  plaza: XZ[]
  openWater: number[]
}

export function validateLayer(q: Waterfront) {
  const xy = (a: unknown) =>
    Array.isArray(a) && a.length === 2 && a.every(Number.isFinite)
  const polygon = (a: XZ[]) =>
    Array.isArray(a) && a.length > 2 && a.length <= 2048 && a.every(xy)
  const w = q?.design?.wall,
    src = q?.source
  return (
    xy(src?.range) &&
    src.range.every(Number.isInteger) &&
    src.range[0] < src.range[1] &&
    src.range[1] - src.range[0] <= 10000 &&
    [
      src.path,
      src.plaza,
      src.marsh,
      src.lookout,
      src.park,
      src.dryBuilding,
      q?.design?.wharfHouse,
    ].every((id) => /^[nw]\d+$/.test(id)) &&
    Array.isArray(w) &&
    w.length === 4 &&
    w.slice(0, 3).every(Number.isFinite) &&
    typeof w[3] === 'string' &&
    w[3].length <= 10 &&
    (q.design.lookoutLabel === undefined ||
      (typeof q.design.lookoutLabel === 'string' &&
        q.design.lookoutLabel.length <= 10)) &&
    Array.isArray(q.design.quiet) &&
    q.design.quiet.every((v) => xy(v) && v[1] > v[0]) &&
    Array.isArray(q.surfaces) &&
    q.surfaces.length === 2 &&
    q.surfaces.every((v) => typeof v === 'string') &&
    polygon(q.park) &&
    polygon(q.dryBuilding) &&
    polygon(q.plaza) &&
    polygon(q.marsh) &&
    Array.isArray(q.trees) &&
    q.trees.length <= 512 &&
    q.trees.every(
      (t) => Array.isArray(t) && /^n\d+$/.test(t[0]) && xy(t.slice(1)),
    ) &&
    Array.isArray(q.openWater) &&
    q.openWater.length === (src.range[1] - src.range[0]) / 5 + 1 &&
    q.openWater.every(Number.isFinite)
  )
}

function section(ring: XZ[], s: number) {
  let low = Infinity,
    high = -Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j],
      [c, d] = ring[i]
    if (b > s === d > s) continue
    const x = a + ((c - a) * (s - b)) / (d - b)
    low = Math.min(low, x)
    high = Math.max(high, x)
  }
  return [low, high]
}

// Non-convex parks can have multiple disjoint interiors on the same scanline.
function contains(ring: XZ[], x: number, s: number) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j],
      [c, d] = ring[i]
    if (b > s !== d > s && x < a + ((s - b) * (c - a)) / (d - b))
      inside = !inside
  }
  return inside
}

export class Survey {
  readonly trees
  readonly park
  readonly plaza
  readonly marsh
  readonly lookoutName
  readonly lookout
  readonly platform
  readonly wall
  readonly shore
  readonly edge
  readonly quiet
  constructor(r: Route, q: Waterfront, coarse: (s: number) => number) {
    const convert = ([x, z]: XZ) => r.local(x, z)
    this.trees = q.trees.map(([id, e, n]) => {
      const [x, s] = r.local(e, n)
      return { id, x, s }
    })
    const [name, a, b] = r.region.streets!.places[q.source.lookout]
    this.lookoutName = q.design.lookoutLabel || name
    this.lookout = r.local(a, b)
    this.plaza = q.plaza.map(convert)
    this.park = q.park.map(convert)
    const dry = q.dryBuilding.map(convert)
    this.marsh = q.marsh.map(convert)
    this.wall = q.design.wall
    this.platform = [
      r.road(this.lookout[1], -5.08),
      this.lookout[0] - 3.68,
      4.72,
    ] as const
    this.quiet = (s: number) =>
      q.design.quiet.some(([a, b]) => s >= a && s <= b)
    const [start, end] = q.source.range
    const data = q.openWater
    this.edge = (s: number) => {
      const u = Math.max(0, Math.min(data.length - 1, (s - start) / 5))
      const i = Math.min(data.length - 2, Math.floor(u))
      return data[i] + (data[i + 1] - data[i]) * (u - i)
    }
    // Buildings and pedestrian paving must be on land. A spectrally dark
    // reed bed or a row of tree crowns is not evidence of walkable ground.
    const samples: number[] = []
    const [marshA, marshB] = [
      Math.min(...this.marsh.map((p) => p[1])),
      Math.max(...this.marsh.map((p) => p[1])),
    ]
    for (let s = start; s <= end; s++) {
      const bank = coarse(s),
        open = this.edge(s)
      const blend = Math.max(0, Math.min(1, (s - start) / 35, (end - s) / 24))
      const foot = section(this.plaza, s)[0]
      const near = Math.max(0, Math.min(1, (s - (this.lookout[1] - 61)) / 40))
      const margin = bank - open
      // Preserve the mapped pier channel. Move the land mask only part
      // way across mixed pixels; expose the rest as marsh and shallows.
      const reach = Math.min(Math.max(margin - 4, 0) * (0.17 + near * 0.47), 14)
      const reeds = Math.max(
        0,
        Math.min(1, (s - marshA) / 60, (marshB - s) / 60),
      )
      let x = bank - reach * (1 - reeds)
      const land = section(dry, s)[0]
      if (Number.isFinite(foot)) x = Math.min(x, foot - 0.65)
      if (Number.isFinite(land)) x = Math.min(x, land - 3.4)
      samples.push(bank + (x - bank) * blend)
    }
    // Keep the broad land/water transition smooth without erasing the quay.
    for (let i = 1; i < samples.length; i++)
      samples[i] = Math.min(samples[i], samples[i - 1] + 2.45)
    for (let i = samples.length - 2; i >= 0; i--)
      samples[i] = Math.min(samples[i], samples[i + 1] + 2.45)
    this.shore = (s: number) => {
      if (s <= start || s >= end) return coarse(s)
      const i = Math.floor(s - start)
      const a = s - start - i
      return Math.min(
        r.road(s, -5.22),
        samples[i] + a * (samples[i + 1] - samples[i]),
      )
    }
  }
  inPlaza(x: number, s: number) {
    return contains(this.plaza, x, s)
  }
  inPark(x: number, s: number) {
    return contains(this.park, x, s)
  }
  inMarsh(x: number, s: number) {
    return contains(this.marsh, x, s)
  }
  // U along the wall, V towards the village.
  wallPoint(u: number, v: number): XZ {
    const [x, s, a] = this.wall
    return [
      x + Math.sin(a) * u + Math.cos(a) * v,
      s + Math.cos(a) * u - Math.sin(a) * v,
    ]
  }
}
