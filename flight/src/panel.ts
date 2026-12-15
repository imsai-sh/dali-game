import { namedRange, range, type Track } from '../shared/flight'
import { regionAt, canEnter, homeIndex } from './regions'
import * as T from 'three'
import { Pilot, stops } from './pilot'
import { clamp, rad } from './land'
export const el = <E extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<E>(s)!
const paths: Record<string, string> = {
  house: 'M2 11 12 3l10 8M5 10v11h5v-7h4v7h5V10',
  pair: 'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 4a3.5 3.5 0 0 1 0 6.5M17.5 13.5A5 5 0 0 1 22 19v1',
  music:
    'M9 18V5l12-2v13M9 18a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0M21 16a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0',
  explore: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0Zm-5-5-3 7-7 3 3-7z',
  heart:
    'M20.7 5.9a5.5 5.5 0 0 0-7.8 0L12 7l-1-1.1A5.5 5.5 0 0 0 3.2 14L12 22l8.7-8a5.6 5.6 0 0 0 0-8.1Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  fly: 'm22 2-7 20-4-9-9-4zM11 13 22 2',
  cup: 'M3 7h14v7a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 8h2a3 3 0 0 1 0 6h-2M6 2v2m4-2v2m4-2v2M3 22h14',
  gate: 'M2 11h20M4 11l3-4h10l3 4M5 12v8m14-8v8M2 21h20M10 20v-5h4v5M4 6l8-4 8 4M12 2V1',
  mute: 'M11 4 5 9H2v6h3l6 5V4ZM16 10l5 5m-5 0 5-5',
  sound:
    'M11 4 5 9H2v6h3l6 5V4ZM15 8a5.4 5.4 0 0 1 0 8m3-11a9.6 9.6 0 0 1 0 14',
  sun: 'M16.6 12a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 1 1 9.2 0ZM12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5',
  sunset:
    'M2 17h20M6 21h12M7 14a5 5 0 0 1 10 0M3 14H2m19 0h1M4 6l2 2m14-2-2 2M12 2v3',
  moon: 'M20.9 14A9 9 0 1 1 10 3a8 8 0 0 0 10.9 11Z',
  photo:
    'M3 7h4l1.9-3h6.2L17 7h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  help: 'M21.5 12A9.5 9.5 0 1 1 2.5 12a9.5 9.5 0 1 1 19 0ZM9.1 9a3 3 0 1 1 4.5 2.5c-1 .6-1.6 1.1-1.6 2.3M12 17h.01',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  shrink: 'M9 4v5H4m16 0h-5V4M9 20v-5H4m11 5v-5h5',
  eye: 'M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  loc: 'M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6ZM9 3v15M15 6v15',
  pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  play: 'M5 3v18l16-9Z',
  speed:
    'M3 18a10 10 0 1 1 18 0M12 13l5-5M12.8 13a1 1 0 1 0-2 0 1 1 0 1 0 2 0ZM5.5 12H7M12 6v1.5m5 4.5h1.5',
  alt: 'M2 19 10 5l4 7 3-4 6 11ZM7 11l3 2 2-3',
  x: 'M6 6l12 12M6 18 18 6',
  up: 'm5 15 7-7 7 7',
  down: 'm5 9 7 7 7-7',
}
export function icon(e: HTMLElement, id: string, label?: string) {
  e.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
    (['pause', 'play'].includes(id) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[id] +
    '"/></svg>'
  if (label) e.setAttribute('aria-label', label)
}
let noteTimer = 0
export function notify(str: string) {
  const msg = el('#note')
  msg.innerText = str
  msg.classList.add('on')
  clearTimeout(noteTimer)
  noteTimer = window.setTimeout(() => msg.classList.remove('on'), 2100)
}
function canvas(id: string, size?: number) {
  const cv = el<HTMLCanvasElement>(id),
    ctx = cv.getContext('2d')!
  const dpr = 2,
    w = size || cv.clientWidth,
    h = size || cv.clientHeight
  if (cv.width !== w * dpr || cv.height !== h * dpr) {
    cv.width = w * dpr
    cv.height = h * dpr
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}
function compass(deg: number) {
  const { ctx, w } = canvas('#tape')
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const interval = w / 96
  for (let i = Math.floor((deg - 48) / 5) * 5; i < deg + 49; i += 5) {
    const x = w * 0.5 + (i - deg) * interval,
      d = (i + 360) % 360
    ctx.globalAlpha = d % 15 ? 0.54 : 0.95
    ctx.fillRect(x, 33, d % 15 ? 0.8 : 1.3, d % 15 ? -5 : -10)
    if (d % 15 === 0) {
      ctx.font = d % 45 ? '11px Arial' : '600 13px Arial'
      ctx.fillText(d % 45 ? String(d) : dirs[d / 45], x, 15)
    }
  }
  el('#heading').textContent =
    String(Math.round(deg) % 360).padStart(3, '0') + '°'
}
type Destination = { x: number; z: number }
function radar(
  p: Pilot,
  map: HTMLImageElement,
  town?: HTMLCanvasElement,
  destination?: Destination,
  peers?: ReadonlyMap<string, Track>,
) {
  const { ctx: c } = canvas('#radar', 160)
  const cx = 80,
    local =
      town && p.y - p.ground < 710 ? regionAt(p.x, p.z, 90)?.area : undefined,
    sz = local ? 965 : 13500
  c.fillStyle = '#132b34'
  c.fillRect(0, 0, 160, 160)
  if (local && town)
    c.drawImage(
      town,
      cx - (160 * (p.x - local.center[0] + local.size / 2)) / sz,
      cx - (160 * (p.z - local.center[1] + local.size / 2)) / sz,
      (local.size * 160) / sz,
      (local.size * 160) / sz,
    )
  else
    c.drawImage(
      map,
      cx - (160 * (p.x + 24000)) / sz,
      cx - (160 * (p.z + 30000)) / sz,
      (160 * 48000) / sz,
      (160 * 60000) / sz,
    )
  c.translate(cx, cx)
  c.fillStyle = '#f6d89e'
  for (const stop of local ? [] : stops.filter(canEnter)) {
    const x = ((stop.x - p.x) / sz) * 160,
      z = ((stop.z - p.z) / sz) * 160
    if (Math.hypot(x, z) > 63) continue
    c.beginPath()
    c.arc(x, z, 2.5, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#ffffff94'
    c.stroke()
  }
  for (let i = 0; i < 72; i++) {
    c.fillStyle = i % 9 ? '#ffffff81' : '#ffffffe1'
    c.fillRect(-0.5, 76, 1, i % 9 ? 2 : 4)
    c.rotate(5 * rad)
  }
  c.fillStyle = 'white'
  c.font = 'bold 12px Arial'
  c.textAlign = 'center'
  c.fillText('N', 0, -60)
  if (local && destination) {
    const dx = ((destination.x - p.x) * 160) / sz,
      dz = ((destination.z - p.z) * 160) / sz
    const length = Math.hypot(dx, dz)
    if (length > 7 && length < 240) {
      const k = Math.min(1, 70 / length)
      c.save()
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(k * dx, k * dz)
      c.strokeStyle = '#ffdda3'
      c.lineWidth = 1.5
      c.setLineDash([2, 3])
      c.stroke()
      c.setLineDash([])
      c.fillStyle = '#ffcc76'
      c.strokeStyle = '#192d30'
      c.lineWidth = 2
      c.beginPath()
      c.arc(k * dx, k * dz, 4.9, 0, Math.PI * 2)
      c.fill()
      c.stroke()
      c.restore()
    }
  }
  for (const peer of peers?.values() ?? []) {
    if (peer.distant || range(p, peer) > namedRange) continue
    const x = ((peer.x - p.x) * 160) / sz,
      z = ((peer.z - p.z) * 160) / sz,
      k = Math.min(1, 62 / (Math.hypot(x, z) || 1))
    c.beginPath()
    c.arc(x * k, z * k, 4, 0, Math.PI * 2)
    c.fillStyle = '#75fff3'
    c.fill()
    c.strokeStyle = '#193d44'
    c.stroke()
  }
  c.rotate(p.yaw)
  const beam = c.createRadialGradient(0, 0, 0, 0, 0, 70)
  beam.addColorStop(0, '#fff2c793')
  beam.addColorStop(1, '#fff2c700')
  c.fillStyle = beam
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(-46, -67)
  c.lineTo(46, -67)
  c.fill()
  c.shadowColor = '#0b2039'
  c.shadowBlur = 8
  c.fillStyle = '#fff'
  c.beginPath()
  c.moveTo(0, -12)
  c.lineTo(8, 8)
  c.lineTo(0, 5)
  c.lineTo(-8, 8)
  c.fill()
}
export class Panel {
  destination?: Destination
  peers?: ReadonlyMap<string, Track>
  townChart?: HTMLCanvasElement
  markers: HTMLButtonElement[] = []
  constructor(
    public p: Pilot,
    public chart: HTMLImageElement,
    go: (i: number) => void,
  ) {
    document
      .querySelectorAll<HTMLElement>('[data-i]')
      .forEach((e) => icon(e, e.dataset.i!))
    for (const [i, s] of stops.entries()) {
      for (const selector of ['#points', '#markers', '#list']) {
        const b = document.createElement('button')
        b.disabled = !canEnter(s)
        b.onclick = () => go(i)
        b.setAttribute('aria-label', (b.disabled ? '待解锁' : '飞往') + s.name)
        b.innerText = s.name
        if (selector === '#points') {
          b.append(document.createElement('small'), document.createElement('i'))
          b.hidden = true
          this.markers.push(b)
        } else if (selector === '#markers') {
          b.classList.toggle('west', s.labelSide === 'west')
          b.style.left = 50 + s.x / 480 + '%'
          b.style.top = 50 + s.z / 600 + '%'
        } else {
          const label = document.createElement('small')
          const ground = !b.disabled && !!(s.promenade || s.skim)
          label.textContent = b.disabled
            ? '待解锁'
            : ground
              ? s.skim
                ? '贴水'
                : '可降落'
              : s.en
          if (ground) {
            label.className = 'walkable'
            b.setAttribute(
              'aria-label',
              '飞往' + s.name + (s.skim ? '，贴水探索' : '，可降落'),
            )
          }
          b.append(label)
        }
        el(selector).appendChild(b)
      }
    }
  }
  map() {
    const arrow = el('#me'),
      { x, z, yaw } = this.p
    arrow.style.left = 50 + x / 480 + '%'
    arrow.style.top = 50 + z / 600 + '%'
    arrow.style.transform = 'translate(-50%,-50%) rotate(' + yaw + 'rad)'
  }
  stats() {
    const p = this.p
    if (el('#tape').clientWidth) compass((((p.yaw / rad) % 360) + 360) % 360)
    radar(p, this.chart, this.townChart, this.destination, this.peers)
    const here = stops[p.locality]
    el('#area').textContent = here.name
    el('#area-en').textContent = here.en
    el('#height').textContent = Math.max(
      0,
      Math.round(p.y - p.ground),
    ).toLocaleString('en-US')
    el('#speed').textContent =
      p.flight && !p.paused
        ? '—'
        : Math.round(p.paused ? 0 : p.speed * 3.6).toString()
    el('#auto span').textContent = p.following
      ? innerWidth < 700
        ? '跟随中'
        : '跟随 ' + p.following.name
      : p.flight
        ? '飞往 ' + p.flight.name
        : p.cruise
          ? '自动巡航'
          : '自由飞行'
    el('#auto').classList.toggle('manualFlight', !p.cruise)
  }
  beacons(
    camera: T.PerspectiveCamera,
    companions: ReadonlyArray<[number, number]> = [],
  ) {
    const p = this.p,
      w = innerWidth,
      h = innerHeight
    const used: [number, number][] = []
    for (const [i, s] of stops.entries()) {
      const b = this.markers[i]
      b.hidden = true
      if (
        i === homeIndex ||
        !canEnter(s) ||
        p.flight ||
        (regionAt(p.x, p.z, -50) && p.y - p.ground < 710)
      )
        continue
      const dx = s.x - p.x,
        dz = s.z - p.z,
        dist = Math.hypot(dx, dz)
      if (dist > 24500 || dist < 300 || used.length >= (w < 700 ? 2 : 4))
        continue
      const ground = p.world.floor(s.x, s.z)
      const wp = new T.Vector3(s.x, ground + 45, s.z).project(camera)
      if (wp.z > 1 || wp.z < 0 || Math.abs(wp.x) > 0.88) continue
      const x = w * (wp.x * 0.5 + 0.5),
        y = h * (0.5 - wp.y * 0.5)
      if (
        y < Math.min(185, h * 0.34) ||
        y > h * 0.78 ||
        companions.some(
          ([a, b]) => Math.abs(a - x) < 145 && Math.abs(b - y) < 82,
        ) ||
        used.some(([a, c]) => Math.abs(a - x) < 126 && Math.abs(c - y) < 78)
      )
        continue
      if (
        Math.abs(x - w * 0.5) < Math.min(w * 0.4, h * 0.28) &&
        y > h * 0.492 &&
        y < h * 0.76
      )
        continue
      let occluded = false
      for (let f = 0.05; f < 1; f += 0.05)
        if (
          p.world.floor(p.x + dx * f, p.z + dz * f) >
          p.y + (ground + 45 - p.y) * f + 60
        ) {
          occluded = true
          break
        }
      if (occluded) continue
      used.push([x, y])
      b.querySelector('small')!.textContent =
        dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'
      b.style.transform =
        'translate3d(' +
        x.toFixed(1) +
        'px,' +
        y.toFixed(1) +
        'px,0) translate(-50%,-100%)'
      b.style.opacity = String(clamp((24500 - dist) / 4200, 0.63, 1))
      b.hidden = false
    }
  }
}
