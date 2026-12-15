import { displayBay, entrance } from './rooms'
import { stream } from './route'

// Lake-facing rooms. Geometry uses real metres, with +u inland and t along
// the road. Leave the lower storey open so room() still controls passage.
export function lakesideInn(b, face, bar) {
  const { x, s, h, depth: d, skew, width, facade: f } = b
  const { plaster: white, frames: metal, tile, stone } = f
  const l = width * 0.5
  const historic = f.historic ?? !!b.side
  const side = b.side ?? 1
  const at = (u, y, t) => [x + side * (u - skew * t), y, s + side * t]
  const r = stream(b.seed ^ 0x621032)
  const slate = 0x535658
  const panel = (a, b, c, d, col, k = 0) =>
    face(
      a,
      b,
      c,
      d,
      col,
      k,
      k === 17 ? 1 : Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
      k === 17 ? 1 : Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]),
    )
  // A planar wall or opening on any face of a building. z grows outward.
  function elevation(p, length, count, front, side) {
    const flat = (a, b, y, t, z, col, k = 0) =>
      panel(p(a, y, z), p(b, y, z), p(b, t, z), p(a, t, z), col, k)
    const trim = (a, b, y, t, z, depth, col, k = 0) => {
      flat(a, b, y, t, z, col, k)
      for (const v of [y, t])
        panel(
          p(a, v, z - depth),
          p(b, v, z - depth),
          p(b, v, z),
          p(a, v, z),
          col,
          k,
        )
      for (const u of [a, b])
        panel(
          p(u, y, z - depth),
          p(u, t, z - depth),
          p(u, t, z),
          p(u, y, z),
          col,
          k,
        )
    }
    const pane = (a, b, y, t, street = false) => {
      const w = b - a,
        base = street ? street.depth : 0.032
      const tint = [0x425561, 0x394955, 0x3c464d, 0x777269, 0x485867][
        Math.floor(r() * 5)
      ]
      if (!street) flat(a, b, y, t, base, tint, 17)
      for (const i of [a, b])
        trim(i - 0.035, i + 0.035, y, t, base + 0.058, 0.061, metal)
      for (const j of [y, t])
        trim(
          a - 0.038,
          b + 0.038,
          j - 0.037,
          j + 0.037,
          base + 0.061,
          0.073,
          metal,
        )
      if (historic && front) {
        flat(a, b, t - 0.395, t - 0.342, base + 0.067, metal)
        const n = Math.ceil(w / 0.224)
        for (let j = 1; j < n; j++) {
          const u = a + (w * j) / n
          flat(u - 0.018, u + 0.018, t - 0.361, t, base + 0.069, metal)
        }
      }
      // Narrow opening sash alongside a fixed picture window.
      const n = w > 3.05 ? 2 : w > 1.43 ? 1 : 0
      for (let i = 0; i < n; i++) {
        const u = i === 0 ? a + w * (n === 2 ? 0.215 : 0.327) : b - w * 0.215
        trim(
          u - 0.023,
          u + 0.023,
          y + 0.022,
          t - 0.025,
          base + 0.048,
          0.045,
          metal,
        )
        if (!street && i === 0 && w > 2.2)
          flat(a, u, y + 0.55, y + 0.59, base + 0.056, metal)
      }
      if (!street)
        trim(a - 0.12, b + 0.12, y - 0.104, y - 0.034, 0.255, 0.265, stone, 8)
    }
    const band = length / count
    // Deep shadow on the underside, pale plaster reveals at the sides.
    if (front) {
      const gap = entrance(b)
      for (const sign of [-1, 1]) {
        const a = sign < 0 ? -l : gap,
          c = sign < 0 ? -gap : l
        const bay = displayBay(c - a)
        const { start, end, bottom, top } = bay
        const left = sign < 0 ? c - end : a + start,
          right = sign < 0 ? c - start : a + end
        trim(a, c, 0.12, bottom, 0.206, 0.24, stone, 8)
        trim(a, left, bottom, top, 0.205, 0.245, white, 7)
        trim(right, c, bottom, top, 0.205, 0.245, white, 7)
        pane(left, right, bottom, top, bay)
      }
      trim(-l, l, 2.778, 3.59, 0.195, 0.34, white, 7)
      trim(-l, l, 3.49, 3.565, 0.254, 0.12, stone)
    } else {
      if (historic && side) {
        // White return wall, indigo border and a framed quatrefoil.
        const w = length / 2 - 0.04
        flat(-w, w, 2.82, 2.91, 0.172, tile)
        flat(-w, w, 0.62, 0.667, 0.172, tile)
        for (const u of [-w, w])
          flat(u - 0.042, u + 0.042, 0.55, 2.875, 0.175, tile)
        for (let i = 0; i < 24; i++) {
          const pt = (i, m) => {
            const a = (i * Math.PI) / 12,
              r = m * (1 + 0.115 * Math.cos(4 * a))
            return p(Math.sin(a) * r, 1.765 + Math.cos(a) * r, 0.172)
          }
          panel(
            pt(i, 0.49),
            pt(i + 1, 0.49),
            pt(i + 1, 0.533),
            pt(i, 0.533),
            tile,
          )
          panel(
            pt(i, 0.562),
            pt(i + 1, 0.562),
            pt(i + 1, 0.582),
            pt(i, 0.582),
            slate,
          )
        }
        flat(-0.19, 0.19, 1.74, 1.79, 0.173, metal)
        for (const dir of [-1, 1]) {
          flat(
            -0.04,
            0.04,
            1.675 + dir * 0.154,
            1.851 + dir * 0.154,
            0.174,
            metal,
          )
        }
      }
      flat(-length / 2, length / 2, 3.09, 3.59, 0, white, 7)
      if (side) {
        trim(-length / 2, length / 2, -0.08, 0.55, 0.021, 0.04, stone, 8)
        trim(-length / 2, length / 2, 0.55, 3.11, 0.016, 0.04, white, 7)
      }
    }
    for (let level = 1; level < b.floors; level++) {
      const bottom = 3.59 + (level - 1) * 3.09
      const top = level === b.floors - 1 ? h : bottom + 3.09
      const low = bottom + (front ? f.apron : 1.01)
      const high = top - (front ? 0.445 : 0.65)
      const z = front ? 0.178 : 0.131
      trim(-length / 2, length / 2, bottom, low, z, z + 0.013, white, 7)
      trim(-length / 2, length / 2, high, top, z, z + 0.013, white, 7)
      let last = -length / 2
      for (let j = 0; j < count; j++) {
        const mid = (j + 0.5) * band - length / 2
        const half = Math.min(
          (band * (front ? f.fraction : side ? 0.31 : 0.47)) / 2,
          band / 2 - 0.19,
        )
        const a = mid - half,
          c = mid + half
        trim(last, a, low, high, z, z + 0.01, white, 7)
        pane(a, c, low, high)
        last = c
      }
      trim(last, length / 2, low, high, z, z + 0.01, white, 7)
    }
    if (front) {
      if (historic) {
        const projection = 0.81 + (b.seed % 4) * 0.104
        flat(-l, l, h - 0.393, h - 0.147, 0.207, tile, 11)
        trim(-l, l, h - 0.48, h - 0.396, 0.28, 0.16, metal)
        panel(
          p(-l, 3.735, 0.12),
          p(l, 3.735, 0.12),
          p(l, 3.41, projection),
          p(-l, 3.41, projection),
          tile,
          1,
        )
        bar(p(-l, 3.43, projection), p(l, 3.43, projection), 0.11, 0.116, tile)
        bar(
          p(-l, 3.31, projection - 0.065),
          p(l, 3.31, projection - 0.065),
          0.13,
          0.115,
          metal,
        )
        for (let i = 0; i < 12; i++) {
          const u = -l + ((i + 0.5) * length) / 12
          bar(
            p(u, 3.46, 0.14),
            p(u, 3.32, projection - 0.14),
            0.045,
            0.08,
            metal,
          )
        }
      }
      const w = f.balconyWidth / 2
      for (const y of f.balconies) {
        const edge = f.projection - 0.06
        trim(-w, w, y - 0.16, y, f.projection, f.projection, white, 7)
        trim(-w, w, y - 0.18, y - 0.137, f.projection + 0.012, 0.09, stone)
        trim(-w, w, y + 0.926, y + 0.97, edge, 0.049, metal)
        if (f.family === 'bay') {
          trim(-w, w, y + 0.02, y + 0.63, edge, 0.117, white, 7)
          trim(-w, w, y + 0.63, y + 0.699, edge + 0.03, 0.16, stone, 8)
        } else trim(-w, w, y + 0.108, y + 0.137, edge, 0.036, metal)
        const steps = Math.ceil((w * 2) / (f.family === 'bay' ? 1.4 : 0.179))
        for (let i = 0; i <= steps; i++) {
          const u = ((i / steps) * 2 - 1) * w,
            diam = i % 7 === 0 ? 0.023 : 0.011
          trim(u - diam, u + diam, y, y + 0.932, edge, diam * 1.7, metal)
        }
        for (const t of [-w, w]) {
          bar(p(t, y + 0.969, 0.12), p(t, y + 0.969, edge), 0.022, 0.042, metal)
          for (let a = 0.26; a < edge - 0.04; a += 0.18)
            trim(t - 0.014, t + 0.014, y, y + 0.93, a, 0.026, metal)
        }
      }
      // Downpipe follows the party wall even where adjacent lots turn.
      const u = (r() > 0.5 ? 1 : -1) * (l - 0.116)
      trim(u - 0.042, u + 0.042, 0.26, h, 0.294, 0.086, 0xa7aaa5)
      for (let y = 0.54; y < h; y += 2.52)
        trim(u - 0.059, u + 0.059, y, y + 0.042, 0.304, 0.128, slate)
    }
  }
  // Set the side return inside the narrow gap between neighbouring lots.
  elevation((t, y, z) => at(-z, y, -t), width, f.columns, true, false)
  elevation((t, y, z) => at(d + z, y, t), width, 3, false, false)
  for (const sign of [-1, 1]) {
    elevation(
      (u, y, z) => at(-sign * u + d * 0.5, y, sign * (l - 0.135 + z)),
      d,
      Math.max(1, Math.round(d / 3.26)),
      false,
      true,
    )
    // Seal the front and rear corner reveals.
    for (const u of [0, d]) {
      const k = u === 0 ? -0.18 : d + 0.14
      panel(
        at(u, 3.1, sign * l),
        at(k, 3.1, sign * l),
        at(k, h, sign * l),
        at(u, h, sign * l),
        white,
        7,
      )
    }
  }
  // Shop ceiling visible through the open entrance.
  panel(
    at(0, 3.12, -l),
    at(d, 3.12, -l),
    at(d, 3.12, l),
    at(0, 3.12, l),
    0xe7dac3,
    7,
  )
  if (f.roof === 'terrace') {
    panel(at(0, h, -l), at(d, h, -l), at(d, h, l), at(0, h, l), 0xc4bdb1, 8)
    for (const u of [0.08, d - 0.08]) {
      bar(at(u, h + 0.69, -l), at(u, h + 0.69, l), 0.09, 0.71, white)
      bar(at(u, h + 0.74, -l), at(u, h + 0.74, l), 0.117, 0.065, stone)
    }
    for (const t of [-l + 0.092, l - 0.092]) {
      bar(at(0, h + 0.69, t), at(d, h + 0.69, t), 0.09, 0.71, white)
      bar(at(0, h + 0.74, t), at(d, h + 0.74, t), 0.117, 0.065, stone)
    }
    // A short run of tiles over the street cornice.
    panel(
      at(-0.07, h + 0.27, -l),
      at(-0.07, h + 0.27, l),
      at(-0.58, h + 0.08, l),
      at(-0.58, h + 0.08, -l),
      tile,
      1,
    )
    bar(at(-0.58, h + 0.08, -l), at(-0.58, h + 0.08, l), 0.045, 0.091, slate)
  } else {
    const cross = f.roof === 'gable',
      length = cross ? d : width,
      span = cross ? width : d
    const roof = (u, v, y) =>
      cross ? at(v + d * 0.5, y, u) : at(u + d * 0.5, y, v)
    const L = length / 2,
      A = span / 2,
      e = A + (cross ? 0.16 : 0.49),
      m = L + (cross ? 0.5 : 0.11)
    const ridge = h + f.rise
    for (const sign of [-1, 1]) {
      const p = (u, v) => roof(u, v, ridge - (f.rise * Math.abs(u)) / A)
      const edge = sign * e
      panel(p(0, -m), p(0, m), p(edge, m), p(edge, -m), tile, 1)
      bar(p(edge, -m), p(edge, m), 0.064, 0.14, slate)
      bar(p(edge, -m), p(edge, m), 0.077, 0.034, 0x979890)
      const gable = sign * (L + (cross ? 0.155 : -0.01))
      const side = cross ? sign : -sign
      face(
        p(-side * A, gable),
        p(side * A, gable),
        p(0, gable),
        null,
        white,
        7,
        span,
        f.rise,
      )
      bar(p(-e, sign * m), p(0, sign * m), 0.068, 0.141, slate)
      bar(p(e, sign * m), p(0, sign * m), 0.068, 0.141, slate)
      // Slender fascia directly below the eaves, no projecting rafters.
      panel(
        roof(-A, gable, h - 0.141),
        roof(A, gable, h - 0.141),
        p(A, gable),
        p(-A, gable),
        white,
        7,
      )
    }
    bar(
      roof(0, -m, ridge + 0.084),
      roof(0, m, ridge + 0.084),
      0.126,
      0.162,
      slate,
    )
    bar(
      roof(0, -m, ridge + 0.12),
      roof(0, m, ridge + 0.12),
      0.069,
      0.062,
      0x858583,
    )
  }
}
