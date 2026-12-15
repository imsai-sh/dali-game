// Elevations for measured footprints. The wall follows the original segment,
// including skew. Doors in this module are closed (no surveyed interior).
import { stream } from './route'
import { windowBays } from './style'
const sides = [-1, 1]

export function elevation(face, plant, a, b, centre, h, style, seed) {
  const dx = b[0] - a[0],
    ds = b[2] - a[2],
    length = Math.hypot(dx, ds)
  if (length < 0.05) return
  const sense = dx * (centre[2] - a[2]) - ds * (centre[0] - a[0]) > 0 ? 1 : -1
  const U = dx / length,
    V = ds / length
  const p = (u, y, z) => [
    a[0] + U * u + sense * V * z,
    y,
    a[2] + V * u - sense * U * z,
  ]
  const rnd = stream(seed)
  const {
    family,
    lime,
    beam,
    trim,
    tile,
    bay,
    fraction,
    bars,
    dado,
    stone,
    veranda,
    shutters,
  } = style
  const floors = Math.max(1, Math.floor(h / 3 + 0.15)),
    rise = h / floors
  const n = Math.max(1, Math.round(length / bay)),
    span = length / n
  const full = length > 1.55
  const door = n >= 3 ? Math.floor(n * (n % 2 ? 0.5 : rnd(0.34, 0.66))) : -1
  // A strip with its own reveal, soffit and side returns. Keep parts of the
  // same surveyed building in a single static geometry, including mouldings.
  function panel(u, y, z, w, t, col, kind = 0) {
    face(
      p(u - w * 0.5, y - t * 0.5, z),
      p(u + w * 0.5, y - t * 0.5, z),
      p(u + w * 0.5, y + t * 0.5, z),
      p(u - w * 0.5, y + t * 0.5, z),
      col,
      kind,
      kind === 17 ? 1 : w,
      kind === 17 ? 1 : t,
    )
  }
  function trimBar(u, y, z, w, t, depth, col, kind = 10) {
    panel(u, y, z, w, t, col, kind)
    for (const sign of sides) {
      const l = u + sign * w * 0.5,
        k = y + sign * t * 0.5
      if (depth > 0.064 || t > 0.34)
        face(
          p(l, y - t * 0.5, z),
          p(l, y - t * 0.5, z - depth),
          p(l, y + t * 0.5, z - depth),
          p(l, y + t * 0.5, z),
          col,
          kind,
          depth,
          t,
        )
      if (depth > 0.064 || w > 0.34)
        face(
          p(u - w * 0.5, k, z),
          p(u + w * 0.5, k, z),
          p(u + w * 0.5, k, z - depth),
          p(u - w * 0.5, k, z - depth),
          col,
          kind,
          w,
          depth,
        )
    }
  }
  function slope(u, y, z, w, d, col) {
    const at = (x, v) =>
      p(u + x * w * 0.5, y - v * d * 0.28 + 0.085 * x * x, z + v * d)
    for (let k = -2; k < 2; k++) {
      const l = k * 0.5,
        r = l + 0.5
      face(at(l, 0), at(r, 0), at(r, 1), at(l, 1), col, 1, w * 0.25, d)
    }
    trimBar(u, y - 0.28 * d - 0.047, z + d, w, 0.104, 0.167, beam)
    trimBar(u, y - 0.28 * d - 0.094, z + d - 0.008, w, 0.034, 0.112, trim)
  }
  panel(length / 2, (h - 0.14) / 2, 0, length, h + 0.14, lime, 7)
  trimBar(
    length / 2,
    (dado - 0.13) * 0.5,
    0.065,
    length,
    dado + 0.13,
    0.083,
    stone,
    8,
  )
  trimBar(length / 2, dado, 0.092, length, 0.084, 0.102, tile, 8)
  if (!full) return
  if (style.lakeside) {
    // Surveyed outline. Retain the exact span and put a shallow reveal on
    // each segment. Glazing is closed where there is no interior plan.
    for (let k = 0; k < floors; k++) {
      for (let j = 0; j < n; j++) {
        const entrance = k === 0 && j === door
        const lo =
          k * rise +
          (entrance
            ? 0.06
            : style.wharf
              ? k === 0
                ? 0.17
                : style.fraction > 0.8
                  ? 0.28
                  : 0.87
              : family % 2
                ? 0.88
                : 0.5)
        const hi = (k + 1) * rise - 0.39
        const u = (j + 0.5) * span,
          y = (lo + hi) * 0.5
        const w = Math.min(
          span - 0.36,
          span * (fraction + (style.wharf && k === 0 ? 0.15 : 0.065)),
        )
        const t = hi - lo
        if (t <= 0.3) continue
        const glass = rnd() > 0.68 ? 0x54585a : 0x3f505a
        trimBar(u, y, 0.095, w + 0.118, t + 0.125, 0.103, beam, 0)
        panel(u, y, 0.104, w, t, glass, 17)
        if (w > 2.96 && !entrance) {
          for (const sign of sides)
            trimBar(u + sign * w * 0.27, y, 0.139, 0.044, t, 0.045, beam, 0)
        } else
          trimBar(
            u + (entrance ? 0 : w * 0.18),
            y,
            0.139,
            0.048,
            t,
            0.045,
            beam,
            0,
          )
        if (style.wharf && !k)
          trimBar(u, hi - 0.48, 0.143, w, 0.046, 0.048, beam, 0)
        if (style.wharf && k && w > 2 && rnd() < 0.32) {
          const edge = u + w * 0.18
          trimBar(edge, lo - 0.105, 0.435, 1.36, 0.265, 0.413, stone, 8)
          plant(p(edge, lo + 0.035, 0.285), U, V, 1.24, style.flower, rnd, true)
        }
        if (!entrance)
          trimBar(u, lo - 0.082, 0.201, w + 0.24, 0.089, 0.207, stone, 8)
        else trimBar(u, lo + 1.13, 0.171, 0.029, 0.53, 0.053, trim, 0)
      }
    }
    return
  }
  const wide = veranda && floors >= 2
  const shutter = shutters && span > 2.24
  const single = n === 1
  const upperDeck = wide && (family === 2 || rnd() > 0.35)
  const grid = family === 1 || family === 5
  const railing = (u, w, y, z) => {
    trimBar(u, y, z, w, 0.155, z + 0.01, beam)
    trimBar(u, y + 0.1, z + 0.02, w, 0.051, 0.134, trim)
    trimBar(u, y + 0.92, z + 0.013, w, 0.097, 0.128, beam)
    trimBar(u, y + 0.977, z + 0.026, w, 0.034, 0.159, trim)
    trimBar(u, y + 0.244, z - 0.008, w, 0.064, 0.083, beam)
    const m = Math.max(2, Math.round(w / 0.205))
    for (let t = 0; t <= m; t++) {
      const end = t === 0 || t === m
      trimBar(
        u + w * (t / m - 0.5),
        y + 0.53,
        z - 0.023,
        end ? 0.113 : 0.047,
        end ? 1.08 : 0.65,
        0.068,
        beam,
      )
    }
    for (const side of sides) {
      const j = u + side * w * 0.41
      face(
        p(j, y - 0.056, z - 0.12),
        p(j, y - 0.15, z - 0.11),
        p(j, y - 0.61, 0.04),
        p(j, y - 0.41, 0.04),
        trim,
        10,
      )
    }
  }
  for (let level = 0; level < floors; level++) {
    const bottom = level * rise,
      top = bottom + rise
    const fascia = top - 0.242
    const verandaHere = upperDeck && level === 1
    const edge = level === floors - 1
    trimBar(
      length / 2,
      fascia,
      edge ? 0.248 : 0.164,
      length + 0.092,
      style.trimHeight,
      edge ? 0.27 : 0.175,
      beam,
    )
    trimBar(length / 2, fascia - 0.126, 0.144, length + 0.08, 0.039, 0.16, trim)
    if (edge) {
      // White moulded border and ink frieze under the eave.
      panel(
        length / 2,
        top - 0.46,
        0.013,
        length,
        0.184,
        family === 2 ? trim : tile,
        11,
      )
      trimBar(length / 2, top - 0.58, 0.095, length, 0.058, 0.115, beam)
      for (let j = 0.14; j < length; j += 0.38)
        trimBar(j, top - 0.097, 0.408, 0.085, 0.136, 0.424, beam)
    }
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) * span,
        front = j === door && level === 0
      const w = Math.min(
        span - 0.52,
        span * (front ? 0.68 : fraction),
        front ? 2.18 : 2.46,
      )
      const low = front
        ? 0.008
        : bottom + Math.max(0.76, rise * (grid ? 0.24 : 0.232))
      const high = top - (edge ? 0.793 : 0.595) - (front ? 0 : rnd(0.0, 0.11))
      const center = (high + low) / 2,
        t = high - low
      if (t < 0.62 || w < 0.65) continue
      const light = front ? beam : rnd() > 0.81 ? 0xad8454 : 0x495968
      panel(u, center, 0.012, w + 0.213, t + 0.195, 0x282629)
      panel(u, center, 0.023, w, t, light, front ? 12 : 9)
      for (const i of sides) {
        trimBar(
          u + i * (w / 2 + 0.038),
          center,
          0.139,
          0.112,
          t + 0.241,
          0.153,
          beam,
        )
        trimBar(u + i * (w / 2 - 0.034), center, 0.085, 0.028, t, 0.069, trim)
      }
      trimBar(u, high + 0.082, 0.177, w + 0.371, 0.172, 0.182, beam)
      trimBar(u, high + 0.185, 0.216, w + 0.463, 0.044, 0.221, trim)
      trimBar(
        u,
        low - 0.074,
        0.2,
        w + 0.34,
        0.147,
        0.223,
        front ? stone : tile,
        8,
      )
      const panes = front ? 2 : bars
      for (let k = 1; k < panes; k++) {
        const j = u + w * (k / panes - 0.5)
        trimBar(j, center, 0.087, front ? 0.088 : 0.046, t, 0.072, beam)
      }
      trimBar(u, high - 0.306, 0.11, w, 0.057, 0.091, beam)
      if (front) {
        // Flush stepping stones lead out of the grass to a closed entry.
        for (let i = 0; i < 5; i++) {
          const l = w * 0.48 * (1 - 0.067 * i),
            z = i * 0.53 + 0.13
          const y = -0.053 + rnd(-0.004, 0.004)
          face(
            p(u - l, y, z),
            p(u + l, y, z),
            p(u + l, y, z + 0.49),
            p(u - l, y, z + 0.49),
            i % 2 ? 0xb5aca0 : 0xb0a396,
            8,
          )
        }
        for (const i of sides) {
          trimBar(
            u + i * w * 0.248,
            low + t * 0.36,
            0.082,
            w * 0.393,
            t * 0.48,
            0.051,
            trim,
          )
          panel(
            u + i * w * 0.248,
            low + t * 0.36,
            0.093,
            w * 0.323,
            t * 0.422,
            beam,
            10,
          )
          trimBar(
            u + i * 0.11,
            low + t * 0.45,
            0.13,
            0.044,
            0.263,
            0.099,
            0xd3a96a,
          )
        }
        slope(u, high + 0.312, 0, Math.min(w + 0.92, span + 0.33), 0.77, tile)
        for (const i of sides) {
          const z = u + i * (w * 0.5 + 0.24)
          trimBar(z, high - 0.241, 0.28, 0.073, 0.62, 0.078, beam)
          trimBar(
            z,
            high - 0.479,
            0.36,
            0.221,
            0.39,
            0.212,
            family === 1 ? 0xfdd295 : 0xb63e28,
          )
          for (const off of [-0.19, 0.19])
            trimBar(z, high - 0.479 + off, 0.37, 0.233, 0.047, 0.23, 0x5e4431)
        }
        continue
      }
      if (!grid)
        for (let k = 1; k < panes * 2; k += 2)
          trimBar(
            u + w * (k / (panes * 2) - 0.5),
            high - 0.155,
            0.094,
            0.026,
            0.295,
            0.062,
            trim,
          )
      if (family === 3 || family === 2)
        trimBar(u, low + t * 0.29, 0.105, w, 0.043, 0.071, beam)
      if (shutter && rnd() > 0.26) {
        for (const side of sides) {
          const x = u + side * (w * 0.5 + 0.25)
          trimBar(x, center, 0.181, 0.294, t, 0.086, beam)
          panel(x, center, 0.19, 0.222, t - 0.124, trim, 13)
        }
      }
      const reach = verandaHere ? 0.761 : 0.26
      if (verandaHere) railing(u, span - 0.07, bottom + 0.189, reach)
      else if (level === 1 && family === 1 && j % 2)
        railing(u, w + 0.416, bottom + 0.497, 0.43)
      if (!level && wide && !single)
        slope(u, high + 0.246, 0, span - 0.026, 0.49, tile)
      if (rnd() < (wide ? 0.61 : 0.32)) {
        const z = reach + 0.118,
          v = verandaHere ? bottom + 1.17 : low + 0.025
        trimBar(
          u,
          v,
          z,
          w * 0.78,
          0.213,
          0.283,
          style.family === 1 ? stone : trim,
        )
        trimBar(u, v + 0.095, z + 0.035, w * 0.814, 0.044, 0.31, beam)
        plant(
          p(u, v + 0.097, z - 0.098),
          U,
          V,
          w * 0.73,
          style.flower,
          rnd,
          true,
        )
      }
      if (!level && length > 3) {
        const border = stream(1 + Math.abs((seed + 7919 * j) % 2147483646))
        // Small seed heads and low grasses soften the straight edge of
        // the grass verge. They stand below kerb height where lanes overlap.
        for (let i = 0; i < 4; i++) {
          const l = u + span * border(-0.44, 0.44)
          plant(
            p(l, -0.092, border(0.51, 1.46)),
            U,
            V,
            border(0.27, 0.83),
            0xe8cca4,
            border,
            'grass',
          )
        }
        if (border() < 0.49) {
          const z = border(0.43, 0.81)
          plant(p(u, -0.093, z), U, V, span * 0.66, style.flower, border, false)
          for (let i = -2; i <= 2; i++) {
            const k = u + span * i * 0.154
            const w = span * 0.074
            const y = border(0.012, 0.066)
            const c = border() > 0.5 ? 0x625951 : 0x817668
            face(
              p(k - w, -0.083, z + 0.24),
              p(k + w, -0.083, z + 0.24),
              p(k + w, y, z + 0.24),
              p(k - w, y, z + 0.24),
              c,
              8,
            )
            face(
              p(k - w, y, z + 0.24),
              p(k + w, y, z + 0.24),
              p(k + w, y, z + 0.104),
              p(k - w, y, z + 0.104),
              c,
              8,
            )
          }
        }
      }
      if (!level && length > 3 && rnd() < 0.51) {
        // Low perennials along masonry. Never grow into an open room.
        plant(p(u, -0.076, 0.255), U, V, span * 0.86, style.flower, rnd, false)
      }
    }
  }
  for (let j = 0; j <= n; j++) {
    if (!veranda && j && j < n) continue
    const u = j === 0 ? 0.122 : j === n ? length - 0.122 : j * span
    trimBar(u, h * 0.5, 0.105, j && j < n ? 0.117 : 0.229, h, 0.136, beam)
    trimBar(u, 0.323, 0.15, 0.275, 0.716, 0.166, stone, 8)
    trimBar(u, h - 0.385, 0.239, 0.29, 0.187, 0.249, trim)
  }
  // A separate cast shoe and narrow rain pipe break up long elevations.
  if (n > 4) {
    const pipe = rnd() < 0.5 ? 0.38 : length - 0.38
    trimBar(pipe, h * 0.5, 0.194, 0.086, h, 0.091, 0x505451)
    for (let y = 0.45; y < h - 0.24; y += 1.26)
      trimBar(pipe, y, 0.21, 0.122, 0.038, 0.13, 0x393739)
  }
}

// Window placement and porch footprint for the solid, distant proxy and the
// inhabited facade come from the same plan. The ornaments are independent
// of the swap between the shell and the cut-away interior.
export function houseFront(face, bar, plant, origin, site, style, fine) {
  const {
    x,
    s,
    width,
    depth,
    yaw,
    floors,
    axis,
    entry,
    floor,
    rise,
    seed,
    garden,
  } = site
  const B = width / 2,
    D = depth / 2,
    H = floor + rise * floors
  const f = origin(x, s, yaw)
  const { beam, trim, tile, lime, stone, dado } = style
  const r = stream(seed)
  const along = Math.cos(yaw),
    across = -Math.sin(yaw)
  for (const sign of sides) {
    const p = (u, y, z = 0) => f(u, y, sign * (D + z))
    const side = (v, y, z = 0) => f(sign * (B + z), y, v)
    const front = sign < 0
    const rail = (a, b, y, z, d, h, c) => bar(p(a, y, z), p(b, y, z), d, h, c)
    const flat = (a, b, y, top, z, c, k = 0, repeat = 1, fn = p) => {
      if (b <= a) return
      face(
        fn(a, y, z),
        fn(b, y, z),
        fn(b, top, z),
        fn(a, top, z),
        c,
        k,
        k === 2 ? repeat : b - a,
        k === 2 ? 1 : top - y,
      )
    }
    if (!fine) {
      flat(-D, D, -0.13, H, 0, lime, 7, 1, side)
      if (front)
        flat(axis - entry, axis + entry, -0.13, floor + 2.49, 0, beam, 12)
      if (front)
        flat(axis - entry, axis + entry, floor + 2.49, floor + rise, 0, beam)
    } else {
      flat(-D, D, -0.14, dado, 0.026, stone, 8, 1, side)
      bar(side(-D, dado, 0.038), side(D, dado, 0.038), 0.043, 0.063, tile)
      // Relief on the otherwise blind end wall. No fictitious openings
      // through fitted kitchens and wardrobes.
      for (let k = 0; !style.lakeside && k < floors; k++) {
        const top = floor + (k + 1) * rise
        flat(-D, D, top - 0.48, top - 0.312, 0.02, tile, 11, 1, side)
        bar(
          side(-D, top - 0.21, 0.048),
          side(D, top - 0.21, 0.048),
          0.08,
          0.174,
          beam,
        )
        for (const i of sides) {
          const u = i * (D - 0.29)
          flat(
            u - 0.079,
            u + 0.079,
            top - rise,
            top - 0.46,
            0.028,
            trim,
            10,
            1,
            side,
          )
        }
        if (depth > 5.8) {
          const y = top - 1.35
          const q = (a, r) => side(Math.cos(a) * r, y + Math.sin(a) * r, 0.036)
          for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6,
              b = a + Math.PI / 6
            face(q(a, 0.47), q(b, 0.47), q(b, 0.552), q(a, 0.552), tile)
            face(q(a, 0.36), q(b, 0.36), q(b, 0.39), q(a, 0.39), trim)
          }
        }
      }
      if (!style.lakeside)
        for (const sign of sides) {
          const u = sign * (B - 0.1)
          flat(u - 0.09, u + 0.09, 0.0, H, 0.097, beam, 10)
          flat(u - 0.136, u + 0.136, -0.116, 0.59, 0.107, stone, 8)
        }
    }
    for (let k = 0; k < floors; k++) {
      const y = floor + k * rise,
        top = y + rise
      const deck = k > 0 && front && garden > 0.91 && style.veranda
      const spans =
        front && !k
          ? [
              [-B, axis - entry],
              [axis + entry, B],
            ]
          : [[-B, B]]
      for (const [a, b] of spans) {
        const windows = windowBays(style, a, b)
        if (!fine) {
          flat(
            a,
            b,
            k ? y : -0.104,
            top,
            0,
            lime,
            windows[0].w ? 2 : 7,
            windows.length,
          )
          continue
        }
        if (!k) {
          flat(a, b, -0.14, dado, 0.031, stone, 8)
          rail(a, b, dado, 0.047, 0.058, 0.081, tile)
        }
        for (const { u, w } of windows) {
          if (!w) continue
          const lo = u - w / 2,
            hi = u + w / 2
          rail(lo - 0.16, hi + 0.16, y + 0.774, 0.107, 0.143, 0.109, tile)
          rail(lo - 0.148, hi + 0.148, y + 2.394, 0.086, 0.124, 0.119, beam)
          if (style.shutters && w > 1.34) {
            for (const i of sides) {
              const edge = u + i * w * 0.428
              flat(
                edge - 0.124,
                edge + 0.124,
                y + 0.812,
                y + 2.27,
                0.159,
                trim,
                13,
              )
            }
          }
          if (k && r() < 0.54) {
            const offset = deck ? 0.843 : 0.219,
              base = y + (deck ? 1.07 : 0.796)
            rail(u - w * 0.39, u + w * 0.39, base, offset, 0.126, 0.165, trim)
            plant(
              p(u, base, offset),
              along,
              across,
              w * 0.68,
              style.flower,
              r,
              true,
            )
          } else if (!k && front && garden > 1 && w > 1.1) {
            const edge = entry * 2 + 0.18
            const l = hi < axis ? lo : Math.max(lo, axis + edge)
            const t = hi < axis ? Math.min(hi, axis - edge) : hi
            if (t - l > 0.36) {
              plant(
                p((l + t) * 0.5, -0.056, 0.296),
                along,
                across,
                t - l,
                style.flower,
                r,
                false,
              )
              plant(
                p((l + t) * 0.5, -0.09, 0.762),
                along,
                across,
                t - l,
                style.flower,
                r,
                'grass',
              )
            }
          }
        }
      }
      if (!fine || style.lakeside) continue
      rail(-B - 0.093, B + 0.093, top - 0.126, 0.09, 0.135, 0.167, beam)
      flat(
        -B,
        B,
        top - 0.523,
        top - 0.34,
        0.046,
        style.family % 2 ? tile : trim,
        11,
      )
      if (deck) {
        rail(-B, B, y + 0.08, 0.413, 0.44, 0.154, beam)
        for (const h of [0.256, 0.979])
          rail(-B, B, y + h, 0.815, 0.063, 0.078, trim)
        const n = Math.ceil(width / 0.238)
        for (let j = 0; j <= n; j++) {
          const x = width * (j / n - 0.5),
            a = j % 5 ? 0.026 : 0.048
          rail(x - a, x + a, y + 0.937, 0.812, a, 0.816, beam)
        }
      }
    }
    if (fine && front && !style.lakeside) {
      const span = Math.min(
        B - Math.abs(axis) + 0.18,
        entry + 0.65 + style.canopy,
      )
      const reach = 0.654 + style.canopy * 0.53
      const tip = (u, z) =>
        p(
          axis + u * span,
          floor + 3.114 - 0.239 * z + 0.143 * u ** 6,
          z * reach,
        )
      for (let j = -5; j < 5; j++) {
        const l = j * 0.2,
          t = l + 0.2
        face(
          tip(l, 0),
          tip(t, 0),
          tip(t, 1),
          tip(l, 1),
          tile,
          1,
          span * 0.2,
          reach,
        )
        bar(tip(l, 1), tip(t, 1), 0.049, 0.119, beam)
      }
      for (let i = 0; i < Math.ceil(span * 9); i++) {
        const u = (2 * i) / Math.ceil(span * 9) - 1
        bar(tip(u, 0), tip(u, 1.012), 0.044, 0.087, tile)
      }
    }
  }
}
