import type { XZ } from '../town'
import type { Route } from './route'

export type Finishes = {
  walls?: string[]
  tiles?: string[]
  frames?: string[]
  windowScale?: number
  veranda?: number
}
export type Landmark = {
  file: string
  name: string
  // A street pack place id or an explicit position in the shared map frame.
  at: string | XZ
  yaw: number
  scale: number
  replaces?: string
  reserve: XZ
  // Local right, forward, half width, half depth, base, top (metres).
  boxes: [number, number, number, number, number, number][]
  pavement?: string
  // Hand placed public space dressing, in metres from the landmark.
  props?: [
    'tree' | 'parasol' | 'flowers' | 'visitor' | 'stand',
    number,
    number,
    number,
  ][]
}
export type Detail = {
  version: 1
  finishes?: Finishes
  overrides?: Record<string, Finishes>
  paving?: string
  soil?: string
  frontage?: {
    width?: XZ
    setback?: XZ
    thirdFloor?: number
    modern?: number
    flowers?: number
    awnings?: number
  }
  planting?: { spacing: XZ; flowering: number }
  models?: Landmark[]
}

const color = (v: string) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
export const rgb = (v: string) => parseInt(v.slice(1), 16)
const pair = (v: XZ) =>
  Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
const validRange = (v: XZ, min: number, max: number) =>
  pair(v) && v[0] >= min && v[1] >= v[0] && v[1] <= max
const probability = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1
const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
const keys = (v: object, names: string[]) =>
  record(v) && Object.keys(v).every((k) => names.includes(k))
function finishes(f: Finishes) {
  return (
    keys(f, ['walls', 'tiles', 'frames', 'windowScale', 'veranda']) &&
    [f.walls, f.tiles, f.frames].every(
      (v) =>
        v === undefined ||
        (Array.isArray(v) && v.length > 0 && v.length <= 32 && v.every(color)),
    ) &&
    (f.windowScale === undefined ||
      (Number.isFinite(f.windowScale) &&
        f.windowScale >= 0.6 &&
        f.windowScale <= 1.4)) &&
    (f.veranda === undefined || probability(f.veranda))
  )
}
function landmark(m: Landmark) {
  return (
    keys(m, [
      'file',
      'name',
      'at',
      'replaces',
      'yaw',
      'scale',
      'reserve',
      'boxes',
      'pavement',
      'props',
    ]) &&
    (m.replaces === undefined ||
      (typeof m.replaces === 'string' && /^[wnr]\d+$/.test(m.replaces))) &&
    typeof m.file === 'string' &&
    /^[a-z0-9][a-z0-9-]{0,62}\.glb$/.test(m.file) &&
    typeof m.name === 'string' &&
    m.name.trim().length > 0 &&
    m.name.length <= 32 &&
    (typeof m.at === 'string' ? /^[wnr]\d+$/.test(m.at) : pair(m.at)) &&
    Number.isFinite(m.yaw) &&
    Number.isFinite(m.scale) &&
    m.scale > 0 &&
    m.scale <= 100 &&
    pair(m.reserve) &&
    m.reserve.every((v) => v > 0 && v <= 200) &&
    (m.pavement === undefined || color(m.pavement)) &&
    (m.props === undefined ||
      (Array.isArray(m.props) &&
        m.props.length <= 96 &&
        m.props.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 4 &&
            ['tree', 'parasol', 'flowers', 'visitor', 'stand'].includes(p[0]) &&
            p.slice(1).every(Number.isFinite) &&
            Math.abs(p[1]) < m.reserve[0] &&
            Math.abs(p[2]) < m.reserve[1] &&
            (p[0] !== 'tree' || (p[3] >= 3 && p[3] <= 13)),
        ))) &&
    Array.isArray(m.boxes) &&
    m.boxes.length > 0 &&
    m.boxes.length <= 128 &&
    m.boxes.every(
      (b) =>
        Array.isArray(b) &&
        b.length === 6 &&
        b.every(Number.isFinite) &&
        b[2] > 0 &&
        b[3] > 0 &&
        b[5] > b[4] &&
        (Math.abs(b[0]) + b[2]) * m.scale <= m.reserve[0] &&
        (Math.abs(b[1]) + b[3]) * m.scale <= m.reserve[1],
    )
  )
}
export function validDetail(d: Detail) {
  if (
    !keys(d, [
      'version',
      'finishes',
      'overrides',
      'paving',
      'soil',
      'frontage',
      'planting',
      'models',
    ]) ||
    d.version !== 1
  )
    return false
  const { frontage: f, planting: p, models, overrides } = d
  return (
    (d.finishes === undefined || finishes(d.finishes)) &&
    (overrides === undefined ||
      (record(overrides) &&
        Object.entries(overrides).every(
          ([id, v]) => /^[wnr]\d+$/.test(id) && finishes(v),
        ))) &&
    [d.paving, d.soil].every((c) => c === undefined || color(c)) &&
    (f === undefined ||
      (keys(f, [
        'width',
        'setback',
        'thirdFloor',
        'modern',
        'flowers',
        'awnings',
      ]) &&
        (f.width === undefined || validRange(f.width, 6, 18)) &&
        (f.setback === undefined || validRange(f.setback, 0.4, 6)) &&
        [f.thirdFloor, f.modern, f.flowers, f.awnings].every(
          (v) => v === undefined || probability(v),
        ))) &&
    (p === undefined ||
      (keys(p, ['spacing', 'flowering']) &&
        validRange(p.spacing, 8, 150) &&
        probability(p.flowering))) &&
    (models === undefined ||
      (Array.isArray(models) && models.length <= 32 && models.every(landmark)))
  )
}

export function placements(route: Route) {
  return (route.config.detail?.models ?? []).map((m) => {
    const [east, south] =
      typeof m.at === 'string'
        ? (route.region.streets!.places[m.at].slice(1, 3) as XZ)
        : m.at
    const [x, s] = route.local(east, south)
    const c = Math.cos(m.yaw),
      k = Math.sin(m.yaw)
    const point = (u: number, v: number): XZ => [
      x + c * u + k * v,
      s - k * u + c * v,
    ]
    const [rx, rs] = m.reserve
    const outline = [
      point(-rx, -rs),
      point(rx, -rs),
      point(rx, rs),
      point(-rx, rs),
    ]
    const inside = (a: number, b: number, margin = 0) =>
      Math.abs(c * (a - x) - k * (b - s)) < rx + margin &&
      Math.abs(k * (a - x) + c * (b - s)) < rs + margin
    return { m, x, s, d: rx * 2, l: rs * 2, a: m.yaw, outline, inside, point }
  })
}
