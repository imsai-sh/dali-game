import * as T from 'three'

// A mapped wall polygon can continue through a gate. Remove the same
// oriented opening from its triangular deck, collision hull and edge strips.
function outsideGate(vertices, gate, segment) {
  const { x, s, a, d, l } = gate
  const sn = Math.sin(a),
    cs = Math.cos(a)
  const across = (p) => (p.x - x) * cs - (p.y - s) * sn
  const along = (p) => (p.x - x) * sn + (p.y - s) * cs
  const half = Math.min(d * 0.48, gate.opening + 1.2)
  const planes = [
    (p) => across(p) - half,
    (p) => -across(p) - half,
    (p) => along(p) - l / 2 - 1,
    (p) => -along(p) - l / 2 - 1,
  ]
  if (planes.some((dist) => vertices.every((p) => dist(p) >= 0)))
    return [vertices]
  const pieces = []
  let remaining = vertices
  for (const dist of planes) {
    if (!remaining.length) break
    const inside = [],
      outside = []
    let prev = remaining.at(-1)
    for (const p of remaining) {
      const a = dist(prev),
        b = dist(p)
      if ((!segment || p !== remaining[0]) && a * b < 0) {
        const hit = prev.clone().lerp(p, a / (a - b))
        inside.push(hit)
        outside.push(hit)
      }
      if (b >= 0) outside.push(p)
      if (b <= 0) inside.push(p)
      prev = p
    }
    if (outside.length >= (segment ? 2 : 3)) pieces.push(outside)
    remaining = inside
  }
  return pieces
}

// Local (u,v) runs across the gateway, then through it. All faces and
// collision volumes use the pack's original footprint and bearing.
export function fortifications(records, face, bar, origin, physics) {
  const stone = 0x898889,
    cap = 0x565b65,
    ash = 0xb8b3a8,
    red = 0x933c24,
    vermilion = 0xc95c2e,
    wood = 0x623729,
    teal = 0x346565,
    tile = 0x38424e,
    gilt = 0xe3ac5c
  const cut = (points, segment = false) =>
    records.gates.reduce(
      (list, g) => list.flatMap((r) => outsideGate(r, g, segment)),
      [points],
    )
  for (const { path, area } of records.walls) {
    const h = 7.43
    if (area) {
      const points = path.slice(0, -1).map(([x, s]) => new T.Vector2(x, s))
      for (const tri of T.ShapeUtils.triangulateShape(points, [])) {
        for (const polygon of cut(tri.map((i) => points[i]))) {
          const p = polygon.map((v) => [v.x, h, v.y])
          for (let j = 2; j < p.length; j++)
            face(p[0], p[j - 1], p[j], null, cap, 8)
          physics.hull(p)
        }
      }
    }
    for (let i = 1; i < path.length; i++) {
      for (const [p, q] of cut(
        [new T.Vector2(...path[i - 1]), new T.Vector2(...path[i])],
        true,
      )) {
        const [x, s] = p.toArray(),
          [z, t] = q.toArray(),
          len = p.distanceTo(q)
        if (len < 0.2) continue
        const f = origin(x, s, Math.atan2(s - t, z - x))
        const a = f(0, h, 0),
          b = f(len, h, 0)
        const half = area ? 0.08 : 1.72
        for (const side of [-half, half])
          face(
            f(0, -0.18, side),
            f(len, -0.18, side),
            f(len, h, side),
            f(0, h, side),
            stone,
            8,
            len,
            h,
          )
        if (!area) physics.wall(a, b, h, half)
        bar(a, b, half + 0.12, 0.17, cap)
        if (area && len < 5) continue
        for (let u = 0; u < len - 0.6; u += 1.74)
          bar(f(u, h + 0.88, 0), f(u + 1, h + 0.88, 0), 0.31, 0.89, stone)
      }
    }
  }
  const halls = (records.pavilions ?? []).map(({ x, s, w, d, a }) => ({
    x,
    s,
    d: w,
    l: d,
    a,
    deck: 0.19,
    pavilion: true,
  }))
  for (const gate of [...records.gates, ...halls]) {
    const { x, s, d, l, a, tower, opening: r, deck } = gate
    const f = origin(x, s, a),
      w = d / 2,
      v = l / 2
    const spring = deck - r - 1.25
    const panel = (p, q, c, b, col, k = 0) =>
      face(
        p,
        q,
        c,
        b,
        col,
        k,
        Math.hypot(...p.map((n, i) => n - q[i])),
        Math.hypot(...c.map((n, i) => n - q[i])),
      )
    const rect = (g, l, r, y, t, offset, col, k = 0) =>
      panel(
        g(l, y, offset),
        g(r, y, offset),
        g(r, t, offset),
        g(l, t, offset),
        col,
        k,
      )
    const span = (g, b, y, z, h, dep, col) =>
      bar(g(-b, y, z), g(b, y, z), dep, h, col)
    const post = (g, u, y, top, z, width, color) =>
      bar(g(u - width, top, z), g(u + width, top, z), width, top - y, color)
    const collider = (mid, half, low, top) => {
      const [cx, , cs] = f(mid, 0, 0)
      physics.box(cx, cs, half, v, top, low, a)
    }
    if (gate.pavilion) {
      bar(f(-w, deck, 0), f(w, deck, 0), v, 0.42, ash)
      collider(0, w, -0.19, deck)
    } else
      for (const sign of [-1, 1]) {
        collider((sign * (w + r)) / 2, (w - r) / 2, -0.16, deck)
        panel(
          f(w * sign, -0.16, -v),
          f(w * sign, -0.16, v),
          f(w * sign, deck, v),
          f(w * sign, deck, -v),
          stone,
          8,
        )
        panel(
          f(r * sign, -0.16, -v),
          f(r * sign, -0.16, v),
          f(r * sign, spring, v),
          f(r * sign, spring, -v),
          cap,
          8,
        )
        panel(
          f(-w, deck, 0),
          f(w, deck, 0),
          f(w, deck, v * sign),
          f(-w, deck, v * sign),
          ash,
          8,
        )
      }
    const steps = gate.pavilion ? 0 : 36
    for (let j = 0; j < steps; j++) {
      const left = (Math.PI * j) / steps,
        right = (Math.PI * (j + 1)) / steps
      const p = (a, z, k = 0) =>
        f((r + k) * Math.cos(a), spring + (r + k) * Math.sin(a), z)
      const low = p(left, 0),
        hi = p(right, 0)
      collider(
        ((Math.cos(left) + Math.cos(right)) * r) / 2,
        ((Math.cos(left) - Math.cos(right)) * r) / 2,
        Math.min(low[1], hi[1]),
        deck,
      )
      panel(p(left, -v), p(right, -v), p(right, v), p(left, v), cap, 8)
      for (const sign of [-1, 1]) {
        const z = sign * v,
          dz = sign * (v + 0.058)
        const [lo, hi] = sign < 0 ? [right, left] : [left, right]
        panel(
          p(lo, z),
          p(hi, z),
          f(r * Math.cos(hi), deck, z),
          f(r * Math.cos(lo), deck, z),
          stone,
          8,
        )
        panel(
          p(left, dz),
          p(right, dz),
          p(right, dz, 0.51),
          p(left, dz, 0.51),
          j % 3 ? ash : 0xaba59a,
        )
        bar(p(left, dz, 0.54), p(right, dz, 0.54), 0.078, 0.118, cap)
      }
    }
    const sides = []
    for (const sign of [-1, 1]) {
      const g = (u, y, t) => f(sign * u, y, sign * t)
      if (!gate.pavilion)
        for (const k of [-1, 1]) {
          rect(g, k < 0 ? -r : w, k < 0 ? -w : r, -0.16, deck, v, stone, 8)
          rect(g, k * r, k * (r + 0.52), -0.14, spring, v + 0.068, ash, 8)
          for (const y of [0.38, spring + 0.11])
            bar(
              g(k * (r - 0.08), y, v + 0.1),
              g(k * (r + 0.76), y, v + 0.1),
              0.22,
              0.24,
              cap,
            )
        }
      sides.push([g, w, v], [(u, y, t) => f(sign * t, y, -sign * u), v, w])
    }
    if (!gate.pavilion)
      for (const [g, b, z] of sides) {
        span(g, b + 0.24, deck, z, 0.22, 0.28, cap)
        span(g, b + 0.1, deck - 0.32, z, 0.112, 0.13, ash)
        const n = Math.max(4, Math.floor(b * 1.35))
        for (let i = 0; i < n; i++) {
          const u = b * ((2 * i + 1) / n - 1)
          post(g, u, deck, deck + 0.87, z - 0.24, 0.235, ash)
          post(g, u, deck + 0.88, deck + 1.02, z - 0.24, 0.286, cap)
        }
        span(g, b, deck + 0.71, z - 0.24, 0.124, 0.124, ash)
      }
    const floors = tower ? 3 : 2
    let base = deck + 0.09
    for (let j = 0; j < floors; j++) {
      const last = j === floors - 1
      const hw = Math.min(w * 0.765, 15.9) - j * (tower ? 0.98 : 1.02)
      const hd = v * 0.715 - j * (tower ? 0.99 : 0.74)
      const eave = base + (tower ? 3.79 : 4.32),
        ridge = eave + (last ? 3.16 : 1.45)
      const reach = last ? Math.max(1, hw - hd * 0.76) : hw * 0.805,
        depth = last ? 0.034 : hd * 0.79
      const ground = [
        f(-hw, base, -hd),
        f(hw, base, -hd),
        f(hw, base, hd),
        f(-hw, base, hd),
      ]
      physics.hull(
        ground.map(([x, , s]) => [x, eave, s]),
        base - 0.09,
        [
          f(-reach, ridge, depth),
          f(reach, ridge, depth),
          f(reach, ridge, -depth),
          f(-reach, ridge, -depth),
        ],
      )
      for (const [i, [g]] of sides.entries()) {
        const side = i % 2 !== 0,
          b = side ? hd : hw,
          z = side ? hw : hd
        const n = Math.max(3, Math.round(b / 1.38) | 1)
        const bay = (2 * b) / n
        rect(g, -b, b, base, eave + 0.18, z, wood, 10)
        span(g, b + 0.89, base + 0.19, z, 0.21, 0.93, wood)
        span(g, b + 0.98, base + 0.28, z, 0.12, 1.01, red)
        for (let k = 0; k <= n; k++) {
          const u = -b + bay * k
          post(g, u, base + 0.25, eave + 0.08, z + 0.22, 0.137, red)
          post(g, u, base + 0.25, base + 0.46, z + 0.22, 0.174, ash)
          for (const [y, color] of [
            [eave - 0.85, teal],
            [eave - 0.71, vermilion],
            [eave - 0.54, teal],
            [eave - 0.36, gilt],
          ])
            bar(
              g(u - 0.29, y, z + 0.29),
              g(u + 0.29, y, z + 0.29),
              0.38,
              0.127,
              color,
            )
          if (k === n) continue
          const mid = u + bay * 0.5
          rect(
            g,
            u + 0.17,
            u + bay - 0.17,
            base + 0.68,
            eave - 0.92,
            z + 0.04,
            0x334148,
            9,
          )
          for (let m = 1; m < 6; m++)
            post(
              g,
              u + (bay * m) / 6,
              base + 0.59,
              eave - 0.85,
              z + 0.083,
              0.028,
              vermilion,
            )
          for (const y of [base + 0.68, eave - 1.44, eave - 0.92])
            bar(
              g(u + 0.1, y, z + 0.09),
              g(u + bay - 0.1, y, z + 0.09),
              0.049,
              0.076,
              red,
            )
          post(g, mid, base + 0.23, base + 1.26, z + 0.815, 0.075, red)
          for (let m = 0; m < 7; m++)
            post(
              g,
              u + (bay * m) / 7,
              base + 0.25,
              base + 1.16,
              z + 0.8,
              0.032,
              vermilion,
            )
        }
        for (const y of [base + 0.52, base + 1.14, base + 1.26])
          span(g, b + 0.85, y, z + 0.8, 0.086, 0.08, red)
        span(g, b + 0.58, eave - 0.582, z + 0.2, 0.225, 0.197, teal)
        span(g, b + 0.58, eave - 0.826, z + 0.2, 0.068, 0.24, gilt)
        const roof = (u, t) => {
          const width = (side ? depth : reach) * (1 - t) + (b + 1.69) * t
          const offset = (side ? reach : depth) * (1 - t) + (z + 1.69) * t
          return g(
            width * u,
            eave +
              (ridge - eave) * Math.max(0, 1 - t) ** 1.57 +
              0.84 * t * t * u ** 6,
            offset,
          )
        }
        for (let k = -12; k < 12; k++) {
          const a = k / 12,
            c = (k + 1) / 12
          for (let t = 0; t < 4; t++) {
            const m = t / 4,
              n = m + 0.25
            panel(roof(a, m), roof(c, m), roof(c, n), roof(a, n), tile, 1)
          }
          bar(roof(a, 1), roof(c, 1), 0.095, 0.194, cap)
          bar(roof(a, 0.972), roof(c, 0.972), 0.12, 0.344, red)
        }
        for (let t = 0; t < 8; t++)
          bar(roof(1, t / 8), roof(1, (t + 1) / 8), 0.154, 0.21, ash)
        const tip = roof(1, 1),
          up = roof(1, 1.046)
        up[1] += 0.37
        bar(tip, up, 0.142, 0.17, cap)
      }
      if (last) {
        bar(
          f(-reach - 0.3, ridge + 0.24, 0),
          f(reach + 0.3, ridge + 0.24, 0),
          0.22,
          0.32,
          cap,
        )
        for (const u of [-reach, reach])
          post(f, u, ridge, ridge + 0.73, 0, 0.2, cap)
      }
      base = ridge - 0.38
    }
  }
}

export function gateNames(gates, tex, mesh) {
  for (const g of gates) {
    if (!g.name) continue
    const map = tex(768, 244, (c, w, h) => {
      c.fillStyle = g.tower ? '#202527' : '#e8dbb9'
      c.fillRect(0, 0, w, h)
      c.lineWidth = 6
      c.strokeStyle = '#daa85c'
      c.strokeRect(11, 11, w - 22, h - 22)
      c.fillStyle = g.tower ? '#ffdb85' : '#273137'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = 'bold 178px "Kaiti SC","STKaiti",serif'
      c.fillText(g.plaque ?? g.name, w / 2, h * 0.55, w - 75)
    })
    for (const sign of [-1, 1]) {
      const z = sign * (g.tower ? (g.l * 0.715) / 2 + 0.67 : g.l / 2 + 0.205)
      const o = mesh(
        new T.PlaneGeometry(g.tower ? 4.39 : 3.54, g.tower ? 1.39 : 1.12),
        new T.MeshBasicMaterial({ map }),
      )
      o.position.set(
        g.x + Math.sin(g.a) * z,
        g.deck + (g.tower ? 2.24 : -0.82),
        -g.s - Math.cos(g.a) * z,
      )
      o.rotation.y = -g.a + (sign > 0 ? Math.PI : 0)
    }
  }
}
