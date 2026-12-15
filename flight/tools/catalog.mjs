// Publish an index only after all files have landed. Hash each region separately
// so an update to one shoreline does not invalidate the other regions.
import {
  validate,
  validateStreets,
  validId,
  checkDetailPack,
} from './region-schema.mjs'
import { createHash, randomUUID } from 'node:crypto'
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  renameSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const source = 'public/world/regions'
const output = 'dist/world/regions'
const index = JSON.parse(readFileSync(join(source, 'index.json')))
assert(existsSync('dist/index.html'), '请先运行 npm run build')
mkdirSync(output, { recursive: true })
index.revisions = {}
const rebuild = process.argv.includes('--sync')
// Preflight every pack before replacing even the first file in a live preview.
const packs = index.packs.map((id) => {
  assert(validId(id))
  const read = (name) => readFileSync(join(source, id, name))
  const region = JSON.parse(read('region.json'))
  validate(region, id)
  assert(region.frame === index.frame && region.version === index.version)
  const names = ['region.json']
  if (region.area) {
    const streets = JSON.parse(read('streets.json'))
    validateStreets(region, streets)
    const models = checkDetailPack(region, streets, read)
    names.push('streets.json', 'town.bin', 'lanes.jpg', ...models.keys())
    for (const name of names)
      assert(existsSync(join(source, id, name)), id + '/' + name + ' 不存在')
  }
  return { id, names }
})
for (const { id, names } of packs) {
  const hash = createHash('sha256')
  const dir = join(output, id)
  mkdirSync(dir, { recursive: true })
  for (const name of names) {
    const file = join(dir, name)
    if (rebuild) {
      const bytes = readFileSync(join(source, id, name))
      if (!existsSync(file) || !bytes.equals(readFileSync(file)))
        writeFileSync(file, bytes)
    }
    hash.update(name).update(readFileSync(file))
  }
  index.revisions[id] = hash.digest('hex').slice(0, 16)
}
if (rebuild)
  copyFileSync(join(source, 'access.json'), join(output, 'access.json'))
const tmp = join(output, '.catalog-' + randomUUID())
writeFileSync(tmp, JSON.stringify(index, null, 2) + '\n')
renameSync(tmp, join(output, 'index.json'))
console.log('区域目录已生成', index.packs.length)
