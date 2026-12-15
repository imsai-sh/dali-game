// Shore profiles are sampled in the same frame used for collision. Encode
// two signed distances in RGBA8 to avoid float filtering on phone GPUs.
import * as T from 'three'

export function lakeSurface(route, noise, reflection, mirror, time, day) {
  const samples = new Uint8Array(4096 * 4)
  const write = (i, x) => {
    const n = Math.round(T.MathUtils.clamp(x + 256, 0, 511.99) * 128)
    samples[i] = n >> 8
    samples[i + 1] = n & 255
  }
  for (let i = 0; i < 4096; i++) {
    const s = i * 0.5 - 1024
    const bank = route.shore(s)
    write(i * 4, bank)
    write(i * 4 + 2, Math.min(bank, route.survey?.edge(s) ?? bank))
  }
  const coast = new T.DataTexture(samples, 4096, 1)
  coast.minFilter = coast.magFilter = T.LinearFilter
  coast.needsUpdate = true
  // Sun and ambient occlusion under the stilts and around roots, independent
  // of the size of the shadow cascade. This is a single-channel light mask.
  const sheet = document.createElement('canvas')
  sheet.width = 512
  sheet.height = 2048
  const ctx = sheet.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 512, 2048)
  ctx.setTransform(2, 0, 0, 2, 352, 1140)
  ctx.lineCap = 'round'
  for (const path of route.region.streets.docks) {
    ctx.beginPath()
    for (const [a, b] of path) {
      const [x, s] = route.local(a, b)
      ctx.lineTo(x + 0.68, s + 0.27)
    }
    for (const [w, a] of [
      [6.8, 0.12],
      [5.5, 0.26],
      [4.3, 0.52],
    ]) {
      ctx.lineWidth = w
      ctx.strokeStyle = 'rgba(0,0,0,' + a + ')'
      ctx.stroke()
    }
  }
  function pool(x, s, w, l, a) {
    ctx.save()
    ctx.translate(x, s)
    ctx.scale(w, l)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (const { x, s } of route.survey?.trees ?? []) {
    pool(x, s, 2.1, 1.8, 0.91)
    pool(x + 3, s + 1, 6, 3.9, 0.54)
  }
  const mask = new T.CanvasTexture(sheet)
  mask.flipY = false
  const strength = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: {
      coast: { value: coast },
      ao: { value: mask },
      uMirror: mirror,
      uReflection: { value: reflection },
      uTime: time,
      day,
      live: strength,
    },
    vertexShader: `varying vec3 P;void main(){P=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    fragmentShader: `
 uniform sampler2D coast,ao,uReflection;
 uniform mat4 uMirror;
 uniform float uTime, day, live;
 varying vec3 P;
 ${noise}
 // Directional wave slopes. Integrate short waves out once they cover
 // less than a few fragments. World coordinates keep the pattern anchored.
 vec2 wave(vec2 p,vec2 k,float t,float phase,float amp,float footprint){
    float fade=1.-smoothstep(.58,2.55,length(k)*footprint);
    return normalize(k)*cos(dot(p,k)+phase+t)*amp*fade;
 }
 void main(){
   vec3 V=normalize(cameraPosition-P);
   float d=length(cameraPosition-P);
   float f=length(fwidth(P.xz));
   vec4 code=texture2D(coast,vec2((1024.-P.z+.25)/2048.,.5));
   vec2 boundary=vec2(dot(code.rg,vec2(510.,1.9921875)),dot(code.ba,vec2(510.,1.9921875)))-256.;
   float dist=max(0.,boundary.x-P.x);
   float marsh=max(0.,boundary.x-boundary.y);
   // Fade out the near-bank shading beyond the sampled coastline.
   float beyond=max(${route.min.toFixed(2)}+P.z,-P.z-(${route.max.toFixed(2)}));
   dist=mix(dist,175.,smoothstep(25.,375.,beyond));
   ${route.config.city ? 'dist=21.;marsh=0.;' : ''}
   vec2 p=P.xz;
   float t=uTime;
   float flow=n2(p*.125+vec2(t*.044,0.));
   float w1=n2(p*vec2(.67,1.14)+vec2(t*.23,t*.1));
   float w2=n2(p*vec2(1.81,3.91)-vec2(t*.16,t*.38));
   float ripples=(w2-.5)*(1.-smoothstep(.065,.37,f));
   float warp=(flow-.5)*3.8+(w1-.5)*1.3;
   vec2 grad=wave(p,vec2(.61,1.16),t*.86,warp,.032,f)
       +wave(p,vec2(2.94,-.85),-t*1.48,1.4*warp,.043,f)
       +wave(p,vec2(1.92,4.61),t*2.18,warp*2.,.047,f)
       +wave(p,vec2(7.45,1.34),-t*1.96,warp*2.73,.042,f)
       +wave(p,vec2(-3.29,12.6),t*2.61,warp*4.2,.039,f);
   grad+=vec2(ripples,(w1-.5)*(1.-smoothstep(.19,1.,f)))*.12;
   // Break up repeating bands at flight height and suppress high
   // frequencies as the projected footprint grows.
   grad*=(.76+.28*flow)*(1.-.77*smoothstep(24.,112.,cameraPosition.y));
   grad+=vec2(flow-.5,n2(p*.068+4.39)-.5)*.05*smoothstep(15.,55.,cameraPosition.y);
   float v=clamp(V.y,0.,1.);
   vec3 N=normalize(vec3(grad.x,1.,grad.y));
   vec3 R=reflect(-V,N);
   float fresnel=.046+.83*pow(1.-clamp(dot(N,V),.03,1.),4.);
   float sand=fbm(p*.093);
   float depth=dist*(.76+.63*sand);
   float reeds=(1.-smoothstep(.25,1.04,depth/max(1.,marsh)))*smoothstep(2.,16.,marsh);
   vec3 deep=mix(vec3(.021,.17,.215),vec3(.016,.088,.17),smoothstep(20.,156.,depth));
   vec3 water=mix(vec3(.084,.27,.25),deep,smoothstep(.3,24.,depth));
   water=mix(water,vec3(.068,.171,.117),reeds*(.52+.38*sand));
   float shelf=1.-smoothstep(.0,4.+2.*sand,depth);
   vec3 gravel=mix(vec3(.13,.128,.068),vec3(.28,.235,.165),fbm(p*3.+grad*.4));
   water=mix(water,gravel,shelf*(.28+.53*v));
   water*=.82+.31*sand+.27*(flow-.5)+.31*grad.x;
   vec3 sky=mix(vec3(.53,.68,.788),vec3(.098,.285,.57),smoothstep(.0,.66,R.y));
   vec3 warm=day>1.5?vec3(.19,.29,.49):day>.5?vec3(1.06,.69,.52):vec3(1.);
   sky*=warm;
   water*=warm;
   vec4 proj=uMirror*vec4(P,1.);
   vec2 st=proj.xy/max(.001,proj.w)*.5+.5;
   st+=vec2(dot(grad,vec2(V.z,-V.x)),dot(grad,V.xz))*vec2(.087,.36)+grad*.013;
   vec2 frame=smoothstep(vec2(0.),vec2(.08),min(st,1.-st));
   vec3 ref=mix(sky,texture2D(uReflection,clamp(st,.002,.998)).rgb,frame.x*frame.y*live);
   // Keep trees legible in the middle distance. There is no mirror at
   // high altitude, so use a diffuse sky lobe there instead of stale frames.
   water=mix(water,ref,clamp(fresnel*.84+.16,.14,.89));
   vec2 field=vec2((p.x+176.)/256.,(570.-p.y)/1024.);
   float occ=texture2D(ao,field).r;
   water*=mix(.31,1.,occ)*(.62+.38*smoothstep(.0,1.35,dist));
   vec3 L=normalize(vec3(-.82,day>.5?.26:.68,.38));
   float sun=max(0.,dot(L,R));
   float sheen=pow(sun,44.)*.44+pow(sun,355.)*1.53;
   water+=vec3(1.,.87,.62)*sheen*warm*occ;
   float sparkle=smoothstep(.036,.145,abs(grad.x+.37*grad.y));
   water+=vec3(.057,.079,.086)*sparkle*(1.-smoothstep(58.,165.,d))*occ;
   water=mix(water,vec3(.45,.606,.76)*warm,.88*smoothstep(200.,2700.,d));
   gl_FragColor=vec4(water,1.);
   #include <colorspace_fragment>
 }`,
  })
  return {
    material,
    strength,
    dispose() {
      coast.dispose()
      mask.dispose()
    },
  }
}
