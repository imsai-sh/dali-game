import * as T from 'three'
import { packFile } from '../regions'
import type { Route } from './route'
import { checkModel } from './glb.mjs'

// Cache only the selected destination during flight. No shared material or
// GPU ownership across region installs. Duplicated placements share one GLB.
export async function loadModels(r: Route) {
  const names = new Set(r.config.detail?.models?.map((m) => m.file))
  const assets = new Map<string, T.Group>()
  if (!names.size) return assets
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const loader = new GLTFLoader()
  const files = [...names]
  const results = await Promise.allSettled(
    files.map(async (name) => {
      const response = await fetch(packFile(r.region, name))
      if (!response.ok) throw Error('读取地标失败 ' + name)
      const raw = await response.arrayBuffer()
      checkModel(new Uint8Array(raw))
      const { scene } = await loader.parseAsync(raw, '')
      assets.set(name, scene)
    }),
  )
  results.forEach((v, i) => {
    if (v.status === 'rejected')
      console.warn('跳过不可用的地标', files[i], v.reason)
  })
  return assets
}

export function addModels(
  scene: T.Scene,
  route: Route,
  assets: Map<string, T.Group>,
) {
  for (const { x, s, m } of route.landmarks) {
    const root = assets.get(m.file)!.clone()
    root.name = m.name
    root.position.set(x, 0, -s)
    root.rotation.y = -m.yaw
    root.scale.setScalar(m.scale)
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = o.receiveShadow = true
        const text = o.userData.inscription
        if (typeof text === 'string' && text.length > 0 && text.length <= 16) {
          const c = document.createElement('canvas')
          c.width = 768
          c.height = 192
          const ctx = c.getContext('2d')!
          ctx.fillStyle = '#e1daca'
          ctx.fillRect(0, 0, c.width, c.height)
          ctx.fillStyle = '#2d393e'
          ctx.font = 'bold 154px "Kaiti SC","STKaiti",serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(text, 384, 103, 712)
          const map = new T.CanvasTexture(c)
          map.colorSpace = T.SRGBColorSpace
          map.flipY = false
          map.anisotropy = 4
          o.material = new T.MeshStandardMaterial({ map, roughness: 1 })
        }
      }
    })
    scene.add(root)
  }
}
