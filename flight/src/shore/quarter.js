import { parkland } from './park'
import { rgb as detailColor } from './detail'
import { fortifications } from './gates'
import { lakesideInn } from './lakeside'
import { character, placeSeed } from './style'
import { elevation, houseFront } from './facade'
import { borders } from './grove'
import * as T from 'three'
import { stream as randomStream } from './route'
export function neighborhood(
  scene,
  route,
  records,
  noise,
  surfaces,
  physics,
  green,
) {
  const { shore } = route
  const city = route.config.city
  const {
    homes,
    pleins,
    lanes,
    fields,
    ponds,
    shops: buildings,
    plans,
  } = records
  const copse = [...records.copse]
  const basin = new T.Group()
  scene.add(basin)
  const details = new Map()
  let output = basin
  function register(x, s, build) {
    const i = Math.floor(x / 32),
      j = Math.floor(s / 32)
    const id = i * 65536 + j
    let cell = details.get(id)
    if (!cell)
      details.set(id, (cell = { x: i * 32 + 16, s: j * 32 + 16, build: [] }))
    cell.build.push(build)
  }
  // Only geometry changes. The same solid and collision plan stay in place.
  let last
  function refresh(x, s, y) {
    const low = y < 78
    if (
      last &&
      last.low === low &&
      (!low || (x - last.x) ** 2 + (s - last.s) ** 2 < 9)
    )
      return false
    last = { x, s, low }
    let changed = false
    for (const cell of details.values()) {
      const distance = (cell.x - x) ** 2 + (cell.s - s) ** 2
      const show = low && distance < (cell.group ? 107 : 88) ** 2
      if (show && !cell.group) {
        output = cell.group = new T.Group()
        const beds = borders(output, green)
        for (const build of cell.build) build(beds.plant, true)
        beds.finish()
        flush()
        basin.add(output)
        output = basin
        changed = true
      } else if (!show && cell.group) {
        for (const mesh of cell.group.children) mesh.geometry.dispose()
        cell.group.removeFromParent()
        cell.group = undefined
        for (const build of cell.build) build(null, false)
        changed = true
      }
    }
    return changed
  }
  // Static ground occlusion, plotted into one local texture in coordinates shared by the lots.
  const map = document.createElement('canvas')
  map.width = map.height = 2048
  const ctx = map.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 2048, 2048)
  ctx.translate(512, city ? 1390 : 1240)
  ctx.scale(1.16, 1.16)
  for (const { x, s, l, d, a } of homes) {
    ctx.save()
    ctx.translate(x, s)
    ctx.rotate(-a)
    ctx.fillStyle = '#00000027'
    for (const b of [0.24, 0.59, 1.13, 1.95, 3.07])
      ctx.fillRect(-d / 2 - b, -l / 2 - b, d + b * 2, l + b * 2)
    ctx.restore()
  }
  for (const { x, s, h } of copse) {
    ctx.fillStyle = '#12211235'
    for (const k of [0.54, 0.31, 0.18]) {
      ctx.beginPath()
      ctx.arc(x, s, h * k, 0, 6.29)
      ctx.fill()
    }
  }
  for (const { outline } of plans) {
    ctx.beginPath()
    for (const [x, s] of outline) ctx.lineTo(x, s)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0d152030'
    for (const w of [1, 2, 4, 7]) {
      ctx.lineWidth = w
      ctx.stroke()
    }
  }
  const occlusion = new T.CanvasTexture(map)
  occlusion.flipY = false
  const mat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
  })
  mat.shadowSide = T.DoubleSide
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float code;varying vec3 vp;varying vec3 texcoord;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vp=position;texcoord=vec3(uv,code);',
      )
    sh.uniforms.masonry = { value: surfaces.masonry }
    sh.uniforms.paving = { value: surfaces.paving }
    sh.uniforms.occMap = { value: occlusion }
    sh.fragmentShader =
      'uniform sampler2D paving; uniform sampler2D masonry; uniform sampler2D occMap; varying vec3 vp;varying vec3 texcoord;\n' +
      noise +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    float occ=texture2D(occMap,vec2(.25,${city ? '0.6787109375' : '0.60546875'})+vec2(vp.x,-vp.z)*.00056640625).r;
    float kd=reflectedLight.directDiffuse.r/max(.001,diffuseColor.r);
    float bright=smoothstep(.016,.38,kd);
    vec3 base=diffuseColor.rgb;
    vec2 st=texcoord.xy;
    float k=texcoord.z;
    vec2 p=vp.xz+vp.y*vec2(.33,.87);
    float grain=fbm(p*1.37);
    float far=1.-smoothstep(.21,1.36,length(fwidth(st)));
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    vec2 plane=vec2(abs(N.x)>.68?vp.z:vp.x,vp.y);
    vec2 facadeUV=abs(N.y)>.68?vp.xz:plane;
    float reflectance=0.;
    vec3 reflected=vec3(0.);
    vec3 detail=texture2D(masonry,facadeUV*.308).rgb-.5;
    float localAO=1.;
    if(k>21.5){
      // Repeat by bay and floor, with stable tint and curtains per window.
      vec2 grid=abs(fract(st)-.5), aa=clamp(fwidth(st),vec2(.001),vec2(.21));
      vec2 frame=smoothstep(vec2(.371,.323)-aa,vec2(.371,.323)+aa,grid);
      float glass=(1.-frame.x)*(1.-frame.y);
      float seed=hash21(floor(st)+floor(vp.y/3.1));
      vec3 tint=mix(vec3(.027,.063,.082),vec3(.285,.436,.51),.43*fract(st.y)+.45*seed);
      tint=mix(tint,vec3(.415,.321,.207),.67*step(.84,seed));
      tint*=1.-.6*(1.-smoothstep(.004,.016+aa.x,grid.x))*far;
      base=mix(base*(.87+.15*grain+.26*detail.g),tint,glass);
      base*=1.-.29*smoothstep(.41,.49,grid.y)*far;
    }else if(k>20.5){
      // The flat Ximatan shore blends weathered granite and drifted snow.
      float frost=fbm(vp.xz*.042)+.22*(fbm(vp.xz*.27)-.5)+.24*(grain-.5);
      float shale=texture2D(paving,vp.xz*.21).g;
      vec3 rock=mix(vec3(.088,.086,.091),vec3(.336,.283,.227),shale);
      base=mix(rock,vec3(.79,.847,.904)*(.82+.32*shale),smoothstep(.362,.545,frost));
      grain=.5;
    }else if(k>19.5){
      vec3 grit=texture2D(paving,vp.xz*.23).rgb-.5;
      base*=.77+grain*.25+.8*grit.g+.41*grit.r;
      base+=.021*fbm(vp.xz*vec2(.83,.11));
    }else if(k>18.5){
      vec3 samplePavement=texture2D(paving,vp.xz*.18).rgb;
      float moss=smoothstep(.34,.65,fbm(p*.085)+.29*(grain-.5)+.26*(samplePavement.r-.5));
      vec3 grass=mix(vec3(.128,.182,.058),vec3(.387,.434,.15),fbm(p*.49));
      base=mix(base*.88,grass,moss)*(.48+.53*grain+.54*samplePavement.g);
    }else if(k>17.5){
      vec3 pavingSample=texture2D(paving,vp.xz*.2).rgb-.5;
      vec2 j=vp.xz*vec2(1.27,1.83); j.x+=.5*mod(floor(j.y),2.);
      vec2 join=abs(fract(j)-.5);
      float aa=clamp(length(fwidth(vp.xz)),.003,.16);
      float grout=smoothstep(.487-aa,.487+aa,max(join.x,join.y))*(1.-smoothstep(.03,.11,aa));
      base*=clamp(.87+grain*.17+.15*(hash21(floor(j))-.5)+pavingSample.r*.69+pavingSample.b*.58-.33*grout,.41,1.38);
      base=mix(base,vec3(.17,.23,.093),.26*smoothstep(.53,.72,fbm(vp.xz*.28)+pavingSample.g*.25));
    }else if(k>16.5&&k<17.5){
      // Recessed picture window. Use the reflection direction so the sky,
      // ridge and lake move with the viewer while the linen stays inside.
      vec3 eye=normalize(cameraPosition-vp);
      vec3 ray=reflect(-eye,N);
      vec2 skyuv=ray.xz*vec2(4.,5.);
      float mountain=.05+.075*fbm(skyuv*2.1)+.026*sin(13.*ray.z);
      float haze=smoothstep(.0,.042,ray.y-mountain);
      float cloud=smoothstep(.49,.72,fbm(skyuv+ray.y*6.));
      vec3 sky=mix(vec3(.36,.59,.78),vec3(.83,.89,.91),cloud);
      vec3 water=mix(vec3(.065,.129,.178),vec3(.13,.246,.307),smoothstep(-.4,.03,ray.y));
      vec3 shore=mix(water,vec3(.093,.157,.211),smoothstep(-.015,.004,ray.y));
      float tree=smoothstep(.41,.67,fbm(skyuv*3.2+ray.y*6.))* (1.-smoothstep(-.21,.28,ray.y));
      reflected=mix(mix(shore,sky,haze),vec3(.046,.093,.068),tree);
      vec2 uv=st-.084*vec2(eye.z,eye.y);
      float id=hash21(floor((vp.y-.59)/3.09)+base.rg*16.);
      float gap=mix(.14,.465,id);
      float seam=abs(uv.x-.46-.047*sin(uv.y*3.+id*7.));
      float curtain=smoothstep(gap-.012,gap+.012,seam);
      float fold=uv.x*96.+.91*sin(uv.y*3.);
      float pleat=(.116*cos(fold)+.054*sin(fold*2.))*(1.-smoothstep(.012,.067,fwidth(uv.x)));
      vec3 fabric=vec3(.68,.626,.535)*(.78+pleat+.096*uv.y);
      base=mix(base*.45,fabric,curtain*.84);
      float edge=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
      localAO=.52+.48*smoothstep(0.,.09,edge);
      reflectance=(.31+.43*pow(1.-abs(dot(eye,N)),2.))*(.71+.29*bright);
    }else if(k>15.5&&k<16.5){
      vec2 joint=vp.xz*vec2(1.25,2.3);
      joint.x+=mod(floor(joint.y),2.)*.5;
      vec2 rim=abs(fract(joint)-.5);
      float aa=clamp(length(fwidth(vp.xz)),.005,.25);
      float crack=smoothstep(.485-aa,.493+aa,max(rim.x,rim.y))*(1.-smoothstep(.05,.18,aa));
      base*=.68+.34*grain+.68*detail.g+.22*hash21(floor(joint))-.38*crack;
    }else if(k>.5&&k<1.5){
      vec2 f=st*vec2(5.8,3.48);
      float weight=smoothstep(.1,.92,max(fwidth(f).x,fwidth(f).y));
      vec2 tile=fract(f);
      float band=pow(max(0.,sin(tile.x*3.141593)),3.);
      float t=.74+.52*band-.27*smoothstep(.78,.96,tile.y)-.18*step(.87,tile.x)+.22*hash21(floor(f));
      t+=.42*detail.g;
      base*=mix(t,1.,weight)*(.74+.38*grain);
      base*=.89+.22*smoothstep(.06,.62,vp.y-floor(vp.y*.25)*4.);
      base+=vec3(.032,.032,.041)*smoothstep(.54,.72,fbm(p*.53));
      base+=vec3(.018,.026,.039)*bright;
    }else if(k>1.5&&k<2.5){
      vec2 v=fract(st);
      vec2 aa=clamp(fwidth(st),vec2(.005),vec2(.21));
      vec2 q=abs(v-.5);
      vec2 edge=smoothstep(vec2(.345,.262)-aa,vec2(.345,.262)+aa,q);
      float aperture=(1.-edge.x)*(1.-edge.y);
      float id=hash21(floor(st)+floor(vp.y/3.1)*3.27);
      float curtains=smoothstep(.17,.25,q.x+sin(v.y*5.+id)*.065)*step(.52,id);
      vec3 pane=mix(vec3(.03,.053,.074),vec3(.096,.167,.207),v.y+id*.34);
      pane=mix(pane,vec3(.33,.24,.17)+.05*sin(92.*v.x),curtains);
      vec3 frame=vec3(.102,.066,.047);
      vec2 border=smoothstep(vec2(.289,.222)-aa,vec2(.289,.222)+aa,q);
      float muntin=1.-smoothstep(.004,.021+aa.x,abs(fract(v.x*4.)-.5)*.25);
      float rail=1.-smoothstep(.004,.018+aa.y,abs(v.y-.615));
      pane=mix(pane,frame,max(max(border.x,border.y),max(muntin,rail)*far));
      base=mix(base*(1.+.65*detail.r),pane,aperture);
      base=mix(base,frame,(1.-smoothstep(.02,.039+aa.y,abs(v.y-.919)))*far);
      base=mix(base,vec3(.147,.138,.128)*(1.+1.08*detail.g),1.-smoothstep(.39,.54,vp.y));
      localAO*=.64+.36*smoothstep(.05,.42,1.-v.y);
    }else if(k>2.5&&k<3.5){
      float leaf=mix(grain,fbm(p*5.5),.38*far);
      base*=.49+.93*leaf;
      base+=vec3(.096,.089,.011)*smoothstep(.52,.65,leaf);
      bright=.38+.49*bright;
      kd=kd*.45+.134;
    }else if(k>3.5&&k<4.5){
      vec2 f=st*vec2(15.,6.);
      float row=.68+.29*smoothstep(.1,.32,fract(f.x))+.13*noiseTweak;
      base*=mix(row,1.,smoothstep(.15,.94,fwidth(f).x))*(.77+.5*grain);
      base=mix(base,vec3(.45,.45,.18),.46*smoothstep(.47,.5,max(abs(st.x-.5),abs(st.y-.5))));
    }else if(k>4.5&&k<5.5){
      vec2 q=p*.042;
      float m=fbm(q*.53);
      vec2 grid=q+vec2(.43*sin(q.y*.32),.54*cos(q.x*.27));
      float zone=hash21(floor(grid));
      vec3 grass=mix(vec3(.076,.228,.048),vec3(.45,.58,.148),m*.91+.34*zone);
      grass=mix(grass,vec3(.69,.55,.18),step(.79,zone)*.78);
      grass=mix(grass,vec3(.06,.31,.33),step(zone,.094)*.83);
      grass*=.72+.48*grain+.16*noiseTweak;
      vec2 g=abs(fract(grid)-.5);
      grass*=1.-.214*smoothstep(.45,.497,max(g.x,g.y));
      vec3 inner=mix(vec3(.143,.248,.083),base,smoothstep(.37,.67,fbm(p*.188)));
      vec3 soil=texture2D(paving,vp.xz*.393).rgb-.5;
      inner*=.71+.48*grain+soil.b*.94+soil.g*.69;
      inner*=vec3(.85,.89,.83);
      vec2 flecks=vp.xz*vec2(106.,56.);
      inner*=1.+(n2(flecks)-.5)*.86*(1.-smoothstep(.65,2.62,length(fwidth(flecks))));
      inner=mix(inner,vec3(.125,.185,.08),.7*smoothstep(.39,.68,n2(vp.xz*.8)+soil.r*.17));
      base=mix(inner,grass,smoothstep(142.,345.,vp.x+abs(vp.z)*.15));
      base=mix(base,vec3(.085,.212,.137)*(.67+grain*.64),smoothstep(645.,930.,vp.x));
      base=mix(base,vec3(.05,.23,.151)*(.68+grain*.66),smoothstep(710.,990.,abs(vp.z)));
    }else if(k>5.5&&k<6.5){
      vec3 road=texture2D(paving,vp.xz*.214).rgb-.5;
      vec2 blocks=vec2(st.x*6.0,st.y*1.27);
      blocks.x+=.5*mod(floor(blocks.y),2.);
      vec2 edge=abs(fract(blocks)-.5);
      float aa=clamp(length(fwidth(vp.xz))*1.45,.003,.12);
      float grout=smoothstep(.481-aa,.481+aa,max(edge.x,edge.y))*(1.-smoothstep(.063,.148,aa));
      base*=.55+.42*grain+road.g*.88+road.b*.46+.19*hash21(floor(blocks))-.37*grout;
      float verge=smoothstep(.432,.467,abs(st.x-.5));
      float patina=smoothstep(.455,.652,fbm(p*.49)+.23*road.g);
      base*=mix(1.,.80+.16*grain,verge);
      base=mix(base,base*vec3(.49,.555,.42),patina*(.35+.52*verge));
    }else if(k>6.5&&k<7.5){
      float run=fbm(plane*vec2(2.1,.31));
      float wet=1.-smoothstep(.34,1.52+run*.7,vp.y);
      localAO=(1.-.35*wet)*(.87+.13*smoothstep(.0,1.1,st.x));
      base*=clamp(1.+detail.r*.58+detail.g*.14+.16*(run-.5),.56,1.12);
      base=mix(base,vec3(.48,.398,.298),wet*smoothstep(.37,.81,run+detail.r*.29)*.48);
    }else if(k>7.5&&k<8.5){
      vec2 stoneCoord=facadeUV*vec2(1.77,4.6);
      stoneCoord.x+=.5*mod(floor(stoneCoord.y),2.);
      vec2 cut=abs(fract(stoneCoord)-.5);
      float gap=smoothstep(.44,.499,max(cut.x,cut.y))*(1.-smoothstep(.054,.48,length(fwidth(stoneCoord))));
      base*=.76+hash21(floor(stoneCoord))*.36+detail.g*1.24-gap*.31;
      localAO*=.36+.64*smoothstep(-.09,.51,vp.y);
    }else if(k>8.5&&k<9.5){
      vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 glassUV=vec2(atan(R.x,R.z)*6.,R.y*11.);
      float tops=fbm(glassUV*1.36);
      float top=smoothstep(.035,.116,R.y+.035*sin(23.*R.x)+.031*sin(17.*R.z)+.39*(tops-.48));
      reflected=mix(vec3(.055,.099,.068)*(.62+grain),vec3(.38,.554,.69)+.2*grain,top);
      vec2 reflectedBays=abs(fract(glassUV*vec2(.82,.53))-.5);
      float opposite=(1.-smoothstep(.25,.33,reflectedBays.x))*(1.-smoothstep(.28,.34,reflectedBays.y));
      reflected=mix(reflected,vec3(.212,.221,.209)*(.89-.67*opposite),smoothstep(.35,.62,tops)*(1.-top));
      reflectance=.18+.39*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      float drape=smoothstep(.43,.51,abs(st.x-.79)+sin(st.y*4.+floor(vp.y/3.))*.078)*step(.52,hash21(floor(vp.xz*.47)));
      float curtain=.67+.13*cos(st.x*34.)+.12*cos(st.x*69.);
      base=mix(base*.43,vec3(.55,.44,.294)*curtain,drape*.89);
      float lamp=1.-smoothstep(.048,.085,length(st-vec2(.59,1.244)));
      if(base.r>base.b*1.93)base+=lamp*vec3(1.,.63,.212);
      localAO*=.54+.46*smoothstep(.01,.22,st.x);
    }else if(k>9.5&&k<10.5){
      base*=clamp(1.+.86*detail.b+.42*detail.g,.41,1.58);
    }else if(k>10.5&&k<11.5){
      vec2 v=vec2(fract(st.x*2.63)-.5,st.y*5.43-.5);
      float diamond=abs(v.x)+abs(v.y);
      float ink=(1.-smoothstep(.03,.059,abs(diamond-.26)))+1.-smoothstep(.045,.093,diamond);
      base=mix(base,vec3(.79,.743,.621),ink*far);
    }else if(k>11.5&&k<12.5){
      base*=.82+.94*detail.b+.11*sin(st.x*53.);
    }else if(k>12.5&&k<13.5){
      base*=mix(.49+.64*fract(st.y*12.),.81,smoothstep(.01,.08,fwidth(st.y)));

    }else if(k>13.5&&k<14.5){
      // A darker joint behind the kerb and small individual granite slabs.
      float u=st.x, along=st.y;
      float aa=min(.22,fwidth(along));
      float joint=smoothstep(.46-aa,.496+aa,abs(fract(along)-.5))*(1.-smoothstep(.05,.22,aa));
      float stone=clamp(.73+.45*grain+detail.g*.91+hash21(floor(vec2(along,vp.z*.001)))*.19,.38,1.59);
      float moss=smoothstep(.35,.72,grain+detail.r*.45);
      base*=stone*(1.-.36*joint);
      base=mix(base,vec3(.089,.121,.051)*(.63+grain),smoothstep(.21,.93,u)*moss);
      base*=1.-.45*smoothstep(.67,1.,u);
    }
    base*=mix(vec3(.47,.596,.707),vec3(1.),mix(occ,1.,smoothstep(.05,2.61,vp.y)));
    float cloud=mix(1.,.61+.47*smoothstep(.327,.62,fbm(p*.0096)),smoothstep(12.,176.,cameraPosition.y));
    vec3 warm=base*(vec3(.72,.731,.691)+kd*.48)+vec3(.012,.009,.005);
    vec3 shade=base*vec3(.284,.363,.46)+vec3(.007,.011,.02);
    outgoingLight=mix(shade,warm,.048+.952*bright)*(.91+.18*grain)*cloud;
    outgoingLight=mix(outgoingLight*localAO,reflected,reflectance);
    #include <opaque_fragment>
  `.replaceAll('noiseTweak', 'n2(p*.54)'),
      )
  }
  const R = randomStream(17342),
    pick = (a) => a[Math.floor(R() * a.length)]
  const col = new T.Color()
  let xyz = [],
    rgb = [],
    uv = [],
    ix = [],
    tag = [],
    sections = 0,
    tris = 0
  // A switch only touches this lot's existing index span, never the roof.
  // Keep the remaining town in large static batches even on mobile.
  const switches = new Map(),
    ranges = []
  let recording = false
  const crownZ = []
  const flush = () => {
    if (!ix.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Uint8BufferAttribute(rgb, 3, true))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setAttribute('code', new T.Uint8BufferAttribute(tag, 1))
    g.setIndex(ix)
    if (ranges.length) {
      const index = g.index
      index.setUsage(T.DynamicDrawUsage)
      for (const [record, begin, end] of ranges) {
        const saved = index.array.slice(begin, end)
        switches.set(record, (visible) => {
          if (visible) index.array.set(saved, begin)
          else index.array.fill(0, begin, end)
          index.addUpdateRange(begin, end - begin)
          index.needsUpdate = true
        })
      }
      ranges.length = 0
    }
    g.computeVertexNormals()
    const normal = g.getAttribute('normal')
    // The crown mesh repeats sphere vertices for batching. Restore the
    // underlying smooth normals so the triangles don't show through.
    for (let i = 0; i < tag.length; i++)
      if (tag[i] === 3) {
        const u = uv[2 * i],
          v = uv[2 * i + 1]
        normal.setXYZ(i, u, v, crownZ[i])
      }
    g.setAttribute(
      'normal',
      new T.Int8BufferAttribute(
        Int8Array.from(normal.array, (v) => Math.round(v * 127)),
        3,
        true,
      ),
    )
    g.computeBoundingSphere()
    const o = new T.Mesh(g, mat)
    o.castShadow = o.receiveShadow = true
    output.add(o)
    if (output === basin) {
      sections++
      tris += ix.length / 3
    }
    xyz = []
    rgb = []
    uv = []
    ix = []
    tag = []
    crownZ.length = 0
  }
  // Coordinates are grouped into independent meshes. A packed tag selects the surface brush.
  function face(a, b, c, d, color, k = 0, u = 1, v = 1) {
    const n = xyz.length / 3
    col.set(color)
    function vert(p, s, t) {
      xyz.push(p[0], p[1], -p[2])
      rgb.push(
        Math.min(255, col.r * 255 + 0.5),
        Math.min(255, col.g * 255 + 0.5),
        Math.min(255, col.b * 255 + 0.5),
      )
      uv.push(s, t)
      tag.push(k)
    }
    vert(a, 0, 0)
    vert(b, u, 0)
    vert(c, u, v)
    ix.push(n, n + 1, n + 2)
    if (d) {
      vert(d, 0, v)
      ix.push(n, n + 2, n + 3)
    }
    if (!recording && xyz.length > 184000) flush()
  }
  const origin = (x, s, a = 0) => {
    const sn = Math.sin(a),
      cs = Math.cos(a)
    return (u, y, t) => [x + cs * u + sn * t, y, s - sn * u + cs * t]
  }
  function pad(f, w, l, y, c, k = 0) {
    face(f(-w, y, -l), f(w, y, -l), f(w, y, l), f(-w, y, l), c, k)
  }
  function bar(a, b, r, d, color) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      n = Math.hypot(dx, dz) || 1
    const p = (v, j, h) => [
      v[0] + (j * dz * r) / n,
      v[1] + h,
      v[2] - (j * dx * r) / n,
    ]
    face(p(a, -1, 0), p(a, 1, 0), p(b, 1, 0), p(b, -1, 0), color)
    for (const i of [-1, 1])
      face(p(a, i, -d), p(b, i, -d), p(b, i, 0), p(a, i, 0), color)
  }
  const cap = 0x9fabb6
  // Tile grids are filtered in screen space. Main ridges and eaves retain silhouettes.
  function roof(f, w, l, h, g, colour, near, half = false, simple = false) {
    const n = near && !simple ? 7 : 1,
      t = l + 0.39
    for (let side of half ? [1] : [-1, 1]) {
      const edge = w + 0.48
      const q = (j, v) =>
        f(
          side * v * edge,
          h +
            g * (1 - v) +
            (near && !simple ? 0.37 : 0) * (j * 2 - 1) ** 8 * (0.48 + 0.52 * v),
          t * (j * 2 - 1),
        )
      for (let i = 0; i < n; i++) {
        const a = i / n,
          b = (i + 1) / n
        face(q(a, 0), q(b, 0), q(b, 1), q(a, 1), colour, 1, (2 * t) / n, edge)
        if (near) bar(q(a, 1), q(b, 1), 0.09, 0.23, 0x283f55)
        if (side === 1 && near) {
          const p = q(a, 0),
            r = q(b, 0)
          p[1] += 0.082
          r[1] += 0.082
          bar(p, r, 0.187, 0.187, 0x334562)
          p[1] += 0.086
          r[1] += 0.086
          bar(p, r, 0.097, 0.111, cap)
        }
      }
      if (near && !simple)
        for (const v of [0, 1]) {
          bar(q(v, 0), q(v, 1), 0.11, 0.156, 0x8996a3)
          if (!half) {
            const p = q(v, 0.0),
              u = q(v ? 0.847 : 0.153, 0.94)
            bar(p, u, 0.118, 0.133, 0x6f8094)
          }
          const a = q(v, 1),
            b = [a[0], a[1] + 0.28, a[2] + (v - 0.5) * 0.36]
          bar(a, b, 0.072, 0.109, 0x384664)
        }
    }
  }
  function house(record) {
    const { x, s, l, d, h, a, seed } = record
    const begin = ix.length
    recording = true
    const rn = randomStream(seed),
      w = d / 2,
      t = l / 2,
      f = origin(x, s, a)
    const distance = Math.hypot(x, s * 0.83),
      near =
        distance < (city ? 125 : 225) || (x < 155 && route.survey?.quiet(s))
    const style = character(seed, false, record.lakeside, record.finish),
      paint = style.lime,
      color = style.tile,
      g = Math.min(2.2, w * rn(0.26, 0.49))
    if (record.site) {
      const site = record.site
      houseFront(face, bar, null, origin, site, style, false)
      ranges.push([record, begin, ix.length])
      register(x, s, (plant, visible) => {
        if (visible) houseFront(face, bar, plant, origin, site, style, true)
      })
    } else {
      for (const side of [-1, 1]) {
        mapped(f(-w, 0, side * t), f(w, 0, side * t), [x, 0, s], h, style)
        mapped(f(side * w, 0, -t), f(side * w, 0, t), [x, 0, s], h, style)
      }
    }
    recording = false
    for (const i of [-1, 1])
      face(f(-w, h, i * t), f(w, h, i * t), f(0, h + g, i * t), null, paint)
    roof(f, w, t, h, g, color, near, false, style.lakeside)
  }
  const Y = new T.Vector3()
  const L = new T.Vector3(-0.48, 0.83, 0.36)
  const blob = new T.IcosahedronGeometry(1, 0).attributes.position.array
  function crown(
    x,
    y,
    s,
    a,
    b,
    c,
    color,
    level,
    R = randomStream(placeSeed(route, 'crown', x, s)),
  ) {
    const start = xyz.length / 3
    const phase = R(0, Math.PI * 2)
    for (let i = 0; i < blob.length; i += 3) {
      // Shared vertices have the same displacement, leaving no cracks.
      const q = Y.fromArray(blob, i)
      const factor = 1 + 0.106 * Math.cos(q.x * 8 + q.y * 3 + q.z * 2 + phase),
        v = level * (0.96 + 0.25 * q.dot(L) + R(-0.085, 0.07))
      col.set(color).multiplyScalar(v)
      xyz.push(
        x + a * q.x * factor,
        y + b * q.y * factor,
        -s + c * q.z * factor,
      )
      rgb.push(
        Math.min(255, col.r * 255 + 0.5),
        Math.min(255, col.g * 255 + 0.5),
        Math.min(255, col.b * 255 + 0.5),
      )
      uv.push(q.x, q.y)
      crownZ[tag.length] = q.z
      tag.push(3)
      ix.push(start + i / 3)
    }
    if (!recording && xyz.length > 184000) flush()
  }
  const lush = [0x91a94f, 0x68924d, 0x9ba54c, 0x527e57, 0x699953]
  // Give the silhouettes along both banks and the small islands extra foliage.
  function recordNearWater(x, s) {
    return (
      route.wet(x - 9, s) ||
      route.wet(x + 9, s) ||
      route.wet(x, s - 9) ||
      route.wet(x, s + 9)
    )
  }
  function arbor({
    x,
    s,
    h,
    type,
    canopy = Infinity,
    seed = placeSeed(route, 'tree', x, s),
  }) {
    const R = randomStream(seed),
      pick = (a) => a[Math.floor(R() * a.length)]
    const dist = Math.hypot(x, s * 0.8),
      n =
        city?.setting && (recordNearWater(x, s) || dist < 175)
          ? 8
          : x < 170 && route.survey?.quiet(s)
            ? 13
            : dist < 170
              ? 9
              : dist < 330
                ? 4
                : 1
    const c = type ? pick([0xf47398, 0xec5492, 0xeb75ac, 0xf5acba]) : pick(lush)
    const w = Math.min(canopy, h * R(0.288, 0.477))
    h = Math.min(h, w * 3.88)
    if (h > 1.48) {
      for (let j of [-1, 1])
        face(
          [x - 0.13, 0, s + j * 0.11],
          [x + 0.13, 0, s - j * 0.11],
          [x + 0.12, h * 0.73, s - j * 0.056],
          [x - 0.016, h * 0.73, s + j * 0.056],
          0x784934,
        )
    }
    crown(x, h * 0.645, s, w, 0.364 * h, w, c, n === 1 ? 0.86 : 0.44)

    for (let j = 1; j < n; j++) {
      const a = j * 2.398 + (seed % 300) * 0.021,
        ratio = j / n,
        d = w * ((n === 13 ? 0.87 : 1.04) - ratio * 0.62)
      crown(
        x + Math.cos(a) * d,
        h * (0.54 + 0.43 * ratio),
        s + Math.sin(a) * d,
        w * 0.488,
        w * R(0.33, 0.69),
        w * 0.57,
        c,
        0.51 + 0.41 * ratio,
      )
    }
  }
  // Ground under the existing street. Leave the actual road and its reflective sidewalks exposed.
  // Stop beyond the fields. The map terrain takes over from this apron.
  const coords = [
    0, 4, 9, 25, 65, 110, 210, 420, 640, 780, 920, 1080, 1250, 1450,
  ]
  const point = (s, u, edge) => {
    const x = edge + u * (1 - edge / 1450)
    return [x, route.terrain(s), s]
  }
  for (const { x, s, m } of route.landmarks)
    if (m.pavement) {
      const [w, l] = m.reserve
      const f = origin(x, s, m.yaw)
      pad(f, w, l, 0.009, detailColor(m.pavement), 18)
      for (const j of [-1, 1]) {
        pad(
          (u, y, t) => f(u + j * (w - 0.46), y, t),
          0.11,
          l,
          0.013,
          0x685d54,
          18,
        )
        pad(
          (u, y, t) => f(u, y, t + j * (l - 0.46)),
          w - 0.57,
          0.11,
          0.013,
          0x685d54,
          18,
        )
      }
    }
  if (city) {
    const soil = route.config.detail?.soil
    if (city.ground)
      parkland(route, records, soil ? detailColor(soil) : 0x999887, {
        face,
        bar,
        origin,
        physics,
        register,
      })
    else
      for (let x = -3200; x < 3200; x += 200)
        for (let s = -3200; s < 3200; s += 200)
          pad(
            origin(x, s),
            100,
            100,
            -0.029,
            soil ? detailColor(soil) : 0xb3a99b,
            19,
          )
    for (const g of records.gates)
      pad(origin(g.x, g.s, g.a), g.d / 2 + 4, g.l / 2 + 8, -0.021, 0xbcb4a1, 18)
    fortifications(records, face, bar, origin, physics)
  } else
    for (let s = route.district.first - 540; s < route.district.last + 540; ) {
      const t = s + (Math.abs(s) < 1090 ? 2 : 22)
      const left = shore(s),
        right = shore(t)
      for (let i = 1; i < coords.length; i++) {
        const a = coords[i - 1],
          b = coords[i]
        face(
          point(s, a, left),
          point(s, b, left),
          point(t, b, right),
          point(t, a, right),
          0xc6b999,
          5,
        )
      }
      const a = point(s, 0, left),
        b = point(t, 0, right)
      face(a, b, [b[0], -3, t], [a[0], -3, s], 0xb3a38b)
      s = t
    }
  flush()
  for (const { x, s, w, l, a, flavour } of fields) {
    const f = origin(x, s, a)
    pad(
      f,
      w / 2,
      l / 2,
      -0.055,
      pick([
        0xa6c13f, 0xc0d265, 0x99b936, 0x9ab359, 0xc3cc60, 0x71ae4b, 0xe5ce72,
        0xa4bc74, 0x5faca0,
      ]),
      4,
    )
  }
  for (const [x, s, w, l] of ponds) pad(origin(x, s), w, l, -0.043, 0x70b8bf, 6)
  // Resolve vegetation against fixed map surfaces only. Live collision
  // bodies are streamed independently and must not influence the result.
  const paved = new Map()
  const cellOf = (a) => Math.floor(a / 16)
  for (const { path, w } of lanes) {
    for (let j = 1; j < path.length; j++) {
      const [x, s] = path[j - 1],
        [z, t] = path[j]
      const cross = Math.abs(x - z) > 2 * Math.abs(s - t)
      const run = cross ? z - x : t - s
      if (!run) continue
      const margin = w / 2 + 0.17
      const inside = (u, v) => {
        const k = T.MathUtils.clamp((cross ? u - x : v - s) / run, 0, 1)
        return Math.hypot(u - x - (z - x) * k, v - s - (t - s) * k) < margin
      }
      for (
        let i = cellOf(Math.min(s, t) - margin);
        i <= cellOf(Math.max(s, t) + margin);
        i++
      ) {
        if (!paved.has(i)) paved.set(i, [])
        paved.get(i).push(inside)
      }
    }
  }
  function clearVerge(x, s) {
    if (
      s >= route.min - 15 &&
      s <= route.max + 16 &&
      route.lateral(x, s) < 8.64
    )
      return false
    return !paved.get(cellOf(s))?.some((inside) => inside(x, s))
  }
  for (const { path, w, coast, main, area } of lanes) {
    if (city) {
      if (main) continue
      if (area) {
        const ring = path.map(([x, s]) => new T.Vector2(x, s))
        for (const tri of T.ShapeUtils.triangulateShape(ring, [])) {
          const [a, b, c] = tri.map((i) => [
            ring[i].x,
            route.level(ring[i].x, ring[i].y) + 0.005,
            ring[i].y,
          ])
          face(a, b, c, null, 0xbab4ac, 18)
        }
        continue
      }
      for (let j = 1; j < path.length; j++) {
        const [x, s] = path[j - 1],
          [u, v] = path[j],
          len = Math.hypot(u - x, v - s)
        if (len < 0.12) continue
        if (city.setting === 'summit') {
          if (route.margin((x + u) / 2, (s + v) / 2) < -300) continue
          const n = Math.ceil(len / 2.5)
          const point = (i, side) => {
            const a = x + ((u - x) * i) / n + (side * w * 0.5 * (v - s)) / len,
              b = s + ((v - s) * i) / n - (side * w * 0.5 * (u - x)) / len
            return [a, route.level(a, b) + 0.038, b]
          }
          for (let i = 0; i < n; i++)
            face(
              point(i, -1),
              point(i, 1),
              point(i + 1, 1),
              point(i + 1, -1),
              0x9a8e78,
              18,
            )
          continue
        }
        const h = -0.017 + Math.min(0.014, w * 0.0009)
        const f = origin((x + u) / 2, (s + v) / 2, Math.atan2(u - x, v - s))
        pad(f, w / 2, len / 2 + Math.min(0.96, w * 0.21), h, 0x999591, 18)
      }
      continue
    }
    const half = w / 2
    for (let j = 1; j < path.length; j++) {
      const [x, s] = path[j - 1],
        [z, t] = path[j],
        horizontal = Math.abs(x - z) > Math.abs(s - t) * 2 && !coast
      const p = (x, s, y, d) => (horizontal ? [x, y, s + d] : [x + d, y, s])
      const y = horizontal ? -0.023 : coast ? 0 : -0.008
      face(
        p(x, s, y, -half),
        p(x, s, y, half),
        p(z, t, y, half),
        p(z, t, y, -half),
        coast ? 0xb5a9a5 : horizontal ? 0xd4c6ac : 0xaba39c,
        6,
        1,
        Math.hypot(x - z, s - t),
      )
      if (!coast) {
        // The gravel skirt sits below both paved surfaces at intersections.
        // Scatter only on short, individually streamed stretches of verge.
        const length = Math.hypot(x - z, s - t)
        if (length < 0.25) continue
        for (const sign of [-1, 1]) {
          const rim = sign * (half - 0.03),
            edge = sign * (half + 0.244)
          face(
            p(x, s, y - 0.018, rim),
            p(x, s, y - 0.018, edge),
            p(z, t, y - 0.018, edge),
            p(z, t, y - 0.018, rim),
            0x908579,
            14,
            1,
            length / 0.74,
          )
          face(
            p(x, s, y - 0.018, edge),
            p(x, s, -0.102, edge),
            p(z, t, -0.102, edge),
            p(z, t, y - 0.018, edge),
            0x5e5647,
            14,
            1,
            length / 0.74,
          )
        }
        const n = Math.ceil(length / 16)
        for (let v = 0; v < n; v++) {
          const k = (v + 0.5) / n,
            a = x + (z - x) * k,
            b = s + (t - s) * k
          if (
            a < route.road(b, 5.45) ||
            a > route.district.inland ||
            b < route.district.first ||
            b > route.district.last
          )
            continue
          const seed = placeSeed(route, 'bank', a, b)
          register(a, b, (plant, on) => {
            if (!on) return
            const r = randomStream(seed)
            const dx = (z - x) / length,
              ds = (t - s) / length
            for (let d = r(0.24, 1.36); d < length / n; d += r(0.68, 2.95)) {
              const offset = d - length / (n * 2)
              const spot = p(
                a + dx * offset,
                b + ds * offset,
                -0.093,
                (half + r(0.24, 0.55)) * (r() > 0.5 ? 1 : -1),
              )
              if (!clearVerge(spot[0], spot[2])) continue
              plant(spot, dx, ds, r(0.28, 0.91), 0xf9d781, r, 'grass')
            }
          })
        }
      }
      if (coast) {
        for (let i of [-1, 1]) {
          face(
            p(x, s, 0.07, i * 2.78),
            p(x, s, 0.07, i * 5.19),
            p(z, t, 0.07, i * 5.19),
            p(z, t, 0.07, i * 2.78),
            0xdac7af,
          )
          bar(
            p(x, s, 0.068, i * 2.52),
            p(z, t, 0.068, i * 2.52),
            0.044,
            0.021,
            0xf3d8a8,
          )
        }
      }
    }
  }

  // Render the surveyed polygons before adding any inferred lots. Concave
  // footprints are triangulated in their own coordinate frame.
  // For a four-corner footprint map the ridges in its own space, preserving
  // every measured corner. Large complexes get inferred wings around a garden.
  function mapped(a, b, center, height, style) {
    const start = [a[0], 0, a[2]],
      end = [b[0], 0, b[2]]
    const id = {},
      begin = ix.length
    const wasRecording = recording
    recording = true
    face(
      start,
      end,
      [b[0], height, b[2]],
      [a[0], height, a[2]],
      style.lime,
      2,
      Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]) / style.bay)),
      Math.max(1, Math.floor(height / 3 + 0.15)),
    )
    ranges.push([id, begin, ix.length])
    recording = wasRecording
    const seed = placeSeed(route, 'elevation', start[0], start[2])
    register((a[0] + b[0]) * 0.5, (a[2] + b[2]) * 0.5, (plant, visible) => {
      switches.get(id)(!visible)
      if (visible)
        elevation(face, plant, start, end, center, height, style, seed)
    })
  }
  function tiledPlan(ring, h, seed, id, lakeside, finish) {
    const p = ring.slice()
    if (p[0].distanceTo(p[1]) < p[1].distanceTo(p[2])) p.push(p.shift())
    const w = p[0].distanceTo(p[1]),
      d = p[1].distanceTo(p[2])
    if (Math.min(w, d) < 1) return false
    const at = (u, v, y) => {
      const a = p[0].clone().lerp(p[1], u / w),
        b = p[3].clone().lerp(p[2], u / w)
      a.lerp(b, v / d)
      return [a.x, y, a.y]
    }
    const style = character(seed, false, lakeside, finish),
      eaves = style.tile,
      paint = style.lime
    const wharf =
      id === route.config.waterfront?.design.wharfHouse && w > 32 && d > 10
    function wing(x, z, len, dep, turned, height) {
      // The long central room has fewer, wider bays. Its two gabled ends
      // keep more white wall around the windows.
      const glazing =
        wharf && lakeside
          ? {
              ...style,
              wharf: true,
              bay: turned ? 4.15 : 5.2,
              fraction: turned ? 0.58 : 0.865,
            }
          : style
      const pos = (u, v, y) =>
        turned ? at(x + v, z + u, y) : at(x + u, z + v, y)
      const center = pos(len * 0.5, dep * 0.5, 0)
      const wall = (a, b, c, d) => {
        const start = pos(a, b, 0)
        const end = pos(c, d, 0)
        mapped(start, end, center, height, glazing)
      }
      wall(0, 0, len, 0)
      wall(len, 0, len, dep)
      wall(len, dep, 0, dep)
      wall(0, dep, 0, 0)
      const g = Math.min(2.54, dep * 0.21),
        top = height + g
      physics.hull(
        [
          pos(0, 0, height),
          pos(len, 0, height),
          pos(len, dep, height),
          pos(0, dep, height),
        ],
        -0.16,
        [pos(0, dep / 2, top), pos(len, dep / 2, top)],
      )
      for (const u of [0, len]) {
        face(
          pos(u, 0, height),
          pos(u, dep, height),
          pos(u, dep / 2, top),
          null,
          paint,
        )
        if (style.lakeside) continue
        // Recessed round moon vent with an indigo ring and white surround.
        const uv = (a, r) =>
          pos(
            u === 0 ? -0.038 : len + 0.038,
            dep / 2 + Math.cos(a) * r,
            height + g * 0.414 + Math.sin(a) * r,
          )
        const size = Math.min(0.52, g * 0.283)
        for (let j = 0; j < 24; j++) {
          const a = (j * Math.PI) / 12,
            b = ((j + 1) * Math.PI) / 12
          face(uv(a, 0), uv(a, size * 0.76), uv(b, size * 0.76), null, 0x263039)
          for (const [l, r, c] of [
            [0.76, 0.9, style.trim],
            [0.9, 1.09, 0xf5ebd7],
            [1.09, 1.18, style.tile],
          ])
            face(
              uv(a, l * size),
              uv(b, l * size),
              uv(b, r * size),
              uv(a, r * size),
              c,
            )
        }
        for (const sign of [-1, 1]) {
          bar(
            pos(u, dep * 0.5, top - 0.07),
            pos(u, dep * 0.5 + sign * dep * 0.5, height - 0.055),
            0.17,
            0.14,
            style.beam,
          )
        }
        bar(
          pos(u - 0.26, dep / 2, top + 0.39),
          pos(u + 0.26, dep / 2, top + 0.39),
          0.183,
          0.32,
          0x38435a,
        )
      }
      const f = (v, y, u) => pos(u + len / 2, v + dep / 2, y)
      roof(f, dep / 2, len / 2, height, g, eaves, true, false, style.lakeside)
    }
    if (wharf) {
      // Three connected wings keep the surveyed perimeter. The cross
      // gables and tiled sunshades are an interpretation of the building.
      const end = w * 0.224
      wing(0, 0, d, end, true, h + 0.62)
      wing(end, 0, w - 2 * end, d, false, h - 0.79)
      wing(w - end, 0, d, end, true, h + 0.62)
      if (style.lakeside) {
        // A continuous shallow grey canopy over the central glazing.
        const y = (h - 0.79) / Math.max(1, Math.floor((h - 0.79) / 3 + 0.15))
        for (const sign of [-1, 1]) {
          const v = sign > 0 ? d : 0
          const a = at(end, v, y + 0.25),
            b = at(w - end, v, y + 0.25)
          const edge = at(end, v + sign * 0.83, y - 0.04),
            tip = at(w - end, v + sign * 0.83, y - 0.04)
          face(a, b, tip, edge, eaves, 1, w - 2 * end, 0.9)
          bar(edge, tip, 0.064, 0.115, style.beam)
        }
        return true
      }
      for (const sign of [-1, 1]) {
        const side = sign < 0 ? 0 : d
        for (const [u, v] of [
          [0, end],
          [end, w - end],
          [w - end, w],
        ]) {
          const lip = u === end ? 1.02 : 0.76
          for (const y of [3.22, 6.18]) {
            if (y > h - 1.2) continue
            const p = (x, t) => at(x, side + sign * t * lip, y - 0.33 * t)
            face(p(u, 0), p(v, 0), p(v, 1), p(u, 1), eaves, 1, v - u, 1)
            bar(p(u, 1), p(v, 1), 0.057, 0.137, style.beam)
            for (let j = u + 0.52; j < v - 0.24; j += 2.52)
              bar(at(j, side, y - 0.95), p(j, 0.88), 0.069, 0.12, style.beam)
          }
        }
      }
    } else if (d > 19 && w > 24) {
      const edge = Math.min(8.8, d * 0.31)
      wing(0, 0, w, edge, false, h)
      wing(0, d - edge, w, edge, false, h)
      for (const x of [0, w - edge])
        wing(x, edge, d - 2 * edge, edge, true, h - 0.48)
      const pad = (x, z, l, b, c, y) =>
        face(
          at(x, z, y),
          at(x + l, z, y),
          at(x + l, z + b, y),
          at(x, z + b, y),
          c,
          4,
        )
      pad(edge, edge, w - 2 * edge, d - 2 * edge, 0xd5c3af, 0.058)
      for (const v of [0.26, 0.74]) {
        const u = w * v
        pad(u - 2.1, d / 2 - 2, 4.2, 4, 0x7c9e55, 0.084)
        const [x, , s] = at(u, d / 2, 0)
        copse.push({
          x,
          s,
          h: Math.max(5.4, h * 0.94),
          type: v > 0.5,
          canopy: Math.min(2.23, (d - 2 * edge) * 0.224),
          seed: placeSeed(route, 'court-tree', x, s),
        })
      }
    } else wing(0, 0, w, d, false, h)
    return true
  }
  for (const { outline, h, seed, x, s, id, lakeside, finish } of plans) {
    const ring = outline.map(([x, s]) => new T.Vector2(x, s))
    if (ring[0].equals(ring.at(-1))) ring.pop()
    if (city?.setting === 'river' && h >= 11) {
      const corners = ring.map((p) => [p.x, h, p.y])
      const floors = Math.max(3, Math.round(h / 3.2))
      const facade = [
        0xe4dbcc, 0xd8e3ea, 0xd3c5ae, 0xecdfcf, 0xaaa9a1, 0xc9cbca,
      ][seed % 6]
      const trim = seed % 3 ? 0x596875 : 0x99654b
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(ring, [])) {
        const roof = [corners[a], corners[b], corners[c]]
        physics.hull(roof)
        face(...roof, null, 0x777d7e, 20)
      }
      for (const [i, a] of corners.entries()) {
        const b = corners[(i + 1) % corners.length]
        const pt = (p, y) => [p[0], y, p[2]]
        const len = Math.hypot(a[0] - b[0], a[2] - b[2])
        const bays = Math.max(1, Math.round(len / (2.52 + 0.28 * (seed % 4))))
        face(pt(a, 0), pt(b, 0), b, a, facade, 22, bays, floors)
        bar(pt(a, h + 0.07), pt(b, h + 0.07), 0.17, 0.32, trim)
        if (len < 3.2) continue
        for (let j = 1; j < floors; j += 2 + (seed % 3)) {
          const y = (j * h) / floors
          bar(pt(a, y), pt(b, y), 0.14, 0.21, trim)
        }
        if (bays >= 5)
          for (let j = 1 + (seed % 3); j < bays; j += 4) {
            const mid = a.map((v, k) => v + ((b[k] - v) * j) / bays)
            const f = origin(
              mid[0],
              mid[2],
              Math.atan2(b[0] - a[0], b[2] - a[2]),
            )
            bar(f(0, h, -0.23), f(0, h, 0.23), 0.27, h, trim)
          }
      }
      continue
    }
    if (city?.setting === 'summit' && route.level(x, s) !== 0) {
      const base = route.level(x, s),
        top = base + h
      const roof = ring.map((p) => [p.x, top, p.y])
      const foot = Math.min(...ring.map((p) => route.level(p.x, p.y))) - 0.36
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(ring, [])) {
        physics.hull([roof[a], roof[b], roof[c]], foot)
        face(roof[a], roof[b], roof[c], null, 0x555761, 8)
      }
      for (const [i, a] of roof.entries()) {
        const b = roof[(i + 1) % roof.length]
        for (const [low, high, color] of [
          [foot, base + 2, 0xaba193],
          [base + 2, top - 1, 0x435d6e],
          [top - 1, top, 0xebe6d3],
        ]) {
          const p = (pt, y) => [pt[0], y, pt[2]]
          face(p(a, low), p(b, low), p(b, high), p(a, high), color)
        }
      }
      continue
    }
    if (
      ring.length === 4 &&
      T.ShapeUtils.triangulateShape(ring, []).length === 2 &&
      tiledPlan(ring, h, seed, id, lakeside, finish)
    )
      continue
    const flat = ring.map((v) => [v.x, h, v.y])
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(ring, [])) {
      physics.hull([flat[a], flat[b], flat[c]])
      face(flat[a], flat[b], flat[c], null, 0x404c6c)
    }
    for (const [j, p] of flat.entries()) {
      const q = flat[(j + 1) % flat.length]
      const len = Math.hypot(p[0] - q[0], p[2] - q[2])
      if (len < 0.05) continue
      mapped(p, q, [x, 0, s], h, character(seed, false, lakeside, finish))
      bar(p, q, 0.24, 0.24, 0x435373)
    }
  }
  if (route.survey) {
    const q = route.survey.plaza
    const pts = q.map(([x, s]) => new T.Vector2(x, s))
    const at = (i, y = 0.074) => [q[i][0], y, q[i][1]]
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(pts, []))
      face(at(i), at(j), at(k), null, 0xc1b7aa, 16)
    for (let j = 0; j < q.length; j++)
      bar(at(j, 0.075), at((j + 1) % q.length, 0.075), 0.162, 1.34, 0x8a8176)
  }
  // Keep distant structural volumes and roofs when street-level detail unloads.
  for (const b of buildings) {
    if (b.facade) {
      lakesideInn(b, face, bar)
      continue
    }
    const { x, s, skew, width, h } = b
    const f = (u, y, t) => [
        x + (u > 0 ? (u * b.depth) / 8.7 : u) - skew * t,
        y,
        s + t,
      ],
      l = width / 2
    face(
      f(0.12, 3.12, -l),
      f(0.12, 3.12, l),
      f(0.12, h - 0.25, l),
      f(0.12, h - 0.25, -l),
      0xfff0d6,
      2,
      3,
      Math.round(h / 3.1),
    )
    for (const t of [0.023 - l, l - 0.023])
      face(
        f(0.12, 3.17, t),
        f(8.67, 3.17, t),
        f(8.67, h - 0.24, t),
        f(0.12, h - 0.24, t),
        character(b.seed, true).lime,
        2,
        3,
        b.floors - 1,
      )
    face(
      f(-1.28, h - 0.49, -l),
      f(-1.28, h - 0.49, l),
      f(1.86, h + 0.82, l),
      f(1.86, h + 0.82, -l),
      0x3e496c,
      1,
      4,
      Math.round(width * 3),
    )
  }
  for (const b of buildings) {
    if (b.facade) continue
    const { x, s, skew, width, h } = b
    const f = (u, y, t) => [
        x + (u > 0 ? (u * b.depth) / 8.7 : u) - skew * t,
        y,
        s + t,
      ],
      l = width / 2
    const R = randomStream(b.seed)
    // The high point meets the lifted ridge of the original shopfront.
    const rear = (u, y, t) => f(1.93 + u, y, t)
    roof(
      rear,
      6.84,
      l,
      h - 0.09,
      0.92,
      character(b.seed, true).tile,
      true,
      true,
    )
    // Continuous grey cap covers the joint with the older street-side roof.
    for (let i = 0; i < 14; i++) {
      const q = (t) =>
        f(
          1.76,
          h + 0.988 + 0.159 * ((2 * t) / 14 - 1) ** 8,
          (t / 7 - 1) * (l + 0.417),
        )
      const a = q(i),
        b = q(i + 1)
      bar(a, b, 0.337, 0.29, 0x34435c)
      a[1] += 0.093
      b[1] += 0.093
      bar(a, b, 0.124, 0.127, cap)
    }
    for (let sign of [-1, 1]) {
      const t = sign * (l - 0.036)
      face(
        f(1.7, h - 0.05, t),
        f(8.7, h - 0.05, t),
        f(1.7, h + 0.79, t),
        null,
        0xf7eada,
      )
      bar(f(1.69, h + 0.819, t), f(8.76, h - 0.055, t), 0.086, 0.13, 0x35405e)
    }
    face(
      f(8.716, 3.12, -l),
      f(8.716, 3.12, l),
      f(8.716, h, l),
      f(8.716, h, -l),
      character(b.seed, true).lime,
      2,
      3,
      b.floors - 1,
    )
    for (let y = h - 0.32; y > 3.5; y -= 3.09) {
      bar(f(8.79, y, -l), f(8.79, y, l), 0.16, 0.177, 0x74442f)
      for (let j = -1; j <= 1; j++) {
        const v = j * l * 0.64
        bar(
          f(8.916, y - 1.81, v - 0.79),
          f(8.916, y - 1.81, v + 0.79),
          0.26,
          0.117,
          0x55627a,
        )
        if (R() < 0.52) {
          const p = f(8.971, y - 1.725, v)
          const c = character(b.seed, true)
          bar(
            f(8.97, y - 1.737, v - 0.59),
            f(8.97, y - 1.737, v + 0.59),
            0.17,
            0.187,
            c.trim,
          )
          register(x, s, (plant, visible) => {
            if (visible)
              plant(
                p,
                -skew,
                1,
                1.26,
                c.flower,
                randomStream(placeSeed(route, 'sill', p[0], p[2])),
                true,
              )
          })
        }
      }
    }
  }
  for (const p of pleins) {
    const R = randomStream(placeSeed(route, 'yard', p.x, p.s)),
      pick = (a) => a[Math.floor(R() * a.length)]
    const { x, s, skew, w, depth } = p
    const f = (u, y, t) => [x + u - skew * t, y, s + t]
    const v = w / 2
    face(
      f(0, 0.04, -v),
      f(depth, 0.04, -v),
      f(depth, 0.04, v),
      f(0, 0.04, v),
      pick([0xccb9a0, 0xddd1bc, 0xc7c2b5, 0xb5b7b1]),
    )
    for (const i of [-1, 1]) {
      bar(f(0, 1.99, i * v), f(depth, 1.99, i * v), 0.117, 2.07, 0xf5eddd)
      bar(f(0, 2.15, i * v), f(depth, 2.15, i * v), 0.184, 0.18, 0x404f6c)
      bar(
        f(depth, 2.04, i * 1.15),
        f(depth, 2.04, i * v),
        0.124,
        2.12,
        0xfff1de,
      )
      bar(
        f(depth, 2.14, i * 1.15),
        f(depth, 2.14, i * v),
        0.192,
        0.14,
        0x475169,
      )
    }
    const t = (R() > 0.5 ? 1 : -1) * v * 0.68
    face(
      f(0.23, 2.71, t - 0.82),
      f(3.09, 2.21, t - 0.82),
      f(3.09, 2.21, t + 0.82),
      f(0.23, 2.71, t + 0.82),
      pick([0xfaf0cc, 0x628597, 0xc86c4c]),
    )
    const style = character(placeSeed(route, 'yard', x, s))
    register(x, s, (plant, visible) => {
      if (!visible) return
      const r = randomStream(placeSeed(route, 'woodwork', x, s))
      for (const i of [-1, 1]) {
        const z = i * v
        bar(f(0, 0.434, z), f(depth, 0.434, z), 0.15, 0.49, style.stone)
        bar(f(0, 1.89, z), f(depth, 1.89, z), 0.16, 0.076, style.trim)
        for (let j = 0; j <= 4; j++) {
          const u = depth * j * 0.25
          bar(
            f(u - 0.082, 2.042, z),
            f(u + 0.082, 2.042, z),
            0.151,
            2.11,
            style.beam,
          )
          bar(
            f(u - 0.139, 0.514, z),
            f(u + 0.139, 0.514, z),
            0.178,
            0.593,
            style.stone,
          )
        }
        for (let j = 0; j < 4; j++) {
          const u = depth * (0.5 + j) * 0.25,
            zz = z + i * 0.126
          // Indigo lozenge on the limewashed courtyard wall.
          const q = (a, d) =>
            f(u + Math.sin(a) * d, 1.169 + Math.cos(a) * d, zz)
          for (let k = 0; k < 4; k++) {
            const a = k * Math.PI * 0.5,
              b = a + Math.PI * 0.5
            face(q(a, 0.435), q(b, 0.435), q(b, 0.504), q(a, 0.504), style.tile)
            face(q(a, 0.17), q(b, 0.17), q(b, 0.196), q(a, 0.196), style.trim)
          }
          if (r() > 0.29)
            plant(
              f(u, -0.075, z + i * 0.344),
              1,
              0,
              1.73,
              style.flower,
              r,
              false,
            )
          if (r() > 0.35)
            plant(f(u, 0.04, z - i * 0.397), 1, 0, 1.87, style.flower, r, false)
        }
        for (let j = 0; j < 38; j++) {
          const u = (depth * j) / 38
          bar(
            f(u, 2.171, z - 0.242),
            f(u, 2.171, z + 0.242),
            0.072,
            0.082,
            style.tile,
          )
        }
        bar(
          f(depth, 0.49, i * 1.15),
          f(depth, 0.49, z),
          0.162,
          0.568,
          style.stone,
        )
        bar(
          f(depth, 2.38, i * 1.205),
          f(depth, 2.38, i * 1.377),
          0.207,
          2.46,
          style.beam,
        )
      }
    })
  }
  flush()
  // Keep a clear approach to each fit. The old fixed-direction fences
  // could cross a neighbour's threshold or a mapped side street.
  const garden = randomStream(4567)
  for (const { site } of homes) {
    if (!site || site.garden < 0.6) continue
    const { x, s, yaw, depth, axis, entry, garden: length } = site
    const f = origin(x, s, yaw)
    const p = (u, v) => f(axis + u, -0.022, -depth / 2 - v)
    const w = Math.min(entry, 0.69)
    face(
      p(-w, 0),
      p(w, 0),
      p(w, length),
      p(-w, length),
      [0xc6b8a0, 0xa19a90, 0xaba699][site.seed % 3],
      0,
    )
  }
  // These rows of low hedges and coppiced willows visually separate neighbouring fields.
  for (const { x, s, w, l, a } of fields) {
    const f = origin(x, s, a)
    if (Math.hypot(x, s) > 640) continue
    const c = pick([0x3e7531, 0x67892b, 0x53874b, 0x899c3a])
    for (let t = -l / 2; t < l / 2; t += garden(1.3, 3.48)) {
      const p = f(w * 0.472 + garden(-0.4, 0.53), 0, t)
      crown(
        p[0],
        0.92,
        p[2],
        1.32,
        garden(0.62, 1.76),
        1.62,
        c,
        garden(0.75, 1.13),
      )
    }
  }
  // Sort to keep each geometry batch local and cheaply frustum-culled.
  const zone = (a) => Math.floor(a.x / 100) * 100 + Math.floor(a.s / 100)
  for (const { list, draw } of [
    { list: homes, draw: house },
    { list: copse, draw: arbor },
  ]) {
    list.sort((a, b) => zone(a) - zone(b))
    for (const item of list) {
      if (draw === arbor) {
        recording = true
        const start = ix.length
        draw(item)
        ranges.push([item, start, ix.length])
        recording = false
        if (xyz.length > 154000) flush()
      } else draw(item)
    }
    flush()
  }
  return {
    basin,
    copse,
    refresh,
    switches,
    occlusion,
    meta: {
      houses: homes.length,
      trees: copse.length,
      courtyards: pleins.length,
      fields: fields.length,
      sections,
      tris,
    },
  }
}
