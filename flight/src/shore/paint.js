import { resident } from '../actors/resident'
import { grove, roadside, benches, borders } from './grove'
import { character } from './style'
import { dwellings } from './dwelling'
// Street shaders and modeling vocabulary adapted from the supplied 雨过天青 study.
// See public/world/promenade/credits.txt for model and terrain attribution.
import { neighborhood } from './quarter'
import { Physics, nearPedestrian } from './physics'
import { printLandscape } from './panorama'
import { room } from './rooms'
import { lots } from './lots'
import { stream as randomStream } from './route'
import * as T from 'three'
import catalog from './meshes.json'

export function createStreet(
  renderer,
  route,
  district,
  data,
  skyMap,
  surfaces,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.048, 36500)
  const player = { x: 0, s: 0, y: 3.29 }
  const V = T.Vector3,
    C = T.Color
  const { bend, shore, min, max } = route
  const physics = new Physics(route)
  const { shops, ...blocks } = lots(route, district)
  const touch =
    matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
  let group = scene,
    airborne = false,
    shadowS = '',
    elapsed = 0
  const solid = [],
    vehicles = [],
    walkers = []
  function obstacle(x, s, w, d = w, height = 1) {
    solid.push({ x, s, w, d, group, collider: physics.box(x, s, w, d, height) })
  }
  let seed = 31
  function rand(a = 0, b = 1) {
    seed = (seed * 16807) % 2147483647
    return a + ((b - a) * seed) / 2147483647
  }
  const pick = (a) => a[Math.floor(rand(0, a.length))],
    pi = Math.PI,
    clamp = T.MathUtils.clamp,
    lerp = T.MathUtils.lerp
  const sun = new T.DirectionalLight(0xfff6dd, 2.64)
  sun.target.position.set(0, 1, -27)
  sun.position.set(-28, 35, -14)
  Object.assign(sun.shadow.camera, {
    left: -25,
    right: 25,
    top: 17,
    bottom: -17,
    near: 0.5,
    far: 85,
  })
  sun.shadow.mapSize.set(touch ? 2048 : 3072, touch ? 1536 : 2304)
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.00022
  sun.castShadow = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  scene.add(sun, sun.target, new T.HemisphereLight(0xd0e5ff, 0xffdabc, 1.7))
  scene.fog = new T.FogExp2(0xc2e6ff, 0.0094)
  const clock = { value: 0 },
    mirror = new T.PerspectiveCamera(),
    refl = new T.WebGLRenderTarget(touch ? 544 : 896, touch ? 320 : 504),
    reflect = { value: new T.Matrix4() }
  const noise = `
float hash21(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 x){vec2 p=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(hash21(p),hash21(p+vec2(1,0)),f.x),mix(hash21(p+vec2(0,1)),hash21(p+1.),f.x),f.y);}
float fbm(vec2 p){return n2(p)*.56+n2(p*2.23)*.27+n2(p*5.17)*.12+.05*n2(p*11.56);}
`
  function ink(kind = 'plain', opt = {}) {
    const m = new T.MeshLambertMaterial({
      color: 0xffffff,
      side: T.DoubleSide,
      vertexColors: true,
      ...opt,
    })
    m.shadowSide = T.DoubleSide
    m.customProgramCacheKey = () => kind
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uReflection: { value: refl.texture },
        paving: { value: surfaces.paving },
        masonry: { value: surfaces.masonry },
        uMirror: reflect,
        uTime: clock,
      })
      shader.vertexShader =
        'varying vec3 vWorld; varying vec3 vLocal;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
 #include <project_vertex>
 vec4 pw=vec4(transformed,1.);
 #ifdef USE_INSTANCING
 pw=instanceMatrix*pw;
 #endif
 vWorld=(modelMatrix*pw).xyz; vLocal=position;
 `,
        )
      shader.fragmentShader =
        `varying vec3 vWorld; varying vec3 vLocal; uniform sampler2D uReflection;uniform sampler2D masonry;uniform sampler2D paving;uniform mat4 uMirror;uniform float uTime;
 ${noise}
 ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
 vec3 P=vWorld;
 vec2 paper=vec2(P.x+P.z*.53,P.y+P.z*.91);
 vec3 albedo=diffuseColor.rgb;
 vec3 key=reflectedLight.directDiffuse/max(vec3(.001),albedo);
 float shade=smoothstep(.045,.16,key.r);
 float rough=fbm(paper*2.31)*.6+fbm(paper*14.)*.4;
 float brush=(n2(paper*vec2(56.,92.))-.5)*(1.-smoothstep(.009,.048,length(fwidth(paper))));
 vec3 cool=albedo*vec3(.34,.425,.575)+vec3(.009,.015,.036);
 vec3 warm=albedo*(vec3(.88,.83,.72)+.42*key)+vec3(.012,.006,.002);
 outgoingLight=mix(cool,warm,shade*.9+.1);
 outgoingLight*=.83+.315*rough+.109*brush;
 if(albedo.r>albedo.b*1.82&&albedo.r>albedo.g*1.43&&albedo.r<.75)outgoingLight*=.82+.27*fbm(paper*vec2(92.,6.))+.12*brush;

 ${
   kind === 'plain'
     ? `
 vec3 N=inverseTransformDirection(normal,viewMatrix);
 vec2 wallUV=vec2(abs(N.x)>.65?P.z:P.x,abs(N.y)>.65?P.z:P.y);
 vec3 finish=texture2D(masonry,wallUV*.31).rgb-.5;
 float timber=smoothstep(1.27,1.8,albedo.r/max(.004,albedo.g));
 outgoingLight*=clamp(1.+mix(.55*finish.r,.84*finish.b,timber),.59,1.43);
 if(albedo.b>albedo.r*1.28&&albedo.b>.068&&abs(N.y)<.2){
   vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
   float lake=smoothstep(.02,.13,ray.y+.063*sin(ray.x*17.));
   outgoingLight=mix(outgoingLight,mix(vec3(.047,.064,.067),vec3(.4,.58,.72),lake),.16+.25*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.));
 }
 `
     : kind === 'room'
       ? `
 // Warm diffuse bounce and deep contact at corners. No per-frame noise.
 float foot=1.-smoothstep(.09,.6,P.y);
 float edge=smoothstep(.38,.50,max(abs(vLocal.x),abs(vLocal.z)));
 outgoingLight*=vec3(1.24,1.04,.82)-.21*foot*edge;
 outgoingLight+=albedo*vec3(.15,.083,.02)*smoothstep(.4,2.6,P.y);
 if(P.y>2.21 && albedo.r>.98 && albedo.g>.67 && albedo.b<.33)
  outgoingLight=vec3(1.35,.72,.235)*(.86+.23*normal.z);
 `
       : kind === 'flowers' || kind === 'leaves'
         ? `
 outgoingLight=mix(outgoingLight,albedo*(.86+.28*rough),.27);
 outgoingLight+=vec3(.027,.016,.0)*smoothstep(.57,.79,rough);
 `
         : ''
 }

 ${
   kind == 'car'
     ? `
 float edge=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),4.);
 vec3 Rw=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
 float skyref=smoothstep(.05,.3,Rw.y);
 outgoingLight+=vec3(.46,.72,1.)*(.13*skyref+.33*edge)+.06*smoothstep(.64,.82,Rw.y);
 if(albedo.b>albedo.r*1.7 && albedo.b>.095 && vLocal.y>.89){
  vec2 p=vec2(vLocal.x,vLocal.y);
  float line=p.y+.39*p.x;
  float glare=smoothstep(1.179,1.184,line)-smoothstep(1.24,1.245,line)+smoothstep(1.265,1.27,line)-smoothstep(1.276,1.285,line);
  float head=1.-smoothstep(.09,.1,length((vec2(abs(p.x),p.y)-vec2(.334,1.123))*vec2(.85,.92)));
  head=max(head,(1.-smoothstep(.12,.13,abs(abs(p.x)-.32)))*(1.-smoothstep(1.06,1.09,p.y)));
  outgoingLight=mix(vec3(.037,.086,.135),vec3(.263,.425,.522),smoothstep(.97,1.51,p.y))*(1.-.48*head)+vec3(.08,.104,.109)*glare;
 }
 if(albedo.g>.72&&albedo.b>.80&&albedo.r<.79&&vLocal.y<.9){
   if(vLocal.z>.25)outgoingLight=mix(vec3(.51,.026,.021),vec3(1.,.14,.056),smoothstep(.66,.85,vLocal.y))+vec3(1.,.62,.21)*(1.-smoothstep(.01,.024,abs(vLocal.y-.71)));
   else outgoingLight=mix(vec3(.36,.44,.48),vec3(1.,.97,.78),smoothstep(.61,.65,vLocal.y));
 }
 if(albedo.r>albedo.g*3.5)outgoingLight*=vec3(1.,.72,.66);

 `
     : ''
 }
 ${
   kind == 'stone' || kind == 'road'
     ? `
 vec3 grit=texture2D(paving,P.xz*.281).rgb-.5;
 float grainRoad=${kind === 'road' ? 'grit.r' : 'grit.g'};
 outgoingLight*=clamp(1.+1.21*grainRoad+.53*grit.b,.52,1.52);
 float pool=fbm(P.xz*vec2(1.8,.77))*.65+fbm(P.xz*vec2(4.,12.))*.35;
 float line=abs(fract(P.z*.34)-.5);
 float patches=fbm(P.xz*vec2(.6,.31));
 float bits=mix(n2(P.xz*64.),.5,smoothstep(.014,.085,length(fwidth(P.xz))));
 outgoingLight*=.84+.24*bits+.18*patches;
 ${
   kind == 'road'
     ? `
 float seam=1.-smoothstep(.002,.008,line+.007*n2(P.xz*6.));
 outgoingLight*=1.-seam*.14;
 outgoingLight+=vec3(.032,.01,.0)*sin(P.z*.45);
 `
     : ''
 }
 vec4 q=uMirror*vec4(P,1.);vec2 uv=q.xy/q.w*.5+.5;
 uv+=vec2(.004*(pool-.5),.125*(pool-.5)+.01*(bits-.5));
 vec3 reflected=texture2D(uReflection,clamp(uv,.002,.998)).rgb;
 float wet=smoothstep(.43,.58,pool*.65+patches*.35);
 outgoingLight=mix(outgoingLight,reflected,(.05+wet*.40)*(1.-smoothstep(14.,31.,cameraPosition.y))*${kind == 'road' ? '1.' : '.52'});
 outgoingLight+=vec3(1.,.93,.75)*smoothstep(.71,.79,pool)*shade*.35;
 `
     : ''
 }
 #include <opaque_fragment>
 `,
        )
    }
    return m
  }
  const blockMat = ink(),
    roomMat = ink('room'),
    stoneMat = ink('stone'),
    roadMat = ink('road'),
    vehicleMat = ink('car')
  function mesh(g, m, parent = group, cast = true) {
    const o = new T.Mesh(g, m)
    o.castShadow = cast
    o.receiveShadow = true
    parent.add(o)
    return o
  }
  const sets = new Map(),
    boxGeo = new T.BoxGeometry(),
    sphereGeo = new T.SphereGeometry(1, 10, 7),
    rockGeo = new T.DodecahedronGeometry(1),
    cylGeo = new T.CylinderGeometry(1, 1, 1, 9),
    taper = new T.CylinderGeometry(0.63, 1, 1, 8)
  let interior = false
  let skew = 0,
    origin = 0,
    laying = false,
    shopScale = 1,
    frontX = 0
  const dummy = new T.Object3D(),
    UP = new V(0, 1, 0)
  function put(g, col, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, m = blockMat) {
    if (interior && m === blockMat) m = roomMat
    let ss = sets.get(m)
    if (!ss) sets.set(m, (ss = new Map()))
    let bins = ss.get(g)
    if (!bins) ss.set(g, (bins = new Map()))
    const zone = Math.floor((z + 9) / 59)
    let batch = bins.get(zone)
    if (!batch) bins.set(zone, (batch = []))
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    if (rx.isQuaternion) dummy.quaternion.copy(rx)
    else dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.updateMatrix()
    const mat = dummy.matrix.clone(),
      v = mat.elements
    // Align terrace houses to the tangent of the lake road.
    if (shopScale !== 1 && v[12] > frontX) {
      v[12] = frontX + (v[12] - frontX) * shopScale
      v[0] *= shopScale
      v[4] *= shopScale
      v[8] *= shopScale
    }
    if (skew) {
      v[12] += skew * (z - origin)
      v[0] += skew * v[2]
      v[4] += skew * v[6]
      v[8] += skew * v[10]
    }
    if (laying && g === boxGeo) {
      const dz = d * Math.cos(ry)
      const offset = x - bend(-z),
        lo = route.road(-z - dz * 0.5, offset),
        hi = route.road(-z + dz * 0.5, offset)
      v[0] = w * route.width(-z)
      v[2] = 0
      v[10] = dz
      v[8] = lo - hi
      v[12] = (lo + hi) * 0.5
    }
    batch.push([mat, new C(col)])
  }
  function box(...a) {
    put(boxGeo, ...a)
  }
  function bulb(...a) {
    put(sphereGeo, ...a)
  }
  function rod(c, p, q, r, t = false) {
    const a = new V(...p),
      b = new V(...q),
      d = b.clone().sub(a),
      mid = a.add(b).multiplyScalar(0.5)
    put(
      t ? taper : cylGeo,
      c,
      ...mid.toArray(),
      r,
      d.length(),
      r,
      new T.Quaternion().setFromUnitVectors(UP, d.normalize()),
    )
  }
  const hide = []
  function combine() {
    for (const [m, geos] of sets)
      for (const [geo, bins] of geos)
        for (const b of bins.values()) {
          const inst = m.clone()
          inst.onBeforeCompile = m.onBeforeCompile
          inst.customProgramCacheKey = m.customProgramCacheKey
          inst.vertexColors = false
          const o = new T.InstancedMesh(geo, inst, b.length)
          for (let i = 0; i < b.length; i++) {
            o.setMatrixAt(i, b[i][0])
            o.setColorAt(i, b[i][1])
          }
          o.castShadow =
            m === roomMat || m === blockMat || m === leafMat || m === flowerMat
          o.receiveShadow = true
          group.add(o)
          if (m === stoneMat || m === roadMat) hide.push(o)
        }
    sets.clear()
  }
  function tex(w, h, draw) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d'), w, h)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    return map
  }
  skyMap.colorSpace = T.SRGBColorSpace
  skyMap.wrapS = T.MirroredRepeatWrapping
  const sky = mesh(
    new T.SphereGeometry(1700, 48, 26),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sky: { value: skyMap }, day: { value: 0 } },
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D sky;uniform float day;varying vec3 v;
 void main(){vec3 r=normalize(v);float a=atan(r.x,-r.z);
 float skyU=.59+a*.67+.023*sin(11.*a)*smoothstep(.45,1.7,abs(a));
 float wrap=sign(a)*6.2831853*.67;
 float skyV=asin(clamp(r.y,-1.,1.))*(2.68+.32*sin(3.*a)*smoothstep(.55,1.55,abs(a)))+.06;
 vec2 uv=vec2(skyU,skyV);
 float top=smoothstep(.71,1.05,uv.y);uv.y=min(uv.y,.999);
 vec3 cloud=mix(texture2D(sky,uv).rgb,texture2D(sky,uv-vec2(wrap,0.)).rgb,.5*smoothstep(2.68,3.14159,abs(a)));
 vec3 tint=mix(cloud,mix(vec3(.016,.132,.53),vec3(.008,.078,.34),smoothstep(.38,1.,r.y)),top); tint=mix(vec3(.82,.94,1.),tint,smoothstep(-.08,.24,uv.y));
 float horizon=1.-smoothstep(.0,.52,r.y);
 if(day>1.5)tint=tint*vec3(.13,.19,.39)+vec3(.16,.065,.087)*horizon;
 else if(day>.5)tint=tint*vec3(1.,.68,.63)+vec3(.49,.164,.046)*horizon;
 gl_FragColor=vec4(tint,1.);
 #include <colorspace_fragment>
 }`,
    }),
    scene,
    false,
  )
  sky.renderOrder = -10
  function mountains() {
    const { p, w, h } = catalog.dem,
      dem = new Int16Array(data.buffer, p, w * h)
    const pos = [],
      colors = [],
      idx = [],
      a = route.heading
    const terrain = new T.BufferGeometry()
    const col = new C(),
      mist = new C(0xb2d8ff),
      shade = new C(0x24599c),
      grass = new C(0x79ac98)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          e = i - 41,
          n = 125 - j,
          H = dem[k],
          r = Math.hypot(e, n)
        const x = e * Math.cos(a) - n * Math.sin(a),
          z = -e * Math.sin(a) - n * Math.cos(a)
        pos.push(x * 2.9, ((H - 4) * 2.9) / 68.8 - 1.15, z * 2.9)
        const s =
          (H - (dem[k - w + 1] || H)) * 0.013 + (H - (dem[k + 1] || H)) * 0.007
        const L = clamp(0.39 + s + rand(-0.1, 0.1), 0, 1)
        col
          .copy(shade)
          .lerp(grass, L * 0.86)
          .multiplyScalar(0.52 + 0.75 * L + Math.sin(k * 705.3) * 0.105)
        col.lerp(mist, clamp((r - 48) / 425, 0.02, 0.82) * 0.86)
        colors.push(col.r, col.g, col.b)
        if (
          i &&
          j &&
          r > 42 &&
          x < Math.max(25, -z * 2.6 + 40) &&
          Math.max(H, dem[k - 1], dem[k - w], dem[k - w - 1]) > 1
        )
          idx.push(k - w - 1, k - 1, k, k - w - 1, k, k - w)
      }
    terrain.setIndex(idx)
    terrain.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    terrain.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const relief = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      fog: false,
    })
    relief.onBeforeCompile = (S) => {
      S.vertexShader =
        'varying vec3 vTerrain;\n' +
        S.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vTerrain=position;',
        )
      S.fragmentShader =
        'varying vec3 vTerrain;\n' +
        noise +
        S.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
    vec2 xy=vec2(atan(vTerrain.x,-vTerrain.z)*385.,vTerrain.y*1.7+vTerrain.z*.017);
    float n=fbm(xy*.31);float pat=n2(xy*1.2);
    outgoingLight*=.79+n*.29+pat*.13;
    outgoingLight+=vec3(.022,.048,.024)*smoothstep(.49,.56,n);
    float shore=1.-smoothstep(-.72,.55,vTerrain.y);
    float town=step(.58,hash21(floor(xy*vec2(1.6,1.))))*smoothstep(.42,.6,fbm(xy*.09));
    outgoingLight=mix(outgoingLight,vec3(.76,.86,.95),.78*shore*town);
    #include <opaque_fragment>
  `,
        )
    }
    const o = mesh(terrain, relief, scene, false)
    return o
  }
  const hills = mountains()
  hills.scale.setScalar(12)
  sky.scale.setScalar(18)
  const samples = new Uint8Array(4096 * 4)
  for (let i = 0; i < 4096; i++) {
    const v = Math.round(clamp(shore(i * 0.5 - 1024) + 256, 0, 511.99) * 128)
    samples[i * 4] = v >> 8
    samples[i * 4 + 1] = v & 255
    samples[i * 4 + 3] = 255
  }
  const coastMap = new T.DataTexture(samples, 4096, 1)
  coastMap.minFilter = coastMap.magFilter = T.LinearFilter
  coastMap.needsUpdate = true
  const lake = mesh(
    new T.PlaneGeometry(49000, 49000),
    new T.ShaderMaterial({
      uniforms: {
        coast: { value: coastMap },
        uMirror: reflect,
        uReflection: { value: refl.texture },
        uTime: clock,
      },
      vertexShader: `varying vec3 P;void main(){P=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
      fragmentShader: `uniform sampler2D coast;varying vec3 P;uniform mat4 uMirror;uniform sampler2D uReflection;uniform float uTime;
 ${noise}
 void main(){
 vec3 eye=P-cameraPosition;float d=length(eye);float t=uTime*.46;
 vec2 uv=vec2(P.x,P.z)*vec2(1.46,3.65);
 float side=abs(normalize(P.xz-cameraPosition.xz).x);
 uv+=vec2(.14*sin(P.z*1.8),.27*sin(P.x*1.64));
 vec2 w=vec2(n2(uv*.34+t*.32),n2(uv*.67-t*.2));
 float wave=fbm(uv+w*1.4+vec2(t,t*.25)); float ridge=n2(uv*2.+w*2.7-vec2(t,.4*t));
 float far=smoothstep(12.,120.,d);
 float value=mix(wave*.74+ridge*.26,n2(uv*.15+w*.6+t*.17),far*.78);
 float fade=smoothstep(34.,114.,d);
 value=mix(value,.52,.32*fade);
 vec3 water=mix(vec3(.016,.43,.54),vec3(.027,.302,.67),smoothstep(7.,41.,d));
 water*=.62+value*.54+.23*smoothstep(.50,.53,value);
 water+=vec3(.07,.22,.20)*smoothstep(.61,.65,value);
 vec4 rp=uMirror*vec4(P.x,0.,P.z,1.);vec2 st=rp.xy/rp.w*.5+.5;
 st+=vec2(.05*(w.x-.5),.1*(wave-.5)+.03*(ridge-.5));
 vec3 ref=texture2D(uReflection,clamp(st,.002,.998)).rgb;
 water=mix(water,ref,.18+far*.18);
 float glint=wave*.64+ridge*.36;
 float edge=clamp(fwidth(glint)*.62,.031,.145);
 float spar=smoothstep(.729-edge+.037*side,.75+edge+.037*side,glint);
 water+=vec3(1.55,1.47,1.25)*spar*(1.-far)*(1.-.84*fade)*(1.-.22*side);
 float bank=smoothstep(40.,500.,d);
 water=mix(water,vec3(.4,.74,.93),bank*.62);
 float high=smoothstep(4.,42.,abs(cameraPosition.y));
 if(high>.001){
  vec2 coastCode=texture2D(coast,vec2((1024.-P.z+.25)/2048.,.5)).rg;
  float boundary=dot(coastCode,vec2(510.,1.9921875))-256.;
  float swirl=fbm(P.xz*.041+vec2(t*.011,.0))-.5;
  float shallow=max(0.,boundary-P.x);
  float shelf=shallow+swirl*min(75.,shallow*1.6);
  float patches=fbm(P.xz*.013);
  vec3 blue=mix(vec3(.023,.637,.573),vec3(.008,.36,.589),smoothstep(3.,71.,shelf));
  blue=mix(blue,vec3(.013,.174,.423),smoothstep(35.,221.,shelf));
  blue=mix(blue,vec3(.372,.859,.675),.83*(1.-smoothstep(.35,9.,shelf)));
  blue*=.787+.362*patches+.31*swirl;
  float chop=fbm(P.xz*vec2(.48,1.53)+vec2(t*.17,t*.12));
  float wisps=fbm(P.xz*vec2(.076,.12)+vec2(.025*t,.06*t));
  float white=smoothstep(.654,.78,chop*.71+.29*wisps);
  float micro=1.-smoothstep(105.,580.,d);
  float bands=smoothstep(.548,.704,wisps)*smoothstep(.46,.67,chop);
  blue+=vec3(.58,.77,.85)*micro*(white*.8+bands*.33+.057*(chop-.45));
  blue=mix(blue,vec3(.872,.993,.935),.7*(1.-smoothstep(.6,1.7,shelf))*(.69+.24*sin(t*1.31+P.z*.67)));
  float sunWake=pow(max(.0,1.-abs((P.x+P.z*.54+58.)/96.)),3.);
  blue+=vec3(.89,.88,.78)*sunWake*(.061+1.24*white+.31*bands)*micro;
  blue=mix(blue,vec3(.49,.749,.94),smoothstep(360.,3400.,d)*.83);
  water=mix(water,blue,high);
 }
 gl_FragColor=vec4(water,1.);
 #include <colorspace_fragment>
 }`,
    }),
    scene,
    false,
  )
  lake.rotation.x = -pi / 2
  lake.position.set(0, -0.83, 0)
  hide.push(lake)
  // Coordinates use x across the road, s increasing towards the next bend.
  const yaw = (s) => Math.atan((bend(s - 1) - bend(s + 1)) * 0.5)
  const sand = [0xe3cbb1, 0xd4c3ac, 0xe5d3bd, 0xd7c8b9, 0xbdbbc0, 0xeddbbf],
    stone = [0xc2b8ab, 0xcdbfb5, 0xb4b2ad, 0x998f8b]
  function lane(start = -6, end = 123) {
    laying = true
    for (let s = start; s < end; s += 1) {
      const x = bend(s),
        a = yaw(s),
        len = 1 / Math.cos(a)
      box(0x918a87, x, -0.07, -s, 5.62, 0.14, len + 0.018, 0, a, 0, roadMat)
      for (let side of [-1, 1]) {
        const span = side == 1 ? 5.25 : 2.4
        box(
          0x968c87,
          x + side * (2.8 + span / 2),
          -0.08,
          -s,
          span,
          0.325,
          len + 0.1,
          0,
          a,
        )
        for (let j = 0; j < (side == 1 ? 4 : 3); j++) {
          const z = s + (j % 2) * 0.38,
            width = span / (side == 1 ? 4 : 3)
          box(
            pick(sand),
            bend(z) + side * (2.8 + width * (j + 0.5)),
            0.092,
            -z,
            width - 0.008,
            0.04,
            len - 0.012,
            0,
            a,
            0,
            stoneMat,
          )
        }
        box(
          pick(stone),
          x + side * 2.8,
          0.01,
          -s,
          0.19,
          0.21,
          len - 0.008,
          0,
          a,
        )
        box(
          0xe8cdb0,
          x + side * 2.57,
          0.004,
          -s,
          0.068,
          0.005,
          len + 0.01,
          0,
          a,
        )
      }
      box(pick(sand), x - 5.14, 0.086, -s, 0.28, 0.18, len - 0.012, 0, a)
      for (let j = 0; j < 3; j++)
        box(
          pick(stone),
          x - 5.1,
          -j * 0.32 - 0.165,
          -s + (j % 2) * 0.41,
          0.4,
          0.309,
          len - 0.014,
          0,
          a,
        )
      if ((s > 0 || s < 0) && s % 4 === 0)
        box(0xfff3ca, x, 0.005, -s, 0.082, 0.009, 1.45, 0, a)
      if (Math.abs(s) < 90)
        for (let j = 0; j < 5; j++) {
          let q = rand(0.08, 0.49)
          put(
            rockGeo,
            pick([0x7b828c, 0x79797a, 0x939797, 0xb7a791]),
            x - rand(5.23, 5.78),
            rand(-1, -0.67),
            -s + rand(-0.5, 0.5),
            q,
            q * 0.81,
            q * 1.1,
            rand(),
            rand(),
            rand(),
          )
        }
    }
    laying = false
  }

  lane(min - 14, max + 15)
  function boat(x, s, a, scale, tied = true) {
    let p = (u, y, z) => [
      x + scale * (u * Math.cos(a) + z * Math.sin(a)),
      -0.84 + scale * y,
      -s + scale * (z * Math.cos(a) - u * Math.sin(a)),
    ]
    let points = [],
      colors = []
    function plank(A, B, C1, D, c) {
      for (let t of [A, B, C1, A, C1, D]) {
        points.push(...t)
        colors.push(...new C(c).toArray())
      }
    }
    const hull = (j, side, y) => {
      let u = j / 7 - 1
      return p(
        side * (0.66 - 0.595 * u * u) * (0.81 + 0.38 * y),
        y + 0.16 * u * u,
        u * 2.03,
      )
    }
    for (let j = 0; j < 14; j++) {
      plank(
        hull(j, -1, 0.11),
        hull(j + 1, -1, 0.11),
        hull(j + 1, 1, 0.11),
        hull(j, 1, 0.11),
        0x5a4336,
      )
      for (let side of [1, -1]) {
        for (let [y, y1, c] of [
          [-0.18, 0.16, 0x284d56],
          [0.16, 0.44, 0x098e9a],
          [0.44, 0.52, 0xf6ac50],
        ]) {
          plank(
            hull(j, side, y),
            hull(j + 1, side, y),
            hull(j + 1, side, y1),
            hull(j, side, y1),
            c,
          )
        }
        rod(
          0x935539,
          hull(j, side, 0.52),
          hull(j + 1, side, 0.52),
          0.041 * scale,
        )
        if (j % 2 === 0)
          rod(0xac7542, hull(j, side, 0.11), hull(j, side, 0.52), 0.023 * scale)
      }
    }
    for (let j of [3, 7, 11]) {
      plank(
        hull(j, -1, 0.375),
        hull(j + 1, -1, 0.375),
        hull(j + 1, 1, 0.375),
        hull(j, 1, 0.375),
        0xe7b56e,
      )
    }
    let g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    mesh(g, blockMat)
    rod(0x8a593c, p(-0.36, 0.45, -0.8), p(-0.41, 1.96, -0.8), 0.035 * scale)
    rod(0xce9250, p(-0.34, 0.55, 1.48), p(0.34, 0.55, -1.27), 0.047 * scale)
    if (tied && scale > 0.8)
      rod(0x74523b, p(0, 0.6, -2), [bend(s + 2) - 5.21, 0.13, -s - 2], 0.014)
  }
  // Hand-painted foliage stamps on intersecting branches. Stable shapes and mipmaps.
  function leaves(flowers) {
    const texA = tex(256, 256, (c, w, h) => {
      for (let i = 0; i < 205; i++) {
        const a = rand(0, 6.29),
          r = Math.sqrt(rand()),
          x = 128 + Math.sin(a) * r * 110,
          y = 130 + Math.cos(a) * r * 98
        const b = clamp(
          Math.round(156 + (1 - y / 220) * 80 + rand(-37, 44)),
          92,
          255,
        )
        c.fillStyle = 'rgb(' + b + ',' + b + ',' + b + ')'
        c.beginPath()
        c.ellipse(x, y, rand(9, 19), rand(4.5, 13), rand(-1.4, 1.4), 0, pi * 2)
        c.fill()
        if (flowers && i % 4 === 0) {
          c.fillStyle = '#fff5d0'
          c.fillRect(x, y, 4, 4)
        }
      }
    })
    const m = ink(flowers ? 'flowers' : 'leaves', {
      map: texA,
      alphaTest: 0.34,
      alphaToCoverage: renderer.getContext().getContextAttributes().antialias,
    })
    m.shadowSide = T.DoubleSide
    return m
  }
  const leafMat = leaves(false),
    flowerMat = leaves(true),
    leafPlane = new T.PlaneGeometry(1, 1),
    greens = [0x80b746, 0x638e39, 0x9fc84b, 0x407f40, 0x588842, 0xb2c939],
    flowers = [0xc92963, 0xff5482, 0xfe237a, 0xff81aa, 0xff92ba, 0xf63894]
  function foliage(x, y, z, r, col, m = leafMat) {
    const a = rand(-1.45, 1.45)
    put(
      leafPlane,
      col,
      x,
      y,
      z,
      r,
      r * rand(0.63, 0.98),
      1,
      -rand(0.26, 1.12),
      a,
      rand(-0.6, 0.6),
      m,
    )
    put(
      leafPlane,
      col,
      x,
      y,
      z,
      r * 0.96,
      r * 0.81,
      1,
      -rand(0.2, 0.83),
      a + 1.57,
      rand(-0.5, 0.5),
      m,
    )
  }
  function cascade(x, y, z, size, detail = 1) {
    for (let i = 0; i < Math.floor(18 * detail); i++) {
      const dx = rand(-0.34, 0.31) * size,
        dz = rand(-0.93, 0.93) * size
      const len = rand(0.25, 1.71) * size * (1 - 0.52 * Math.abs(dz / size))
      if (size < 0.7)
        rod(
          0x476d37,
          [x, y - 0.75, z],
          [x + dx - 0.27 * size, y + 0.29, z + dz],
          0.019,
        )
      else
        rod(
          0x695236,
          [x + 0.38, y - 0.21, z],
          [x + dx - 0.25 * size, y + 0.27, z + dz],
          0.02,
        )
      rod(
        0x4a6c2b,
        [x + dx - 0.27 * size, y + 0.29, z + dz],
        [x + dx - 0.12 * size, y + 0.28 - len, z + dz],
        0.012,
        true,
      )
      for (let j = 0; j < 6; j++) {
        let k = j / 5,
          c = rand() < 0.61 || (i % 3 === 0 && j > 1)
        foliage(
          x + dx - 0.29 * size * Math.sin(1.6 + k) + rand(-0.09, 0.09),
          y + 0.28 - len * k,
          z + dz + rand(-0.17, 0.17),
          (rand(0.29, 0.66) * size * (1 - 0.54 * k)) / Math.sqrt(detail),
          pick(c ? flowers : greens),
          c ? flowerMat : leafMat,
        )
      }
    }
  }
  // White-plastered homes. Individually modelled rails, swept ridge ends and grey tiled eaves.
  const dark = 0x563833,
    wood = 0x9e5434,
    lightWood = 0xcd8955,
    indigo = 0x394769,
    cream = 0xfff5d9
  const roof = [0x434862, 0x435274, 0x525d77, 0x384360, 0x5e657d],
    glass = [0x2e4660, 0x557489, 0x40627b, 0x29384a, 0x596879]
  function paintedSign(word, x, y, z, vert, variant = 0) {
    const map = tex(vert ? 320 : 768, vert ? 576 : 202, (c, w, h) => {
      c.fillStyle = ['#266382', '#ac4825', '#69402b'][variant % 3]
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 330; i++) {
        c.fillStyle = pick(['#51291524', '#fbb45816'])
        c.fillRect(rand(0, w), rand(0, h), rand(5, 160), rand(1, 5))
      }
      c.strokeStyle = '#ffcc8a'
      c.lineWidth = 4
      c.strokeRect(10, 10, w - 20, h - 20)
      c.fillStyle = '#fff8e0'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font =
        'bold ' +
        (vert ? 218 : 128) +
        'px "Kaiti SC","STKaiti","Songti SC",serif'
      if (vert) [...word].forEach((a, j) => c.fillText(a, w / 2, 152 + 259 * j))
      else c.fillText(word, w / 2, h * 0.56)
    })
    const w = vert ? 0.87 : 2.37,
      h = vert ? 1.51 : 0.646
    const sign = mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, side: T.DoubleSide }),
    )
    sign.position.set(x + (z - origin) * skew, y, z)
    sign.rotation.y = vert ? 0 : -pi / 2 + Math.atan(skew)
    if (vert) {
      const back = mesh(sign.geometry, sign.material)
      back.position.set(x + (z - 0.16 - origin) * skew, y, z - 0.16)
      back.rotation.y = pi
    }
    if (vert) {
      box(dark, x, y, z - 0.08, w + 0.076, h + 0.076, 0.15)
      box(dark, x + 0.79, y + 0.96, z - 0.08, 2.82, 0.103, 0.13)
      rod(
        dark,
        [x + 1.4, y + 1.65, z - 0.08],
        [x + 0.62, y + 0.96, z - 0.08],
        0.044,
      )
      for (let dx of [-0.27, 0.27])
        rod(
          indigo,
          [x + dx, y + 0.94, z - 0.08],
          [x + dx, y + 0.76, z - 0.08],
          0.018,
        )
    } else box(dark, x + 0.07, y, z, 0.13, h + 0.06, w + 0.09)
  }
  function parasol(x, s, r) {
    obstacle(x, s, 0.63, 0.65, 2.45)
    for (let j of [-1, 1]) obstacle(x, s + 0.93 * j, 0.26, 0.26)
    const y = 2.38,
      z = -s
    rod(0x966041, [x, 0.1, z], [x, y + 0.5, z], 0.041)
    bulb(0x644835, x, 0.12, z, 0.33, 0.08, 0.33)
    for (let i = 0; i < 12; i++) {
      const a = (i * pi) / 6,
        b = ((i + 1) * pi) / 6
      const p = (t) => [x + r * Math.cos(t), y, z + r * Math.sin(t)]
      const tri = new T.BufferGeometry()
      const points = [
        [x, y + 0.54, z],
        p(a),
        p(b),
        p(a),
        p(b),
        [p(a)[0], y - 0.13, p(a)[2]],
        p(b),
        [p(b)[0], y - 0.13, p(b)[2]],
        [p(a)[0], y - 0.13, p(a)[2]],
      ]
      tri.setAttribute(
        'position',
        new T.Float32BufferAttribute(points.flat(), 3),
      )
      tri.setAttribute(
        'color',
        new T.Float32BufferAttribute(
          Array(9)
            .fill(new C(i % 2 ? 0xffedc8 : 0xffdeb0).toArray())
            .flat(),
          3,
        ),
      )
      tri.computeVertexNormals()
      mesh(tri, blockMat)
      rod(wood, [x, y + 0.52, z], p(a), 0.014)
    }
    bulb(wood, x, y + 0.57, z, 0.085, 0.08, 0.085)
    put(cylGeo, lightWood, x, 0.84, z, 0.67, 0.092, 0.67)
    put(cylGeo, 0x6d4e3c, x + 0.25, 0.959, z + 0.27, 0.061, 0.156, 0.061)
    bulb(0x6b9248, x + 0.25, 1.056, z + 0.27, 0.115, 0.105, 0.11)
    put(cylGeo, 0xfff4d5, x - 0.36, 0.946, z - 0.19, 0.072, 0.108, 0.072)
    for (let j of [-1, 1]) {
      let p = z + j * 0.88
      box(wood, x, 0.55, p, 0.49, 0.08, 0.44)
      box(wood, x, 0.96, p + j * 0.21, 0.49, 0.12, 0.06)
      for (let a of [-0.188, 0.188])
        box(dark, x + a, 0.739, p + j * 0.21, 0.057, 0.44, 0.048)
      for (let u of [-0.19, 0.19])
        for (let v of [-0.18, 0.18])
          box(dark, x + u, 0.34, p + v, 0.046, 0.47, 0.046)
    }
  }
  const prints = [0, 1, 2].map(
    (i) =>
      new T.MeshBasicMaterial({
        map: tex(640, 352, (c, w, h) => printLandscape(c, w, h, i)),
      }),
  )
  function home(lot) {
    const { i: index, s, width: length, floors, label, depth } = lot
    const z = -s,
      x = lot.x,
      h = 3.75 + 3.09 * (floors - 1),
      W = length
    origin = z
    skew = -Math.tan(route.yaw(s))
    shopScale = depth / 8.7
    frontX = x

    const style = character(lot.seed, true),
      timber = style.beam,
      wall = style.lime
    box(wall, x + 4.35, (h + 2.9) / 2, z, 8.7, h - 3.34, W - 0.09)
    // Open bays. Furniture is arranged along the walls, with a continuous
    // line of sight from the courtyard to the lake.
    const ink = [0x635962, 0x50606b, 0xaf6041, 0xb98354, 0x64807a, 0xd7b47d]
    const grain = randomStream(lot.seed)
    interior = true
    const floor = index % 2 ? 0xc49569 : 0xd4b990
    box(floor, x + 4.35, 0.043, z, 8.7, 0.17, W)
    for (let k = 0; k < 18; k++)
      box(0x986e53, x + 4.35, 0.128, z + W * (k / 18 - 0.5), 8.68, 0.003, 0.012)
    for (const part of room(lot)) {
      const { kind, u, v, w, d, bottom, top } = part
      const a = x + u,
        b = z - v
      const full = (col) =>
        box(col, a, (top + bottom) / 2, b, w, top - bottom, d)
      if (kind === 'wall') {
        if (u === 0) {
          box(wall, a + 0.08, 1.59, b, 0.13, 3.17, d)
          // Latticed panel faces the room, leaving the original exterior glazing clear.
          box(timber, a + 0.18, 1.52, b, 0.09, 2.95, d)
          const panel = d * 0.68
          box(0xeacb93, a + 0.24, 1.69, b, 0.052, 1.64, panel)
          for (let j = -4; j <= 4; j++)
            box(dark, a + 0.28, 1.69, b + (j * panel) / 8, 0.04, 1.69, 0.046)
          for (let j = -2; j <= 2; j++)
            box(wood, a + 0.29, 1.69 + j * 0.4, b, 0.04, 0.045, panel + 0.08)
          if (index % 3 === 1)
            box(
              timber,
              a - 0.1,
              1.56,
              b - Math.sign(b - z) * (d / 2 - 0.36),
              0.2,
              2.98,
              0.72,
            )
        } else full(wall)
        box(0x7d5945, a, 0.31, b, w + 0.03, 0.43, d + 0.03)
        if (u !== 0) {
          box(wood, a, 1.01, b, w + 0.074, 0.085, d + 0.074)
          for (let j = -3; j <= 3; j++) {
            if (d > w)
              box(timber, a - 0.137, 1.98, b + j * d * 0.155, 0.06, 2.1, 0.085)
            else box(timber, a + j * w * 0.155, 1.98, b, 0.1, 2.1, 0.25)
          }
        }
        if (u === 8.6 && !lot.yard && !lot.arcade) {
          box(timber, a - 0.161, 1.68, b, 0.08, 1.58, 2.72)
          box(0xf5dca3, a - 0.21, 1.68, b, 0.03, 1.39, 2.53)
          const print = mesh(leafPlane, prints[index % 3], group, false)
          print.position.set(x + shopScale * (u - 0.27), 1.68, z)
          print.rotation.y = -pi / 2 + Math.atan(skew)
          print.scale.set(2.36 * Math.hypot(1, skew), 1.25, 1)
        }
      } else if (kind === 'shelf') {
        put(
          leafPlane,
          0x392c39,
          a,
          0.14,
          b + 1.1,
          w + 1.62,
          3.9,
          1,
          -pi / 2,
          0,
          0,
          aoMat,
        )
        full(0x503a34)
        for (let j = 0; j < 5; j++) {
          const y = 0.27 + 0.45 * j
          box(lightWood, a, y, b + 0.035, w + 0.08, 0.055, d + 0.08)
          for (let k = 0; k < 27; k++) {
            const height = grain(0.18, 0.39)
            box(
              ink[Math.floor(grain(0, ink.length))],
              a + (k - 13) * 0.217,
              y + 0.03 + height / 2,
              b + 0.299,
              grain(0.1, 0.197),
              height,
              0.124,
            )
          }
        }
      } else if (kind === 'table' || kind === 'seat') {
        box(timber, a, top - 0.053, b, w, 0.106, d)
        for (const i of [-1, 1])
          for (const j of [-1, 1])
            box(
              wood,
              a + i * (w / 2 - 0.09),
              top * 0.5,
              b + j * (d / 2 - 0.09),
              0.08,
              top - 0.084,
              0.08,
            )
        put(
          leafPlane,
          0x372537,
          a,
          0.134,
          b,
          w * 2.15,
          d * 2.1,
          1,
          -pi / 2,
          0,
          0,
          aoMat,
        )
        if (kind === 'table') {
          put(taper, 0x9c6339, a, top + 0.11, b, 0.145, 0.234, 0.145, 0, 0, pi)
          for (let k = -1; k <= 1; k++) {
            rod(
              0x556a37,
              [a, top + 0.22, b],
              [a + 0.12 * k, top + 0.51, b + 0.08 * k],
              0.014,
            )
            bulb(
              index % 2 ? 0xffbb59 : 0xf38088,
              a + 0.12 * k,
              top + 0.51,
              b + 0.08 * k,
              0.089,
              0.075,
              0.083,
            )
          }
          for (const j of [-1, 1])
            put(
              cylGeo,
              cream,
              a + 0.4 * j,
              top + 0.073,
              b + 0.18,
              0.083,
              0.14,
              0.083,
            )
        }
      } else if (kind === 'counter') {
        full(timber)
        box(lightWood, a, top, b, w + 0.14, 0.1, d + 0.12)
        for (let j = -8; j <= 8; j++)
          box(wood, a + j * 0.245, 0.63, b + 0.396, 0.052, 0.94, 0.04)
        for (let j = -2; j <= 2; j++)
          put(
            taper,
            cream,
            a + j * 0.27,
            top + 0.156,
            b,
            0.091,
            0.205,
            0.091,
            0,
            0,
            pi,
          )
      } else full(timber)
    }
    for (let dx of lot.arcade ? [4.35] : [1, 3.16, 5.45, 7.69]) {
      box(wood, x + dx, 3.02, z, 0.19, 0.202, W)
      for (let dz of [-2.52, 2.52]) {
        rod(wood, [x + dx, 3, z + dz], [x + dx, 2.61, z + dz], 0.018)
        bulb(0xffdb87, x + dx, 2.51, z + dz, 0.245, 0.221, 0.245)
        for (let j = -3; j <= 3; j++) {
          const r = 0.25 * Math.sqrt(1 - (j * 0.247) ** 2)
          put(cylGeo, 0xb87332, x + dx, 2.51 + j * 0.055, z + dz, r, 0.009, r)
        }
        put(cylGeo, 0x87552e, x + dx, 2.3, z + dz, 0.1, 0.049, 0.1)
        put(taper, 0xd09552, x + dx, 2.65, z + dz, 0.269, 0.137, 0.269)
      }
    }
    interior = false
    for (let y of [3.51, h - 0.49, h - 0.81]) {
      box(indigo, x - 0.04, y, z, 0.18, 0.092, W)
      box(wood, x + 0.05, y + 0.1, z, 0.2, 0.044, W)
      box(indigo, x + 4.38, y, z + W / 2 - 0.03, 8.82, 0.092, 0.12)
    }
    for (let t = 0; t < W - 0.4; t += 0.59) {
      box(
        indigo,
        x - 0.04,
        h - 0.63,
        z + W / 2 - 0.33 - t,
        0.11,
        0.227,
        0.227,
        0.785,
      )
      box(
        cream,
        x - 0.11,
        h - 0.63,
        z + W / 2 - 0.33 - t,
        0.026,
        0.113,
        0.113,
        0.785,
      )
    }
    let bays = 3,
      span = (W - 0.62) / bays
    for (let i = 0; i < bays; i++) {
      const p = z + (i - 1) * span,
        w = span - 0.32
      for (let v = 0; v < floors; v++) {
        if (i === 1 && v === 0) continue
        const y = v == 0 ? 1.64 : 4.98 + (v - 1) * 3.09,
          wh = v ? 1.95 : 2.87
        box(dark, x - 0.019, y, p, 0.115, wh + 0.22, w + 0.18)
        const panes = v ? style.bars : 4
        for (let j = 0; j < panes; j++) {
          let u = p + ((j - (panes - 1) * 0.5) * w) / panes
          box(
            v ? pick(glass) : pick([0x313543, 0x403b40, 0x233645, 0x484243]),
            x - 0.089,
            y,
            u,
            0.08,
            wh,
            w / panes - 0.043,
          )
          box(timber, x - 0.159, y, u + w / (panes * 2), 0.117, wh, 0.061)
          if (style.family !== 1 || !v) {
            for (let a of [-0.129, 0, 0.129])
              box(
                timber,
                x - 0.193,
                y + wh * 0.38,
                u + a,
                0.047,
                wh * 0.196,
                0.025,
              )
            box(dark, x - 0.185, y + wh * 0.35, u, 0.041, 0.028, w / panes)
            if (!v) box(timber, x - 0.185, y - 0.48, u, 0.069, 0.08, w / panes)
            if (!v && j % 2) {
              box(0x946142, x - 0.2, y - 0.78, u, 0.084, 1.33, w / panes - 0.12)
              for (let m = 0; m < 5; m++)
                box(
                  0x613a30,
                  x - 0.25,
                  y - 1.26 + 0.21 * m,
                  u,
                  0.039,
                  0.039,
                  w / panes - 0.122,
                )
            }
          }
          box(
            v ? pick([0xf3c793, 0x7394a9, 0xf3dbb9]) : 0xc79c68,
            x - 0.152,
            y + wh * 0.38,
            u,
            0.075,
            wh * 0.19,
            w / panes - 0.071,
          )
          if (v === 0 && j % 2 === 0) {
            box(wood, x - 0.154, y - 0.92, u, 0.09, 0.82, w / panes - 0.095)
            box(
              0x61372d,
              x - 0.207,
              y - 0.92,
              u,
              0.036,
              0.64,
              w / panes - 0.182,
            )
            box(timber, x - 0.23, y - 0.92, u, 0.026, 0.56, w / panes - 0.227)
            rod(
              0xa16c42,
              [x - 0.17, y + 0.35, u],
              [x - 0.17, y + 0.91, u],
              0.009,
            )
            bulb(0xffcc74, x - 0.17, y + 0.35, u, 0.061, 0.11, 0.097)
          }
        }
        for (let dy of [-wh / 2, 0.25 * wh, wh / 2])
          box(timber, x - 0.17, y + dy, p, 0.162, 0.101, w + 0.14)
        if (v === 0) continue
        if (!style.veranda) {
          box(
            style.stone,
            x - 0.16,
            y - wh * 0.5 - 0.146,
            p,
            0.53,
            0.134,
            w + 0.34,
          )
          if (style.shutters)
            for (const side of [-1, 1]) {
              box(timber, x - 0.23, y, p + side * w * 0.42, 0.13, wh, 0.39)
              for (let k = 0; k < 11; k++)
                box(
                  style.trim,
                  x - 0.32,
                  y - 0.8 + 0.15 * k,
                  p + side * w * 0.42,
                  0.056,
                  0.09,
                  0.35,
                  0,
                  0,
                  0.2,
                )
            }
          if ((v + i + index) % 2 === 0)
            cascade(x - 0.45, y - wh * 0.5 + 0.025, p, 0.72, 0.47)
          continue
        }
        let sill = y - wh / 2 - 0.16
        box(timber, x - 0.52, sill, p, 1.23, 0.18, span + 0.03)
        box(lightWood, x - 1.117, sill + 0.093, p, 0.08, 0.066, span)
        box(dark, x - 1.06, sill + 1.012, p, 0.148, 0.112, span + 0.03)
        box(timber, x - 1.06, sill + 0.27, p, 0.105, 0.093, span + 0.05)
        for (let j = 0; j < 12; j++)
          box(
            timber,
            x - 1.06,
            sill + 0.59,
            p + ((j - 5.5) * span) / 12,
            0.069,
            0.77,
            0.066,
          )
        for (let j of [-1, 1]) {
          box(
            timber,
            x - 1.04,
            sill + 1.36,
            p + (j * span) / 2,
            0.15,
            2.72,
            0.15,
          )
          rod(
            timber,
            [x - 0.12, sill - 0.59, p + j * span * 0.41],
            [x - 1.06, sill - 0.08, p + j * span * 0.41],
            0.082,
          )
        }
        if ((i + v + index) % 3 === 1 || (i === 2 && index < 4))
          cascade(
            x - 1.18,
            sill + 1.07,
            p,
            rand(0.94, 1.42),
            Math.abs(s) < 43 ? 1 : 0.39,
          )
      }
    }
    for (let j = 0; j <= bays; j++) {
      let p = z + span * (j - 1.5)
      box(timber, x - 0.191, 1.8, p, 0.27, 3.5, 0.24)
      box(0x8f8885, x - 0.19, 0.31, p, 0.34, 0.53, 0.34)
      if (j > 0 && j < 3) {
        rod(dark, [x - 0.66, 3.4, p], [x - 0.66, 2.92, p], 0.023)
        bulb(0xf8502d, x - 0.66, 2.74, p, 0.204, 0.27, 0.204)
        for (let dy of [-0.16, -0.08, 0, 0.08, 0.16]) {
          let r = 0.211 * Math.sqrt(1 - (dy / 0.27) ** 2)
          put(cylGeo, 0xa73c2b, x - 0.66, 2.74 + dy, p, r, 0.013, r)
        }
        rod(0xe98f39, [x - 0.66, 2.48, p], [x - 0.66, 2.27, p], 0.021)
        for (let dy of [-0.257, 0.257])
          put(cylGeo, 0xe79c47, x - 0.66, 2.74 + dy, p, 0.101, 0.057, 0.101)
      }
    }
    // Curved fly-eaves built of separate beams, tile caps and shadow lines.
    for (const y of [3.42, h]) {
      const reach = y === h ? 3.82 : 1.4,
        rx = x - 0.83 - (index % 3 ? 0.72 : 0)
      box(dark, rx + reach * 0.5, y, z, reach, 0.19, W + 0.67, 0, 0, 0.26)
      box(timber, rx, y - reach * 0.12, z, 0.19, 0.18, W + 0.85)
      for (let j = 0; j < Math.floor((W + 1) / 0.19); j++) {
        const t = z - (W + 1) / 2 + j * 0.19,
          rise = 0.39 * Math.pow(Math.abs(t - z) / (W * 0.5 + 0.5), 8)
        rod(
          pick(roof),
          [rx - 0.23, y - 0.125 * reach + rise + 0.03, t],
          [rx + reach, y + 0.16 * reach + rise * 0.35, t],
          0.107,
        )
        put(
          cylGeo,
          0x84847e,
          rx - 0.231,
          y - 0.125 * reach + rise + 0.029,
          t,
          0.068,
          0.023,
          0.068,
          0,
          0,
          1.571,
        )
        if (j % 2 === 0)
          box(
            wood,
            rx + 0.41,
            y - 0.24 - 0.125 * reach + rise,
            t,
            0.78,
            0.08,
            0.081,
            0,
            0,
            0.22,
          )
      }
      for (let side of [-1, 1]) {
        let p = z + side * (W / 2 + 0.53)
        const q = [rx - 0.19, y - 0.125 * reach + 0.49, p],
          q1 = [rx + 0.67, y - 0.125 * reach + 0.36, p],
          q2 = [rx + reach, y + 0.17 * reach + 0.15, p]
        rod(0x263958, q, q1, 0.124)
        rod(0x263958, q1, q2, 0.12)
        rod(0x46546e, q, [rx - 0.36, q[1] + 0.23, p], 0.09, true)
        bulb(0x8796ab, rx - 0.365, q[1] + 0.236, p, 0.058, 0.061, 0.062)
        rod(0xd4d2c6, [q[0], q[1] + 0.104, p], [q1[0], q1[1] + 0.116, p], 0.041)
        rod(
          0xd4d2c6,
          [q1[0], q1[1] + 0.116, p],
          [q2[0], q2[1] + 0.116, p],
          0.041,
        )
      }
    }

    box(0x34405d, x + 1.59, h + 0.931, z, 0.22, 0.19, W + 0.98)
    for (let side of [-1, 1])
      bulb(
        0x454e6d,
        x + 1.59,
        h + 1.028,
        z + side * (W / 2 + 0.44),
        0.141,
        0.26,
        0.141,
      )
    // A small inset window, blue-and-white plaster ornament and curved gable tiles.
    for (let floor = 1; floor < floors; floor++) {
      const cy = 4.89 + (floor - 1) * 3.09
      for (let i of [1.56, 3.68, 5.82]) {
        const p = z + W / 2 + 0.024
        box(indigo, x + i, cy, p, 1.22, 1.74, 0.09)
        box(0x526779, x + i, cy, p + 0.055, 1.01, 1.51, 0.052)
        for (let j of [-0.48, -0.23, 0, 0.23, 0.48])
          box(timber, x + i + j, cy, p + 0.106, 0.056, 1.58, 0.051)
        for (let j of [-0.75, 0.32, 0.75])
          box(timber, x + i, cy + j, p + 0.108, 1.12, 0.066, 0.069)
        box(0x929599, x + i, cy - 0.93, p + 0.124, 1.54, 0.099, 0.33)
        box(dark, x + i, cy + 0.93, p + 0.14, 1.46, 0.15, 0.4)
      }
    }
    const roofTop = h + 0.69
    box(
      0x354463,
      x + 2.71,
      roofTop - 0.17,
      z + W / 2,
      5.48,
      0.24,
      0.33,
      0,
      0,
      0.061,
    )
    for (let j = 0; j < 15; j++) {
      let k = j * 0.39
      box(
        indigo,
        x + 0.32 + k,
        h - 0.651,
        z + W / 2 + 0.07,
        0.202,
        0.202,
        0.038,
        0,
        0,
        0.785,
      )
    }
    {
      const names = route.config.shopNames ?? route.config.signs
      const keep = seed
      paintedSign(label, x - 2.38, 3.73, z + 0.205 * W, true, index)
      paintedSign(
        names[index] || label,
        x - 0.44,
        2.63,
        z + (index % 2 === 1 || index === 0 ? -span : 0),
        false,
        index,
      )
      if (index >= 6) seed = keep
    }
    // Painted end walls where the market meets a side lane. Leave party
    // walls empty. This uses actual shop neighbours, not the entry index.
    for (const side of [-1, 1]) {
      if (
        shops.some(
          (b) =>
            b !== lot &&
            (b.s - s) * side > 0 &&
            (b.s - s) * side < (W + b.width) * 0.5 + 1.3,
        )
      )
        continue
      const z0 = z - side * (W * 0.5 + 0.085)
      box(style.stone, x + 4.35, 0.35, z0, 8.69, 0.58, 0.145)
      box(style.trim, x + 4.35, 0.71, z0, 8.71, 0.08, 0.162)
      box(style.beam, x + 4.35, 2.923, z0, 8.73, 0.115, 0.197)
      for (let j = 0; j <= 4; j++) {
        const a = x + 0.11 + 2.12 * j
        box(style.beam, a, 1.58, z0, 0.16, 3.026, 0.175)
        box(style.stone, a, 0.403, z0, 0.27, 0.76, 0.219)
        box(style.trim, a, 2.824, z0, 0.29, 0.11, 0.214)
      }
      const z1 = z0 - side * 0.121
      box(style.beam, x + 4.35, 1.81, z1, 4.021, 1.695, 0.136)
      const mural = mesh(leafPlane, prints[lot.seed % 3], group, false)
      mural.scale.set(3.826 * shopScale, 1.562, 1)
      mural.position.set(
        x + 4.35 * shopScale + skew * (z1 - z),
        1.81,
        z1 - side * 0.078,
      )
      mural.rotation.y = side > 0 ? pi : 0
      for (const i of [0.94, 7.76]) {
        box(style.trim, x + i, 0.905, z1, 1.31, 0.239, 0.362)
        cascade(x + i, 1.433, z1 - side * 0.132, 0.63, 0.47)
      }
    }
    const slope = skew
    skew = 0
    if (!lot.arcade && (index % 2 === 1 || index === 0))
      parasol(x - 1.76 + skew * W * 0.31, s - W * 0.31, 1.39)
    skew = slope
    if (index <= 4 || index >= 12)
      for (let dz of [-W * 0.35, W * 0.36]) {
        obstacle(x - 0.58 + skew * dz, s - dz, 0.39)
        put(taper, 0x985636, x - 0.58, 0.44, z + dz, 0.41, 0.64, 0.41, 0, 0, pi)
        cascade(x - 0.67, 1.27, z + dz, 0.55, 0.61)
      }
    skew = 0
    shopScale = 1
  }
  // Cache generated locally from the attributed Edinburgh actor models.
  const palette = {
    tyre: 0x21263a,
    steel: 0x737884,
    ally: 0x9ca5b3,
    trim: 0x3c4051,
    black: 0x252533,
    leather: 0x816352,
    chrome: 0xcbd4dc,
    hot: 0xfff6e9,
    seal: 0x262131,
    plate: 0x2d60b1,
    backlight: 0x294663,
    windscreen: 0x2c485d,
    indicator: 0xff9938,
    redlamp: 0xff3023,
    clear: 0xc7e9ff,
    reflector: 0xffe6be,
    tail: 0xff3644,
    dipped: 0xfff5c7,
    darkred: 0x972332,
    linen: 0xffe6bc,
    ivory: 0xfff1d6,
    faded: 0x4776a1,
    navy: 0x284879,
    ink: 0x313853,
    denim: 0x437195,
    rosewood: 0xd94158,
    pine: 0x429086,
    espresso: 0x34212c,
    walnut: 0x483036,
    brown: 0x693d35,
    peach: 0xffc6a3,
    honey: 0xe7a47d,
    cream: 0xffc899,
    wheat: 0xf4af88,
    rust: 0xdf7937,
    camel: 0xfab636,
    fawn: 0xf2c18a,
    slate: 0x6c78a7,
    copper: 0xd18245,
    peat: 0xb58269,
    merlot: 0x953f51,
    fir: 0x438276,
    harbour: 0x17a5b2,
    tobacco: 0x985c3c,
    scarlet: 0xe23d34,
    red: 0xe94f55,
    taupe: 0x95796f,
    chestnut: 0x9c532d,
    oxblood: 0x7d352e,
    marl: 0xbdafa1,
    buckle: 0xd1a10f,
    aluminium: 0xbec7da,
    tread: 0x202636,
    cycle: 0x217299,
    cherry: 0xaf4941,
    ochre: 0xecab46,
    gold: 0xeab35e,
    signwhite: 0xfff1d6,
  }
  const cache = new Map()
  function actor(key, paint) {
    const r = catalog[key],
      isCar = ['Hatchback', 'Van', 'Saloon'].includes(key),
      id = key + '-' + paint
    let g = cache.get(id)
    if (!g) {
      let pos = Float32Array.from(
        new Int16Array(data.buffer, r.p, r.v * 3),
        (x) => x / 5000,
      )
      let tone = r.slots.map(
        (k) =>
          new C(
            k === 'traffic_currant' && paint
              ? paint
              : palette[k.split('_').at(-1)] || 0x493c40,
          ),
      )
      const col = new Float32Array(r.v * 3)
      for (let j = 0; j < r.v; j++) tone[data[r.c + j]].toArray(col, j * 3)
      g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(pos, 3))
      g.setAttribute('color', new T.BufferAttribute(col, 3))
      g.setIndex(
        new T.BufferAttribute(new Uint16Array(data.buffer, r.i, r.n), 1),
      )
      g.computeVertexNormals()
      cache.set(id, g)
    }
    return mesh(g, isCar ? vehicleMat : blockMat)
  }
  const soft = tex(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 4, 64, 64, 64)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.44, '#ffffff9f')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  const aoMat = new T.MeshBasicMaterial({
    map: soft,
    transparent: true,
    opacity: 0.8,
    color: 0x251e39,
    depthWrite: false,
  })
  function contact(w, h) {
    const o = mesh(leafPlane, aoMat, scene, false)
    o.rotation.x = -pi / 2
    o.scale.set(w, h, 1)
    hide.push(o)
    return o
  }
  const tick = []
  const wrap = (x, m) => ((x % m) + m) % m
  function person(key, x, d, angle = 0, rate = 0.82) {
    const stride = [2, 3, 4, 21].includes(key) ? 0 : 0.96 + (key % 5) * 0.046
    const o = resident(Math.abs(Math.round(d * 7) + key), !!stride),
      shade = contact(1.12, 0.89)
    scene.add(o)
    const dir = Math.cos((angle * pi) / 180)
    const lane = x < 0 ? (dir < 0 ? -4.12 : -3.34) : dir < 0 ? 3.18 : 3.83
    const w = { o, x, s: d, moving: !!stride, shade }
    walkers.push(w)
    let delay = 0,
      placed = false
    tick.push((t, dt) => {
      const step = (t - delay) * rate,
        advance = step * stride
      const s = wrap(d + dir * advance - player.s + 92, 202) - 92 + player.s
      let u = stride ? lerp(x, lane, clamp(advance / 4, 0, 1)) : x
      if (stride) {
        const avoid =
          airborne && player.y > 3
            ? 0
            : Math.max(0, 1 - Math.abs(s - player.s) / 2.85)
        const gap = u + bend(s) - player.x
        if (Math.abs(gap) < 0.94)
          u += avoid * (0.94 - Math.abs(gap)) * (gap >= 0 ? 1 : -1)
        u = x < 0 ? clamp(u, -4.39, -3.09) : clamp(u, 3.03, 4.04)
        for (const b of solid) {
          if (Math.abs(b.s - s) > 1.64) continue
          const dx = b.x - bend(s) - u,
            gap = b.w + 0.33
          if (Math.abs(dx) < gap)
            u -=
              Math.sign(dx || 1) *
              (gap - Math.abs(dx)) *
              clamp((1.6 - Math.abs(b.s - s)) / 0.8, 0, 1)
        }
        if (
          Math.abs(player.s - s) < 0.8 &&
          Math.abs(u + bend(s) - player.x) < 0.56
        )
          u += Math.sign(x) * (Math.abs(u) > 3.73 ? -0.72 : 0.72)
      }
      // Keep a continuous space for the automatic walk on the lakeside path.
      if (
        player.mode === 'walk' &&
        player.auto &&
        Math.abs(player.s - s) < 14
      ) {
        const offset = route.lateral(player.x, player.s)
        if (Math.sign(u) === Math.sign(offset)) {
          const avoid =
            1 - T.MathUtils.smoothstep(Math.abs(player.s - s), 3, 14)
          const side = Math.sign(u)
          u = lerp(u, side * (Math.abs(offset) < 3.63 ? 4.13 : 3.0), avoid)
        }
      }
      const next = route.road(s, u)
      if (
        placed &&
        Math.abs(s - w.s) < 1 &&
        nearPedestrian(player, next, s, 0.36)
      ) {
        // Leave the animation phase at the last clear point and resume when
        // the opening is clear. No catch-up through the player's body.
        delay += dt
        return
      }
      placed = true
      w.x = next
      w.s = s
      o.position.set(w.x, 0.114, -s)
      o.rotation.y = -(angle * pi) / 180 + yaw(s)
      o.userData.step?.(step)
      shade.position.copy(o.position)
      shade.position.y += 0.005
    })
  }
  for (let item of [
    [3, -4.59, 4.65, 137],
    [3, 3.61, 6.1, -134],
    [1, -3.64, 11.3, 0, 0.65],
    [2, -3.143, 19.6, 29],
    [3, -4.26, 19.78, -112],
    [12, -3.51, 24.9, 0],
    [4, -4.36, 27.6, 61],
    [6, -4.36, 36.2, 180],
    [16, -3.34, 34.1],
    [13, -3.41, 39.7],
    [10, -3.25, 45.5],
    [17, -4.13, 53.1, 180],
    [24, -3.51, 62.3],
    [9, 3.84, 12.4, 0, 0.77],
    [21, 4.1, 21.24, -13],
    [15, 3.095, 22.85, 180],
    [24, 3.99, 26.6, 0],
    [10, 3.22, 33.25, 180],
    [28, 3.86, 34.4],
    [14, 3.82, 41.5],
    [31, 3.3, 54],
    [4, 3.81, 60, -60],
  ])
    person(...item)
  for (let d of [13, 15.4, 24.5, 29.4, 37, 43]) {
    let o = actor('bike')
    o.position.set(bend(d) + 4.77, 0.12, -d)
    o.rotation.set(0.14, yaw(d) + rand(-0.19, 0.19), 0, 'YXZ')
    obstacle(bend(d) + 4.77, d, 0.31, 0.87)
  }
  function wheelPose(o, key) {
    const wheels = catalog[key].wheels || []
    const position = o.geometry.attributes.position,
      normal = o.geometry.attributes.normal
    const rest = position.array.slice(),
      normals = normal.array.slice()
    return (miles) => {
      for (const [start, end, y, z] of wheels) {
        const angle = -miles / y,
          s = Math.sin(angle),
          c = Math.cos(angle)
        for (let i = start * 3 + 1; i < end * 3; i += 3) {
          let dy = rest[i] - y,
            dz = rest[i + 1] - z
          position.array[i] = y + c * dy - s * dz
          position.array[i + 1] = z + c * dz + s * dy
          normal.array[i] = c * normals[i] - s * normals[i + 1]
          normal.array[i + 1] = s * normals[i] + c * normals[i + 1]
        }
      }
      position.needsUpdate = normal.needsUpdate = true
    }
  }
  function car(key, x, s, paint, speed) {
    const o = actor(key, paint),
      shade = contact(3.49, 7.5),
      dir = Math.sign(speed)
    o.castShadow = false
    const roll = wheelPose(o, key)

    if (key !== 'Van') {
      let plate = tex(288, 64, (ctx, w, h) => {
        ctx.fillStyle = '#1645a3'
        ctx.fillRect(0, 0, w, h)
        ctx.strokeStyle = '#eff4eb'
        ctx.lineWidth = 3
        ctx.strokeRect(4, 4, w - 8, h - 8)
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 40px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(
          '云 L · ' + (dir > 0 ? 'DL 027' : 'EH 153'),
          w * 0.5,
          h * 0.52,
        )
      })
      const sign = mesh(
        new T.PlaneGeometry(0.512, 0.106),
        new T.MeshBasicMaterial({ map: plate, side: T.DoubleSide }),
        o,
        false,
      )
      const isS = key === 'Saloon'
      sign.position.set(
        0,
        dir > 0 ? 0.647 : isS ? 0.408 : 0.425,
        dir > 0 ? (isS ? 1.017 : 0.729) : isS ? -3.78 : -3.47,
      )
      if (dir < 0) sign.rotation.y = pi
    }
    const v = {
      o,
      shade,
      s,
      x,
      dir,
      speed,
      rate: Math.abs(speed),
      miles: 0,
      spawn: s,
      front: key === 'Van' ? 4 : key === 'Saloon' ? 3.78 : 3.47,
      rear: key === 'Hatchback' ? 0.79 : 1.06,
      w: key === 'Van' ? 1.15 : 1.04,
    }
    vehicles.push(v)
    tick.push((t, dt) => {
      // Follow the lane, stop for the walker, queue behind traffic.
      const u = route.lateral(player.x, player.s),
        dist = dir * (player.s - v.s) * route.width(v.s) - v.front
      const radius = 0.32,
        lateral = 0.32
      let room =
        player.y < 2.35 && Math.abs(u - x) < v.w + lateral && dist > -radius
          ? dist - radius - 1.35
          : Infinity
      for (const car of vehicles)
        if (car !== v && car.dir === dir) {
          const d = wrap((car.s - v.s) * dir + 182, 182)
          room = Math.min(room, d - v.front - car.rear - 1.65)
        }
      const freeSpeed = Math.abs(speed)
      v.rate = Math.min(freeSpeed, v.rate + dt * 8, Math.max(0, room * 1.72))
      const ds = v.rate * dt
      v.miles += ds
      v.s =
        wrap(v.s + (dir * ds) / route.width(v.s) - player.s + 78, 182) -
        78 +
        player.s
      const d = v.s,
        b = d + dir * 1.27
      if (Math.abs(v.s - player.s) < 54 && player.y < 48) roll(v.miles)
      o.position.set(route.road(d, x), 0.012, -d)
      o.rotation.y = (dir > 0 ? 0 : pi) + yaw(b)
      shade.position.set(route.road(b, x), 0.018, -b)
      shade.rotation.order = 'YXZ'
      shade.rotation.y = yaw(b)
    })
  }
  car('Hatchback', 1.33, 16.9, 0xe33631, 2.08)
  car('Saloon', -1.37, 27.2, 0xfffdf5, -1.82)
  car('Van', 1.37, 37.3, 0xffecd1, 1.96)
  car('Hatchback', -1.35, 48.1, 0x639bae, -2.13)
  car('Saloon', 1.29, 52.1, 0x6889b4, 2.1)
  car('Van', -1.3, 63.7, 0xc2d0d3, -2.17)
  for (const [k, u, d, dir] of [
    [12, -3.42, -36, 0],
    [24, -4.1, -17, 180],
    [16, -3.21, -25, 0],
    [9, 3.77, -12, 0],
    [10, 3.15, -22, 180],
    [28, 3.9, -32, 0],
    [4, -4.3, -9, 69],
    [13, -3.26, -40, 0],
    [31, 3.65, -49, 0],
    [12, -4.16, 76, 180],
    [1, -3.24, 84, 0],
    [28, 3.3, 70, 180],
    [14, 3.68, 78, 0],
    [6, -4.2, 95, 180],
    [16, 3.58, 100, 0],
    [13, -3.4, 108, 0],
    [1, -4.19, 118, 180],
    [10, 3.17, 116, 180],
  ])
    person(k, u, d, dir)
  car('Saloon', 1.31, -16.7, 0x3e948f, 2.44)
  car('Hatchback', -1.32, -29.4, 0xf5bf4a, -2.46)
  car('Van', 1.35, 91, 0xf0cf99, 2.03)
  car('Saloon', -1.33, 106, 0x981f31, -1.89)
  // A timber landing with a wider viewing deck on the lake.
  const pier = -12,
    ledge = bend(pier)
  function landing() {
    const plank = [0xc58d5b, 0xb37850, 0xc48756, 0xd49968, 0xb8794e, 0xd19a6a]
    for (let i = 0; i < 51; i++) {
      const x = ledge - 5.08 - i * 0.224,
        z = -pier,
        len = i < 35 ? 2.94 : 5.57
      box(pick(plank), x, 0.133, z, 0.217, 0.116, len)
      for (const side of [-1, 1]) {
        for (const dx of [-0.061, 0.061])
          put(
            cylGeo,
            0x694837,
            x + dx,
            0.194,
            z + side * (len / 2 - 0.169),
            0.011,
            0.006,
            0.011,
          )
      }
    }
    for (const side of [-1, 1]) {
      let lastQ
      for (let i = 0; i < 7; i++) {
        const x = ledge - 5.23 - i * 1.86,
          z = -pier + side * (i < 5 ? 1.397 : 2.68)
        put(cylGeo, 0x82432e, x, -0.24, z, 0.101, 2.28, 0.101)
        put(cylGeo, 0xd8a66b, x, 0.901, z, 0.089, 0.018, 0.089)
        for (let j = 0; j < 4; j++)
          put(cylGeo, 0xe6b97a, x, 0.66 + j * 0.047, z, 0.119, 0.041, 0.119)
        if (lastQ && i !== 5) {
          let q = lastQ
          for (let k = 1; k <= 9; k++) {
            const p = [
              x + (1 - k / 9) * 1.86,
              0.732 - 0.215 * Math.sin((k * pi) / 9),
              z,
            ]
            rod(0xd7ab69, q, p, 0.023)
            q = p
          }
        }
        lastQ = [x, 0.74, z]
      }
      box(
        0x724431,
        ledge - 10.74,
        0.005,
        -pier + side * 1.275,
        11.47,
        0.23,
        0.195,
      )
      box(0x714433, ledge - 14.7, 0.005, -pier + side * 2.57, 3.6, 0.23, 0.195)
    }
  }
  landing()
  // Slatted benches on the promenade.
  for (const s of benches) {
    const x = bend(s) - 4.56
    obstacle(x, s, 0.292, 0.932)
    origin = -s
    skew = Math.tan(yaw(s))
    for (let j = 0; j < 4; j++)
      box(
        j % 2 ? 0xbc8153 : 0xac5e37,
        x - 0.187 + j * 0.122,
        0.568,
        -s,
        0.111,
        0.062,
        1.78,
      )
    for (let j = 0; j < 3; j++)
      box(
        0xaa623c,
        x - 0.23 - j * 0.028,
        0.72 + j * 0.125,
        -s,
        0.059,
        0.111,
        1.78,
        0,
        0,
        0.18,
      )
    for (let side of [-1, 1]) {
      const z = -s + side * 0.694
      for (let d of [-1, 1])
        box(0x3b4352, x + 0.172 * d, 0.338, z, 0.057, 0.44, 0.067)
      box(0x394449, x, 0.49, z, 0.526, 0.072, 0.075)
      box(0x384757, x - 0.297, 0.755, z, 0.051, 0.61, 0.075, 0, 0, 0.18)
    }
    skew = 0
    shopScale = 1
  }
  const rim = new T.Group()
  scene.add(rim)
  for (let layer = 0; layer < 3; layer++) {
    const pts = [],
      colors = [],
      idx = [],
      r = 1360 - 125 * layer
    const cols = [0x94b6dc, 0x739bc6, 0x5e91ba]
    for (let i = 0; i <= 900; i++) {
      const a = (2 * pi * i) / 900,
        x = Math.sin(a),
        z = -Math.cos(a)
      let h =
        0.071 -
        0.018 * layer +
        0.009 * Math.sin(a * 7 + layer * 6.9) +
        0.0042 * Math.cos(a * 23 + layer * 13.8) +
        0.0027 * Math.sin(55 * a + layer) +
        0.0013 * Math.sin(113 * a - layer * 0.4)
      h *= T.MathUtils.smoothstep(z, -0.45, 0.75)
      h +=
        (0.0017 * Math.sin(99 * a + layer) +
          0.0009 * Math.cos(153 * a - layer)) *
        T.MathUtils.smoothstep(z, 0.02, 0.85)
      const c = new C(cols[layer])
      for (let j = 0; j < 6; j++) {
        pts.push(x * r, r * (j === 0 ? -0.065 : (j - 1) * 0.25 * h), z * r)
        const paint = c
          .clone()
          .lerp(new C(0xc1dded), 0.32 * (1 - j / 5))
          .multiplyScalar(
            0.96 +
              0.061 * Math.sin(13 * a + layer) +
              0.013 * Math.cos(41 * a + j),
          )
        colors.push(...paint.toArray())
        if (i && j) {
          const k = 6 * i + j
          idx.push(k, k - 1, k - 6, k - 1, k - 7, k - 6)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(idx)
    const mat = new T.MeshBasicMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      fog: false,
    })
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader =
        'varying vec3 vMountain;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vMountain=position;',
        )
      sh.fragmentShader =
        'varying vec3 vMountain;\n' +
        noise +
        sh.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
    vec2 p=vec2(vMountain.x+vMountain.z*.86,vMountain.y);
    float q=fbm(p*.067)+.4*fbm(p*.21);
    outgoingLight*=.8+.29*q;
    float village=step(.79,hash21(floor(p*vec2(.34,.28))))*smoothstep(.42,.63,fbm(p*.018));
    outgoingLight=mix(outgoingLight,vec3(.72,.84,.88),.49*village*(1.-smoothstep(1.5,9.,p.y)));
    #include <opaque_fragment>
  `,
        )
    }
    mesh(g, mat, rim, false)
  }
  // A few canopied wood boats at the next inlets.
  combine()
  rim.scale.setScalar(13)
  const forest = grove(
    surfaces,
    renderer.getContext().getContextAttributes().antialias,
  )
  const townExtent = neighborhood(
    scene,
    route,
    { shops, ...blocks },
    noise,
    surfaces,
    physics,
    forest.green,
  )
  forest.connect(townExtent)
  physics.populate({ shops, ...blocks, copse: townExtent.copse })
  physics.traffic = blocked
  combine()
  hide.push(townExtent.basin)
  const residential = dwellings(
    townExtent.basin,
    physics,
    townExtent.switches,
    tex,
    noise,
    surfaces,
  )

  // Keep the complete structural skyline. Only windows, canopies, shade trees,
  // lettering and other fine details need the 64 m streaming window.
  const chunks = new Map()
  const baseGeo = new Set([
    boxGeo,
    sphereGeo,
    rockGeo,
    cylGeo,
    taper,
    leafPlane,
  ])
  const shared = new Set([
    forest.bark,
    forest.green,
    blockMat,
    ...prints,
    roomMat,
    stoneMat,
    roadMat,
    vehicleMat,
    flowerMat,
    leafMat,
    aoMat,
  ])
  function free(group, keepShared) {
    const gs = new Set(),
      ms = new Set()
    group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose()
      if (o.skeleton) o.skeleton.dispose()
      if (o.geometry) gs.add(o.geometry)
      if (o.material) ms.add(o.material)
    })
    for (const g of gs) if (!keepShared || !baseGeo.has(g)) g.dispose()
    for (const m of ms)
      if (!keepShared || !shared.has(m)) {
        if (
          m.map &&
          (!keepShared || !(m.map === leafMat.map || m.map === flowerMat.map))
        )
          m.map.dispose()
        m.dispose()
      }
    group.removeFromParent()
  }
  function addChunk(key) {
    const a = key * 64,
      b = a + 64
    group = new T.Group()
    chunks.set(key, group)
    scene.add(group)
    for (const lot of shops)
      if (lot.s >= a && lot.s < b) {
        seed = lot.seed
        home(lot)
      }
    seed = Math.abs(route.config.seed + key * 541) || 1
    const verge = borders(group, forest.green)
    for (const tree of roadside(route, key)) {
      const { x, s, h } = tree
      if (x > bend(s)) {
        const door = shops.find((lot) => Math.abs(lot.s - s) < 2.16)
        if (
          door ||
          [13, 15.4, 24.5, 29.4, 37, 43].some((b) => Math.abs(b - s) < 1.34)
        )
          continue
      }
      forest.plant(group, tree)
      const w = h * 0.034
      obstacle(x, s, w, w, h * 0.68)
      // Flush iron tree pit with concentric grating and a dark soil well.
      put(cylGeo, 0x4f4e47, x, 0.116, -s, 0.63, 0.022, 0.63)
      put(cylGeo, 0x332923, x, 0.128, -s, 0.44, 0.012, 0.44)
      for (let j = 0; j < 22; j++) {
        const a = (j * pi) / 11
        box(
          0x252b2c,
          x + Math.sin(a) * 0.522,
          0.129,
          -s + Math.cos(a) * 0.522,
          0.033,
          0.009,
          0.126,
          0,
          a,
        )
      }
      const grass = randomStream(tree.seed)
      for (let j = 0; j < 7; j++) {
        const a = (j * pi) / 3.5
        verge.plant(
          [x + 0.372 * Math.cos(a), 0.13, s + 0.372 * Math.sin(a)],
          -Math.sin(a),
          Math.cos(a),
          0.25,
          0xffd29a,
          grass,
          'grass',
        )
      }
      const ao = mesh(leafPlane, aoMat, group, false)
      ao.rotation.x = -pi / 2
      ao.scale.set(2.52, 2.52, 1)
      ao.position.set(x, 0.142, -s)
    }
    verge.finish()
    for (let j = 0; j < 274; j++) {
      const s = rand(a, b),
        x = route.road(s, -rand(5.09, 5.42))
      if (Math.abs(s - pier) < 2) continue
      foliage(x, 0.05, -s, rand(0.2, 0.5), pick(greens))
      if (j % 6 === 0)
        bulb(
          pick([0xffbc4c, 0xffee93, 0xf5f4dc]),
          x,
          rand(0.15, 0.39),
          -s,
          0.05,
          0.043,
          0.053,
        )
      const p = route.road(s, rand(-2.6, 2.6))
      put(
        leafPlane,
        pick([0xe4b563, 0xf8bb8c, 0xce814f]),
        p,
        0.009,
        -s,
        0.054,
        0.032,
        1,
        -1.566,
        rand(0, pi),
        0,
      )
    }
    for (let i = 0; i < 3; i++) {
      const s = key === 0 ? [17.6, 43, 59][i] : rand(a, b)
      boat(
        shore(s) - (i === 0 ? 2.84 : rand(8, 26)),
        s,
        rand(-1.4, 1.4),
        rand(0.7, 1.13),
        i === 0,
      )
    }
    combine()
    group = scene
    shadowS = ''
  }
  function stream(s, x, y) {
    const center = Math.floor(s / 64)
    const count = y > 198 || Math.abs(x - bend(s)) > 240 ? 0 : touch ? 2 : 3
    for (const [key, g] of chunks)
      if (Math.abs(key - center) > count + 1 || !count) {
        chunks.delete(key)
        for (let j = solid.length - 1; j >= 0; j--)
          if (solid[j].group === g) {
            physics.remove(solid[j].collider)
            solid.splice(j, 1)
          }
        free(g, true)
      }
    if (!count) return
    for (let n = 0; n <= count; n++)
      for (const k of n ? [center + n, center - n] : [center]) {
        if (k * 64 > max || k * 64 + 64 < min || chunks.has(k)) continue
        addChunk(k)
        if (n >= 1) return
      }
  }

  function blocked(at, width, half) {
    const { x, s } = at,
      u = route.lateral(x, s)
    if (s < min - 3 || s > max + 3 || Math.abs(u) > 9) return false
    for (const w of walkers)
      if (w.s >= min && w.s <= max && nearPedestrian(at, w.x, w.s)) return true
    // Use the four separating axes of the two oriented footprints.
    for (const v of vehicles) {
      if (v.s < min || v.s > max || Math.abs(v.s - s) > 8) continue
      const yaw = route.yaw(v.s + v.dir * 1.27)
      const c = Math.cos(yaw),
        k = Math.sin(yaw)
      const dx = x - route.road(v.s, v.x),
        ds = s - v.s
      const across = dx * c - ds * k,
        along = dx * k + ds * c - v.dir * (v.front - v.rear) * 0.5
      const angle = at.yaw - yaw,
        sn = Math.sin(angle),
        cs = Math.cos(angle)
      const l = (v.front + v.rear) * 0.5
      if (
        Math.abs(across) < v.w + width * Math.abs(cs) + half * Math.abs(sn) &&
        Math.abs(along) < l + width * Math.abs(sn) + half * Math.abs(cs) &&
        Math.abs(across * cs - along * sn) <
          width + v.w * Math.abs(cs) + l * Math.abs(sn) &&
        Math.abs(across * sn + along * cs) <
          half + v.w * Math.abs(sn) + l * Math.abs(cs)
      )
        return true
    }
    return false
  }
  // The two levels share a camera and metre coordinates. Allocate an
  // offscreen pass only in the transition band, never while walking.
  const transition = new T.WebGLRenderTarget(1, 1, {
    colorSpace: T.SRGBColorSpace,
  })
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const blend = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: transition.texture,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  )
  blend.position.z = -1
  function draw(view, dt, flyers, day, alpha, landscape) {
    const { x, s, y, yaw: a, pitch, fov, aspect } = view
    Object.assign(player, view.actor)
    airborne = view.actor.mode === 'fly'
    stream(s, x, y)
    if (townExtent.refresh(x, s, y)) shadowS = ''
    if (forest.streamNear(x, s, y)) shadowS = ''
    physics.stream(player)
    if (residential.update(dt)) shadowS = ''
    elapsed += dt
    clock.value = elapsed
    for (let apply of tick) apply(elapsed, dt)
    for (const { o, shade, s: d } of [...vehicles, ...walkers]) {
      o.visible = shade.visible =
        d >= min && d <= max && y < 158 && Math.abs(d - s) < (touch ? 67 : 93)
    }
    // Fade residents along the actual camera-to-player segment, irrespective
    // of street direction. Never change the NPC position or collision state.
    const ax = player.x - x,
      ay = player.y + 0.474 - y,
      az = player.s - s
    const length2 = ax * ax + ay * ay + az * az
    for (const { o, shade } of walkers)
      if (o.visible) {
        const dx = o.position.x - x,
          dy = o.position.y + 0.69 - y,
          dz = -o.position.z - s
        const t = clamp(
          (dx * ax + dy * ay + dz * az) / Math.max(0.01, length2),
          0,
          1,
        )
        const distance = Math.hypot(dx - t * ax, dy - t * ay, dz - t * az)
        const fade = T.MathUtils.smoothstep(distance, 0.56, 1.06)
        o.userData.visibility(fade, Math.hypot(dx, dy, dz))
        if (fade < 0.5) shade.visible = false
      }
    if (flyers && flyers.parent !== scene) scene.add(flyers)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false
    renderer.autoClear = true
    sky.material.uniforms.day.value = day
    sun.color.setHex([0xfff6dd, 0xffcc8c, 0x9eaeee][day])
    sun.intensity = [2.64, 2.04, 1.1][day]
    camera.position.set(x, y, -s)
    camera.rotation.set(pitch, -a, 0, 'YXZ')
    const high = T.MathUtils.smoothstep(y, 3.5, 55)
    camera.near = Math.max(0.048, (y - 14) * 0.018)
    camera.far = 36500
    scene.fog.density = 0.56 / (73.4 + Math.max(0, y - 3.3) * 3.48)
    scene.fog.color.set(0xc2e6ff).lerp(new C(0xb7dcff), high)
    camera.aspect = aspect
    camera.fov = fov
    camera.updateProjectionMatrix()
    sky.position.copy(camera.position)
    hills.position.set(x * 0.6, 0, -s * 0.6)
    rim.position.copy(hills.position)
    const span =
      y < 7
        ? 32
        : y < 22
          ? 58
          : y < 44
            ? 95
            : y < 76
              ? 149
              : y < 132
                ? 244
                : y < 206
                  ? 375
                  : 594
    const step = span * 0.27,
      qs = Math.round(s / step) * step,
      qx = Math.round(x / step) * step
    const key = day + '-' + qs + '-' + qx + '-' + span
    if (shadowS !== key) {
      shadowS = key
      sun.target.position.set(qx, 1, -qs)
      sun.position.set(
        qx - (28 * span) / 32,
        1 + (34 * span) / 32,
        -qs + (13 * span) / 32,
      )
      Object.assign(sun.shadow.camera, {
        left: -span,
        right: span,
        top: span * 0.84,
        bottom: -span * 0.84,
        far: span * 3,
      })
      sun.shadow.normalBias = 0.022 + span * 0.00046
      sun.shadow.bias = -0.00023
      sun.shadow.camera.updateProjectionMatrix()
      renderer.shadowMap.needsUpdate = true
    }
    if (y < 32 && x - bend(s) < 48 && !physics.location(player)) {
      mirror.copy(camera)
      mirror.position.y = -y
      mirror.rotation.set(-pitch, -a, 0, 'YXZ')
      mirror.updateMatrixWorld()
      reflect.value.multiplyMatrices(
        mirror.projectionMatrix,
        mirror.matrixWorldInverse,
      )
      const hidden = hide.filter((o) => o.visible)
      for (const o of hidden) o.visible = false
      // Reflection hides the neighborhood. Its partial scene must not
      // consume a pending shadow refresh intended for the street camera.
      const refresh = renderer.shadowMap.needsUpdate
      renderer.shadowMap.needsUpdate = false
      renderer.setRenderTarget(refl)
      renderer.render(scene, mirror)
      renderer.shadowMap.needsUpdate = refresh
      renderer.setRenderTarget(null)
      for (const o of hidden) o.visible = true
    }
    if (alpha < 1) {
      const { width, height } = renderer.domElement
      const ratio = Math.min(1, 1536 / Math.max(width, height))
      transition.setSize(Math.ceil(width * ratio), Math.ceil(height * ratio))
      renderer.setRenderTarget(transition)
    }
    renderer.render(scene, camera)
    renderer.autoClear = false
    renderer.shadowMap.enabled = false
    if (alpha < 1) {
      renderer.setRenderTarget(null)
      landscape()
      blend.material.opacity = alpha
      renderer.render(blend, screen)
    }
  }
  function suspend() {
    stream(0, 0, Infinity)
    forest.streamNear(0, 0, Infinity)
    townExtent.refresh(0, 0, Infinity)
    physics.stream({ x: 0, s: 0, y: Infinity })
    residential.update(0)
    shadowS = ''
  }
  function dispose() {
    for (const { o } of walkers) o.userData.free()
    forest.dispose()
    for (const t of Object.values(surfaces)) t.dispose()
    residential.dispose()
    physics.dispose()
    free(scene, false)
    for (const g of baseGeo) g.dispose()
    for (const g of cache.values()) g.dispose()
    sun.shadow.dispose()
    townExtent.occlusion.dispose()
    refl.dispose()
    coastMap.dispose()
    transition.dispose()
    blend.geometry.dispose()
    blend.material.dispose()
  }
  return {
    draw,
    suspend,
    physics,
    dispose,
    meta: {
      ...townExtent.meta,
      plans: blocks.plans.length,
      shops: shops.length,
    },
    chunks,
  }
}
