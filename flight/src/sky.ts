import { Directory } from './online'
import type { FlightTransport } from './presence'
import {
  cellsAt,
  cellAt,
  horizon,
  range,
  validState,
  viewLimit,
  type Delta,
  type FlightState,
  type Track,
} from '../shared/flight'

export type Status = '连接中' | '已连接' | '重新连接' | '暂时离线' | '连接失败'
type Link = {
  key: string
  socket?: WebSocket
  timer?: number
  retry: number
  sample?: boolean
  heard: number
  last?: FlightState
  interval?: number
  tracks: Map<string, Track>
}
function changed(a: FlightState, b: FlightState) {
  return (
    a.mode !== b.mode ||
    a.skin !== b.skin ||
    a.paused !== b.paused ||
    range(a, b) >= 0.08 ||
    Math.abs(a.yaw - b.yaw) +
      Math.abs(a.pitch - b.pitch) +
      Math.abs(a.roll - b.roll) >=
      0.004 ||
    Math.abs(a.speed - b.speed) >= 0.2
  )
}

export class Sky implements FlightTransport {
  private readonly token =
    'dali.' +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
  private links = new Map<string, Link>()
  private shown = new Map<string, Track>()
  private missing = new Map<string, number>()
  private current?: FlightState
  private active = false
  private pulse = 0
  private background = 0
  private self = ''
  private state?: Status
  private receive?: Parameters<FlightTransport['subscribe']>[0]
  readonly directory: Directory
  constructor(
    private status: (s: Status, id: string) => void,
    area: () => string,
    change: () => void,
  ) {
    this.directory = new Directory(this.token, area, change)
  }
  subscribe(receive: Parameters<FlightTransport['subscribe']>[0]) {
    this.receive = receive
    const sleep = () => {
      this.stop()
      this.report('暂时离线')
    }
    const wake = () => {
      if (document.hidden) return
      if (!this.active) {
        this.active = true
        this.pulse = window.setInterval(() => this.heartbeat(), 20000)
      }
      for (const link of this.links.values())
        if (!link.socket) {
          clearTimeout(link.timer)
          link.retry = 0
          this.connect(link)
        }
      if (this.current) this.send(this.current)
    }
    const visibility = () => {
      clearTimeout(this.background)
      if (document.hidden) this.background = window.setTimeout(sleep, 30000)
      else wake()
    }
    addEventListener('pagehide', sleep)
    addEventListener('pageshow', wake)
    addEventListener('online', wake)
    document.addEventListener('visibilitychange', visibility)
    wake()
    return () => {
      removeEventListener('pagehide', sleep)
      removeEventListener('pageshow', wake)
      removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', visibility)
      this.stop()
      this.receive = undefined
    }
  }
  private drop(link: Link) {
    this.links.delete(link.key)
    clearTimeout(link.timer)
    link.socket?.close()
  }
  private stop() {
    this.active = false
    this.directory.setActive(false)
    clearInterval(this.pulse)
    clearTimeout(this.background)
    for (const link of this.links.values()) this.drop(link)
    for (const id of this.shown.keys()) this.receive?.(id, null)
    this.shown.clear()
    this.missing.clear()
  }
  private report(override?: Status) {
    const s = this.current
    const main = s && this.links.get(cellAt(s.x, s.z))
    const status =
      override ??
      (main?.interval !== undefined
        ? '已连接'
        : main && main.retry >= 5
          ? '连接失败'
          : main?.retry
            ? '重新连接'
            : '连接中')
    if (
      status === this.state ||
      (status === '连接中' && this.state === '已连接')
    )
      return
    this.state = status
    this.status(status, this.self)
    // Keep the same identity through a handoff to another map cell.
    if (status === '已连接') this.directory.setActive(true)
    else if (status !== '连接中') this.directory.setActive(false)
  }
  private heartbeat() {
    this.directory.beat()
    for (const link of this.links.values()) {
      const ws = link.socket
      if (!ws) continue
      if (performance.now() - link.heard > 46000) {
        this.disconnected(link, ws)
        ws.close()
      } else if (ws.readyState === WebSocket.OPEN) ws.send('ping')
    }
  }
  private connect(link: Link) {
    const url = new URL('/api/flight', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('cell', link.key)
    const ws = (link.socket = new WebSocket(url, this.token))
    link.heard = performance.now()
    const live = () => this.links.get(link.key) === link && link.socket === ws
    ws.onopen = () => {
      if (live() && this.current) this.publish(link, this.current)
    }
    ws.onclose = () => this.disconnected(link, ws)
    ws.onmessage = (evt) => {
      if (!live()) return
      link.heard = performance.now()
      if (evt.data === 'pong') return
      let msg: Delta
      try {
        msg = JSON.parse(evt.data)
      } catch {
        return
      }
      if (msg.t !== 'sky') return
      if (msg.self) this.self = msg.self
      if (msg.reset) link.tracks.clear()
      for (const id of msg.gone ?? []) link.tracks.delete(id)
      for (const [id, state] of msg.updates ?? []) {
        if (
          id !== this.self &&
          validState(state) &&
          state.sequence >= (link.tracks.get(id)?.sequence ?? -1)
        )
          link.tracks.set(id, state)
      }
      if (msg.interval !== undefined) {
        link.retry = 0
        link.interval = msg.interval
        link.sample = msg.sample
        this.report()
      }
      this.merge()
    }
  }
  private disconnected(link: Link, ws: WebSocket) {
    if (link.socket !== ws || this.links.get(link.key) !== link) return
    link.last = link.socket = link.interval = undefined
    link.tracks.clear()
    this.merge()
    if (!document.hidden && link.retry < 5) {
      const delay = 1200 * 2 ** link.retry++ + Math.random() * 950
      link.timer = window.setTimeout(() => this.connect(link), delay)
    }
    this.report()
  }

  // A border handoff can deliver the old cell's removal before or after
  // the new one's first observation. Keep one track per tab either way.
  private merge() {
    const s = this.current
    if (!s) return
    const all = new Map<string, Track>()
    for (const link of this.links.values())
      for (const [id, state] of link.tracks) {
        if (
          state.sequence > (all.get(id)?.sequence ?? -1) &&
          range(s, state) <= horizon
        )
          all.set(id, state)
      }
    if (all.size > viewLimit) {
      const nearest = [...all].sort((a, b) => range(s, a[1]) - range(s, b[1]))
      for (const [id] of nearest.slice(viewLimit)) all.delete(id)
    }
    const now = performance.now()
    for (const [id, state] of this.shown) {
      if (all.has(id)) continue
      const since = this.missing.get(id) ?? now
      if (
        now - since < 420 &&
        range(s, state) <= horizon &&
        all.size < viewLimit
      ) {
        this.missing.set(id, since)
        continue
      }
      this.missing.delete(id)
      this.shown.delete(id)
      this.receive?.(id, null)
    }
    for (const [id, state] of all) {
      this.missing.delete(id)
      const prev = this.shown.get(id)
      if (
        prev &&
        (prev.sequence > state.sequence ||
          (prev.sequence === state.sequence && prev.distant === state.distant))
      )
        continue
      this.shown.set(id, state)
      this.receive?.(id, state)
    }
  }
  private publish(link: Link, s: FlightState) {
    link.socket!.send(JSON.stringify(s))
    link.sample = false
    link.last = s
  }
  send(s: FlightState) {
    this.current = s
    if (!this.active) return
    this.directory.update(s)
    const keys = cellsAt(s.x, s.z)
    for (const key of keys) {
      const link = this.links.get(key)
      if (!link) {
        const next = {
          key,
          tracks: new Map<string, Track>(),
          heard: 0,
          retry: 0,
        }
        this.links.set(key, next)
        this.connect(next)
        continue
      }
      const { socket: ws, last, interval } = link
      if (
        ws?.readyState !== WebSocket.OPEN ||
        ws.bufferedAmount > 2048 ||
        !last
      )
        continue
      const crossing = (key === keys[0]) !== (key === cellAt(last.x, last.z))
      if (
        !crossing &&
        !link.sample &&
        (!interval ||
          !changed(last, s) ||
          ((s.time - last.time) * 1000 + 0.01 < interval &&
            s.mode === last.mode &&
            s.skin === last.skin &&
            s.paused === last.paused))
      )
        continue
      this.publish(link, s)
    }
    for (const link of this.links.values())
      if (!keys.includes(link.key)) this.drop(link)
    this.merge()
    this.report()
  }
}
