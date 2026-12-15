import type { LakeInn } from './inn'

// Coordinates along the shop depth and along the street, before the facade
// shear. Both the mesher and Rapier consume these same solid parts.
export type Shop = {
  x: number
  s: number
  width: number
  depth: number
  skew: number
  h: number
  i: number
  label: string
  side?: number
  facade?: LakeInn
  yard: boolean
  arcade: boolean
}
export type Part = {
  kind: 'post' | 'wall' | 'counter' | 'shelf' | 'table' | 'seat' | 'beam'
  u: number
  v: number
  w: number
  d: number
  bottom: number
  top: number
}
// Measured along a street-facing wall from the jamb to the party wall.
// Both the masonry and the clear shop glass use this opening.
export function displayBay(length: number) {
  const start = 0.235,
    end = length - 0.44
  return { start, end, bottom: 0.41, top: 2.775, depth: 0.135 }
}
export function entrance(shop: Shop) {
  return shop.i % 3 === 1 ? 0.66 : ((shop.width - 0.62) / 3 - 0.36) / 2
}
export function room(shop: Shop) {
  const passage = shop.yard || shop.arcade
  const half = shop.width / 2
  const gap = entrance(shop)
  const parts: Part[] = []
  function add(
    kind: Part['kind'],
    u: number,
    v: number,
    w: number,
    d: number,
    top: number,
    bottom = 0,
  ) {
    parts.push({ kind, u, v, w, d, bottom, top })
  }
  for (const sign of [-1, 1]) {
    add('wall', 4.35, sign * (half - 0.08), 8.7, 0.16, 3.17)
    for (const face of [0, 8.6]) {
      const opening = face === 0 ? gap : passage ? 1.22 : 0
      if (!opening) continue
      add(
        'wall',
        face,
        (sign * (half + opening)) / 2,
        0.25,
        half - opening,
        3.17,
      )
      add(
        'post',
        face === 0 ? -0.16 : 8.44,
        sign * (opening + 0.08),
        0.25,
        0.16,
        2.83,
      )
    }
  }
  if (!passage) add('wall', 8.6, 0, 0.25, shop.width, 3.17)
  else add('beam', 8.55, 0, 0.33, 2.77, 3.17, 2.58)
  add('beam', -0.08, 0, 0.46, 2 * gap + 0.3, 3.17, 2.48)
  add('shelf', 4.35, half - 0.48, 6.16, 0.56, 2.38, 0.12)
  add('counter', 4.42, half - 1.72, 4.32, 0.77, 1.12, 0.12)
  if (shop.arcade) {
    add('shelf', 4.35, -half + 0.48, 6.16, 0.56, 2.38, 0.12)
    add('counter', 4.42, -half + 1.72, 4.32, 0.77, 1.12, 0.12)
    return parts
  }
  for (const u of [2.34, 6.27]) {
    add('table', u, -half + 1.65, 1.4, 1.02, 0.88, 0.12)
    for (const side of [-1, 1])
      add('seat', u + side * 1.07, -half + 1.65, 0.54, 0.54, 0.56, 0.12)
  }
  return parts
}
