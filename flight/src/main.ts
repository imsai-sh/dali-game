import { progress, arrive, launchError } from './launch'
import { promenade } from './shore'
import { Explorer, closestStreet, type Place } from './explore'
import { Soundscape } from './sound'
import { Companions } from './companions'
import './app.css'
import './handset.css'
import './hud.css'
import { screenControls, watchHandset } from './handset'
import * as T from 'three'
import { regionAt, startIndex, homeIndex } from './regions'
import { assets, clamp, mix } from './land'
import { Pilot, stops } from './pilot'
import { Scenery } from './scenery'
import { el, icon, notify, Panel } from './panel'
import { Flock } from './flock'
import { PlayerView, portraitViews } from './actors'

const cv = el<HTMLCanvasElement>('#world')
const game = el('#game')
const screen = screenControls(game)
const handset = watchHandset(game, el<HTMLDialogElement>('#rotate'))
async function run() {
  // Don't bring up WebGL, load the district or join the shared world
  // before a phone has a playable viewport.
  if (handset.blocked)
    await new Promise<void>((resolve) =>
      handset.subscribe(() => {
        if (!handset.blocked) resolve()
      }),
    )
  const renderer = new T.WebGLRenderer({
    canvas: cv,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.autoClear = false
  const atlas = await assets((f) => progress(Math.round(f * 72)))
  const scene = new Scenery(atlas)
  const flock = new Flock(scene.villages.group)
  const cam = new T.PerspectiveCamera(50, 1, 4, 60000)
  const p = new Pilot(atlas.world)
  const spirit = new PlayerView(p.skin)
  const shore = await promenade(p, renderer, progress, scene).catch((e) => {
    console.error('街区细节加载失败', e)
    notify('街区细节未加载，仍可飞行')
    return undefined
  })
  progress(95)
  let travel = shore?.travel
  if (p.mode === 'fly' && !travel?.close)
    await scene.districts.prepare(stops[startIndex])
  const map = el<HTMLDialogElement>('#atlas'),
    help = el<HTMLDialogElement>('#guide')
  const screenGuide = el<HTMLDialogElement>('#screen-guide')
  const photoModal = el<HTMLDialogElement>('#print')
  const showDialog = () =>
    companions.modal.open ||
    explorer.modal.open ||
    map.open ||
    help.open ||
    screenGuide.open ||
    photoModal.open
  const panel = new Panel(p, atlas.chart.image, visit)
  const explorer = new Explorer(
    p,
    stops[startIndex].streets
      ? stops[startIndex]
      : stops.find((r) => r.streets)!,
    (place, r) => visit(stops.indexOf(r), place),
  )
  panel.townChart = explorer.chart
  let day = 0,
    t = 0,
    dirty = true,
    snap = false
  let scale = Math.min(1.6, window.devicePixelRatio, 2176 / game.clientWidth)
  let ceiling = scale
  const diagnostics = new URLSearchParams(location.search).has('stats')
  const monitor = document.createElement('output')
  if (diagnostics) {
    monitor.style.cssText =
      'position:absolute;bottom:2px;right:14px;padding:6px 10px;color:white;background:#162b3b9c;border-radius:6px;font:12px monospace'
    el('#hud').appendChild(monitor)
  }
  // Match the 100dvh element even while Safari is retracting its bars.
  // Reuse the adaptive render scale for a height-only change.
  let width = 0,
    height = 0
  const resize = () => {
    renderer.setPixelRatio(Math.min(scale, ceiling))
    renderer.setSize(width, height, false)
    cam.aspect = width / height
    cam.updateProjectionMatrix()
    dirty = true
  }
  const fitViewport = () => {
    if (handset.blocked) return
    const w = game.clientWidth,
      h = game.clientHeight
    if (!w || !h || (width === w && height === h)) return
    if (w !== width)
      scale = ceiling = Math.min(1.6, window.devicePixelRatio, 2176 / w)
    width = w
    height = h
    resize()
  }
  fitViewport()
  new ResizeObserver(fitViewport).observe(game)
  window.addEventListener('resize', fitViewport)
  window.addEventListener('pageshow', fitViewport)
  const companions = new Companions(
    p,
    scene.villages.group,
    () => {
      dirty = true
      if (p.following || p.flight?.target?.meet) panel.destination = undefined
      pauseButton()
    },
    () => travel,
  )
  panel.peers = companions.network.remote
  function pauseButton() {
    icon(
      el('#pause'),
      p.paused ? 'play' : 'pause',
      p.paused ? '继续漫游' : '暂停',
    )
  }
  function visit(i: number, place?: Place, approach = true) {
    if (travel) travel.cancel()
    if (!p.flyTo(i, place, approach)) return
    if (map.open) map.close()
    if (!place) explorer.reset()
    panel.destination = place
    void scene.districts.prepare(stops[i])
    pauseButton()
    dirty = true
  }
  function openMap() {
    panel.map()
    p.clear()
    map.showModal()
  }
  function view() {
    p.view = (p.view + 1) % portraitViews.length
    el('#perspective').textContent = portraitViews[p.view]
    dirty = true
  }
  function pause() {
    p.paused = !p.paused
    pauseButton()
    dirty = true
    notify(
      p.paused
        ? handset.landscape
          ? '已暂停 · 轻点播放键继续'
          : '已暂停  ·  按 P 继续'
        : '继续漫游',
    )
  }
  function cruise() {
    if (p.paused) {
      p.paused = false
      pauseButton()
    }
    if (
      travel &&
      (travel.close || travel.outside) &&
      !p.flight &&
      !p.following &&
      !p.cruise
    ) {
      travel.toggle()
      dirty = true
      return
    }
    if (travel?.transfer) {
      travel.cancel()
      dirty = true
      return
    }
    p.toggle()
    notify(p.cruise ? '自动巡航已开启' : '自由飞行  ·  拖动转向')
  }
  const modes = ['晴昼', '夕照', '暮蓝']
  el('#sun').onclick = () => {
    day = (day + 1) % 3
    scene.frame = 0
    icon(el('#sun'), ['sun', 'sunset', 'moon'][day], '切换光照 · ' + modes[day])
    notify(modes[day])
    dirty = true
  }
  el('#house-action').addEventListener('click', () => {
    dirty = true
    pauseButton()
    if (travel?.transfer) panel.destination = undefined
  })
  el('#view').onclick = view
  el('#pause').onclick = pause
  el('#auto').onclick = cruise
  el('#map').onclick = el('#openmap').onclick = openMap
  el('#shot').onclick = () => {
    snap = true
    dirty = true
  }
  el('#shortcut-guide').onclick = el('#help').onclick = () => {
    p.clear()
    help.showModal()
  }
  for (const dialog of [
    map,
    help,
    screenGuide,
    photoModal,
    explorer.modal,
    companions.modal,
  ]) {
    dialog.querySelector<HTMLElement>('[data-close]')!.onclick = () =>
      dialog.close()
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close()
    }
    dialog.onclose = () => {
      dirty = true
    }
  }
  screen.bind(
    (mode) =>
      icon(
        el('#expand'),
        mode === 'exit' ? 'shrink' : 'expand',
        mode === 'exit'
          ? '退出全屏'
          : mode === 'guide'
            ? '全屏说明'
            : '进入全屏',
      ),
    () => {
      releaseInput()
      screenGuide.showModal()
    },
    () => notify('当前浏览器不支持全屏'),
  )
  const more = el('#more')
  const actions = el('#actions')
  function showTools(open: boolean) {
    actions.hidden = !open
    more.setAttribute('aria-expanded', String(open))
  }
  more.onclick = () => showTools(actions.hidden)
  actions.onclick = (e) => {
    if ((e.target as Element).closest('button')) showTools(false)
  }
  document.addEventListener('pointerdown', (e) => {
    if (!actions.contains(e.target as Node) && !more.contains(e.target as Node))
      showTools(false)
  })
  const audio = new Soundscape()
  const presence = companions.network
  const keys: Record<string, () => void> = {
    KeyF: cruise,
    KeyP: pause,
    KeyM: openMap,
    KeyG: () => explorer.open(),
    KeyV: view,
    KeyR: () => visit(homeIndex, undefined, false),
    KeyH: () => {
      el('#game').classList.toggle('clean')
      if (el('#game').classList.contains('clean')) notify('按 H 恢复界面')
    },
    Slash: () => el('#help').click(),
  }
  document.addEventListener('keydown', (e) => {
    if (
      e.target instanceof HTMLInputElement &&
      e.target.type === 'range' &&
      (e.code.startsWith('Arrow') || e.code === 'Space')
    )
      return
    if (e.metaKey || e.ctrlKey || e.altKey || handset.blocked) return
    if (showDialog()) {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'radio')
        return
      if (e.code === 'KeyM' && map.open) map.close()
      if (e.code === 'KeyG' && explorer.modal.open) explorer.modal.close()
      return
    }
    if (!actions.hidden) {
      if (e.code === 'Escape') {
        showTools(false)
        more.focus()
        return
      }
      if (e.code !== 'Tab' && e.code !== 'Enter' && e.code !== 'Space')
        showTools(false)
    }
    if (e.code === 'Escape') {
      if (travel?.transfer) travel.cancel()
      if (p.flight || p.following) {
        p.manual()
        dirty = true
      }
      el('#game').classList.remove('clean')
      return
    }
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    if (shore?.key(e.code)) {
      dirty = true
      pauseButton()
      panel.destination = undefined
      return
    }
    if (e.code === 'KeyH' || e.code === 'KeyR') dirty = true
    if (keys[e.code]) {
      keys[e.code]()
      return
    }
    if (
      p.following &&
      /^(Arrow(Up|Down|Left|Right)|Key[WASDQEC]|Space|Shift(Left|Right))$/.test(
        e.code,
      )
    ) {
      p.manual()
      dirty = true
    }
    p.keys.add(e.code)
  })
  document.addEventListener('keyup', (e) => p.keys.delete(e.code))
  let drag = -1,
    moved = 0,
    lastX = 0,
    lastY = 0
  cv.onpointerdown = (e) => {
    if (drag >= 0 || handset.blocked) return
    moved = 0
    drag = e.pointerId
    cv.setPointerCapture(drag)
    lastX = e.clientX
    lastY = e.clientY
  }
  cv.onpointermove = (e) => {
    if (drag !== e.pointerId) return
    moved += Math.hypot(e.clientX - lastX, e.clientY - lastY)
    if (travel) travel.view(e.clientX - lastX, e.clientY - lastY)
    else p.look(e.clientX - lastX, e.clientY - lastY)
    if (p.paused) {
      p.yaw = p.heading
      p.pitch = p.tilt
      scene.frame = 0
    }
    dirty = true
    lastX = e.clientX
    lastY = e.clientY
  }
  cv.onpointerup = (e) => {
    if (
      drag !== e.pointerId ||
      moved > 6 ||
      p.paused ||
      !travel?.close ||
      !shore
    )
      return
    const b = cv.getBoundingClientRect()
    const pointer = new T.Vector2(
      ((e.clientX - b.left) / b.width) * 2 - 1,
      1 - ((e.clientY - b.top) / b.height) * 2,
    )
    shore.tapDoor(cam, pointer)
  }
  cv.onlostpointercapture = () => {
    drag = -1
  }
  cv.onwheel = (e) => {
    e.preventDefault()
    if (travel?.close) {
      travel.zoom = clamp(travel.zoom + e.deltaY * 0.034, -15, 22)
      dirty = true
    }
  }
  const stick = el('#stick')
  let stickId = -1,
    actionId = -1
  const lever = (e: PointerEvent) => {
    if (e.pointerId !== stickId || !stick.hasPointerCapture(e.pointerId)) return
    const r = stick.getBoundingClientRect(),
      d = r.width * 0.32
    const x = e.clientX - r.x - r.width * 0.5,
      y = e.clientY - r.y - r.height * 0.5
    const l = Math.max(Math.hypot(x, y), d)
    p.touch.turn = x / l
    p.touch.thrust = -y / l
    el('#stick div').style.transform =
      'translate(' + (d * x) / l + 'px,' + (d * y) / l + 'px)'
  }
  stick.onpointerdown = (e) => {
    if (stickId >= 0 || handset.blocked) return
    stickId = e.pointerId
    stick.setPointerCapture(e.pointerId)
    lever(e)
  }
  stick.onpointermove = lever
  stick.onlostpointercapture = (e) => {
    if (stickId !== e.pointerId) return
    stickId = -1
    p.touch.turn = p.touch.thrust = 0
    el('#stick div').style.transform = ''
  }
  for (const id of ['#rise', '#sink']) {
    const btn = el(id)
    btn.onpointerdown = (e) => {
      if (actionId >= 0 || handset.blocked) return
      actionId = e.pointerId
      btn.setPointerCapture(e.pointerId)
      p.touch.lift = id === '#rise' ? 1 : -1
    }
    btn.onlostpointercapture = (e) => {
      if (actionId !== e.pointerId) return
      actionId = -1
      p.touch.lift = 0
    }
  }
  function releaseInput() {
    for (const [surface, pointer] of [
      [cv, drag],
      [stick, stickId],
      [el('#rise'), actionId],
      [el('#sink'), actionId],
    ] as const) {
      if (pointer >= 0 && surface.hasPointerCapture(pointer))
        surface.releasePointerCapture(pointer)
    }
    drag = stickId = actionId = -1
    p.clear()
    el('#stick div').style.transform = ''
  }
  window.addEventListener('blur', releaseInput)
  function photo() {
    snap = false
    const link = el<HTMLAnchorElement>('#savepic')
    const frame = el<HTMLImageElement>('#snapshot')
    if (frame.src.startsWith('blob:')) URL.revokeObjectURL(frame.src)
    const location = stops[p.locality].name
    link.download = '云上大理-' + location + '-' + Date.now() + '.jpg'
    el('#caption').textContent =
      location + '  ·  ' + modes[day] + '  /  ' + cv.width + ' × ' + cv.height
    cv.toBlob(
      (blob) => {
        if (!blob) {
          notify('拍摄失败，请重试')
          return
        }
        link.href = frame.src = URL.createObjectURL(blob)
        p.clear()
        if (handset.blocked) photoPending = true
        else photoModal.showModal()
      },
      'image/jpeg',
      0.965,
    )
  }
  let photoPending = false
  let lastPeerDraw = 0
  let prev = performance.now(),
    frames = 0,
    seconds = 0,
    update = 0,
    first = true
  handset.subscribe(() => {
    releaseInput()
    prev = performance.now()
    if (handset.blocked) {
      presence.tick(p, prev * 0.001, true)
      return
    }
    fitViewport()
    if (photoPending) {
      photoPending = false
      photoModal.showModal()
    }
    dirty = true
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      releaseInput()
      presence.tick(p, performance.now() * 0.001, true)
    } else {
      prev = performance.now()
      dirty = true
    }
  })
  function loop(now: number) {
    const delta = (now - prev) * 0.001,
      dt = clamp(delta, 0.001, 0.06)
    prev = now
    const held = handset.blocked || showDialog() || p.paused || document.hidden
    audio.tick(p, held)
    presence.tick(p, now * 0.001, held)
    if (handset.blocked) {
      requestAnimationFrame(loop)
      return
    }
    if (
      !held ||
      dirty ||
      (presence.remote.size > 0 && !document.hidden && now - lastPeerDraw > 90)
    ) {
      lastPeerDraw = now
      if (!held) {
        const returning = p.returning
        const flight = p.flight
        const leader = p.following
        const track = leader && presence.remote.get(leader.id)
        travel = shore?.sync()
        if (travel) travel.step(dt, track)
        else p.step(dt, track)
        if (leader && !p.following && (!track || track.distant))
          notify('已离开同伴附近，恢复自由飞行')
        if (flight && !p.flight && !leader) {
          if (p.speed === 0 && flight.target?.meet) {
            companions.arrived(flight.target.meet, !!flight.target.retry)
          } else if (p.speed === 0 && flight.target)
            notify('已到达 · ' + flight.name)
          else if (!p.cruise) {
            explorer.reset()
            panel.destination = undefined
          }
        }

        t += dt
        if (!returning && p.returning) notify('已到飞行边界，正在回转')
        if (delta > 0 && delta < 1) {
          frames++
          seconds += delta
        }
        if (seconds >= 2.5) {
          const fps = frames / seconds
          if (diagnostics)
            monitor.textContent =
              fps.toFixed(1) +
              ' FPS  ·  ' +
              cv.width +
              ' × ' +
              cv.height +
              (shore?.stats ?? '')
          const next =
            fps < 38
              ? Math.max(0.72, scale * 0.86)
              : fps > 57
                ? Math.min(ceiling, scale * 1.08)
                : scale
          if (Math.abs(next - scale) > 0.02) {
            scale = next
            resize()
          }
          frames = seconds = 0
        }
      }
      const yaw = p.yaw,
        pitch = p.pitch,
        roll = -p.roll * 0.54
      cam.near = 4
      cam.fov = mix(50, 64, clamp(1.25 - cam.aspect, 0, 1)) + p.rush * 9
      cam.updateProjectionMatrix()
      cam.position.set(p.x, p.y, p.z)
      cam.rotation.set(pitch, -yaw, roll, 'YXZ')
      cam.updateMatrixWorld()
      shore?.setCamera(cam)
      flock.tick(t, cam.position, yaw, p.speed, day)
      companions.tick(now, dt, cam, shore?.occluded)
      if (shore) shore.player(spirit, held ? 0 : dt)
      else spirit.update(held ? 0 : dt, p)
      scene.light(t, day)
      const landscape = () =>
        scene.draw(renderer, cam, t, day, yaw, pitch, roll)
      if (
        !shore?.render(
          held ? 0 : dt,
          companions,
          day,
          scene.villages.group,
          landscape,
        )
      )
        landscape()
      spirit.overlay(
        renderer,
        cam,
        day,
        p,
        travel && (travel.close || travel.outside)
          ? travel.clearance
          : Infinity,
      )
      if (snap) photo()
      if (!el('#game').classList.contains('clean')) {
        const nearby = regionAt(p.x, p.z)
        if (!explorer.modal.open && !p.flight && nearby) explorer.use(nearby)
        panel.townChart =
          nearby === explorer.region ? explorer.chart : undefined
        const streetView =
          travel && (travel.close || travel.outside) && travel.clearance < 32
        el('#points').classList.toggle('street-view', !!streetView)
        if (!streetView) {
          panel.beacons(cam, companions.labels)
          explorer.pinsAt(cam, companions.labels)
        }
        if (dirty || now - update > 80) {
          panel.stats()
          const within = nearby?.streets && p.y - p.ground < 710
          el('#town-credit').hidden = !within
          if (within) {
            const { name, distance } = closestStreet(nearby.streets!, p.x, p.z)
            if (name)
              el('#area-en').textContent =
                name + (distance < 12 ? '上空' : '附近')
          }
          shore?.hud()
          el('#perspective').textContent = portraitViews[p.view]
          el('#view').title = portraitViews[p.view] + ' · 切换视角 (V)'
          update = now
        }
      }
      dirty = false
      if (first) {
        first = false
        arrive()
      }
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
run().catch((e) => {
  console.error(e)
  launchError(e)
})
