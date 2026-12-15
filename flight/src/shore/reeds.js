import * as T from 'three'
import { surface } from './grove'
import { stream } from './route'
import { placeSeed } from './style'

function seedHeads() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d'),
    r = stream(3812)
  for (let i = 0; i < 94; i++) {
    const x = r(148, 364),
      u = x + r(-114, 116),
      h = r(174, 421)
    const lean = (u - x) * 0.75 + 32
    const tint = r(0.49, 0.99)
    g.fillStyle =
      'rgb(' + tint * 238 + ',' + tint * 242 + ',' + tint * 188 + ')'
    g.beginPath()
    g.moveTo(x, 512)
    g.quadraticCurveTo(x - 20, 512 - h * 0.89, u, 512 - h)
    g.quadraticCurveTo(x - 8, 512 - h * 0.83, x + r(4, 13), 512)
    g.fill()
    if (i % 10) continue
    const y = r(87, 178)
    g.lineWidth = r(2, 4)
    g.strokeStyle = '#dfc79c'
    g.beginPath()
    g.moveTo(x, 512)
    g.quadraticCurveTo(x + lean * 0.26, 220, x + lean, y)
    g.stroke()
    for (let k = 0; k < 140; k++) {
      const v = r(),
        b = 16 * Math.sin(v * Math.PI)
      g.fillStyle = 'rgba(255,242,219,' + r(0.35, 0.87) + ')'
      g.fillRect(x + lean + v * lean * 0.28 + r(-b, b), y - v * 73, 3, 9)
    }
  }
  const tex = new T.CanvasTexture(c)
  tex.anisotropy = 2
  return tex
}

export function wetlands(route, scene, aa) {
  if (!route.survey) return
  const { survey } = route
  const {
    range: [start, end],
  } = route.config.waterfront.source
  const mat = new T.MeshLambertMaterial({
    map: seedHeads(),
    alphaTest: 0.31,
    alphaToCoverage: aa,
    side: T.DoubleSide,
    vertexColors: true,
  })
  const e = new T.Vector3(0.12, 0.92, 0.35)
  const V = T.Vector3
  for (let a = start; a < end; a += 64) {
    const beds = surface(),
      rng = stream(placeSeed(route, 'reed', 0, a))
    let count = 0
    const tuft = (x, s, y, h, buff) => {
      const angle = rng(0, 6.28)
      const tint = new T.Color(buff ? 0xe6be75 : 0xa3ad67).multiplyScalar(
        rng(0.64, 1.27),
      )
      for (let j = 0; j < 3; j++) {
        const k = angle + j * 1.047
        const w = h * rng(0.91, 1.81),
          dx = Math.cos(k) * w,
          ds = Math.sin(k) * w
        for (let i = 0; i < 4; i++) {
          const sign = (i % 2) - 0.5
          const p = new V(x + sign * dx, y + (i > 1 ? h : 0), -s + sign * ds)
          const n = beds.vertex(
            p,
            e,
            i % 2,
            i < 2 ? 0 : 1,
            i < 2 ? tint.clone().multiplyScalar(0.24) : tint,
          )
          if (i === 3) beds.quad(n - 3, n - 2, n, n - 1)
        }
      }
      count++
    }
    for (let i = 0; i < 210; i++) {
      const s = rng(a, Math.min(a + 64, end))
      const edge = route.shore(s),
        depth = Math.max(0, edge - survey.edge(s))
      const [lx, ls] = survey.lookout
      if (Math.abs(s - ls) < 4.7 || survey.inPlaza(edge + 1.2, s)) continue
      const patch =
        0.54 + 0.25 * Math.sin(s * 0.72) + 0.27 * Math.sin(s * 0.248)
      const marsh = survey.inMarsh(edge - 0.7, s)
      if (patch < 0.28) continue
      const jetty = Math.abs(s + 12) < 3.55 || Math.abs(s) < 4
      if (!jetty && (marsh || survey.quiet(s))) {
        // A narrow broken margin of emergent plants, not a solid green wall.
        const far = marsh ? Math.min(11, depth * 0.31) : 2
        const back = rng(0.12, 0.96) * far * patch
        for (let j = 0; j < (marsh ? 5 : 2); j++) {
          const x = edge - back - rng(0, 0.7)
          if (
            x > route.shore(s) - 0.15 ||
            (Math.abs(x - lx) < 5 && Math.abs(s - ls) < 5)
          )
            continue
          tuft(
            x,
            s + rng(-0.24, 0.24),
            -route.config.deck - 0.09,
            rng(0.57, 1.56) * patch + 0.24,
            rng() < 0.39,
          )
        }
      }
      const gap = route.road(s, -5.4) - edge
      if (gap < 0.68) continue
      const x = edge + rng(0.16, Math.min(gap, 1.97))
      tuft(x, s, -0.109, rng(0.26, 0.93) * patch, false)
      if (!survey.quiet(s)) continue
      for (let j = 0; j < 3; j++) {
        const x = edge + rng(0, gap)
        if (!survey.inPlaza(x, s) && Math.hypot(x - lx, s - ls) > 5.7)
          tuft(x, s, -0.13, rng(0.19, 0.52) * patch, rng() < 0.22)
      }
    }
    if (count) {
      const batch = new T.Mesh(beds.build(), mat)
      batch.castShadow = batch.receiveShadow = true
      scene.add(batch)
    }
  }
}

// Stream small shoreline stones with the existing cells. Faces share a
// scanned masonry material and their darker wet half meets the water.
export function beach(route, a, b, put, rock) {
  const survey = route.survey
  if (!survey) return
  const [first, last] = route.config.waterfront.source.range
  const r = stream(placeSeed(route, 'beach', 0, a))
  for (let s = Math.max(first, a); s < Math.min(last, b); s += r(0.22, 0.52)) {
    if (Math.abs(s + 12) < 3.5) continue
    const q = route.shore(s)
    for (let j = 0; j < 3; j++) {
      const d = r(0.01, 1.96)
      const scale = r(0.17, 0.66) * (1 - 0.26 * d)
      const c = [0x887b6e, 0xa69780, 0x656765, 0x7f796d, 0x605e50, 0x626560][
        Math.floor(r(0, 6))
      ]
      const h = -0.29 - d * 0.32 - r(0, 0.19)
      put(
        rock,
        c,
        q - d * 0.81,
        h,
        -s + r(-0.2, 0.2),
        scale,
        scale * 0.72,
        scale * r(0.69, 1.4),
        r(-0.32, 0.32),
        r(0, 6.28),
        r(-0.35, 0.35),
      )
    }
  }
}
