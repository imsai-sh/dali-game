import { validLandscape } from './shore/landscape'
import { validDetail } from './shore/detail'
import { validateLayer } from './shore/survey'
import {
  worldPoint,
  crossStreets,
  spine,
  monotone,
  type Promenade,
} from './shore/route'
import type { Streets, XZ } from './town'
type Guide = {
  id: string
  kind: '吃喝' | '闲逛' | '人文'
  hint: string
  about: string
  aliases?: string
  short?: string
  angle?: number
  height?: number
}
export interface Region {
  version: 1
  frame: string
  id: string
  unlockId: string
  requiresUnlock?: boolean
  labelSide?: 'west' | 'east'
  name: string
  en: string
  city: string
  searchPrefix: string
  x: number
  z: number
  view: [number, number, number, number, number]
  cruise: {
    mode: 'terrain' | 'absolute'
    path: number[][]
    speed: number
    altitude?: number
  }
  skim?: [number, number, number]
  area?: { center: XZ; size: number; profile: string }
  guide?: Guide[]
  intro?: string[]
  preferred?: string
  route?: XZ[]
  labels?: [string, number, number, number][]
  chartCenter?: XZ
  traffic?: { walk?: string[]; drive?: string[] }
  boats?: XZ[]
  towers?: string[]
  primary?: string[]
  revision?: string
  streets?: Streets
  promenade?: Promenade
}
type Manifest = {
  version: 1
  frame: string
  start: string
  home: string
  packs: string[]
  revisions?: Record<string, string>
}
type Access = { version: 1; locked: string[]; unlocked: string[] }
export const stops: Region[] = []
export let startIndex = 0,
  homeIndex = 0
const allowed = new Set<string>()
export const canEnter = (r: Region) => !!r && allowed.has(r.unlockId)
export const contains = (r: Region, x: number, z: number, margin = 0) =>
  !!r.area &&
  Math.max(Math.abs(x - r.area.center[0]), Math.abs(z - r.area.center[1])) <
    r.area.size / 2 - margin
export const regionAt = (x: number, z: number, margin = 0) =>
  stops.find((r) => canEnter(r) && contains(r, x, z, margin))
export const revision = (r: Region) =>
  r.revision ? '?v=' + encodeURIComponent(r.revision) : ''
export const packFile = (r: Region, name: string) =>
  import.meta.env.BASE_URL + 'world/regions/' + r.id + '/' + name + revision(r)
export const validId = (id: string) =>
  typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(id)
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const vector = (v: unknown, n: number) =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite)
export function validate(r: Region, id: string) {
  const q = r.promenade
  if (
    q &&
    (!r.area ||
      (q.detail !== undefined &&
        (!validDetail(q.detail) ||
          (!q.city &&
            (q.detail.planting ||
              q.detail.frontage?.width ||
              q.detail.frontage?.setback ||
              q.detail.frontage?.thirdFloor !== undefined)))) ||
      (q.waterfront !== undefined &&
        (!validateLayer(q.waterfront) || q.waterfront.source.path !== q.way)) ||
      (q.architecture !== undefined &&
        !['lakeside', 'courtyard'].includes(q.architecture)) ||
      (q.arrivals !== undefined &&
        (!q.arrivals ||
          typeof q.arrivals !== 'object' ||
          Array.isArray(q.arrivals) ||
          !Object.values(q.arrivals).every(
            (key) =>
              typeof key === 'string' && Object.hasOwn(q.scenes ?? {}, key),
          ))) ||
      (q.scenes !== undefined &&
        (!q.scenes || !Object.values(q.scenes).every((v) => vector(v, 5)))) ||
      typeof q.way !== 'string' ||
      !q.way ||
      typeof q.title !== 'string' ||
      !q.title ||
      !Number.isSafeInteger(q.seed) ||
      q.seed < 1 ||
      q.seed > 2147483646 ||
      (q.homeNames !== undefined &&
        (!Array.isArray(q.homeNames) ||
          !q.homeNames.length ||
          q.homeNames.length > 64 ||
          !q.homeNames.every(
            (name) =>
              typeof name === 'string' &&
              name.trim().length > 0 &&
              name.length <= 8,
          ))) ||
      (q.shopNames !== undefined &&
        (!Array.isArray(q.shopNames) ||
          q.shopNames.length !== q.signs?.length ||
          !q.shopNames.every(
            (name) =>
              typeof name === 'string' && name.length > 0 && name.length <= 10,
          ))) ||
      !Number.isInteger(q.first) ||
      q.first < 0 ||
      !Number.isInteger(q.last) ||
      q.last <= q.first ||
      !vector(q.anchor, 2) ||
      !vector(q.bounds, 2) ||
      !q.bounds.every(Number.isInteger) ||
      q.bounds[0] >= 0 ||
      q.bounds[1] <= 0 ||
      q.bounds[1] - q.bounds[0] > 6000 ||
      ![q.deck, q.rotation, q.seed].every(finite) ||
      !Array.isArray(q.signs) ||
      !q.signs.length ||
      !q.signs.every((s) => typeof s === 'string' && s.length <= 8) ||
      (q.city !== undefined
        ? !q.city ||
          q.waterfront !== undefined ||
          typeof q.city.avenue !== 'string' ||
          !q.city.avenue ||
          !vector(q.city.extent, 4) ||
          q.city.extent[0] >= 0 ||
          q.city.extent[1] <= 0 ||
          q.city.extent[2] > q.bounds[0] ||
          q.city.extent[3] < q.bounds[1] ||
          !finite(q.city.width) ||
          !validLandscape(q.city) ||
          q.city.width < (q.city.setting ? 2.1 : 8) ||
          q.city.width > 24 ||
          ![q.city.links, q.city.through].every(
            (v) =>
              Array.isArray(v) &&
              v.every((id) => typeof id === 'string' && id.length),
          ) ||
          (q.city.crossings !== undefined &&
            (!Array.isArray(q.city.crossings) ||
              !q.city.crossings.every(
                (c) =>
                  Array.isArray(c?.ways) &&
                  c.ways.length &&
                  c.ways.every((v) => typeof v === 'string' && v.length) &&
                  (c.offsets === undefined ||
                    (Array.isArray(c.offsets) &&
                      c.offsets.every(
                        (o) =>
                          Array.isArray(o) &&
                          o.length === 3 &&
                          c.ways.includes(o[0]) &&
                          Number.isSafeInteger(o[1]) &&
                          o[1] >= 0 &&
                          finite(o[2]),
                      ))),
              ))) ||
          (q.city.gatePlans !== undefined &&
            (!q.city.gatePlans ||
              typeof q.city.gatePlans !== 'object' ||
              Array.isArray(q.city.gatePlans) ||
              !Object.values(q.city.gatePlans).every(
                (v) => typeof v === 'string' && v.length,
              ))) ||
          !q.city.plaques ||
          !Object.values(q.city.plaques).every(
            (v) => typeof v === 'string' && v.length && v.length <= 8,
          )
        : !vector(q.bank, Math.ceil((q.bounds[1] - q.bounds[0]) / 10) + 1)))
  )
    throw Error('街区数据格式错误 ' + id)
  const t = r.cruise
  if (
    !validId(id) ||
    r.frame !== 'utm47n-620000-2850000' ||
    r.version !== 1 ||
    r.id !== id ||
    ![r.name, r.en, r.city, r.searchPrefix, r.unlockId].every(
      (x) => typeof x === 'string' && x.length > 0,
    ) ||
    (r.requiresUnlock !== undefined && typeof r.requiresUnlock !== 'boolean') ||
    (r.boats !== undefined &&
      (!Array.isArray(r.boats) || !r.boats.every((p) => vector(p, 2)))) ||
    (r.skim !== undefined &&
      (!vector(r.skim, 3) ||
        Math.hypot(r.skim[0] / 15700, r.skim[1] / 21100) > 1 ||
        !!r.promenade)) ||
    !vector(r.view, 5) ||
    Math.hypot(r.view[0] / 15700, r.view[2] / 21100) > 1 ||
    !vector([r.x, r.z], 2) ||
    !['terrain', 'absolute'].includes(t.mode) ||
    !(finite(t.speed) && t.speed > 0 && t.speed <= 215) ||
    (t.mode === 'terrain' && (!finite(t.altitude) || (t.altitude ?? 0) < 82)) ||
    !Array.isArray(t.path) ||
    t.path.length < 3 ||
    !t.path.every((v) => vector(v, t.mode === 'terrain' ? 2 : 3)) ||
    (r.area &&
      (!vector(r.area.center, 2) ||
        !(finite(r.area.size) && r.area.size > 0) ||
        !Array.isArray(r.guide) ||
        !r.guide.length ||
        !Array.isArray(r.intro) ||
        !r.intro.length ||
        !r.guide.every(
          (g) =>
            g.id &&
            ['人文', '吃喝', '闲逛'].includes(g.kind) &&
            typeof g.hint === 'string' &&
            typeof g.about === 'string',
        ) ||
        new Set(r.guide.map((g) => g.id)).size !== r.guide.length))
  )
    throw Error('区域格式不兼容 ' + id)
}
export function validateStreets(r: Region, data: Streets) {
  const line = (pts: XZ[]) =>
    Array.isArray(pts) && pts.every((v) => vector(v, 2))
  if (
    !data.food ||
    ![data.roads, data.water, data.parks, data.walls].every(Array.isArray) ||
    (r.promenade?.waterfront &&
      !data.places?.[r.promenade.waterfront.source.lookout]) ||
    (r.promenade &&
      !data.roads.some(
        ([id, , path]) =>
          id === r.promenade!.way && path.length > r.promenade!.last,
      )) ||
    !data.roads.every(
      ([id, name, path, w]) =>
        id && typeof name === 'string' && line(path) && finite(w),
    ) ||
    !data.water.every(([path]) => line(path)) ||
    !data.parks.every(line) ||
    !data.walls.every(([path]) => line(path)) ||
    !Object.values(data.food).every(
      ([name, x, z]) => typeof name === 'string' && vector([x, z], 2),
    ) ||
    !r.guide?.every((g) => {
      const p = data.places[g.id]
      return p && typeof p[0] === 'string' && vector(p.slice(1), 2)
    }) ||
    !r.intro?.every((id) => r.guide?.some((g) => g.id === id))
  )
    throw Error('地标数据缺失 ' + r.id)
  const q = r.promenade
  if (q)
    for (const [id, key] of Object.entries(q.arrivals ?? {})) {
      const place = data.places[id]
      const [x, s, y] = q.scenes![key]
      const [e, n] = worldPoint(q, x, s)
      if (
        !place ||
        !vector(place.slice(1), 2) ||
        Math.abs(y) > 0.6 ||
        Math.hypot(e - place[1], n - place[2]) > 147
      )
        throw Error('无效的地标到达点 ' + id)
    }
  for (const m of r.promenade?.detail?.models ?? [])
    if (
      typeof m.at === 'string' &&
      (!Object.hasOwn(data.places, m.at) ||
        !vector(data.places[m.at].slice(1), 2))
    )
      throw Error('地标引用缺失 ' + m.at)
  if (r.promenade?.city) {
    const { links, through } = r.promenade.city
    if (
      links.some((key) => !data.roads.some(([id]) => id === key)) ||
      through.some(
        (key) => !data.places[key] || !vector(data.places[key].slice(1), 2),
      )
    )
      throw Error('主街路径数据缺失 ' + r.id)
    monotone(spine(r.promenade, data))
    crossStreets(r.promenade, data)
  }
}
async function read<T>(file: string): Promise<T> {
  const res = await fetch(import.meta.env.BASE_URL + 'world/regions/' + file, {
    cache: file.includes('/') ? 'default' : 'no-store',
  })
  if (!res.ok) throw Error(file)
  return res.json()
}
// The host can supply user-specific grants on sign-in. No account is required offline.
export async function loadRegions(grants: readonly string[] = [], get = read) {
  const [index, policy] = await Promise.all([
    get<Manifest>('index.json'),
    get<Access>('access.json'),
  ])
  if (
    index.version !== 1 ||
    index.frame !== 'utm47n-620000-2850000' ||
    policy.version !== 1
  )
    throw Error('地区版本不兼容')
  const unlocked = new Set([...grants, ...policy.unlocked])
  const permits = (r: Region) =>
    unlocked.has(r.unlockId) ||
    (!r.requiresUnlock && !policy.locked.includes(r.unlockId))
  const results = await Promise.allSettled(
    index.packs.map(async (id) => {
      if (!validId(id)) throw Error('无效区域名')
      const version = index.revisions?.[id]
      const r = await get<Region>(
        id +
          '/region.json' +
          (version ? '?v=' + encodeURIComponent(version) : ''),
      )
      r.revision = version
      validate(r, id)
      delete r.streets
      if (r.area && permits(r)) {
        const data = await get<Streets>(id + '/streets.json' + revision(r))
        validateStreets(r, data)
        r.streets = data
      }
      return r
    }),
  )
  const installed: Region[] = []
  for (const result of results) {
    if (result.status === 'rejected') {
      console.warn('跳过异常区域包', result.reason)
      continue
    }
    const r = result.value
    if (installed.some((p) => p.id === r.id || p.unlockId === r.unlockId))
      throw Error('区域标识冲突 ' + r.id)
    installed.push(r)
  }
  const first = installed.findIndex((r) => r.id === index.start && permits(r))
  const home = installed.findIndex((r) => r.id === index.home && permits(r))
  const fallback = installed.findIndex((r) => r.streets)
  if (fallback < 0) throw Error('没有可探索的区域')
  stops.splice(0, stops.length, ...installed)
  allowed.clear()
  installed.filter(permits).forEach((r) => allowed.add(r.unlockId))
  startIndex = first < 0 ? fallback : first
  homeIndex = home < 0 ? startIndex : home
}
