import type { Pilot } from './pilot'

import type { FlightState, Track } from '../shared/flight'
export type { FlightState } from '../shared/flight'
// Positions in metres in the shared UTM frame, angles in radians.
export interface FlightTransport {
  send(state: FlightState): void
  subscribe(receive: (id: string, state: Track | null) => void): () => void
}
export class Presence {
  constructor(private removed?: () => void) {}
  readonly remote = new Map<string, Track>()
  private channel?: FlightTransport
  private unsubscribe?: () => void
  private next = 0
  private sequence = 0
  attach(channel?: FlightTransport) {
    this.unsubscribe?.()
    this.remote.clear()
    this.channel = channel
    this.next = 0
    this.unsubscribe = channel?.subscribe((id, state) => {
      if (state === null) {
        if (this.remote.delete(id)) this.removed?.()
        return
      }
      const prev = this.remote.get(id)
      if (
        state.version === 1 &&
        (!prev ||
          state.sequence > prev.sequence ||
          (state.sequence === prev.sequence && prev.distant !== state.distant))
      )
        this.remote.set(id, { ...state })
    })
  }
  tick(p: Pilot, time: number, paused: boolean) {
    if (!this.channel || time < this.next) return
    this.next = time + 0.1
    const { x, y, z, yaw, pitch, roll, speed } = p
    this.channel.send({
      version: 1,
      mode: p.mode,
      skin: p.skin,
      sequence: ++this.sequence,
      time,
      x,
      y,
      z,
      yaw,
      pitch,
      roll,
      speed,
      paused,
    })
  }
}
