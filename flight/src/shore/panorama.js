// Small original ink landscapes for the framed prints. Drawing once per
// variant lets the GPU mip-filter the fine reed and wave lines at a distance.
import { stream } from './route'
export function printLandscape(c, w, h, variant) {
  const rand = stream(1838 + variant * 76)
  const sky = c.createLinearGradient(0, 0, 0, h)
  const colors = [
    ['#9dc1cf', '#fff0c0', '#70a4a3', '#385762'],
    ['#f6b387', '#fff2ce', '#949791', '#584154'],
    ['#9baaca', '#fcebc8', '#7388a4', '#323c59'],
  ][variant]
  for (const [n, color] of colors.entries())
    sky.addColorStop([0, 0.5, 0.61, 1][n], color)
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  const sun = w * (variant === 1 ? 0.68 : 0.37)
  c.fillStyle = variant === 2 ? '#fff6de' : '#e4764d'
  c.beginPath()
  c.arc(sun, 0.295 * h, 0.101 * h, 0, Math.PI * 2)
  c.fill()
  for (let j = 0; j < 4; j++) {
    c.fillStyle = ['#98959492', '#788389b9', '#436673df', colors[3]][j]
    c.beginPath()
    c.moveTo(0, h * (0.57 + 0.009 * j))
    for (let x = 0; x <= w; x++) {
      const a = x / w
      const z =
        Math.sin(a * 6 + j * 0.7) +
        0.58 * Math.sin(a * 16 + 4 * j) +
        0.22 * Math.sin(a * 41 + 9 * j) +
        0.095 * Math.cos(a * 90 + j)
      const y =
        0.34 +
        j * 0.067 +
        z * 0.057 +
        rand(-0.007, 0.007) +
        (j === 3 ? 0.16 * Math.sin(a * 3.6) : 0)
      c.lineTo(x, h * y)
    }
    c.lineTo(w, h * (0.57 + 0.009 * j))
    c.closePath()
    c.fill()
  }
  for (let j = 0; j < 600; j++) {
    const x = rand(0, w),
      y = rand(0.607, 1)
    c.fillStyle = Math.abs(x - sun) < rand(10, 95) ? '#ffeab890' : '#fff6e024'
    c.fillRect(x, y * h, rand(3, 53), rand(0.5, 2))
  }
  c.fillStyle = '#2e4246'
  const x = w * 0.69,
    y = h * 0.733
  c.beginPath()
  c.moveTo(x - 54, y)
  c.quadraticCurveTo(x, y + 9, x + 61, y - 5)
  c.quadraticCurveTo(x + 17, y + 23, x - 43, y + 9)
  c.fill()
  c.fillRect(x + 4, y - 98, 2, 101)
  c.fillStyle = '#ffefcf'
  c.beginPath()
  c.moveTo(x + 1, y - 95)
  c.lineTo(x - 39, y - 4)
  c.lineTo(x + 1, y - 7)
  c.fill()
  c.strokeStyle = colors[3]
  c.lineWidth = 2.2
  for (let j = 0; j < 6; j++) {
    const a = rand(0.38, 0.63) * w,
      b = rand(0.1, 0.29) * h
    c.beginPath()
    c.moveTo(a - 10, b - 4)
    c.quadraticCurveTo(a, b - 4, a, b + 2)
    c.quadraticCurveTo(a, b - 4, a + 10, b - 5)
    c.stroke()
  }
  for (let j = 0; j < 5200; j++) {
    c.fillStyle = j % 2 ? '#78553514' : '#fff3db1a'
    c.fillRect(rand(0, w), rand(0, h), rand(1, 5), rand(1, 3))
  }
}
