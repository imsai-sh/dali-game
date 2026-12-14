import * as T from 'three'
import { Parts, matte } from './parts'

// Local +Y is up, -Z is forward. Measurements are metres from the cloud's centre.
const colours = {
  down: 0xfff9ed,
  tip: 0xfffdf7,
  indigo: 0x234588,
  wing: 0xa2cff8,
  gold: 0xffba3d,
  tea: 0x291e24,
}
const { down, tip, indigo, wing, gold, tea } = colours
const tau = 2 * Math.PI
function dyedCotton() {
  const tile = document.createElement('canvas')
  tile.width = 256
  tile.height = 128
  const c = tile.getContext('2d')!
  c.fillStyle = '#254587'
  c.fillRect(0, 0, 256, 128)
  c.fillStyle = '#fff9e6'
  for (const x of [64, 192]) {
    for (let i = 0; i < 4; i++) {
      c.save()
      c.translate(x, 64)
      c.rotate((i * tau) / 4 + Math.PI / 4)
      c.beginPath()
      c.moveTo(0, -5)
      c.bezierCurveTo(-33, -36, -3, -58, 0, -48)
      c.bezierCurveTo(10, -45, 27, -29, 0, -5)
      c.fill()
      c.restore()
    }
    for (const dx of [-56, 56]) {
      c.beginPath()
      c.arc(x + dx, 64, 6, 0, tau)
      c.fill()
    }
  }
  c.fillStyle = '#b7dffa'
  c.fillRect(0, 5, 256, 2)
  c.fillRect(0, 121, 256, 2)
  for (let i = 0; i < 4096; i++) {
    const x = (i * 127) % 256,
      y = (i * 3571 + (i >> 5) * 127) % 128
    c.fillStyle = i % 3 ? '#d5f4ff22' : '#1216311a'
    c.fillRect(x, y, 2, 1)
  }
  const map = new T.CanvasTexture(tile)
  map.wrapS = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({
    map,
    side: T.DoubleSide,
    roughness: 0.94,
  })
}

function bandana(simple: boolean) {
  const n = simple ? 24 : 80,
    rows = simple ? 5 : 12
  const cloth = new T.PlaneGeometry(1, 1, n, rows)
  const { position: p, uv } = cloth.attributes
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i,
        a = (i / n) * tau,
        v = j / rows,
        f = Math.max(0, Math.cos(a))
      const bib = Math.pow(f, 7) * 0.061
      const y =
        0.026 - v * (0.086 + bib) - 0.021 * f + 0.006 * Math.sin(2 * a + 0.8)
      const r =
        Math.sqrt(1 - (y / 0.252) ** 2) * (1 - (y * 0.205) / 0.252) +
        0.049 +
        0.018 * Math.sin(v * Math.PI) +
        0.004 * Math.sin(v * 11)
      p.setXYZ(k, Math.sin(a) * r * 0.265, y, -Math.cos(a) * r * 0.237)
      uv.setXY(k, (i / n) * 6 + 0.25, 1 - v)
    }
  cloth.computeVertexNormals()
  const m = new T.Mesh(
    cloth,
    simple
      ? new T.MeshLambertMaterial({ color: indigo, side: T.DoubleSide })
      : dyedCotton(),
  )
  m.receiveShadow = true
  return m
}

function tuft(parts: Parts) {
  // A bent tapered curl with one broad lobe, like a cloud gathering in the wind.
  const path = new T.CatmullRomCurve3(
    [
      [-0.084, 0.127, 0],
      [-0.126, 0.188, 0.005],
      [-0.078, 0.224, 0.007],
      [0.018, 0.241, 0.01],
      [0.101, 0.266, 0.025],
      [0.109, 0.303, 0.03],
      [0.077, 0.318, 0.027],
      [0.048, 0.302, 0.025],
      [0.055, 0.28, 0.023],
    ].map((q) => new T.Vector3(...q)),
  )
  const g = new T.TubeGeometry(path, 32, 1, 16)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = Math.floor(i / 17) / 32,
      m = path.getPointAt(u)
    const r = (0.078 - 0.048 * u) * Math.min(1, (1 - u) * 6)
    pos.setXYZ(
      i,
      m.x + (pos.getX(i) - m.x) * r,
      m.y + (pos.getY(i) - m.y) * r,
      m.z + (pos.getZ(i) - m.z) * r * 1.36,
    )
  }
  g.computeVertexNormals()
  parts.add(g, tip)
  parts.oval(down, -0.052, 0.225, -0.008, 0.101, 0.071, 0.101, 0.14)
}
function makeWing(simple: boolean) {
  const plumes = new Parts(simple ? 8 : 22)
  const blue = new T.Color(wing),
    milk = new T.Color(0xf1fdff)
  for (let i = 0; i < (simple ? 2 : 3); i++) {
    const g = new T.SphereGeometry(1, simple ? 8 : 24, simple ? 6 : 14)
    const a = 0.67 - 0.46 * i,
      length = 0.139 - i * 0.023
    plumes
      .add(g, wing, (x, y, z, c) => {
        c.copy(blue).lerp(
          milk,
          Math.min(1, Math.max(0, 0.4 + x * 0.43 + y * 0.18)),
        )
        c.multiplyScalar(0.87 + 0.14 * z)
      })
      .scale(length, 0.055 - i * 0.004, 0.038)
      .rotateZ(a)
      .translate(
        0.75 * length * Math.cos(a),
        0.77 * length * Math.sin(a) - i * 0.011,
        -i * 0.016,
      )
    if (!simple)
      plumes.oval(
        0xe1f5ff,
        0.055 + i * 0.003,
        0.023 - i * 0.032,
        0.023 - i * 0.012,
        0.066 - i * 0.007,
        0.027,
        0.022,
        a,
      )
  }
  const m = matte()
  m.emissive.setHex(0x335e87)
  m.emissiveIntensity = 0.26
  return plumes.bake(m)
}
function ribbon(index: number) {
  const g = new T.PlaneGeometry(1, 1, 6, 12)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 7) / 12,
      x = (i % 7) / 6 - 0.5
    const v =
      t * (index ? 0.134 : 0.167) - Math.pow(t, 6) * (0.5 - Math.abs(x)) * 0.033
    p.setXYZ(
      i,
      x * (0.027 + 0.052 * t) + Math.sin(4 * t) * 0.013,
      -v,
      0.072 * t + 0.02 * Math.sin(t * 6) + 0.008 * Math.cos(6 * x),
    )
  }
  g.computeVertexNormals()
  return new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      color: index ? 0x335ca5 : indigo,
      roughness: 0.93,
      side: T.DoubleSide,
    }),
  )
}

function build(simple: boolean) {
  const root = new T.Group()
  const plush = matte(),
    parts = new Parts(simple ? 9 : 20)
  plush.emissive.setHex(0x493b42)
  plush.emissiveIntensity = 0.26
  // View-dependent soft fibres. No time-varying noise or strands at pixel scale.
  if (!simple)
    plush.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float fuzz=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.7);
      outgoingLight+=vec3(.42,.36,.31)*fuzz;
      #include <opaque_fragment>`,
      )
    }
  const g = new T.SphereGeometry(1, simple ? 14 : 56, simple ? 10 : 40)
  const p = g.attributes.position
  const lower = new T.Color(0xe0d5d8),
    peach = new T.Color(0xf4ba89)
  parts.add(g, down, (x, y, z, c) => {
    c.lerp(lower, Math.max(0, -y) * 0.74)
    if (z < -0.3)
      c.lerp(
        peach,
        0.6 *
          Math.exp(-((Math.abs(x) - 0.54) ** 2 * 82 + (y - 0.16) ** 2 * 105)),
      )
    const contact = Math.exp(-((y + 0.12) ** 2) * 115)
    c.multiplyScalar(1 - 0.17 * contact)
  })
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    p.setXYZ(
      i,
      p.getX(i) * 0.265 * (1 - y * 0.205),
      y * 0.252,
      p.getZ(i) * 0.237 * (1 - y * 0.205),
    )
  }
  g.computeVertexNormals()
  if (!simple) tuft(parts)
  else parts.oval(tip, 0.035, 0.232, 0, 0.09, 0.06, 0.085, 0.24)
  for (const s of [-1, 1]) {
    parts.oval(down, s * 0.268, -0.092, 0, 0.037, 0.073, 0.046, s * 0.52)
    parts.oval(down, s * 0.089, -0.245, 0.008, 0.052, 0.063, 0.065)
  }
  root.add(parts.bake(plush), bandana(simple))
  if (!simple) {
    const face = new Parts(18)
    for (const s of [-1, 1]) {
      face.oval(tea, s * 0.086, 0.071, -0.207, 0.018, 0.023, 0.013)
      face.oval(0xfffbed, s * 0.086 - 0.004, 0.08, -0.22, 0.005)
    }
    face.cord(
      0x553632,
      [
        [-0.021, 0.054, -0.224],
        [0, 0.046, -0.227],
        [0.021, 0.054, -0.224],
      ],
      0.0035,
    )
    const eyes = face.bake(
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.26 }),
    )
    root.add(eyes)
  }
  const left = makeWing(simple),
    right = left.clone()
  left.name = 'left'
  right.name = 'right'
  for (const [i, o] of [left, right].entries()) {
    o.scale.x = i ? 1 : -1
    o.position.set(o.scale.x * 0.163, 0.055, 0.16)
    root.add(o)
  }
  const knot = new Parts(simple ? 8 : 18)
  knot.oval(indigo, 0.092, -0.012, 0.236, 0.051, 0.043, 0.036, 0.43)
  knot.oval(0x587ec2, 0.09, -0.01, 0.254, 0.02, 0.04, 0.021, 0.43)
  root.add(knot.bake(matte()))
  const bell = new Parts(simple ? 8 : 24)
  bell.oval(gold, 0, -0.05, 0, 0.039)
  if (!simple) {
    bell.add(
      new T.TorusGeometry(0.038, 0.0038, 7, 36)
        .rotateX(Math.PI / 2)
        .translate(0, -0.049, 0),
      0xffcf65,
    )
    bell.add(new T.TorusGeometry(0.012, 0.004, 6, 16), gold)
    bell.oval(0x45281c, 0, -0.061, 0.037, 0.007)
    bell.cord(
      0x563220,
      [
        [0, -0.061, 0.037],
        [0, -0.08, 0.026],
        [0, -0.089, 0],
      ],
      0.0026,
    )
    for (let i = 0; i < 2; i++) {
      const tail = ribbon(i)
      tail.name = 'tail' + i
      tail.position.set(0.102, -0.016, 0.236 - i * 0.01)
      root.add(tail)
    }
  }
  const chime = bell.bake(
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.34,
      roughness: 0.31,
      emissive: 0x6b3907,
      emissiveIntensity: 0.5,
    }),
  )
  chime.position.set(0.086, -0.031, 0.27)
  chime.name = 'bell'
  root.add(chime)
  return root
}

const templates = new Map<boolean, T.Group>()
export function cloud(simple: boolean) {
  if (!templates.has(simple)) templates.set(simple, build(simple))
  const body = templates.get(simple)!.clone()
  const left = body.getObjectByName('left')!,
    right = body.getObjectByName('right')!,
    bell = body.getObjectByName('bell')!
  const tails = simple
    ? []
    : [body.getObjectByName('tail0')!, body.getObjectByName('tail1')!]
  let phase = 0,
    time = 0
  return {
    body,
    update(dt: number, speed: number, bank: number, climb: number) {
      time += dt
      const wind = Math.min(1, speed / 9)
      phase += dt * (3.6 + wind * 3 + Math.abs(climb) * 5)
      const wave = Math.sin(phase)
      body.position.y = 0.474 + 0.021 * Math.sin(time * 2.47) + 0.006 * wave
      body.rotation.set(
        -wind * 0.24 + climb * 0.09 + 0.021 * Math.cos(phase),
        0,
        -bank + 0.021 * Math.sin(time * 1.78),
        'YXZ',
      )
      left.rotation.z = -0.1 + wind * 0.35 - wave * (0.13 + wind * 0.17)
      right.rotation.z = -left.rotation.z
      bell.rotation.z = 0.21 * Math.sin(phase - 0.8) - bank * 1.3
      tails.forEach((o, i) => {
        o.rotation.z = 0.31 + i * 0.56 + Math.sin(phase - i) * 0.07
        o.rotation.x = -wind * 0.61 + 0.105 * Math.sin(phase - 0.3 * i)
      })
    },
  }
}
