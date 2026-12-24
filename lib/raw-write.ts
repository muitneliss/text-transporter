export const MAX_BODY = 100_000;

// No text within MAX_BODY UTF-16 units needs more than 3 UTF-8 bytes per unit.
export const MAX_BODY_BYTES = 3 * MAX_BODY;

export type RawText = { text: string } | { error: "too-large" | "invalid-utf8" };

// A stream that fails midway (an upload cut off) rejects, so a partial body is never returned.
export async function readRawText(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number = MAX_BODY_BYTES
): Promise<RawText> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (stream) {
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        return { error: "too-large" };
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) };
  } catch {
    return { error: "invalid-utf8" };
  }
}
