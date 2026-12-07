#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const paths = {
  kilo: ".kilo/commands/poteto-mode.md",
  codex: ".codex/skills/poteto-mode/SKILL.md",
  antigravity: ".pstack-entry/antigravity/poteto-mode/SKILL.md",
  "antigravity-vscode": ".agent/skills/poteto-mode/SKILL.md",
};
const usage = "Usage: node tools/project-entry.mjs install|status|uninstall <codex|antigravity|antigravity-vscode|kilo> [worktree] | switch <client> <worktree> <previous-port-checkout> | resolve <client> <revision> <worktree>";
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
const gitRaw = (cwd, args) => execFileSync("git", ["--no-replace-objects", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024, env: gitEnv });
const git = (cwd, args) => gitRaw(cwd, args).trim();
const rootOf = cwd => realpathSync(git(cwd, ["rev-parse", "--show-toplevel"]));
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const stat = path => lstatSync(path, { throwIfNoEntry: false });

function fail(message) { throw new Error(message); }

const workflowPaths = ["plugins/pstack", "tools/upstream.json", "tools/project-entry.mjs"];

function verifyWorkflow(revision) {
  const entries = gitRaw(source, ["ls-tree", "-r", "-z", revision, "--", ...workflowPaths]);
  for (const entry of entries.split("\0").filter(Boolean)) {
    const match = /^(100644|100755) blob ([0-9a-f]{40})\t([^\0]+)$/.exec(entry);
    if (!match) fail("Unsupported workflow Git tree entry");
    const [, mode, expected, relative] = match;
    const parts = relative.split("/");
    let path = source;
    for (const part of parts.slice(0, -1)) {
      path = join(path, part);
      if (!stat(path)?.isDirectory()) fail("Modified or redirected workflow directory: " + relative);
    }
    path = join(path, parts.at(-1));
    const info = stat(path);
    if (!info?.isFile() || Boolean(info.mode & 0o111) !== (mode === "100755")) {
      fail("Modified or redirected workflow file: " + relative);
    }
    const bytes = readFileSync(path);
    const actual = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
    if (actual !== expected) fail("Modified workflow blob: " + relative);
  }
}

function checkout(revision) {
  if (rootOf(source) !== source || !/^[0-9a-f]{40}$/.test(revision) || git(source, ["rev-parse", "HEAD"]) !== revision) {
    fail("Port checkout revision differs; use the pinned checkout");
  }
  if (git(source, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching", "--", ...workflowPaths])) {
    fail("Port workflow checkout contains modified or extra files");
  }
  verifyWorkflow(revision);
  const skill = join(source, "plugins/pstack/skills/poteto-mode/SKILL.md");
  if (!stat(skill)?.isFile()) fail("Missing port router");
  const upstream = JSON.parse(readFileSync(join(source, "tools/upstream.json"), "utf8")).components.pstack.sha;
  if (!/^[0-9a-f]{40}$/.test(upstream)) fail("Invalid upstream pin");
  return { revision, upstream, directory: join(source, "plugins/pstack"), router: skill };
}

function entryText(client, project, revision, port = source) {
  if (/[\r\n\x00-\x1f]/.test(port + project)) fail("Unsupported path characters");
  const command = ["node", join(port, "tools/project-entry.mjs"), "resolve", client, revision, project].map(quote).join(" ");
  const header = client === "kilo"
    ? "---\ndescription: Explicit P-stack workflow for this worktree\n---\n"
    : "---\nname: poteto-mode\ndescription: Explicit P-stack workflow for this worktree\ndisable-model-invocation: true\n---\n";
  const mapping = client === "kilo"
    ? "Use Kilo's current native tools, model and permissions. Preserve existing Vertex/ADC configuration. Map only capabilities actually exposed; report missing independent review, background execution or model selection as blocked when required."
    : client === "codex"
      ? "Read references/codex-tools.md beside the returned router. Use current Codex capabilities and permissions; CLI and editor acceptance are separate."
      : "Read references/agy-tools.md beside the returned router. Use only capabilities exposed in this host; CLI and IDE equivalence is not assumed.";
  return header + "\n# Poteto mode\n\nUse only on explicit invocation by the user. From this worktree, run:\n\n```sh\n" + command + "\n```\n\nStop if the command fails. Read the returned router and selected original port playbook. Resolve other skills within the returned directory. " + mapping + " Do not install hooks, change credentials, or bypass native approval. Report verified evidence and capability gaps.\n" + (client === "kilo" ? "\nTask: $ARGUMENTS\n" : "");
}

const codexPolicy = 'interface:\n  display_name: "Poteto mode"\n  short_description: "Run the pinned P-stack playbook for a task"\n  default_prompt: "Use $poteto-mode to choose and run the P-stack playbook for this task."\npolicy:\n  allow_implicit_invocation: false\n';

function registration(client, project, revision, port = source) {
  const files = new Map();
  if (client === "codex") files.set(".codex/skills/poteto-mode/agents/openai.yaml", codexPolicy);
  files.set(paths[client], entryText(client, project, revision, port));
  if (client === "antigravity") files.set(".agents/skills.json", JSON.stringify({ entries: [{ path: dirname(join(project, paths[client])) }] }, null, 2) + "\n");
  return files;
}

function checkedPath(project, relative) {
  const entry = join(project, relative);
  if (git(project, ["ls-files", "--", relative])) fail("Tracked configuration preserved: " + entry);
  let parent = project;
  for (const part of dirname(relative).split("/")) {
    parent = join(parent, part);
    if (stat(parent) && !stat(parent).isDirectory()) fail("Existing non-directory preserved: " + parent);
  }
  return entry;
}

function assertNoLocalCollision(project, client) {
  const alternatives = client === "codex" ? [".agents/skills/poteto-mode/SKILL.md"]
    : client === "antigravity" ? [".agents/skills/poteto-mode/SKILL.md", ".agent/skills/poteto-mode/SKILL.md"]
    : client === "antigravity-vscode" ? [".agents/skills/poteto-mode/SKILL.md", ".agents/skills.json"] : [];
  for (const relative of alternatives) {
    const path = checkedPath(project, relative);
    if (stat(path)) fail("Competing project registration preserved: " + path);
  }
}

// Do not silently inherit companion instructions or executables in a managed skill.
// Empty directories left by an uninstall are harmless; every file must be owned.
function assertSkillContents(project, files) {
  const skill = [...files.keys()].find(path => path.endsWith("/SKILL.md"));
  if (!skill) return;
  const root = dirname(skill);
  checkedPath(project, skill);
  const allowed = new Set(files.keys());
  function walk(relative) {
    const info = stat(join(project, relative));
    if (!info) return;
    if (!info.isDirectory()) fail("Existing non-directory preserved: " + relative);
    for (const name of readdirSync(join(project, relative))) {
      const child = relative + "/" + name;
      const item = stat(join(project, child));
      if (item?.isDirectory() && [...allowed].some(path => path.startsWith(child + "/"))) walk(child);
      else if (!allowed.has(child) || !item?.isFile()) fail("Foreign skill content preserved: " + child);
    }
  }
  walk(root);
}

function inspect(project, files) {
  assertSkillContents(project, files);
  const entries = [];
  for (const [relative, content] of files) {
    const entry = checkedPath(project, relative);
    const existing = stat(entry);
    if (existing && (!existing.isFile() || readFileSync(entry, "utf8") !== content)) fail("Existing configuration preserved: " + entry);
    entries.push({ entry, content, exists: Boolean(existing) });
  }
  if (entries.some(e => e.exists) && !entries.every(e => e.exists)) fail("Partial registration preserved; inspect all managed files before retrying");
  return entries;
}

function publish(entry, content, replace = false) {
  mkdirSync(dirname(entry), { recursive: true });
  const temp = mkdtempSync(join(dirname(entry), ".pstack-stage-"));
  try {
    const file = join(temp, "entry");
    writeFileSync(file, content, { flag: "wx" });
    if (replace) renameSync(file, entry);
    else linkSync(file, entry);
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

function withProjectLock(project, fn) {
  const lock = join(project, ".pstack-entry-lock");
  if (git(project, ["ls-files", "--", ".pstack-entry-lock"])) fail("Tracked lock path preserved");
  try { mkdirSync(lock); } catch (error) {
    if (error.code === "EEXIST") fail("Project registration is locked; inspect any interrupted operation");
    throw error;
  }
  try { return fn(); } finally { rmdirSync(lock); }
}

function manage([action, client, cwd = ".", ...extra]) {
  if (process.platform === "win32") fail("Project entries require a POSIX host");
  if (action === "resolve") {
    if (!Object.hasOwn(paths, client) || extra.length !== 1 || !/^[0-9a-f]{40}$/.test(cwd)) fail(usage);
    const project = rootOf(process.cwd());
    if (project !== realpathSync(extra[0])) fail("Wrong project worktree");
    if (stat(join(project, ".pstack-entry-lock"))) fail("Project registration is locked; retry after the operation completes");
    const pin = checkout(cwd);
    assertNoLocalCollision(project, client);
    if (!inspect(project, registration(client, project, cwd)).every(e => e.exists)) fail("Project registration is not active");
    return pin;
  }
  if (!["install", "status", "uninstall", "switch"].includes(action) || !Object.hasOwn(paths, client) || extra.length !== (action === "switch" ? 1 : 0) || cwd.startsWith("-")) fail(usage);
  const project = rootOf(cwd);
  if (project === source) fail("Use a separate target worktree");
  const entry = join(project, paths[client]);
  const revision = git(source, ["rev-parse", "HEAD"]);
  const files = registration(client, project, revision);
  if (action === "status") {
    if (stat(join(project, ".pstack-entry-lock"))) fail("Project registration is locked; retry after the operation completes");
    assertNoLocalCollision(project, client);
    const installed = inspect(project, files).every(e => e.exists);
    return { ...checkout(revision), entry, installed, changed: false };
  }
  return withProjectLock(project, () => {
    if (action !== "uninstall") assertNoLocalCollision(project, client);
    if (action === "switch") {
      const previous = rootOf(extra[0]);
      if (previous === source) fail("Switch requires a separate previous port checkout");
      const previousRevision = git(previous, ["rev-parse", "HEAD"]);
      const before = registration(client, project, previousRevision, previous);
      const old = inspect(project, before);
      if (!old.every(e => e.exists)) fail("Previous registration not installed");
      const pin = checkout(revision);
      for (const [relative, content] of files) {
        if (relative !== paths[client] && before.get(relative) !== content) fail("Switch would change registration metadata; use an explicit reinstall");
      }
      // Only the workflow pointer changes; the discovery metadata stays stable.
      publish(entry, files.get(paths[client]), true);
      return { ...pin, entry, previousRevision, installed: true, changed: true };
    }
    const entries = inspect(project, files);
    const installed = entries.every(e => e.exists);
    if (action === "uninstall") {
      if (installed) for (const item of [...entries].reverse()) unlinkSync(item.entry);
      return { entry, changed: installed };
    }
    const pin = checkout(revision);
    if (installed) return { ...pin, entry, installed, changed: false };
    const created = [];
    try {
      // Publish Codex opt-out before its skill, AGY discovery after its skill.
      for (const item of entries) { publish(item.entry, item.content); created.push(item); }
    } catch (error) {
      for (const item of created.reverse()) if (stat(item.entry)?.isFile() && readFileSync(item.entry, "utf8") === item.content) unlinkSync(item.entry);
      throw error;
    }
    return { ...pin, entry, installed: true, changed: true };
  });
}

try { console.log(JSON.stringify(manage(process.argv.slice(2)))); }
catch (error) { console.error(error.stderr?.trim() || error.message); process.exitCode = 1; }
