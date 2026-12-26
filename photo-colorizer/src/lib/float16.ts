/**
 * Fixes a float16 overflow in the published model, for WebGPU only.
 *
 * The encoder's `norm2` layer computes (x - mean)^2. For real photos that reaches
 * about 1.6 million, but float16 stops at 65504, so on a GPU the layer breaks and the
 * colors come out wrong, without any error. (WASM is unaffected: it computes float16
 * models in float32.)
 *
 * The layer divides by the standard deviation, so scaling its input changes nothing:
 * x / std(x) = (x / 16) / std(x / 16). This inserts that division by 16:
 *
 *   before:  Sub -> Sub_output_0 -> Pow, Div
 *   after:   Sub -> Sub_unscal_0 -> Mul(1/16) -> Sub_output_0 -> Pow, Div
 *
 * Renaming the output keeps the file's length, and protobuf merges a second `graph`
 * message into the first, so the new node can simply be appended.
 */
const TENSOR = '/encoder/arch/norm2/Sub_output_0'
const RENAMED = '/encoder/arch/norm2/Sub_unscal_0'
const SCALE = 'graycard_norm2_scale'
/** The graph's nodes come before its weights, near the start of the file. */
const SEARCH_BYTES = 1_000_000

const encoder = new TextEncoder()

/** A length-delimited protobuf field. All of ours are shorter than 16 KB. */
function field(number: number, content: string | number[]): number[] {
  const bytes = typeof content === 'string' ? [...encoder.encode(content)] : content
  const length =
    bytes.length < 128 ? [bytes.length] : [(bytes.length & 127) | 128, bytes.length >> 7]
  return [(number << 3) | 2, ...length, ...bytes]
}

function scaleGraph(): number[] {
  // NodeProto: input = 1, output = 2, name = 3, op_type = 4
  const node = [
    ...field(1, RENAMED),
    ...field(1, SCALE),
    ...field(2, TENSOR),
    ...field(3, 'graycard_norm2_mul'),
    ...field(4, 'Mul'),
  ]
  // TensorProto: data_type = 2 (10 is FLOAT16), name = 8, raw_data = 9 (0x2C00 is 1/16)
  const scale = [2 << 3, 10, ...field(8, SCALE), ...field(9, [0x00, 0x2c])]
  // GraphProto: node = 1, initializer = 5. ModelProto: graph = 7
  return field(7, [...field(1, node), ...field(5, scale)])
}

function indexOf(haystack: Uint8Array, needle: Uint8Array): number {
  const last = Math.min(haystack.length, SEARCH_BYTES) - needle.length
  for (let i = 0; i <= last; i++) {
    let k = 0
    while (k < needle.length && haystack[i + k] === needle[k]) k++
    if (k === needle.length) return i
  }
  return -1
}

/** Returns a patched copy of the model. */
export function fixFloat16Overflow(model: Uint8Array): Uint8Array {
  // The first mention is the output of the Sub node that produces it.
  const at = indexOf(model, encoder.encode(TENSOR))
  if (at < 0) throw new Error('Model layout is not as expected')
  const extra = scaleGraph()
  const patched = new Uint8Array(model.length + extra.length)
  patched.set(model)
  patched.set(encoder.encode(RENAMED), at)
  patched.set(extra, model.length)
  return patched
}
