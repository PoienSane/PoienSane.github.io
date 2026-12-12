/** Strictly check an uncompressed 24-bit Windows BMP without silently accepting
 * a truncated final scanline. Other BMP variants remain unsupported, not guessed. */
export function validateBmp24(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 54 || bytes.toString('ascii',0,2) !== 'BM') throw Error('BMP 文件头无效');
  const declared=bytes.readUInt32LE(2), offset=bytes.readUInt32LE(10), dib=bytes.readUInt32LE(14);
  if (dib < 40 || dib > bytes.length - 14 || offset < 14 + dib || offset > bytes.length) throw Error('BMP 文件头或像素偏移无效');
  const width=bytes.readInt32LE(18), signedHeight=bytes.readInt32LE(22), height=Math.abs(signedHeight);
  const planes=bytes.readUInt16LE(26), bits=bytes.readUInt16LE(28), compression=bytes.readUInt32LE(30);
  if (width <= 0 || height <= 0 || width * height > 40_000_000 || planes !== 1 || bits !== 24 || compression !== 0) throw Error('BMP 格式不受支持');
  const stride = Math.ceil(width * 3 / 4) * 4;
  const required=offset+stride*height;
  if (required > bytes.length || declared < required || declared > bytes.length) throw Error('BMP 像素数据截断或文件长度不一致');
  // Touch every row including padding; no pixel values are synthesized or reordered.
  for (let row=0; row<height; row++) if (bytes.subarray(offset + row*stride,offset+(row+1)*stride).length !== stride) throw Error('BMP 行数据截断');
  return {width,height};
}
