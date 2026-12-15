// All source coordinates are projected before modelling. Only the dock
// axes, plaza perimeter and lookout point are mapped. Profiles, wall and
// woodwork are an interpretation in metres.
import * as T from 'three'
import { stream } from './route'
import { placeSeed } from './style'

export function landingArea(route, piers, scene, physics, tools) {
  const { box, rod, put, cyl, tex, mesh } = tools
  const layer = route.survey
  const wood = [
    0xaa8061, 0x97725a, 0x9b7153, 0xb98962, 0xb28c72, 0x967160, 0xa8866d,
  ]
  const at = (x, s, y) => [x, y, -s]
  const joints = piers.flat()
  const posts = []
  for (const path of piers)
    for (let j = 1; j < path.length; j++) {
      const [x, s] = path[j - 1],
        [z, t] = path[j]
      const len = Math.hypot(z - x, t - s)
      if (len < 0.01) continue
      const a = (z - x) / len,
        b = (t - s) / len,
        rot = Math.atan2(-a, b)
      const p = (d, w, h) => at(x + a * d + b * w, s + b * d - a * w, h)
      const r = stream(placeSeed(route, 'planking', x, s))
      const count = Math.ceil(len / 0.225)
      box(0x533c31, ...p(len / 2, 0, -0.035), 4.18, 0.23, len + 0.05, 0, rot)
      for (let k = 0; k < count; k++) {
        const u = ((k + 0.5) * len) / count
        box(
          wood[Math.floor(r() * wood.length)],
          ...p(u, 0, 0.086),
          4.2,
          0.106,
          len / count - 0.005,
          0,
          rot,
        )
      }
      for (const sign of [-1, 1]) {
        box(
          0x624731,
          ...p(len * 0.5, sign * 1.9, -0.19),
          0.27,
          0.35,
          len + 0.1,
          0,
          rot,
        )
        let prev
        const spans = Math.ceil(len / 3.28)
        for (let k = 0; k <= spans; k++) {
          const u = (len * k) / spans
          const pt = p(u, sign * 1.96, 0.87)
          const crossing = joints.some(
            ([cx, cs]) =>
              Math.hypot(cx - pt[0], cs + pt[2]) < 2.66 &&
              piers.filter((path) =>
                path.some(([xx, ss]) => cx === xx && cs === ss),
              ).length > 1,
          )
          if (crossing) {
            prev = undefined
            continue
          }
          const edgeX = pt[0],
            edgeS = -pt[2]
          // Reuse the end post at a bend, including its rope anchor.
          const shared = posts.find(
            ([x, s]) => Math.hypot(x - edgeX, s - edgeS) < 1.04,
          )
          const anchor = shared ?? [edgeX, edgeS]
          if (!shared) {
            posts.push(anchor)
            put(cyl, 0x4f4037, ...p(u, sign * 1.96, -0.27), 0.126, 2.55, 0.126)
            put(cyl, 0x83614c, ...p(u, sign * 1.96, 0.99), 0.146, 0.078, 0.146)
            for (const y of [0.21, 0.74, 0.79, 0.84])
              put(cyl, 0xc8b597, ...p(u, sign * 1.96, y), 0.132, 0.042, 0.132)
            physics.box(edgeX, edgeS, 0.127, 0.127, 1.02, -1.5)
          }
          if (prev !== undefined) {
            let last = at(...prev, 0.8)
            for (let n = 1; n <= 6; n++) {
              const q = at(
                prev[0] + ((anchor[0] - prev[0]) * n) / 6,
                prev[1] + ((anchor[1] - prev[1]) * n) / 6,
                0.8 - 0.195 * Math.sin((Math.PI * n) / 6),
              )
              rod(0xd1bb91, last, q, 0.022)
              last = q
            }
          }
          prev = anchor
        }
      }
    }
  if (!layer) return
  const [, ls] = layer.lookout
  // Camera platform dimensions are inferred from the available verge.
  const [back, front, half] = layer.platform
  box(0x4b4035, (front + back) / 2, -0.066, -ls, back - front, 0.27, half * 2)
  for (let i = 0; i < 48; i++) {
    const x = front + ((back - front) * (i + 0.5)) / 48
    box(
      wood[(i * 13 + Math.floor(i / 5)) % wood.length],
      x,
      0.072,
      -ls,
      (back - front) / 48 - 0.004,
      0.084,
      half * 2,
    )
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = front + 0.15 + ((back - front - 0.29) * i) / 4
      const s = ls + side * (half - 0.18)
      box(0x79604d, x, -0.03, -s, 0.16, 1.89, 0.16)
      physics.box(x, s, 0.08, 0.08, 0.91, -0.91)
    }
    box(
      0x83654a,
      (front + back) / 2,
      0.89,
      -ls - side * (half - 0.18),
      back - front,
      0.108,
      0.182,
    )
    box(
      0x805c3b,
      (front + back) / 2,
      0.44,
      -ls - side * (half - 0.18),
      back - front,
      0.065,
      0.089,
    )
    physics.box(
      (front + back) / 2,
      ls + side * (half - 0.18),
      (back - front) / 2,
      0.074,
      0.93,
      0,
    )
  }
  const [x, s, a, label] = layer.wall
  const local = (u, y, v = 0) => {
    const [x, s] = layer.wallPoint(u, v)
    return at(x, s, y)
  }
  const rot = Math.PI / 2 - a
  const wbox = (c, u, y, v, w, h, d, roll = 0) =>
    box(c, ...local(u, y, v), w, h, d, 0, rot, roll)
  const root = new T.Group()
  root.position.set(x, 0, -s)
  root.rotation.y = rot
  scene.add(root)
  const blue = 0x344552,
    slate = 0x506271,
    ink = 0x242e38,
    lime = 0xf1ecdc
  const make = (geo, color, z) => {
    const node = mesh(
      geo,
      new T.MeshLambertMaterial({ color, side: T.DoubleSide }),
      root,
    )
    node.position.z = z
    return node
  }
  // Limewashed gable and two real circular openings, with a stone reveal.
  wbox(lime, 0, 2.55, 0, 6.22, 5.1, 0.6)
  for (const d of [-1, 1]) {
    const outline = new T.Shape()
    outline.moveTo(2.97, -0.13)
    outline.lineTo(7.52, -0.13)
    outline.lineTo(7.52, 3.88)
    outline.lineTo(2.97, 3.88)
    outline.closePath()
    const opening = new T.Path()
    opening.absarc(4.7, 1.69, 1.63, 0, Math.PI * 2, true)
    outline.holes.push(opening)
    const w = make(
      new T.ExtrudeGeometry(outline, {
        depth: 0.44,
        bevelEnabled: false,
        curveSegments: 40,
      }),
      lime,
      -0.22,
    )
    w.scale.x = d
    for (const v of [-1, 1]) {
      const edge = make(new T.RingGeometry(1.627, 1.805, 80), slate, v * 0.225)
      edge.position.set(d * 4.7, 1.69, v * 0.225)
      const rim = make(new T.RingGeometry(1.83, 1.862, 80), blue, v * 0.227)
      rim.position.set(d * 4.7, 1.69, v * 0.227)
    }
    for (const u of [3.01, 7.36]) {
      wbox(slate, d * u, 1.91, 0, 0.28, 3.87, 0.61)
      wbox(ink, d * u, 0.29, 0, 0.48, 0.56, 0.72)
      wbox(blue, d * u, 0.61, 0, 0.52, 0.11, 0.77)
      wbox(lime, d * u, 2.02, 0, 0.19, 2.68, 0.64)
    }
  }
  wbox(slate, 0, 0.34, 0, 6.2, 0.71, 0.76)
  wbox(ink, 0, 0.76, 0, 6.26, 0.112, 0.83)
  for (let n = 0; n < 8; n++)
    for (const v of [-1, 1])
      wbox(
        n % 2 ? blue : slate,
        (n - 3.5) * 0.76,
        0.37,
        v * 0.386,
        0.738,
        0.52,
        0.041,
      )
  const roof = (center, len, h, depth) => {
    wbox(blue, center, h - 0.195, 0, len - 0.29, 0.31, depth * 1.42)
    wbox(lime, center, h - 0.224, 0, len - 0.31, 0.078, depth * 1.45)
    const count = Math.ceil(len / 0.162)
    const rise = (t) => 0.28 * Math.pow(Math.abs(t * 2 - 1), 5)
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count
      const mid = center + len * (u - 0.5)
      const y = h + rise(u)
      const slope = Math.atan(
        ((rise(u + 0.5 / count) - rise(u - 0.5 / count)) * count) / len,
      )
      wbox(slate, mid, y + 0.239, 0, len / count + 0.013, 0.12, 0.14, slope)
      for (const d of [-1, 1]) {
        const a = local(mid, y + 0.195, d * 0.032),
          b = local(mid, y - 0.097, d * depth)
        rod(i % 5 ? blue : slate, a, b, 0.091)
        rod(ink, b, local(mid, y - 0.106, d * (depth + 0.06)), 0.079)
        rod(
          0x8c9b9d,
          local(mid, y - 0.106, d * (depth + 0.058)),
          local(mid, y - 0.11, d * (depth + 0.069)),
          0.038,
        )
      }
    }
    for (const d of [-1, 1]) {
      rod(
        slate,
        local(center + d * (len / 2 - 0.12), h + 0.47),
        local(center + d * (len / 2 + 0.19), h + 0.627),
        0.073,
      )
      rod(
        blue,
        local(center + d * (len / 2 + 0.185), h + 0.62),
        local(center + d * (len / 2 + 0.226), h + 0.777),
        0.051,
      )
    }
  }
  roof(0, 6.76, 5.07, 0.81)
  for (const d of [-1, 1]) roof(d * 5.36, 4.9, 3.88, 0.64)
  // Printed in local space, with paired indigo borders and a lake ink wash.
  const panel = tex(1536, 960, (ctx, w, h) => {
    ctx.fillStyle = '#f3eddb'
    ctx.fillRect(0, 0, w, h)
    const r = stream(34877)
    for (let i = 0; i < 14000; i++) {
      ctx.fillStyle = 'rgba(123,107,83,.07)'
      ctx.fillRect(r(0, w), r(0, h), r(1, 5), r(1, 4))
    }
    for (let j = 0; j < 3; j++) {
      ctx.beginPath()
      ctx.moveTo(40, h - 48)
      for (let i = 0; i < 1460; i += 4) {
        const y =
          h -
          193 +
          j * 37 -
          42 * Math.cos(i * 0.009 + j) -
          20 * Math.cos(i * 0.033 - j) -
          32 * Math.sin(i * 0.015 + j) +
          r(-6, 6)
        ctx.lineTo(40 + i, y)
      }
      ctx.lineTo(w - 40, h - 46)
      ctx.fillStyle = ['#c7c9be', '#9caeb0', '#748a91'][j]
      ctx.fill()
    }
    ctx.strokeStyle = '#435864'
    for (const pad of [20, 40, 48]) {
      ctx.lineWidth = pad === 20 ? 16 : 4
      ctx.strokeRect(pad, pad, w - 2 * pad, h - 2 * pad)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 301px "STKaiti","Kaiti SC","Songti SC",serif'
    ctx.fillStyle = '#222c34'
    Array.from(label).forEach((c, i) =>
      ctx.fillText(c, (w * (i + 1)) / (label.length + 1), 391),
    )
    ctx.fillStyle = '#a3402a'
    ctx.fillRect(1322, 554, 69, 65)
    ctx.font = 'bold 48px serif'
    ctx.fillStyle = '#f9e3c3'
    ctx.fillText('洱', 1356, 589)
  })
  for (const v of [-1, 1]) {
    const sign = mesh(
      new T.PlaneGeometry(5.48, 3.425),
      new T.MeshLambertMaterial({ map: panel }),
      root,
      false,
    )
    sign.position.set(0, 2.742, v * 0.313)
    sign.rotation.y = v === 1 ? 0 : Math.PI
  }
}
