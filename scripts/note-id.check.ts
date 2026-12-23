import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(path.join(tmpdir(), "note-id-check-"));
process.env.DATA_DIR = dir;

const { createNote, deleteNote, getNote, setColor, setPinned, setView, updateNoteBody } = await import("../lib/db.ts");

// The ID, and the text behind it, survive every kind of change.
{
  const note = createNote("tester", "v1", "yellow");
  const id = note.id;
  const same = (body: string) => {
    const n = getNote(id);
    assert.equal(n?.id, id);
    assert.equal(n?.body, body);
  };

  const a = updateNoteBody(id, "v1", "v2");
  assert.ok("ok" in a && a.note.id === id);
  same("v2");
  const b = updateNoteBody(id, undefined, "v3");
  assert.ok("ok" in b && b.note.id === id);
  same("v3");
  assert.equal(setColor(id, "blue")?.id, id);
  same("v3");
  assert.equal(setPinned(id, true)?.id, id);
  same("v3");
  assert.equal(setView(id, "markdown")?.id, id);
  same("v3");
  const c = updateNoteBody(id, "stale", "rejected");
  assert.ok("conflict" in c && c.current.id === id);
  same("v3");
  assert.equal(setPinned(id, false)?.id, id);
  assert.equal(setView(id, "text")?.id, id);
  same("v3");
}

// Saving a draft as a new note is a separate note; the original is untouched.
{
  const original = createNote("tester", "mine", "yellow");
  updateNoteBody(original.id, "mine", "theirs");
  const copy = createNote("tester", "my draft", "yellow");
  assert.notEqual(copy.id, original.id);
  assert.equal(getNote(original.id)?.body, "theirs");
  assert.equal(getNote(copy.id)?.body, "my draft");
}

// A deleted ID returns nothing and is never handed out again.
{
  const gone = createNote("tester", "bye", "yellow");
  deleteNote(gone.id);
  assert.equal(getNote(gone.id), null);
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) seen.add(createNote("tester", `n${i}`, "yellow").id);
  assert.equal(seen.size, 2000, "created IDs must be unique");
  assert.ok(!seen.has(gone.id), "a deleted ID must not be reused");
  assert.equal(getNote(gone.id), null);
}

// Reopening the database keeps IDs and bodies.
const keep = createNote("tester", "persist me", "green");
updateNoteBody(keep.id, "persist me", "persisted");
(globalThis as unknown as { __db?: DatabaseSync }).__db?.close();
delete (globalThis as unknown as { __db?: DatabaseSync }).__db;
assert.equal(getNote(keep.id)?.id, keep.id);
assert.equal(getNote(keep.id)?.body, "persisted");

// An old-format database (no pinned/view columns) keeps its rows' IDs and bodies on open.
{
  const oldDir = mkdtempSync(path.join(tmpdir(), "note-id-old-"));
  const legacy = new DatabaseSync(path.join(oldDir, "notes.db"));
  legacy.exec(`CREATE TABLE notes (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, body TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT 'yellow', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  legacy.prepare("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?)").run("legacy-id-1", "old", "old body", "pink", 1, 2);
  legacy.prepare("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?)").run("legacy-id-2", "old", "second", "blue", 3, 4);
  legacy.close();

  (globalThis as unknown as { __db?: DatabaseSync }).__db?.close();
  delete (globalThis as unknown as { __db?: DatabaseSync }).__db;
  process.env.DATA_DIR = oldDir;

  const n1 = getNote("legacy-id-1");
  assert.equal(n1?.id, "legacy-id-1");
  assert.equal(n1?.body, "old body");
  assert.equal(n1?.pinned, false);
  assert.equal(n1?.view, "text");
  assert.equal(getNote("legacy-id-2")?.body, "second");
  const u = updateNoteBody("legacy-id-1", "old body", "edited");
  assert.ok("ok" in u && u.note.id === "legacy-id-1");
  assert.equal(getNote("legacy-id-1")?.body, "edited");
}

console.log("note-id.check: ok");
