import * as T from 'three'
import type { World } from '../land'
import type { Route } from './route'

// Sample the same north-up lattice as the flight terrain. Shared rows avoid
// vertical skirts and cracks, even where the sampling interval changes.
function offsets(compact: boolean, summit: boolean) {
  const ticks = [0]
  for (let d = 0; d < 27648; ) {
    // The summit grid follows the trail frame to meet the lakeside deck
    // exactly. Keep the walkable section on the 8 m physics lattice.
    if (summit && d < 1152) d += 8
    else if (summit && d < 3264) d += 32
    else
      d += d < (compact || summit ? 6144 : 12288) ? 96 : d < 18432 ? 192 : 384
    ticks.push(d)
  }
  return [
    ...ticks
      .slice(1)
      .reverse()
      .map((d) => -d),
    ...ticks,
  ]
}

export function rangeGeometry(route: Route, world: World, compact: boolean) {
  const { city, deck, anchor } = route.config
  const summit = city?.setting === 'summit'
  // Outside the inland towns the lake is a separate sheet. Keep the
  // apron submerged even where the measured land rises at the waterline.
  const apron = city && !city.ground ? deck - 0.48 : -5
  const axis = offsets(compact, summit)
  const n = axis.length
  const positions = new Float32Array(n * n * 3)
  const indices = new Uint32Array((n - 1) * (n - 1) * 6)
  const [cx, cz] = anchor.map((d) => 96 * Math.round(d / 96))
  let k = 0
  for (let j = 0; j < n; j++) {
    const b = axis[j]
    for (let i = 0; i < n; i++) {
      const a = axis[i]
      const v = j * n + i
      const [x, z] = summit ? route.world(a, b) : [cx + a, cz + b]
      let y = world.level(x, z)
      if (summit) {
        if (Math.max(Math.abs(a), Math.abs(b)) <= 1152)
          y = deck + route.level(a, b) - 0.029
      } else if (Math.abs(a) < 5500 && Math.abs(b) < 5500) {
        // Feather the apron below the playable deck. Do not alter physics.
        const [u, s] = route.local(x, z)
        const gap = -route.margin(u, s)
        if (city) {
          y = T.MathUtils.lerp(apron, y, T.MathUtils.smoothstep(gap, 130, 1140))
        } else {
          const base = u > 120 && y > 0 ? deck - 0.47 : -1.5
          y = T.MathUtils.lerp(base, y, T.MathUtils.smoothstep(gap, 12, 440))
        }
      }
      positions[3 * v] = x
      positions[3 * v + 1] = y
      positions[3 * v + 2] = z
      if (!i || !j || Math.hypot(axis[i], axis[j]) > 27700) continue
      if (summit) {
        // The surveyed shore mesh fills this hole. The local S axis
        // reverses winding, and relief() uses the opposite diagonal.
        if (a > -192 && a <= 192 && b > -192 && b <= 192) continue
        indices[k++] = v - n - 1
        indices[k++] = v - n
        indices[k++] = v
        indices[k++] = v - n - 1
        indices[k++] = v
        indices[k++] = v - 1
        continue
      }
      indices[k++] = v - n - 1
      indices[k++] = v - 1
      indices[k++] = v - n
      indices[k++] = v - n
      indices[k++] = v - 1
      indices[k++] = v
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setIndex(new T.BufferAttribute(indices.subarray(0, k), 1))
  return g
}

// Keep the map positions intact for slope, satellite colour and cloud UVs.
// Transform the whole landscape once into the street's local frame.
export function rangeFrame(route: Route) {
  const group = new T.Group()
  const [x, s] = route.local(0, 0)
  group.position.set(x, -route.config.deck, -s)
  group.rotation.y = route.heading
  return group
}

// Distant white walls and pitched roofs occupy only a few pixels. Use the
// same settlement samples as flight and keep the facets fixed to the map.
// All samples here fall inside the 96 m section, including on phones.
export function valleyGeometry(
  route: Route,
  world: World,
  ground: T.BufferGeometry,
  compact: boolean,
) {
  const heights = ground.getAttribute('position')
  const n = Math.sqrt(heights.count)
  const middle = (heights.count - 1) / 2
  const cx = heights.getX(middle),
    cz = heights.getZ(middle)
  const data = world.roofs
  const locations: number[] = []
  for (let i = 0; i < data.length; i += 2) {
    const x = data[i],
      z = data[i + 1]
    const dx = x - cx,
      dz = z - cz
    const r2 = dx * dx + dz * dz
    if (r2 > 6000 ** 2 || r2 < 1450 ** 2) continue
    const seed = (i * 1.61803398) % 1
    if (seed > (compact ? 0.42 : 0.8) / (1 + r2 / 13500000)) continue
    const [u, s] = route.local(x, z)
    if (route.margin(u, s) > -1150 || world.level(x, z) < 1.1) continue
    const a = Math.floor(dx / 96),
      b = Math.floor(dz / 96)
    const k = middle + a + b * n
    const fx = dx / 96 - a,
      fz = dz / 96 - b
    const y =
      fx + fz <= 1
        ? heights.getY(k) * (1 - fx - fz) +
          heights.getY(k + 1) * fx +
          heights.getY(k + n) * fz
        : heights.getY(k + n + 1) * (fx + fz - 1) +
          heights.getY(k + 1) * (1 - fz) +
          heights.getY(k + n) * (1 - fx)
    if (y < 0.8 || y > 365 || Math.abs(y - world.level(x, z)) > 6) continue
    locations.push(x, y, z, (i * 0.21149) % 1)
  }
  const g = new T.InstancedBufferGeometry()
  // Front, side, roof. The bottom extends into the local slope.
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        -1, -0.7, 1, 1, -0.7, 1, -1, 1, 1, 1, 1, 1, 1, -0.7, -1, 1, 1, -1, -1,
        1, 1, 1, 1, 1, -1, 1.35, 0, 1, 1.35, 0,
      ],
      3,
    ),
  )
  g.setIndex([0, 1, 2, 2, 1, 3, 1, 4, 3, 3, 4, 5, 6, 7, 8, 8, 7, 9])
  g.setAttribute(
    'tone',
    new T.Float32BufferAttribute(
      [0.41, 0.41, 0.9, 0.9, 0.27, 0.55, 0.24, 0.24, 0.43, 0.43],
      1,
    ),
  )
  g.setAttribute(
    'site',
    new T.InstancedBufferAttribute(new Float32Array(locations), 4),
  )
  g.instanceCount = locations.length / 4
  return g
}
