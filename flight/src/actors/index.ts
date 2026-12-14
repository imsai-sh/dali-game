import * as T from 'three'
import { cloud } from './cloud'
import { defaultSkin, type Skin } from '../../shared/flight'

// Bind asset IDs in this registry only. No input, terrain, transport or collider
// belongs to an outfit. Each rig gets its own moving pivots, never its own textures.
export type Rig = {
  body: T.Group
  update(dt: number, speed: number, bank: number, climb: number): void
}
const skins: Record<Skin, (small: boolean) => Rig> = { cloud }
export function avatar(skin: Skin = defaultSkin, small = false) {
  return skins[skin](small)
}
export const portraitViews = ['跟随视角', '精灵正面', '第一视角'] as const
export function lighting() {
  const sun = new T.DirectionalLight(0xfff1d6, 2.18)
  sun.position.set(-0.86, 1, 0.35)
  const fill = new T.HemisphereLight(0xdaecff, 0xffdbc5, 1.94)
  return { sun, fill }
}

// The native street pass includes the spirit in water reflections. At regional
// scale the world's depth range cannot resolve a 60 cm subject reliably, so
// move the same rig into a separate perspective pass with its own near plane.
export class PlayerView {
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(50, 1, 0.05, 15)
  private lights = lighting()
  private rig: Rig
  private root = new T.Group()
  private turn = 0
  private portrait = 0
  private shadow: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial>
  constructor(private skin: Skin) {
    this.rig = avatar(skin)
    this.root.add(this.rig.body)
    this.scene.add(this.lights.fill, this.lights.sun)
    const geometry = new T.CircleGeometry(0.5, 36)
    const opacity = new Float32Array(geometry.attributes.position.count * 4)
    for (let i = 0; i < opacity.length; i += 4)
      opacity.set([1, 1, 1, i ? 0 : 1], i)
    geometry.setAttribute('color', new T.BufferAttribute(opacity, 4))
    this.shadow = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({
        color: 0x27253a,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    )
    this.shadow.rotation.x = -Math.PI / 2
  }
  update(
    dt: number,
    pose: {
      skin: Skin
      x: number
      y: number
      z: number
      yaw: number
      speed: number
      roll: number
      rising: number
      view: number
    },
    stage?: T.Group,
    floor?: number,
    hide = false,
  ) {
    const { x, y, z, yaw, speed, roll, rising, view } = pose
    if (pose.skin !== this.skin) {
      this.root.remove(this.rig.body)
      this.skin = pose.skin
      this.rig = avatar(this.skin)
      this.root.add(this.rig.body)
    }
    const anchor = stage ?? this.scene
    if (this.root.parent !== anchor) anchor.add(this.root)
    this.turn +=
      ((view === 1 ? Math.PI : 0) - this.turn) *
      (dt ? 1 - Math.exp(-dt * 10) : 1)
    this.portrait +=
      ((view === 1 ? 1 : 0) - this.portrait) * (dt ? 1 - Math.exp(-dt * 5) : 1)
    this.rig.update(dt, speed, roll, rising)
    this.root.visible = view !== 2 && !hide
    this.root.position.set(stage ? x : 0, stage ? y : -0.474, stage ? z : 0)
    this.root.rotation.y = this.turn - (stage ? yaw : 0)
    this.shadow.visible =
      !!stage && floor !== undefined && y - floor < 3 && this.root.visible
    if (this.shadow.visible && stage && floor !== undefined) {
      if (this.shadow.parent !== stage) stage.add(this.shadow)
      this.shadow.position.set(x, floor + 0.012, z)
      this.shadow.material.opacity = 0.58 * Math.max(0, 1 - (y - floor) / 3)
    }
  }
  overlay(
    renderer: T.WebGLRenderer,
    world: T.PerspectiveCamera,
    day: number,
    pose: { x: number; y: number; z: number; yaw: number },
    altitude = Infinity,
  ) {
    if (this.root.parent !== this.scene || !this.root.visible) return
    const { sun, fill } = this.lights
    sun.color.setHex([0xfff1d6, 0xffc079, 0x94aaff][day])
    sun.intensity = [2.18, 1.94, 1.37][day]
    fill.intensity = [1.94, 1.46, 1.18][day]
    const camera = this.camera
    camera.aspect = world.aspect
    camera.fov = 50
    camera.position.set(
      0,
      1.04 - 0.45 * this.portrait,
      3.65 - 1.42 * this.portrait,
    )
    camera.lookAt(0, 0.49 - 0.33 * this.portrait, 0)
    // The first airborne frame uses the projection of the
    // street camera. Ease toward a stable chase composition as we gain height.
    if (altitude < 52) {
      const u = 1 - T.MathUtils.smoothstep(altitude, 26, 52)
      const up = new T.Vector3(0, 1, 0)
      const from = world.position
        .clone()
        .sub(new T.Vector3(pose.x, pose.y + 0.474, pose.z))
        .applyAxisAngle(up, pose.yaw)
      camera.position.lerp(from, u)
      camera.quaternion.slerp(
        new T.Quaternion()
          .setFromAxisAngle(up, pose.yaw)
          .multiply(world.quaternion),
        u,
      )
      camera.fov += u * (world.fov - camera.fov)
    }
    camera.updateProjectionMatrix()
    renderer.clearDepth()
    renderer.render(this.scene, camera)
  }
}
