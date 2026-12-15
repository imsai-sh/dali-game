import {
  grid,
  type DirectoryEvent,
  type PlaceCell,
  type Page,
} from '../shared/directory'
import type { FlightState } from '../shared/flight'

// The regional sockets and their heartbeat keep working independently of this feed.
export class Directory {
  private socket?: WebSocket
  private heard = 0
  private retryAt = 0
  private enabled = false
  private failures = 0
  private next = 0
  private last = ''
  private current?: FlightState
  private offset = -1
  private query?: { id: string; resolve: (cell?: PlaceCell) => void }
  total?: number
  page?: Page
  constructor(
    private token: string,
    private area: () => string,
    private change: () => void,
  ) {}
  setActive(enabled: boolean) {
    if (this.enabled === enabled) return
    this.enabled = enabled
    if (enabled) this.beat()
    else {
      this.disconnect()
      this.retryAt = this.failures = 0
    }
  }
  private disconnect() {
    const ws = this.socket
    this.socket = undefined
    ws?.close()
    this.query?.resolve()
    this.page = this.total = undefined
    this.change()
  }
  private send(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(message))
  }
  update(s: FlightState) {
    this.current = s
    if (this.socket?.readyState !== WebSocket.OPEN || s.time < this.next) return
    this.next = s.time + 4
    const at = {
      area: this.area(),
      x: Math.round(s.x / grid),
      y: Math.round(s.y / grid),
      z: Math.round(s.z / grid),
    }
    const key = JSON.stringify(at)
    if (this.last === key) return
    this.last = key
    this.send({ at })
  }
  watch(offset: number) {
    this.offset = offset
    if (offset < 0) this.page = undefined
    if (this.total !== undefined) this.send({ list: offset })
  }
  async find(id: string) {
    if (!this.total || this.query) return
    return new Promise<PlaceCell | undefined>((resolve) => {
      const timer = setTimeout(() => this.query?.resolve(), 4500)
      this.query = {
        id,
        resolve: (cell) => {
          clearTimeout(timer)
          this.query = undefined
          resolve(cell)
        },
      }
      this.send({ find: id })
    })
  }
  beat() {
    if (!this.enabled) return
    const now = performance.now()
    if (this.socket && now - this.heard > 46000) this.disconnect()
    if (this.socket) {
      if (this.socket.readyState === WebSocket.OPEN) this.socket.send('ping')
      return
    }
    if (now < this.retryAt) return
    const url = new URL('/api/online', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url, this.token))
    this.heard = now
    ws.onopen = () => {
      if (ws !== this.socket || !this.current) return
      this.last = ''
      this.next = 0
      this.update(this.current)
    }
    ws.onmessage = ({ data }) => {
      if (this.socket !== ws) return
      this.heard = performance.now()
      if (data === 'pong') return
      const msg: DirectoryEvent = JSON.parse(data)
      this.failures = 0
      if ('total' in msg) {
        if (this.total === undefined && this.offset >= 0)
          this.send({ list: this.offset })
        this.total = msg.total
      } else if ('page' in msg && this.offset >= 0) {
        this.page = msg.page
        this.offset = msg.page.offset
      } else if ('found' in msg && this.query?.id === msg.found) {
        this.query.resolve(msg.cell)
        return
      }
      this.change()
    }
    ws.onclose = () => {
      if (this.socket !== ws) return
      this.disconnect()
      this.retryAt =
        performance.now() + Math.min(120000, 5000 * 2 ** this.failures++)
    }
  }
}
