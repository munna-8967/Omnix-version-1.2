// OMNIX small patch: (1) notes.tsx Array.isArray guard, (2) rotating home tagline.
// Run from ~/Omnix :  node apply-tagline-notes.mjs        (revert: node apply-tagline-notes.mjs --revert)
import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const notesF = path.join(root, "artifacts/jarvis/src/pages/notes.tsx");
const dashF = path.join(root, "artifacts/jarvis/src/pages/dashboard.tsx");
const revert = process.argv.includes("--revert");
const rd = (f) => fs.readFileSync(f, "utf8");

if (revert) {
  for (const f of [notesF, dashF]) {
    if (fs.existsSync(f + ".tag.bak")) { fs.copyFileSync(f + ".tag.bak", f); console.log("reverted", path.basename(f)); }
    else console.log("no backup for", path.basename(f));
  }
  process.exit(0);
}
for (const f of [notesF, dashF]) if (!fs.existsSync(f)) { console.error("NOT FOUND:", f, "(run from ~/Omnix)"); process.exit(1); }

const edits = [
  [notesF, "const { data: notes, isLoading } = useListNotes();",
   "const { data: rawNotes, isLoading } = useListNotes();\n  const notes = Array.isArray(rawNotes) ? rawNotes : undefined;", "rawNotes"],
  [dashF, "// ─── Dashboard Page ───────────────────────────────────────────────────────────",
`// ─── Rotating tagline (changes on every app reopen / page load) ───────────────
const TAGLINES = [
  "Think clearly. Move forward.",
  "One clear step at a time.",
  "Less noise. More progress.",
  "Ask better. Decide faster.",
  "Small steps, steady momentum.",
  "Focus on what matters next.",
  "Clarity first. Action next.",
  "Turn ideas into progress.",
];
function pickTagline(): string {
  let last = -1;
  try { last = Number(localStorage.getItem("omnix:tagline-index") ?? "-1"); } catch { /* storage blocked */ }
  let i = Math.floor(Math.random() * TAGLINES.length);
  if (TAGLINES.length > 1 && i === last) i = (i + 1) % TAGLINES.length;
  try { localStorage.setItem("omnix:tagline-index", String(i)); } catch { /* ignore */ }
  return TAGLINES[i];
}
const TAGLINE = pickTagline(); // computed once per page load

// ─── Dashboard Page ───────────────────────────────────────────────────────────`, "const TAGLINE ="],
  [dashF, ">Think clearly. Move forward.</p>", ">{TAGLINE}</p>", "{TAGLINE}</p>"],
];
// preflight: every anchor must be present once, or already applied
const pending = [];
for (const [f, from, to, marker] of edits) {
  const t = rd(f);
  if (t.includes(marker)) { console.log("already applied:", path.basename(f), "-", marker); continue; }
  if (t.split(from).length !== 2) { console.error("ANCHOR NOT FOUND (or repeated) in", path.basename(f), "->", from.slice(0, 50)); process.exit(1); }
  pending.push([f, from, to]);
}
for (const f of new Set(pending.map((p) => p[0]))) if (!fs.existsSync(f + ".tag.bak")) fs.copyFileSync(f, f + ".tag.bak");
for (const [f, from, to] of pending) fs.writeFileSync(f, rd(f).replace(from, () => to));
console.log("done. edits applied:", pending.length);
