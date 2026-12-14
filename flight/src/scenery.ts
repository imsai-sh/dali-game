import { lighting } from './sunlight'
import { Districts } from './districts'
import * as T from 'three'
import { Atlas, Ground, rad } from './land'
import { CloudBanks } from './vapor'
import { Villages } from './villages'

const common =
  lighting +
  `
uniform sampler2D detailTex,habitat,shadowTex;
uniform sampler2D aerial, normalMap, grain, shore, azure, gold;
uniform float clock, evening, dusk;
uniform vec3 sun,zoneA,zoneB;
 float coverage(vec2 p,vec3 a){
 vec2 d=abs(p-a.xy)/max(1.,a.z);
 return step(1.,a.z)*(1.-smoothstep(.465,.5,max(d.x,d.y)));
 }
const vec2 size = vec2(40000.,48000.);
float noiseT(vec2 p){return texture2D(grain,p).r;}
float sat(float f){return clamp(f,0.,1.);}
vec3 skyLight(vec3 d) {
  float t=pow(asin(clamp(d.y,0.,1.))*.63661977,.72);
  float u=(atan(d.x,-d.z)-atan(sun.x,-sun.z))*.15915494+.5;
  vec2 uv=vec2(u,1.-t);
  vec3 day=textureLod(azure,uv,.55).rgb;
  vec3 late=textureLod(gold,uv,.55).rgb;
  float angle=max(0.,dot(d,sun));
  float high=smoothstep(.0,.52,d.y);
  vec3 hue=mix(vec3(.95,.97,.98),vec3(.77,.95,1.),high);
  day=mix(day*hue,vec3(.30,.63,.79),max(0.,1.-day.r*1.34)*.35);
  vec3 c=mix(day,day*.74+late*.26,evening);
  day=clamp((day-vec3(.60,.69,.77))*1.17+vec3(.50,.63,.765),.0,1.);
  day=mix(day,vec3(.13,.445,.726),.13*(1.-day.r));
  float lit=pow(angle,6.);
  float cloud=smoothstep(.5,.96,c.r);
  vec3 blue=mix(vec3(1.,.696,.513),vec3(.13,.42,.68),smoothstep(.0,.32,d.y));
  vec3 warm=mix(blue,vec3(1.,.81,.63),cloud);
  vec3 sunset=mix(warm,c*vec3(1.06,.92,.84),.55)+vec3(.17,.075,.013)*lit;
  c=mix(c,sunset*vec3(.99,.983,.95),evening);
  vec3 duskColor=mix(vec3(.95,.56,.41),vec3(.16,.22,.42),smoothstep(.0,.34,d.y));
  c=mix(c,duskColor*(.75+.33*cloud)+vec3(.13,.06,.08)*cloud,dusk);
  // Forward scattering. The solar disc is softened at low angles.
  float disc=smoothstep(.99986,.99997,angle);
  c+=vec3(.159,.108,.048)*pow(angle,36.)+vec3(.12,.116,.09)*pow(angle,280.);
  c=mix(c,vec3(1.,1.,.965),disc);
  vec3 horizon=mix(vec3(.84,.91,.95),vec3(.91,.858,.775),evening);
  horizon=mix(horizon,vec3(.79,.57,.59),dusk);
  c=mix(c,horizon+vec3(.14,.095,.06)*lit,1.-smoothstep(-.036,.047,d.y));
  return c;
}
vec3 atmosphere(vec3 rgb, vec3 p){
  vec3 v=p-cameraPosition;
  float l=length(v);
  float fwd=pow(max(0.,dot(sun,v/l)),5.);
  float valley=exp(-.00053*max(0.,p.y));
  float dist=l*(.000030+valley*.000016);
  vec3 fog=mix(vec3(.49,.71,.858),vec3(.552,.648,.768),evening);
  fog=mix(fog,vec3(.48,.48,.626),dusk)+vec3(.215,.101,.047)*fwd*(.4+.6*evening);
  float f=1.-exp(-dist*pow(max(.01,l*.00009),.39));
  float closeHaze=1.-exp(-.00027*max(0.,l-125.));
  float inDistrict=max(coverage(cameraPosition.xz,zoneA),coverage(cameraPosition.xz,zoneB));
  f=max(f,closeHaze*inDistrict*(1.-smoothstep(350.,1100.,cameraPosition.y))*.86);
  vec3 c=mix(rgb,mix(fog,vec3(.757,.799,.81),.37*inDistrict),f);
  return mix(c,skyLight(v/l),smoothstep(17500.,34000.,l));
}
float clouds(vec2 p){
  vec2 q=(p+vec2(8.,-2.)*clock)*.000038;
  return smoothstep(.29,.744,noiseT(q*.21)*.75+.25*noiseT(q*.61));
}
`
const vert = `varying vec3 wp;
void main(){wp=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const ground = `
uniform sampler2D occlusion,lanesA,lanesB;
uniform vec2 origin;
varying vec3 wp;
void main(){
  if(cameraPosition.y<0. && wp.y<0.5) discard;
  vec2 uv=wp.xz/size+.5;
  vec3 rgb=texture2D(aerial,uv).rgb;
  vec3 n=texture2D(normalMap,wp.xz/98304.+.5).rgb;
  vec3 N=normalize(vec3((.502-n.r)*3.54,1.,(.502-n.g)*3.54));
  float m=noiseT(wp.xz*.00034);
  float fine=noiseT(wp.xz*.0011);
  float terrainVar=noiseT(wp.xz*.000023);
  vec3 edge=mix(vec3(.124,.204,.177),vec3(.348,.365,.258),m*.4+terrainVar*.6);
  edge=mix(edge,vec3(.53,.51,.47),smoothstep(900.,1950.,wp.y));
  float margin=max(abs(uv.x-.5),abs(uv.y-.5));
  rgb=mix(rgb,edge,smoothstep(.437,.498,margin));
  float bright=smoothstep(.15,.63,rgb.g);
  float forest=(1.-bright)*smoothstep(.0,.095,rgb.g-rgb.r+.045);
  rgb=mix(rgb,rgb*vec3(1.25,1.24,1.02),forest);
  vec3 extra=texture2D(detailTex,mat2(.95,-.32,.32,.95)*wp.xz/1170.).rgb;
  float town=texture2D(habitat,uv).r;
  float orchard=smoothstep(.11,.51,forest)*.84;
  float tilled=(1.-orchard)*(1.-town);
  float grainDetail=(extra.g-.45)*.73;
  float plot=(extra.b-.449)*.82;
  float sloped=smoothstep(.92,.98,N.y);
  float fineTree=grainDetail*(1.-.68*town);
  rgb*=.874+.25*m+.22*(fine-.48)+fineTree+plot*tilled*sloped;
  rgb*=vec3(.92,.92,.936);
  vec3 block=vec3(.131,.142,.155)+extra.r*vec3(.535,.516,.46);
  rgb=mix(rgb,block,town*.39);
  rgb*=.934+.116*extra.r;
  vec3 occ=texture2D(shadowTex,wp.xz/98304.+.5).rgb;
  float exposed=1.-mix(mix(occ.r,occ.g,evening),occ.b,dusk);
  rgb=mix(vec3(.043,.075,.11),rgb,1.08);
  float sky=clouds(wp.xz);
  float light=max(dot(N,sun),0.);
  float sunlit=smoothstep(-.09,.73,dot(N,sun));
  vec3 shade=mix(vec3(.32,.407,.535),vec3(.423,.56,.656),N.y);
  vec3 key=mix(vec3(1.,.963,.827),vec3(1.,.742,.48),evening);
  float cloudLight=(.44+.67*sky)*exposed;
  rgb*=shade+key*(.26+.98*light+.24*sunlit)*cloudLight;
  rgb*=.76+.27*n.b;
  rgb+=vec3(.011,.023,.053)*(1.-sunlit*cloudLight);
  rgb=mix(rgb,rgb*vec3(.73,.88,1.2)+vec3(.005,.011,.034),.35*forest);
  rgb+=vec3(.09,.045,.012)*bright*cloudLight*(1.-forest);
  rgb=mix(rgb,rgb*vec3(.52,.6,.75)+vec3(.025,.012,.07),dusk);
  float localShade=texture2D(occlusion,(wp.xz-origin)/6144.+.5).r;
  rgb*=1.-localShade*.68*(1.-smoothstep(1830.,2840.,length(wp-cameraPosition)));
  // Lights are surface-locked and mipmapped, for a stable line of windows at dusk.
  vec3 lit=vec3(.96,.55,.22)*dusk*town*smoothstep(.39,.73,extra.r)*(.42+.48*m);
  float weightA=coverage(wp.xz,zoneA),weightB=coverage(wp.xz,zoneB);
 float inside=max(weightA,weightB);
 vec3 street=mix(texture2D(lanesB,(wp.xz-zoneB.xy)/max(1.,zoneB.z)+.5).rgb,
 texture2D(lanesA,(wp.xz-zoneA.xy)/max(1.,zoneA.z)+.5).rgb,weightA/max(.0001,weightA+weightB));
   street*=vec3(.986,.967,.925)+vec3(.33,.30,.276)*sky;
  if(inside>.0){
    float shadow=castShadow(wp,N);
    street*=mix(vec3(1.08,1.056,1.),vec3(.69,.761,.864),shadow);
    vec2 paving=mat2(.927,.375,-.375,.927)*wp.xz;
    vec2 tile=abs(fract(paving*vec2(1.07,1.92)+vec2(.5*floor(paving.y*1.92),0.))-.5);
    street*=1.-.16*smoothstep(.412,.49,max(tile.x,tile.y))*(1.-smoothstep(110.,285.,distance(wp,cameraPosition)));
  }
  street=mix(street,street*vec3(1.,.807,.685)+vec3(.04,.016,.007),evening);
  street=mix(street,street*vec3(.47,.61,.82)+vec3(.012,.019,.055),dusk);
  rgb=mix(rgb,street,inside);lit*=1.-inside*.88;
  gl_FragColor=vec4(atmosphere(rgb+lit,wp),1.);
}`
const water = `
uniform sampler2D mirror;
uniform mat4 reflected;
varying vec3 wp;
void main(){
  vec2 uv=wp.xz/size+.5;
  float bank=texture2D(shore,uv).r;
  if(bank<.195)discard;
  vec2 q=wp.xz;
  float t=clock;
  vec3 eye=normalize(cameraPosition-wp);

  float ndv=clamp(eye.y,.0,1.);
  float a=noiseT(q*vec2(.00053,.0029)+t*vec2(.0004,.0027));
  float b=noiseT(q*vec2(.00016,.00086)-t*vec2(.0002,.00058));
  float c=noiseT(q*vec2(.000075,.000157)+vec2(.0001,.00017)*t);
  float d=noiseT(q.yx*vec2(.00010,.000065));
  vec2 n=vec2(a*.75+b*.5+c*.25-.75,b*.45+a*.5+c*.32-.635);
  vec4 clip=reflected*vec4(wp,1.);
  vec2 coord=clip.xy/clip.w*.5+.5;
  vec3 reflection=texture2D(mirror,clamp(coord+n*vec2(.034,.089),vec2(.002),vec2(.998))).rgb;
  vec3 deep=mix(vec3(.027,.25,.363),vec3(.076,.388,.483),c*.68+d*.32);
  vec3 body=mix(vec3(.18,.614,.58),deep,smoothstep(.228,.78,bank));
  body+=vec3(.015,.056,.051)*(c+d-1.);
  float fresnel=.087+.896*pow(1.-ndv,3.1);
  body*=mix(vec3(1.),vec3(.51,.469,.68),dusk);
  body*=.79+.31*clouds(wp.xz);
  vec3 rgb=mix(body,reflection,min(.89,fresnel+.045*n.x));
  vec3 halfDir=normalize(eye+sun);
  float spec=dot(halfDir,normalize(vec3(n.x*.24,1.,n.y*.29)));
  float glint=pow(max(0.,spec),580.)*.97+pow(max(0.,spec),62.)*.19;
  rgb+=mix(vec3(1.,.95,.83),vec3(1.,.67,.31),evening)*glint;
  rgb+=vec3(.060,.093,.103)*(.65*a+.55*b-.6);
  rgb+=vec3(.14,.16,.142)*(1.-smoothstep(.23,.275,bank));
  gl_FragColor=vec4(mix(rgb,atmosphere(rgb,wp),.68),1.);
}`
export class Scenery {
  scene = new T.Scene()
  mirrorCam = new T.PerspectiveCamera()
  rt = new T.WebGLRenderTarget(640, 384, {
    depthBuffer: true,
    minFilter: T.LinearFilter,
  })
  lake: T.Mesh
  sky: T.Mesh
  banks: CloudBanks
  ground: Ground
  districts: Districts
  villages: Villages
  uniforms
  lastX = 1e9
  lastZ = 0
  frame = 0
  constructor(atlas: Atlas) {
    const { aerial, normal, grain, azure, gold, shore, world } = atlas
    const u = (this.uniforms = {
      canopy: { value: atlas.canopy },
      zoneA: { value: new T.Vector3() },
      zoneB: { value: new T.Vector3() },
      lanesA: { value: null },
      lanesB: { value: null },
      detailTex: { value: atlas.detail },
      habitat: { value: atlas.habitat },
      shadowTex: { value: atlas.shade },
      aerial: { value: aerial },
      normalMap: { value: normal },
      grain: { value: grain },
      shore: { value: shore },
      azure: { value: azure },
      gold: { value: gold },
      mirror: { value: this.rt.texture },
      reflected: { value: new T.Matrix4() },
      clock: { value: 0 },
      sun: { value: new T.Vector3() },
      evening: { value: 0 },
      dusk: { value: 0 },
    })
    this.sky = new T.Mesh(
      new T.SphereGeometry(45000, 40, 28),
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vert,
        fragmentShader:
          common +
          `varying vec3 wp;
      void main(){gl_FragColor=vec4(skyLight(normalize(wp-cameraPosition)),1.);}`,
        side: T.BackSide,
        depthWrite: false,
      }),
    )
    this.sky.frustumCulled = false
    this.sky.renderOrder = -2
    this.scene.add(this.sky)
    this.ground = new Ground(
      this.scene,
      world,
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vert,
        fragmentShader: common + ground,
        side: T.DoubleSide,
      }),
    )
    this.lake = new T.Mesh(
      new T.PlaneGeometry(24000, 43000).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vert,
        fragmentShader: common + water,
      }),
    )
    this.lake.position.set(0, 0, -2050)
    this.lake.renderOrder = 2
    this.scene.add(this.lake)
    this.villages = new Villages(
      this.scene,
      world,
      u,
      common,
      atlas.aerial.image,
    )
    this.districts = new Districts(world, this.villages, u, common)
    this.banks = new CloudBanks(this.scene, atlas.vapor, u, world)
  }
  draw(
    renderer: T.WebGLRenderer,
    cam: T.PerspectiveCamera,
    t: number,
    day: number,
    yaw: number,
    pitch: number,
    roll: number,
  ) {
    const m = this.mirrorCam,
      u = this.uniforms,
      pos = cam.position
    const angle = [-42, -51, -73][day] * rad,
      alt = [0.406, 0.122, 0.052][day]
    u.sun.value.set(Math.sin(angle), alt, -Math.cos(angle)).normalize()
    u.clock.value = t
    u.evening.value = day === 0 ? 0 : 1
    u.dusk.value = day === 2 ? 1 : 0
    if (
      this.districts.tick(renderer, pos, day, yaw, t) ||
      Math.hypot(this.lastX - pos.x, this.lastZ - pos.z) > 320
    ) {
      this.ground.update(pos.x, pos.z)

      this.villages.update(pos.x, pos.z)
      this.lastX = pos.x
      this.lastZ = pos.z
    }
    this.villages.tick(t, pos)
    this.banks.tick(t)
    if (this.frame++ % 2 === 0) {
      m.copy(cam)
      m.position.y = -pos.y
      m.rotation.set(-pitch, -yaw, -roll, 'YXZ')
      m.updateMatrixWorld()
      this.sky.position.copy(m.position)
      u.reflected.value.multiplyMatrices(
        m.projectionMatrix,
        m.matrixWorldInverse,
      )
      this.lake.visible = false
      this.villages.group.visible = false
      renderer.setRenderTarget(this.rt)
      renderer.clear()
      renderer.render(this.scene, m)
      renderer.setRenderTarget(null)
      this.lake.visible = true
      this.villages.group.visible = true
    }
    this.sky.position.copy(pos)
    renderer.clear()
    renderer.render(this.scene, cam)
  }
}
