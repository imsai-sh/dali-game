// Only self-contained static binary glTF. Same gate in the importer, build
// and browser, before GLTFLoader can issue any dependent requests.
export function checkModel(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = (i) => view.getUint32(i, true)
  if (
    view.byteLength < 28 ||
    view.byteLength > 24 * 1024 ** 2 ||
    word(0) !== 0x46546c67 ||
    word(4) !== 2 ||
    word(8) !== view.byteLength ||
    word(16) !== 0x4e4f534a ||
    word(12) > view.byteLength - 28 ||
    word(12) % 4
  )
    throw Error('地标需要二进制 glTF 2.0')
  const end = 20 + word(12)
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)))
  if (
    doc.asset?.version !== '2.0' ||
    word(end + 4) !== 0x004e4942 ||
    end + 8 + word(end) !== view.byteLength ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0].byteLength > word(end) ||
    doc.buffers[0].uri !== undefined ||
    doc.images?.some(
      (i) => i.uri !== undefined || !Number.isInteger(i.bufferView),
    ) ||
    doc.animations?.length ||
    doc.skins?.length ||
    !doc.scenes?.length ||
    !doc.meshes?.length ||
    doc.extensionsUsed?.some(
      (k) => !['KHR_materials_unlit', 'KHR_texture_transform'].includes(k),
    )
  )
    throw Error('地标只支持内嵌资源的静态 GLB')
  return doc
}
