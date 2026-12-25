/**
 * Packs vehicle geometry for download: numbers are rounded to 16 bits within their range, stored as differences and split
 * into byte planes, which gzip then shrinks to a fraction. Rounding moves a car's surface by less than a tenth of a millimetre.
 */
/** `step` 0 marks a column kept as plain 32-bit numbers. */
export interface Packed { min: number; step: number }

/** One column of numbers, as low bytes followed by high bytes of zigzag differences. */
function packPlane(values: Int32Array): Uint8Array {
  const out = new Uint8Array(values.length * 2);
  let last = 0;
  for (let i = 0; i < values.length; i++) {
    const change = ((values[i] - last) << 16) >> 16; // wraps, and unwraps the same way
    last = values[i];
    const folded = ((change << 1) ^ (change >> 31)) & 0xffff;
    out[i] = folded & 255;
    out[values.length + i] = folded >> 8;
  }
  return out;
}

/** `finest` is the largest rounding step allowed; a column that spans too much for 16 bits is stored unrounded. */
export function packColumn(source: ArrayLike<number>, size: number, k: number, finest = Infinity): { bytes: Uint8Array; scale: Packed } {
  const count = source.length / size;
  let min = Infinity;
  let max = -Infinity;
  for (let i = k; i < source.length; i += size) {
    min = Math.min(min, source[i]);
    max = Math.max(max, source[i]);
  }
  const step = (max - min) / 65535 || 1;
  if (max - min > finest * 65535) {
    const plain = new Float32Array(count);
    for (let i = 0; i < count; i++) plain[i] = source[i * size + k];
    const raw = new Uint8Array(plain.buffer);
    const planes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) planes[(i & 3) * count + (i >> 2)] = raw[i];
    return { bytes: planes, scale: { min: 0, step: 0 } };
  }
  const values = new Int32Array(count);
  for (let i = 0; i < count; i++) values[i] = Math.round((source[i * size + k] - min) / step);
  return { bytes: packPlane(values), scale: { min, step } };
}

/** Returns how many bytes the column took. */
export function unpackColumn(bytes: Uint8Array, at: number, count: number, { min, step }: Packed, out: Float32Array, size: number, k: number): number {
  if (step === 0) {
    const plain = new Float32Array(count);
    const raw = new Uint8Array(plain.buffer);
    for (let i = 0; i < raw.length; i++) raw[i] = bytes[at + (i & 3) * count + (i >> 2)];
    for (let i = 0; i < count; i++) out[i * size + k] = plain[i];
    return count * 4;
  }
  let value = 0;
  for (let i = 0; i < count; i++) {
    const folded = bytes[at + i] | (bytes[at + count + i] << 8);
    value = (value + ((folded >>> 1) ^ -(folded & 1))) & 0xffff;
    out[i * size + k] = min + value * step;
  }
  return count * 2;
}

const NORMAL_STEPS = 2047;

/** A direction as two numbers (octahedral), fine enough for smooth reflections. */
export function packNormals(source: ArrayLike<number>): Uint8Array[] {
  const count = source.length / 3;
  const u = new Int32Array(count);
  const v = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [source[i * 3], source[i * 3 + 1], source[i * 3 + 2]];
    const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let a = x / sum;
    let b = y / sum;
    if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
    u[i] = Math.round(a * NORMAL_STEPS) + NORMAL_STEPS;
    v[i] = Math.round(b * NORMAL_STEPS) + NORMAL_STEPS;
  }
  return [packPlane(u), packPlane(v)];
}

export function unpackNormals(bytes: Uint8Array, at: number, count: number): Int16Array {
  const flat = new Float32Array(count * 2);
  const scale = { min: -1, step: 1 / NORMAL_STEPS };
  unpackColumn(bytes, at, count, scale, flat, 2, 0);
  unpackColumn(bytes, at + count * 2, count, scale, flat, 2, 1);
  const out = new Int16Array(count * 4);
  for (let i = 0; i < count; i++) {
    let x = flat[i * 2];
    let y = flat[i * 2 + 1];
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    const scaleUp = 32767 / Math.hypot(x, y, z);
    out[i * 4] = Math.round(x * scaleUp);
    out[i * 4 + 1] = Math.round(y * scaleUp);
    out[i * 4 + 2] = Math.round(z * scaleUp);
  }
  return out;
}

/** Corner numbers, counted back from the newest vertex so far, as three byte planes. */
export function packIndex(source: ArrayLike<number>): Uint8Array {
  const count = source.length;
  const out = new Uint8Array(count * 3);
  let next = 0;
  for (let i = 0; i < count; i++) {
    const back = next - source[i];
    if (back < 0) throw new Error('Vertices must be numbered in the order they are first used');
    if (back === 0) next++;
    out[i] = back & 255;
    out[count + i] = (back >> 8) & 255;
    out[count * 2 + i] = back >> 16;
  }
  return out;
}

export function unpackIndex(bytes: Uint8Array, at: number, out: Uint16Array | Uint32Array): void {
  const count = out.length;
  let next = 0;
  for (let i = 0; i < count; i++) {
    const back = bytes[at + i] | (bytes[at + count + i] << 8) | (bytes[at + count * 2 + i] << 16);
    out[i] = next - back;
    if (back === 0) next++;
  }
}

/** Inflates a gzip file. Some hosts do that on the way already, so the content decides. */
export async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
