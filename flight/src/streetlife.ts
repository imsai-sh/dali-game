import { contains, type Region } from './regions'
import * as T from 'three'
import { World, clamp } from './land'
import type { Streets, XZ, District } from './town'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Small details intended for the aerial camera. Pedestrians and carts are
// simulated on mapped centre lines; none of these are live positions.
type Route = { points: XZ[]; length: number; dist: number[] }
type Rider = {
  road: Route
  offset: number
  v: number
  lane: number
  scale: number
  paint: number
}
function route(points: XZ[]): Route {
  let length = 0
  const dist = points.map(([x, z], i) => {
    if (i) length += Math.hypot(x - points[i - 1][0], z - points[i - 1][1])
    return length
  })
  return { points, length, dist }
}
function sample({ points, length, dist }: Route, offset: number, lane: number) {
  let j = 1
  const u = ((offset % length) + length) % length
  while (dist[j] < u && j < points.length - 1) j++
  const [x, z] = points[j - 1],
    [a, b] = points[j],
    s = Math.max(0.001, dist[j] - dist[j - 1])
  const dx = (a - x) / s,
    dz = (b - z) / s
  return [
    x + (u - dist[j - 1]) * dx - dz * lane,
    z + (u - dist[j - 1]) * dz + dx * lane,
    Math.atan2(dx, dz),
  ]
}
function model(type: string) {
  const pieces: T.BufferGeometry[] = []
  function add(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rgb: number,
  ) {
    g.translate(x, y, z)
    const c = new T.Color(rgb).convertLinearToSRGB()
    const a = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < a.length; i += 3) {
      a[i] = c.r
      a[i + 1] = c.g
      a[i + 2] = c.b
    }
    g.setAttribute('color', new T.BufferAttribute(a, 3))
    pieces.push(g)
  }
  function box(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    color: number,
  ) {
    add(new T.BoxGeometry(a, b, c), x, y, z, color)
  }
  if (type === 'stall') {
    add(new T.CylinderGeometry(0.08, 1.54, 0.57, 10), 0, 2.48, 0, 0xffffff)
    add(new T.CylinderGeometry(1.53, 1.53, 0.15, 10), 0, 2.12, 0, 0xeee9de)
    box(0, 1.1, 0, 0.074, 2.2, 0.074, 0x523325)
    box(0, 0.49, 0, 1.42, 0.96, 1.92, 0x976143)
    box(0, 0.97, 0, 1.48, 0.12, 2.02, 0xf6dfbb)
  } else if (type === 'walk') {
    // Distant residents retain the seed silhouette, broad hat and apron.
    add(new T.SphereGeometry(0.38, 8, 6).scale(1, 1.2, 1), 0, 0.57, 0, 0xb47145)
    add(new T.CylinderGeometry(0.36, 0.34, 0.38, 8), 0, 0.43, 0, 0xffffff)
    add(new T.CylinderGeometry(0.065, 0.54, 0.29, 10), 0, 1, 0, 0xf7bc62)
    for (const i of [-1, 1]) box(0.145 * i, 0.15, 0, 0.15, 0.24, 0.17, 0x643924)
  } else {
    box(0, 0.59, 0, 1.81, 0.77, 4.25, 0xffffff)
    box(0, 1.12, -0.15, 1.65, 0.53, 2.89, 0x34444c)
    box(0, 1.41, -0.15, 1.62, 0.14, 2.42, 0xffffff)
    for (const s of [-1, 1]) {
      box(0.71 * s, 0.73, -2.14, 0.35, 0.21, 0.06, 0xaf3926)
      box(0.69 * s, 0.76, 2.14, 0.39, 0.18, 0.06, 0xffdfb9)
      for (const k of [-1, 1])
        add(
          new T.CylinderGeometry(0.37, 0.37, 0.27, 10).rotateZ(Math.PI / 2),
          0.82 * s,
          0.35,
          k * 1.31,
          0x242527,
        )
    }
  }
  const size = type === 'walk' ? 0.41 : type === 'stall' ? 1.43 : 1.48
  add(
    new T.CircleGeometry(size, 12)
      .rotateX(-Math.PI / 2)
      .scale(1, 1, type === 'car' ? 1.82 : 1.26),
    0.3,
    0.088,
    0.26,
    0x4f4b40,
  )
  return mergeGeometries(pieces)
}
export class StreetLife {
  private batches: { actors: Rider[]; mesh: T.InstancedMesh }[] = []
  private transform = new T.Object3D()
  private color = new T.Color()
  private last = -1
  constructor(
    group: T.Group,
    private world: World,
    data: Streets,
    district: District,
    uniforms: Record<string, T.IUniform>,
    common: string,
    region: Region,
  ) {
    const paint = new T.ShaderMaterial({
      uniforms,
      vertexColors: true,
      vertexShader: `varying vec3 wp,albedo;
   void main(){
   wp=(instanceMatrix*vec4(position,1.)).xyz;
   albedo=color.r>.99 && color.b>.99?instanceColor:color;
   gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
   }`,
      fragmentShader:
        common +
        `varying vec3 wp,albedo;
   void main(){
    vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
    vec3 c=albedo*(.67+max(0.,dot(sun,n))*.86)*(1.-.43*dusk);
    gl_FragColor=vec4(atmosphere(c,wp),1.);
   }`,
    })
    let seed = 751
    const rand = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const walk: Rider[] = [],
      car: Rider[] = [],
      stall: Rider[] = []
    const people = [
      0xf4e6cf, 0x25283d, 0xfbf6f0, 0x8dacc1, 0x935532, 0x354452, 0xd34427,
      0xd9ba67,
    ]
    const shade = [0xc35235, 0xf3e4c7, 0xe1c293, 0x905749, 0xf9dda7, 0x43615b]
    const pick = (a: number[]) => a[Math.floor(rand() * a.length)]
    for (const [, name, path, width, foot, area] of data.roads) {
      if (
        area ||
        width < 4.5 ||
        !name ||
        !path.every(([x, z]) => contains(region, x, z, -120))
      )
        continue
      const road = route(path)
      if (road.length < 35) continue
      if (foot && (region.traffic?.walk?.includes(name) ?? true)) {
        for (let i = 0; i < road.length; i += 1.25 + rand() * 3.7) {
          const s = rand() < 0.5 ? -1 : 1
          walk.push({
            road,
            offset: i,
            lane: s * (0.53 + rand() * (width * 0.32 - 0.59)),
            v: s * (0.72 + rand() * 0.68),
            paint: pick(people),
            scale: 0.85 + 0.27 * rand(),
          })
        }
        if (region.traffic?.walk)
          for (const side of [-1, 1])
            for (let i = 15; i < road.length - 15; i += 6 + rand() * 14) {
              if (rand() > 0.49) continue
              stall.push({
                road,
                offset: i,
                lane: side * (width / 2 - 0.13),
                v: 0,
                scale: 0.74 + rand() * 0.33,
                paint: pick(shade),
              })
            }
      } else if (
        !foot &&
        road.length > 170 &&
        width > 7 &&
        (region.traffic?.drive?.includes(name) ?? true)
      ) {
        for (let i = 0; i < road.length; i += 29 + rand() * 44) {
          const dir = rand() < 0.5 ? 1 : -1
          car.push({
            road,
            offset: i,
            lane: dir * width * 0.217,
            v: dir * 6.5,
            scale: 0.93 + 0.14 * rand(),
            paint: pick([
              0xf7f6f1, 0xa4b1b6, 0x1d292d, 0x4c5565, 0xffffff, 0x854432,
            ]),
          })
        }
      }
    }
    for (const path of district.aisles) {
      const road = route(path)
      for (let j = 0; j < road.length; j += 2.45) {
        const dir = rand() < 0.5 ? 1 : -1
        walk.push({
          road,
          offset: j,
          v: dir * 0.68,
          lane: dir * (0.3 + rand()),
          scale: 0.95,
          paint: pick(people),
        })
      }
    }
    for (const [type, actors] of [
      ['stall', stall],
      ['walk', walk],
      ['car', car],
    ] as const) {
      if (!actors.length) continue
      const mesh = new T.InstancedMesh(model(type), paint, actors.length)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.setColorAt(0, this.color)
      group.add(mesh)
      this.batches.push({ actors, mesh })
    }
  }
  tick(t: number, pos: T.Vector3) {
    if (t === this.last) return
    this.last = t
    const tmp = this.transform
    for (const { actors, mesh } of this.batches) {
      let n = 0
      for (const actor of actors) {
        const [x, z, yaw] = sample(
          actor.road,
          actor.offset + t * actor.v,
          actor.lane,
        )
        const d = (x - pos.x) ** 2 + (z - pos.z) ** 2
        if (d > 800 ** 2) continue
        tmp.position.set(x, this.world.level(x, z), z)
        tmp.rotation.y = yaw + (actor.v < 0 ? Math.PI : 0)
        tmp.scale.setScalar(actor.scale * clamp((800 ** 2 - d) / 190000, 0, 1))
        tmp.updateMatrix()
        mesh.setMatrixAt(n, tmp.matrix)
        mesh.setColorAt(
          n++,
          this.color.setHex(actor.paint).convertLinearToSRGB(),
        )
      }
      mesh.count = n
      mesh.instanceColor!.needsUpdate = true
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
