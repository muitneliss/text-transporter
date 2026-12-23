import { NextRequest } from "next/server";
import { getNote } from "@/lib/db";
import { contentDisposition, rawFileName } from "@/lib/raw-file";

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

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const note = getNote(id);
  if (!note) return new Response("not found", { status: 404, headers: SAFE_HEADERS });

  const disposition = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
  return new Response(note.body, {
    headers: {
      ...SAFE_HEADERS,
      "Content-Disposition": contentDisposition(rawFileName(note.body, note.view), disposition),
    },
  });
}
