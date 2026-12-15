import { strict as assert } from 'node:assert'
import { WebSocket } from 'ws'
import { setTimeout as wait } from 'node:timers/promises'

const origin = 'http://localhost:4190'
const endpoint = process.env.SECOND_ORIGIN || origin
const active = []
const token = () => 'dali.' + crypto.randomUUID().replaceAll('-', '')
function connect(cell, key = token(), site = origin, host = origin) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      host.replace('http', 'ws') +
        '/api/flight?cell=' +
        encodeURIComponent(cell),
      key,
      { origin: site, handshakeTimeout: 4000 },
    )
    active.push(ws)
    const client = {
      ws,
      tracks: new Map(),
      frames: [],
      move: (x, z = 7900, sequence = 1, extra = {}) => {
        client.last = { x, z, sequence }
        ws.send(
          JSON.stringify({
            version: 1,
            sequence,
            time: sequence,
            x,
            y: 500,
            z,
            yaw: 0,
            pitch: 0,
            roll: 0,
            speed: 30,
            paused: false,
            ...extra,
          }),
        )
      },
    }
    ws.on('message', (v) => {
      if (v.toString() === 'pong') {
        client.pong = true
        return
      }
      const f = JSON.parse(v)
      assert.equal(f.t, 'sky')
      client.frames.push(f)
      if (f.reset) client.tracks.clear()
      if (f.self) client.id = f.self
      if (f.sample && !client.hold)
        client.move(client.last.x, client.last.z, client.last.sequence + 1)
      if (f.interval !== undefined) client.interval = f.interval
      for (const id of f.gone ?? []) client.tracks.delete(id)
      for (const [id, s] of f.updates ?? []) client.tracks.set(id, s)
      assert(client.tracks.size <= 24)
    })
    ws.once('open', () => resolve(client))
    ws.on('error', reject)
  })
}
async function until(ok) {
  for (let i = 0; i < 150; i++) {
    if (ok()) return
    await wait(20)
  }
  throw Error('超时 ' + ok)
}
async function directory(key = token(), host = origin) {
  const ws = new WebSocket(host.replace('http', 'ws') + '/api/online', key, {
    origin: host,
    handshakeTimeout: 4000,
  })
  active.push(ws)
  const inbox = []
  ws.on('message', (raw) =>
    inbox.push(raw.toString() === 'pong' ? 'pong' : JSON.parse(raw)),
  )
  await new Promise((resolve, reject) => {
    ws.once('open', resolve)
    ws.on('error', reject)
  })
  return {
    ws,
    send: (packet) => ws.send(JSON.stringify(packet)),
    inbox,
    total: () => inbox.findLast((e) => e.total)?.total,
    page: () => inbox.findLast((e) => e.page)?.page,
  }
}
async function checkDirectory() {
  const a = await directory(),
    key = token()
  const lake = { area: 'longkan', x: 5, y: 0, z: 34 }
  const bay = { area: 'shuanglang', x: -3, y: 0, z: -82 }
  a.send({ at: lake })
  await until(() => a.total())
  const initial = a.total()
  const b = await directory(key, endpoint)
  b.send({ at: bay })
  await until(() => a.total() === initial + 1 && b.total() === initial + 1)
  assert(!a.page())
  a.ws.send('ping')
  await until(() => a.inbox.includes('pong'))
  a.send({ list: 0 })
  await until(() => a.page()?.places.some(([, place]) => place === bay.area))
  const row = a.page().places.find(([, place]) => place === bay.area)
  assert.equal(row.length, 2)
  assert.match(row[0], /^[0-9a-f]{20}$/)
  a.send({ find: row[0] })
  await until(() => a.inbox.find((e) => e.found))
  assert.deepEqual(a.inbox.find((e) => e.found).cell, bay)
  const reconnect = await directory(key)
  reconnect.send({ at: lake })
  await until(
    () =>
      b.ws.readyState !== WebSocket.OPEN && reconnect.total() === initial + 1,
  )
  await until(() =>
    a.page().places.some(([id, area]) => id === row[0] && area === lake.area),
  )
  assert.equal(a.total(), initial + 1)
  a.send({ list: -1 })
  reconnect.ws.close()
  await until(() => a.total() === initial)
  a.send({ find: row[0] })
  await until(() => a.inbox.some((e) => e.found && !e.cell))
  a.ws.close()
  const invalid = await directory()
  invalid.send({ at: { ...lake, x: 9999 } })
  await until(() => invalid.ws.readyState !== WebSocket.OPEN)
  console.log(
    '全图在线人数、只按需列出地点、找人、断线、重连去重、非法位置校验通过。',
  )
}
try {
  await checkDirectory()
  await assert.rejects(connect('bad'), /404/)
  await assert.rejects(connect('-2,0', token(), 'https://example.org'), /403/)
  await assert.rejects(connect('-2,0', 'invalid'), /400/)
  const aKey = token(),
    bKey = token()
  const a = await connect('-2,0', aKey)
  a.hold = true
  a.move(-12213)
  await until(() => a.id && a.interval === 0)
  a.ws.send('ping')
  await until(() => a.pong)
  const b = await connect('-2,0', bKey, endpoint, endpoint)
  b.move(-12200)
  await until(() => a.frames.some((f) => f.sample) && b.id)
  assert(!b.tracks.has(a.id))
  a.hold = false
  a.move(-12100, 7900, 2)
  await until(() => b.tracks.has(a.id) && a.tracks.has(b.id))
  assert.notEqual(a.id, b.id)
  assert.equal(a.interval, 200)
  b.move(-13250, 7900, 2, { id: 'fake', mode: 'walk', skin: 'cloud' })
  await until(() => a.tracks.get(b.id)?.sequence === 2)
  assert(!('id' in a.tracks.get(b.id)))
  assert.equal(a.tracks.get(b.id).mode, 'walk')
  assert.equal(a.tracks.get(b.id).skin, 'cloud')
  b.move(-12800, 7900, 1)
  await wait(65)
  assert.equal(a.tracks.get(b.id).x, -13250)
  assert.equal(b.interval, 800)
  b.move(-14309, 7900, 3)
  await until(() => a.tracks.get(b.id)?.distant)
  assert.equal(a.tracks.get(b.id).x, -14300)
  assert.equal(b.interval, 2000)
  b.move(-14000, 2400, 4)
  await until(() => !a.tracks.has(b.id) && !b.tracks.has(a.id))
  assert(!a.frames.some((f) => f.updates?.some(([, s]) => s.sequence === 4)))
  b.move(-12050, 7900, 5)
  await until(() => a.tracks.has(b.id) && b.tracks.has(a.id))
  assert(!b.tracks.get(a.id).distant)
  // Move B across the boundary while A is stationary. A and B each
  // publish on exactly one side. Neither observer is published as a bird.
  const ax = await connect('-1,0', aKey),
    bx = await connect('-1,0', bKey)
  ax.move(-12100)
  bx.move(-12050, 7900, 5)
  await until(() => ax.id && bx.id)
  assert(ax.id === a.id && bx.id === b.id)
  assert(!ax.tracks.has(b.id) && !bx.tracks.has(a.id))
  bx.move(-11950, 7900, 6)
  b.move(-11950, 7900, 6)
  await until(
    () => ax.tracks.has(b.id) && !a.tracks.has(b.id) && b.tracks.has(a.id),
  )
  assert(!bx.tracks.has(a.id))
  ax.move(-11975, 7900, 9)
  a.move(-11975, 7900, 9)
  await until(() => bx.tracks.has(a.id) && !b.tracks.has(a.id))
  assert(!ax.tracks.has(a.id))
  bx.ws.close()
  await until(() => !ax.tracks.has(b.id))
  a.move(100000, 7900, 10)
  await until(() => a.ws.readyState !== WebSocket.OPEN)
  const invalid = await connect('-2,0')
  invalid.move(-12030, 7900, 1, { mode: 'unknown' })
  await until(() => invalid.ws.readyState !== WebSocket.OPEN)
  const badSkin = await connect('-2,0')
  badSkin.move(-12030, 7900, 1, { skin: 'missing' })
  await until(() => badSkin.ws.readyState !== WebSocket.OPEN)
  const bad = await connect('-2,0')
  bad.move(1000)
  await until(() => bad.ws.readyState !== WebSocket.OPEN)
  const street1 = await connect('-1,0')
  const street2 = await connect('-1,0', token(), endpoint, endpoint)
  street1.move(1018, 7222, 1, { mode: 'walk', speed: 0, y: 0.83 })
  street2.move(1025, 7230, 1, { mode: 'fly', skin: 'cloud', speed: 6, y: 0.85 })
  await until(
    () =>
      street1.tracks.get(street2.id)?.mode === 'fly' &&
      street2.tracks.get(street1.id)?.mode === 'walk',
  )
  for (const [index, mode] of ['walk', 'fly', 'walk'].entries()) {
    street2.move(1025, 7230, index + 2, {
      mode,
      speed: 0,
      y: mode === 'fly' ? 75 : 0.85,
    })
    await until(() => street1.tracks.get(street2.id)?.mode === mode)
  }
  street1.ws.close()
  street2.ws.close()
  const crowd = await Promise.all(
    Array.from({ length: 28 }, () => connect('-2,-1')),
  )
  crowd.forEach((c, i) => c.move(-12900 - i * 5, -3000))
  await until(() => crowd.every((c) => c.id && c.tracks.size === 24))
  assert.equal(new Set(crowd.map((c) => c.id)).size, 28)
  assert(crowd[0].tracks.has(crowd[1].id))
  assert(!crowd[0].tracks.has(crowd.at(-1).id))
  crowd[1].ws.send('x'.repeat(513))
  await until(
    () =>
      !crowd[0].tracks.has(crowd[1].id) && crowd[0].tracks.has(crowd[25].id),
  )
  console.log(
    'WebSocket 测试通过。精灵造型、贴地与飞行状态互见、握手、心跳、身份、乱序、分级可见、跨区双方互见、异常断线、28 人同时接入、最近 24 人。',
  )
} finally {
  for (const ws of active)
    if (ws.readyState !== WebSocket.CLOSED) ws.terminate()
}
