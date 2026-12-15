import { loadRegions } from './regions'
import * as T from 'three'

export const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(b, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const rad = Math.PI / 180
export const gap = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const root = import.meta.env.BASE_URL + 'world/'
export class World {
  constructor(
    public data: Int16Array,
    public roofs: Int16Array,
  ) {}
  level(x: number, z: number) {
    const i = clamp(x / 48 + 1024, 0, 2047.99),
      j = clamp(z / 48 + 1024, 0, 2047.99)
    const a = Math.floor(i) + 2049 * Math.floor(j),
      t = i % 1
    const m = this.data
    return (
      0.25 *
      mix(mix(m[a], m[a + 1], t), mix(m[a + 2049], m[a + 2050], t), j % 1)
    )
  }
  // Ground tiles are split along the other two corners of each 48 m
  // cell. Use the rendered triangles, not the bilinear cruise estimate.
  surface(x: number, z: number) {
    const i = 48 * Math.floor(x / 48),
      j = 48 * Math.floor(z / 48)
    const u = (x - i) / 48,
      v = (z - j) / 48
    const b = this.level(i + 48, j),
      c = this.level(i, j + 48)
    const y =
      u + v <= 1
        ? this.level(i, j) * (1 - u - v) + b * u + c * v
        : this.level(i + 48, j + 48) * (u + v - 1) + b * (1 - v) + c * (1 - u)
    return Math.max(0, y)
  }
  floor(x: number, z: number) {
    return Math.max(this.level(x, z), 0)
  }
}
export async function assets(onload: (progress: number) => void) {
  let count = 0
  const done = () => onload(++count / 15)
  const loader = new T.TextureLoader()
  async function get(file: string) {
    const texture = await loader.loadAsync(root + file)
    texture.flipY = false
    texture.anisotropy = file === 'aerial.jpg' ? 4 : 2
    done()
    return texture
  }
  async function binary(file: string) {
    const r = await fetch(root + file)
    if (!r.ok) throw Error(file)
    const gzip = file.endsWith('terrain.bin')
    const stream = gzip
      ? new Response(r.body!.pipeThrough(new DecompressionStream('gzip')))
      : r
    const data = new Int16Array(await stream.arrayBuffer())
    if (gzip)
      for (let i = 1; i < data.length; i++) if (i % 2049) data[i] += data[i - 1]
    done()
    return data
  }
  const [
    canopy,
    dem,
    roofs,
    aerial,
    normal,
    shore,
    grain,
    azure,
    gold,
    chart,
    detail,
    habitat,
    shade,
    vapor,
  ] = await Promise.all([
    get('canopy.png'),
    binary('terrain.bin'),
    binary('places.bin'),
    get('aerial.jpg'),
    get('relief.jpg'),
    get('shore.png'),
    get('grain.jpg'),
    get('azure.jpg'),
    get('gold.jpg'),
    get('chart.jpg'),
    get('detail.jpg'),
    get('habitat.png'),
    get('shade.jpg'),
    get('vapor.png'),
    loadRegions().then(done),
  ])
  if (dem.length !== 2049 ** 2) throw Error('地形文件有误')
  detail.wrapS =
    detail.wrapT =
    grain.wrapS =
    grain.wrapT =
    azure.wrapS =
    gold.wrapS =
      T.RepeatWrapping
  return {
    canopy,
    world: new World(dem, roofs),
    aerial,
    normal,
    shore,
    grain,
    azure,
    gold,
    chart,
    detail,
    habitat,
    shade,
    vapor,
  }
}
export type Atlas = Awaited<ReturnType<typeof assets>>

// A shared, quantised elevation lattice prevents cracks at the tile boundaries.
// Each 6144 m patch has four resolutions. A short skirt hides T junctions.
function tile(world: World, ox: number, oz: number, stride: number) {
  const n = 128 / stride,
    s = 48 * stride,
    vertices: number[] = [],
    indices: number[] = []
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = ox + i * s,
        z = oz + j * s
      vertices.push(x, world.level(x, z), z)
      if (i < n && j < n) {
        const k = i + j * (n + 1)
        indices.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2)
      }
    }
  }
  for (let side = 0; side < 4; side++) {
    const first = vertices.length / 3
    for (let i = 0; i <= n; i++) {
      const k = [i, i * (n + 1) + n, n * (n + 2) - i, (n - i) * (n + 1)][side]
      vertices.push(
        vertices[k * 3],
        vertices[k * 3 + 1] - s * 0.84,
        vertices[k * 3 + 2],
      )
      if (i < n) {
        const next = k + [1, n + 1, -1, -n - 1][side],
          v = first + i
        indices.push(k, next, v, next, v + 1, v)
      }
    }
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}
export class Ground {
  patches = new Map<number, { object: T.Mesh; step: number }>()
  constructor(
    public scene: T.Scene,
    public world: World,
    public material: T.Material,
  ) {}
  update(x: number, z: number) {
    for (let i = -8; i < 8; i++)
      for (let j = -8; j < 8; j++) {
        const ox = 6144 * i,
          oz = 6144 * j
        const d = Math.hypot(
          Math.max(0, Math.abs(x - ox - 3072) - 3072),
          Math.max(0, Math.abs(z - oz - 3072) - 3072),
        )
        const id = i + j * 16
        const old = this.patches.get(id)
        const step =
          d < 7500 ? 1 : d < 14500 ? 2 : d < 23500 ? 4 : d < 36000 ? 8 : 0
        if (old?.step === step || (!old && !step)) continue
        if (old) {
          old.object.geometry.dispose()
          this.scene.remove(old.object)
          this.patches.delete(id)
        }
        if (step) {
          const object = new T.Mesh(
            tile(this.world, ox, oz, step),
            this.material,
          )
          object.renderOrder = 1
          this.scene.add(object)
          this.patches.set(id, { step, object })
        }
      }
  }
}
