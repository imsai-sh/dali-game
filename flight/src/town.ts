import { contains, type Region } from './regions'
import * as T from 'three'
import { World, rad } from './land'

export type XZ = [number, number]
export type Streets = {
  docks: XZ[][]
  terraces: XZ[][]
  places: Record<string, [string, number, number]>
  food: Record<string, [string, number, number, string, string, number]>
  roads: [string, string, XZ[], number, number, number][]
  parks: XZ[][]
  water: [XZ[], number][]
  walls: [XZ[], number][]
}
export type District = {
  docks: XZ[][]
  terraces: XZ[][]
  bridges: XZ[][]
  cables: XZ[][]
  rails: XZ[][]
  pavilions: number[][]
  stands: number[][]
  aisles: XZ[][]
  houses: number[][]
  plans: [string, XZ[]][]
  trees: number[][]
  gates: [string, number, number, number, number, number][]
  walls: Streets['walls']
}
type Uniforms = Record<string, T.IUniform>

// Tree crowns face the eye. Perspective foreshortening shortens the trunk
// towards a top-down view; the footprint and base stay in world space.
export function grove(uniforms: Uniforms, common: string, count: number) {
  const material = new T.ShaderMaterial({
    uniforms,
    alphaToCoverage: true,
    side: T.DoubleSide,
    vertexShader: `
   varying vec3 wp,tint; varying vec2 st;
   void main(){
    vec3 base=instanceMatrix[3].xyz;
    vec3 sizes=vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,length(instanceMatrix[2].xyz));
    vec3 eye=normalize(cameraPosition-base);
    vec3 side=normalize(vec3(eye.z,.000001,-eye.x));
    float upright=length(eye.xz);
    vec3 up=cross(eye,side);
    wp=base+vec3(0.,sizes.y*.88,0.)+side*position.x*sizes.x+
      up*position.y*mix(sizes.x,sizes.y,upright);
    tint=instanceColor;
    st=vec2((floor(fract(tint.r*179.)*4.)+uv.x)*.25,1.-uv.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
   }`,
    fragmentShader:
      common +
      `
    uniform sampler2D canopy;
    varying vec3 wp,tint; varying vec2 st;
    void main(){
     vec4 tree=texture2D(canopy,st);
     float d=length(wp-cameraPosition);
     float alpha=smoothstep(.18,.85,tree.a)*(1.-smoothstep(1520.,2180.,d));
     if(alpha<.12)discard;
     vec3 rgb=tree.rgb*tint*(.78+.41*clouds(wp.xz))*(1.-.34*dusk);
     // Blend small alpine crowns into the shadowed forest at long range.
     float alpine=smoothstep(420.,1130.,wp.y);
     float distant=smoothstep(230.,1450.,d);
     vec3 fir=rgb*vec3(.59,.48,.61)+vec3(.011,.032,.061);
     rgb=mix(rgb,mix(fir,vec3(.125,.158,.205)*(1.-.34*dusk),.56*distant),alpine);
     rgb=mix(rgb,rgb*vec3(1.13,.88,.83),evening);
     gl_FragColor=vec4(atmosphere(rgb+vec3(.016,.032,.046),wp),alpha);
    }`,
  })
  return new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count)
}

const vertex = `
 attribute vec3 info;
 varying vec3 wp,v;
 varying vec2 tc;
 void main(){wp=position;v=info;tc=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}
`
const fragment = `
 uniform sampler2D lanesA,lanesB;
 varying vec3 wp,v;
 varying vec2 tc;
 float stripe(float x,float w){
  float aa=max(fwidth(x),.018);
  return mix(1.-smoothstep(w-aa*.5,w+aa*.5,abs(fract(x+.5)-.5)),2.*w,smoothstep(.34,1.,aa));
 }
 void main(){
   vec3 N=normalize(cross(dFdx(wp),dFdy(wp)));
   if(dot(N,cameraPosition-wp)<0.)N=-N;
   float m=floor(v.x+.5);
   float seed=v.y;
   float cloud=clouds(wp.xz);
   float s=max(0.,dot(N,sun));

   vec3 light=vec3(.564,.623,.72)+vec3(1.,.855,.677)*(.763+.237*cloud)*(.235+s*1.43);
   float shelter=castShadow(wp,N);
   light=mix(light*vec3(1.108,1.069,1.019),vec3(.482,.536,.635),shelter);
   vec3 col,glow=vec3(0.);
   float f=noiseT(wp.xz*.031+wp.y*.028);
   float age=noiseT(tc*.002+seed*2.);
   float shade=1.;
   if(m<1.5){
     vec2 st=vec2(tc.x/(2.65+seed*.66),tc.y/3.32);
     vec2 r=abs(fract(st-vec2(.0,.08))-.5);
     float frame=step(r.x,.215+.102*fract(seed*67.))*step(r.y,.31);
     float shutters=step(.70,fract(seed*22.+floor(st.x)*.315));
     float timber=max(stripe(st.x,.04),stripe(st.y,.06));
     float pane=frame*(1.-.65*max(stripe(st.x*4.,.068),stripe(st.y*4.,.055)));
     vec3 stucco=mix(vec3(.81,.79,.70),vec3(.98,.96,.914),seed);
     vec3 wood=mix(vec3(.24,.14,.088),vec3(.535,.294,.152),seed);
     col=mix(stucco,wood,timber*.55);
     if(m>.5 || tc.y<3.1 && seed<.41) col=mix(wood*.76,wood*1.39,timber);
     vec3 glass=mix(vec3(.038,.084,.114),vec3(.333,.436,.51),age*.58+seed*.37);
     col=mix(col,wood,frame);
     col=mix(col,mix(glass,wood*.82,shutters),pane);
     if(tc.y<.55)col=vec3(.35,.33,.298);
     shade=(.6+.4*smoothstep(.0,3.5,tc.y))*(1.-.48*smoothstep(-1.6,-.14,tc.y-v.z));
     glow=vec3(.98,.53,.157)*pane*smoothstep(.21,.69,age+seed*.25)*dusk;
   }else if(m<2.5){
     float corr=stripe(tc.x*4.8,.159), tile=stripe(tc.y*3.15,.085);
     float ridge=1.-smoothstep(.09,.23,abs(tc.y));
     col=mix(vec3(.167,.179,.19),vec3(.47,.466,.435),seed);
     col=mix(col,vec3(.384,.242,.185),smoothstep(.913,.948,seed));
     col*=.935+.37*corr-.17*tile+.52*ridge+.47*(age-.5);
     col+=vec3(.060,.072,.081)*max(0.,N.y);
   }else if(m<3.5){
     col=vec3(.576,.539,.467)*(.86+.31*seed);
     col*=1.-.09*max(stripe(tc.x*.55,.018),stripe(tc.y*.55,.018));
   }else if(m<4.5){
     col=vec3(.25,.264,.278)*(1.-.27*max(stripe((tc.x+floor(tc.y*2.)*.4)*.87,.042),stripe(tc.y*2.,.065)));
     col*=.88+age*.37;
   }else if(m<5.5)col=vec3(.48,.166,.074);
   else if(m<6.5)col=vec3(.128,.10,.082);
   else if(m<7.5){col=vec3(.901,.51,.131);glow=col*.47*dusk;}
   else if(m<8.5)col=vec3(.76,.746,.68);
   else if(m>11.5){
 col=mix(vec3(.305,.299,.26),vec3(.556,.532,.443),seed)*(.7+.3*smoothstep(0.,.7,wp.y));
 }else if(m>10.5){
 vec3 a=texture2D(lanesA,(wp.xz-zoneA.xy)/max(1.,zoneA.z)+.5).rgb;
 vec3 b=texture2D(lanesB,(wp.xz-zoneB.xy)/max(1.,zoneB.z)+.5).rgb;
 col=mix(b,a,coverage(wp.xz,zoneA))*.91;
 }
   else if(m>9.5){
     col=mix(vec3(.81,.38,.22),vec3(.94,.784,.536),step(.32,seed));
     if(seed>.70)col=vec3(.27,.486,.586);
     if(seed<.14)col=vec3(.69,.198,.15);
     col*=.93+stripe(tc.y*1.17,.12)*.155;
   }
   else col=vec3(.137,.236,.297)+vec3(.14)*stripe(tc.x*4.,.055);
   vec3 rgb=col*light*shade*(.94+.382*(f-.37));
   rgb=mix(rgb,rgb*vec3(.94,.797,.725)+.042*col,evening);
   rgb=mix(rgb,rgb*vec3(.492,.574,.716)+vec3(.024,.028,.047),dusk);
   gl_FragColor=vec4(atmosphere(rgb+glow,wp),1.);
 }
`
type XYZ = [number, number, number]
// One draw per visible block. Metre coordinates for plaster, stone courses,
// roof pans and windows keep the material scale independent of parcel size.
class Block {
  pos: number[] = []
  uv: number[] = []
  info: number[] = []
  index: number[] = []
  x = 0
  y = 0
  z = 0
  c = 1
  s = 0
  seed = 0.4
  top = 7
  set(x: number, y: number, z: number, deg: number, seed = 0.4) {
    this.x = x
    this.y = y
    this.z = z
    this.c = Math.cos(deg * rad)
    this.s = Math.sin(deg * rad)
    this.seed = seed
  }
  face(m: number, verts: XYZ[], horizontal = false, offset = 0) {
    const n = this.pos.length / 3
    for (let i = 0; i < verts.length; i++) {
      const [x, y, z] = verts[i]
      this.pos.push(
        this.x + x * this.c - z * this.s,
        this.y + y,
        this.z + x * this.s + z * this.c,
      )
      if (horizontal) this.uv.push(x, z)
      else
        this.uv.push(offset + Math.hypot(x - verts[0][0], z - verts[0][2]), y)
      this.info.push(m, this.seed, this.top)
      if (i > 1) this.index.push(n, n + i - 1, n + i)
    }
  }
  box(
    m: number,
    x: number,
    y: number,
    z: number,
    l: number,
    h: number,
    b: number,
  ) {
    const a = x - l / 2,
      c = x + l / 2,
      d = z - b / 2,
      e = z + b / 2,
      f = y + h
    for (const [x1, z1, x2, z2] of [
      [a, d, c, d],
      [c, d, c, e],
      [c, e, a, e],
      [a, e, a, d],
    ])
      this.face(m, [
        [x1, y, z1],
        [x2, y, z2],
        [x2, f, z2],
        [x1, f, z1],
      ])
    this.face(
      m,
      [
        [a, f, d],
        [c, f, d],
        [c, f, e],
        [a, f, e],
      ],
      true,
    )
  }
  building(house: number[], shape?: XZ[]) {
    const [, , l, b, , h, style, seed] = house
    const w = l * 0.5,
      d = b * 0.5
    const flat = style === 2
    const wall = style === 1 ? 1 : 0
    this.top = h
    const g = flat ? 0 : Math.min(0.44, 3.1 / d)
    // Split the measured footprint at its ridge, including concavities.
    if (shape) {
      const poly = shape.map(
        ([x, z]) =>
          new T.Vector2(
            (x - this.x) * this.c + (z - this.z) * this.s,
            (z - this.z) * this.c - (x - this.x) * this.s,
          ),
      )
      const high = (z: number) => h + Math.max(0, d - Math.abs(z)) * g
      const cross = (a: T.Vector2, b: T.Vector2) =>
        new T.Vector2(a.x + ((b.x - a.x) * a.y) / (a.y - b.y), 0)
      for (let j = 0; j < poly.length; j++) {
        const p = poly[j],
          q = poly[(j + 1) % poly.length]
        const row = !flat && p.y * q.y < 0 ? [p, cross(p, q), q] : [p, q]
        for (let i = 1; i < row.length; i++) {
          const a = row[i - 1],
            b = row[i]
          this.face(wall, [
            [a.x, -4, a.y],
            [b.x, -4, b.y],
            [b.x, high(b.y), b.y],
            [a.x, high(a.y), a.y],
          ])
        }
      }
      for (const tri of T.ShapeUtils.triangulateShape(poly, [])) {
        for (const sign of [-1, 1]) {
          const v: XYZ[] = []
          for (let j = 0; j < 3; j++) {
            const a = poly[tri[j]],
              b = poly[tri[(j + 1) % 3]]
            if (a.y * sign >= 0) v.push([a.x, high(a.y), a.y])
            if (a.y * b.y < 0) v.push([cross(a, b).x, high(0), 0])
          }
          if (v.length >= 3) this.face(flat ? 3 : 2, v, true)
        }
      }
      return
    }
    if (flat) {
      this.box(wall, 0, -3, 0, l, h + 3, b)
      this.face(
        3,
        [
          [-w, h + 0.05, -d],
          [w, h + 0.05, -d],
          [w, h + 0.05, d],
          [-w, h + 0.05, d],
        ],
        true,
      )
      for (const s of [-1, 1]) {
        this.box(8, 0, h, s * d, l, 0.53, 0.18)
        this.box(8, s * w, h, 0, 0.18, 0.53, b)
      }
      this.box(3, -w * 0.36, h + 0.1, -d * 0.36, 3.2, 1.93, 2.6)
      if (seed % 2) this.box(9, w * 0.38, h + 0.2, 0.38, 2.4, 0.48, 1.8)
      return
    }
    const peak = h + d * g
    for (const s of [-1, 1]) {
      const u = w + 0.42,
        r = d + 0.58
      this.face(wall, [
        [-w, -3, s * d],
        [w, -3, s * d],
        [w, h, s * d],
        [-w, h, s * d],
      ])
      this.face(wall, [
        [s * w, -3, -d],
        [s * w, -3, d],
        [s * w, h, d],
        [s * w, peak, 0],
        [s * w, h, -d],
      ])
      this.face(
        2,
        [
          [-u, peak, 0],
          [u, peak, 0],
          [u, h - 0.18, s * r],
          [-u, h - 0.18, s * r],
        ],
        true,
      )
      this.face(6, [
        [-u, h - 0.18, s * r],
        [u, h - 0.18, s * r],
        [u, h - 0.41, s * r],
        [-u, h - 0.41, s * r],
      ])
      this.face(
        2,
        [
          [-u, peak + 0.19, 0],
          [u, peak + 0.19, 0],
          [u, peak - 0.04, s * 0.24],
          [-u, peak - 0.04, s * 0.24],
        ],
        true,
      )
      if (style === 1 && h > 5) {
        this.face(
          2,
          [
            [-w, 3.34, s * d],
            [w, 3.34, s * d],
            [w, 2.81, s * (d + 1.28)],
            [-w, 2.81, s * (d + 1.28)],
          ],
          true,
        )
        this.face(5, [
          [-w, 2.81, s * (d + 1.28)],
          [w, 2.81, s * (d + 1.28)],
          [w, 2.56, s * (d + 1.28)],
          [-w, 2.56, s * (d + 1.28)],
        ])
      }
    }
    if (seed % 8 === 2) {
      this.face(
        9,
        [
          [-2, peak - 0.22, 0.68],
          [0.6, peak - 0.22, 0.68],
          [0.6, peak - 1.01, 2.48],
          [-2, peak - 1.01, 2.48],
        ],
        true,
      )
    }
  }
  mesh(mat: T.Material) {
    const g = new T.BufferGeometry()
    for (const [name, data, stride] of [
      ['position', this.pos, 3],
      ['uv', this.uv, 2],
      ['info', this.info, 3],
    ] as const)
      g.setAttribute(name, new T.Float32BufferAttribute(data, stride))
    g.setIndex(this.index)
    g.computeBoundingSphere()
    return new T.Mesh(g, mat)
  }
}

function gate(b: Block, tower: boolean, l: number, d: number) {
  const base = tower ? 9.3 : 8.1
  const r = Math.min(3.66, l * 0.16)
  for (const sign of [-1, 1])
    b.box(4, sign * (l / 4 + r / 2), -4, 0, l / 2 - r, base + 4, d)
  b.box(4, 0, base - 1.42, 0, 2 * r, 1.42, d)
  // Barrel vault open to the street below, with both stone spandrels.
  for (let j = 0; j < 18; j++) {
    const x1 = r * Math.cos((j * Math.PI) / 18),
      x2 = r * Math.cos(((j + 1) * Math.PI) / 18)
    const y1 = 3.4 + r * Math.sin((j * Math.PI) / 18),
      y2 = 3.4 + r * Math.sin(((j + 1) * Math.PI) / 18)
    b.face(6, [
      [x1, y1, -d / 2],
      [x2, y2, -d / 2],
      [x2, y2, d / 2],
      [x1, y1, d / 2],
    ])
    for (const s of [-1, 1])
      b.face(4, [
        [x1, y1, (s * d) / 2],
        [x2, y2, (s * d) / 2],
        [x2, base - 0.35, (s * d) / 2],
        [x1, base - 0.35, (s * d) / 2],
      ])
  }
  b.box(8, 0, base, 0, l + 0.36, 0.4, d + 0.35)
  for (const s of [-1, 1]) {
    for (let i = -l / 2 + 0.6; i < l / 2; i += 1.56)
      b.box(4, i, base + 0.4, s * (d / 2 - 0.4), 1, 0.99, 0.72)
    for (let i = -d / 2 + 1; i < d / 2; i += 1.56)
      b.box(4, s * (l / 2 - 0.4), base + 0.4, i, 0.72, 0.99, 1)
    b.box(6, 0, base - 1.56, s * (d / 2 + 0.1), 3.86, 1.32, 0.2)
    for (let i = -1; i < 2; i++)
      b.box(7, i, base - 1.32, s * (d / 2 + 0.22), 0.37, 0.72, 0.07)
  }
  let y = base + 0.41
  const levels = tower ? 4 : l > 25 ? 2 : 1
  for (let j = 0; j < levels; j++) {
    const height = j === 0 ? 4.3 : 3.71
    const w = Math.min(17.4, l * 0.365) * (1 - j * 0.11),
      q = Math.min(7.6, d * 0.342) * (1 - j * 0.12)
    b.top = y + height
    b.box(1, 0, y, 0, w * 1.77, height, q * 1.64)
    for (const s of [-1, 1]) {
      b.box(5, 0, y + 0.8, s * q, 2 * w, 0.18, 0.17)
      b.box(5, 0, y + height - 0.69, s * q, 2 * w, 0.51, 0.4)
      for (let i = -w; i <= w + 0.01; i += w / 4) {
        b.box(5, i, y, s * q, 0.39, height, 0.39)
        b.box(7, i, y + height - 1.12, s * (q + 0.11), 0.18, 0.19, 0.24)
        b.box(6, i, y + height - 0.38, s * q, 0.86, 0.42, 0.86)
      }
      for (let i = -q; i < q; i += q / 2)
        b.box(5, s * w, y, i, 0.42, height, 0.42)
      for (let i = -w; i < w; i += 0.56) b.box(5, i, y, s * q, 0.1, 0.77, 0.1)
    }
    y += height
    // Slightly concave hip-and-gable roofs. Corners lift clear of the cornice.
    const top = j === levels - 1
    const roof = (i: number, k: number, s: number): XYZ => {
      const f = k / 5,
        u = i / 9
      return [
        u * (w + 1.63 - (top ? Math.min(q, w * 0.49) : 1.52) * f),
        y +
          (top ? 4.5 : 2.28) * (0.48 * f + 0.52 * f * f) +
          1.34 * Math.pow(u, 8) * (1 - f),
        s * (q + 1.7) * (1 - f),
      ]
    }
    for (const s of [-1, 1]) {
      for (let i = -9; i < 9; i++) {
        for (let k = 0; k < 5; k++)
          b.face(
            2,
            [
              roof(i, k, s),
              roof(i + 1, k, s),
              roof(i + 1, k + 1, s),
              roof(i, k + 1, s),
            ],
            true,
          )
        const a = roof(i, 0, s),
          c = roof(i + 1, 0, s)
        b.face(6, [a, c, [c[0], c[1] - 0.32, c[2]], [a[0], a[1] - 0.32, a[2]]])
      }
      for (let k = 0; k < 5; k++)
        b.face(
          2,
          [
            roof(s * 9, k, 1),
            roof(s * 9, k, -1),
            roof(s * 9, k + 1, -1),
            roof(s * 9, k + 1, 1),
          ],
          true,
        )
    }
    if (top) {
      const r = roof(9, 5, 1)
      b.box(6, 0, r[1] - 0.1, 0, 2 * r[0] + 0.77, 0.45, 0.54)
      for (const s of [-1, 1]) b.box(6, s * r[0], r[1], 0, 0.26, 1.06, 0.49)
    } else y += 1.06
  }
}

// Small, reusable silhouettes. Positions and dimensions are supplied by the pack.
function landmarks(b: Block, data: District, world: World, region: Region) {
  for (const polygon of data.terraces) {
    const path = polygon.map(([x, z]) => new T.Vector2(x, z))
    const sign = T.ShapeUtils.isClockWise(path) ? 1 : -1
    b.set(0, 0, 0, 0)
    for (const face of T.ShapeUtils.triangulateShape(path, []))
      b.face(
        11,
        face.map((i) => [path[i].x, 1.62, path[i].y]),
        true,
      )
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        c = path[(i + 1) % path.length]
      b.set(0, 0, 0, 0)
      b.face(4, [
        [a.x, -2, a.y],
        [c.x, -2, c.y],
        [c.x, 1.62, c.y],
        [a.x, 1.62, a.y],
      ])
      const segment = c.clone().sub(a),
        len = segment.length()
      if (len < 0.1) continue
      const normal = new T.Vector2(-segment.y, segment.x).multiplyScalar(
        sign / len,
      )
      const pieces = Math.ceil(len / 2.3)
      for (let j = 0; j < pieces; j++) {
        const point = a.clone().lerp(c, (j + 0.5) / pieces)
        const r = 0.5 + 0.5 * Math.sin(point.x * 116.79 + point.y * 91.27)
        const w = 1.15 + 1.4 * r,
          h = 1.05 + r * 0.96
        b.set(
          point.x + normal.x * 0.36,
          0,
          point.y + normal.y * 0.36,
          Math.atan2(segment.y, segment.x) / rad + 19 * r,
          r,
        )
        for (let k = 0; k < 6; k++) {
          const rock = (theta: number, top: boolean): XYZ => [
            Math.cos(theta) * w * (top ? 0.66 : 1),
            top ? h + Math.cos(theta) * 0.18 : -0.53,
            Math.sin(theta) * w * (top ? 0.52 : 1),
          ]
          const u = (k * Math.PI) / 3,
            v = u + Math.PI / 3
          b.face(12, [
            rock(u, false),
            rock(v, false),
            rock(v, true),
            rock(u, true),
          ])
          b.face(12, [rock(u, true), rock(v, true), [0, h + 0.19, 0]], true)
        }
      }
    }
  }
  for (const [x, z, w, d, angle] of data.pavilions) {
    b.set(x, Math.max(1.62, world.floor(x, z)), z, angle, 0.28)
    b.box(8, 0, -2, 0, w + 2, 3, d + 2)
    for (let k = 0; k < 2; k++) {
      const y = 1 + k * 5.4,
        a = w * 0.5 - k * 1.1,
        c = d * 0.5 - k * 1.1
      b.box(1, 0, y, 0, a * 1.36, 4, c * 1.36)
      for (const sign of [-1, 1]) {
        for (const f of [-1, -0.33, 0.33, 1])
          b.box(5, f * (a - 0.54), y, sign * (c - 0.5), 0.38, 4.1, 0.38)
        b.box(5, 0, y + 3.75, sign * (c - 0.45), 2 * a, 0.33, 0.46)
        b.box(7, 0, y + 3.76, sign * c, 1.55, 0.64, 0.08)
        const e = (c + 1.25) * sign
        b.face(
          2,
          [
            [-a - 1.25, y + 4.1, e],
            [a + 1.25, y + 4.1, e],
            [a * 0.54, y + 6.45, 0],
            [-a * 0.54, y + 6.45, 0],
          ],
          true,
        )
        b.face(
          2,
          [
            [(a + 1.25) * sign, y + 4.1, -c - 1.25],
            [(a + 1.25) * sign, y + 4.1, c + 1.25],
            [a * 0.54 * sign, y + 6.45, 0],
          ],
          true,
        )
        b.box(2, 0, y + 4, e, 2 * a + 2.5, 0.24, 0.21)
      }
      b.box(4, 0, y + 6.4, 0, 1.18 * a, 0.28, 0.32)
    }
  }
  for (const path of data.docks) {
    for (let j = 1; j < path.length; j++) {
      const [x, z] = path[j - 1],
        [u, v] = path[j],
        len = Math.hypot(x - u, z - v)
      if (len < 0.3 || len > 500) continue
      const y = Math.max(0.88, world.floor((x + u) / 2, (z + v) / 2) + 0.16)
      b.set((x + u) / 2, y, (z + v) / 2, Math.atan2(v - z, u - x) / rad)
      b.box(3, 0, 0, 0, len + 0.38, 0.48, 3.65)
      for (const side of [-1, 1]) {
        b.box(8, 0, 1.29, side * 1.69, len, 0.13, 0.16)
        for (let q = -len / 2; q < len / 2; q += 3.5)
          b.box(8, q, -2.6, side * 1.69, 0.24, 4, 0.24)
      }
      if (j === 1 && len > 12 && y < 2) {
        for (let i = 0; i < Math.min(4, len / 10); i++) {
          b.set(
            x + ((u - x) * (i + 0.5) * 9) / len - (4.6 * (v - z)) / len,
            0.04,
            z + ((v - z) * (i + 0.5) * 9) / len + (4.6 * (u - x)) / len,
            Math.atan2(v - z, u - x) / rad + 3 * i,
            0.1 + i * 0.22,
          )
          b.box(6, 0, -0.12, 0, 6.5, 0.52, 2.4)
          b.box(8, 0, 0.4, 0, 6.44, 0.29, 2.36)
          for (const side of [-1, 1]) b.box(8, 0, 0.6, side, 4.2, 1.16, 0.08)
          b.box(10, 0.2, 1.72, 0, 4.8, 0.18, 2.4)
        }
      }
    }
  }
  for (const [a, c, d, e] of data.bridges) {
    const x = (a[0] + c[0]) / 2,
      z = (a[1] + c[1]) / 2,
      u = (d[0] + e[0]) / 2,
      v = (d[1] + e[1]) / 2
    const l = Math.hypot(u - x, v - z),
      w = Math.hypot(a[0] - c[0], a[1] - c[1]),
      height = Math.max(8, world.floor(x, z), world.floor(u, v))
    b.set((x + u) / 2, height, (z + v) / 2, Math.atan2(v - z, u - x) / rad)
    b.box(4, 0, -1.32, 0, l, 1.38, w)
    for (const side of [-1, 1]) {
      b.box(8, 0, 0.07, side * (w / 2 - 0.5), l, 1.05, 1)
      for (let i = -l / 2; i < l / 2; i += 8)
        b.box(8, i, 0.07, (side * w) / 5, 4, 0.03, 0.18)
      for (let j = -3; j <= 3; j++) {
        const pos = (j * l) / 8
        b.box(8, pos, -height - 2, side * w * 0.32, 4, height + 1, 4)
        for (const k of [-1, 1])
          b.box(8, pos + k * 1.2, 0.1, side * (w / 2 - 1), 0.44, 5, 0.44)
        b.box(7, pos, 5, side * (w / 2 - 1), 3, 0.49, 0.55)
      }
    }
  }
  for (const elevated of [true, false])
    for (const path of elevated ? data.cables : data.rails) {
      for (let i = 1; i < path.length; i++) {
        const [x, z] = path[i - 1],
          [u, v] = path[i],
          len = Math.hypot(u - x, v - z)
        if (!contains(region, (x + u) / 2, (z + v) / 2, -300) || len < 0.1)
          continue
        const n = Math.ceil(len / (elevated ? 95 : 14))
        for (let j = 0; j < n; j++) {
          const at = (s: number): XZ => [
            x + ((u - x) * s) / n,
            z + ((v - z) * s) / n,
          ]
          const [a, c] = at(j),
            [d, e] = at(j + 1),
            h = world.floor(a, c),
            dy = world.floor(d, e) - h
          b.set(a, h, c, Math.atan2(v - z, u - x) / rad)
          const l = len / n
          if (elevated) {
            b.box(4, 0, -1, 0, 1.25, 23, 1.25)
            b.box(8, 0, 21.8, 0, 1, 0.64, 8)
          } else b.box(4, l / 2, dy / 2 - 0.59, 0, l + 0.1, 1.1, 4.1)
          for (const side of [-1, 1]) {
            const z0 = side * (elevated ? 3.5 : 0.79),
              y = elevated ? 22.1 : 0.61
            b.face(6, [
              [0, y, z0],
              [l, y + dy, z0],
              [l, y + dy + 0.17, z0],
              [0, y + 0.17, z0],
            ])
            if (elevated && l > 25) {
              const k = side === 1 ? 0.34 : 0.7,
                u = y + dy * k
              b.box(4, l * k, u - 1.55, z0, 0.18, 1.55, 0.18)
              b.box(5, l * k, u - 4.32, z0, 3.66, 1.44, 2.24)
              b.box(9, l * k, u - 2.9, z0, 3.6, 1.16, 2.2)
              b.box(8, l * k, u - 1.75, z0, 3.75, 0.22, 2.34)
            }
          }
        }
      }
    }
}

export class Town {
  group = new T.Group()
  constructor(
    world: World,
    data: District,
    uniforms: Uniforms,
    common: string,
    private region: Region,
  ) {
    const mat = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: common + fragment,
      uniforms,
      side: T.DoubleSide,
    })
    const level = (x: number, z: number) =>
      Math.max(data.terraces.length ? 1.62 : 0, world.level(x, z))
    const tiles = new Map<number, number[]>()
    for (const [i, [x, z]] of data.houses.entries()) {
      const key = Math.floor(x / 400) * 32 + Math.floor(z / 400)
      if (!tiles.has(key)) tiles.set(key, [])
      tiles.get(key)!.push(i)
    }
    for (const indices of tiles.values()) {
      const block = new Block()
      for (const i of indices) {
        const h = data.houses[i],
          [x, z] = h
        block.set(x, level(x, z), z, h[4], h[7] * 0.001)
        block.building(h, data.plans[i]?.[1])
      }
      this.group.add(block.mesh(mat))
    }
    const monuments = new Block()
    for (const [x, z, a, s] of data.stands) {
      monuments.set(x, world.level(x, z), z, a, s / 9)
      monuments.box(6, 0, -0.37, 0, 3, 1.53, 3.5)
      for (const d of [-1, 1]) {
        monuments.face(
          10,
          [
            [0, 3.38, -2.05],
            [2.2 * d, 2.61, -2.05],
            [2.2 * d, 2.61, 2.05],
            [0, 3.38, 2.05],
          ],
          true,
        )
        monuments.face(
          10,
          [
            [2.2 * d, 2.61, -2.05],
            [2.2 * d, 2.36, -2.05],
            [2.2 * d, 2.36, 2.05],
            [2.2 * d, 2.61, 2.05],
          ],
          true,
        )
        for (const k of [-1, 1])
          monuments.box(8, d * 1.84, -0.4, k * 1.87, 0.065, 3.12, 0.065)
      }
    }
    for (const [id, x, z, l, b, a] of data.gates) {
      monuments.set(x, world.level(x, z), z, a, 0.21)
      gate(monuments, region.towers?.includes(id) ?? false, l, b)
    }
    for (const [line, area] of data.walls) {
      if (area) {
        const path = line.slice(0, -1).map(([x, z]) => new T.Vector2(x, z))
        const coords = (p: T.Vector2): XYZ => [
          p.x,
          world.level(p.x, p.y) + 7.43,
          p.y,
        ]
        monuments.set(0, 0, 0, 0)
        for (const tri of T.ShapeUtils.triangulateShape(path, []))
          monuments.face(
            4,
            tri.map((i) => coords(path[i])),
            true,
          )
      }
      for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i - 1],
          [u, v] = line[i]
        const len = Math.hypot(u - x, v - z),
          n = Math.ceil(len / 9)
        for (let j = 0; j < n; j++) {
          const a = x + ((u - x) * (j + 0.5)) / n,
            b = z + ((v - z) * (j + 0.5)) / n
          monuments.set(a, world.level(a, b), b, Math.atan2(v - z, u - x) / rad)
          monuments.box(4, 0, -3, 0, len / n + 0.08, 10.6, area ? 1.1 : 7)
          for (let k = -len / n / 2 + 0.7; k < len / n / 2; k += 1.67)
            monuments.box(4, k, 7.6, area ? 0 : 3, 1, 0.93, 0.85)
        }
      }
    }
    landmarks(monuments, data, world, region)
    if (monuments.index.length) this.group.add(monuments.mesh(mat))
    if (!data.trees.length) return
    const leaves = grove(uniforms, common, data.trees.length)
    const m = new T.Matrix4(),
      c = new T.Color()
    for (const [i, [x, z, r, h, s]] of data.trees.entries()) {
      leaves.setMatrixAt(
        i,
        m.makeScale(r, h * 0.58, r).setPosition(x, level(x, z) - 0.24, z),
      )
      leaves.setColorAt(
        i,
        c.setRGB(
          0.686 + s * 0.00049,
          0.83 + (s % 20) * 0.014,
          0.825 + (s % 14) * 0.032,
        ),
      )
    }
    this.group.add(leaves)
  }
  tick(x: number, z: number) {
    this.group.visible = contains(this.region, x, z, -2550)
    if (!this.group.visible) return
    for (const mesh of this.group.children as T.Mesh[]) {
      const center = mesh.geometry.boundingSphere?.center
      if (center && !('isInstancedMesh' in mesh))
        mesh.visible = Math.hypot(x - center.x, z - center.z) < 2590
    }
  }
}
