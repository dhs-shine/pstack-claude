#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const paths = {
  kilo: ".kilo/commands/poteto-mode.md",
  "antigravity-vscode": ".agent/skills/poteto-mode/SKILL.md",
};
const usage = "Usage: node tools/project-entry.mjs install|status|uninstall kilo|antigravity-vscode [worktree] | resolve <revision> <worktree>";
const gitRaw = (cwd, args) => execFileSync("git", ["--no-replace-objects", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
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

function entryText(client, project, revision) {
  if (/[\r\n\x00-\x1f]/.test(source + project)) fail("Unsupported path characters");
  const command = ["node", join(source, "tools/project-entry.mjs"), "resolve", revision, project].map(quote).join(" ");
  const header = client === "kilo"
    ? "---\ndescription: Explicit P-stack workflow for this worktree\n---\n"
    : "---\nname: poteto-mode\ndescription: Explicit P-stack workflow for this worktree\ndisable-model-invocation: true\n---\n";
  const mapping = client === "kilo"
    ? "Use Kilo's current native tools, model and permissions. Preserve existing Vertex/ADC configuration. Map only capabilities actually exposed; report missing independent review, background execution or model selection as blocked when required."
    : "Read references/agy-tools.md beside the returned router. Use only capabilities exposed in this IDE; CLI equivalence is not assumed.";
  return header + "\n# Poteto mode\n\nUse only on explicit invocation by the user. From this worktree, run:\n\n```sh\n" + command + "\n```\n\nStop if the command fails. Read the returned router and selected original port playbook. Resolve other skills within the returned directory. " + mapping + " Do not install hooks, change credentials, or bypass native approval. Report verified evidence and capability gaps.\n" + (client === "kilo" ? "\nTask: $ARGUMENTS\n" : "");
}

function manage([action, client, cwd = ".", ...extra]) {
  if (action === "resolve") {
    if (extra.length || cwd === "." || rootOf(process.cwd()) !== realpathSync(cwd)) fail("Wrong project worktree");
    return checkout(client);
  }
  if (!["install", "status", "uninstall"].includes(action) || !Object.hasOwn(paths, client) || extra.length || cwd.startsWith("-")) fail(usage);
  const project = rootOf(cwd);
  if (project === source) fail("Use a separate target worktree");
  const relative = paths[client];
  const entry = join(project, relative);
  const revision = git(source, ["rev-parse", "HEAD"]);
  const content = entryText(client, project, revision);
  if (git(project, ["ls-files", "--", relative])) fail("Tracked configuration preserved: " + entry);
  let parent = project;
  for (const part of dirname(relative).split("/")) {
    parent = join(parent, part);
    if (stat(parent) && !stat(parent).isDirectory()) fail("Existing non-directory preserved: " + parent);
  }
  const existing = stat(entry);
  if (existing && (!existing.isFile() || readFileSync(entry, "utf8") !== content)) fail("Existing configuration preserved: " + entry);
  if (action === "uninstall") {
    if (existing) unlinkSync(entry);
    return { entry, changed: Boolean(existing) };
  }
  const pin = checkout(revision);
  if (action === "status" || existing) return { ...pin, entry, installed: Boolean(existing), changed: false };
  mkdirSync(dirname(entry), { recursive: true });
  const temp = mkdtempSync(join(dirname(entry), ".pstack-stage-"));
  try {
    const file = join(temp, "entry");
    writeFileSync(file, content, { flag: "wx" });
    linkSync(file, entry);
  } finally { rmSync(temp, { recursive: true, force: true }); }
  return { ...pin, entry, installed: true, changed: true };
}

try { console.log(JSON.stringify(manage(process.argv.slice(2)))); }
catch (error) { console.error(error.stderr?.trim() || error.message); process.exitCode = 1; }
