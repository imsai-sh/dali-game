import type * as T from 'three'
import type { District } from '../town'
import type { Motion } from '../../shared/flight'
import type { Route } from './route'
export type Avatar = {
  auto?: boolean
  id: string
  mode: Motion
  x: number
  y: number
  s: number
  yaw: number
  speed: number
}
export type StreetCamera = {
  x: number
  s: number
  y: number
  yaw: number
  pitch: number
  fov: number
  aspect: number
  actor: Avatar
  hideActor: boolean
}
export type Street = {
  draw: (
    view: StreetCamera,
    dt: number,
    flyers: T.Group,
    day: number,
    alpha: number,
    landscape: () => void,
  ) => void
  suspend: () => void
  dispose: () => void
  physics: import('./physics').Physics
  landmarks: ReturnType<typeof import('./detail').placements>
  gates?: { name?: string; x: number; s: number }[]
  chunks: Map<number, T.Group>
  meta: Record<string, number>
}
export function createStreet(
  renderer: T.WebGLRenderer,
  route: Route,
  district: District,
  data: Uint8Array,
  skyMap: T.Texture,
  surfaces: Record<string, T.Texture>,
  assets: Map<string, T.Group>,
  range: T.Group,
): Street
