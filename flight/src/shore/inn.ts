import { stream, type Promenade } from './route'
import { character } from './style'

// Design choices inferred from the type of street, never survey attributes.
// Renderers and collision both consume the same silhouette and balcony levels.
export function lakeInn(
  seed: number,
  depth: number,
  width: number,
  floors: number,
) {
  const r = stream(seed)
  const pick = <T>(entries: T[]) => entries[Math.floor(r() * entries.length)]
  const family = pick([
    'bay',
    'courtyard',
    'loggia',
    'studio',
    'panorama',
  ] as const)
  const roof =
    depth < 4
      ? (['terrace', 'tile', 'terrace', 'gable'] as const)[seed % 4]
      : pick(['tile', 'tile', 'gable', 'terrace'] as const)
  const rise =
    roof === 'terrace'
      ? 0
      : roof === 'gable'
        ? Math.min(width * 0.14, r(1.03, 1.54))
        : Math.min(depth * 0.19, r(0.92, 1.46))
  const columns =
    family === 'studio'
      ? 4
      : family === 'panorama' || family === 'loggia'
        ? 2
        : 3
  const fraction = {
    bay: 0.67,
    courtyard: 0.52,
    loggia: 0.775,
    studio: 0.56,
    panorama: 0.82,
  }[family]
  const apron =
    family === 'bay' || family === 'studio'
      ? r(0.62, 0.84)
      : family === 'courtyard'
        ? 0.88
        : r(0.13, 0.32)
  const projection =
    family === 'loggia' ? 1.02 : family === 'bay' && r() > 0.35 ? 0.73 : 0
  const balconyWidth = family === 'loggia' ? width - 1.04 : width * 0.57
  const balconies = Array.from(
    { length: floors - 1 },
    (_, j) => 3.63 + j * 3.09,
  ).filter((_, j) => projection && (j === 0 || family === 'loggia'))
  return {
    family,
    columns,
    fraction,
    apron,
    projection,
    balconyWidth,
    balconies,
    roof,
    rise,
    plaster: pick([0xf7f5f0, 0xf5f4ee, 0xf1f0ed, 0xf3f2eb, 0xfffaf0, 0xeceeec]),
    stone: pick([0x7c7e7b, 0x88847e, 0x656c72, 0xa09a8b]),
    frames: pick([0x263237, 0x414644, 0x3c4246, 0x525454, 0x54483c]),
    tile: pick([0x565e62, 0x505556, 0x565859, 0x646465]),
    cloth: pick([0xece5d6, 0xe8ddc8, 0x546b65, 0xa16a4e, 0x627273]),
    awning: r() < 0.51,
    flowers: r() < 0.31,
    planter: r() < 0.45,
    sign: Math.floor(r(0, 3)),
  }
}
export type LakeInn = ReturnType<typeof lakeInn>

// A double-sided commercial street can include both new and traditional
// shops. Keep the decoration stream independent from parcel geometry.
export function frontageStyle(
  q: Promenade,
  seed: number,
  depth: number,
  width: number,
  floors: number,
  r = stream(seed),
) {
  const f = lakeInn(seed, depth, width, floors)
  const choice = stream(seed ^ 0x654123)
  const row = q.detail?.frontage
  const historic =
    choice() >= (row?.modern ?? (q.architecture === 'lakeside' ? 1 : 0))
  const finish = q.detail?.finishes
  const style = character(seed, true, !historic, finish)
  if (historic) {
    Object.assign(f, {
      roof: r() > 0.82 ? 'gable' : 'tile',
      rise: Math.min(1.54, depth * 0.225),
      tile: style.tile,
      frames: style.beam,
      plaster: style.lime,
      columns: r() > 0.72 ? 4 : 3,
      fraction: r(0.53, 0.82),
      apron: r(0.67, 1.05),
      projection: 0,
      balconies: [],
    })
  } else {
    if (finish?.walls) f.plaster = style.lime
    if (finish?.tiles) f.tile = style.tile
    if (finish?.frames) f.frames = style.beam
  }
  f.fraction = Math.min(0.91, f.fraction * (finish?.windowScale ?? 1))
  if (row?.flowers !== undefined) f.flowers = choice() < row.flowers
  if (row?.awnings !== undefined) f.awning = choice() < row.awnings
  return { ...f, historic }
}
