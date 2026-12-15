import { Drift, input } from './motion'
import {
  defaultSkin,
  type Skin,
  type Track,
  type Motion,
} from '../shared/flight'
import { CatmullRomCurve3, Vector3 } from 'three'
import { clamp, mix, gap, rad, World } from './land'

import { stops, canEnter, regionAt, startIndex, homeIndex } from './regions'
import { worldPoint } from './shore/route'
export { stops } from './regions'
type Target = {
  meet?: string
  retry?: boolean
  id?: string
  x: number
  z: number
  name: string
  angle: number
  elevation?: number
  heading?: number
}
const ease = (t: number) => t * t * (3 - 2 * t)
type Flight = {
  k: number
  target?: Target
  name: string
  elapsed: number
  duration: number
  from: Vector3
  to: Vector3
  course: number
  startYaw: number
  startPitch: number
  yaw: number
  pitch: number
  arc: number
}
export class Pilot {
  mode: Motion = 'fly'
  skin: Skin = defaultSkin
  view = 0
  readonly drift = new Drift()
  touring = false
  x = 0
  y = 0
  z = 0
  yaw = 0
  pitch = 0
  roll = 0
  speed = 0
  heading = 0
  tilt = 0
  throttle = 29
  rising = 0
  rush = 0
  cruise = true
  paused = false
  round = true
  phase = 0
  returning = false
  startIndex = 0
  touch = { turn: 0, lift: 0, thrust: 0 }
  keys = new Set<string>()

  following?: { id: string; name: string }
  flight?: Flight
  private routes = stops.map(({ cruise: c }) => {
    const path = new CatmullRomCurve3(
      c.path.map(([x, b, z]) =>
        c.mode === 'terrain' ? new Vector3(x, 0, b) : new Vector3(x, b, z),
      ),
      true,
    )
    return { path, length: path.getLength() }
  })
  constructor(public world: World) {
    this.visit(startIndex)
  }
  visit(k: number) {
    const r = stops[k]
    if (!canEnter(r)) return false
    this.drift.stop()
    this.mode = 'fly'
    this.following = undefined
    this.flight = undefined
    const [x, y, z, bearing, angle] = r.view
    this.x = x
    this.z = z
    this.touring = r.cruise.mode === 'terrain'
    this.y = Math.max(this.ground + (r.cruise.altitude ?? 145), y)
    this.yaw = this.heading = bearing * rad
    this.pitch = this.tilt = angle * rad
    this.roll = this.rising = this.rush = 0
    this.throttle = this.speed = r.cruise.speed
    this.startIndex = k
    this.round = !this.touring
    this.returning = false
    this.phase = 0
    this.cruise = true
    this.paused = false
    this.clear()
    return true
  }
  // Stop above a known clear entry point when the player chooses a
  // district. Cruise tours and manual beacons keep their own trajectories.
  flyTo(k: number, target?: Target, approach = false) {
    const r = stops[k]
    if (!canEnter(r)) return false
    this.following = undefined
    this.drift.stop()
    this.mode = 'fly'
    let [x, y, z, bearing, angle] = r.view
    let yaw = bearing * rad,
      pitch = angle * rad
    const q = r.promenade,
      entry = q?.scenes?.[r.id]
    if (approach && !target && ((entry && q && q.city?.setting) || r.skim)) {
      if (r.skim) [x, z, yaw] = r.skim
      else if (q && entry) {
        ;[x, z] = worldPoint(q, entry[0], entry[1])
        yaw = Math.PI - q.rotation + entry[3]
      }
      pitch = r.skim ? -0.22 : -0.64
      y = Math.max(this.world.floor(x, z), q?.deck ?? 0) + 104
      target = { x, z, name: r.name, angle: yaw / rad }
    } else if (target?.elevation !== undefined) {
      yaw = target.heading ?? target.angle * rad
      x = target.x - Math.sin(yaw) * 33
      z = target.z + Math.cos(yaw) * 33
      y = Math.max(this.world.floor(x, z) + 88, target.elevation + 7)
      pitch = -0.33
    } else if (target) {
      // A curated approach fixes where the player can descend, while the
      // camera still points at the exact mapped POI. No forced landing.
      const q = r.promenade
      const key = target.id && q?.arrivals?.[target.id]
      const entry = key && q?.scenes?.[key]
      const [fromX, fromZ] =
        entry && q ? worldPoint(q, entry[0], entry[1]) : [this.x, this.z]
      const dist = Math.hypot(target.x - fromX, target.z - fromZ)
      yaw =
        dist > 1
          ? Math.atan2(target.x - fromX, fromZ - target.z)
          : target.angle * rad
      const reach = entry ? dist : Math.min(147, Math.max(18, dist * 0.62))
      x = target.x - Math.sin(yaw) * reach
      z = target.z + Math.cos(yaw) * reach
      y = Math.max(
        this.world.floor(x, z) + 101,
        this.world.floor(target.x, target.z) + 87,
      )
      pitch = Math.max(
        -1.46,
        -Math.atan2(y - this.world.floor(target.x, target.z) - 10, reach) -
          0.06,
      )
    } else y = Math.max(this.world.floor(x, z) + (r.cruise.altitude ?? 145), y)
    const fraction = Math.max(1, Math.hypot(x / 15700, z / 21100))
    x /= fraction
    z /= fraction
    const from = new Vector3(this.x, this.y, this.z),
      to = new Vector3(x, y, z)
    const d = from.distanceTo(to)
    const lowStart = this.y < this.ground + 72
    let arc = Math.min(1150, d * 0.089) + (lowStart ? 54 : 0)
    // Fit one continuous arc above the terrain, including the approach to the mountain.
    const samples = Math.max(16, Math.ceil(d / 32))
    for (let i = 1; i < samples; i++) {
      const t = i / samples
      if (lowStart && t < 0.17) continue
      const floor = this.world.floor(mix(this.x, x, t), mix(this.z, z, t))
      arc = Math.max(arc, (floor + 82 - mix(this.y, y, t)) / (4 * t * (1 - t)))
    }
    this.flight = {
      k,
      target,
      name: target?.name ?? r.name,
      from,
      to,
      elapsed: 0,
      duration: clamp(1.6 + Math.sqrt(d) * 0.112, 1.9, 15),
      arc,
      course: Math.atan2(x - this.x, this.z - z),
      yaw,
      pitch,
      startYaw: this.yaw,
      startPitch: this.pitch,
    }
    this.clear()
    this.paused = this.returning = this.round = this.touring = false
    this.cruise = true
    this.rising = this.rush = 0
    return true
  }
  private advance(dt: number, f: Flight) {
    const u = clamp((f.elapsed += dt) / f.duration, 0, 1),
      t = ease(u)
    const previous = this.yaw
    this.x = mix(f.from.x, f.to.x, t)
    this.z = mix(f.from.z, f.to.z, t)
    this.y = clamp(
      mix(f.from.y, f.to.y, t) + f.arc * 4 * t * (1 - t),
      Math.min(
        this.ground + 82,
        f.from.y + Math.min(1, u * 4) * (this.ground + 82 - f.from.y),
      ),
      4990,
    )
    const enter = ease(Math.min(1, u * 3.6)),
      exit = ease(clamp((u - 0.62) / 0.38, 0, 1))
    const middle = f.startYaw + gap(f.startYaw, f.course)
    this.yaw = this.heading =
      mix(f.startYaw, middle, enter) + gap(middle, f.yaw) * exit
    this.pitch = this.tilt = mix(mix(f.startPitch, -0.25, enter), f.pitch, exit)
    this.roll =
      mix(
        this.roll,
        clamp((gap(previous, this.yaw) / dt) * 0.17, -0.26, 0.26),
        1 - Math.exp(-dt * 6),
      ) *
      (1 - exit)
    this.speed = (f.from.distanceTo(f.to) * 6 * u * (1 - u)) / f.duration
    if (u < 1) return
    if (!f.target) {
      this.visit(f.k)
      return
    }
    this.flight = undefined
    this.cruise = false
    this.startIndex = f.k
    this.speed = this.throttle = 0
  }
  clear() {
    this.keys.clear()
    this.touch.turn = this.touch.lift = this.touch.thrust = 0
  }
  manual() {
    if (this.flight || this.following) {
      this.following = undefined
      this.flight = undefined
      this.speed = clamp(this.speed, 0, 35)
    }
    if (this.cruise) {
      this.throttle = clamp(this.speed, 0, 72)
      this.heading = this.yaw
      this.tilt = this.pitch
    }
    this.cruise = false
    this.round = this.touring = false
  }
  toggle() {
    if (this.cruise) this.manual()
    else {
      this.drift.stop()
      this.cruise = true
      this.throttle = clamp(this.speed, 26, 52)
      this.tilt = -0.21
    }
  }
  look(dx: number, dy: number) {
    this.manual()
    this.heading += dx * 0.0042
    this.tilt = clamp(this.tilt - dy * 0.00345, -1.28, 0.87)
  }
  get ground() {
    return this.world.floor(this.x, this.z)
  }
  get locality() {
    const inside = regionAt(this.x, this.z)
    if (inside) return stops.indexOf(inside)
    let best = this.ground < 1 ? 1450 : 5700,
      index = homeIndex
    stops.forEach((r, i) => {
      if (!canEnter(r) || i === homeIndex) return
      const d = Math.hypot(r.x - this.x, r.z - this.z)
      if (d < best) {
        best = d
        index = i
      }
    })
    return index
  }
  follow(id: string, name: string, s: Track) {
    const area = regionAt(s.x, s.z)
    if (
      s.distant ||
      !this.flyTo(area ? stops.indexOf(area) : homeIndex, {
        name,
        x: s.x,
        z: s.z,
        angle: s.yaw / rad,
        heading: s.yaw,
        elevation: s.y,
      })
    )
      return false
    this.following = { id, name }
    return true
  }
  private track(dt: number, s: Track) {
    // Keep a trailing formation and ease into changes of course. The camera
    // never snaps to a network sample, even when the leader starts a transfer.
    const x = s.x - Math.sin(s.yaw) * 33,
      z = s.z + Math.cos(s.yaw) * 33
    const margin = Math.max(1, Math.hypot(x / 15700, z / 21100))
    const target = new Vector3(x / margin, s.y + 7, z / margin)
    // Ground travellers stay below the minimum flight altitude. Follow a
    // reachable target so a stopped companion also brings us to a stop.
    target.y = Math.max(target.y, this.world.floor(target.x, target.z) + 82)
    const smooth = 1 - Math.exp(-dt * 4)
    const f = this.flight
    if (f) {
      f.to.lerp(target, smooth)
      f.yaw += gap(f.yaw, s.yaw + 0.08) * smooth
      this.advance(dt, f)
      if (!this.flight) this.cruise = true
      return
    }
    const pos = new Vector3(this.x, this.y, this.z)
    const dist = pos.distanceTo(target)
    const fraction = Math.min(smooth, (dt * 450) / Math.max(dist, 0.01))
    pos.lerp(target, fraction)
    this.x = pos.x
    this.z = pos.z
    this.y = clamp(pos.y, this.ground + 82, 4990)
    this.speed = mix(this.speed, (dist * fraction) / dt, smooth)
    // Frame the other spirit above and to the left of our own wings.
    const yaw = Math.atan2(s.x - this.x, this.z - s.z) + 0.08
    this.yaw = this.heading = this.yaw + gap(this.yaw, yaw) * smooth
    const pitch = Math.atan2(
      s.y - this.y,
      Math.hypot(s.x - this.x, s.z - this.z),
    )
    this.pitch = this.tilt = mix(
      this.pitch,
      clamp(pitch - 0.125, -1.25, 0.85),
      smooth,
    )
    this.roll = mix(this.roll, s.roll * 0.55, smooth)
  }
  step(dt: number, leader?: Track) {
    if (this.paused) return
    const keys = input(this)
    const smooth = (s: number) => 1 - Math.exp(-Math.min(1, s * dt))
    if (keys.active) this.manual()
    if (this.following) {
      if (leader && !leader.distant) return this.track(dt, leader)
      this.manual()
    }
    if (this.flight) return this.advance(dt, this.flight)
    if (!this.cruise) {
      this.drift.update(this, dt, this.y - this.ground, keys)
      const { right, forward, up } = this.drift
      this.speed = Math.hypot(forward, right, up)
      const dx = Math.sin(this.yaw) * forward + Math.cos(this.yaw) * right
      const dz = -Math.cos(this.yaw) * forward + Math.sin(this.yaw) * right
      const margin = Math.hypot(this.x / 15700, this.z / 21100)
      if (margin > 0.946 && this.x * dx + this.z * dz > 0) this.returning = true
      if (margin < 0.91 || !this.speed) this.returning = false
      if (this.returning) {
        const target = Math.atan2(-this.x, this.z) - Math.atan2(right, forward)
        this.heading += clamp(gap(this.heading, target), -1.45 * dt, 1.45 * dt)
      }
      this.x += dx * dt
      this.z += dz * dt
      const radius = Math.max(1, Math.hypot(this.x / 15700, this.z / 21100))
      this.x /= radius
      this.z /= radius
      let floor = this.ground + 82
      for (let i = 1; i <= 5; i++) {
        const t = i * 0.47
        floor = Math.max(
          floor,
          this.world.floor(this.x + dx * t, this.z + dz * t) +
            83 -
            Math.hypot(dx, dz) * t * 0.19,
        )
      }
      const next = this.y + up * dt
      this.y = clamp(
        Math.max(
          this.ground + 82,
          next + Math.max(0, floor - next) * smooth(6),
        ),
        0,
        4990,
      )
      return
    }
    this.rush = mix(this.rush, 0, smooth(3))
    this.speed = mix(this.speed, this.throttle, smooth(3))
    let newHeight = this.y
    const { path, length: pathLength } = this.routes[this.startIndex],
      region = stops[this.startIndex]
    if (this.touring) {
      this.phase = (this.phase + (dt * this.speed) / pathLength) % 1
      const pos = path.getPointAt(this.phase),
        ahead = path.getPointAt((this.phase + 65 / pathLength) % 1)
      this.x = pos.x
      this.z = pos.z
      this.heading = Math.atan2(ahead.x - pos.x, pos.z - ahead.z)
      this.tilt =
        (region.view[4] - 5 * Math.sin(this.phase * 10 * Math.PI) ** 2) * rad
      newHeight =
        this.ground +
        (region.cruise.altitude ?? 108) +
        10 * Math.sin(6 * Math.PI * this.phase)
    } else if (this.round) {
      this.phase = (this.phase + (dt * this.speed) / pathLength) % 1
      const p = path.getPointAt(this.phase),
        v = path.getTangentAt((this.phase + 0.002) % 1)
      this.heading = Math.atan2(v.x, -v.z)
      this.tilt = -0.187 + 0.022 * Math.sin(this.phase * Math.PI * 8)
      this.x = p.x
      this.z = p.z
      newHeight = p.y
    } else {
      const margin = Math.hypot(this.x / 15700, this.z / 21100)
      if (margin > 0.946 && this.speed > 0.05) this.returning = true
      if (margin < 0.91 || this.speed <= 0.05) this.returning = false
      if (this.returning) {
        const target = Math.atan2(-this.x, this.z)
        this.heading += clamp(gap(this.heading, target), -1.15 * dt, 1.15 * dt)
      }
      this.x += Math.sin(this.yaw) * dt * this.speed
      this.z -= Math.cos(this.yaw) * dt * this.speed
      const radius = Math.hypot(this.x / 15700, this.z / 21100)
      if (radius > 1) {
        this.x /= radius
        this.z /= radius
      }
      if (this.cruise) {
        const goal = !!regionAt(this.x, this.z)
          ? this.ground + 125
          : Math.max(535, this.ground + 520)
        newHeight += clamp(goal - this.y, -dt * 25, dt * 35)
      }
    }
    const low = this.speed < 30 && !!regionAt(this.x, this.z)
    let floor = this.ground + (low ? 82 : 98)
    for (let i = 1; i <= 5; i++) {
      const l = (this.speed * 0.48 + 22) * i
      const y = this.world.floor(
        this.x + Math.sin(this.yaw) * l,
        this.z - Math.cos(this.yaw) * l,
      )
      floor = Math.max(floor, y + (low ? 86 : 116) - l * 0.19)
    }
    this.y = clamp(
      Math.max(
        this.ground + 82,
        newHeight + Math.max(0, floor - newHeight) * smooth(6),
      ),
      0,
      4990,
    )
    this.rising = mix(this.rising, 0, smooth(4))
    this.roll = mix(
      this.roll,
      clamp(gap(this.yaw, this.heading) * 0.85, -0.27, 0.27),
      smooth(3.7),
    )
    this.yaw += gap(this.yaw, this.heading) * smooth(4.9)
    this.pitch = mix(this.pitch, this.tilt + this.rising * 0.138, smooth(4.8))
  }
}
