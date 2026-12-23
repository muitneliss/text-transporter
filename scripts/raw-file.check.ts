import assert from "node:assert/strict";
import { contentDisposition, detectExtension, rawFileName } from "../lib/raw-file.ts";

const name = (body: string, view: "text" | "markdown" = "text") => rawFileName(body, view);

// Detection: strong signals only.
assert.equal(name('{"a": 1, "b": [true, null]}'), "note.json");
assert.equal(detectExtension('{"a": 1}'), ".json");
assert.equal(detectExtension("[1, 2, 3]"), ".json");
assert.equal(detectExtension("[x] buy milk\n[ ] call mum"), null, "checklists are not JSON");
assert.equal(detectExtension("{not json}"), null);
assert.equal(detectExtension("123"), null, "a bare number is not an object or array");
assert.equal(name("#!/bin/bash\necho hi"), "note.sh");
assert.equal(detectExtension("#!/bin/bash\nset -e\necho hi"), ".sh");
assert.equal(detectExtension("#!/usr/bin/env python3\nprint(1)"), ".py");
assert.equal(detectExtension("#!/usr/bin/env node\nconsole.log(1)"), ".js");
assert.equal(detectExtension("#!/usr/bin/awk -f\n{ print }"), null);
assert.equal(detectExtension("<!DOCTYPE html>\n<html><body>x</body></html>"), ".html");
assert.equal(detectExtension("<html lang=en>\n<body></body></html>"), ".html");
assert.equal(detectExtension("<b>bold</b> text"), null, "a stray tag is not a page");
assert.equal(detectExtension('<?xml version="1.0"?>\n<a/>'), ".xml");

const PY = "import os\n\ndef main(argv):\n    print(len(argv))\n\nif __name__ == '__main__':\n    main([])\n";
const GO = 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hi")\n}\n';
const RS = 'use std::io;\n\nfn main() {\n    let mut s = String::new();\n    println!("hi");\n}\n';
const JS = 'const x = require("fs");\nfunction add(a, b) {\n  return a + b;\n}\nconsole.log(add(1, 2));\n';
const TS = "interface P { x: number }\nconst p: P = { x: 1 };\nexport const f = (n: number) => n + 1;\n";
const CSS = ".a {\n  color: red;\n}\n\n#b > p {\n  margin: 0;\n}\n";
const SQL = "SELECT id, name\nFROM users\nWHERE id = 1\nORDER BY name;\n";
assert.equal(detectExtension(PY), ".py");
assert.equal(detectExtension(GO), ".go");
assert.equal(detectExtension(RS), ".rs");
assert.equal(detectExtension(JS), ".js");
assert.equal(detectExtension(TS), ".ts");
assert.equal(detectExtension(CSS), ".css");
assert.equal(detectExtension(SQL), ".sql");

// False positives: prose, notes and Markdown must stay .txt / .md.
const PROSE = [
  "Remember to use const x = 1 and function foo() { } in the demo, then console.log(it).",
  "Select the items from the list where it applies, then order by date.",
  "Shopping list:\n- milk\n- eggs\n- bread\n\nTodo: call mum",
  "name: Alice\nage: 30\nemail: a@b.c\nnotes: likes tea",
  "Meeting notes\n\ndef: a thing that is defined\nclass: group of things\nimport: bring in",
  "Dear team,\n\nPlease review the func. The package arrived.\nfn: unknown\n",
  "# Title\n\n```js\nconst a = 1;\nfunction f() {}\nconsole.log(a);\n```\n",
];
for (const p of PROSE) {
  assert.equal(detectExtension(p), null, `prose misdetected: ${JSON.stringify(p)}`);
  assert.ok(name(p).endsWith(".txt"), p);
}
assert.ok(name("# Title\n\n```js\nconst a = 1;\nfunction f() {}\nconsole.log(a);\n```\n", "markdown").endsWith(".md"));
assert.equal(name("plain prose", "markdown"), "plain prose.md");
assert.equal(name(PY, "markdown"), "import os.py", "clear code wins over the Markdown view");
assert.equal(name('{"a":1}', "markdown"), "note.json", "JSON beats the Markdown view");

// Markdown documents stay .md in both views, even with unfenced code snippets.
const DOC = "# Setup guide\n\n## Install\n\n- run the installer\n- restart\n\nThen call:\n\n    def main(argv):\n        print(len(argv))\n    class A:\n        pass\n\n1. first\n2. second\n\n> note: be careful\n";
for (const v of ["text", "markdown"] as const) {
  assert.equal(detectExtension(DOC), null);
  assert.equal(name(DOC, v), v === "markdown" ? "Setup guide.md" : "Setup guide.txt");
}
assert.equal(name("# Notes\n\n- a\n- b\n\nimport os\nprint(1)\n", "markdown"), "Notes.md");

// A first line that is itself a file name wins over detection and the view.
assert.equal(name("a.json\nhello", "markdown"), "a.json");
assert.equal(name("config.yaml\nname: x\n"), "config.yaml");
assert.equal(name("# README.md\nbody"), "README.md");
assert.equal(name("main.rs\n" + PY), "main.rs");
assert.equal(name("Main.java\nclass Main {}"), "Main.java");
assert.equal(name("  notes.txt  \nbody", "markdown"), "notes.txt");
assert.equal(name("evil.exe\nbody"), "evil.exe.txt");
for (const x of ["run.bat", "a.cmd", "s.ps1", "x.command", "y.scr", "l.lnk", "Node.js", "Next.js"])
  assert.equal(name(`${x}\nbody`), `${x}.txt`, x);
assert.equal(name("remember to edit config.yaml\nbody"), "remember to edit config.yaml.txt");
assert.equal(name("my notes.json\nbody"), "my notes.json.txt", "whitespace means it is a title");
assert.equal(name("con.json\nx"), "_con.json");
assert.equal(name(".json\nx"), "note.json");
{
  const long = name(`${"é".repeat(500)}.yaml\nx`);
  assert.ok(long.endsWith(".yaml") && new TextEncoder().encode(long).length <= 130, "cap keeps the extension");
}
assert.equal(name("a/b\u202e.json\nx"), "a b.json.txt");

// First line that is only syntax has no usable title.
assert.equal(name("#!/bin/bash\necho hi"), "note.sh");
assert.equal(name("#!/usr/bin/awk -f\n{ print }"), "note.txt");
assert.equal(name("#!/opt/weird\nx", "markdown"), "note.md");
assert.equal(name("<!DOCTYPE html>\n<html></html>"), "note.html");
assert.equal(name("<html lang=en>\n<body></body></html>"), "note.html");
assert.equal(name('<?xml version="1.0"?>\n<a/>'), "note.xml");
assert.equal(name('{"a": 1}'), "note.json");
assert.equal(name("[1, 2]"), "note.json");
assert.equal(name("{not json}\nbody"), "{not json}.txt");

// Naming.
assert.equal(name("Hello world\nsecond"), "Hello world.txt");
assert.equal(name("\n\n  \t\n  Third line wins  \nx"), "Third line wins.txt");
assert.equal(name("# Heading one\nbody", "markdown"), "Heading one.md");
assert.equal(name("### Deep\nbody"), "Deep.txt");
assert.equal(name("Xin chào thế giới\nnội dung"), "Xin chào thế giới.txt");
assert.equal(name("Tiếng Việt".normalize("NFD")), "Tiếng Việt.txt", "output is NFC");
assert.equal(name("script.py\n" + PY.slice(10)), "script.py", "no doubled extension");
assert.equal(name("a.json\n" + '{"a":1}'), "a.json");
assert.equal(name("notes.txt\nbody"), "notes.txt");
assert.equal(name("NOTES.TXT\nbody"), "NOTES.TXT");
assert.equal(name('{"a":1}\n').endsWith(".json"), true);

for (const unsafe of ["\u202e\u200b\u0000\u0007", "///\\\\", "...", "###", ":*?\"<>|"])
  assert.equal(name(`${unsafe}\nreal body`), "note.txt", `unsafe-only line ${JSON.stringify(unsafe)}`);
assert.equal(name("a/b\\c:d*e?f\"g<h>i|j"), "a b c d e f g h i j.txt");
assert.equal(name("evil\u202etxt.exe"), "eviltxt.exe.txt", "bidi override cannot disguise the extension");
assert.equal(name("zero\u200bwidth\u2060join\ufeff"), "zerowidthjoin.txt");
assert.equal(name("...hidden file."), "hidden file.txt");
assert.equal(name("trailing dots... \n"), "trailing dots.txt");
assert.equal(name("tab\tand\u00a0nbsp   spaces"), "tab and nbsp spaces.txt");
assert.equal(name("\ufeffBOM first line\nx"), "BOM first line.txt");
assert.equal(name("a\u2028b"), "a.txt", "U+2028 ends the line");
for (const r of ["CON", "nul", "Aux", "COM1", "lpt9", "con.txt", "COM\u00b2"])
  assert.match(name(`${r}\nx`), /^_/, `reserved ${r}`);
assert.equal(name("CONSOLE\nx"), "CONSOLE.txt");
assert.equal(name("nul\n" + PY.slice(10)), "_nul.py");

// CR/LF and quotes in the first line never reach a header.
const nasty = 'He said "hi"\r\nSet-Cookie: x=1\r\nbody';
assert.equal(name(nasty), "He said hi.txt");
const cd = contentDisposition(name(nasty));
assert.ok(!/[\r\n]/.test(cd));
assert.equal(cd, `inline; filename="He said hi.txt"; filename*=UTF-8''He%20said%20hi.txt`);
assert.equal(contentDisposition('a"b\\c%.txt'), `inline; filename="a_b_c_.txt"; filename*=UTF-8''a%22b%5Cc%25.txt`, "even a raw quote cannot break out");
assert.equal(
  contentDisposition("Xin chào.txt"),
  `inline; filename="Xin chao.txt"; filename*=UTF-8''Xin%20ch%C3%A0o.txt`,
);
assert.equal(
  contentDisposition("đường đi.md"),
  `inline; filename="duong di.md"; filename*=UTF-8''%C4%91%C6%B0%E1%BB%9Dng%20%C4%91i.md`,
);
assert.equal(contentDisposition("日本語.txt"), `inline; filename="note.txt"; filename*=UTF-8''%E6%97%A5%E6%9C%AC%E8%AA%9E.txt`);
assert.equal(contentDisposition("it's (a) *b* 100%.txt").includes("%27"), true);
assert.ok(!/[^\x20-\x7e]/.test(contentDisposition("é\u{1f600}.txt")));

// Length: UTF-8 bytes stay well under 255 and no code point is split.
for (const unit of ["a", "é", "日", "\u{1f600}", "e\u0301"]) {
  const n = name(unit.repeat(500));
  const bytes = new TextEncoder().encode(n).length;
  assert.ok(bytes <= 125, `${JSON.stringify(unit)} -> ${bytes} bytes`);
  assert.equal(n, n.toWellFormed());
  assert.equal(n, n.normalize("NFC"));
}
assert.ok(new TextEncoder().encode(contentDisposition(name("\u{1f600}".repeat(500)))).length < 1200);

// Linear on hostile input.
const HOSTILE = [
  "a".repeat(100_000),
  " ".repeat(50_000) + "x",
  ".".repeat(100_000) + "a",
  "def a(" + "):  ".repeat(25_000),
  "{".repeat(100_000),
  "[".repeat(100_000),
  "<html" + " ".repeat(99_000),
  "SELECT ".repeat(14_000),
  "x => ".repeat(20_000),
  ("fn a(" + "<".repeat(100) + "\n").repeat(900),
  "\n".repeat(100_000) + "x",
  "a:\n".repeat(33_000),
  "\u202e".repeat(100_000),
];
for (const h of HOSTILE) {
  const t = Date.now();
  rawFileName(h);
  rawFileName(h, "markdown");
  assert.ok(Date.now() - t < 500, `slow on ${JSON.stringify(h.slice(0, 20))}: ${Date.now() - t}ms`);
}

// SQL needs a real leading statement plus structure; prose with SQL words stays prose.
const SQL_YAML = "name: nightly-report\nquery: |\n  SELECT id, email\n  FROM users\n  WHERE active = true\n";
const SQL_PROSE = "Database troubleshooting\nSELECT failed because the connection timed out.\nFROM identifies the source of this error.\nWHERE should we look next?\n";
const SQL_PROSE2 = "SELECT failed because the connection timed out.\nFROM identifies the source of this error.\nWHERE should we look next?\nORDER BY priority;\n";
for (const b of [SQL_YAML, SQL_PROSE, SQL_PROSE2]) {
  assert.equal(detectExtension(b), null, JSON.stringify(b));
  assert.ok(name(b).endsWith(".txt") && name(b, "markdown").endsWith(".md"), b);
}
assert.equal(detectExtension(SQL), ".sql");
assert.equal(detectExtension("-- report\nSELECT id, name\nFROM users\nWHERE id = 1\nORDER BY name;\n"), ".sql");
assert.equal(detectExtension("SELECT *\nFROM users\nWHERE id = 1\nORDER BY id\n"), ".sql");

// Embedded code: the container wins.
const WORKFLOW = [
  "name: CI", "on: [push]", "jobs:", "  test:", "    steps:",
  "      - uses: actions/github-script@v7", "        with:", "          script: |",
  "            const x = require('fs');", "            function add(a, b) {", "              return a + b;", "            }",
  "            console.log(add(1, 2));",
  "      - run: |", "          def main(argv):", "              print(len(argv))",
  "          import os", "          if __name__ == '__main__':", "              main([])", "",
].join("\n");
assert.equal(detectExtension(WORKFLOW), null);
assert.equal(detectExtension("# ci\n" + WORKFLOW), null, "a leading comment does not hide the YAML");
assert.equal(detectExtension("---\n" + WORKFLOW), null);
const GRAPHQL = "type Query {\n  user(id: ID!): User\n}\n\nenum Role {\n  ADMIN\n}\n\ninterface Node {\n  id: ID!\n}\n";
const PROTO = 'syntax = "proto3";\n\nmessage User {\n  string name = 1;\n}\n\nenum Role {\n  ADMIN = 0;\n}\n';
assert.equal(detectExtension(GRAPHQL), null);
assert.equal(detectExtension(PROTO), null);
assert.equal(detectExtension(TS), ".ts");

// Syntax-only lines are not file names; URLs and paths are not file names.
assert.equal(name("#!/opt/tools/run.py\nprint(1)"), "note.txt");
assert.equal(name("#!/usr/bin/env python3\nprint(1)"), "note.py");
assert.equal(name("https://example.com/foo.html\nbody"), "https example.com foo.html.txt");
assert.equal(name("C:\\dir\\a.json\nbody"), "C dir a.json.txt");
assert.equal(name("docs/readme.md\nbody"), "docs readme.md.txt");
assert.equal(name("deploy.sh\necho hi"), "deploy.sh");
assert.equal(name("My notes.md\nbody"), "My notes.md.txt");

// Shebang interpreter comes from the command, not the last word.
assert.equal(detectExtension("#!/bin/bash -e\necho"), ".sh");
assert.equal(detectExtension("#!/usr/bin/python3 -u\nprint(1)"), ".py");
assert.equal(detectExtension("#!/usr/bin/env -S python3 -u\nprint(1)"), ".py");
assert.equal(detectExtension("#!/usr/bin/env -S node --flag\nx"), ".js");
assert.equal(detectExtension("#!/usr/bin/env FOO=1 bash\nx"), ".sh");
assert.equal(detectExtension("#!/bin/sh -x python\nx"), ".sh");
assert.equal(detectExtension("#!/usr/bin/env\nx"), null);

// A BOM does not hide JSON; detection only, the name stays the fallback.
assert.equal(name('\ufeff{"a":1}'), "note.json");
assert.equal(detectExtension('\ufeff[1,2]'), ".json");

// First non-blank line has no window.
assert.equal(name("\n".repeat(20001) + "Actual title\nbody"), "Actual title.txt");
assert.equal(name(" \n".repeat(60_000) + "Late title"), "Late title.txt");

// Hostile CSS-shaped input stays fast.
for (const h of ["a ".repeat(50_000) + "{", ("a".repeat(300) + " ,.#:\n").repeat(400), ".a" .repeat(50_000)]) {
  const t = Date.now();
  rawFileName(h);
  assert.ok(Date.now() - t < 500, `css hostile: ${Date.now() - t}ms`);
}

// YAML containers with quoted or indented keys, and block scalars anywhere.
const JS_BLOCK = '  const x = require("fs");\n  function run() {\n    console.log(x);\n  }\n';
const QUOTED = '"name": CI\nscript: |\n' + JS_BLOCK;
const INDENTED = ("name: CI\nscript: |\n" + JS_BLOCK).replace(/^/gm, "  ");
const LATE_BLOCK = "const a = require('fs');\nconsole.log(a);\nfunction f() {\n  return 1;\n}\nnotes: >-\n";
for (const b of [QUOTED, INDENTED, "- name: x\n  run: |\n" + JS_BLOCK, "'name': CI\nrun: >2\n" + JS_BLOCK, LATE_BLOCK]) {
  assert.equal(detectExtension(b), null, JSON.stringify(b));
  assert.ok(name(b).endsWith(".txt") && name(b, "markdown").endsWith(".md"), b);
}
assert.equal(detectExtension(JS), ".js");
assert.equal(detectExtension(PY), ".py");

// Only -S, -i, -- and VAR=value are skipped after env; any other option gives no extension.
assert.equal(name("#!/usr/bin/env -S -C /opt/node python3 -u\nx"), "note.txt");
assert.equal(name("#!/usr/bin/env -u FOO python3\nx"), "note.txt");
assert.equal(detectExtension("#!/usr/bin/env -i -S python3 -u\nx"), ".py");
assert.equal(detectExtension("#!/usr/bin/env -- bash\nx"), ".sh");
assert.equal(detectExtension("#!/usr/bin/env A=1 B=2 node\nx"), ".js");

console.log("raw-file check passed");
