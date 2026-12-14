import * as T from 'three'
import { Town, type District } from './town'
import { StreetLife } from './streetlife'
import { Sunlight } from './sunlight'
import { canEnter, contains, packFile, stops, type Region } from './regions'
import type { World } from './land'
import type { Villages } from './villages'

type Tile = { region: Region; town: Town; life: StreetLife; texture: T.Texture }
type Uniforms = Record<string, T.IUniform>
export async function geometry(url: string): Promise<District> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw Error(url)
  return new Response(
    res.body.pipeThrough(new DecompressionStream('gzip')),
  ).json()
}
function dispose({ town, texture }: Tile) {
  town.group.removeFromParent()
  const materials = new Set<T.Material>()
  town.group.traverse((m) => {
    if (m instanceof T.Mesh) {
      m.geometry.dispose()
      if (m instanceof T.InstancedMesh) m.dispose()
      materials.add(m.material)
    }
  })
  materials.forEach((m) => m.dispose())
  texture.dispose()
}

// One layer per visible region. Keep one warm slot for a destination or a return trip.
export class Districts {
  private cache = new Map<Region, Tile>()
  private pending = new Map<Region, Promise<void>>()
  private retryAfter = new Map<Region, number>()
  private active: Tile[] = []
  private sunlight: Sunlight
  private near: Region[] = []
  private latest?: Region
  private last = new T.Vector2(1e8, 1e8)
  private dirty = true
  constructor(
    private world: World,
    private villages: Villages,
    private u: Uniforms,
    private common: string,
  ) {
    this.sunlight = new Sunlight(u)
    villages.covered = (x, z) =>
      this.active.some((t) => contains(t.region, x, z, 16))
  }
  prepare(r: Region, asDestination = true) {
    if (asDestination) this.latest = r
    if (
      !canEnter(r) ||
      !r.streets ||
      this.cache.has(r) ||
      performance.now() < (this.retryAfter.get(r) ?? 0)
    )
      return
    if (!this.pending.has(r)) {
      const promise = this.load(r)
        .catch((e) => {
          this.retryAfter.set(r, performance.now() + 30000)
          console.warn('区域细节暂不可用', r.id, e)
        })
        .finally(() => this.pending.delete(r))
      this.pending.set(r, promise)
    }
    return this.pending.get(r)
  }
  private async load(region: Region) {
    const [data, texture] = await Promise.all([
      geometry(packFile(region, 'town.bin')),
      new T.TextureLoader().loadAsync(packFile(region, 'lanes.jpg')),
    ])
    if (this.latest !== region && !this.near.includes(region)) {
      texture.dispose()
      return
    }
    texture.flipY = false
    texture.anisotropy = 2
    try {
      const town = new Town(this.world, data, this.u, this.common, region)
      const life = new StreetLife(
        town.group,
        this.world,
        region.streets!,
        data,
        this.u,
        this.common,
        region,
      )
      this.cache.set(region, { region, texture, town, life })
      this.dirty = true
    } catch (e) {
      texture.dispose()
      throw e
    }
  }
  tick(
    renderer: T.WebGLRenderer,
    pos: T.Vector3,
    day: number,
    yaw: number,
    t: number,
  ) {
    const { x, z } = pos
    if (Math.hypot(x - this.last.x, z - this.last.y) > 110) {
      this.last.set(x, z)
      const dist = (r: Region) =>
        Math.hypot(x - r.area!.center[0], z - r.area!.center[1]) -
        r.area!.size / 2
      this.near = stops
        .filter((r) => r.streets && canEnter(r) && contains(r, x, z, -1870))
        .sort((a, b) => dist(a) - dist(b))
        .slice(0, 2)
      this.near.forEach((r) => this.prepare(r, false))
      this.dirty = true
    }
    let changed = false
    if (this.dirty) {
      this.dirty = false
      const tiles = this.near.flatMap((r) => this.cache.get(r) ?? [])
      if (
        tiles.length !== this.active.length ||
        tiles.some((tile, i) => tile !== this.active[i])
      ) {
        changed = true
        this.active.forEach((a) => a.town.group.removeFromParent())
        this.active = tiles
        for (const [i, key] of ['A', 'B'].entries()) {
          const tile = tiles[i],
            area = tile?.region.area
          this.u['zone' + key].value.set(
            area?.center[0] ?? 0,
            area?.center[1] ?? 0,
            area?.size ?? 0,
          )
          this.u['lanes' + key].value = tile?.texture ?? null
          if (tile) this.villages.group.add(tile.town.group)
        }
        this.sunlight.sync(tiles.map((a) => a.town.group))
      }
      for (const [r, tile] of this.cache) {
        if (this.cache.size <= 3) break
        if (!tiles.includes(tile) && this.latest !== r) {
          dispose(tile)
          this.cache.delete(r)
        }
      }
      tiles.forEach((a) => a.town.tick(x, z))
    }
    this.active.forEach((a) => a.life.tick(t, pos))
    this.sunlight.update(
      renderer,
      pos,
      this.u.sun.value,
      day,
      yaw,
      this.world.floor(x, z),
    )
    return changed
  }
}
