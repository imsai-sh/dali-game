import { el, icon, notify } from './panel'
import { clamp, mix } from './land'
import type { Pilot } from './pilot'

const key = 'skybound-sound-v1'
const stems = ['street', 'water', 'garden', 'ripples']
export class Soundscape {
  private audio?: AudioContext
  private levels: GainNode[] = []
  private current = [-1, -1, -1, -1]
  private prefs = { music: 56, ambient: 24, song: 0 }
  private active = false
  constructor() {
    const panel = el('#mixer')
    const button = el('#sound')
    try {
      const settings = JSON.parse(localStorage.getItem(key) || 'null')
      if (
        settings &&
        [settings.music, settings.ambient].every(
          (n) => Number.isFinite(n) && n >= 0 && n <= 100,
        ) &&
        [0, 1].includes(settings.song)
      )
        this.prefs = settings
    } catch {}
    const menu = (open: boolean) => {
      panel.hidden = !open
      button.setAttribute('aria-expanded', String(open))
    }
    button.onclick = () => {
      if (panel.hidden && !this.active) this.play(true)
      menu(panel.hidden)
    }
    document.addEventListener('pointerdown', (e) => {
      if (
        !panel.contains(e.target as Node) &&
        !button.contains(e.target as Node)
      )
        menu(false)
    })
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') menu(false)
    })
    el('#audio-close').onclick = () => menu(false)
    el('#audio-on').onclick = () => this.play(!this.active)
    document.querySelectorAll<HTMLElement>('[data-song]').forEach((b, i) => {
      b.onclick = () => {
        this.prefs.song = i
        if (!this.prefs.music) this.prefs.music = 50
        this.play(true)
        this.save()
      }
    })
    for (const k of ['music', 'ambient'] as const) {
      const input = el<HTMLInputElement>('#' + k)
      input.oninput = () => {
        this.prefs[k] = Number(input.value)
        if (!this.active) this.play(true)
        this.sync()
        this.save()
      }
    }
    this.sync()
    document.addEventListener('visibilitychange', () => {
      if (!this.audio) return
      if (document.hidden) this.audio.suspend()
      else if (this.active) this.audio.resume().catch(() => this.play(false))
    })
  }
  private save() {
    try {
      localStorage.setItem(key, JSON.stringify(this.prefs))
    } catch {}
  }
  private sync() {
    for (const k of ['music', 'ambient'] as const) {
      el<HTMLInputElement>('#' + k).value = String(this.prefs[k])
      el('#' + k + '-vol').textContent = this.prefs[k] + '%'
    }
    document
      .querySelectorAll<HTMLElement>('[data-song]')
      .forEach((b, i) =>
        b.setAttribute('aria-pressed', String(i === this.prefs.song)),
      )
    icon(
      el('#sound'),
      this.active ? 'music' : 'mute',
      this.active ? '声音设置' : '开启音乐与环境音',
    )
    el('#sound').setAttribute('aria-pressed', String(this.active))
    el('#audio-on').textContent = this.active ? '全部静音' : '开启声音'
  }
  private async load(a: AudioContext) {
    const base = import.meta.env.BASE_URL + 'sound/'
    const jobs = stems.map(async (file, i) => {
      const gain = a.createGain()
      gain.gain.value = 0
      gain.connect(a.destination)
      this.levels[i] = gain
      const res = await fetch(base + file + '.mp3')
      if (!res.ok) throw Error(file)
      const source = a.createBufferSource()
      source.buffer = await a.decodeAudioData(await res.arrayBuffer())
      source.loop = true
      source.connect(gain)
      source.start()
    })
    await Promise.all(jobs)
  }
  private play(value: boolean) {
    this.active = value
    this.sync()
    if (!value) {
      this.audio?.suspend()
      return
    }
    try {
      if (!this.audio) {
        const a = (this.audio = new AudioContext())
        this.load(a).catch(() => {
          if (this.audio !== a) return
          a.close()
          this.audio = undefined
          this.current.fill(-1)
          this.play(false)
          notify('声音加载失败，请重试')
        })
      }
      this.audio.resume().catch(() => this.play(false))
    } catch {
      this.play(false)
      notify('浏览器当前无法播放声音')
    }
  }
  tick(p: Pilot, held: boolean) {
    if (!this.audio || !this.active) return
    const lake = clamp(1 - p.ground / 20, 0, 1)
    const high = clamp((p.y - p.ground - 85) / 1200, 0, 1)
    const music = this.prefs.music * 0.008
    // High above the lake the shore recedes. Only a little broadband air
    // remains at speed. Avoid resonant, pitched low-frequency wind.
    const ambience = this.prefs.ambient * 0.007 * (held ? 0.52 : 1)
    const gain = [
      this.prefs.song === 0 ? music : 0,
      this.prefs.song === 1 ? music : 0,
      ambience * (1 - lake) * (1 - 0.96 * high),
      ambience *
        (lake * mix(1, 0.17, high) + 0.05 + clamp(p.speed / 550, 0, 0.19)),
    ]
    this.levels.forEach((level, i) => {
      if (Math.abs(this.current[i] - gain[i]) < 0.0006) return
      this.current[i] = gain[i]
      level.gain.setTargetAtTime(
        gain[i],
        this.audio!.currentTime,
        i < 2 ? 0.27 : 0.51,
      )
    })
  }
}
