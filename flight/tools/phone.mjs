import { preview } from 'vite'
import { networkInterfaces } from 'node:os'
const host = networkInterfaces().en0?.find(
  (n) => n.family === 'IPv4' && !n.internal,
)?.address
if (!host) throw Error('Wi-Fi 未连接')
const port = 8080,
  target = 'http://127.0.0.1:4190'
const proxy = {
  '^/api/(online|flight\\?cell=-?[0-2](%2C|,)-?[0-2])$': {
    target,
    ws: true,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReqWs', (out, req) => {
        const ok =
          req.headers.origin === 'http://' + host + ':' + port &&
          req.headers.host === host + ':' + port
        out.setHeader('Origin', ok ? target : 'null')
      })
    },
  },
}
const server = await preview({
  configFile: false,
  preview: { host, port, strictPort: true, proxy, cors: false },
  appType: 'mpa',
})
server.printUrls()
