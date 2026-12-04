import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { stagePlugin } from "../installer/lib/bundle.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const blob = bytes => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
const posix = process.platform !== "win32";

function files(root, exclude = [], ignoreDependencies = false) {
  const result = Object.create(null);
  function walk(relative = "") {
    for (const name of readdirSync(join(root, relative)).sort()) {
      const path = relative ? `${relative}/${name}` : name;
      if (exclude.includes(path.split("/")[0]) || (ignoreDependencies && path.split("/").includes("node_modules"))) continue;
      const absolute = join(root, path);
      const info = lstatSync(absolute);
      if (info.isDirectory()) walk(path);
      else {
        assert.ok(info.isFile(), `unsupported package entry: ${path}`);
        result[path] = { sha: blob(readFileSync(absolute)), mode: info.mode & 0o111 ? "100755" : "100644" };
      }
    }
  }
  walk();
  return result;
}

function scratch(fn) {
  const root = mkdtempSync(join(tmpdir(), "pstack-package-"));
  try { return fn(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

function run(cwd, executable, args, env = process.env) {
  return execFileSync(executable, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
}

function pack(root, checkout) {
  const out = join(root, "out"), extracted = join(root, "extracted"), home = join(root, "home");
  for (const path of [out, extracted, home]) mkdirSync(path);
  const emptyConfig = join(home, "npmrc");
  writeFileSync(emptyConfig, "");
  const env = { PATH: process.env.PATH, HOME: home, npm_config_userconfig: emptyConfig,
    npm_config_globalconfig: join(home, "global-npmrc"), npm_config_cache: join(home, "cache"), npm_config_offline: "true" };
  writeFileSync(env.npm_config_globalconfig, "");
  const [receipt] = JSON.parse(run(join(checkout, "installer"), "npm", ["pack", "--offline", "--json", "--ignore-scripts=false", "--pack-destination", out], env));
  run(root, "tar", ["-xzf", join(out, receipt.filename), "-C", extracted]);
  return join(extracted, "package", "plugin");
}

function write(root, path, content, mode = 0o644) {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  chmodSync(target, mode);
}

function fixture(root) {
  const checkout = join(root, "checkout");
  for (const path of ["installer/package.json", "installer/scripts/stage.mjs", "installer/lib/bundle.mjs"]) {
    mkdirSync(dirname(join(checkout, path)), { recursive: true });
    copyFileSync(join(repo, path), join(checkout, path));
  }
  write(checkout, "installer/bin/open-pstack.mjs", "#!/usr/bin/env node\n", 0o755);
  for (const name of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos", "NOTICE.md", "NOTICE-skills.md"]) write(checkout, name, "fixture\n");
  write(checkout, "plugins/pstack/.claude-plugin/plugin.json", '{"name":"pstack"}\n');
  write(checkout, "plugins/pstack/skills/poteto-mode/SKILL.md", "# Router\n");
  write(checkout, "plugins/pstack/agents/poteto-agent.md", "# Agent\n");
  write(checkout, "plugins/pstack/hooks/session-start.sh", "#!/bin/sh\nexit 0\n", 0o755);
  write(checkout, "plugins/pstack/assets/binary.png", Buffer.from([0, 255, 7, 128]));
  write(checkout, "plugins/pstack/skills/poteto-mode/node_modules/ignored/index.js", "not shipped\n");
  return checkout;
}

test("existing prepack and native staging preserve fixture bytes and executable modes", { skip: !posix, timeout: 30000 }, () => scratch(root => {
  const checkout = fixture(root);
  const plugin = join(checkout, "plugins/pstack");
  const packed = pack(root, checkout);
  assert.deepEqual(files(packed), files(plugin, [], true));
  const staged = join(root, "native-agy");
  write(staged, "obsolete.txt", "old version\n");
  stagePlugin(packed, staged, { exclude: ["agents"] });
  assert.deepEqual(files(staged), files(plugin, ["agents"], true));
  write(staged, "hooks/session-start.sh", "changed\n");
  assert.throws(() => assert.deepEqual(files(staged), files(plugin, ["agents"], true)));
}));

// Explicit full-checkout gate: package committed source in a disposable archive,
// not the operator's working directory. Never publishes or installs a harness.
test("full npm package plugin matches the committed Git tree", { skip: !posix || process.env.PSTACK_PACKAGE_FULL !== "1", timeout: 120000 }, () => scratch(root => {
  const revision = run(repo, "git", ["rev-parse", "HEAD"]).trim();
  const expected = Object.create(null);
  for (const line of run(repo, "git", ["ls-tree", "-r", "-z", revision, "--", "plugins/pstack"]).split("\0").filter(Boolean)) {
    const match = /^(100644|100755) blob ([0-9a-f]{40})\tplugins\/pstack\/(.+)$/.exec(line);
    assert.ok(match, `unsupported committed plugin entry: ${line}`);
    const [, mode, sha, relative] = match;
    expected[relative] = { sha, mode };
  }
  assert.ok(Object.keys(expected).length > 0, "empty committed plugin tree");
  const checkout = join(root, "checkout"), archive = join(root, "source.tar");
  mkdirSync(checkout);
  run(repo, "git", ["archive", "--format=tar", `--output=${archive}`, revision]);
  run(root, "tar", ["-xf", archive, "-C", checkout]);
  const plugin = join(checkout, "plugins/pstack");
  assert.deepEqual(files(plugin), expected, "Git archive differs from pinned tree");
  const packed = pack(root, checkout);
  assert.deepEqual(files(packed), expected, "npm package differs from pinned plugin tree");
  const staged = join(root, "native-agy");
  stagePlugin(packed, staged, { exclude: ["agents"] });
  assert.deepEqual(files(staged), files(plugin, ["agents"], true));
}));
