import * as T from 'three'
import { surface } from './grove'
import { stream } from './route'
import { placeSeed } from './style'

const V = T.Vector3
const TAU = Math.PI * 2
const radial = (a, d, y) => new V(Math.cos(a) * d, y, Math.sin(a) * d)

// A branched, feathered spray with a visible autumn rachis. Mesh cards
// follow the lateral branches, never the camera. Alpha is mip-filtered.
function spray() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d'),
    rand = stream(417)
  ctx.lineCap = 'round'
  function line(x, y, u, v, w, tone) {
    ctx.strokeStyle = 'rgb(' + tone + ',' + tone + ',' + tone + ')'
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  const shoot = (x, y, a, l, w, n) => {
    const u = Math.sin(a) * l,
      v = -Math.cos(a) * l
    line(x, y, x + u, y + v, w, n > 1 ? 105 : 168)
    const steps = n === 2 ? 16 : n === 1 ? 10 : 7
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.8) / steps
      for (const d of [-1, 1]) {
        const b = a + d * rand(0.54, 1.39) * (1 - 0.26 * t)
        const span =
          l *
          (1 - t * 0.64) *
          (n === 2 ? rand(0.24, 0.447) : n ? rand(0.17, 0.44) : rand(0.16, 0.5))
        if (n) shoot(x + u * t, y + v * t, b, span, w * 0.47, n - 1)
        else
          line(
            x + u * t,
            y + v * t,
            x + u * t + Math.sin(b) * span,
            y + v * t - Math.cos(b) * span,
            rand(2.1, 4.8),
            rand(131, 255),
          )
      }
    }
  }
  shoot(254, 509, -0.02, 482, 7, 2)
  const map = new T.CanvasTexture(c)
  map.anisotropy = 4
  return map
}

export function cypressShape(route, tree) {
  const { x, s, id } = tree
  const r = stream(placeSeed(route, 'water-tree', x, s, id))
  const bark = surface(),
    leaves = surface()
  const height = r(11.2, 17.4),
    breadth = r(0.147, 0.211) * height
  const top = r(0, TAU),
    lean = radial(top, r(0.24, 1.32), 0)
  const y = x < route.shore(s) ? -route.config.deck : -0.092
  const center = (u) =>
    new V(
      x + 0.087 * Math.sin(u * 8),
      y + height * u,
      -s + 0.13 * Math.sin(u * 5),
    ).addScaledVector(lean, u * u)
  const reds = [
    0xcd642d, 0xce4c1b, 0xae4220, 0xe67728, 0xd54814, 0xba5b24, 0xe68a39,
  ]
  const tint = new T.Color(reds[Math.floor(r(0, reds.length))])
  function span(a, b, ra, rb, steps) {
    const axis = b.clone().sub(a).normalize()
    const side = new V(0.3, 0, 1).cross(axis).normalize(),
      other = axis.clone().cross(side)
    for (let i = 0; i <= steps; i++) {
      const theta = (i * TAU) / steps
      const n = side
        .clone()
        .multiplyScalar(Math.sin(theta))
        .addScaledVector(other, Math.cos(theta))
      let j
      for (let k = 0; k < 2; k++) {
        const pt = (k ? b : a).clone().addScaledVector(n, k ? rb : ra)
        const color = new T.Color(0xceaea0).multiplyScalar(
          0.43 + 0.69 * T.MathUtils.smoothstep(pt.y - y, 0, 1.23),
        )
        j = bark.vertex(pt, n, i / steps, pt.y * 0.39, color)
      }
      if (i) bark.quad(j - 3, j - 1, j, j - 2)
    }
  }
  for (let j = 0; j < 18; j++) {
    const rad = (k) =>
      0.021 + height * 0.016 * (1 - k / 18) + 0.176 * Math.exp(-k * 2)
    span(center(j / 18), center((j + 1) / 18), rad(j), rad(j + 1), 10)
  }
  for (let i = 0; i < 10; i++) {
    const a = (TAU * i) / 10
    span(
      center(r(0.03, 0.073)),
      center(-0.019).add(radial(a, r(0.4, 0.88), 0)),
      0.131,
      0.22,
      6,
    )
  }
  const sideTint = new T.Color(0xffbe4c)
  function tuft(base, end, w, angle, light) {
    const cross = radial(angle, w, r(-0.17, 0.17) * w)
    const normal = radial(angle + 1.57, 0.5, 0.866)
    const col = tint.clone().lerp(sideTint, r(0.0, 0.32)).multiplyScalar(light)
    for (let j = 0; j < 4; j++) {
      const k = leaves.vertex(
        (j > 1 ? end : base).clone().addScaledVector(cross, (j % 2) - 0.5),
        normal,
        j % 2,
        j > 1 ? 1 : 0,
        j > 1 ? col : col.clone().multiplyScalar(0.47),
      )
      if (j === 3) leaves.quad(k - 3, k - 2, k, k - 1)
    }
  }
  const low = r(0.13, 0.24)
  for (let j = 0; j < 84; j++) {
    const u = low + ((1 - low) * j) / 84
    const a = top + j * 2.39996 + r(-0.16, 0.16)
    const length = breadth * r(0.66, 1.15) * Math.pow((1 - u) / (1 - low), 0.52)
    const start = center(u),
      joint = start.clone().add(radial(a, length * 0.51, r(-0.23, 0.24)))
    const end = start.clone().add(radial(a, length, r(0.16, 0.67) + 0.42 * u))
    const radius = 0.019 + 0.054 * (1 - u)
    span(start, joint, radius, radius * 0.61, 5)
    span(joint, end, radius * 0.61, 0.008, 4)
    if (r() < 0.16 && u < 0.36) continue
    const size = 0.53 + length * 0.17
    for (let k = 0; k < 8; k++) {
      const pos = start.clone().lerp(end, 0.22 + 0.1 * k)
      const dir = a + (k % 2 ? 1 : -1) * r(0.61, 1.46)
      const ext = pos
        .clone()
        .add(radial(dir, size * r(0.49, 1), size * r(0.13, 0.58)))
      const light = (0.56 + 0.43 * u + (0.44 * k) / 8) * r(0.8, 1.38)
      tuft(pos, ext, size * r(0.87, 1.46), dir + 1.57, light)
      tuft(
        pos,
        ext.clone().add(radial(dir, -0.19, size * r(0.26, 0.71))),
        size,
        dir + 0.41,
        light,
      )
      if (k % 2 === 0)
        tuft(
          pos,
          ext.clone().add(radial(dir, 0.08, -size * 0.59)),
          size * 1.14,
          dir + 1.87,
          light * 0.76,
        )
    }
  }
  for (let i = 0; i < 12; i++)
    tuft(
      center(0.91 + i * 0.006),
      center(1).add(radial(i, 0.32, 0.16)),
      0.76,
      i,
      1.41,
    )
  return [bark.build(), leaves.build()]
}
export function cypresses(root, route, forest, aa) {
  const autumn = new T.MeshLambertMaterial({
    map: spray(),
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.28,
    alphaToCoverage: aa,
  })
  autumn.shadowSide = T.DoubleSide
  autumn.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    vec3 lit=reflectedLight.directDiffuse;
    outgoingLight=lit*vec3(.82,.74,.58)+diffuseColor.rgb*vec3(.76,.72,.64)+vec3(.009,.011,.013);
    #include <opaque_fragment>`,
    )
  }
  for (const tree of route.survey.trees) {
    for (const [i, g] of cypressShape(route, tree).entries()) {
      const o = new T.Mesh(g, i ? autumn : forest.bark)
      o.castShadow = o.receiveShadow = true
      root.add(o)
    }
  }
}
