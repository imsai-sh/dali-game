import { bridgeAxes } from './landscape'
import * as T from 'three'
import { stream } from './route'

// Holes are water and islands are independent dry polygons. Build vertical
// banks too so a low camera never sees beneath the triangulated surface.
export function parkland(
  r,
  records,
  color,
  { face, bar, origin, physics, register },
) {
  const { setting, ground } = r.config.city
  const summit = setting === 'summit',
    marsh = setting === 'marsh'
  const random = stream(r.config.seed)
  for (const patch of ground) {
    const rings = patch.map((nums) => {
      const ring = []
      for (let i = 0; i < nums.length; i += 2)
        ring.push(new T.Vector2(nums[i], nums[i + 1]))
      return ring
    })
    const tris = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))
    const verts = rings.flat().map((p) => [p.x, -0.029, p.y])
    for (const [a, b, c] of tris)
      face(verts[a], verts[b], verts[c], null, color, summit ? 21 : 19)
    for (const ring of rings)
      for (let j = 0; j < ring.length; j++) {
        const a = ring[j],
          b = ring[(j + 1) % ring.length]
        face(
          [a.x, -0.029, a.y],
          [b.x, -0.029, b.y],
          [b.x, -0.68, b.y],
          [a.x, -0.68, a.y],
          0x877963,
          8,
        )
        if (r.margin(a.x, a.y) < -85 || (summit && ring === rings[0])) continue
        const len = a.distanceTo(b)
        if (len < 0.1) continue
        const rot = Math.atan2(b.x - a.x, b.y - a.y)
        if (
          !marsh &&
          !summit &&
          !records.onBridge((a.x + b.x) / 2, (a.y + b.y) / 2, 3)
        )
          bar([a.x, 0.036, a.y], [b.x, 0.036, b.y], 0.32, 0.37, 0xaea691)
        for (let k = 0; k < len; k += random(2, 5)) {
          const x = T.MathUtils.lerp(a.x, b.x, k / len),
            s = T.MathUtils.lerp(a.y, b.y, k / len)
          if (records.onBridge(x, s, 3)) continue
          const seed = Math.floor(random(1, 2147483646))
          register(x, s, (_, visible) => {
            if (!visible) return
            const f = origin(x, s, rot),
              rand = stream(seed)
            for (let i = 0; i < 10; i++) {
              const t = rand(-1.6, 1.6),
                u = rand(-0.7, 0.7),
                h = rand(0.04, 0.22)
              stone(f, u, t, h * 2, h, rand)
            }
            if ((!summit && !marsh) || rand() < 0.22) return
            for (let i = 0; i < 47; i++) {
              const u = rand(-0.75, 0.75),
                v = rand(-1.3, 1.3),
                h = rand(0.18, summit ? 0.51 : 1.54)
              const tip = f(u + rand(-0.17, 0.17), h, v + rand(-0.27, 0.09))
              face(
                f(u - 0.035, -0.19, v),
                f(u + 0.035, -0.19, v),
                tip,
                null,
                summit ? 0x9b8363 : rand() < 0.58 ? 0x7e9149 : 0xb6ae64,
              )
              if (h > 1.21)
                bar(
                  tip,
                  [tip[0] + 0.04, h + 0.14, tip[2]],
                  0.018,
                  0.084,
                  0xc4a564,
                )
            }
          })
        }
      }
  }
  function stone(f, u, v, w, h, rand) {
    const top = f(u + w * 0.15, h, v)
    const col = [0xaba79a, 0x857f75, 0x8e8880, 0xb2aa95, 0x726e64][
      Math.floor(rand(0, 5))
    ]
    const p = []
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        d = w * rand(0.68, 1.08)
      p.push(
        f(
          u + Math.sin(a) * d,
          h * rand(0.35, 0.78),
          v + Math.cos(a) * d * 0.75,
        ),
      )
    }
    for (let i = 0; i < 6; i++) {
      const a = p[i],
        b = p[(i + 1) % 6]
      face(a, b, top, null, summit && a[1] + b[1] > h ? 0xd1deeb : col, 8)
      face(a, b, [b[0], -0.35, b[2]], [a[0], -0.35, a[2]], col, 8)
    }
  }
  if (summit || marsh) {
    const platforms = records.lanes.filter((l) => l.area)
    const span = r.config.city.width / 2
    for (let s = r.min; s < r.max; s += 2) {
      const f = origin(r.bend(s), s, r.yaw(s))
      for (const side of [-1, 1]) {
        const u = side * (span + 0.09)
        const a = [r.road(s, u), 0.16, s],
          b = [r.road(s + 2, u), 0.16, s + 2]
        bar(a, b, 0.09, 0.25, 0x7d6046)
        const access = platforms.some((l) =>
          l.path.some(([x, v]) => Math.hypot(a[0] - x, s - v) < 6),
        )
        if (!access && (summit || r.wet(r.road(s, u * 2), s))) {
          bar(
            [a[0] - 0.07, 1.04, s],
            [a[0] + 0.07, 1.04, s],
            0.071,
            1.14,
            0x664332,
          )
          physics.wall(a, b, 1.04, 0.08)
          for (const y of [0.42, 0.96])
            bar([a[0], y, s], [b[0], y, s + 2], 0.066, 0.095, 0x9b694b)
        }
        const seed = Math.floor(random(1, 2147483646))
        register(a[0], s, (plant, visible) => {
          if (!visible) return
          const rand = stream(seed)
          for (let j = 0; j < (summit ? 12 : 5); j++) {
            const x = side * rand(span + 1.25, span + (summit ? 32 : 15)),
              v = rand(-1, 1)
            const [px, , ps] = f(x, 0, v)
            if (r.wet(px, ps)) continue
            const h = rand(0.06, 0.36)
            if (summit) stone(f, x, v, h * 1.3, h, rand)
            plant(
              f(x, 0, v),
              1,
              0,
              rand(0.6, 1.7),
              summit ? 0xe4f2ff : rand() < 0.11 ? 0xf8c8cc : 0xf9dc88,
              rand,
              rand() < 0.89 ? 'grass' : false,
              summit,
            )
          }
        })
      }
    }
  }
  for (const deck of records.bridges) {
    const { x, s, yaw, length, width } = bridgeAxes(deck)
    const f = origin(x, s, yaw)
    for (const side of [-1, 1]) {
      const u = (side * width) / 2
      face(
        f(u, 0.15, 0),
        f(u, 0.15, length),
        f(u, -0.62, length),
        f(u, -0.62, 0),
        0x706e6c,
      )
    }
    face(
      f(-width / 2, 0.146, 0),
      f(width / 2, 0.146, 0),
      f(width / 2, 0.146, length),
      f(-width / 2, 0.146, length),
      0x898786,
      20,
    )
    for (const v of [length * 0.25, length * 0.5, length * 0.75])
      bar(f(-width / 2, 0.15, v), f(width / 2, 0.15, v), 0.04, 0.012, 0x373943)
    for (const side of [-1, 1]) {
      const edge = side * (width / 2 - 0.22)
      const blocked = (i) => {
        const [x, , s] = f(edge, 0, i)
        return (
          s >= r.min - 4 &&
          s <= r.max + 4 &&
          Math.abs(r.lateral(x, s)) < r.config.city.width / 2 + 2
        )
      }
      for (let i = 0; i < length; i += 2) {
        if (blocked(i + 1)) continue
        const a = f(edge, 1.12, i),
          b = f(edge, 1.12, Math.min(length, i + 2))
        bar(a, b, 0.22, 0.21, 0xe4ded1)
        physics.wall(a, b, 1.12, 0.24)
      }
      const ua = side * (width / 2 - 3.8),
        ub = side * (width / 2 - 0.02)
      const l = Math.min(ua, ub),
        h = Math.max(ua, ub)
      face(
        f(l, 0.17, 0),
        f(h, 0.17, 0),
        f(h, 0.17, length),
        f(l, 0.17, length),
        0xcfc6b1,
        18,
      )
      bar(f(ua, 0.185, 0), f(ua, 0.185, length), 0.14, 0.11, 0xd4cdb9)
      bar(f(edge, 0.38, 0), f(edge, 0.38, length), 0.23, 0.26, 0xbeae99)
      bar(f(edge, 1.18, 0), f(edge, 1.18, length), 0.24, 0.08, 0xe8e3d5)
      for (let i = 0; i < length; i += 1.24) {
        if (blocked(i)) continue
        bar(
          f(edge - 0.075, 1.04, i),
          f(edge + 0.075, 1.04, i),
          0.098,
          0.94,
          0xe1dfd6,
        )
      }
      for (let i = 0; i < length - 4; i += 8) {
        for (const row of [0.13, 0.27])
          bar(
            f(side * width * row, 0.162, i),
            f(side * width * row, 0.162, i + 4),
            0.079,
            0.022,
            0xf2ece1,
          )
      }
      for (let j = 1; j < 8; j++) {
        const v = (length * j) / 8
        if (blocked(v)) continue
        for (const off of [-1.2, 1.2]) {
          bar(
            f(edge - 0.22, 5.04, v + off),
            f(edge + 0.22, 5.04, v + off),
            0.24,
            4.9,
            0xe7ddc7,
          )
          for (const y of [0.47, 0.62, 4.69])
            bar(
              f(edge - 0.31, y, v + off),
              f(edge + 0.31, y, v + off),
              0.32,
              0.12,
              0x98816a,
            )
          bar(
            f(edge - 0.39, 5.42, v + off),
            f(edge + 0.39, 5.42, v + off),
            0.39,
            0.39,
            0x414855,
          )
        }
        bar(
          f(edge, 4.96, v - 1.64),
          f(edge, 4.96, v + 1.64),
          0.35,
          0.39,
          0xe7ddc7,
        )
        bar(
          f(edge, 5.15, v - 1.7),
          f(edge, 5.15, v + 1.7),
          0.39,
          0.19,
          0x46494b,
        )
        for (let k = -3; k <= 3; k++) {
          const h = 5.72 - Math.abs(k) * 0.084
          bar(
            f(edge, h, v + k * 0.21 - 0.1),
            f(edge, h, v + k * 0.21 + 0.1),
            0.32,
            h - 5.11,
            0x434f52,
          )
        }
        bar(
          f(edge, 4.68, v - 0.04),
          f(edge, 4.68, v + 0.04),
          0.04,
          0.56,
          0x554639,
        )
        bar(
          f(edge, 4.14, v - 0.26),
          f(edge, 4.14, v + 0.26),
          0.26,
          0.72,
          0xebaf57,
        )
        for (const y of [4.21, 3.48])
          bar(f(edge, y, v - 0.32), f(edge, y, v + 0.32), 0.32, 0.12, 0x533e32)
      }
    }
    bar(f(0, 0.163, 0), f(0, 0.163, length), 0.12, 0.03, 0xe9b258)
  }
}
