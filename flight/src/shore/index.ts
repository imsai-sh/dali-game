import * as T from 'three'
import { placements } from './detail'
import { loadModels } from './models'
import { geometry } from '../districts'
import { canEnter, packFile, stops, startIndex } from '../regions'
import type { Pilot } from '../pilot'
import type { Scenery } from '../scenery'
import { el, notify } from '../panel'
import type { Companions } from '../companions'
import type { PlayerView } from '../actors'
import type { Street, StreetCamera } from './paint'
import { Route } from './route'
import { Travel } from './travel'
import { local } from './residences'

async function detailedPack(r: Route) {
  const [district, models] = await Promise.all([
    geometry(packFile(r.region, 'town.bin')),
    loadModels(r),
  ])
  return { district, models }
}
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
// Keep one detailed street scene alive. Prefetch only the destination pack
// while flying. Install it at a frame boundary without resetting the pilot.
export async function promenade(
  p: Pilot,
  renderer: T.WebGLRenderer,
  progress: (amount: number) => void,
  scenery: Scenery,
) {
  const routes = stops
    .filter((r) => canEnter(r) && r.promenade && r.streets)
    .map((r) => new Route(r, p.world))
  if (!routes.length) return
  const view = params.get('view') ?? ''
  const water = stops.find(
    (r) => canEnter(r) && r.skim && r.id === (params.get('region') ?? view),
  )
  const initial =
    routes.find((r) => r.region.id === params.get('region')) ??
    routes.find(
      (r) => r.region.id === view || Object.hasOwn(r.config.scenes ?? {}, view),
    ) ??
    (view && !params.has('flight')
      ? routes.find((r) => !r.config.city)
      : undefined) ??
    routes.find((r) => r.region === stops[startIndex]) ??
    routes[0]
  const [{ createStreet }, buffer, town, sky, surfaces] = await Promise.all([
    import('./paint.js'),
    fetch(import.meta.env.BASE_URL + 'world/promenade/scene.bin?v=cloud1').then(
      (res) => {
        if (!res.ok) throw Error('街道素材不可用')
        return res.arrayBuffer()
      },
    ),
    detailedPack(initial),
    new T.TextureLoader().loadAsync(
      import.meta.env.BASE_URL + 'world/promenade/sky.png',
    ),
    streetTextures(),
    import('./physics').then((m) => m.initPhysics()),
  ])
  progress(89)
  const doors = new Map<Route, Set<number>>()
  const build = (r: Route, data: typeof town) => {
    // Broken optional art cannot leave an invisible collider, a reserved
    // empty plot or a missing house in an otherwise usable district.
    const sites = placements(r)
    r.landmarks = sites.filter(({ m }) => data.models.has(m.file))
    if (r.landmarks.length < sites.length)
      notify(r.region.name + '部分地标暂时无法显示')
    const maps = Object.fromEntries(
      Object.entries(surfaces).map(([name, t]) => [name, t.clone()]),
    )
    const street = createStreet(
      renderer,
      r,
      data.district,
      new Uint8Array(buffer),
      sky.clone(),
      maps,
      data.models,
      scenery.range(r),
    )
    const remembered = doors.get(r)
    if (remembered) street.physics.closed = remembered
    else doors.set(r, street.physics.closed)
    return street
  }
  const street = build(initial, town)
  const travel = new Travel(p, initial, notify, street.physics)
  if (water?.skim && !params.has('flight')) {
    ;[p.x, p.z, p.yaw] = water.skim
    p.startIndex = stops.indexOf(water)
    p.heading = p.yaw
    travel.openTerrain(
      T.MathUtils.clamp(Number(params.get('alt')) || 0, 0, 355),
      true,
    )
  } else if (!params.has('flight'))
    travel.start(view, Math.min(355, Number(params.get('alt')) || 0))
  const active = new Promenade(travel, street)
  let pending: { route: Route; data?: typeof town } | undefined
  const retry = new Map<Route, number>()
  active.sync = () => {
    const current = active.travel
    if (current.transfer || (p.mode === 'walk' && !current.outside))
      return current
    const next = routes.find(
      (r) => r !== current.route && r.margin(...r.local(p.x, p.z)) > -115,
    )
    const destination =
      p.flight && routes.find((r) => r.region === stops[p.flight!.k])
    // Avoid building a third district in mid-flight. Retain the
    // destination prefetch, including while crossing another pack.
    const route = destination ?? (p.flight ? undefined : next)
    if (
      !route ||
      route === current.route ||
      performance.now() < (retry.get(route) ?? 0)
    )
      return current
    const failed = (e: unknown) => {
      console.warn('街区加载失败', route.region.id, e)
      retry.set(route, performance.now() + 15000)
      if (pending?.route === route) {
        pending = undefined
        notify(route.region.name + '街景加载失败，仍可空中游览')
      }
    }
    if (pending?.route !== route) {
      const requested: { route: Route; data?: typeof town } = { route }
      pending = requested
      detailedPack(route)
        .then((data) => (requested.data = data))
        .catch(failed)
    } else if (
      route.margin(...route.local(p.x, p.z)) > -115 &&
      pending.data &&
      !current.close
    ) {
      try {
        const fresh = build(route, pending.data)
        const nextTravel = new Travel(p, route, notify, fresh.physics)
        nextTravel.outside = current.outside
        active.install(nextTravel, fresh)
        pending = undefined
      } catch (e) {
        failed(e)
      }
    }
    return active.travel
  }
  return active
}

export class Promenade {
  private frame = new T.Group()
  private camera?: StreetCamera
  private previous = ''

  sync = () => this.travel
  install(travel: Travel, street: Street) {
    this.frame.removeFromParent()
    this.camera = undefined
    this.street.dispose()
    this.travel = travel
    this.street = street
    this.previous = ''
    this.align()
  }
  private align() {
    const r = this.travel.route
    this.frame.rotation.y = r.heading
    this.frame.position
      .set(-r.config.anchor[0], -r.config.deck, -r.config.anchor[1])
      .applyQuaternion(this.frame.quaternion)
  }
  constructor(
    public travel: Travel,
    private street: Street,
  ) {
    this.align()
    el('#house-action').onclick = () => {
      const { travel } = this
      if (
        !travel.overDistrict ||
        travel.clearance > 22 ||
        travel.p.mode === 'fly'
      )
        travel.descend()
      else if (!travel.interact()) travel.visitHome()
    }
  }
  key(code: string) {
    if (code === 'KeyN') this.travel.visitHome()
    else if (code === 'KeyX') return this.travel.interact()
    else if (code === 'Digit0') this.travel.descend()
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
      if (this.travel.outside) {
        const { p, clearance } = this.travel
        const low = 1 - T.MathUtils.smoothstep(clearance, 16, 100)
        const d = p.view === 2 ? 0 : (p.view === 1 ? 2.2 : 3.66) * low
        const pitch = p.pitch - 0.144
        const x = p.x - Math.sin(p.yaw) * d * Math.cos(pitch),
          z = p.z + Math.cos(p.yaw) * d * Math.cos(pitch)
        cam.position.set(
          x,
          Math.max(
            p.world.surface(x, z) + 0.19,
            p.y + 0.59 * low - Math.sin(pitch) * d,
          ),
          z,
        )
        cam.near = Math.max(0.07, 4 * (1 - low))
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
      }
      return
    }
    const v = (this.camera = this.travel.camera(cam.aspect))
    const r = this.travel.route
    const [x, z] = r.world(v.x, v.s)
    cam.position.set(x, r.config.deck + v.y, z)
    cam.rotation.set(v.pitch, -r.heading - v.yaw, 0, 'YXZ')
    cam.near = Math.max(0.048, (v.y - r.level(v.x, v.s) - 14) * 0.018)
    cam.fov = v.fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  player(view: PlayerView, dt: number) {
    const { p, at, physics, route } = this.travel
    const native = this.camera && this.travel.clearance < 26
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
  private landmark() {
    const { route, at } = this.travel
    const model = this.street.landmarks.find((b) => b.inside(at.x, at.s, 3))
    if (model) {
      const title =
        typeof model.m.at === 'string' &&
        route.region.streets?.places[model.m.at]?.[0]
      return title && window.innerWidth < 960 ? title : model.m.name
    }
    if (route.config.city) {
      const places = Object.values(route.region.streets!.places)
      for (const [name, e, n] of places) {
        if (Math.hypot(e - this.travel.p.x, n - this.travel.p.z) < 32)
          return name
      }
      const gate = this.street.gates?.find(
        (g) => g.name && Math.hypot(g.x - at.x, g.s - at.s) < 46,
      )
      if (gate) return gate.name
      const surface = this.travel.physics.surface(at.x, at.s).name
      if (surface.includes(' · 店内')) return surface.split(' · ')[0]
      if (!surface.includes(' · ')) return surface
    }
    const layer = route.survey
    if (layer) {
      if (Math.hypot(at.x - layer.wall[0], at.s - layer.wall[1]) < 39)
        return layer.wall[3]
      if (Math.hypot(at.x - layer.lookout[0], at.s - layer.lookout[1]) < 68)
        return layer.lookoutName
      if (this.travel.surface === '码头') return route.region.name
    }
  }
  hud() {
    const { travel: t } = this
    const { p } = t
    const ground = p.mode === 'walk'
    const local = ground && !!this.camera && t.overDistrict && t.clearance <= 22
    const key = [ground, local].join('/')
    if (key !== this.previous) {
      this.previous = key
      el('#game').classList.toggle('ground', ground)
    }
    const door = local ? t.physics.doorAt(t.at) : undefined
    const room = local ? t.physics.location(t.at) : undefined
    const porch =
      door ?? (local && !room ? t.physics.doorAt(t.at, 5.1) : undefined)
    el('#house-action').hidden =
      !!t.transfer ||
      !!p.flight ||
      !!p.following ||
      !!(room && !door) ||
      (ground && (t.outside || !t.physics.sites.length))
    el('#house-action span').textContent = !local
      ? '降落'
      : door
        ? door.closed
          ? '开门'
          : '关门'
        : porch
          ? '下一户'
          : '访民居'
    el('#house-action').setAttribute(
      'aria-keyshortcuts',
      !local ? '0' : door ? 'X' : 'N',
    )
    if (ground) {
      el('#auto span').textContent = t.auto ? '停止漫游' : '自动漫游'
      el('#auto').classList.toggle('manualFlight', !t.auto)
      if (t.outside) {
        el('#area-en').textContent =
          p.world.surface(p.x, p.z) === 0 ? '湖面漫游' : '野外漫游'
        el('#height').textContent = String(Math.round(t.distance))
        return
      }
      el('#area').textContent =
        room?.site.name ??
        this.landmark() ??
        porch?.a.plan.site.name ??
        t.route.config.title
      el('#area-en').textContent =
        !room && porch ? t.route.region.name + ' · 民居门前' : t.surface
      el('#height').textContent = String(Math.round(t.distance))
    } else if (t.transfer) {
      // The coarse terrain can sit above the street deck. Use the same
      // local surface for the descent as we do while hovering.
      if (t.close || t.outside)
        el('#height').textContent = String(Math.max(0, Math.round(t.clearance)))
      el('#auto span').textContent =
        t.transfer.mode === 'fly' ? '升空中' : '降落中'
      el('#speed').textContent = '—'
    } else if (this.camera) {
      const landmark = t.clearance < 135 && this.landmark()
      if (landmark) el('#area').textContent = landmark
      if (!p.flight && !p.following && !p.cruise) {
        el('#auto span').textContent = t.auto ? '停止漫游' : '自动漫游'
        el('#auto').classList.toggle('manualFlight', !t.auto)
      }
      el('#height').textContent = String(Math.max(0, Math.round(t.clearance)))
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
