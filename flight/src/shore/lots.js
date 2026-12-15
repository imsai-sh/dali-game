import { cityLots } from './city'
import { placeSeed } from './style'
import { prepareHomes } from './residences'
import { stream } from './route'
import { frontageStyle } from './inn'

// Project once. The two shoreline / urban layout policies only decide which
// lots fit. Rendering, room design, seeds and collision use the same records.
export function lots(route, district) {
  const { region, config: q, shore } = route,
    city = q.city
  const xy = ([a, b]) => route.local(a, b)
  const close = city
    ? (x, s) => route.margin(x, s) > -44
    : (x, s) =>
        s >= route.district.first &&
        s <= route.district.last &&
        x < route.district.inland &&
        x > shore(s) - 12
  const models = route.landmarks
  const main = new Set([q.way, ...(city?.links ?? [])])
  const lanes = []
  for (const [id, name, points, w, , area] of region.streets.roads) {
    if (!city && (main.has(id) || id === q.waterfront?.source.plaza)) continue
    const path = points.map(xy)
    const append = (part, primary) => {
      if (part.length > 1 && part.some(([x, s]) => close(x, s)))
        lanes.push({ id, name, path: part, w, area, main: primary })
    }
    if (city && id === q.way) {
      append(path.slice(0, q.first + 1), false)
      append(path.slice(q.first, q.last + 1), true)
      append(path.slice(q.last), false)
    } else append(path, main.has(id))
  }
  const houses = []
  for (const [i, [e, n, d, l, deg, h]] of district.houses.entries()) {
    const [x, s] = route.local(e, n)
    // town.bin pairs the first N houses and outlines by index.
    const plan = district.plans[i],
      id = plan?.[0]
    if ((city || !plan) && !close(x, s)) continue
    if (plan && models.some((m) => m.m.replaces === id)) continue
    if (!plan && models.some((m) => m.inside(x, s, Math.hypot(d, l) / 2)))
      continue
    const house = {
      x,
      s,
      d,
      l,
      h,
      a: (deg * Math.PI) / 180 + q.rotation,
      seed: placeSeed(route, 'house', x, s, id),
    }
    if (plan) Object.assign(house, { id, outline: plan[1].map(xy) })
    if (
      q.architecture === 'lakeside' &&
      (city?.setting ||
        (s >= route.min && s <= route.max && Math.abs(x - route.bend(s)) < 85))
    )
      house.lakeside = true
    const override = q.detail?.overrides?.[id]
    house.finish = override
      ? { ...q.detail.finishes, ...override }
      : q.detail?.finishes
    houses.push(house)
  }
  const input = { xy, inside: close, lanes, houses, models }
  const layout = city
    ? cityLots(route, district, intersects, input)
    : waterfrontLots(route, district, input)
  const { shops, homes, plans, copse, gates = [], streetTrees = [] } = layout
  const plots = shops.map((b) => ({
    x: b.x + (b.side ?? 1) * (b.yard ? 9 : b.depth / 2),
    s: b.s,
    d: b.yard ? 18 : b.depth,
    l: b.width,
    a: 0,
  }))
  for (let i = copse.length - 1; i >= 0; i--) {
    const t = copse[i]
    if (models.some((m) => m.inside(t.x, t.s, 1))) copse.splice(i, 1)
    else t.seed ??= placeSeed(route, 'tree', t.x, t.s)
  }
  prepareHomes(
    homes,
    lanes,
    [...plans, ...gates, ...plots, ...models],
    copse,
    q.homeNames ?? ['民居'],
  )
  copse.push(...streetTrees)
  delete layout.streetTrees
  return layout
}

function waterfrontLots(
  route,
  district,
  { xy, inside: close, lanes, houses: localHouses, models },
) {
  const { region, config, bend, shore, min, max } = route,
    r = stream(config.seed)
  const homes = [],
    copse = [],
    pleins = [],
    fields = [],
    ponds = [],
    plans = [],
    shops = [],
    openings = []
  for (const { path, w } of lanes)
    for (const [x, s] of path)
      if (Math.abs(x - bend(s)) < 3.3) openings.push([s, w])
  const piers = region.streets.docks.map((p) => p.map(xy))
  for (const house of localHouses) {
    const { x, s, d, l, outline } = house
    if (outline) {
      plans.push(house)
      continue
    }
    if (!close(x, s) || x < bend(s) + 24 + Math.max(d, l) * 0.45) continue
    homes.push(house)
  }
  const fixed = [...plans, ...models]
  const measured = fixed.map(({ outline: p }) => [
    Math.min(...p.map((v) => v[0])),
    Math.max(...p.map((v) => v[0])),
    Math.min(...p.map((v) => v[1])),
    Math.max(...p.map((v) => v[1])),
  ])
  function frontage(i, s, width) {
    const baseline = route.road(s, 6.52),
      skew = -Math.tan(route.yaw(s))
    // Project measured road segments into the facade frame and reserve
    // their full width over the lot, even when both endpoints lie outside it.
    const strips = []
    for (const { path, w } of lanes)
      for (let j = 1; j < path.length; j++) {
        const [a, b] = path[j - 1],
          [c, d] = path[j]
        const end = width / 2 + w / 2 + 0.14
        if (
          Math.max(b, d) < s - end ||
          Math.min(b, d) > s + end ||
          Math.min(a, c) > baseline + 36 + w ||
          Math.max(a, c) < baseline - 6 - w
        )
          continue
        const lo =
          d === b
            ? 0
            : Math.max(
                0,
                Math.min((s - end - b) / (d - b), (s + end - b) / (d - b)),
              )
        const hi =
          d === b
            ? 1
            : Math.min(
                1,
                Math.max((s - end - b) / (d - b), (s + end - b) / (d - b)),
              )
        const at = (t) => a + (c - a) * t + skew * (b - s + (d - b) * t)
        const margin = w * 0.5 * Math.hypot(1, skew) + 0.19
        strips.push([
          Math.min(at(lo), at(hi)) - margin,
          Math.max(at(lo), at(hi)) + margin,
        ])
      }
    // Where a back lane runs parallel to the shore, fit shallow
    // pass-through shops between the two roads, with breaks at junctions.
    const arcade = strips.some(
      ([a, b]) => a < baseline + 6.3 && b > baseline - 0.36,
    )
    if (
      arcade &&
      strips.some(([a, b]) => b - a > 12 && a < baseline + 7 && b > baseline)
    )
      return
    const x = arcade ? route.road(s, 5.68) : baseline
    const floors = arcade ? 2 : [3, 3, 2, 3, 2, 4, 3][i % 7],
      h = 3.75 + 3.09 * (floors - 1)
    // A global bounding box would reject habitable narrow strips where a
    // diagonal shop sits parallel to a measured wall. Clip in facade space.
    const near = measured.flatMap(([a, b, c, d], j) =>
      a < x + 26 && b > x - 8 && c < s + width / 2 && d > s - width / 2
        ? [fixed[j].outline]
        : [],
    )
    const blocked = (depth) =>
      strips.some(([a, b]) => b > x - 0.36 && a < x + depth) ||
      near.some((outline) => {
        const t = width / 2 + 0.04
        const ring = outline.map(([a, b]) => [a - x + skew * (b - s), b - s])
        return intersects(ring, depth + 0.06, t)
      })
    const depth = (
      arcade ? [5.6, 4.5, 3.5, 3.05, 2.68, 2.35, 2.08] : [8.7, 7.5, 6.2]
    ).find((d) => !blocked(d))
    if (
      Math.abs(skew) > 0.64 ||
      Math.max(route.width(s - width / 2), route.width(s + width / 2)) > 1.14 ||
      !depth ||
      openings.some(([a, w]) => Math.abs(a - s) < width / 2 + w / 2 + 0.4)
    )
      return
    // Leave occasional open gardens outside the shopping street.
    if (Math.abs(s) > 147 && r() < 0.24) return
    const yard = depth === 8.7 && !blocked(19)
    // Keep the original layout stream independent of appearance.
    r()
    if (route.survey?.inPark(x + depth / 2, s)) {
      // Consume the same design draws. A park edit must not reshuffle
      // addresses or appearances elsewhere along the road.
      if (yard) {
        r()
        r()
      }
      return
    }
    const seed = placeSeed(route, 'shop', x, s)
    shops.push({
      yard,
      arcade,
      i,
      x,
      s,
      skew,
      h,
      width,
      depth,
      floors,
      seed,
      facade:
        config.architecture === 'lakeside'
          ? frontageStyle(config, seed, depth, width, floors)
          : undefined,
      label: config.signs[i % config.signs.length],
    })
    if (yard) {
      pleins.push({ x: x + 8.78, s, skew, w: width, depth: 9.4 })
      copse.push({
        x: x + 12.1,
        s: s + width * 0.29,
        h: r(3.9, 6.8),
        type: r() < 0.22,
      })
    }
  }
  for (const dir of [1, -1]) {
    let t = dir > 0 ? 3 : 2.6
    for (let i = 0; t >= min && t <= max; i++) {
      const width = [9.2, 10.1, 9.8, 10.4, 9.4, 10.6][i % 6]
      frontage(
        (i + (dir < 0 ? 12 : 0)) % config.signs.length,
        t + (dir * width) / 2,
        width,
      )
      t += dir * (width + 0.26)
    }
  }
  for (const [a, b, , h, k] of district.trees) {
    const [x, s] = route.local(a, b)
    if (
      close(x, s) &&
      x > shore(s) + 1.8 &&
      (x > bend(s) + 21 || x < bend(s) - 8) &&
      (k % 3 === 0 || Math.abs(x - bend(s)) < 90)
    )
      copse.push({ x, s, h: Math.min(h, 11), type: k % 29 === 0 })
  }
  for (let s = min - 160; s < max + 300; s += r(6, 15)) {
    const gap = route.road(s, -5) - shore(s) + 5
    if (gap > 11)
      copse.push({
        x: shore(s) + r(1, gap - 7),
        s,
        h: r(2, 6),
        type: r() < 0.13,
      })
  }
  for (const path of region.streets.terraces ?? []) {
    const pts = path.map(xy)
    if (pts.length < 3) continue
    const [x, s] = pts[0]
    if (close(x, s) && x > 100)
      fields.push({ x, s, w: 16, l: 20, a: 0, flavour: r() })
  }
  // Long range farmland is illustrative and only fills the edge of the pack.
  for (let s = min - 330; s < max + 360; s += 42)
    for (let x = 650; x < 1420; x += 73)
      fields.push({ x, s, w: 72, l: 40, a: r(-0.05, 0.05), flavour: r() })
  if (route.survey) {
    // The park normally contains small footpaths and trees. Preserve
    // mapped buildings and keep inferred housing outside the public area.
    for (let i = homes.length - 1; i >= 0; i--) {
      const h = homes[i]
      if (route.survey.inPark(h.x, h.s)) homes.splice(i, 1)
    }
    const park = stream(
      placeSeed(route, 'park', 0, 0, config.waterfront.source.park),
    )
    for (let k = 0; k < 460; k++) {
      const s = park(
        config.waterfront.source.range[0],
        config.waterfront.source.range[1],
      )
      const x = park(shore(s) + 1.45, bend(s) + 42)
      if (
        !route.survey.inPark(x, s) ||
        Math.abs(x - bend(s)) < 9 * route.width(s) ||
        measured.some(
          ([lo, hi, l, h]) =>
            x > lo - 3 && x < hi + 3 && s > l - 3 && s < h + 3,
        ) ||
        lanes.some(({ path, w }) =>
          path.slice(1).some(([b, t], k) => {
            const [a, u] = path[k],
              dx = b - a,
              ds = t - u
            const h = Math.min(
              1,
              Math.max(
                0,
                ((x - a) * dx + (s - u) * ds) / (dx * dx + ds * ds || 1),
              ),
            )
            return Math.hypot(x - a - dx * h, s - u - ds * h) < 2 + w / 2
          }),
        ) ||
        copse.some((t) => (t.x - x) ** 2 + (t.s - s) ** 2 < 23)
      )
        continue
      copse.push({ x, s, h: park(4.4, 10.5), type: park() < 0.066 })
    }
    // A mapped tree takes priority over painted fillers. Keep the plaza and pier approaches open.
    const survey = route.survey
    for (let i = copse.length - 1; i >= 0; i--) {
      const { x, s } = copse[i]
      if (
        survey.inPlaza(x, s) ||
        survey.trees.some((t) => Math.hypot(x - t.x, s - t.s) < 4) ||
        (x < route.bend(s) - 5.2 &&
          Math.hypot(x - survey.lookout[0], s - survey.lookout[1]) < 16) ||
        piers.some((path) =>
          path.slice(1).some(([b, t], k) => {
            const [a, u] = path[k],
              dx = b - a,
              ds = t - u
            const h = Math.min(
              1,
              Math.max(
                0,
                ((x - a) * dx + (s - u) * ds) / (dx * dx + ds * ds || 1),
              ),
            )
            return Math.hypot(x - a - dx * h, s - u - ds * h) < 3.1
          }),
        )
      )
        copse.splice(i, 1)
    }
  }
  return { homes, copse, pleins, lanes, fields, ponds, plans, shops, piers }
}

// Sutherland–Hodgman clipping against the potential building envelope.
function intersects(poly, depth, half) {
  for (const [axis, sign, d] of [
    [0, -1, 1.3],
    [0, 1, depth],
    [1, 1, half],
    [1, -1, half],
  ]) {
    if (!poly.length) return false
    const result = []
    let a = poly.at(-1),
      u = a[axis] * sign - d
    for (const b of poly) {
      const v = b[axis] * sign - d
      if (u <= 0 !== v <= 0)
        result.push(a.map((c, k) => c + ((b[k] - c) * u) / (u - v)))
      if (v <= 0) result.push(b)
      u = v
      a = b
    }
    poly = result
  }
  return poly.length > 0
}
