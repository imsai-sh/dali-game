// Contact states only. They select neither an avatar nor an input scheme.
export const motions = ['walk', 'fly'] as const
export type Motion = (typeof motions)[number]
export const motionNames = { walk: '贴地漫游', fly: '空中漫游' }
export const skinIds = ['cloud'] as const
export type Skin = (typeof skinIds)[number]
export const defaultSkin: Skin = 'cloud'
export type FlightState = {
  mode?: Motion
  skin?: Skin
  version: 1
  sequence: number
  time: number
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  roll: number
  speed: number
  paused: boolean
}
export function validState(v: unknown): v is FlightState {
  if (!v || typeof v !== 'object') return false
  const s = v as FlightState
  return (
    s.version === 1 &&
    (s.skin === undefined || skinIds.includes(s.skin)) &&
    (s.mode === undefined || motions.includes(s.mode)) &&
    Number.isSafeInteger(s.sequence) &&
    s.sequence >= 0 &&
    [s.time, s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.speed].every(
      Number.isFinite,
    ) &&
    Math.hypot(s.x / 15700, s.z / 21100) < 1.002 &&
    s.y >= 0 &&
    s.y <= 5000 &&
    Math.abs(s.pitch) < 1.65 &&
    Math.abs(s.roll) < 0.6 &&
    Math.abs(s.yaw) < 1e5 &&
    s.speed >= 0 &&
    s.speed < 5000 &&
    typeof s.paused === 'boolean'
  )
}

// World-space metres. The old town fits inside one cell with its entire horizon.
const size = 16000
export const horizon = 5000
export const namedRange = 2000
export const viewLimit = 24
export const cellPattern = /^(?:-2|-1|0),(?:-2|-1|0|1)$/
export const cellAt = (x: number, z: number) =>
  Math.floor((x - 4000) / size) + ',' + Math.floor(z / size)

// Primary first. Preload neighbouring cells before reaching their visibility
// radius. A point can intersect at most four cells, including at a corner.
export function cellsAt(x: number, z: number) {
  const cells = [cellAt(x, z)]
  const i = Math.floor((x - 4000) / size),
    j = Math.floor(z / size)
  const dx = x - 4000 - i * size,
    dz = z - j * size
  const west = dx < size / 2,
    north = dz < size / 2
  const a = west ? dx : size - dx,
    b = north ? dz : size - dz
  const u = i + (west ? -1 : 1),
    v = j + (north ? -1 : 1)
  const add = (c: string, d: number) => {
    if (d <= horizon + 250 && cellPattern.test(c)) cells.push(c)
  }
  add(u + ',' + j, a)
  add(i + ',' + v, b)
  add(u + ',' + v, Math.hypot(a, b))
  return cells
}

export function range(
  a: Pick<FlightState, 'x' | 'y' | 'z'>,
  b: Pick<FlightState, 'x' | 'y' | 'z'>,
) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function intervalFor(metres: number) {
  return metres <= 300 ? 200 : metres <= namedRange ? 800 : 2000
}
export type Track = FlightState & { distant?: boolean }
export type Delta = {
  t: 'sky'
  sample?: boolean
  reset?: boolean
  interval?: number
  self?: string
  updates?: [string, Track][]
  gone?: string[]
}
