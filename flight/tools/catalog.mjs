// Publish an index only after all files have landed. Hash each region separately
// so an update to one shoreline does not invalidate the other regions.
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
for (const id of index.packs) {
  assert(/^[a-z0-9][a-z0-9-]{0,62}$/.test(id))
  const region = JSON.parse(readFileSync(join(source, id, 'region.json')))
  assert(
    region.id === id &&
      region.frame === index.frame &&
      region.version === index.version,
  )
  const hash = createHash('sha256')
  const dir = join(output, id)
  mkdirSync(dir, { recursive: true })
  for (const name of region.area
    ? ['region.json', 'streets.json', 'town.bin', 'lanes.jpg']
    : ['region.json']) {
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
