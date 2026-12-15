import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'

export function checkRanges(api, world) {
  const { Route, World, stops, rangeGeometry, rangeFrame, valleyGeometry } = api
  const regions = stops.filter((r) => r.promenade)
  const data = new Int16Array(
    Uint8Array.from(readFileSync('public/world/places.bin')).buffer,
  )
  const full = new World(world.data, data)
  let samples = 0
  for (const r of regions) {
    const route = new Route(r, full)
    const frame = rangeFrame(route)
    frame.updateMatrix()
    const [cx, cz] = route.config.anchor
    const deck = route.config.deck
    const summit = route.config.city?.setting === 'summit'
    let budget = Infinity
    for (const compact of [false, true]) {
      const g = rangeGeometry(route, full, compact)
      const pts = g.getAttribute('position')
      assert(g.index.count <= budget && g.index.count % 3 === 0)
      budget = g.index.count
      for (let i = 0; i < pts.count; i += 127) {
        const p = frame.position.clone().fromBufferAttribute(pts, i)
        const [x, s] = route.local(p.x, p.z)
        const y = p.y - deck
        if (Math.hypot(cx - p.x, cz - p.z) > 8000)
          assert(Math.abs(p.y - world.level(p.x, p.z)) < 0.005, r.id)
        if (summit && Math.max(Math.abs(x), Math.abs(s)) < 1000)
          assert(Math.abs(y + 0.029 - route.level(x, s)) < 0.01)
        p.applyMatrix4(frame.matrix)
        assert(Math.hypot(p.x - x, p.z + s, p.y - y) < 0.001, r.id)
        samples++
      }
      if (r.id === 'longkan') {
        // The lake-facing start point must remain over open water.
        // Beyond the survey the bank must continue along the DEM,
        // leaving the southern bay open instead of extending the street.
        const south = route.district.last
        assert(route.shore(south) > route.shore(route.max) + 200)
        assert(world.level(...route.world(route.shore(south) - 60, south)) < 0)
        assert(world.level(...route.world(route.shore(south) + 60, south)) > 0)
        const [u, s, y, yaw] = route.config.scenes.snowline
        const [x, z] = route.world(u, s)
        assert(Math.abs(y + deck - 131) < 0.01 && route.margin(u, s) > 90)
        assert(Math.abs(((route.heading + yaw) * 180) / Math.PI - 234) < 0.01)
        const n = Math.sqrt(pts.count),
          mid = (pts.count - 1) / 2
        const k =
          mid +
          Math.floor((x - pts.getX(mid)) / 96) +
          n * Math.floor((z - pts.getZ(mid)) / 96)
        assert([k, k + 1, k + n, k + n + 1].every((i) => pts.getY(i) < 0))
        const sites = valleyGeometry(route, full, g, compact)
        assert(sites.instanceCount > 0 && sites.instanceCount < 24000)
        for (let i = 0; i < sites.instanceCount; i += 37) {
          const p = sites.getAttribute('site')
          assert(
            p.getY(i) > 0 &&
              route.margin(...route.local(p.getX(i), p.getZ(i))) < -1100,
          )
        }
        sites.dispose()
      }
      g.dispose()
    }
  }
  assert(samples > 1000)
  console.log('远山地形校验通过，街区', regions.length, '，采样点', samples)
}
