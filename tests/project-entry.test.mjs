import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("../tools/project-entry.mjs", import.meta.url));
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
function fixture(fn) {
  const root = mkdtempSync(join(tmpdir(), "pstack-entry-"));
  try {
    const source = join(root, "port"), target = join(root, "target"), other = join(root, "other");
    for (const path of [source, target, other]) {
      mkdirSync(path); git(path, "init", "-q");
      git(path, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-qm", "initial");
    }
    const router = join(source, "plugins/pstack/skills/poteto-mode/SKILL.md");
    mkdirSync(join(source, "plugins/pstack/skills/poteto-mode"), { recursive: true });
    mkdirSync(join(source, "tools"));
    writeFileSync(router, "# Router\n");
    writeFileSync(join(source, "tools/upstream.json"), JSON.stringify({ components: { pstack: { sha: "a".repeat(40) } } }));
    const cli = join(source, "tools/project-entry.mjs"); copyFileSync(script, cli);
    git(source, "add", "."); git(source, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "port");
    const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
    const ok = (cwd, ...args) => { const r = run(cwd, ...args); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
    const bad = (cwd, ...args) => { const r = run(cwd, ...args); assert.equal(r.status, 1, r.stdout); return r.stderr; };
    fn({ source, target, other, router, ok, bad });
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("explicit entries are per-worktree, idempotent, and removable", () => fixture(({ target, other, ok }) => {
  for (const client of ["kilo", "antigravity-vscode"]) {
    assert.equal(ok(target, "status", client).installed, false);
    const r = ok(target, "install", client);
    assert.equal(r.changed, true);
    assert.match(readFileSync(r.entry, "utf8"), /only on explicit invocation/);
    assert.equal(ok(target, "install", client).changed, false);
    assert.equal(ok(other, "status", client).installed, false);
    assert.equal(ok(target, "resolve", r.revision, target).router, r.router);
    assert.equal(ok(target, "uninstall", client).changed, true);
    assert.equal(ok(target, "uninstall", client).changed, false);
  }
}));

test("refuses revision drift, source changes, and another worktree", () => fixture(({ target, other, router, ok, bad }) => {
  const r = ok(target, "install", "kilo");
  assert.match(bad(other, "resolve", r.revision, target), /Wrong project/);
  assert.match(bad(target, "resolve", "b".repeat(40), target), /revision differs/);
  writeFileSync(router, "modified\n");
  assert.match(bad(target, "resolve", r.revision, target), /modified or extra/);
}));

test("preserves user configuration and refuses redirected paths", () => fixture(({ target, other, ok, bad }) => {
  const r = ok(target, "install", "kilo");
  writeFileSync(r.entry, "user command\n");
  assert.match(bad(target, "install", "kilo"), /Existing configuration preserved/);
  assert.match(bad(target, "uninstall", "kilo"), /Existing configuration preserved/);
  assert.equal(readFileSync(r.entry, "utf8"), "user command\n");
  symlinkSync(other, join(target, ".agent"), "dir");
  assert.match(bad(target, "install", "antigravity-vscode"), /non-directory preserved/);
}));
