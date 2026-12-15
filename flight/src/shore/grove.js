// Local metre coordinates. The street and the village share the same tree
// builder. There is no camera-facing geometry or time-dependent noise.
import * as T from 'three'
import { stream } from './route'
import { around } from './residences'
import { placeSeed } from './style'

const V = T.Vector3,
  tau = Math.PI * 2
const foliage = [0x91a94f, 0x68924d, 0x9ba54c, 0x527e57, 0x699953]

// Paint four stable sprays from scanned leaflets. Branchlets taper all the
// way to the petioles. Mipmaps integrate thin silhouettes at long range.
function leafAtlas(sheet) {
  const c = document.createElement('canvas')
  const side = 512
  c.width = c.height = 2 * side
  const ctx = c.getContext('2d')
  const r = stream(167231)
  const leaf = (x, y, a, len, slim) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    ctx.scale(len, len * (slim ? 0.54 : 1))
    ctx.globalAlpha = r(0.87, 1)
    // Atlas source coordinates in units of 1/300. Clip away adjacent stems.
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(0.23, -0.32, 0.71, -0.43, 1, 0)
    ctx.bezierCurveTo(0.72, 0.36, 0.36, 0.35, 0, 0)
    ctx.clip()
    const k = sheet.width / 300
    ctx.drawImage(sheet, 213 * k, 104 * k, 45 * k, 29 * k, 0, -0.32, 1, 0.64)
    ctx.restore()
  }
  for (let id = 0; id < 4; id++) {
    ctx.save()
    ctx.translate(((id % 2) + 0.5) * side, (Math.floor(id / 2) + 1) * side)
    ctx.beginPath()
    ctx.rect(-side / 2 + 4, -side + 4, side - 8, side - 8)
    ctx.clip()
    const slim = id === 3
    function stroke(x, y, u, v, w) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.lineWidth = w
      ctx.strokeStyle = '#574938'
      ctx.stroke()
    }
    let x = 0,
      y = -10
    for (let j = 0; j < 8; j++) {
      const nx = x + r(-12, 12),
        ny = y - 50
      stroke(x, y, nx, ny, 6 - j * 0.58)
      x = nx
      y = ny
      for (const sign of [-1, 1]) {
        let u = x,
          v = y
        const len = (1 - 0.48 * (j / 7) ** 2) * r(106, 188)
        for (let k = 0; k < 5; k++) {
          const a = sign * r(0.61, 1.43)
          const dx = (Math.sin(a) * len) / 5,
            dy = (-Math.cos(a) * len) / 5
          stroke(u, v, u + dx, v + dy, 3.8 - k * 0.52)
          u += dx
          v += dy
          for (const dir of [-1, 1])
            leaf(u, v, a - Math.PI / 2 + dir * r(0.42, 1.27), r(33, 68), slim)
        }
        leaf(u, v, sign * 0.68 - Math.PI / 2, 62, slim)
      }
    }
    ctx.restore()
  }
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 2
  return texture
}
function materials(maps, aa) {
  const bark = new T.MeshLambertMaterial({
    map: maps.bark,
    normalMap: maps.normal,
    normalScale: new T.Vector2(0.94, 0.94),
    vertexColors: true,
  })
  bark.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    vec3 lit=reflectedLight.directDiffuse;
    outgoingLight=.70*lit+diffuseColor.rgb*vec3(.48,.51,.59);
    #include <opaque_fragment>`,
    )
  }
  const green = new T.MeshLambertMaterial({
    map: leafAtlas(maps.leaves.image),
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.33,
    alphaToCoverage: aa,
  })
  green.shadowSide = T.DoubleSide
  green.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
    vec4 scan=texture2D(map,vMapUv);
    diffuseColor.rgb*=clamp(dot(scan.rgb,vec3(1.3,5.6,.7)),.34,1.6);
    diffuseColor.a*=scan.a;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
    vec3 lights=reflectedLight.directDiffuse;
    float sunny=lights.g/max(.001,diffuseColor.g);
    // Filter light through thin leaves, lifting the tips on backlit sprays.
    float vein=clamp((scan.g-.044)*2.8,.0,.39);
    vec3 through=vec3(.22,.19,.052)*(vein+.6*fract(vMapUv.y*2.));
    outgoingLight=diffuseColor.rgb*(vec3(.31,.386,.454)+through+sunny*vec3(1.16,1.06,.69));
    outgoingLight+=vec3(.006,.012,.018);
    #include <opaque_fragment>`,
      )
  }
  return { bark, green }
}
export function surface() {
  const xyz = [],
    uv = [],
    rgb = [],
    normals = [],
    indices = []
  return {
    vertex(p, n, u, v, col) {
      const index = xyz.length / 3
      xyz.push(p.x, p.y, p.z)
      normals.push(n.x, n.y, n.z)
      uv.push(u, v)
      rgb.push(col.r, col.g, col.b)
      return index
    },
    quad(a, b, c, d) {
      indices.push(a, b, d, b, c, d)
    },
    build() {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      geo.setAttribute(
        'normal',
        new T.Int8BufferAttribute(
          Int8Array.from(normals, (n) => Math.round(127 * n)),
          3,
          true,
        ),
      )
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geo.setAttribute(
        'color',
        new T.Uint8BufferAttribute(
          Uint8Array.from(rgb, (n) => Math.min(255, Math.round(255 * n))),
          3,
          true,
        ),
      )
      geo.setIndex(indices)
      geo.computeBoundingSphere()
      return geo
    },
  }
}

// Generate rings in a parallel transported frame. Each fork starts at an
// actual point of the parent curve, with a root flare and a collar.
export function treeShape(tree) {
  const { x, s, h: raw, canopy = Infinity, seed, type, street = false } = tree
  const r = stream(seed)
  const trunk = surface(),
    leaves = surface()
  const habit = Math.floor(r(0, 4)),
    turn = r(0, tau)
  const h = Math.min(raw, canopy * 3.64),
    radius = Math.min(canopy, h * [0.42, 0.358, 0.454, 0.335][habit])
  const breadth = street ? h * r(0.029, 0.036) : Math.min(h * 0.038, 0.26)
  const base = new V(x, street ? 0.114 : -0.082, -s)
  const polar = (a, len, dy) => new V(Math.cos(a) * len, dy, Math.sin(a) * len)
  const tint = new T.Color().setRGB(r(0.88, 1.18), r(0.91, 1.04), r(0.86, 1.08))
  const tube = (points, radii, steps, N) => {
    const curve = new T.CatmullRomCurve3(points)
    const roll = r(0, 6.28),
      offset = r(0.01, 1)
    let u = new V(1, 0, 0),
      prev = points[0],
      dist = 0
    if (Math.abs(curve.getTangent(0).x) > 0.92) u.set(0, 0, 1)
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        p = curve.getPoint(t),
        axis = curve.getTangent(t)
      u.addScaledVector(axis, -u.dot(axis)).normalize()
      const v = axis.clone().cross(u)
      const m = t * (radii.length - 1),
        i = Math.min(radii.length - 2, Math.floor(m))
      const rad = T.MathUtils.lerp(radii[i], radii[i + 1], m - i)
      const color = tint
        .clone()
        .multiplyScalar(
          (0.51 + 0.49 * Math.min(1, Math.max(0, (p.y - base.y) * 2.6))) *
            (0.89 + 0.12 * t),
        )
      dist += p.distanceTo(prev)
      prev = p
      for (let k = 0; k <= N; k++) {
        const a = (k * tau) / N
        const n = u
          .clone()
          .multiplyScalar(Math.cos(a))
          .addScaledVector(v, Math.sin(a))
        const lump =
          1 +
          (0.079 - 0.036 * t) * Math.sin(3 * a + roll + 1.5 * t) +
          0.05 * Math.cos(5 * a - roll - t)
        const q = p.clone().addScaledVector(n, rad * lump)
        const idx = trunk.vertex(
          q,
          n,
          k / N,
          offset + dist / Math.max(0.68, radii[0] * 5.8),
          color,
        )
        if (k && j) trunk.quad(idx - N - 2, idx - N - 1, idx, idx - 1)
      }
    }
    return curve
  }
  const lean = polar(turn, r(0.018, 0.053) * h, 0)
  const pt = (y, flex) =>
    base
      .clone()
      .addScaledVector(lean, flex)
      .add(polar(turn + 1.77, h * 0.019 * Math.sin(y * 9), h * y))
  const foot = street ? 0.015 : 0.026
  const bole = tube(
    [
      pt(-foot, 0),
      pt(0.032, 0.1),
      pt(0.16, 0.33),
      pt(0.32, 0.49),
      pt(0.48, 0.11),
      pt(0.66, 0.88),
      pt(0.81, 1.44),
      pt(0.92, 1.23),
    ],
    [1.86, 1.25, 1, 0.91, 0.73, 0.52, 0.3, 0.055].map((n) => n * breadth),
    19,
    13,
  )
  for (let j = 0; j < 6; j++) {
    const a = turn + j * 1.047 + r(-0.3, 0.3),
      l = breadth * r(1.6, 2.4)
    tube(
      [
        base.clone().add(polar(a, breadth * 0.71, breadth * 1.96)),
        base.clone().add(polar(a + 0.12, breadth, 0.1)),
        base.clone().add(polar(a, l, -0.044)),
      ],
      [breadth * 0.37, breadth * 0.46, breadth * 0.12],
      4,
      5,
    )
  }
  const pigment = new T.Color(foliage[Math.floor(r(0, foliage.length))])
  function spray(start, dir, length, angle, depth) {
    const d = dir.clone().normalize()
    let right = new V(-d.z, 0, d.x).normalize()
    right.applyAxisAngle(d, angle)
    const n = right.clone().cross(d).normalize()
    if (n.y < 0) n.negate()
    n.lerp(new V(0, 1, 0), 0.36).normalize()
    const k = habit === 3 ? 3 : Math.floor(r(0, 3))
    const width = length * r(0.76, 1.26)
    const light =
      0.69 +
      0.55 * depth +
      0.28 * (start.y / h - 0.64) -
      (0.32 * (start.x - x)) / radius +
      r(-0.22, 0.23)
    const flower = type && r() < 0.49
    const color = (
      flower ? new T.Color(0xff93ad) : pigment.clone()
    ).multiplyScalar(Math.max(0.24, light))
    if (!flower)
      color.lerp(new T.Color(0xf1dc6c), Math.max(0, (light - 1.02) * 0.57))
    for (let j = 0; j <= 2; j++) {
      const v = j / 2
      const center = start.clone().addScaledVector(d, v * length)
      center.y += length * (v * 0.41 - v * v * (habit === 3 ? 0.96 : 0.58))
      const shade = color.clone().multiplyScalar(0.44 + 0.72 * v)
      for (let i = 0; i < 2; i++) {
        const pos = center
          .clone()
          .addScaledVector(right, (i - 0.5) * width * (1 - 0.39 * v))
        const a = leaves.vertex(
          pos,
          n,
          ((k % 2) + i) * 0.5,
          (1 - Math.floor(k / 2) + v) * 0.5,
          shade,
        )
        if (i && j) leaves.quad(a - 3, a - 2, a, a - 1)
      }
    }
  }
  const count = street ? 12 : 9
  for (let j = 0; j < count; j++) {
    const f = j / (count - 1),
      a = turn + j * 2.39996 + r(-0.29, 0.29)
    const parent = forkPoint(f)
    const length = radius * (1 - 0.71 * f * f) * r(0.64, 0.97)
    const rise = Math.max(
      h * (0.69 + 0.23 * f + r(-0.074, 0.06)) + base.y - parent.y,
      0.095 * h,
    )
    const end = parent.clone().add(polar(a, length, rise))
    const joint = parent
      .clone()
      .add(polar(a + r(-0.27, 0.27), length * 0.47, rise * r(0.26, 0.61)))
    const w = breadth * (0.54 - 0.29 * f)
    const limb = tube([parent, joint, end], [w, w * 0.56, w * 0.092], 7, 7)
    for (let b = 0; b < 4; b++) {
      const from = limb.getPoint(0.41 + 0.19 * b)
      const dir = a + (b % 2 ? -1 : 1) * r(0.6, 1.55)
      const to = from
        .clone()
        .add(polar(dir, radius * r(0.21, 0.48), r(0.042, 0.147) * h))
      const half = from
        .clone()
        .lerp(to, 0.51)
        .add(polar(a, radius * 0.044, r(-0.04, 0.02) * h))
      const twig = tube([from, half, to], [w * 0.45, w * 0.23, w * 0.053], 4, 4)
      const n = street ? 9 : 5
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1
        const v = 0.38 + (0.61 * i) / (n - 1)
        const start = twig.getPoint(v)
        const heading = dir + side * r(0.17, 1.83)
        spray(
          start,
          polar(heading, 1, r(-0.52, 1.19)),
          Math.min(
            h * 0.22,
            radius * (street ? r(0.255, 0.54) : r(0.33, 0.61)),
          ),
          r(-1.05, 1.05),
          v,
        )
      }
    }
  }
  // Road trees have a high crown above pedestrians and parked cars.
  function forkPoint(f) {
    const low = street ? Math.max(0.438, 0.31 + 0.83 / h) : 0.35
    return bole.getPoint(low + (0.91 - low) * f + r(-0.019, 0.019))
  }
  return [trunk.build(), leaves.build()]
}

export const benches = [-31, -16.8, 31.5, 45, 62, 82]
export function roadside(route, key) {
  const out = []
  const add = (s, offset, low, high) => {
    const x = route.road(s, offset)
    const seed = placeSeed(route, 'avenue', x, s)
    out.push({ x, s, h: stream(seed)(low, high), seed, street: true })
  }
  for (let i = 0; i < 5; i++) {
    const s = key * 64 + 4 + i * 12.8
    if (s < route.min || s > route.max || Math.abs(s + 12) < 2) continue
    if ((key !== 0 || i > 1) && !benches.some((t) => Math.abs(s - t) < 1.62))
      add(s, -4.76, 5.9, 8.2)
    if (key === 0 && i === 1) add(22.5, -4.76, 6.7, 7.9)
    if ((s > 27 || s < -6) && s + 4 <= route.max) add(s + 4, 4.75, 5.25, 7.05)
  }
  return out
}

export function grove(maps, aa) {
  let switches, basin, nearby
  const { bark, green } = materials(maps, aa)
  const active = new Map()
  function plant(parent, tree) {
    const root = new T.Group()
    for (const [i, g] of treeShape(tree).entries()) {
      const o = new T.Mesh(g, i === 0 ? bark : green)
      o.castShadow = o.receiveShadow = true
      root.add(o)
    }
    parent.add(root)
    return root
  }
  let old
  function streamNear(x, s, y) {
    const near = y < 54
    if (
      old &&
      old.near === near &&
      (!near || (old.x - x) ** 2 + (old.s - s) ** 2 < 5)
    )
      return false
    old = { x, s, near }
    let changed = false
    for (const [b, o] of active) {
      if (near && (b.x - x) ** 2 + (b.s - s) ** 2 < 78 ** 2) continue
      for (const mesh of o.children) mesh.geometry.dispose()
      o.removeFromParent()
      switches.get(b)?.(true)
      active.delete(b)
      changed = true
    }
    if (near)
      for (const b of nearby(x, s, 2)) {
        if (active.has(b) || (b.x - x) ** 2 + (b.s - s) ** 2 > 63 ** 2) continue
        switches.get(b)?.(false)
        active.set(b, plant(basin, b))
        changed = true
      }
    return changed
  }
  return {
    plant,
    streamNear,
    bark,
    green,
    connect(district) {
      basin = district.basin
      switches = district.switches
      nearby = around(district.copse)
    },
    dispose() {
      streamNear(0, 0, Infinity)
      green.map.dispose()
      green.dispose()
      bark.dispose()
    },
  }
}

// Planting strips are batched by neighbourhood, not by individual flower.
export function borders(parent, green) {
  const groups = new Map()
  function plant([x, y, s], u, v, width, flower, r, box, frost = false) {
    const k = Math.floor(x / 68) * 1024 + Math.floor(s / 68)
    if (!groups.has(k)) groups.set(k, surface())
    const batch = groups.get(k)
    const grass = box === 'grass'
    const m = Math.ceil(width * (grass ? 14 : box ? 9 : 7))
    const tone = new T.Color(foliage[Math.floor(r(0, foliage.length))])
    if (frost) tone.lerp(new T.Color(0xc9daea), 0.74)
    for (let j = 0; j < m; j++) {
      const d = width * ((j + r()) / m - 0.5)
      const start = new V(x + d * u, y, -s - d * v)
      const h = grass ? r(0.105, 0.319) : box ? r(0.19, 0.43) : r(0.32, 0.94)
      for (let l = 0; l < (grass ? 3 : 5); l++) {
        const bloom = grass ? l === 2 && r() < 0.11 : l === 4 && r() < 0.81
        const c = bloom
          ? new T.Color(flower).multiplyScalar(1.36)
          : tone.clone().multiplyScalar(grass ? r(0.76, 1.55) : r(0.48, 1.29))
        const a = r(0, tau),
          w = h * r(0.59, 1.14),
          id = grass ? 3 : Math.floor(r(0, 3))
        const right = new V(Math.cos(a) * w, 0, Math.sin(a) * w)
        const tip = start
          .clone()
          .add(
            new V(
              -Math.sin(a) * h * 0.53,
              h * r(0.58, 1.05),
              Math.cos(a) * h * 0.53,
            ),
          )
        const base = start.clone()
        if (bloom) base.lerp(tip, 0.7)
        for (let t = 0; t < 4; t++) {
          const side = t % 2,
            up = t >= 2
          const pos = (up ? tip : base)
            .clone()
            .addScaledVector(right, (side - 0.5) * (bloom ? 0.61 : 1))
          const i = batch.vertex(
            pos,
            new V(0.41 * Math.sin(a), 0.89, 0.41 * Math.cos(a)),
            ((id % 2) + side) * 0.5,
            (1 - Math.floor(id / 2) + Number(up)) * 0.5,
            up ? c : c.clone().multiplyScalar(0.31),
          )
          if (t === 3) batch.quad(i - 3, i - 2, i, i - 1)
        }
      }
    }
  }
  return {
    plant,
    finish() {
      for (const g of groups.values()) {
        const mesh = new T.Mesh(g.build(), green)
        mesh.castShadow = mesh.receiveShadow = true
        parent.add(mesh)
      }
      groups.clear()
    },
  }
}
