import { NextRequest } from "next/server";
import { getNote, updateNoteBody } from "@/lib/db";
import { contentDisposition, rawFileName } from "@/lib/raw-file";
import { MAX_BODY, MAX_BODY_BYTES, readRawText } from "@/lib/raw-write";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// A note is untrusted text: always plain text, never sniffed into HTML, and sandboxed
// with no capabilities even if a browser decided to render it anyway.
const SAFE_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cache-Control": "no-store",
};

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const note = getNote(id);
  if (!note) return new Response("not found", { status: 404, headers: SAFE_HEADERS });

  return new Response(note.body, {
    headers: {
      ...SAFE_HEADERS,
      "Content-Disposition": contentDisposition(rawFileName(note.body, note.view)),
    },
  });
}

const fail = (status: number, message: string) =>
  new Response(message + "\n", { status, headers: SAFE_HEADERS });

const tooLong = () => fail(413, `note too long (limit ${MAX_BODY} characters)`);

// Last write wins: there is no baseBody here, so no conflict check.
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!getNote(id)) return fail(404, "not found");

  const declared = Number(req.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) return tooLong();

  const read = await readRawText(req.body);
  if ("error" in read) return read.error === "too-large" ? tooLong() : fail(400, "body is not valid UTF-8");

  const { text } = read;
  if (!text.trim()) return fail(400, "body required");
  if (text.length > MAX_BODY) return tooLong();

  const result = updateNoteBody(id, undefined, text);
  if ("notFound" in result) return fail(404, "not found");
  return new Response(null, { status: 204, headers: SAFE_HEADERS });
}
