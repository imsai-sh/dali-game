const screen = document.querySelector<HTMLElement>('#loading')!
const track = screen.querySelector<HTMLElement>('#trail')!
const fill = track.querySelector('i')!
const caption = screen.querySelector('p')!
const percent = screen.querySelector('output')!

export function progress(n: number) {
  const text = n + '%'
  fill.style.width = percent.value = text
  track.setAttribute('aria-valuenow', String(n))
  caption.textContent =
    n < 38
      ? '小洱在系围巾…'
      : n < 72
        ? '正在展开地图…'
        : n < 95
          ? '跟着风去洱海…'
          : '出发啦！'
}
export function arrive() {
  progress(100)
  // Wait only for the final plane movement, never for a second start click.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  window.setTimeout(
    () => {
      screen.classList.add('done')
      window.setTimeout(() => screen.remove(), still ? 0 : 480)
    },
    still ? 0 : 290,
  )
}
export function launchError(error: unknown) {
  screen.classList.add('failed')
  caption.textContent = String(error).includes('WebGL')
    ? '请启用硬件加速和 WebGL 2'
    : '刚才没能载入场景'
  const retry = screen.querySelector('button')!
  retry.hidden = false
  retry.onclick = () => location.reload()
}
