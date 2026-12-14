import { clamp, gap, mix } from './land'
import type { Pilot } from './pilot'

// Both the detailed street and the regional map use camera-relative motion.
// Speed changes continuously with clearance. Letting go brakes to a hover.
export const easeRate = (dt: number, rate: number) => 1 - Math.exp(-dt * rate)
export function input(p: Pilot) {
  const key = (...keys: string[]) => Number(keys.some((k) => p.keys.has(k)))
  const forward =
    key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + p.touch.thrust
  const right = key('KeyD') - key('KeyA') + p.touch.turn
  const norm = Math.max(1, Math.hypot(forward, right))
  const lift = clamp(
    key('KeyE', 'Space') - key('KeyQ', 'KeyC') + p.touch.lift,
    -1,
    1,
  )
  const turn = key('ArrowRight') - key('ArrowLeft')
  const boost = key('ShiftLeft', 'ShiftRight', 'boost')
  return {
    forward: forward / norm,
    right: right / norm,
    lift,
    turn,
    boost,
    active: !!(forward || right || lift || turn || boost),
  }
}
export class Drift {
  forward = 0
  right = 0
  up = 0
  stop() {
    this.forward = this.right = this.up = 0
  }
  update(
    p: Pilot,
    dt: number,
    height: number,
    keys: ReturnType<typeof input>,
    guide = false,
  ) {
    const h = clamp(height / 55, 0, 1),
      high = clamp((height - 55) / 140, 0, 1)
    const fast = keys.boost
    const pace =
      mix(fast ? 5.5 : 2.1, fast ? 112 : 41, h) + high * (fast ? 95 : 27)
    const lift = mix(fast ? 7 : 3.1, fast ? 86 : 39, h) + high * 32
    const approach = (a: number, b: number, rate: number) => {
      const v = mix(a, b, easeRate(dt, rate))
      return Math.abs(v) < 0.008 ? 0 : v
    }
    const rate = 13 - 7 * h
    this.forward = approach(
      this.forward,
      guide ? Math.max(pace, 2.8) : keys.forward * pace,
      rate,
    )
    this.right = approach(this.right, keys.right * pace, rate)
    this.up = approach(this.up, keys.lift * lift, 12 - 6 * h)
    p.heading += keys.turn * dt * 1.76
    const turn = gap(p.yaw, p.heading)
    p.yaw += turn * easeRate(dt, 8.2)
    p.pitch = mix(p.pitch, p.tilt, easeRate(dt, 8.2))
    p.roll = approach(
      p.roll,
      clamp(turn * 0.38 + keys.right * 0.14, -0.29, 0.29),
      5.2,
    )
    p.rising = approach(p.rising, keys.lift, 5)
    p.rush = approach(p.rush, fast * h, 3)
  }
}
