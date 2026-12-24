import assert from "node:assert/strict";
import { MAX_BODY_BYTES, readRawText } from "../lib/raw-write.ts";

const enc = new TextEncoder();
const streamOf = (chunks: Uint8Array[], onPull?: () => void) => {
  let i = 0;
  return new ReadableStream<Uint8Array>(
    {
      pull(c) {
        onPull?.();
        if (i < chunks.length) c.enqueue(chunks[i++]);
        else c.close();
      },
    },
    { highWaterMark: 0 }
  );
};

// Exact round trip: Vietnamese, CRLF, NUL, trailing newlines, and a kept leading BOM.
for (const s of ["Xin chào, thế giới\r\n", "a\0b\n\n\n", "\uFEFFbom first", "x"]) {
  assert.deepEqual(await readRawText(streamOf([enc.encode(s)])), { text: s });
}

// A character split across chunks decodes whole.
const euro = enc.encode("a€b");
assert.deepEqual(await readRawText(streamOf([euro.slice(0, 2), euro.slice(2, 3), euro.slice(3)])), { text: "a€b" });

// Invalid and truncated UTF-8 are rejected.
assert.deepEqual(await readRawText(streamOf([Uint8Array.of(0x61, 0xff, 0x62)])), { error: "invalid-utf8" });
assert.deepEqual(await readRawText(streamOf([euro.slice(0, 2)])), { error: "invalid-utf8" });

// The byte cap stops the read early without draining the stream.
let pulls = 0;
const endless = new ReadableStream<Uint8Array>(
  { pull(c) { pulls++; c.enqueue(new Uint8Array(1000)); } },
  { highWaterMark: 0 }
);
assert.deepEqual(await readRawText(endless), { error: "too-large" });
assert.ok(pulls <= MAX_BODY_BYTES / 1000 + 2, `read ${pulls} chunks`);
assert.deepEqual(await readRawText(streamOf([new Uint8Array(10)]), 10), { text: "\0".repeat(10) });
assert.deepEqual(await readRawText(streamOf([new Uint8Array(11)]), 10), { error: "too-large" });

// A stream that errors midway rejects instead of returning partial text.
const broken = new ReadableStream<Uint8Array>({
  start(c) { c.enqueue(enc.encode("part")); c.error(new Error("aborted")); },
});
await assert.rejects(readRawText(broken));
console.log("raw-write ok");
