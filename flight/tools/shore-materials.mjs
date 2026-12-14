// Offline asset packer. Originals are the CC0 Poly Haven files from the
// offline render. Run from flight/ with the original sibling folders present.
import sharp from 'sharp'
const dest = 'public/world/promenade/'
const src = '../assets/textures/'
const bark = src + 'tree_small_02_branch_'
for (const [key, channel] of [
  ['bark', 'diff'],
  ['bark-normal', 'nor_gl'],
])
  await sharp(bark + channel + '_1k.png')
    .resize(1024)
    .removeAlpha()
    .webp({ quality: 87 })
    .toFile(dest + key + '.webp')
const foliage = src + 'tree_small_02_leaves_'
const mask = await sharp(foliage + 'alpha_1k.png')
  .resize(768)
  .greyscale()
  .raw()
  .toBuffer()
await sharp(
  await sharp(foliage + 'diff_1k.png')
    .resize(768)
    .removeAlpha()
    .png()
    .toBuffer(),
)
  .joinChannel(mask, { raw: { width: 768, height: 768, channels: 1 } })
  .webp({ quality: 88, alphaQuality: 95 })
  .toFile(dest + 'leaves.webp')

// Pack three independent height/detail signals in RGB. Lossless encoding
// avoids chroma subsampling, which would blur wood fibres and stone joints.
async function pack(name, materials) {
  const w = 512,
    data = Buffer.alloc(w * w * 3)
  for (const [index, id] of materials.entries()) {
    const values = await sharp('../erhai/assets/' + id + '_Diffuse.jpg')
      .resize(w, w)
      .greyscale()
      .raw()
      .toBuffer()
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    const sigma = Math.sqrt(
      values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
    )
    for (let i = 0; i < values.length; i++)
      data[3 * i + index] = Math.max(
        0,
        Math.min(255, Math.round(128 + ((values[i] - mean) * 32) / sigma)),
      )
  }
  await sharp(data, { raw: { width: w, height: w, channels: 3 } })
    .webp({ lossless: true })
    .toFile(dest + name + '.webp')
}
await pack('masonry', [
  'white_plaster_rough_02',
  'old_stone_wall_02',
  'wooden_rough_planks',
])
await pack('paving', ['asphalt_02', 'rough_concrete', 'gravel_concrete_04'])
