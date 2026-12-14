import type { Route } from './route'
import { stream } from './route'

// Hash immutable map identity, never array index, camera, LOD or load order.
// Lots without an OSM id are anchored to projected coordinates, not to the
// promenade's local axes. Round-trip reprojection is stable at 1 cm.
export function placeSeed(
  route: Route,
  kind: string,
  x: number,
  s: number,
  id?: string,
) {
  const [east, south] = route.world(x, s)
  const key = [
    route.region.id,
    route.config.seed,
    kind,
    id ?? Math.round(east * 100) + ',' + Math.round(south * 100),
  ].join('/')
  let h = 2166136261
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return 1 + (((h ^ (h >>> 16)) >>> 0) % 2147483646)
}

// Roof, sash size, timber and trim belong to a family. Each lot has its own
// dimensions and finishes within that family. Never change the land parcel.
const families = [
  // Limewash, beams, secondary trim, tile, window bay, aperture fraction
  [0xf1ebdd, 0x483129, 0x885437, 0x43505a, 2.72, 0.63],
  [0xeae8df, 0x303e43, 0x5d7274, 0x39434c, 3.32, 0.72],
  [0xe3d6c3, 0x633727, 0xa3623f, 0x4d4b49, 2.23, 0.6],
  [0xf6f1df, 0x343941, 0x535f77, 0x455262, 2.98, 0.51],
  [0xdccbb2, 0x483632, 0x966445, 0x524f4d, 3.58, 0.69],
  [0xede9de, 0x534839, 0x857359, 0x505856, 2.5, 0.55],
]
export function character(seed: number, storefront = false) {
  const r = stream(seed)
  const family = storefront
    ? seed % families.length
    : Math.floor(r(0, families.length))
  const [lime, beam, trim, tile, bay, fraction] = families[family]
  return {
    family,
    lime,
    beam,
    trim,
    tile,
    bay: bay * r(0.94, 1.09),
    fraction: fraction * r(0.92, 1.04),
    stone: [0x6c6861, 0x767574, 0x696d71, 0x80766b][Math.floor(r(0, 4))],
    dado: r(0.38, 0.69),
    bars: family === 1 ? 2 : family === 3 ? 3 : Math.floor(r(3, 6)),
    veranda: family === 2 || family === 0 || family === 4,
    shutters: family === 5 || family === 3,
    flower: [0xbc3d5d, 0xdf7862, 0xc75b8f, 0xf3c567, 0xffead0][
      Math.floor(r(0, 5))
    ],
    canopy: r(0.35, 0.76),
    trimHeight: r(0.12, 0.23),
  }
}
export function windowBays(
  style: ReturnType<typeof character>,
  a: number,
  b: number,
) {
  const n = Math.max(1, Math.floor((b - a) / style.bay + 0.24))
  const bay = (b - a) / n
  return Array.from({ length: n }, (_, j) => {
    const left = a + bay * j,
      right = left + bay
    const w = bay < 1.26 ? 0 : Math.min(2.6, bay * style.fraction, bay - 0.48)
    return { left, right, w, u: (left + right) * 0.5 }
  })
}
