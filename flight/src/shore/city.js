// The town pack stays in projected metres. Only the street layer uses the
// avenue's local frame. Priority: survey, public ways, then inferred plots.
import { bridgeAxes } from './landscape'
import { placeSeed } from './style'
import { stream } from './route'
import { frontageStyle } from './inn'

export function cityLots(
  route,
  district,
  intersects,
  { xy, inside, lanes, houses, models },
) {
  const { region, config: q, bend, min, max } = route
  const { city } = q
  const { frontage: row = {}, planting } = q.detail ?? {}
  const pavilions = district.pavilions
    .map(([e, n, w, d, deg]) => {
      const [x, s] = route.local(e, n)
      return { x, s, w, d, a: (deg * Math.PI) / 180 + q.rotation }
    })
    .filter((p) => inside(p.x, p.s))
  const bridges = district.bridges.map((ring) => ring.map(xy))
  const decks = bridges.map(bridgeAxes)
  const onBridge = (x, s, edge = 1) =>
    decks.some((deck) => deck.contains(x, s, edge))
  const piers = district.docks
    .map((path) => path.map(xy))
    .filter((path) => path.some(([x, s]) => inside(x, s)))
  const trail = city.setting === 'marsh' || city.setting === 'summit'
  const gates = district.gates
    .map(([id, e, n, d, l, deg]) => {
      const [x, s] = route.local(e, n),
        a = (deg * Math.PI) / 180 + q.rotation + Math.PI
      const tower = !!region.towers?.includes(id)
      return {
        id,
        x,
        s,
        a,
        d,
        l,
        tower,
        name: region.streets.places[id]?.[0] ?? city.plaques[id],
        plaque: city.plaques[id],
        opening: Math.min(4.2, d * 0.21),
        deck: tower ? 7.5 : 8.3,
      }
    })
    .filter((g) => inside(g.x, g.s))
  const walls = district.walls.map(([points, area]) => ({
    path: points.map(xy),
    area,
  }))
  const homes = [],
    plans = [],
    shops = [],
    copse = []
  const gateGap = (x, s, r) =>
    gates.some((g) => {
      const dx = x - g.x,
        ds = s - g.s,
        c = Math.cos(g.a),
        k = Math.sin(g.a)
      return (
        Math.abs(c * dx - k * ds) < g.d / 2 + r &&
        Math.abs(k * dx + c * ds) < g.l / 2 + r
      )
    })
  for (const house of houses) {
    const { id, x, s, d, l } = house
    if (house.outline) {
      // A gate POI can also have an independently mapped footprint. One
      // shared structure keeps the surveyed base and the passage in sync.
      const gateId = city.gatePlans?.[id]
      const gate = gateId && gates.find((g) => g.id === gateId)
      if (gate) {
        Object.assign(gate, { x, s, d, l, a: house.a + Math.PI, plan: id })
        continue
      }
      plans.push(house)
      continue
    }
    const radius = Math.hypot(d, l) / 2
    if (
      onBridge(x, s, radius) ||
      route.wet(x, s) ||
      route.wet(x - d / 2, s) ||
      route.wet(x + d / 2, s) ||
      route.wet(x, s - l / 2) ||
      route.wet(x, s + l / 2) ||
      pavilions.some((p) => Math.hypot(p.x - x, p.s - s) < radius + p.w * 0.7)
    )
      continue
    if (
      (s > min - 10 &&
        s < max + 10 &&
        Math.abs(x - bend(s)) < city.width / 2 + 9 + radius) ||
      gateGap(x, s, radius)
    )
      continue
    homes.push(house)
  }
  // Clip candidate bays against the measured facades and side-street
  // approaches. Both sides use the same opening and collider definition.
  const fixed = [...plans, ...models].map(({ outline: p }) => ({
    p,
    b: Math.min(...p.map((v) => v[1])),
    t: Math.max(...p.map((v) => v[1])),
  }))
  const crossings = [],
    junctions = []
  for (const { path, w, main, name, area } of lanes) {
    if (main) continue
    for (let i = 1; i < path.length; i++) {
      const [x, s] = path[i - 1],
        [z, t] = path[i],
        r = w / 2 + 0.46
      if (Math.min(s, t) > max + 25 || Math.max(s, t) < min - 25) continue
      const len = Math.hypot(x - z, s - t)
      if (len < 0.01) continue
      const p = x - bend(s),
        q = z - bend(t)
      if (
        !area &&
        name &&
        name !== city.avenue &&
        p !== q &&
        p * q <= 0 &&
        Math.abs(x - z) > Math.abs(s - t)
      ) {
        const at = s + ((t - s) * p) / (p - q)
        if (
          at > min &&
          at < max &&
          !junctions.some((j) => Math.abs(j.s - at) < 5)
        ) {
          const curb = city.width / 2 - 0.34
          const offset = at + (curb * (t - s)) / (z - x) + w / 2 + 0.19
          const sx = route.road(offset, curb)
          if (!gateGap(sx, offset, 2))
            junctions.push({ name, x: sx, s: offset })
        }
      }
      const dx = ((t - s) * r) / len,
        ds = ((x - z) * r) / len
      crossings.push({
        b: Math.min(s, t) - r,
        t: Math.max(s, t) + r,
        p: [
          [x + dx, s + ds],
          [x - dx, s - ds],
          [z - dx, t - ds],
          [z + dx, t + ds],
        ],
      })
    }
  }
  const reserved = [...fixed, ...crossings]
  const clear = (x, s, side, skew, w, d) =>
    !reserved.some(
      ({ b, t, p }) =>
        b < s + w / 2 + 0.15 &&
        t > s - w / 2 - 0.15 &&
        intersects(
          p.map(([u, v]) => [side * (u - x + skew * (v - s)), v - s]),
          d + 0.18,
          w / 2 + 0.15,
        ),
    )
  for (const side of city.sides ?? [-1, 1]) {
    let cursor = min + 1
    while (cursor < max - 8) {
      const width = stream(placeSeed(route, 'bay', side, cursor))(
        ...(row.width ?? [7.6, 10.8]),
      )
      const s = cursor + width / 2
      cursor += width + 0.33
      const seed = placeSeed(
        route,
        'shop',
        bend(s) + (side * city.width) / 2,
        s,
      )
      const r = stream(seed)
      const x = route.road(
        s,
        side * (city.width / 2 + r(...(row.setback ?? [0.56, 1.24]))),
      )
      const skew = -Math.tan(route.yaw(s))
      if (gateGap(x, s, width / 2 + 2) || Math.abs(skew) > 0.44) continue
      const depth = [8.7, 6.6, 4.8, 3.7].find((d) =>
        clear(x, s, side, skew, width, d),
      )
      if (
        !depth ||
        onBridge(x, s, width) ||
        [0, depth].some((d) =>
          [-0.5, 0, 0.5].some((k) =>
            route.wet(x + side * d - skew * width * k, s + width * k),
          ),
        ) ||
        pavilions.some((p) => Math.hypot(p.x - x, p.s - s) < width / 2 + p.w)
      )
        continue
      const i = Math.floor(r(0, q.signs.length))
      const floors = r() > 1 - (row.thirdFloor ?? 0.26) ? 3 : 2
      const facade = frontageStyle(q, seed, depth, width, floors, r)
      shops.push({
        x,
        s,
        i,
        width,
        depth,
        skew,
        side,
        seed,
        floors,
        h: 3.75 + 3.09 * (floors - 1),
        label: q.shopNames?.[i] ?? q.signs[i],
        yard: false,
        arcade: depth < 5,
        facade,
      })
    }
  }
  for (const [e, n, , h, k] of district.trees) {
    const [x, s] = route.local(e, n)
    if (
      !inside(x, s) ||
      onBridge(x, s, 2) ||
      route.wet(x, s) ||
      Math.abs(x - bend(s)) < (trail ? 5 : 19) ||
      gateGap(x, s, 2) ||
      (Math.abs(x - bend(s)) > 140 && k % 2)
    )
      continue
    copse.push({
      x,
      s,
      h: Math.min(h, 10),
      type: k % 29 === 0,
      seed: placeSeed(route, 'tree', x, s),
    })
  }
  const streetTrees = []
  if (city.setting !== 'summit')
    for (const side of [-1, 1]) {
      const r = stream(q.seed + side * 6329)
      for (
        let s = min + r(5, 13);
        s < max;
        s += r(...(planting?.spacing ?? [14, 27]))
      ) {
        if (shops.some((b) => b.side === side && Math.abs(b.s - s) < 2))
          continue
        const x = route.road(
          s,
          side * (city.width / 2 + (trail ? r(1.2, 4.4) : -0.95)),
        )
        if (
          onBridge(x, s, 2) ||
          route.wet(x, s) ||
          junctions.some((j) => Math.hypot(j.s - s, j.x - x) < 2.2) ||
          gateGap(x, s, 6) ||
          !clear(x, s, side, 0, 2.5, 1)
        )
          continue
        streetTrees.push({
          x,
          s,
          h: r(5.25, 8.3),
          street: true,
          canopy: 2.4,
          seed: placeSeed(route, 'avenue', x, s),
          type: r() < (planting?.flowering ?? 0.137),
        })
      }
    }
  return {
    homes,
    plans,
    shops,
    lanes,
    copse,
    gates,
    walls,
    junctions,
    streetTrees,
    pleins: [],
    fields: [],
    ponds: [],
    piers,
    bridges,
    pavilions,
    onBridge,
  }
}
