import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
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
  for (const client of ["kilo", "antigravity-vscode", "codex", "antigravity"]) {
    assert.equal(ok(target, "status", client).installed, false);
    const r = ok(target, "install", client);
    assert.equal(r.changed, true);
    assert.match(readFileSync(r.entry, "utf8"), /only on explicit invocation/);
    assert.equal(ok(target, "install", client).changed, false);
    assert.equal(ok(other, "status", client).installed, false);
    assert.equal(ok(target, "resolve", client, r.revision, target).router, r.router);
    assert.equal(ok(target, "uninstall", client).changed, true);
    assert.equal(ok(target, "uninstall", client).changed, false);
  }
}));

test("refuses revision drift, source changes, and another worktree", () => fixture(({ target, other, router, ok, bad }) => {
  const r = ok(target, "install", "kilo");
  assert.match(bad(other, "resolve", "kilo", r.revision, target), /Wrong project/);
  assert.match(bad(target, "resolve", "kilo", "b".repeat(40), target), /revision differs/);
  writeFileSync(router, "modified\n");
  assert.match(bad(target, "resolve", "kilo", r.revision, target), /modified or extra/);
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


test("checks committed bytes even when Git status hides a changed file", () => fixture(({ source, target, router, ok, bad }) => {
  const r = ok(target, "install", "kilo");
  const relative = "plugins/pstack/skills/poteto-mode/SKILL.md";
  git(source, "update-index", "--assume-unchanged", relative);
  writeFileSync(router, "hidden modification\n");
  assert.equal(git(source, "status", "--porcelain"), "");
  assert.match(bad(target, "resolve", "kilo", r.revision, target), /Modified workflow blob/);
  git(source, "update-index", "--no-assume-unchanged", relative);
  writeFileSync(router, "# Router\n");
  git(source, "update-index", "--skip-worktree", relative);
  writeFileSync(router, "hidden sparse modification\n");
  assert.equal(git(source, "status", "--porcelain"), "");
  assert.match(bad(target, "resolve", "kilo", r.revision, target), /Modified workflow blob/);
}));

test("rejects changed mode and redirected committed files even with hidden status", () => fixture(({ source, target, router, ok, bad }) => {
  const r = ok(target, "install", "kilo");
  const relative = "plugins/pstack/skills/poteto-mode/SKILL.md";
  git(source, "update-index", "--assume-unchanged", relative);
  chmodSync(router, 0o755);
  assert.match(bad(target, "resolve", "kilo", r.revision, target), /Modified or redirected workflow file/);
  unlinkSync(router);
  const replacement = join(source, "replacement");
  writeFileSync(replacement, "# Router\n");
  symlinkSync(replacement, router);
  assert.match(bad(target, "resolve", "kilo", r.revision, target), /Modified or redirected workflow file|modified or extra/);
}));

test("linked worktrees stay independent and a pinned revision can be restored", () => fixture(({ source, target, ok, bad }) => {
  const linked = join(target, "..", "linked");
  git(target, "worktree", "add", "--detach", linked, "HEAD");
  const r = ok(target, "install", "kilo");
  assert.equal(ok(linked, "status", "kilo").installed, false);
  assert.match(bad(linked, "resolve", "kilo", r.revision, target), /Wrong project/);
  const next = join(source, "..", "port-next");
  git(source, "worktree", "add", "--detach", next, "HEAD");
  const nextRouter = join(next, "plugins/pstack/skills/poteto-mode/SKILL.md");
  writeFileSync(nextRouter, "# Next router\n");
  git(next, "add", ".");
  git(next, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "next");
  const nextCli = join(next, "tools/project-entry.mjs");
  const runNext = (...args) => spawnSync(process.execPath, [nextCli, ...args], { cwd: target, encoding: "utf8" });
  assert.equal(runNext("install", "kilo").status, 1);
  ok(target, "uninstall", "kilo");
  const installed = runNext("install", "kilo");
  assert.equal(installed.status, 0, installed.stderr);
  assert.notEqual(JSON.parse(installed.stdout).revision, r.revision);
  assert.equal(runNext("uninstall", "kilo").status, 0);
  assert.equal(ok(target, "install", "kilo").revision, r.revision);
}));


test("Codex metadata opts out of implicit invocation; AGY CLI manifest points only to local wrapper", () => fixture(({ target, ok }) => {
  const codex = ok(target, "install", "codex");
  assert.match(readFileSync(join(codex.entry, "../agents/openai.yaml"), "utf8"), /allow_implicit_invocation: false/);
  const agy = ok(target, "install", "antigravity");
  const manifest = JSON.parse(readFileSync(join(target, ".agents/skills.json"), "utf8"));
  assert.deepEqual(manifest, { entries: [{ path: join(agy.entry, "..") }] });
}));

test("refuses competing, partial and locked registrations without overwriting", () => fixture(({ target, ok, bad }) => {
  const agy = ok(target, "install", "antigravity");
  assert.match(bad(target, "install", "antigravity-vscode"), /Competing project registration/);
  ok(target, "uninstall", "antigravity");
  writeFileSync(join(target, ".agents/skills.json"), '{"entries":[]}');
  assert.match(bad(target, "install", "antigravity"), /Existing configuration preserved/);
  assert.equal(readFileSync(join(target, ".agents/skills.json"), "utf8"), '{"entries":[]}');
  const codex = ok(target, "install", "codex");
  unlinkSync(join(codex.entry, "../agents/openai.yaml"));
  assert.match(bad(target, "install", "codex"), /Partial registration/);
  assert.match(bad(target, "uninstall", "codex"), /Partial registration/);
  mkdirSync(join(target, ".pstack-entry-lock"));
  assert.match(bad(target, "install", "kilo"), /registration is locked/);
}));

test("switch and rollback replace only the pinned pointer and reject wrong ownership", () => fixture(({ source, target, other, ok }) => {
  const first = ok(target, "install", "codex");
  const metadataPath = join(first.entry, "../agents/openai.yaml");
  const metadata = readFileSync(metadataPath, "utf8");
  const previous = readFileSync(first.entry, "utf8");
  const next = join(source, "..", "next-port");
  git(source, "worktree", "add", "--detach", next, "HEAD");
  writeFileSync(join(next, "plugins/pstack/skills/poteto-mode/SKILL.md"), "# New router\n");
  git(next, "add", ".");
  git(next, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "next");
  const cli = join(next, "tools/project-entry.mjs");
  const runNext = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: target, encoding: "utf8" });
  assert.equal(runNext("switch", "codex", target, other).status, 1);
  assert.equal(readFileSync(first.entry, "utf8"), previous);
  const switched = runNext("switch", "codex", target, source);
  assert.equal(switched.status, 0, switched.stderr);
  assert.notEqual(JSON.parse(switched.stdout).revision, first.revision);
  assert.equal(readFileSync(metadataPath, "utf8"), metadata);
  assert.equal(ok(target, "switch", "codex", target, next).revision, first.revision);
  assert.equal(readFileSync(first.entry, "utf8"), previous);
  assert.equal(readFileSync(metadataPath, "utf8"), metadata);
}));


test("cached project entry stops resolving after uninstall or pin switch", () => fixture(({ source, target, ok, bad }) => {
  const old = ok(target, "install", "kilo");
  ok(target, "resolve", "kilo", old.revision, target);
  ok(target, "uninstall", "kilo");
  assert.match(bad(target, "resolve", "kilo", old.revision, target), /not active/);
  ok(target, "install", "kilo");
  const next = join(source, "..", "next-port");
  git(source, "worktree", "add", "--detach", next, "HEAD");
  writeFileSync(join(next, "plugins/pstack/skills/poteto-mode/SKILL.md"), "# New router\n");
  git(next, "add", ".");
  git(next, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "next");
  const cli = join(next, "tools/project-entry.mjs");
  const runNext = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: target, encoding: "utf8" });
  const switched = runNext("switch", "kilo", target, source);
  assert.equal(switched.status, 0, switched.stderr);
  assert.match(bad(target, "resolve", "kilo", old.revision, target), /Existing configuration preserved/);
  const revision = JSON.parse(switched.stdout).revision;
  assert.equal(runNext("resolve", "kilo", revision, target).status, 0);
  mkdirSync(join(target, ".pstack-entry-lock"));
  assert.match(runNext("resolve", "kilo", revision, target).stderr, /registration is locked/);
}));

test("ignores inherited Git context overrides when finding source and target", () => fixture(({ source, target, other, ok }) => {
  const r = ok(target, "install", "codex");
  const cli = join(source, "tools/project-entry.mjs");
  const child = spawnSync(process.execPath, [cli, "resolve", "codex", r.revision, target], {
    cwd: target, encoding: "utf8", env: { ...process.env, GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other, GIT_INDEX_FILE: join(other, ".git/index") },
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(JSON.parse(child.stdout).revision, r.revision);
}));


test("foreign companion files are not inherited, overwritten or removed", () => fixture(({ target, ok, bad }) => {
  const r = ok(target, "install", "codex");
  const foreign = join(r.entry, "../instructions.md");
  writeFileSync(foreign, "user instructions\n");
  for (const args of [["install", "codex"], ["status", "codex"], ["uninstall", "codex"], ["resolve", "codex", r.revision, target]]) {
    assert.match(bad(target, ...args), /Foreign skill content preserved/);
  }
  assert.equal(readFileSync(foreign, "utf8"), "user instructions\n");
  unlinkSync(foreign);
  ok(target, "uninstall", "codex");
  ok(target, "install", "codex");
}));

test("unexpected nested and redirected skill contents fail closed", () => fixture(({ target, other, ok, bad }) => {
  const r = ok(target, "install", "antigravity-vscode");
  const nested = join(r.entry, "../scripts");
  mkdirSync(nested);
  writeFileSync(join(nested, "extra.mjs"), "// user file\n");
  assert.match(bad(target, "resolve", "antigravity-vscode", r.revision, target), /Foreign skill content preserved/);
  rmSync(nested, { recursive: true });
  symlinkSync(other, nested, "dir");
  assert.match(bad(target, "status", "antigravity-vscode"), /Foreign skill content preserved/);
  unlinkSync(nested);
  mkdirSync(join(target, ".pstack-entry-lock"));
  assert.match(bad(target, "status", "antigravity-vscode"), /registration is locked/);
}));
