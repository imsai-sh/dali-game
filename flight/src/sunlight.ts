import * as T from 'three'
import { regionAt } from './regions'

// Cache only static casters. The light camera moves in integral texels along
// both axes. A slow flight cannot make a roof's shadow crawl across the tiles.
export class Sunlight {
  private readonly scene = new T.Scene()
  private readonly light = new T.OrthographicCamera(
    -416,
    416,
    312,
    -312,
    5,
    2200,
  )
  private readonly target = new T.WebGLRenderTarget(2048, 1536, {
    depthTexture: new T.DepthTexture(2048, 1536, T.UnsignedIntType),
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  private anchor = new T.Vector3(1e6, 1e6, 1e6)
  private day = -1
  private transform = new T.Matrix4()
  private enabled = { value: 0 }
  private material = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    colorWrite: false,
  })
  constructor(uniforms: Record<string, T.IUniform>) {
    uniforms.castDepth = { value: this.target.depthTexture }
    uniforms.castMatrix = { value: this.transform }
    uniforms.castEnabled = this.enabled
  }
  sync(groups: T.Group[]) {
    this.scene.clear()
    this.day = -1
    for (const group of groups)
      for (const m of group.children) {
        if (m instanceof T.Mesh && !(m instanceof T.InstancedMesh))
          this.scene.add(new T.Mesh(m.geometry, this.material))
      }
  }
  update(
    renderer: T.WebGLRenderer,
    pos: T.Vector3,
    sun: T.Vector3,
    day: number,
    yaw: number,
    ground: number,
  ) {
    if (
      !this.scene.children.length ||
      !regionAt(pos.x, pos.z, -330) ||
      day === 2 ||
      pos.y - ground > 550
    ) {
      this.enabled.value = 0
      return
    }
    this.enabled.value = 1
    const center = new T.Vector3(
      pos.x + Math.sin(yaw) * 118,
      ground + 18,
      pos.z - Math.cos(yaw) * 118,
    )
    if (this.day === day && center.distanceToSquared(this.anchor) < 64 ** 2)
      return
    this.day = day
    this.anchor.copy(center)
    const l = this.light
    const axis = sun.clone()
    axis.y = day === 0 ? 0.626 : 0.315
    axis.normalize()
    l.position.copy(axis)
    l.lookAt(0, 0, 0)
    center.applyQuaternion(l.quaternion.clone().invert())
    const texel = 832 / 2048
    center.x = Math.round(center.x / texel) * texel
    center.y = Math.round(center.y / texel) * texel
    l.position
      .copy(center.applyQuaternion(l.quaternion))
      .addScaledVector(axis, 1050)
    l.updateMatrixWorld()
    this.transform.multiplyMatrices(l.projectionMatrix, l.matrixWorldInverse)
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(this.scene, l)
    renderer.setRenderTarget(null)
  }
}
export const lighting = `
uniform sampler2D castDepth;
uniform mat4 castMatrix;
uniform float castEnabled;
float castShadow(vec3 point,vec3 normal){
 if(castEnabled<.5)return 0.;
 vec3 v=(castMatrix*vec4(point+normal*.31,1.)).xyz*.5+.5;
 float edge=1.-smoothstep(.36,.495,max(abs(v.x-.5),abs(v.y-.5)));
 if(edge<.01)return 0.;
 vec2 dims=vec2(2048.,1536.);
 vec2 px=v.xy*dims-.5;
 vec2 base=(floor(px)+.5)/dims;
 vec2 f=fract(px);
 vec4 samples=vec4(
  texture2D(castDepth,base).r,
  texture2D(castDepth,base+vec2(1./2048.,0.)).r,
  texture2D(castDepth,base+vec2(0.,1./1536.)).r,
  texture2D(castDepth,base+1./dims).r);
 vec4 occlusion=smoothstep(vec4(.00019),vec4(.00053),v.z-samples);
 return edge*mix(mix(occlusion.x,occlusion.y,f.x),mix(occlusion.z,occlusion.w,f.x),f.y);
}
`
