import * as T from 'three'
import { clamp } from './land'

// Small passing flocks. Each holds a world-space course after the encounter
// starts, so a turn or dive can carry the player away from the other birds.
export class Flock {
  root = new T.Group()
  members: T.Group[] = []
  interval = -1
  start = 0
  speed = 0
  private coat = new T.MeshBasicMaterial({
    color: 0xe7ede9,
    side: T.DoubleSide,
  })
  private tips = new T.MeshBasicMaterial({
    color: 0x2a3542,
    side: T.DoubleSide,
  })
  constructor(scene: T.Group) {
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [
          0, 0, -0.082, 0, 0, 0.085, 0.31, 0.092, -0.123, 0.31, 0.083, 0.073,
          0.515, 0.022, 0.011, 0.515, 0.017, 0.106, 0.655, -0.058, 0.173,
        ],
        3,
      ),
    )
    g.setIndex([0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5, 4, 5, 6])
    g.addGroup(0, 12, 0)
    g.addGroup(12, 3, 1)
    const body = new T.SphereGeometry(1, 8, 6)
    for (let i = 0; i < 6; i++) {
      const a = new T.Group()
      for (const side of [-1, 1]) {
        const wing = new T.Mesh(g, [this.coat, this.tips])
        wing.scale.x = side
        a.add(wing)
      }
      const trunk = new T.Mesh(body, this.coat)
      trunk.scale.set(0.058, 0.05, 0.213)
      a.add(trunk)
      this.members.push(a)
      this.root.add(a)
    }
    scene.add(this.root)
  }
  reset() {
    this.interval = -1
  }
  tick(now: number, pos: T.Vector3, yaw: number, speed: number, day: number) {
    const phase = Math.floor(now / 36)
    if (this.interval !== phase) {
      this.interval = phase
      this.start = now
      this.root.position.copy(pos)
      this.root.rotation.y = -yaw
      this.speed = Math.min(35, speed * 0.89)
    }
    const t = now - this.start
    this.root.visible = t < 13 && speed < 90
    if (!this.root.visible) return
    this.coat.color.setHex([0xe7ede9, 0xffefd5, 0xb3abb7][day])
    for (const [i, b] of this.members.entries()) {
      const cycle = t * 6.43 + i * 7.22,
        side = phase % 2 ? 1 : -1
      const wing =
        0.046 * Math.cos(cycle * 0.42) +
        0.46 * Math.sin(cycle) * clamp(Math.cos(cycle * 0.156) * 2, 0, 1)
      b.children[0].rotation.z = -wing
      b.children[1].rotation.z = wing
      b.position.set(
        side * (-23 - i * 5 + 2.8 * t + 3 * Math.sin(t * 0.34 + i)),
        -3.9 - 1.2 * i + 0.9 * Math.sin(t * 0.78 + 2 * i),
        -57 - i * 7 + 4 * Math.cos(i * 7) - this.speed * t,
      )
      b.rotation.y = -side * 0.21
      b.rotation.z = 0.14 * Math.sin(t * 0.8 + i)
      b.scale.setScalar(clamp((13 - t) * 0.5, 0, 1))
    }
  }
}
