import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Colour the vertices once, then batch all rigid parts with the same finish.
// The material, geometry and texture can be shared, while pivots belong to one actor.
export class Parts {
  private pieces: T.BufferGeometry[] = []
  constructor(private detail = 16) {}
  add(
    g: T.BufferGeometry,
    ink: number,
    shade?: (x: number, y: number, z: number, c: T.Color) => void,
  ) {
    const p = g.getAttribute('position'),
      rgb = new Float32Array(p.count * 3)
    const c = new T.Color()
    for (let i = 0; i < p.count; i++) {
      c.setHex(ink)
      shade?.(p.getX(i), p.getY(i), p.getZ(i), c)
      c.toArray(rgb, i * 3)
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    this.pieces.push(g)
    return g
  }
  oval(
    ink: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry = rx,
    rz = rx,
    angle = 0,
  ) {
    const g = new T.SphereGeometry(
      1,
      this.detail,
      Math.max(5, Math.ceil(this.detail * 0.68)),
    )
    return this.add(g, ink, (_, h, __, c) => c.multiplyScalar(0.91 + 0.09 * h))
      .scale(rx, ry, rz)
      .rotateZ(angle)
      .translate(x, y, z)
  }
  cord(
    ink: number,
    points: [number, number, number][],
    radius: number,
    n = 12,
  ) {
    const path = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)))
    return this.add(new T.TubeGeometry(path, n, radius, 6), ink)
  }
  bake(material: T.Material) {
    const geometry = mergeGeometries(this.pieces)
    for (const g of this.pieces) g.dispose()
    this.pieces = []
    const mesh = new T.Mesh(geometry, material)
    mesh.receiveShadow = true
    return mesh
  }
}
export const matte = () =>
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
