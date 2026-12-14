import { stops, canEnter, contains } from './regions'
import { grove } from './town'
import * as T from 'three'
import { World, clamp } from './land'
const roof = () => {
  // Whitewashed walls with deep blue-grey pitched eaves.
  const vertices: number[] = [],
    tints: number[] = []
  function tri(t: number, ...a: number[][]) {
    for (const p of a) {
      vertices.push(...p)
      tints.push(t)
    }
  }
  function quad(t: number, a: number[], b: number[], c: number[], d: number[]) {
    tri(t, a, b, c, c, d, a)
  }
  for (const s of [-1, 1]) {
    quad(
      0.832 + s * 0.125,
      [-1, -0.65, s],
      [1, -0.65, s],
      [1, 1, s],
      [-1, 1, s],
    )
    quad(
      0.736 - s * 0.103,
      [s, -0.65, -1],
      [s, -0.65, 1],
      [s, 1, 1],
      [s, 1, -1],
    )
    quad(
      0.24,
      [-1.09, 0.942, 1.12 * s],
      [1.09, 0.942, 1.12 * s],
      [1.09, 0.99, 1.12 * s],
      [-1.09, 0.99, 1.12 * s],
    )
    tri(0.7, [s, 1, -1], [s, 1, 1], [s, 1.28, 0])
    quad(
      0.329 + s * 0.072,
      [-1.1, 1.28, 0],
      [1.1, 1.28, 0],
      [1.1, 0.98, 1.12 * s],
      [-1.1, 0.98, 1.12 * s],
    )
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('tone', new T.Float32BufferAttribute(tints, 1))
  return geo
}
const vertex = `
attribute float tone;
varying vec3 wp;
varying float t;
varying vec3 detail;
void main(){
  vec4 p=instanceMatrix*vec4(position,1.);
  wp=p.xyz;detail=position;t=tone*instanceColor.r;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const fragment = `
varying vec3 wp;
varying float t;
varying vec3 detail;
void main(){
  vec3 paint=vec3(t*.99,t,t*1.034);
  float fade=smoothstep(240.,540.,distance(wp,cameraPosition));
  if(t>.43){
    vec2 w=abs(fract(vec2((detail.x+detail.z)*1.94,detail.y*2.2))-.5);
    float mask=(1.-smoothstep(.16,.23,w.x))*(1.-smoothstep(.16,.28,w.y));
    paint*=1.-.69*mask*(1.-.85*fade)-.2*smoothstep(.78,.96,detail.y);
    paint+=mask*dusk*vec3(.86,.47,.18);
  }
  paint*=vec3(1.,.956,.89)*(.82+.36*noiseT(wp.xz*.00092))*(.68+.32*clouds(wp.xz));
  paint=mix(paint,paint*vec3(.66,.62,.77),dusk);
  float opacity=1.-smoothstep(2250.,3250.,length(wp-cameraPosition));
  gl_FragColor=vec4(atmosphere(paint,wp),opacity);
}`
export class Villages {
  covered: (x: number, z: number) => boolean = () => false
  group = new T.Group()
  houses: T.InstancedMesh
  crowns: T.InstancedMesh
  pixels: Uint8ClampedArray
  shadow = new Uint8Array(1024 ** 2)
  texture = new T.DataTexture(this.shadow, 1024, 1024, T.RedFormat)
  anchor = new T.Vector2()
  vessels: T.Group[] = []
  private cities = stops.filter((r) => r.area?.profile === 'city')
  private boatCenters = stops.filter(canEnter).flatMap((r) => r.boats ?? [])
  constructor(
    scene: T.Scene,
    public world: World,
    uniforms: Record<string, T.IUniform>,
    common: string,
    photo: HTMLImageElement,
  ) {
    scene.add(this.group)
    const c = document.createElement('canvas')
    c.width = 1000
    c.height = 1200
    const pen = c.getContext('2d')!
    pen.drawImage(photo, 0, 0, c.width, c.height)
    this.pixels = pen.getImageData(0, 0, c.width, c.height).data
    this.texture.magFilter = this.texture.minFilter = T.LinearFilter
    uniforms.occlusion = { value: this.texture }
    uniforms.origin = { value: this.anchor }
    this.crowns = grove(uniforms, common, 80000)
    this.crowns.frustumCulled = false
    this.group.add(this.crowns)
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: common + fragment,
      side: T.DoubleSide,
      transparent: true,
    })
    material.forceSinglePass = true
    this.houses = new T.InstancedMesh(roof(), material, 32000)
    this.houses.count = 0
    this.houses.frustumCulled = false
    this.group.add(this.houses)
    const white = new T.MeshBasicMaterial({ color: 0xfdf6de })
    const gray = new T.MeshBasicMaterial({ color: 0x33434c })
    const box = new T.BoxGeometry()
    for (let i = 0; i < this.boatCenters.length; i++) {
      const boat = new T.Group()
      const piece = (
        a: number,
        b: number,
        c: number,
        y: number,
        mat: T.Material,
      ) => {
        const obj = new T.Mesh(box, mat)
        obj.scale.set(a, b, c)
        obj.position.y = y
        boat.add(obj)
      }
      piece(6, 2.2, 22, 1.5, white)
      piece(5.3, 2, 15, 3.2, gray)
      piece(6, 0.7, 16, 4.5, white)
      const wake = new T.Mesh(
        new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader: `varying vec2 v;void main(){
          float x=abs(v.x-.5),f=1.-v.y;
          float a=exp(-abs(x-f*.46-.025)*64.)*.67+.24*exp(-x*6.);
          gl_FragColor=vec4(.95,.99,1.,a*(1.-f));}`,
        }),
      )
      wake.scale.set(103, 1, 235)
      wake.position.set(0, 0.55, 126)
      wake.renderOrder = 4
      boat.add(wake)
      this.group.add(boat)
      this.vessels.push(boat)
    }
  }
  update(x: number, z: number) {
    const data = this.world.roofs
    const tmp = new T.Object3D(),
      color = new T.Color()
    const mesh = this.houses
    let count = 0
    const shadow = this.shadow
    shadow.fill(0)
    this.anchor.set(x, z)
    const darken = (xx: number, zz: number, amt: number) => {
      const k =
        Math.floor((xx - x) / 6 + 512) + 1024 * Math.floor((zz - z) / 6 + 512)
      if (k < 1026 || k > shadow.length - 1026) return
      shadow[k] = Math.max(amt, shadow[k])
      shadow[k + 1] = Math.max(amt * 0.89, shadow[k + 1])
      shadow[k + 1024] = Math.max(amt * 0.62, shadow[k + 1024])
      shadow[k + 1025] = Math.max(amt * 0.73, shadow[k + 1025])
    }
    for (let i = 0; i < data.length && count < 32000; i += 2) {
      const px = data[i],
        pz = data[i + 1]
      if ((px - x) ** 2 + (pz - z) ** 2 > 3550 ** 2) continue
      if (this.covered(px, pz)) continue
      const y = this.world.level(px, pz)
      if (y < 1) continue
      const r = (i * 1.61803398) % 1
      const large = this.cities.some((r) => contains(r, px, pz, -2300))
      tmp.position.set(px, y - 0.8, pz)
      tmp.rotation.y =
        0.23 * Math.sin(px * 0.004 + pz * 0.001) +
        0.16 +
        (i % 10 === 0 ? 1.57 : 0)
      tmp.scale.set(
        4 + 2 * r,
        (6.3 + 4 * ((i * 0.21149) % 1)) * (large ? 1 + 2 * r : 1),
        3 + 1.7 * ((i * 0.19712) % 1),
      )
      tmp.updateMatrix()
      mesh.setMatrixAt(count, tmp.matrix)
      if (Math.hypot(px - x, pz - z) < 2870) darken(px + 2, pz + 1, 176)
      mesh.setColorAt(count, color.setScalar(0.79 + r * 0.3))
      count++
    }
    let j = 0
    const pix = this.pixels,
      trees = this.crowns
    if (!trees.instanceColor) trees.setColorAt(0, color)
    for (let px = Math.floor((x - 2360) / 15) * 15; px < x + 2360; px += 15)
      for (let pz = Math.floor((z - 2360) / 15) * 15; pz < z + 2360; pz += 15) {
        if ((px - x) ** 2 + (pz - z) ** 2 > 2350 ** 2) continue
        const offset =
          4 * (Math.floor(px / 40 + 500) + 1000 * Math.floor(pz / 40 + 600))
        const green = pix[offset + 1] - pix[offset]
        if (green < 1 || pix[offset + 1] > 138) continue
        // A fixed spatial hash makes every return visit reproduce the same trees.
        let hash = Math.imul(px, 73856093) ^ Math.imul(pz, 19349663)
        hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
        hash = hash ^ (hash >>> 16)
        if ((hash & 255) > clamp(green * 9 - 14, 16, 224)) continue
        const a = px + ((hash >> 8) & 15) - 7,
          b = pz + ((hash >> 12) & 15) - 7
        if (this.covered(a, b)) continue
        const h = this.world.level(a, b)
        if (h < 1.2 || h > 1740) continue
        const r = ((hash >>> 16) & 255) / 255,
          s = hash >>> 24
        const size = 2.55 + r * 3.9
        tmp.position.set(a, h - 0.65, b)
        tmp.scale.set(size, size * (1.01 + s / 220), size)
        tmp.rotation.y = s
        tmp.updateMatrix()
        trees.setMatrixAt(j, tmp.matrix)
        trees.setColorAt(
          j,
          color.setRGB(0.57 + r * 0.56, 0.769 + r * 0.326, 0.86 + s * 0.0014),
        )
        darken(a + 1, b + 2, 129)
        j++
      }
    this.texture.needsUpdate = true
    trees.count = j
    trees.instanceMatrix.needsUpdate = true
    if (!trees.instanceColor) trees.setColorAt(0, color)
    trees.instanceColor!.needsUpdate = true
    if (!mesh.instanceColor) mesh.setColorAt(0, color)
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  tick(time: number, pos: T.Vector3) {
    for (const [i, o] of this.vessels.entries()) {
      const [cx, z0] = this.boatCenters[i]
      const a = time * 0.008 + i * 5.031
      o.position.set(cx + 856 * Math.cos(a), 0, z0 + 1050 * Math.sin(a))
      o.rotation.y = Math.atan2(856 * Math.sin(a), -1050 * Math.cos(a))
      o.visible =
        o.position.distanceTo(pos) < 6600 &&
        this.world.level(o.position.x, o.position.z) < -7
      o.scale.setScalar(clamp(pos.y * 0.0004 + 0.92, 1, 1.7))
    }
  }
}
