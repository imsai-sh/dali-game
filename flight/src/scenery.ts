import { rangeFrame, rangeGeometry, valleyGeometry } from './shore/range'
import type { Route } from './shore/route'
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
  // A low mist over the streets should not wash out high ridges behind them.
  float low=1.-smoothstep(130.,660.,p.y);
  f=max(f,closeHaze*low*inDistrict*(1.-smoothstep(350.,1100.,cameraPosition.y))*.76);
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
// Both renderers sample the same elevation, satellite, relief and shadow
// textures in the map frame. Colours here are display-referred, as in flight.
const surface = `
vec3 surface(vec3 wp,out vec3 N,out vec3 extra,out float sky,out float town,out float m){
  vec2 uv=wp.xz/size+.5;
  vec3 rgb=texture2D(aerial,uv).rgb;
  vec3 n=texture2D(normalMap,wp.xz/98304.+.5).rgb;
  N=normalize(vec3((.502-n.r)*3.54,1.,(.502-n.g)*3.54));
  m=noiseT(wp.xz*.00034);
  float fine=noiseT(wp.xz*.0011);
  float terrainVar=noiseT(wp.xz*.000023);
  vec3 edge=mix(vec3(.124,.204,.177),vec3(.348,.365,.258),m*.4+terrainVar*.6);
  edge=mix(edge,vec3(.53,.51,.47),smoothstep(900.,1950.,wp.y));
  float margin=max(abs(uv.x-.5),abs(uv.y-.5));
  rgb=mix(rgb,edge,smoothstep(.437,.498,margin));
  float bright=smoothstep(.15,.63,rgb.g);
  float forest=(1.-bright)*smoothstep(.0,.095,rgb.g-rgb.r+.045);
  rgb=mix(rgb,rgb*vec3(1.25,1.24,1.02),forest);
  extra=texture2D(detailTex,mat2(.95,-.32,.32,.95)*wp.xz/1170.).rgb;
  town=texture2D(habitat,uv).r;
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
  sky=clouds(wp.xz);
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
  // Clear winter light on the east face of Cangshan. The DEM is in metres
  // above Erhai. Snow is an art-directed layer, not a weather observation.
  float asl=wp.y+1965.5;
  float mountain=smoothstep(2130.,2460.,asl);
  float slope=1.-N.y;
  float cut=smoothstep(.042,.336,slope);
  float gully=clamp((.94-n.b)*4.,0.,1.);
  float flake=mix(m,fine,.35);
  float stone=noiseT(wp.xz*vec2(.00013,.000064)+wp.y*.000047);
  float drift=noiseT(wp.zx*.000047+vec2(.347,.629));
  float cover=asl+225.*(terrainVar-.5)+145.*(stone-.5);
  float warmLight=smoothstep(-.26,.84,dot(N,sun));
  float relief=clamp(.54*warmLight+.33*cloudLight+.15*sky,0.,1.);
  // Evergreen in the lower gullies, fir to russet scrub and exposed rock.
  vec3 pine=rgb*vec3(.72,.66,.89)+vec3(.022,.045,.105);
  pine=mix(pine,vec3(.033,.094,.172)+.53*pine,.58*(1.-sky));
  vec3 heath=mix(vec3(.16,.144,.159),vec3(.51,.389,.265),relief);
  heath*=.83+.36*terrainVar;
  vec3 crag=mix(vec3(.105,.129,.19),vec3(.57,.522,.462),relief);
  crag*=.63+.47*stone+.3*flake;
  float outcrop=smoothstep(.28,.81,cut+.28*(stone-.5)+.33*(drift-.5));
  outcrop=max(outcrop,smoothstep(3510.,4070.,cover)*.83);
  vec3 alpine=mix(pine,heath,smoothstep(3140.,3600.,cover));
  alpine=mix(alpine,crag,outcrop*smoothstep(2540.,3200.,asl));
  alpine*=.79+.23*flake+.21*drift-.19*gully;
  // Snow collects in sheltered folds and breaks on steep, exposed rock.
  // Sample filtered world-space fields so the pattern stays put in motion.
  float shelter=clamp(.76*gully-.83*smoothstep(.19,.46,slope)-.26*N.z,-1.,1.);
  float load=cover-3500.+370.*shelter+455.*(drift-.5)+705.*(flake-.5)+470.*(stone-.5);
  float edgeWidth=47.+min(85.,fwidth(asl)*1.7);
  float snow=smoothstep(-edgeWidth,edgeWidth,load)*(1.-.95*smoothstep(.127,.377,slope));
  vec3 ice=mix(vec3(.463,.594,.766),vec3(1.08,1.042,.981),smoothstep(.1,.78,relief));
  // Local contrast from the filtered shrub/rock detail atlas. Exposed
  // islands remain visible in snow even right at the crest.
  float scrub=.57*extra.g+.17*m+.26*flake;
  float islands=smoothstep(.544,.675,scrub+.11*(terrainVar-.5));
  ice*=.71+.15*stone+.31*scrub;
  snow*=1.-.61*islands;
  // Thin rock ribs peeking through snow on the upper faces.
  snow*=1.-.79*smoothstep(.08,.24,slope)*smoothstep(.51,.69,.6*stone+.4*drift);
  vec3 late=mix(vec3(1.),vec3(1.19,.88,.79),evening);
  alpine=mix(alpine,ice,snow)*late;
  rgb=mix(rgb,alpine,mountain);
  rgb=mix(rgb,rgb*vec3(.52,.6,.75)+vec3(.025,.012,.07),dusk);
  return rgb;
}
`
const rangeVertex = `
varying vec3 wp,delta;
#ifdef FOOTHILLS
attribute vec4 site;
attribute float tone;
uniform vec2 center;
varying float value;
#endif
void main(){
  wp=position;
  #ifdef FOOTHILLS
    vec2 v=normalize(center-site.xz);
    vec2 front=mat2(.94,.342,-.342,.94)*v;
    vec2 side=vec2(front.y,-front.x);
    wp=site.xyz;
    wp.xz+=(side*position.x+front*position.z*.61)*(7.+site.w*3.);
    wp.y+=position.y*(6.+site.w*5.);
    value=tone*(.74+.23*site.w);
  #endif
  vec4 local=modelMatrix*vec4(wp,1.);
  delta=(local.xyz-cameraPosition)*mat3(modelMatrix);
  gl_Position=projectionMatrix*viewMatrix*local;
}`
const rangeFragment = `
varying vec3 wp,delta;
#ifdef FOOTHILLS
varying float value;
#endif
void main(){
  #ifdef FOOTHILLS
    vec3 rgb=value*mix(vec3(.99,.97,.925),vec3(.63,.62,.74),dusk);
  #else
    vec3 N,extra;
    float sky,town,m;
    vec3 rgb=surface(wp,N,extra,sky,town,m);
    // From the summit and inland streets Erhai lies below the street deck.
    // Use the measured lake mask, not a plane at the local pond elevation.
    float lake=smoothstep(.195,.38,texture2D(shore,wp.xz/size+.5).r);
    vec3 water=mix(vec3(.115,.361,.501),vec3(.079,.137,.259),dusk);
    rgb=mix(rgb,water*(.8+.35*sky),lake*(1.-smoothstep(0.,1.,wp.y)));
  #endif
  float d=length(delta);
  vec3 ray=delta/max(1.,d);
  float valley=1.-smoothstep(100.,980.,wp.y);
  float haze=1.-exp(-d*(.000024+.000052*valley));
  float lowland=(1.-smoothstep(100.,490.,wp.y))*(1.-smoothstep(470.,1520.,wp.y-delta.y));
  haze=max(haze,.49*lowland*smoothstep(320.,1800.,d));
  float backlight=pow(max(0.,dot(sun,ray)),5.);
  vec3 air=mix(vec3(.327,.54,.844),vec3(.93,.669,.534),evening);
  air=mix(air,vec3(.38,.426,.617),dusk);
  air+=vec3(.215,.12,.081)*backlight;
  vec3 mist=mix(vec3(.468,.619,.751),vec3(.952,.731,.57),evening);
  air=mix(air,mix(mist,vec3(.414,.452,.62),dusk),valley);
  air=mix(air,mix(vec3(.567,.669,.737),vec3(.386,.437,.606),dusk),lowland*(1.-smoothstep(1000.,3340.,d)));
  rgb=mix(rgb,air,haze);
  rgb=mix(rgb,air,smoothstep(17200.,28800.,d)*.7);
  gl_FragColor=sRGBTransferEOTF(vec4(rgb,1.));
  #include <colorspace_fragment>
}`
const ground = `
uniform sampler2D occlusion,lanesA,lanesB;
uniform vec2 origin;
varying vec3 wp;
void main(){
  if(cameraPosition.y<0. && wp.y<0.5) discard;
  vec3 N,extra;
  float sky,town,m;
  vec3 rgb=surface(wp,N,extra,sky,town,m);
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
  constructor(private atlas: Atlas) {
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
        fragmentShader: common + surface + ground,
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
  range(route: Route) {
    const frame = rangeFrame(route)
    const compact = matchMedia('(pointer: coarse)').matches
    const terrain = new T.Mesh(
      rangeGeometry(route, this.atlas.world, compact),
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: rangeVertex,
        fragmentShader: common + surface + rangeFragment,
      }),
    )
    frame.add(terrain)
    if (route.config.city?.setting !== 'summit') {
      const sites = valleyGeometry(
        route,
        this.atlas.world,
        terrain.geometry,
        compact,
      )
      const valley = new T.Mesh(
        sites,
        new T.ShaderMaterial({
          uniforms: {
            ...this.uniforms,
            center: { value: new T.Vector2(...route.config.anchor) },
          },
          defines: { FOOTHILLS: 1 },
          vertexShader: rangeVertex,
          fragmentShader: common + rangeFragment,
          side: T.DoubleSide,
        }),
      )
      valley.frustumCulled = false
      frame.add(valley)
    }
    new CloudBanks(frame, this.atlas.vapor, this.uniforms, this.atlas.world)
    return frame
  }
  light(t: number, day: number) {
    const u = this.uniforms
    const angle = [-42, -51, -73][day] * rad,
      alt = [0.406, 0.122, 0.052][day]
    u.sun.value.set(Math.sin(angle), alt, -Math.cos(angle)).normalize()
    u.clock.value = t
    u.evening.value = day === 0 ? 0 : 1
    u.dusk.value = day === 2 ? 1 : 0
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
