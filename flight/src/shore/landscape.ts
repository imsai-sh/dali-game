import type { World } from '../land'
import type { Route } from './route'

export type Landscape = {
  setting?: 'marsh' | 'summit' | 'village' | 'market' | 'river' | 'coast'
  sides?: (-1 | 1)[]
  // Projected x,s pairs per ring. Exterior followed by zero or more holes.
  ground?: number[][][]
}
export function validLandscape(c: Landscape) {
  if (c.setting === undefined)
    return c.ground === undefined && c.sides === undefined
  const natural = c.setting === 'marsh' || c.setting === 'summit'
  let total = 0,
    spans = 0
  const validRing = (ring: number[]) => {
    if (!Array.isArray(ring) || ring.length < 6 || ring.length % 2 !== 0)
      return false
    total += ring.length
    if (
      total > 50000 ||
      !ring.every((v) => Number.isFinite(v) && Math.abs(v) <= 8000)
    )
      return false
    let area = 0
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1]
      spans += Math.abs(ring[i + 1] - ring[j + 1])
    }
    return Math.abs(area) > 0 && spans <= 2e6
  }
  return (
    (natural || ['village', 'market', 'river', 'coast'].includes(c.setting)) &&
    Array.isArray(c.sides) &&
    c.sides.length <= (natural ? 0 : 2) &&
    new Set(c.sides).size === c.sides.length &&
    c.sides.every((v) => v === -1 || v === 1) &&
    Array.isArray(c.ground) &&
    c.ground.length > 0 &&
    c.ground.length <= 256 &&
    c.ground.every(
      (p) => Array.isArray(p) && p.length > 0 && p.every(validRing),
    )
  )
}

// The polygon is a surveyed/derived deck in street coordinates. Keep
// traffic lanes and piers in the same frame even when a bridge cuts
// diagonally across the district's main street.
export function bridgeAxes([a, b, c, d]: [number, number][]) {
  const x = (a[0] + b[0]) / 2,
    s = (a[1] + b[1]) / 2
  const dx = (c[0] + d[0]) / 2 - x,
    ds = (c[1] + d[1]) / 2 - s
  const length = Math.hypot(dx, ds),
    width = Math.hypot(a[0] - b[0], a[1] - b[1])
  const yaw = Math.atan2(dx, ds),
    cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  const local = (u: number, v: number) => [
    (u - x) * cos - (v - s) * sin,
    (u - x) * sin + (v - s) * cos,
  ]
  const point = (u: number, v: number) => [
    x + u * cos + v * sin,
    s - u * sin + v * cos,
  ]
  const contains = (u: number, v: number, pad = 0) => {
    const [side, along] = local(u, v)
    return (
      Math.abs(side) <= width / 2 + pad &&
      along >= -pad &&
      along <= length + pad
    )
  }
  return { x, s, length, width, yaw, local, point, contains }
}

// Index only the edges that can intersect a given horizontal ray. The same
// rings are triangulated by the drawing pass. No pixel reads in a game tick.
export function shoreMask(city?: Landscape) {
  if (!city?.ground) return () => false
  const alpine = city.setting === 'summit'
  const rows = new Map<number, number[][]>()
  for (const patch of city.ground)
    for (const ring of patch) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const a = ring[i],
          b = ring[i + 1],
          c = ring[j],
          d = ring[j + 1]
        if (b === d) continue
        const edge = [a, b, d, (c - a) / (d - b)]
        for (
          let k = Math.floor(Math.min(b, d) / 16);
          k <= Math.floor(Math.max(b, d) / 16);
          k++
        ) {
          if (!rows.has(k)) rows.set(k, [])
          rows.get(k)!.push(edge)
        }
      }
    }
  return (x: number, s: number) => {
    if (alpine && Math.max(Math.abs(x), Math.abs(s)) >= 192) return false
    let wet = true
    for (const [a, b, d, m] of rows.get(Math.floor(s / 16)) ?? []) {
      if (b > s !== d > s && x < a + (s - b) * m) wet = !wet
    }
    return wet
  }
}

// Retain a level platform around the mountain tarn. Beyond it, join the
// regional DEM continuously, including on the far side of the trail.
export function relief(r: Route, world?: World) {
  if (!world || r.config.city?.setting !== 'summit') return () => 0
  const sample = (x: number, s: number) => {
    const t = Math.min(
      1,
      Math.max(0, (Math.max(Math.abs(x), Math.abs(s)) - 192) / 240),
    )
    if (!t) return 0
    const [e, n] = r.world(x, s)
    return (world.level(e, n) - r.config.deck) * t * t * (3 - 2 * t)
  }
  // Same diagonal as the 8 m mesh, so the ground can't pierce the camera.
  return (x: number, s: number) => {
    const i = 8 * Math.floor(x / 8),
      j = 8 * Math.floor(s / 8),
      u = (x - i) / 8,
      v = (s - j) / 8
    if (u > v)
      return (
        sample(i, j) * (1 - u) +
        sample(i + 8, j) * (u - v) +
        sample(i + 8, j + 8) * v
      )
    return (
      sample(i, j) * (1 - v) +
      sample(i, j + 8) * (v - u) +
      sample(i + 8, j + 8) * u
    )
  }
}
