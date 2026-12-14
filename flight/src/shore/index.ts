import * as T from 'three'
import { geometry } from '../districts'
import { canEnter, packFile, stops } from '../regions'
import type { Pilot } from '../pilot'
import { el, notify } from '../panel'
import type { Companions } from '../companions'
import type { PlayerView } from '../actors'
import type { Street, StreetCamera } from './paint'
import { Route } from './route'
import { Travel } from './travel'
import { local } from './residences'

const params = new URLSearchParams(location.search)
async function streetTextures() {
  const loader = new T.TextureLoader()
  const [bark, normal, leaves, masonry, paving] = await Promise.all(
    ['bark', 'bark-normal', 'leaves', 'masonry', 'paving'].map((key) =>
      loader.loadAsync(
        import.meta.env.BASE_URL + 'world/promenade/' + key + '.webp',
      ),
    ),
  )
  bark.colorSpace = T.SRGBColorSpace
  for (const map of [bark, normal, masonry, paving]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
  }
  return { bark, normal, leaves, masonry, paving }
}
export async function promenade(p: Pilot, renderer: T.WebGLRenderer) {
  const region = stops.find((r) => canEnter(r) && r.promenade && r.streets)
  if (!region) return
  const route = new Route(region)
  const [{ createStreet }, town, textures, buffer, surfaces] =
    await Promise.all([
      import('./paint.js'),
      geometry(packFile(region, 'town.bin')),
      new T.TextureLoader().loadAsync(
        import.meta.env.BASE_URL + 'world/promenade/sky.png',
      ),
      fetch(
        import.meta.env.BASE_URL + 'world/promenade/scene.bin?v=cloud1',
      ).then((res) => {
        if (!res.ok) throw Error('街道素材不可用')
        return res.arrayBuffer()
      }),
      streetTextures(),
      import('./physics').then((m) => m.initPhysics()),
    ])
  const street = createStreet(
    renderer,
    route,
    town,
    new Uint8Array(buffer),
    textures,
    surfaces,
  )
  const travel = new Travel(p, route, notify, street.physics)
  if (!params.has('flight'))
    travel.start(
      params.get('view') ?? '',
      Math.min(355, Number(params.get('alt')) || 0),
    )
  return new Promenade(travel, street)
}

export class Promenade {
  private frame = new T.Group()
  private camera?: StreetCamera
  private previous = ''

  constructor(
    readonly travel: Travel,
    private street: Street,
  ) {
    const r = travel.route
    this.frame.rotation.y = r.heading
    this.frame.position
      .set(-r.config.anchor[0], -r.config.deck, -r.config.anchor[1])
      .applyQuaternion(this.frame.quaternion)
    el('#house-action').onclick = () => {
      if (!travel.overDistrict || travel.at.y > 22) travel.land()
      else if (!travel.interact()) travel.visitHome()
    }
  }
  key(code: string) {
    if (code === 'KeyN') this.travel.visitHome()
    else if (code === 'KeyX') return this.travel.interact()
    else if (code === 'Digit0') this.travel.land()
    else if (['Digit5', 'Digit6', 'Digit7', 'KeyB'].includes(code)) {
      this.travel.lift(
        code === 'Digit7' ? 300 : code === 'Digit6' ? 100 : 50,
        code === 'KeyB',
      )
    } else return false
    return true
  }
  tapDoor(cam: T.PerspectiveCamera, pointer: T.Vector2) {
    const { physics, at, route } = this.travel
    const target = physics.doorAt(at)
    if (!target || !this.camera) return
    const h = target.a.plan.site
    const ray = new T.Raycaster()
    ray.setFromCamera(pointer, cam)
    const c = this.camera,
      p = ray.ray.at(1, new T.Vector3())
    const origin = local(h, c.x, c.s),
      next = local(h, ...route.local(p.x, p.z))
    const dz = next.v - origin.v
    if (Math.abs(dz) < 1e-5) return
    const t = (-0.064 - origin.v) / dz
    if (t <= 0 || t > 7.5) return
    const y = c.y + ray.ray.direction.y * t - h.floor
    const dx = Math.abs(origin.u + (next.u - origin.u) * t - h.axis)
    if (y < 0 || y > 2.44 || dx > h.entry * (target.closed ? 1 : 2)) return
    const [x, s] = route.local(p.x, p.z)
    if (
      physics.ray(c.x, c.y, c.s, x - c.x, ray.ray.direction.y, s - c.s, t) <
      t - 0.19
    )
      return
    this.travel.interact()
  }
  setCamera(cam: T.PerspectiveCamera) {
    if (!this.travel.close) {
      this.camera = undefined
      return
    }
    const v = (this.camera = this.travel.camera(cam.aspect))
    const r = this.travel.route
    const [x, z] = r.world(v.x, v.s)
    cam.position.set(x, r.config.deck + v.y, z)
    cam.rotation.set(v.pitch, -r.heading - v.yaw, 0, 'YXZ')
    cam.near = Math.max(0.048, (v.y - 14) * 0.018)
    cam.fov = v.fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  player(view: PlayerView, dt: number) {
    const { p, at, physics, route } = this.travel
    const native = this.camera && at.y < 26
    const floor = native
      ? physics.support(at.x, at.s, at.y + 0.03) + route.config.deck
      : undefined
    view.update(
      dt,
      p,
      native ? this.frame : undefined,
      floor,
      native && this.camera?.hideActor,
    )
  }
  render(
    dt: number,
    peers: Companions,
    day: number,
    origin: T.Group,
    landscape: () => void,
  ) {
    const cam = this.camera
    if (!cam) {
      if (peers.root.parent === this.frame) this.street.suspend()
      if (peers.root.parent !== origin) origin.add(peers.root)
      peers.light(true)
      return false
    }
    if (peers.root.parent !== this.frame) this.frame.add(peers.root)
    peers.light(false)
    this.street.draw(
      cam,
      dt,
      this.frame,
      day,
      T.MathUtils.smoothstep(this.travel.margin, 0, 84),
      landscape,
    )
    return true
  }
  hud() {
    const { travel: t } = this
    const { p } = t
    const ground = p.mode === 'walk'
    const local = !!this.camera && t.overDistrict && t.at.y <= 22
    const key = [ground, local].join('/')
    if (key !== this.previous) {
      this.previous = key
      el('#game').classList.toggle('ground', ground)
    }
    const door = local ? t.physics.doorAt(t.at) : undefined
    const room = local ? t.physics.location(t.at) : undefined
    const porch =
      door ?? (local && !room ? t.physics.doorAt(t.at, 5.1) : undefined)
    el('#travel-hint').textContent = door
      ? 'X 开关门　W S 前后　A D 横移　拖动环视'
      : 'W A S D 移动　拖动环视　空格 上升　Q 下降　Shift 加速'
    el('#house-action').hidden =
      !!t.transfer || !!p.flight || !!p.following || !!(room && !door)
    el('#house-action span').textContent = !local
      ? t.overDistrict
        ? '降落'
        : '回龙龛'
      : door
        ? door.closed
          ? '开门'
          : '关门'
        : porch
          ? '下一户'
          : '访民居'
    el('#house-action kbd').textContent = !local ? '0' : door ? 'X' : 'N'
    if (ground) {
      el('#auto span').textContent = t.auto ? '停止漫游' : '自动漫游'
      el('#auto').classList.toggle('manualFlight', !t.auto)
      el('#area').textContent =
        room?.site.name ?? porch?.a.plan.site.name ?? t.route.config.title
      el('#area-en').textContent =
        !room && porch ? '龙龛 · 民居门前' : t.surface
      el('#height').textContent = String(Math.round(t.distance))
    } else if (t.transfer) {
      el('#auto span').textContent =
        t.transfer.mode === 'fly' ? '升空中' : '降落中'
      el('#speed').textContent = '—'
    } else if (this.camera) {
      if (!p.flight && !p.following && !p.cruise) {
        el('#auto span').textContent = t.auto ? '停止漫游' : '自动漫游'
        el('#auto').classList.toggle('manualFlight', !t.auto)
      }
      el('#height').textContent = String(Math.max(0, Math.round(t.at.y)))
    }
  }
  // Project names only when the path to a peer's head is unobstructed.
  occluded = (target: T.Vector3) => {
    const c = this.camera
    if (!c || c.y > 28) return false
    const { route, physics } = this.travel
    const [x, s] = route.local(target.x, target.z)
    const dx = x - c.x,
      ds = s - c.s,
      dy = target.y - route.config.deck - c.y
    const d = Math.hypot(dx, ds, dy)
    return (
      d > 0.5 &&
      physics.ray(c.x, c.y, c.s, dx / d, dy / d, ds / d, d) < d - 0.29
    )
  }
  get stats() {
    return this.camera
      ? '　街块 ' +
          this.street.chunks.size +
          '　室内 ' +
          this.travel.physics.active.size
      : ''
  }
}
