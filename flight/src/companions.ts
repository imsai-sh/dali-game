import * as T from 'three'
import {
  motionNames,
  horizon,
  namedRange,
  range,
  type Track,
} from '../shared/flight'
import { Presence } from './presence'
import type { Pilot } from './pilot'
import { avatar, lighting, type Rig } from './actors'
import type { Skin } from '../shared/flight'
import { Sky, type Status } from './sky'
import { el, notify } from './panel'
import { gap, clamp } from './land'

const names = [
  '白鹭',
  '青鸾',
  '雨燕',
  '云雀',
  '夜鹭',
  '翠鸟',
  '山雀',
  '雁归',
  '白鸥',
  '鸬鹚',
  '苍鹭',
  '灰雁',
]
const nameOf = (id: string) =>
  names[parseInt(id.slice(0, 4), 16) % names.length] +
  ' ' +
  id.slice(-3).toUpperCase()
const distance = (d: number) =>
  d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'
const preference = 'dali.solo'
type Peer = {
  model: T.Group
  rig: Rig
  skin?: Skin
  simple: boolean
  label: HTMLSpanElement
  map: HTMLSpanElement
  yaw: number
  roll: number
  climb: number
}
export class Companions {
  readonly modal = el<HTMLDialogElement>('#companions')
  private peers = new Map<string, Peer>()
  private status: Status = '连接中'
  private self = ''
  private solo = false
  private action = el('#friends span:last-child')
  private toggle = el('#solo-flight')
  private retry = el('#retry-sky')
  private list = el('#pilots')
  private lastUpdate = -Infinity
  readonly root = new T.Group()
  readonly labels: [number, number][] = []
  readonly network: Presence
  constructor(
    private p: Pilot,
    scene: T.Group,
    private changed: () => void,
  ) {
    this.network = new Presence(changed)
    const { sun, fill } = lighting()
    this.root.add(sun, fill)
    this.root.children[0].position.set(-1, 1, -0.22)
    scene.add(this.root)
    el('#friends').onclick = () => {
      p.clear()
      this.modal.showModal()
      this.updateList()
    }
    this.toggle.onclick = () => {
      this.setSolo(!this.solo)
      try {
        localStorage.setItem(preference, String(this.solo))
      } catch {}
    }
    this.retry.onclick = () => this.setSolo(false)
    const url = new URL(location.href)
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room')
      history.replaceState(history.state, '', url)
    }
    let solo = false
    try {
      solo = localStorage.getItem(preference) === 'true'
    } catch {}
    this.setSolo(solo)
  }
  light(enabled: boolean) {
    // The local painting scene has its own lighting rig.
    this.root.children[0].visible = this.root.children[1].visible = enabled
  }
  private setSolo(solo: boolean) {
    this.solo = solo
    this.status = '连接中'
    this.self = ''
    if (this.p.following) this.p.manual()
    this.network.attach(
      solo
        ? undefined
        : new Sky((s, id) => {
            this.status = s
            this.self = id
            this.updateList()
            this.changed()
          }),
    )
    this.updateList()
    this.changed()
  }
  private follow(id: string) {
    const s = this.network.remote.get(id)
    if (this.p.following?.id === id) {
      this.p.manual()
      notify('已恢复自由飞行')
    } else {
      if (
        !s ||
        s.distant ||
        range(this.p, s) > namedRange ||
        !this.p.follow(id, nameOf(id), s)
      ) {
        this.updateList()
        return
      }
      notify('跟随 ' + nameOf(id) + ' · 转向即可退出')
    }
    this.modal.close()
    this.changed()
  }
  private updateList() {
    const online = this.status === '已连接' && !this.solo
    const near = [...this.network.remote].filter(
      ([, s]) => !s.distant && range(this.p, s) <= namedRange,
    )
    const text = this.solo
      ? '独自飞行'
      : online
        ? '附近 · ' + near.length + ' 人'
        : this.status === '连接失败'
          ? '暂时离线'
          : this.status
    if (this.action.textContent !== text) this.action.textContent = text
    if (!this.modal.open) return
    this.toggle.textContent = this.solo ? '回到共享世界' : '独自飞行'
    this.toggle.classList.toggle('primary', this.solo)
    this.retry.hidden = this.solo || this.status !== '连接失败'
    el('#connection').textContent = this.solo
      ? '独自飞行中'
      : online
        ? '云上大理  ·  你是' + nameOf(this.self)
        : this.status
    el('#sky-hint').textContent = this.solo
      ? '你已断开联机，其他旅人看不到你。'
      : online
        ? '只共享游戏内的位置、造型和移动状态。转向即可退出跟随。'
        : '网络恢复前可以继续自由探索。'
    const ids = new Set(near.map(([id]) => id))
    for (const b of this.list.querySelectorAll('button'))
      if (!ids.has(b.dataset.id!)) b.remove()
    if (!near.length || !online) {
      this.list.textContent = online ? '周围 2 公里内暂时没有其他旅人。' : ''
      return
    }
    if (!this.list.childElementCount) this.list.replaceChildren()
    for (const [id, s] of near) {
      let btn = this.list.querySelector<HTMLButtonElement>(
        '[data-id="' + id + '"]',
      )
      if (!btn) {
        btn = document.createElement('button')
        btn.dataset.id = id
        btn.append(
          document.createTextNode(nameOf(id)),
          document.createElement('span'),
        )
        btn.onclick = () => this.follow(id)
        this.list.append(btn)
      }
      btn.querySelector('span')!.textContent =
        motionNames[s.mode ?? 'fly'] +
        ' · ' +
        distance(range(this.p, s)) +
        ' · ' +
        (this.p.following?.id === id ? '取消跟随' : '跟随 ↗')
    }
  }
  private create(id: string, s: Track, simple: boolean) {
    const rig = avatar(s.skin, simple)
    const model = new T.Group()
    model.add(rig.body)
    model.position.set(s.x, s.y, s.z)
    this.root.add(model)
    const label = document.createElement('span'),
      map = document.createElement('span')
    label.className = 'companion'
    map.className = 'peer-dot'
    map.title = nameOf(id)
    el('#points').append(label)
    el('#fullchart').append(map)
    const item = {
      model,
      rig,
      skin: s.skin,
      simple,
      label,
      map,
      yaw: s.yaw,
      roll: s.roll,
      climb: 0,
    }
    this.peers.set(id, item)
    return item
  }
  tick(
    now: number,
    dt: number,
    cam: T.PerspectiveCamera,
    occluded?: (target: T.Vector3) => boolean,
  ) {
    const { remote } = this.network
    const sizeChanged = this.peers.size !== remote.size
    this.root.visible = remote.size > 0
    for (const [id, item] of this.peers)
      if (!remote.has(id)) {
        this.root.remove(item.model)
        item.label.remove()
        item.map.remove()
        this.peers.delete(id)
      }
    if (now - this.lastUpdate > 250 || sizeChanged) {
      this.updateList()
      this.lastUpdate = now
    }
    const { labels } = this
    labels.length = 0
    if (!remote.size) return
    // Spend the full character geometry budget on the closest companions.
    const sorted = [...remote].sort(([a, sa], [b, sb]) => {
      if (a === this.p.following?.id) return -1
      if (b === this.p.following?.id) return 1
      return range(this.p, sa) - range(this.p, sb)
    })
    for (const [rank, [id, s]] of sorted.entries()) {
      const dest = new T.Vector3(s.x, s.y, s.z)
      const d = dest.distanceTo(cam.position)
      const item =
        this.peers.get(id) ?? this.create(id, s, rank >= 4 || d > 350)
      const simple = rank >= 4 || d > (item.simple ? 310 : 390)
      if (item.simple !== simple || item.skin !== s.skin) {
        item.model.remove(item.rig.body)
        item.rig = avatar(s.skin, simple)
        item.model.add(item.rig.body)
        item.simple = simple
        item.skin = s.skin
      }
      const { model, label, map } = item
      const f = 1 - Math.exp(-dt * (d < 300 ? 7 : d < namedRange ? 3 : 1.4))
      item.yaw += gap(item.yaw, s.yaw) * f
      item.roll += (s.roll - item.roll) * f
      item.climb +=
        (clamp((s.y - item.model.position.y) * 0.68, -1, 1) - item.climb) * f
      const flying = !s.mode || s.mode === 'fly'
      model.rotation.y = -item.yaw
      item.rig.update(
        s.paused ? 0 : dt,
        s.paused ? 0 : s.speed,
        item.roll,
        item.climb,
      )
      model.position.lerp(dest, f)
      // Keep physical scale up close. Only enlarge distant silhouettes.
      const scale = flying
        ? clamp(d * 0.045, 1, 6.2) + Math.max(0, d - 1200) * 0.002
        : 1
      model.scale.setScalar(scale)
      const coincident = range(this.p, s) < 0.59
      model.visible = !coincident && d > 0.64 && d < horizon
      const v = model.position.clone()
      v.y += 0.93 * scale
      const blocked = !s.distant && d <= namedRange && occluded?.(v)
      v.project(cam)
      const x = (v.x + 1) * 0.5 * innerWidth,
        y = (1 - v.y) * 0.5 * innerHeight
      map.hidden = !!s.distant || d > namedRange
      label.hidden =
        !model.visible ||
        map.hidden ||
        !!blocked ||
        v.z < 0 ||
        v.z > 1 ||
        x < 65 ||
        x > innerWidth - 65 ||
        y < (innerWidth < 700 ? 174 : 120) ||
        y > innerHeight * 0.82 ||
        labels.length >= (innerWidth < 700 ? 2 : 6) ||
        labels.some(([a, b]) => Math.abs(a - x) < 130 && Math.abs(b - y) < 33)
      if (!label.hidden) {
        labels.push([x, y])
        label.textContent =
          nameOf(id) + ' · ' + (flying ? distance(d) : motionNames[s.mode!])
        label.style.left = x + 'px'
        label.style.top = y + 'px'
      }
      if (!map.hidden) {
        map.style.left = 50 + s.x / 480 + '%'
        map.style.top = 50 + s.z / 600 + '%'
      }
    }
  }
}
