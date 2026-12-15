// Offline art source for the sample GLB. No map coordinates or runtime dependencies.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFileSync } from 'node:fs'
const root = new T.Group(),
  pieces = []
const ash = 0x999687,
  light = 0xd2cbb8,
  silver = 0xc4beae,
  shadow = 0x686862,
  slate = 0x464e51,
  ink = 0x37434b,
  blue = 0x57666d,
  gilt = 0xb59356
let key = 11
function part(g, x, y, z, w, h, d, color, rz = 0, rx = 0, ry = 0) {
  key = (key * 16807) % 2147483647
  const c = new T.Color(color).multiplyScalar(0.9 + (key / 2147483647) * 0.17)
  const attr = g.getAttribute('position')
  const cols = new T.BufferAttribute(new Uint8Array(attr.count * 3), 3, true)
  for (let i = 0; i < attr.count; i++) {
    const f = 0.91 + 0.09 * attr.getY(i)
    cols.setXYZ(i, c.r * f, c.g * f, c.b * f)
  }
  g.setAttribute('color', cols)
  g.scale(w, h, d).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
  pieces.push(g)
}
const block = (...args) => part(new T.BoxGeometry(), ...args)
const bead = (...args) => part(new T.SphereGeometry(0.5, 7, 5), ...args)
const base = (...args) =>
  part(new T.CylinderGeometry(0.46, 0.52, 1, 8), ...args)
for (const x of [-5.1, -2.14, 2.14, 5.1]) {
  const tall = Math.abs(x) < 3,
    h = tall ? 7.39 : 5.13
  block(x, h / 2, 0, 0.55, h, 0.57, silver)
  for (const [y, w, d, k, c] of [
    [0.105, 1.3, 1.76, 0.21, ash],
    [0.3, 1.13, 1.53, 0.21, silver],
    [0.43, 1.2, 1.58, 0.09, light],
    [0.56, 0.99, 1.45, 0.2, ash],
    [0.9, 0.87, 0.97, 0.65, silver],
    [1.25, 0.93, 1.03, 0.12, light],
    [1.37, 0.75, 0.82, 0.12, ash],
    [1.48, 0.72, 0.73, 0.095, light],
    [h - 0.38, 0.72, 0.79, 0.12, shadow],
    [h - 0.19, 0.94, 0.88, 0.24, silver],
    [h, 0.98, 1, 0.15, light],
  ])
    block(x, y, 0, w, k, d, c)
  for (const j of [-1, 1]) {
    block(x, (h + 1.27) / 2, 0.29 * j, 0.39, h - 2.04, 0.026, ash)
    block(x, (h + 1.27) / 2, 0.31 * j, 0.325, h - 2.13, 0.017, light)
    bead(x, 0.98, 0.55 * j, 0.58, 0.72, 0.46, ash)
    bead(x, 1.22, 0.57 * j, 0.48, 0.4, 0.45, light)
    for (const sign of [-1, 1]) {
      block(x + sign * 0.237, h / 2, 0.291 * j, 0.034, h - 1.11, 0.063, light)
      bead(x + sign * 0.09, 1.2, 0.78 * j, 0.05, 0.053, 0.032, slate)
      if (sign * x < 0)
        block(
          x + sign * 0.44,
          h - 0.97,
          j * 0.14,
          1.18,
          0.2,
          0.16,
          ash,
          sign * 0.82,
        )
    }
  }
}
function roof(x, y, span, height, depth, main) {
  const n = Math.ceil(span / 0.19),
    w = span / n
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * w - span / 2
    const t = (2 * u) / span,
      rise = 0.43 * t ** 6,
      rz = Math.atan((5.16 * t ** 5) / span)
    for (const j of [-1, 1]) {
      const len = Math.hypot(depth, height),
        pitch = j * Math.atan2(height, depth)
      block(
        x + u,
        y + rise + height / 2,
        (depth * j) / 2,
        w * 1.23,
        0.135,
        len,
        slate,
        rz,
        pitch,
      )
      block(
        x + u,
        y + rise + height / 2 + 0.09,
        (depth * j) / 2,
        0.074,
        0.091,
        len + 0.055,
        i % 3 ? blue : shadow,
        rz,
        pitch,
      )
      bead(x + u, y + rise + 0.028, depth * j, 0.17, 0.18, 0.128, blue)
      bead(
        x + u,
        y + rise + 0.045,
        (depth + 0.069) * j,
        0.077,
        0.077,
        0.036,
        ash,
      )
      if (i % 2 === 0)
        block(
          x + u,
          y - 0.133 + rise,
          depth * j * 0.53,
          0.158,
          0.158,
          depth * 0.85,
          shadow,
          rz,
          0,
        )
    }
    block(x + u, y + rise + height + 0.1, 0, w * 1.18, 0.28, 0.24, blue, rz)
    block(x + u, y + rise + height + 0.24, 0, w * 1.18, 0.09, 0.27, ash, rz)
  }
  for (const side of [-1, 1]) {
    const ax = x + side * (span / 2 - 0.1)
    bead(ax, y + height + 0.71, 0, 0.33, 0.55, 0.26, slate)
    block(
      ax + side * 0.13,
      y + height + 0.88,
      0,
      0.48,
      0.135,
      0.13,
      slate,
      side * 0.88,
    )
    bead(ax + side * 0.28, y + height + 1.04, 0, 0.16, 0.16, 0.15, ash)
  }
  if (main) {
    for (const [k, d, h] of [
      [0.34, 0.61, 0.14],
      [0.48, 0.39, 0.19],
      [0.65, 0.25, 0.22],
      [0.84, 0.13, 0.18],
    ])
      base(x, y + height + k, 0, d, h, d, blue)
    bead(x, y + height + 0.99, 0, 0.23, 0.27, 0.23, gilt)
  }
}
for (const x of [-3.62, 0, 3.62]) {
  const main = !x,
    y = main ? 7.55 : 5.32,
    w = main ? 4.3 : 2.97
  for (const [dy, width, h, d, c] of [
    [-0.01, 1.19, 0.15, 1.32, ash],
    [-0.17, 1.12, 0.19, 0.96, shadow],
    [-0.38, 1.07, 0.22, 0.76, silver],
    [-0.535, 1.13, 0.095, 0.96, light],
    [-1, 1, 0.93, 0.48, ash],
    [-1.5, 1.13, 0.124, 0.83, light],
    [-1.71, 1.09, 0.28, 0.67, shadow],
    [-1.92, 1.05, 0.18, 0.78, silver],
  ])
    block(x, y + dy, 0, w * width, h, d, c)
  for (const j of [-1, 1]) {
    block(x, y - 1, 0.27 * j, w - 0.58, 0.8, 0.095, shadow)
    block(x, y - 1, 0.32 * j, w - 0.73, 0.7, 0.06, light)
    for (let i = -4; i <= 4; i++) {
      const cx = x + i * w * 0.101
      block(cx, y - 0.31, 0.49 * j, 0.16, 0.48, 0.36, ash)
      block(cx, y - 0.18, 0.52 * j, 0.25, 0.143, 0.44, silver)
      block(cx, y - 1.71, 0.365 * j, 0.21, 0.17, 0.09, ash, Math.PI / 4)
      if (!main)
        bead(
          x + i * w * 0.076,
          y - 1 + 0.08 * Math.sin(i * 1.7),
          0.372 * j,
          0.327,
          0.225,
          0.096,
          ash,
        )
    }
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 5; i++)
        block(
          x + dir * (w / 2 - 0.32 - i * 0.113),
          y - 2.38 + i * 0.072,
          0.13 * j,
          0.176,
          0.89 - i * 0.16,
          0.26,
          silver,
        )
      block(
        x + dir * (w / 2 - 0.65),
        y - 2.37,
        0.245 * j,
        1.11,
        0.14,
        0.14,
        ash,
        dir * -0.8,
      )
    }
    if (main) {
      const plane = new T.PlaneGeometry(3.43, 0.69)
      const uv = plane.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      const title = new T.Mesh(plane, new T.MeshStandardMaterial())
      title.position.set(x, y - 1, j * 0.357)
      title.rotation.y = j > 0 ? 0 : Math.PI
      title.userData.inscription = j > 0 ? '题 名 坊' : '光 前 励 后'
      root.add(title)
    }
  }
  roof(
    x,
    y + 0.18,
    main ? 6.4 : 3.83,
    main ? 0.91 : 0.62,
    main ? 1.47 : 1.12,
    main,
  )
}
const mesh = mergeGeometries(pieces)
mesh.deleteAttribute('uv')
root.add(
  new T.Mesh(
    mesh,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }),
  ),
)
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b
      this.onloadend?.()
    })
  }
}
const file = await new GLTFExporter().parseAsync(root, { binary: true })
writeFileSync(
  process.argv[2] ?? 'public/world/regions/xizhou/arch.glb',
  new Uint8Array(file),
)
console.log(file.byteLength, 'bytes', mesh.index.count / 3, 'triangles')
