import * as T from 'three'
import { Parts, matte } from './parts'

const coats = [0xbf662d, 0x597655, 0x558393, 0xc29035, 0x954738, 0x456581]
const hats = [0xedb860, 0xf6d594, 0xe9a348]
const cache = new Map<number, T.Mesh>()
const cloth = matte()
function make(index: number, far = false) {
  const hat = hats[index % 3],
    coat = coats[index % coats.length]
  const skin = [0xb06b42, 0xc18055, 0x9c5e3a][index % 3]
  const p = new Parts(far ? 7 : 12)
  p.oval(skin, 0, 0.59, 0, 0.337, 0.434, 0.322)
  p.oval(coat, 0, 0.414, 0, 0.354, 0.287, 0.345)
  p.add(
    new T.CylinderGeometry(0.349, 0.36, 0.08, 24).translate(0, 0.486, 0),
    coat,
  )
  if (!far)
    p.add(
      new T.TorusGeometry(0.347, 0.008, 6, 26)
        .rotateX(Math.PI / 2)
        .translate(0, 0.526, 0),
      0xf4d4a5,
    )
  for (const side of [-1, 1]) {
    p.oval(0x693e2a, 0.132 * side, 0.128, 0, 0.097, 0.123, 0.121)
    p.oval(skin, 0.34 * side, 0.452, -0.05, 0.073, 0.138, 0.086, 0.26 * side)
    p.oval(0x291f23, 0.12 * side, 0.731, -0.285, 0.025, 0.033, 0.017)
    if (far) continue
    p.oval(0xf5d3a6, 0.119 * side, 0.742, -0.302, 0.006)
    p.oval(0xd5885e, 0.19 * side, 0.667, -0.258, 0.049, 0.026, 0.012)
    p.cord(
      coat,
      [
        [0.137 * side, 0.518, -0.322],
        [0.192 * side, 0.567, -0.266],
        [0.249 * side, 0.616, -0.214],
        [0.306 * side, 0.58, -0.135],
      ],
      0.018,
      8,
    )
  }
  if (!far)
    p.cord(
      0x502f23,
      [
        [-0.03, 0.69, -0.312],
        [0, 0.675, -0.318],
        [0.03, 0.69, -0.312],
      ],
      0.006,
      6,
    )
  if (!far)
    for (let n = 0; n < 4; n++) {
      const a = (n * Math.PI) / 2 + 0.785
      p.oval(
        0xfff5ce,
        0.043 * Math.cos(a),
        0.424 + 0.043 * Math.sin(a),
        -0.346,
        0.034,
        0.018,
        0.009,
        a,
      )
    }
  const rim = new T.LatheGeometry(
    [
      new T.Vector2(0, 0.85),
      new T.Vector2(0.465, 0.853),
      new T.Vector2(0.468, 0.878),
      new T.Vector2(0.26, 1.01),
      new T.Vector2(0.064, 1.099),
      new T.Vector2(0, 1.1),
    ],
    32,
  )
  p.add(rim, hat, (_, y, __, c) => c.multiplyScalar(y < 0.87 ? 0.66 : 1))
  if (!far)
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12,
        x = Math.cos(a),
        z = Math.sin(a)
      p.cord(
        i % 3 ? 0xd69246 : 0xffdb96,
        [
          [x * 0.05, 1.097, z * 0.05],
          [x * 0.257, 1.014, z * 0.257],
          [x * 0.462, 0.881, z * 0.462],
        ],
        0.004,
        4,
      )
    }
  if (!far)
    for (const [r, y] of [
      [0.462, 0.875],
      [0.386, 0.933],
      [0.32, 0.974],
      [0.18, 1.05],
    ]) {
      p.add(
        new T.TorusGeometry(r, 0.006, 4, 32)
          .rotateX(Math.PI / 2)
          .translate(0, y, 0),
        0xffd98c,
      )
    }
  if (index % 2 === 0) {
    p.add(
      new T.CylinderGeometry(0.153, 0.113, 0.258, 16).translate(
        0.366,
        0.39,
        -0.146,
      ),
      0xb87636,
    )
    if (far) {
      p.oval(0x769054, 0.366, 0.536, -0.146, 0.16, 0.068, 0.16)
      p.oval(0xffba69, 0.366, 0.59, -0.146, 0.11, 0.056, 0.12)
      return p.bake(cloth)
    }
    p.cord(
      0xffcc87,
      [
        [0.366, 0.531, -0.291],
        [0.353, 0.728, -0.222],
        [0.342, 0.762, -0.14],
        [0.353, 0.728, -0.048],
        [0.366, 0.531, 0.001],
      ],
      0.012,
    )
    for (let i = 0; i < 6; i++)
      p.add(
        new T.TorusGeometry(0.116 + 0.007 * i, 0.011, 5, 18)
          .rotateX(Math.PI / 2)
          .translate(0.366, 0.296 + i * 0.044, -0.146),
        0xffc668,
      )
    for (let j = 0; j < 11; j++) {
      const x = 0.366 + 0.114 * Math.cos(2.4 * j),
        z = -0.146 + 0.111 * Math.sin(2.4 * j)
      p.oval(
        j % 2 ? 0x7d984e : 0x486835,
        x,
        0.539,
        z,
        0.054,
        0.101,
        0.049,
        Math.cos(j),
      )
      const y = 0.606 + 0.054 * Math.sin(j)
      const tissue = [0xf38272, 0xffd457, 0xffeee1, 0xf6ae6a][j % 4]
      for (let i = 0; i < 5; i++) {
        const theta = (2 * Math.PI * i) / 5
        p.oval(
          tissue,
          x + 0.033 * Math.cos(theta),
          y + 0.032 * Math.sin(theta),
          z,
          0.026,
          0.026,
          0.027,
        )
      }
      p.oval(0xffac35, x, y, z - 0.018, 0.018)
    }
  }
  return p.bake(cloth)
}
export function resident(seed: number, moves: boolean) {
  const index = Math.abs(seed) % 6
  if (!cache.has(index)) cache.set(index, make(index))
  if (!cache.has(index + 6)) cache.set(index + 6, make(index, true))
  const root = new T.Group(),
    body = cache.get(index)!.clone()
  let far = false
  root.add(body)
  // Share geometry, keeping obstruction fade local to one passer-by.
  const fading = cloth.clone()
  fading.transparent = true
  fading.depthWrite = false
  root.userData.visibility = (alpha: number, distance: number) => {
    far = distance > (far ? 14 : 18)
    body.geometry = cache.get(index + (far ? 6 : 0))!.geometry
    body.material = alpha >= 1 ? cloth : fading
    fading.opacity = alpha
    body.visible = alpha > 0.01
  }
  root.userData.free = () => fading.dispose()
  root.scale.setScalar(0.91 + 0.045 * (seed % 4))
  root.userData.step = (time: number) => {
    const t = time * 5.7 + seed
    body.position.y = moves ? Math.abs(Math.sin(t)) * 0.055 : 0
    body.rotation.z = Math.sin(t) * (moves ? 0.063 : 0.012)
    body.rotation.y = 0.12 * Math.sin(t * 0.27)
  }
  return root
}
