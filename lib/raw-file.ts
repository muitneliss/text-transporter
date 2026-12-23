export type RawView = "text" | "markdown";

const MAX_NAME_BYTES = 120;
const MAX_LINE_CHARS = 300;
const MAX_LINES = 400;
const FALLBACK_NAME = "note";

const SHEBANG_EXT: [RegExp, string][] = [
  [/\b(ba|z|da|k)?sh$/, ".sh"],
  [/\bpython[\d.]*$/, ".py"],
  [/\b(node|deno|bun)$/, ".js"],
  [/\bruby$/, ".rb"],
  [/\bperl$/, ".pl"],
];

// Each language lists line-level signals. A language needs several distinct ones to win,
// and every pattern is matched against one capped line, so cost stays linear in the input.
const LANGS: Record<string, RegExp[]> = {
  py: [
    /^def \w+\(.*\)( ?-> ?[\w.\[\], |]+)?:\s*$/,
    /^class \w+(\(.*\))?:\s*$/,
    /^(from [\w.]+ import \w|import \w+( as \w+)?\s*$)/,
    /^if __name__ == ["']__main__["']:/,
    /^\s+(elif .+|else|try|finally|except\b.*|with .+ as \w+):\s*$/,
    /^\s+self\.\w+ = /,
    /^\s*(print|len|range)\(.*\)\s*$/,
  ],
  js: [
    /^\s*(const|let|var) \w+ = /,
    /^\s*(async )?function \*?\w*\(.*\)\s*\{/,
    /\) => [{(\w]/,
    /^\s*import .+ from ["']/,
    /^\s*(module\.exports|export (default|const|function|class)\b)/,
    /\bconsole\.(log|error)\(/,
    /\brequire\(["']/,
  ],
  go: [
    /^package \w+\s*$/,
    /^func (\(\w+ \*?\w+\) )?\w+\(.*\)/,
    /^import (\(|")/,
    /^\s*\w+(, \w+)* := /,
    /\bfmt\.\w+\(/,
    /^type \w+ (struct|interface) \{/,
  ],
  rs: [
    /^\s*(pub )?fn \w+(<.*>)?\(.*\)/,
    /^\s*(pub )?(struct|enum|impl|trait) \w+/,
    /^\s*use \w+(::\w+)+/,
    /^\s*let (mut )?\w+(: [\w<>&']+)? = /,
    /\b(println|vec|format)!\(?\[?/,
    /^\s*(pub )?mod \w+/,
  ],
  css: [
    /^[.#@]?[\w-]+([\s,>+~.#:\w-]*)\{\s*$/,
    /^\s+[a-z-]+: [^;]+;\s*$/,
    /^\}\s*$/,
    /^@(media|import|font-face|keyframes)\b/,
  ],
  sql: [
    /^\s*SELECT\b/,
    /^\s*FROM \w+/,
    /^\s*(WHERE|GROUP BY|ORDER BY|HAVING|LIMIT)\b/,
    /^\s*(INNER |LEFT |RIGHT )?JOIN \w+/,
    /^\s*(INSERT INTO|UPDATE \w+ SET|DELETE FROM|CREATE TABLE|ALTER TABLE|DROP TABLE)\b/,
    /^\s*VALUES\b/,
  ],
};

const TS_ONLY: RegExp[] = [
  /^\s*(export )?(interface|type) \w+(<.*>)?( =|\s*\{)/,
  /^\s*(export )?(enum|declare|namespace) \w+/,
  /\w: (string|number|boolean|unknown|any)\b/,
  /\bas (const|string|number|unknown)\b/,
];

const NEEDED = 3;
const FENCE = /^\s*(```|~~~)/;

function score(lines: string[], patterns: RegExp[]) {
  let n = 0;
  for (const p of patterns) if (lines.some((l) => p.test(l))) n++;
  return n;
}

// Structure that only a prose document has: lists and quotes at column 0, sub-headings.
// Comment-style `# x` lines are not counted, as code uses them too.
const MARKDOWN_LINE = /^(([-*+]|\d{1,3}[.)]) \S|> |#{2,6} \S)/;

type Detected = { ext: string | null; syntax: boolean };

// `syntax` means the first line is only format syntax (shebang, doctype, `{`), so it can't name the file.
function detect(body: string): Detected {
  const head = body.replace(/^\uFEFF/, "").trimStart();
  if (!head) return { ext: null, syntax: false };

  if (head.startsWith("#!")) {
    const line = head.slice(0, MAX_LINE_CHARS).split(/\r\n|\r|\n/, 1)[0];
    for (const [re, ext] of SHEBANG_EXT) if (re.test(line)) return { ext, syntax: true };
    return { ext: null, syntax: true };
  }

  if (head[0] === "{" || head[0] === "[") {
    try {
      const parsed = JSON.parse(body);
      if (parsed !== null && typeof parsed === "object") return { ext: ".json", syntax: true };
    } catch {}
    return { ext: null, syntax: false };
  }

  const start = head.slice(0, 200);
  if (/^<!doctype html[\s>]/i.test(start) || /^<html[\s>]/i.test(start)) return { ext: ".html", syntax: true };
  if (/^<\?xml[\s]/i.test(start)) return { ext: ".xml", syntax: true };

  const lines = body
    .slice(0, MAX_LINES * MAX_LINE_CHARS)
    .split(/\r\n|\r|\n/, MAX_LINES)
    .map((l) => l.slice(0, MAX_LINE_CHARS));
  if (lines.some((l) => FENCE.test(l))) return { ext: null, syntax: false };
  if (lines.filter((l) => MARKDOWN_LINE.test(l)).length >= 2) return { ext: null, syntax: false };

  const ts = score(lines, TS_ONLY);
  const scores = Object.entries(LANGS).map(([lang, p]) => [lang, score(lines, p) + (lang === "js" ? ts : 0)] as const);
  const best = scores.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (best[1] < NEEDED) return { ext: null, syntax: false };
  return { ext: best[0] === "js" && ts >= 1 ? ".ts" : `.${best[0]}`, syntax: false };
}

/** The extension (with dot) the content is confidently identified as, or null. */
export function detectExtension(body: string): string | null {
  return detect(body).ext;
}

// Common text/source formats only. No launchers or executables, and no .js: "Node.js" is a title.
const NAMED_EXT = new Set(
  "json yaml yml toml ini csv md markdown txt xml html htm css ts tsx jsx py rs go java c h cpp hpp cs rb php sql swift kt lua".split(" "),
);

const FORBIDDEN = /[\\/:*?"<>|]/g;
// Controls, format characters (zero-width, bidi, BOM), line/paragraph separators, private use.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\uFFFD]/gu;
const RESERVED = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])$/i;

function trimDots(s: string, leading: boolean) {
  let a = 0;
  let b = s.length;
  if (leading) while (a < b && (s[a] === "." || s[a] === " ")) a++;
  while (b > a && (s[b - 1] === "." || s[b - 1] === " ")) b--;
  return s.slice(a, b);
}

function capBytes(s: string, max: number) {
  const enc = new TextEncoder();
  let out = "";
  let bytes = 0;
  for (const { segment } of new Intl.Segmenter().segment(s)) {
    const n = enc.encode(segment).length;
    if (bytes + n > max) break;
    out += segment;
    bytes += n;
  }
  return out;
}

function firstLine(body: string) {
  const text = body.slice(0, 20_000);
  for (const raw of text.split(/\r\n|\r|\n|\u2028|\u2029/)) {
    if (raw.trim()) return raw.slice(0, MAX_LINE_CHARS * 2);
  }
  return "";
}

function cleanStem(s: string) {
  const cleaned = s
    .toWellFormed()
    .replace(/^\s*#{1,6}(\s+|$)/, "")
    .replace(/\s/g, " ")
    .replace(INVISIBLE, "")
    .replace(FORBIDDEN, " ")
    .replace(/\s+/g, " ")
    .normalize("NFC");
  return trimDots(capBytes(trimDots(cleaned, true), MAX_NAME_BYTES), true);
}

/** The download name for a note: sanitized first line plus an extension chosen from content. */
export function rawFileName(body: string, view: RawView = "text"): string {
  const line = firstLine(body).replace(/^\s*#{1,6}(\s+|$)/, "").trim();
  const named = /^\S*\.([A-Za-z0-9]+)$/.exec(line);
  const authored = named && NAMED_EXT.has(named[1].toLowerCase()) ? `.${named[1]}` : null;

  let ext: string;
  let stem: string;
  if (authored) {
    ext = authored;
    stem = cleanStem(line.slice(0, -ext.length));
  } else {
    const detected = detect(body);
    ext = detected.ext ?? (view === "markdown" ? ".md" : ".txt");
    stem = detected.syntax ? "" : cleanStem(line);
    if (stem.length > ext.length && stem.toLowerCase().endsWith(ext)) stem = cleanStem(stem.slice(0, -ext.length));
  }
  if (!stem) stem = FALLBACK_NAME;
  if (RESERVED.test(stem.split(".")[0])) stem = `_${stem}`;
  return `${stem}${ext}`;
}

function asciiFallback(name: string) {
  const ascii = name
    .replace(/[đ]/g, "d")
    .replace(/[Đ]/g, "D")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const dot = ascii.lastIndexOf(".");
  const stem = ascii.slice(0, dot);
  return /[A-Za-z0-9]/.test(stem) ? ascii : `${FALLBACK_NAME}${ascii.slice(dot)}`;
}

/** A Content-Disposition value that is header-safe: ASCII fallback plus the RFC 5987 UTF-8 name. */
export function contentDisposition(name: string): string {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${asciiFallback(name)}"; filename*=UTF-8''${encoded}`;
}
