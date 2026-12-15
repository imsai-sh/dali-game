import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'

function signature(geometries) {
  const sum = createHash('sha256')
  for (const g of geometries) {
    const positions = g.getAttribute('position').array
    assert(positions.every(Number.isFinite))
    for (const attr of Object.values(g.attributes)) sum.update(attr.array)
    sum.update(g.index.array)
  }
  return sum.digest('hex')
}

export async function checkArt({
  Route,
  lots,
  stops,
  character,
  placeSeed,
  treeShape,
  cypressShape,
  roadside,
  neighborhood,
}) {
  const region = stops.find((r) => r.id === 'longkan')
  const route = new Route(region)
  const pack = JSON.parse(
    gunzipSync(readFileSync('public/world/regions/longkan/town.bin')),
  )
  const base = lots(route, pack)
  const n = pack.plans.length
  // Simulate a pack whose survey entries and inferred entries are re-sorted.
  const mixed = lots(route, {
    ...pack,
    plans: pack.plans.slice().reverse(),
    houses: [
      ...pack.houses.slice(0, n).reverse(),
      ...pack.houses.slice(n).reverse(),
    ],
  })
  assert.deepEqual(mixed.plans.reverse(), base.plans)
  assert.deepEqual(mixed.homes.reverse(), base.homes)
  assert.deepEqual(mixed.shops, base.shops)
  assert.equal(
    placeSeed(route, 'house', 123.34, 77, 'osm-id'),
    placeSeed(route, 'house', -42, 21, 'osm-id'),
  )
  const styles = base.homes.map((h) => character(h.seed))
  assert.equal(new Set(styles.map((s) => s.family)).size, 6)
  assert.equal(new Set(styles.map((s) => s.bay)).size, styles.length)
  assert.equal(new Set(base.homes.map((h) => h.seed)).size, base.homes.length)
  const trees = [
    ...roadside(route, 0),
    ...roadside(route, 1),
    ...base.copse.slice(0, 6),
  ]
  const [a, b] = route.survey.trees
  const cypress = (t) => signature(cypressShape(route, t))
  const sample = cypress(a)
  assert.notEqual(sample, cypress(b))
  assert.equal(sample, cypress(a))
  const first = trees.map((tree) => signature(treeShape(tree)))
  assert.equal(new Set(first).size, first.length)
  assert.deepEqual(
    trees
      .slice()
      .reverse()
      .map((tree) => signature(treeShape(tree)))
      .reverse(),
    first,
  )
  // Only the baked ground shadow needs a canvas. Geometry, batching, LOD
  // selection and the typed buffers are the real client implementation.
  const old = globalThis.document
  const paint = {
    fillRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    lineTo() {},
    stroke() {},
  }
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  const scene = new T.Scene()
  let district
  try {
    district = neighborhood(
      scene,
      route,
      base,
      '',
      {},
      { hull() {}, box() {} },
      new T.MeshBasicMaterial(),
    )
  } finally {
    if (old === undefined) delete globalThis.document
    else globalThis.document = old
  }
  const list = () => {
    const geometry = []
    scene.traverse((obj) => {
      if (obj.geometry) geometry.push(obj.geometry)
    })
    return geometry
  }
  const low = list()
  const initial = signature(low)
  const { refresh } = district
  const view = [15, 58, 1.74]
  assert(refresh(...view))
  const shown = list()
  const bytes = shown.reduce(
    (out, g) =>
      out +
      g.index.array.byteLength +
      Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0),
    0,
  )
  assert(shown.length > low.length)
  const street = signature(shown)
  let disposed = 0
  for (const mesh of shown.slice(low.length))
    mesh.addEventListener('dispose', () => disposed++)
  assert(!refresh(...view))
  refresh(480, 218, 1.74)
  refresh(480, 218, 150)
  assert.equal(disposed, shown.length - low.length)
  assert.equal(list().length, low.length)
  assert.equal(signature(list()), initial)
  assert(refresh(...view))
  assert.equal(signature(list()), street)
  console.log(
    '外观复测通过，反排记录、重建树木、跨块与升空后重返路口的几何一致。街区顶点与索引',
    (bytes / 1e6).toFixed(1),
    'MB',
  )
}
