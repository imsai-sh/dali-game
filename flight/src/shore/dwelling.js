import { character } from './style'
// Architecture is defined in residences.ts in local metres. This painter
// adds surfaces and small ornaments without mutating the physical plan.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { stream } from './route'
import { printLandscape } from './panorama'

const dark = 0x51322b,
  umber = 0x754432,
  honey = 0xab6740,
  pine = 0xca9057,
  porcelain = 0xfef4d4,
  indigo = 0x315069,
  brass = 0xd69e48,
  charcoal = 0x2a2932
const sides = [-1, 1]
const palettes = [
  [0x396779, 0x92b6b0, 0xf2b55e, 0xf7ecda],
  [0x4d7055, 0xbac698, 0xdf8151, 0xffecd6],
  [0x945244, 0xe6ac79, 0x468690, 0xffefd8],
  [0x455077, 0x8796b3, 0xde8b52, 0xf9efd9],
]
const foliage = [0x2e6850, 0x648e46, 0x91af53, 0x498652, 0xb1bb60]

function paintMaterial(noise, site, surfaces) {
  const m = new T.MeshLambertMaterial()
  m.customProgramCacheKey = () => 'painted-timber'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.masonry = { value: surfaces.masonry }
    shader.uniforms.envelope = {
      value: new T.Vector4(
        site.width / 2,
        site.depth / 2,
        site.rise,
        site.floor,
      ),
    }
    shader.vertexShader =
      'varying vec3 metre; varying vec3 piece;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      metre=(instanceMatrix*vec4(transformed,1.)).xyz;
      piece=position;
      `,
      )
    shader.fragmentShader =
      'uniform sampler2D masonry; uniform vec4 envelope;\n' +
      'varying vec3 metre; varying vec3 piece;\n' +
      noise +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 tint=diffuseColor.rgb;
      float lit=clamp(reflectedLight.directDiffuse.r/max(tint.r,.005),0.,1.);
      vec2 paper=metre.xz+metre.y*vec2(.52,1.14);
      vec2 grain=paper*vec2(4.,34.);
      grain.y+=1.95*n2(paper*3.2);
      float closeup=1.-smoothstep(.012,.058,length(fwidth(paper)));
      float wood=smoothstep(1.19,1.85,tint.r/max(.003,tint.g))*(1.-smoothstep(.76,.93,tint.g));
      float fibres=(n2(grain)-.5)*closeup;
      float brush=(fbm(paper*2.48)-.5)*.23+(n2(paper*79.)-.5)*.062*closeup;
      vec3 N=inverseTransformDirection(normal,viewMatrix);
      vec3 bounce=vec3(.60,.541,.52)*(.805+.19*N.y);
      float slab=mod(metre.y-envelope.w+.036,envelope.z);
      float side=max(0.,envelope.x-abs(metre.x)-.13);
      float glass=max(0.,envelope.y-abs(metre.z)-.1);
      float corners=min(min(side,glass),min(slab,envelope.z-slab));
      float contact=mix(.74,1.,smoothstep(.0,.38,corners));
      float daylight=exp(-glass*.83)*smoothstep(.0,.85,side);
      float pool=length(vec2(side-1.71,abs(metre.z)-envelope.y*.51));
      float lamp=exp(-pool*.98)*smoothstep(.58,2.7,slab);
      bounce+=vec3(.18,.209,.26)*daylight+vec3(.7,.37,.12)*lamp;
      float occlusion=mix(.87,1.,smoothstep(.0,.52,min(side,glass)));
      bounce*=mix(occlusion,contact,1.-abs(N.y));
      vec3 cool=tint*bounce+vec3(.012,.016,.023);
      vec3 warm=tint*vec3(1.,.89,.764)*(.95+.42*lit);
      outgoingLight=mix(cool,warm,smoothstep(.025,.38,lit))*(1.+brush+.21*wood*fibres);
      vec2 surf=vec2(metre.x+metre.z,metre.y);
      vec3 finish=texture2D(masonry,mix(surf,metre.xz,abs(N.y))*.34).rgb-.5;
      float weather=1.-smoothstep(.4,1.8,metre.y);
      float exposed=smoothstep(-.06,.022,max(abs(metre.x)-envelope.x,abs(metre.z)-envelope.y));
      outgoingLight*=clamp(1.+mix(.63*finish.r,1.04*finish.b,wood)+.31*finish.g,.56,1.38);
      outgoingLight*=1.-.33*weather*exposed;
      // Tinted paper lamp shades. Smooth bands stay fixed as the eye moves.
      if(tint.r>.985&&tint.g>.51&&tint.g<.80&&tint.b<.39)
        outgoingLight=vec3(1.6,.86,.285)*(.92+.11*N.y+.07*cos(piece.y*59.));
      #include <opaque_fragment>
      `,
      )
  }
  return m
}

export function dwellings(parent, physics, switches, tex, noise, surfaces) {
  const unit = new T.BoxGeometry(),
    soft = new RoundedBoxGeometry(1, 1, 1, 1, 0.135),
    cyl = new T.CylinderGeometry(0.5, 0.5, 1, 12),
    pot = new T.CylinderGeometry(0.5, 0.34, 1, 11),
    leaf = new T.SphereGeometry(0.5, 7, 5),
    paper = new T.PlaneGeometry()
  const wash = new T.MeshBasicMaterial({
    color: 0xbde0e8,
    opacity: 0.105,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  wash.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'varying vec3 sight;varying vec3 axis;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      sight=mvPosition.xyz; axis=normalMatrix*vec3(0.,0.,1.);
    `,
      )
    sh.fragmentShader =
      'varying vec3 sight;varying vec3 axis;\n' +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 n=normalize(axis);
      vec3 R=inverseTransformDirection(reflect(normalize(sight),n),viewMatrix);
      float edge=pow(1.-abs(dot(normalize(sight),n)),3.);
      float sky=smoothstep(.05,.22,R.y+.037*sin(R.x*31.)+.07*sin(R.z*14.));
      outgoingLight=mix(vec3(.046,.084,.108),vec3(.48,.646,.717),sky);
      diffuseColor.a=.16+.47*edge+.09*sky;
      #include <opaque_fragment>
    `,
      )
  }
  const shade = new T.MeshBasicMaterial({
    map: tex(96, 96, (c) => {
      const g = c.createRadialGradient(48, 48, 3, 48, 48, 48)
      g.addColorStop(0, 'rgba(43,21,12,.62)')
      g.addColorStop(0.6, 'rgba(51,29,20,.38)')
      g.addColorStop(1, 'rgba(53,28,18,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 96, 96)
    }),
    transparent: true,
    depthWrite: false,
  })
  const prints = [0, 1, 2].map(
    (i) =>
      new T.MeshBasicMaterial({
        map: tex(512, 320, (c, w, h) => printLandscape(c, w, h, i)),
      }),
  )
  const plaques = new Map()
  function plaque(name) {
    if (!plaques.has(name))
      plaques.set(
        name,
        new T.MeshBasicMaterial({
          map: tex(512, 140, (c, w, h) => {
            c.fillStyle = '#34373c'
            c.fillRect(0, 0, w, h)
            c.strokeStyle = '#dfb879'
            c.lineWidth = 3
            c.strokeRect(8, 8, w - 16, h - 16)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffdfa6'
            const size = Math.min(88, 420 / name.length)
            c.font = 'bold ' + size + 'px "Songti SC","Noto Serif SC",serif'
            c.fillText(name, w * 0.5, h * 0.53)
            c.fillStyle = '#c15033'
            c.fillRect(467, 82, 18, 21)
          }),
        }),
      )
    return plaques.get(name)
  }
  const live = new Map()
  function create(plan, closed) {
    const { site: h } = plan
    const timber = paintMaterial(noise, h, surfaces)
    const style = character(h.seed, false, h.lakeside, h.finish)
    const dark = style.beam,
      umber = style.trim,
      wall = style.lime
    const {
      depth: D,
      width: W,
      axis: A,
      half: H,
      entry: E,
      start,
      end,
      floors,
      floor,
      rise,
      seed,
    } = h
    const B = W / 2,
      run = end - start,
      random = stream(1 + (seed % 2147483646)),
      pick = (a) => a[Math.floor(random() * a.length)]
    const [deep, light, accent] = palettes[seed % palettes.length]
    const planks = [0xb97a4b, 0xba7950, 0xc18350, 0xbf804d, 0xc68a55, 0xcb905b]
    const root = new T.Group(),
      batches = new Map()
    root.position.set(h.x, 0, -h.s)
    root.rotation.y = -h.yaw
    const obj = new T.Object3D(),
      colour = new T.Color()
    function add(
      g,
      u,
      y,
      v,
      w,
      height,
      d,
      color,
      rx = 0,
      ry = 0,
      rz = 0,
      m = timber,
      id = g,
    ) {
      if (w <= 0 || height <= 0 || d <= 0) return
      obj.position.set(u, y, D * 0.5 - v)
      obj.rotation.set(rx, ry, rz, 'YXZ')
      obj.scale.set(w, height, d)
      obj.updateMatrix()
      let list = batches.get(id)
      if (!list) batches.set(id, (list = { g, m, matrix: [], colors: [] }))
      list.matrix.push(...obj.matrix.elements)
      colour.set(color)
      list.colors.push(colour.r, colour.g, colour.b)
    }
    const box = (...a) => add(unit, ...a),
      pad = (...a) => add(soft, ...a),
      round = (...a) => add(cyl, ...a),
      bud = (...a) => add(leaf, ...a)
    const picture = (u, y, v, w, d, ry, m, rx = 0) =>
      add(paper, u, y, v, w, d, 1, 0xffffff, rx, ry, 0, m, m)
    const shadow = (u, y, v, w, d) =>
      picture(u, y + 0.026, v, w, d, 0, shade, -Math.PI / 2)
    function sprig(u, y, v, r, flower = false) {
      add(
        pot,
        u,
        y + r * 0.39,
        v,
        r,
        r * 0.78,
        r,
        pick([0xa55037, 0xcb774a, indigo, porcelain]),
      )
      round(u, y + r * 0.76, v, r * 1.05, r * 0.14, r * 1.05, porcelain)
      round(u, y + r * 0.835, v, r * 0.91, 0.02, r * 0.91, dark)
      for (let t = 0; t < 11; t++) {
        const a = t * 2.4,
          dx = Math.sin(a),
          z = Math.cos(a),
          len = random(0.67, 1.24)
        bud(
          u + dx * r * 0.39,
          y + r * (1.03 + len * 0.24),
          v + z * r * 0.39,
          r * 0.4,
          r * len,
          r * 0.193,
          pick(foliage),
          0,
          Math.PI / 2 - a,
          -0.93,
        )
        if (flower && t % 2 === 0) {
          const b = u + dx * r * 0.58,
            c = v + z * r * 0.58,
            top = y + r * random(1.46, 2)
          bud(
            b,
            top,
            c,
            r * 0.43,
            r * 0.32,
            r * 0.45,
            pick([0xff9a8e, 0xffdf89, 0xffcdcc, 0xe94c63]),
          )
          bud(b, top + 0.12 * r, c, r * 0.21, r * 0.135, r * 0.19, brass)
        }
      }
    }
    function pendant(u, top, v, drop, r, out = false) {
      const y = top - drop - r * 0.61
      round(u, top - drop * 0.5, v, 0.019, drop, 0.019, umber)
      bud(u, y, v, r, r * 1.22, r, out ? 0xff9259 : 0xffd782)
      for (const i of sides)
        round(u, y + i * r * 0.56, v, r * 0.46, r * 0.105, r * 0.46, dark)
      if (out) {
        for (let j = -2; j <= 2; j++) {
          const d = Math.sqrt(1 - (j * 0.275) ** 2) * r * 1.01
          round(u, y + j * r * 0.167, v, d, 0.012, d, 0xffbd71)
        }
        round(u, y - r * 0.84, v, 0.028, r * 0.5, 0.028, 0xab392e)
        round(u, y - r * 1.07, v, 0.049, r * 0.21, 0.049, brass)
      }
    }
    function scroll(u, y, v, w, sign) {
      box(u, y, v, 0.054, w * 0.69, w, dark)
      box(u - sign * 0.029, y, v, 0.016, w * 0.635, w * 0.945, porcelain)
      picture(
        u - sign * 0.04,
        y,
        v,
        w * 0.85,
        w * 0.53,
        (-sign * Math.PI) / 2,
        prints[(seed + Math.floor(y / rise) + (sign > 0 ? 1 : 0)) % 3],
      )
    }
    function carpet(u, y, v, w, d) {
      box(u, y + 0.011, v, w, 0.016, d, deep)
      for (const i of sides) {
        for (const k of [0.045, 0.098])
          box(
            u + i * (w / 2 - k),
            y + 0.021,
            v,
            0.017,
            0.008,
            d - 0.064,
            porcelain,
          )
        for (const k of [0.06, 0.14])
          box(u, y + 0.0215, v + i * (d / 2 - k), w - 0.11, 0.008, 0.021, light)
        for (let x = -w * 0.4; x < w * 0.41; x += 0.2)
          box(
            u + x,
            y + 0.023,
            v + i * (d / 2 - 0.22),
            0.067,
            0.006,
            0.067,
            accent,
            0,
            0.785,
          )
      }
    }
    function books(u, y, v, w, d, along) {
      const n = Math.floor((along ? w : d) / 0.094) - 1
      for (let j = 0; j < n; j++) {
        const dx = (j - (n - 1) * 0.5) * 0.094,
          h = random(0.17, 0.295)
        const c = pick([
          accent,
          light,
          porcelain,
          0x994c41,
          indigo,
          0x7d876a,
          0xeee1ad,
          0x598c83,
        ])
        box(
          u + (along ? dx : 0),
          y + h / 2,
          v + (along ? 0 : dx),
          along ? 0.084 : w * 0.8,
          h,
          along ? d * 0.78 : 0.084,
          c,
        )
      }
    }
    function tea(u, y, v, r) {
      round(u, y + 0.016, v, r, 0.03, r, honey)
      round(u, y + 0.038, v, r * 0.94, 0.014, r * 0.94, dark)
      bud(u, y + 0.12, v, r * 0.43, 0.16, r * 0.43, indigo)
      round(u, y + 0.193, v, 0.112, 0.025, 0.112, porcelain)
      bud(u, y + 0.214, v, 0.047, 0.037, 0.047, brass)
      for (const side of sides) {
        add(
          pot,
          u,
          y + 0.082,
          v + side * r * 0.355,
          0.089,
          0.071,
          0.089,
          porcelain,
        )
        round(u, y + 0.119, v + side * r * 0.355, 0.073, 0.006, 0.073, 0x93472f)
      }
    }
    // Window frames, shadowed reveals and reflected blue glass face the
    // same way from every road bearing. Daylight passes through the panes.
    for (const p of plan.parts) {
      const { u, v, y, w, h: height, d, turn: t, kind } = p
      if (kind === 'glass') {
        const sign = v < D * 0.5 ? -1 : 1
        picture(u, y + height / 2, v, w, height, 0, wash)
        for (const i of sides) {
          box(
            u + (i * w) / 2,
            y + height / 2,
            v,
            0.112,
            height + 0.12,
            0.244,
            umber,
          )
          box(u, y + (i > 0 ? height : 0), v, w + 0.25, 0.101, 0.35, dark)
          box(u, y + (i > 0 ? height - 0.09 : 0.085), v, w, 0.035, 0.09, honey)
        }
        const n = Math.max(2, Math.min(Math.round(w / 0.32), style.bars))
        for (let j = 1; j < n; j++)
          box(
            u - w / 2 + (j * w) / n,
            y + height * 0.5,
            v,
            0.039,
            height,
            0.106,
            umber,
          )
        for (const j of style.family === 1 ? [1.13] : [0.29, 1.13])
          box(u, y + j, v, w, 0.041, 0.11, umber)
        for (let j = 0; j < n; j++) {
          box(
            u - w / 2 + ((j + 0.5) * w) / n,
            y + 1.26,
            v,
            0.02,
            0.26,
            0.068,
            umber,
          )
        }
        box(u, y - 0.092, v + sign * 0.04, w + 0.39, 0.092, 0.355, 0x525569)
        for (const i of sides) {
          const x = u + i * (w * 0.5 - 0.079)
          for (let j = 0; j < 3; j++)
            box(
              x - i * j * 0.046,
              y + 0.74,
              v - sign * (0.14 + 0.038 * (j % 2)),
              0.068,
              1.45,
              0.063,
              j === 1 ? light : deep,
            )
          box(
            x - i * 0.046,
            y + 0.59,
            v - sign * 0.181,
            0.187,
            0.056,
            0.087,
            brass,
          )
        }
        continue
      }
      if (
        kind === 'plaster' ||
        kind === 'partition' ||
        kind === 'lintel' ||
        kind === 'ceiling'
      ) {
        box(
          u,
          y + height * 0.5,
          v,
          w,
          height,
          d,
          kind === 'lintel' ? dark : kind === 'ceiling' ? 0xe5c7a1 : wall,
        )
        if (kind === 'partition') {
          box(u, y + 0.114, v, w, 0.222, d + 0.033, umber)
          box(u, y + 2.284, v, w, 0.09, d + 0.041, honey)
          for (const i of sides)
            box(
              u + (i * w) / 2,
              y + height / 2,
              v,
              0.099,
              height,
              d + 0.056,
              dark,
            )
        }
        continue
      }
      if (kind === 'floor') {
        box(u, y + height * 0.5, v, w, height, d, pine)
        const n = Math.ceil(d / 0.255)
        for (let j = 0; j < n; j++) {
          const z = v + d * ((j + 0.5) / n - 0.5)
          box(u, y + height - 0.002, z, w, 0.013, d / n - 0.005, pick(planks))
          if (w > 3.5)
            box(
              u + random(-0.3, 0.3) * w,
              y + height + 0.005,
              z,
              0.009,
              0.001,
              d / n - 0.004,
              honey,
            )
        }
        continue
      }
      if (kind === 'rail') {
        if (w > d) {
          box(u, y + 0.94, v, w, 0.085, 0.114, honey)
          for (let i = -4; i <= 4; i++)
            box(u + (i * w) / 9, y + 0.46, v, 0.049, 0.93, 0.05, dark)
        } else if (height < 1.5) {
          for (const k of [0.163, 0.932])
            box(u, y + k, v, 0.102, 0.081, d, honey)
          for (let j = 0; j <= 18; j++)
            box(
              u,
              y + 0.47,
              v - d / 2 + (d * j) / 18,
              0.052,
              0.94,
              0.052,
              umber,
            )
        }
        continue
      }
      shadow(u, y, v, w * 1.56 + 0.36, d * 1.38 + 0.37)
      // Solid furniture parts share the width, depth and orientation of
      // their collision proxy. Small items have no extra colliders.
      const side = u + (t * w) / 2,
        front = u - (t * w) / 2
      const legs = (ht, c = dark) => {
        for (const i of sides)
          for (const j of sides)
            box(
              u + i * (w / 2 - 0.093),
              y + ht / 2,
              v + j * (d / 2 - 0.092),
              0.075,
              ht,
              0.075,
              c,
            )
      }
      if (kind === 'sofa' || kind === 'bench') {
        const fabric = kind === 'sofa' ? light : deep
        legs(0.24)
        box(u, y + 0.244, v, w, 0.159, d, umber)
        pad(u, y + 0.389, v, w - 0.025, 0.19, d - 0.06, fabric)
        pad(
          side - t * 0.107,
          y + 0.633,
          v,
          0.219,
          0.637,
          d - 0.06,
          fabric,
          0,
          0,
          -t * 0.113,
        )
        for (const i of sides) {
          box(u, y + 0.463, v + i * (d * 0.5 - 0.055), w, 0.294, 0.1, honey)
          pad(
            u + t * 0.107,
            y + 0.656,
            v + i * (d * 0.31),
            0.237,
            0.431,
            0.448,
            i > 0 ? accent : porcelain,
            i * 0.17,
            0,
            -t * 0.26,
          )
        }
        scroll(t * (B - 0.2), y + 1.74, v, Math.min(1.73, d * 0.81), t)
        if (d > 2.12) carpet(front - t * 0.56, y, v, 1.56, d + 0.23)
      } else if (kind === 'tea' || kind === 'table' || kind === 'desk') {
        legs(height - 0.062)
        box(u, y + height - 0.131, v, w - 0.065, 0.136, d - 0.075, umber)
        box(u, y + height - 0.026, v, w, 0.052, d, honey)
        if (kind === 'tea' || kind === 'table') {
          tea(u, y + height, v, Math.min(w * 0.94, 0.46))
          if (kind === 'table') sprig(u, y + height, v + 0.52, 0.193, true)
        } else {
          box(u, y + height + 0.014, v, 0.47, 0.024, 0.32, porcelain)
          for (let j = 0; j < 3; j++)
            box(
              u,
              y + height + 0.034 + j * 0.059,
              v - 0.58,
              0.28,
              0.05,
              0.35,
              [accent, deep, light][j],
              0,
              0.12 * j,
            )
          round(u, y + height + 0.232, v + 0.58, 0.031, 0.462, 0.031, brass)
          add(
            pot,
            u,
            y + height + 0.49,
            v + 0.58,
            0.31,
            0.211,
            0.31,
            0xffd782,
            Math.PI,
          )
          scroll(t * (B - 0.2), y + 1.756, v, 1.53, t)
        }
      } else if (kind === 'single') {
        legs(0.22)
        box(u, y + 0.212, v, w, 0.16, d, umber)
        box(u, y + 0.436, v + d / 2 - 0.04, w, 0.806, 0.086, honey)
        pad(u, y + 0.347, v, w - 0.047, 0.214, d - 0.05, porcelain)
        pad(u, y + 0.47, v - 0.226, w + 0.015, 0.214, d * 0.728, light)
        pad(u, y + 0.523, v + 0.65, w * 0.792, 0.173, 0.396, porcelain)
        box(u, y + 0.579, v - 0.643, w, 0.03, 0.294, deep)
        scroll(t * (B - 0.2), y + 1.66, v, 1.42, t)
      } else if (kind === 'bed') {
        legs(0.21)
        box(u, y + 0.227, v, w, 0.157, d, umber)
        box(side - t * 0.052, y + 0.495, v, 0.121, 0.97, d + 0.11, honey)
        pad(u, y + 0.384, v, w - 0.068, 0.214, d - 0.044, porcelain)
        pad(u - t * w * 0.119, y + 0.482, v, w * 0.721, 0.216, d + 0.021, light)
        pad(front + t * 0.38, y + 0.585, v, 0.381, 0.038, d + 0.031, deep)
        for (const i of sides) {
          pad(
            side - t * 0.327,
            y + 0.543,
            v + i * d * 0.235,
            0.396,
            0.179,
            d * 0.413,
            0xfff3da,
          )
          box(
            front + t * (0.38 + i * 0.139),
            y + 0.605,
            v,
            0.023,
            0.012,
            d - 0.034,
            0xf2c486,
          )
        }
        scroll(t * (B - 0.2), y + 1.78, v, 1.33, t)
        carpet(front, y, v, 1.25, d + 0.45)
      } else if (kind === 'nightstand') {
        legs(0.14)
        box(u, y + 0.328, v, w - 0.04, 0.421, d - 0.036, umber)
        box(u, y + 0.545, v, w, 0.07, d, honey)
        for (const k of [0.236, 0.425]) {
          box(front, y + k, v, 0.03, 0.156, d - 0.066, pine)
          bud(front - t * 0.025, y + k, v, 0.046, 0.046, 0.046, brass)
        }
        if (v > D * 0.26) sprig(u, y + 0.587, v, 0.221, true)
        else {
          bud(u, y + 0.694, v, 0.217, 0.235, 0.217, deep)
          round(u, y + 0.797, v, 0.032, 0.274, 0.032, brass)
          add(pot, u, y + 0.982, v, 0.34, 0.26, 0.34, 0xffd782, Math.PI)
          round(u, y + 0.852, v, 0.35, 0.028, 0.35, brass)
        }
      } else if (kind === 'shelf' || kind === 'cabinet') {
        const rows = height > 1.5 ? 5 : 3
        box(
          u + (t ? t * w * 0.427 : 0),
          y + height * 0.5,
          v,
          t ? 0.051 : w,
          height,
          t ? d : 0.052,
          dark,
        )
        for (const i of sides)
          box(
            u + (t ? 0 : i * (w / 2 - 0.028)),
            y + height / 2,
            v + (t ? i * (d / 2 - 0.028) : 0),
            t ? w : 0.056,
            height,
            t ? 0.056 : d,
            umber,
          )
        for (let j = 0; j <= rows; j++) {
          const dy = y + 0.055 + ((height - 0.085) * j) / rows
          box(u, dy, v, w, 0.055, d, honey)
          if (j === rows) break
          if (j % 3 === 2) {
            bud(u, dy + 0.155, v, 0.23, 0.26, 0.23, indigo)
            round(u, dy + 0.283, v, 0.132, 0.095, 0.132, porcelain)
          } else books(u, dy + 0.032, v, w, d, !t)
        }
        if (!t) {
          sprig(u + 0.39, y + height, v, 0.225, true)
          for (let n = 0; n < 3; n++)
            box(
              u - 0.265,
              y + height + 0.034 + n * 0.056,
              v,
              0.398,
              0.049,
              0.234,
              [light, deep, porcelain][n],
              0,
              n * 0.095,
            )
        }
        if (kind === 'cabinet') sprig(u, y + height, v, 0.265, true)
      } else if (kind === 'kitchen' || kind === 'bath') {
        const cooking = kind === 'kitchen'
        box(
          u,
          y + height * 0.476,
          v,
          w - 0.031,
          height * 0.95,
          d - 0.012,
          cooking ? umber : deep,
        )
        const panels = cooking ? 4 : 3
        for (let k = 0; k < panels; k++) {
          const z = v + d * ((k + 0.5) / panels - 0.5)
          box(
            front,
            y + height * 0.51,
            z,
            0.028,
            height * 0.82,
            d / panels - 0.02,
            cooking ? honey : light,
          )
          box(
            front - t * 0.028,
            y + height * 0.77,
            z,
            0.044,
            0.032,
            0.172,
            brass,
          )
        }
        box(u, y + height - 0.044, v, w + 0.04, 0.088, d + 0.014, porcelain)
        const z = v + (cooking ? 0.49 : 0)
        pad(u, y + height + 0.014, z, 0.49, 0.055, 0.582, 0x8ca0a7)
        pad(u, y + height + 0.046, z, 0.401, 0.024, 0.491, 0x415765)
        round(
          u + t * 0.301,
          y + height + 0.18,
          z,
          0.041,
          0.355,
          0.041,
          0x9ba3a1,
        )
        box(u + t * 0.207, y + height + 0.34, z, 0.235, 0.038, 0.041, 0xb6bdbd)
        if (cooking) {
          box(u, y + height + 0.023, v - 0.61, 0.55, 0.045, 0.68, charcoal)
          round(u, y + height + 0.153, v - 0.61, 0.355, 0.216, 0.355, 0xbd5130)
          round(u, y + height + 0.264, v - 0.61, 0.376, 0.032, 0.376, dark)
          round(u, y + height + 0.298, v - 0.61, 0.085, 0.044, 0.085, brass)
          box(side - t * 0.218, y + 2.163, v, 0.413, 0.538, d, deep)
          for (let j = 0; j < 4; j++)
            box(
              side - t * 0.438,
              y + 2.17,
              v + d * ((j + 0.5) / 4 - 0.5),
              0.041,
              0.49,
              d / 4 - 0.021,
              light,
            )
        } else {
          box(t * (B - 0.2), y + 1.69, v, 0.086, 1.053, 0.85, umber)
          box(t * (B - 0.251), y + 1.69, v, 0.026, 0.966, 0.76, 0xaccad2)
          sprig(u, y + height, v + 0.608, 0.21)
        }
      } else if (kind === 'plant') sprig(u, y, v, 0.44, true)
    }
    for (const y of plan.stairs) {
      const n = Math.ceil(rise / 0.176),
        len = Math.hypot(rise, run),
        angle = Math.atan2(rise, run)
      for (let j = 0; j < n; j++) {
        const z = start + ((j + 0.5) * run) / n,
          b = y + ((j + 0.5) * rise) / n
        box(A, b - 0.065, z, H * 2, 0.166, run / n + 0.004, umber)
        box(A, b + 0.017, z, H * 2, 0.049, run / n + 0.024, pick(planks))
        box(A, b - 0.012, z - run / (2 * n), H * 2, 0.041, 0.027, dark)
      }
      for (const i of sides) {
        const u = A + i * (H + 0.04)
        for (const k of [-0.055, 0.935])
          box(
            u,
            y + rise / 2 + k,
            start + run / 2,
            0.119,
            k < 0 ? 0.2 : 0.091,
            len + 0.076,
            k < 0 ? dark : honey,
            angle,
          )
        for (let j = 0; j <= n; j++) {
          const z = start + (j * run) / n,
            b = y + (rise * j) / n,
            post = j === 0 || j === n
          box(
            u,
            b + 0.47,
            z,
            post ? 0.125 : 0.05,
            post ? 1.102 : 0.943,
            post ? 0.125 : 0.049,
            umber,
          )
          if (post) box(u, b + 1.03, z, 0.151, 0.061, 0.151, brass)
        }
      }
    }
    for (let level = 0; level < floors; level++) {
      const y = floor + level * rise,
        top = y + rise - 0.189
      for (const sign of sides) {
        const x = sign * (B - 0.131)
        box(x, y + 0.106, D / 2, 0.148, 0.209, D, umber)
        box(x, top - 0.026, D / 2, 0.257, 0.183, D, dark)
        for (const z of [0.07, D - 0.07]) {
          box(x, y + rise / 2, z, 0.284, rise, 0.271, dark)
          box(x, top - 0.159, z, 0.387, 0.112, 0.367, honey)
        }
        const z = sign === 1 ? D - 0.08 : 0.08
        box(0, top, z, W + 0.22, 0.216, 0.38, dark)
        box(0, top - 0.119, z, W + 0.1, 0.042, 0.323, pine)
        if (level || sign === 1) box(0, y + 0.096, z, W, 0.19, 0.195, umber)
        if (floors > 1) {
          const u = A + sign * (H + 0.043)
          for (const z of [start, end])
            box(u, y + rise / 2, z, 0.131, rise, 0.133, dark)
          box(u, top, (start + end) / 2, 0.155, 0.141, run + 0.13, umber)
        }
      }
      for (let z = 0.57; z < D - 0.34; z += 1.02) {
        for (const i of sides) {
          const l = i < 0 ? -B : A + H,
            r = i < 0 ? A - H : B
          box((l + r) / 2, top, z, r - l, 0.11, 0.108, honey)
        }
      }
    }
    for (const room of plan.rooms) {
      const { level, front, back, left, right } = room
      if (right - left < 2.1) continue
      const u = (left + right) / 2 + (left > 0 ? 0.18 : -0.18)
      const y = floor + (1 + level) * rise - 0.189
      pendant(
        u,
        y,
        (front + back) / 2,
        Math.max(0.096, Math.min(0.58, rise - 2.78)),
        0.37,
      )
    }
    // A framed woven runner at the landing makes the top of a flight
    // legible even when the player arrives facing a solid pier.
    for (let n = 1; n < floors; n++) {
      const y = floor + n * rise
      const gap = plan.windows
        .filter((p) => p.v > D - 0.25 && Math.abs(p.y - y - 0.81) < 0.1)
        .reduce(
          (a, p) => Math.min(a, Math.abs(p.u - A) - p.w / 2),
          B - Math.abs(A),
        )
      if (gap > 0.26) {
        const span = Math.min(gap * 1.4, 0.64)
        box(A, y + 1.55, D - 0.19, span, 1.27, 0.043, deep)
        for (const i of sides) {
          box(
            A,
            y + 1.55 + i * 0.629,
            D - 0.214,
            span + 0.122,
            0.045,
            0.066,
            honey,
          )
          box(
            A,
            y + 1.55 + i * 0.501,
            D - 0.216,
            span * 0.886,
            0.022,
            0.015,
            brass,
          )
        }
        for (let k = -1; k <= 1; k++) {
          box(
            A,
            y + 1.55 + k * 0.305,
            D - 0.216,
            0.21,
            0.21,
            0.018,
            light,
            0,
            0,
            0.785,
          )
          box(
            A,
            y + 1.55 + k * 0.305,
            D - 0.23,
            0.112,
            0.112,
            0.018,
            deep,
            0,
            0,
            0.785,
          )
        }
      }
    }
    const doorIndices = []
    for (const i of sides) {
      const u = A + i * (E + 0.081)
      box(u, floor + 1.229, 0.016, 0.158, 2.484, 0.277, dark)
      box(u, floor + 0.204, 0.011, 0.18, 0.402, 0.313, 0x605963)
      box(u, floor + 2.361, -0.137, 0.21, 0.153, 0.263, honey)
      const startIndex = batches.get(unit).matrix.length / 16
      const middle = A + i * E * 0.5
      // Two sliding leaves. Compact entrances fold back against the jamb.
      box(middle, floor + 1.21, -0.064, E, 2.42, 0.088, umber)
      box(middle, floor + 1.524, -0.114, E * 0.8, 1.36, 0.031, deep)
      for (let j = -3; j <= 3; j++)
        box(
          middle + j * E * 0.114,
          floor + 1.524,
          -0.139,
          0.027,
          1.376,
          0.024,
          honey,
        )
      for (const z of [0.15, 0.726, 1.093, 1.974, 2.27])
        box(middle, floor + z, -0.122, E, 0.061, 0.045, honey)
      for (const k of sides)
        box(
          middle - i * E * 0.355,
          floor + 1.134,
          -0.061 + k * 0.11,
          0.043,
          0.25,
          0.042,
          brass,
        )
      const finish = batches.get(unit).matrix.length / 16
      doorIndices.push({ i, startIndex, finish })
      if (B - Math.abs(u) > 0.39) {
        pendant(u + i * 0.212, floor + 2.807, -0.459, 0.108, 0.414, true)
        // Ceramic pots below the sliding track, with separate lanceolate leaves.
        const bx = u + i * 0.32
        add(
          pot,
          bx,
          0.161,
          -0.394,
          0.431,
          0.46,
          0.431,
          style.family % 2 ? indigo : 0x934f39,
        )
        round(bx, 0.394, -0.394, 0.469, 0.079, 0.469, style.stone)
        round(bx, 0.429, -0.394, 0.412, 0.032, 0.412, 0x382b23)
        for (let j = 0; j < 23; j++) {
          const a = j * 2.399
          const dx = Math.sin(a),
            dz = Math.cos(a),
            len = random(0.16, 0.38)
          const at = random(0.031, 0.22)
          bud(
            bx + dx * at,
            0.452 + len * 0.36,
            -0.394 + dz * at,
            0.077,
            len,
            0.026,
            pick(foliage),
            0,
            a,
            0.91 * dx,
          )
          if (j % 3 === 1)
            for (let k = 0; k < 5; k++)
              bud(
                bx + dx * at + 0.034 * Math.cos(k * 1.257),
                0.546 + len * 0.51,
                -0.394 + dz * at + 0.034 * Math.sin(k * 1.257),
                0.062,
                0.048,
                0.047,
                style.flower,
                0,
                a + k * 0.7,
                0.35,
              )
        }
        shadow(u + i * 0.284, floor - 0.138, -0.354, 0.88, 0.78)
      }
    }
    const canopy = Math.min(
      2 * E + 1.3 + style.canopy * 2,
      W - 2 * Math.abs(A) + 0.36,
    )
    box(A, floor + 2.49, 0.009, 2 * E + 0.434, 0.185, 0.34, dark)
    box(A, floor + 2.854, -0.294, canopy, 0.098, 0.887, style.tile, 0.164)
    for (const sign of sides) {
      const u = A + sign * (E + 0.097)
      box(u, floor + 2.535, -0.24, 0.16, 0.138, 0.63, umber)
      box(u, floor + 2.658, -0.269, 0.29, 0.103, 0.711, dark)
      box(u, floor + 2.741, -0.28, 0.383, 0.084, 0.771, umber)
      for (let j = 0; j < 3; j++)
        box(
          u + sign * (0.127 + 0.068 * j),
          floor + 2.492 + 0.079 * j,
          -0.449,
          0.096,
          0.088,
          0.147,
          dark,
        )
    }
    for (
      let j = -Math.floor(canopy * 2.52);
      j <= Math.floor(canopy * 2.52);
      j++
    )
      round(
        A + j * 0.192,
        floor + 2.923,
        -0.311,
        0.137,
        0.871,
        0.13,
        style.tile,
        Math.PI / 2 + 0.164,
      )
    box(A, floor + 2.616, -0.202, 1.34, 0.393, 0.098, honey)
    picture(A, floor + 2.616, -0.26, 1.265, 0.346, 0, plaque(h.name))
    box(A, floor - 0.113, -0.237, E * 2 + 0.27, 0.083, 0.511, 0x928374)
    for (let j = 0; j < Math.floor(h.garden / 0.64); j++)
      box(
        A,
        -0.023,
        -0.808 - j * 0.64,
        1.192,
        0.043,
        0.587,
        pick([0xb0a293, 0x988e80, 0xc8bcaa]),
      )
    const meshes = []
    let doorMesh,
      open = closed ? 0 : 1
    for (const [key, b] of batches) {
      const n = b.matrix.length / 16
      const mesh = new T.InstancedMesh(b.g, b.m, n)
      mesh.instanceMatrix.array.set(b.matrix)
      mesh.instanceColor = new T.InstancedBufferAttribute(
        new Float32Array(b.colors),
        3,
      )
      mesh.castShadow = mesh.receiveShadow = b.m === timber
      if (key === unit) doorMesh = mesh
      root.add(mesh)
      meshes.push(mesh)
    }
    const doorParts = doorIndices.map(({ i, startIndex, finish }) => {
      const original = doorMesh.instanceMatrix.array.slice(
        startIndex * 16,
        finish * 16,
      )
      const scale = Math.min(1, (B - i * A - E - 0.014) / E)
      return { i, startIndex, original, scale: Math.max(0.09, scale) }
    })
    function slide() {
      const attr = doorMesh.instanceMatrix
      for (const { i, startIndex, original, scale } of doorParts) {
        const amount = 1 - (1 - scale) * open
        for (let j = 0; j < original.length; j += 16) {
          const k = startIndex * 16 + j
          attr.array[k] = original[j] * amount
          attr.array[k + 12] =
            A + (original[j + 12] - A) * amount + i * E * open
        }
        attr.addUpdateRange(startIndex * 16, original.length)
      }
      attr.needsUpdate = true
    }
    slide()
    parent.add(root)
    return {
      move(locked, dt) {
        const old = open
        open = T.MathUtils.clamp(open + (locked ? -1 : 1) * dt * 3.9, 0, 1)
        if (old === open) return false
        slide()
        return true
      },
      release() {
        parent.remove(root)
        timber.dispose()
        for (const mesh of meshes) mesh.dispose()
      },
    }
  }
  function update(dt) {
    let changed = false
    for (const [home, model] of live) {
      if (physics.active.has(home)) continue
      model.release()
      switches.get(home)?.(true)
      live.delete(home)
      changed = true
    }
    for (const [home, { plan, door }] of physics.active) {
      if (!live.has(home)) {
        live.set(home, create(plan, !!door))
        switches.get(home)?.(false)
        changed = true
      } else if (live.get(home).move(!!door, dt)) changed = true
    }
    return changed
  }
  return {
    update,
    dispose() {
      for (const m of live.values()) m.release()
      live.clear()
      for (const g of [unit, soft, cyl, pot, leaf, paper]) g.dispose()
      for (const m of [wash, shade, ...prints, ...plaques.values()]) {
        m.map?.dispose()
        m.dispose()
      }
    },
  }
}
