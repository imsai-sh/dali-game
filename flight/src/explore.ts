import * as T from 'three'
import { el, icon } from './panel'
import type { Pilot } from './pilot'
import { contains, canEnter, stops, type Region } from './regions'
import type { Streets, XZ } from './town'

type Kind = '吃喝' | '闲逛' | '人文'
export type Place = {
  id: string
  name: string
  x: number
  z: number
  kind: Kind
  hint: string
  about: string
  angle: number
  short?: string
  aliases?: string
  height?: number
  listed?: boolean
  street?: boolean
}
export function closestStreet(data: Streets, x: number, z: number) {
  let name = '',
    distance = 120
  for (const [, label, points, , , area] of data.roads) {
    if (!label || area) continue
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [u, v] = points[i]
      const dx = u - a,
        dz = v - b
      const f = T.MathUtils.clamp(
        ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1),
        0,
        1,
      )
      const d = Math.hypot(a + f * dx - x, b + f * dz - z)
      if (d < distance) {
        name = label
        distance = d
      }
    }
  }
  return { name, distance }
}
export function catalogue(data: Streets, region: Region): Place[] {
  const featured = region.guide!.map((entry) => {
    const [name, x, z] = data.places[entry.id]
    return { ...entry, name, x, z, angle: entry.angle ?? region.view[3] }
  })
  const listed = Object.entries(data.food).map(
    ([id, [name, x, z, kind, road, meters]]): Place => ({
      id,
      name,
      x,
      z,
      angle: -24,
      kind: '吃喝',
      listed: true,
      hint: kind + ' · ' + road + '附近',
      about:
        '开放地图收录的' +
        kind +
        '，点位距' +
        road +
        '约 ' +
        Math.max(5, Math.round(meters / 5) * 5) +
        ' 米。没有核实营业状态，出发前请在高德核对店名和地址。',
    }),
  )
  // Add one searchable anchor per other named street. Use the longest
  // segment in the tile, and a view facing along that segment.
  const streets = new Map<string, { spot: Place; len: number }>()
  const names = new Set(featured.map((s) => s.name))
  for (const [id, name, points, , , area] of data.roads) {
    if (!name || area || names.has(name)) continue
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [u, v] = points[i]
      const x = (a + u) / 2,
        z = (b + v) / 2,
        len = Math.hypot(a - u, b - v)
      if (
        !contains(region, x, z, 85) ||
        len < 12 ||
        len <= (streets.get(name)?.len ?? 0)
      )
        continue
      let angle = (Math.atan2(u - a, b - v) * 180) / Math.PI
      if (
        !contains(
          region,
          x - 152 * Math.sin((angle * Math.PI) / 180),
          z + 152 * Math.cos((angle * Math.PI) / 180),
        )
      )
        angle += 180
      streets.set(name, {
        len,
        spot: {
          id,
          name,
          x,
          z,
          angle,
          listed: true,
          street: true,
          kind: '闲逛',
          hint: '街巷 · ' + name,
          about:
            '从空中顺着' +
            name +
            '辨认街道走向。飞到这里后，点“附近”找沿途能吃饭、喝咖啡或逛一逛的地方。',
        },
      })
    }
  }
  return [
    ...featured,
    ...listed,
    ...Array.from(streets.values(), (a) => a.spot),
  ]
}
export function matches(s: Place, query: string) {
  const alias = s.aliases ?? ''
  const target = [s.name, s.hint, s.kind, alias].join(' ').toLowerCase()
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((part) => target.includes(part))
}
function distance(p: XZ | { x: number; z: number }, s: Place) {
  return Array.isArray(p)
    ? Math.hypot(p[0] - s.x, p[1] - s.z)
    : Math.hypot(p.x - s.x, p.z - s.z)
}
const meters = (n: number) =>
  n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m'
const category = (s: Place) =>
  s.kind === '吃喝' ? 'cup' : s.kind === '人文' ? 'gate' : 'explore'
const storeKey = 'dali-wishlist-v1'
function extent(region: Region) {
  const {
    size: span,
    center: [x, z],
  } = region.area!
  return { span, origin: [x - span / 2, z - span / 2] }
}
// Both the flight radar and visitor map use the same projection and linework.
function streetLayer(data: Streets, region: Region) {
  const { span, origin } = extent(region)
  const cv = document.createElement('canvas')
  cv.width = cv.height = 2048
  const ctx = cv.getContext('2d')!
  ctx.scale(2048 / span, 2048 / span)
  ctx.translate(-origin[0], -origin[1])
  ctx.fillStyle = '#19333a'
  ctx.fillRect(origin[0], origin[1], span, span)
  ctx.lineJoin = ctx.lineCap = 'round'
  function draw(pts: XZ[], color: string, width: number, area = 0) {
    ctx.beginPath()
    for (const [x, z] of pts) ctx.lineTo(x, z)
    if (area) {
      ctx.fillStyle = color
      ctx.fill()
    } else {
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }
  for (const pts of data.parks) draw(pts, '#30534b', 0, 1)
  for (const [pts, area] of data.water) draw(pts, '#346478', 5, area)
  for (const pts of data.terraces ?? []) draw(pts, '#41624b', 0, 1)
  for (const pts of data.docks ?? []) draw(pts, '#cca372', 4)
  for (const [, name, p, w, , area] of data.roads) {
    const main = region.primary?.includes(name) ?? w > 7
    draw(
      p,
      main ? '#a6b3a2' : w >= 8 ? '#71878a' : w >= 4 ? '#476268' : '#354e56',
      main ? 11 : w + 1,
      area,
    )
  }
  for (const [p, a] of data.walls) draw(p, '#d7ab6f', 12, a)
  return cv
}
function button(text: string, action: () => void) {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = action
  return b
}
export class Explorer {
  readonly modal = el<HTMLDialogElement>('#explorer')
  chart!: HTMLCanvasElement
  places!: Place[]
  private route: XZ[] = []
  private choice!: Place
  private pins: HTMLButtonElement[] = []
  private saved = new Set<string>()
  private filter = '初来'
  private found: Place[] = []
  private search = el<HTMLInputElement>('#find')
  private list = el('#nearby')
  private focus = ''

  region!: Region
  private areas = new Map<Region, HTMLInputElement>()
  constructor(
    private p: Pilot,
    initial: Region,
    private fly: (place: Place, r: Region) => void,
  ) {
    const picker = el('#area-switch')
    for (const r of stops) {
      if (!r.streets || !canEnter(r)) continue
      const label = document.createElement('label')
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'explore-region'
      radio.value = r.id
      radio.onchange = () => {
        this.use(r)
        this.update()
        this.reveal()
      }
      const name = document.createElement('span')
      name.textContent = r.name
      label.append(radio, name)
      picker.append(label)
      this.areas.set(r, radio)
    }
    this.use(initial)
    try {
      this.saved = new Set(JSON.parse(localStorage.getItem(storeKey) || '[]'))
    } catch {}
    el('#discover').onclick = () => this.open()
    this.search.oninput = () => this.update(true)
    for (const f of ['初来', '附近', '吃喝', '闲逛', '人文', '想去']) {
      const b = button(f, () => {
        this.filter = f
        this.search.value = ''
        this.update(true)
      })
      el('#filters').append(b)
    }
    el('#save-place').onclick = () => {
      const id = this.choice.id
      if (this.saved.has(id)) this.saved.delete(id)
      else this.saved.add(id)
      try {
        localStorage.setItem(storeKey, JSON.stringify([...this.saved]))
      } catch {}
      this.update()
    }
    el('#takeoff').onclick = () => this.go(this.choice)
    el('#neighbor').onclick = () => {
      const next = this.next()
      if (!this.found.includes(next)) {
        this.filter = '附近'
        this.search.value = ''
      }
      this.choice = next
      this.update()
      this.reveal()
    }
    new ResizeObserver(() => {
      if (this.modal.open) this.map()
    }).observe(el('#plan'))
  }
  use(r: Region) {
    if (r === this.region || !r.streets || !canEnter(r)) return
    this.region = r
    const active = this.areas.get(r)
    if (active) active.checked = true
    this.chart = streetLayer(r.streets, r)
    this.places = catalogue(r.streets, r)
    this.route = r.route ?? []
    this.choice =
      this.places.find((s) => s.id === r.preferred) ?? this.places[0]
    this.focus = ''
    this.search.value = ''
    this.filter = '初来'
    this.pins.forEach((b) => b.remove())
    this.pins = []
    for (const spot of this.places) {
      const b = button('', () => this.go(spot))
      b.setAttribute('aria-label', '飞向' + spot.name)
      const symbol = document.createElement('span')
      icon(symbol, category(spot))
      const title = document.createElement('strong')
      title.textContent = spot.short ?? spot.name
      b.className = 'local-pin'
      b.append(symbol, title)
      b.hidden = true
      this.pins.push(b)
      el('#points').append(b)
    }
  }
  private go(s: Place) {
    if (this.modal.open) this.modal.close()
    this.reset()
    this.choice = s
    this.focus = s.id
    this.filter = this.region.intro?.includes(s.id) ? '初来' : s.kind
    this.search.value = ''
    this.fly(s, this.region)
  }
  open() {
    this.p.clear()
    this.modal.showModal()
    this.update()
    this.reveal()
  }
  reset() {
    this.focus = ''
    this.pins.forEach((b) => (b.hidden = true))
  }
  private reveal() {
    this.list
      .querySelector('button[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }
  private update(first = false) {
    const text = this.search.value.toLowerCase().trim()
    const filtered = this.places.filter((s) => {
      if (text) return matches(s, text)
      if (this.filter === '初来') return this.region.intro!.includes(s.id)
      if (this.filter === '想去') return this.saved.has(s.id)
      return this.filter === '附近' || s.kind === this.filter
    })
    if (this.filter !== '初来' || text)
      filtered.sort((a, b) => {
        if (text) {
          const diff =
            Number(!a.name.includes(text)) - Number(!b.name.includes(text))
          if (diff) return diff
        }
        return distance(this.p, a) - distance(this.p, b)
      })
    this.found = filtered
    el('#filters')
      .querySelectorAll('button')
      .forEach((b) =>
        b.setAttribute(
          'aria-pressed',
          String(!text && b.textContent === this.filter),
        ),
      )
    this.list.replaceChildren()
    if (!filtered.length) {
      el('#place').hidden = el('#explorer .actions').hidden = true
      this.list.textContent = text
        ? '这里没有匹配的地点，试试街道名或换个区域。'
        : this.filter === '想去'
          ? '这个区域还没有收藏，点地点旁边的爱心即可收藏。'
          : '这个分类还没有收录地点。试试“附近”或切换区域。'
      this.map()
      return
    }
    if (first || !filtered.includes(this.choice)) this.choice = filtered[0]
    for (const s of filtered) {
      const b = button('', () => this.select(s))
      if (s.listed) b.className = 'listed'
      const art = document.createElement('span')
      icon(art, category(s))
      const label = document.createElement('strong')
      label.textContent = s.name
      const sub = document.createElement('small')
      sub.textContent = (s.listed ? '地图收录 · ' : '') + s.hint
      label.append(sub)
      const range = document.createElement('span')
      range.textContent = meters(distance(this.p, s))
      b.append(art, label, range)
      this.list.append(b)
    }
    this.select(this.choice)
    if (first) this.list.scrollTop = 0
  }
  private next() {
    if (this.filter === '初来') {
      const ids = this.region.intro!,
        i = ids.indexOf(this.choice.id)
      const s = this.places.find((p) => p.id === ids[i + 1])
      if (s) return s
    }
    return (
      this.places
        .filter((s) => s !== this.choice && !s.listed)
        .sort(
          (a, b) => distance(this.choice, a) - distance(this.choice, b),
        )[0] ?? this.choice
    )
  }
  private select(s: Place) {
    this.choice = s
    this.list
      .querySelectorAll('button')
      .forEach((b, i) =>
        b.setAttribute('aria-pressed', String(this.found[i] === s)),
      )
    el('#place').hidden = el('#explorer .actions').hidden = false
    el('#fly-label').textContent = '飞到' + (s.short ?? s.name)
    el('#takeoff').setAttribute('aria-label', '飞到' + s.name)
    el('#place h4').textContent = s.name
    el('#about').textContent = s.about
    const fav = this.saved.has(s.id),
      next = this.next()
    const heart = el('#save-place')
    icon(heart, 'heart', fav ? '取消收藏' : '收藏到想去')
    heart.setAttribute('aria-pressed', String(fav))
    el('#neighbor').hidden = next === s
    el('#neighbor').textContent =
      '下一站 · ' + next.name + '  ' + meters(distance(s, next)) + '  →'
    const link = new URL('https://uri.amap.com/search')
    link.search = new URLSearchParams({
      keyword: this.region.searchPrefix + ' ' + s.name,
      city: this.region.city,
      view: 'map',
      src: 'dali-skybound',
    }).toString()
    el<HTMLAnchorElement>('#amap').href = link.href
    this.map()
  }
  private map() {
    const cv = el<HTMLCanvasElement>('#town-chart')
    const r = cv.clientWidth,
      h = cv.clientHeight
    if (!r || !h) return
    cv.width = r * 2
    cv.height = h * 2
    const c = cv.getContext('2d')!
    c.scale(2, 2)
    // Fit the area of interest, keeping the active point within the inset.
    const region = this.region
    const { span, origin } = extent(region),
      [mx, mz] = region.area!.center
    const [cx, cz] = region.chartCenter ?? region.area!.center
    const scale = Math.max(r / span, h / span)
    const center = (mid: number, range: number, q: number) => {
      const half = range / (2 * scale)
      const limit = Math.max(0, span / 2 - half)
      return mid + T.MathUtils.clamp(q - mid, -limit, limit)
    }
    const start = this.filter === '初来' && !this.search.value
    const centerX = center(mx, r, start ? cx : this.choice.x),
      centerZ = center(mz, h, start ? cz : this.choice.z)
    const x = (a: number) => r * 0.5 + (a - centerX) * scale,
      z = (a: number) => h * 0.5 + (a - centerZ) * scale
    c.drawImage(
      this.chart,
      x(origin[0]),
      z(origin[1]),
      span * scale,
      span * scale,
    )
    el('.map-scale').style.width = 200 * scale + 'px'
    if (this.filter === '初来' && !this.search.value) {
      c.save()
      c.strokeStyle = '#f3c16c'
      c.lineWidth = 2.6
      c.lineJoin = 'round'
      c.setLineDash([4, 3])
      c.beginPath()
      for (const [a, b] of this.route) c.lineTo(x(a), z(b))
      c.stroke()
      c.restore()
    }
    const dots = el('#place-dots')
    dots.replaceChildren()
    const occupied: XZ[] = []
    for (const s of new Set([this.choice, ...this.found])) {
      if (!this.found.includes(s)) continue
      const active = this.choice === s
      const a = x(s.x),
        b = z(s.z)
      if (a < 10 || b < 12 || a > r - 10 || b > h - 10) continue
      const close = occupied.some(([u, v]) => Math.hypot(u - a, v - b) < 19)
      c.fillStyle = '#fbd494'
      c.beginPath()
      c.arc(a, b, 3.3, 0, Math.PI * 2)
      c.fill()
      if (close || (!active && occupied.length > 20)) continue
      occupied.push([a, b])
      const dot = button('', () => this.go(s))
      dot.dataset.spot = s.id
      dot.style.left = a + 'px'
      dot.style.top = b + 'px'
      dot.setAttribute('aria-label', '飞到' + s.name)
      dot.setAttribute('aria-pressed', String(active))
      icon(dot, category(s))
      if (active) {
        const caption = document.createElement('strong')
        caption.textContent = s.name
        caption.style.transform =
          'translateX(' + Math.max(-a + 68, Math.min(0, r - a - 68)) + 'px)'
        dot.append(caption)
      }
      dots.append(dot)
    }
    c.textAlign = 'center'
    c.fillStyle = '#f0ede0'
    c.lineWidth = 3.2
    c.strokeStyle = '#19343d'
    c.font = '500 ' + (r > 400 ? 11 : 9) + 'px sans-serif'
    for (const [name, px, pz, deg] of region.labels ?? []) {
      if (occupied.some(([a, b]) => Math.hypot(a - x(px), b - z(pz)) < 43))
        continue
      c.save()
      c.translate(x(px), z(pz))
      c.rotate((deg * Math.PI) / 180)
      c.strokeText(name, 0, 3)
      c.fillText(name, 0, 3)
      c.restore()
    }
    c.font = '600 12px Arial'
    c.fillText('N', 22, 34)
    c.beginPath()
    c.moveTo(22, 9)
    c.lineTo(17, 22)
    c.lineTo(22, 19)
    c.lineTo(27, 22)
    c.fill()
    const p = this.p
    if (contains(region, p.x, p.z)) {
      c.translate(x(p.x), z(p.z))
      c.rotate(p.yaw)
      c.beginPath()
      c.moveTo(0, -11)
      c.lineTo(-7, 8)
      c.lineTo(0, 5)
      c.lineTo(7, 8)
      c.closePath()
      c.stroke()
      c.fillStyle = '#7cfff4'
      c.fill()
    }
  }
  // Cull labels near HUD and the player. Keep exactly the same position on
  // the ground as the corresponding chart point.
  pinsAt(
    camera: T.PerspectiveCamera,
    companions: ReadonlyArray<[number, number]> = [],
  ) {
    const p = this.p,
      w = innerWidth,
      h = innerHeight
    const visible =
      !p.flight && contains(this.region, p.x, p.z, -50) && p.y - p.ground < 710
    if (!visible) {
      this.pins.forEach((b) => {
        if (!b.hidden) b.hidden = true
      })
      return
    }
    const points: XZ[] = []
    const order = this.places.flatMap((s, i) =>
      !s.listed || s.id === this.focus ? [{ s, i, d: distance(p, s) }] : [],
    )
    order.sort((a, b) => this.rank(a.s, a.d) - this.rank(b.s, b.d))
    for (const { s, i, d } of order) {
      const pin = this.pins[i]
      pin.hidden = true
      if (points.length >= (w < 700 ? 2 : 4) || d > 795 || d < 26) continue
      const high = s.height ?? (s.kind === '人文' ? 25 : 11)
      const v = new T.Vector3(s.x, p.world.floor(s.x, s.z) + high, s.z).project(
        camera,
      )
      const x = w * (0.5 + v.x * 0.5),
        y = h * (0.5 - v.y * 0.5)
      if (
        v.z < 0 ||
        v.z > 1 ||
        x < 81 ||
        x > w - 81 ||
        y < (w < 700 ? 167 : 134) ||
        y > h * 0.79
      )
        continue
      if (
        (y < 151 && Math.abs(x - w * 0.5) < 142) ||
        (x < 215 && y < 205) ||
        (Math.abs(x - w / 2) < h * 0.21 && y > h * 0.53)
      )
        continue
      if (
        companions.some(
          ([a, b]) => Math.abs(a - x) < 145 && Math.abs(b - y) < 82,
        ) ||
        points.some(([a, b]) => Math.abs(a - x) < 163 && Math.abs(b - y) < 79)
      )
        continue
      points.push([x, y])
      pin.hidden = false
      pin.classList.toggle('chosen', this.focus === s.id)
      pin.style.transform =
        'translate3d(' +
        x.toFixed(1) +
        'px,' +
        y.toFixed(1) +
        'px,0) translate(-50%,calc(-100% - 22px))'
    }
  }
  private rank(s: Place, d: number) {
    if (s.id === this.focus) return -1
    return (
      d + (s.id === this.region.preferred ? 0 : s.kind === '吃喝' ? 44 : 92)
    )
  }
}
