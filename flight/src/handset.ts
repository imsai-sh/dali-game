// Use the actual viewport (including split view) and touch capability.
// Rotating a narrow desktop window must not suspend keyboard play.
export function handsetLayout(width: number, height: number, touch: boolean) {
  if (!touch || Math.min(width, height) > 600) return 'regular'
  return height > width ? 'portrait' : 'landscape'
}

export function watchHandset(game: HTMLElement, rotate: HTMLDialogElement) {
  const touch = matchMedia('(any-pointer: coarse)')
  const fine = matchMedia('(any-pointer: fine)')
  const house = game.querySelector<HTMLElement>('#house-action')!
  const dock = game.querySelector<HTMLElement>('#mode')!
  const climb = game.querySelector<HTMLElement>('#climb')!
  const mapPane = game.querySelector<HTMLElement>('#map-pane')!
  const place = game.querySelector<HTMLElement>('#place')!
  const actions = place.querySelector<HTMLElement>('.actions')!
  let current: ReturnType<typeof handsetLayout> | undefined
  let onChange = () => {}
  const update = () => {
    // Touchscreen laptops can also have a mouse or trackpad.
    const touchOnly =
      !fine.matches && (touch.matches || navigator.maxTouchPoints > 0)
    game.classList.toggle('keyboard', !touchOnly)
    const next = handsetLayout(innerWidth, innerHeight, touchOnly)
    if (next === current) return
    current = next
    const wide = next === 'landscape'
    game.classList.toggle('phone-wide', wide)
    // Move the original control so the door action, focus and label stay
    // connected to the same travel state, with no duplicate tap handler.
    if (wide) climb.prepend(house)
    else if (house.parentElement !== dock) dock.prepend(house)
    // Keep the selected destination reachable without scrolling past the list.
    const actionPane = wide ? mapPane : place
    if (actions.parentElement !== actionPane) actionPane.append(actions)
    if (next === 'portrait') {
      if (!rotate.open) rotate.showModal()
    } else if (rotate.open) rotate.close()
    onChange()
  }
  rotate.oncancel = (e) => e.preventDefault()
  update()
  window.addEventListener('resize', update)
  window.addEventListener('pageshow', update)
  touch.addEventListener('change', update)
  fine.addEventListener('change', update)
  return {
    get landscape() {
      return current === 'landscape'
    },
    get blocked() {
      return current === 'portrait'
    },
    subscribe(fn: () => void) {
      onChange = fn
    },
  }
}

// iOS reports navigator.standalone when launched from the Home Screen.
// A native fullscreen session must keep its exit control, including when
// the browser also starts matching (display-mode: fullscreen).
export function screenAction(
  active: boolean,
  installed: boolean,
  supported: boolean,
  ios: boolean,
) {
  if (active) return 'exit'
  if (installed) return 'hide'
  if (supported) return 'enter'
  return ios ? 'guide' : 'hide'
}

export function screenControls(game: HTMLElement) {
  const standalone = matchMedia('(display-mode: standalone)')
  const fullscreen = matchMedia('(display-mode: fullscreen)')
  const apple = navigator as Navigator & { standalone?: boolean }
  const ios =
    typeof apple.standalone === 'boolean' ||
    /iPhone|iPod|iPad/.test(navigator.userAgent)
  const action = () =>
    screenAction(
      !!document.fullscreenElement,
      !!apple.standalone || standalone.matches || fullscreen.matches,
      !!document.fullscreenEnabled &&
        typeof game.requestFullscreen === 'function',
      ios,
    )
  const button = game.querySelector<HTMLButtonElement>('#expand')!
  const update = () => {
    const mode = action()
    game.classList.toggle('ios-guide', mode === 'guide')
    button.hidden = mode === 'hide'
    if (mode === 'guide') {
      button.setAttribute('aria-haspopup', 'dialog')
      button.setAttribute('aria-controls', 'screen-guide')
    } else {
      button.removeAttribute('aria-haspopup')
      button.removeAttribute('aria-controls')
    }
    return mode
  }
  update()
  return {
    bind(
      render: (mode: ReturnType<typeof screenAction>) => void,
      showGuide: () => void,
      unavailable: () => void,
    ) {
      const sync = () => render(update())
      sync()
      document.addEventListener('fullscreenchange', sync)
      window.addEventListener('pageshow', sync)
      standalone.addEventListener('change', sync)
      fullscreen.addEventListener('change', sync)
      button.onclick = async () => {
        const mode = action()
        if (mode === 'guide') return showGuide()
        try {
          if (mode === 'exit') await document.exitFullscreen()
          if (mode === 'enter') await game.requestFullscreen()
        } catch {
          if (ios && mode === 'enter') showGuide()
          else unavailable()
        }
      }
    },
  }
}
