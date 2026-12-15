import * as T from 'three'
import { World } from './land'
// Irregular groups of optically thin puffs, distributed in world space.
// Avoid near-plane intersections with a distance envelope.
export class CloudBanks {
  mesh: T.InstancedMesh
  constructor(
    scene: T.Scene | T.Group,
    vapor: T.Texture,
    u: Record<string, T.IUniform>,
    world: World,
  ) {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...u, vapor: { value: vapor } },
      defines: scene instanceof T.Group ? { STREET: 1 } : {},
      vertexShader: `
        uniform float clock;
        varying vec2 coord;
        varying vec3 wp;
        varying float strength;
        void main(){
          coord=uv;
          vec4 pos=instanceMatrix*vec4(0.,0.,0.,1.);
          pos.xz+=vec2(620.*sin(clock*.008),-370.*sin(clock*.005));
          vec3 offset=(modelMatrix*pos).xyz-cameraPosition;
          float distanceToEye=length(offset);
          strength=instanceColor.r*smoothstep(390.,1300.,distanceToEye)*(1.-smoothstep(12700.,19700.,distanceToEye));
          wp=offset*mat3(modelMatrix);
          vec4 eye=viewMatrix*modelMatrix*pos;
          eye.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader: `
        varying vec2 coord;
        varying vec3 wp;
        varying float strength;
        uniform sampler2D vapor;
        uniform float evening,dusk;
        uniform vec3 sun;
        void main(){
          vec3 density=texture2D(vapor,coord).rgb;
          float nearSun=pow(max(0.,dot(normalize(wp),sun)),4.);
          vec3 base=mix(vec3(.62,.738,.829),vec3(.67,.622,.656),evening);
          vec3 light=mix(vec3(1.,.998,.974),vec3(1.,.87,.722),evening);
          vec3 rgb=mix(base,light,1.-density.g*.76)+vec3(.17,.111,.064)*nearSun;
          gl_FragColor=vec4(rgb*(1.-.23*dusk),strength*density.r*density.b);
          #ifdef STREET
          gl_FragColor=sRGBTransferEOTF(gl_FragColor);
          #include <colorspace_fragment>
          #endif
        }`,
    })
    let seed = 7643
    const r = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const mesh = (this.mesh = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      mat,
      1800,
    ))
    scene.add(mesh)
    mesh.frustumCulled = false
    mesh.renderOrder = 6
    let n = 0
    const puff = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      f: number,
    ) => {
      mesh.setMatrixAt(
        n,
        new T.Matrix4().makeScale(w, h, 1).setPosition(x, y, z),
      )
      mesh.setColorAt(n, new T.Color(f, f, f))
      n++
    }
    function tuft(
      x: number,
      y: number,
      z: number,
      size: number,
      strength: number,
    ) {
      for (let i = 0; i < 14; i++) {
        const off = r() - 0.5
        puff(
          x + size * off,
          y + size * (r() * 0.069 - 0.08 * Math.abs(off)),
          z + size * (r() - 0.5) * 0.5,
          size * (0.39 + 0.41 * r()),
          size * (0.05 + 0.097 * r()),
          strength * (0.36 + r() * 0.61),
        )
      }
    }
    // Cangshan cloud belt and some wisps detaching over the water.
    for (let i = 0; i < 80; i++) {
      const z = r() * 41500 - 20900,
        x = (i % 4 === 0 ? 1 : -1) * (6200 + r() * 7700) + z * 0.17
      const y = Math.max(960 + 580 * r(), world.floor(x, z) + 170)
      tuft(x, y, z, 900 + r() * 2260, 0.11 + 0.19 * r())
    }
    tuft(-1230, 756, 4530, 1740, 0.35)
    tuft(-2800, 841, 4360, 1260, 0.23)
    tuft(3620, 885, 4700, 1370, 0.42)
    tuft(-1260, 821, -3360, 1670, 0.22)
    tuft(1140, 1230, -9860, 2460, 0.3)
    tuft(-5200, 1260, 14840, 1950, 0.31)
    mesh.count = n
  }
}
