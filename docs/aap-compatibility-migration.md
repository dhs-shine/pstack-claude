# AAP compatibility migration

Tracking: [AAP #132](https://github.com/dhs-shine/ai-assistant-platform/issues/132), [#103](https://github.com/dhs-shine/ai-assistant-platform/issues/103). Keep the existing port architecture and sync tooling. The former [cursor-plugins fork at bf283e6](https://github.com/dhs-shine/cursor-plugins/tree/bf283e69364580e87f2926b874c3c7260ca47991) is a regression baseline, not a second source of maintained skills. Keep MIT notices.

## Synchronize before claiming the new upstream version

Base port 0.9.175 at 46aeee2de99972fe3ca6b977f9804c648e40d2e3 is pinned to official P-stack 0.15.48 at ca782ed8b3c2c521cead8e1720d55c3a5dbf2347. Target is 0.15.51 at aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb. The 102 changed upstream pstack paths include 93 statechart paths and nine other files (including manifests, documentation, no-prose and Eval). Do not update only tools/upstream.json or copy selected skills and call it a full sync.

Use the existing [CONTRIBUTING.md](../CONTRIBUTING.md) sync procedure in a disposable clean worktree with Bun and a full upstream clone:

```sh
bun install --frozen-lockfile
bun tools/sync.mjs pstack aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb --dry-run
bun tools/sync.mjs pstack aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb
```

Resolve every conflict and denylist failure; keep each deliberate fork in tools/forks.json and update substitutions only when needed. Inspect no-prose registration and explicit-only expectations, Eval transcript mapping and same-model replicates, counterbalancing/dropouts, Lean statechart files and runtime requirements. Do not silently expand team-kit or thermos pins. Run the existing generator, rule and fixture checks:

```sh
bun tools/generate.mjs
bun tools/generate.mjs --check
bun tools/sync.mjs --check-rules
bun install --frozen-lockfile --cwd plugins
bun test tests/
node --test tests/project-entry.test.mjs
```

Follow the contribution guide for change fragments, nested tool dependencies, CI and release checks. If the community upstream publishes the full sync first, integrate that reviewed commit rather than maintaining a second translation. No new release number or pin has been published in this increment.

## Project-local explicit entries

The port's native Codex/agy CLI plugins, model mapping, installer, resume.mjs and Autopilot remain the implementation to reuse. The old fork's project-local discovery paths and explicit-only registration are preserved for Codex CLI/editor, AGY CLI/editor and Kilo. The new port-only tool registers **one explicit entry**, pointing at a separate clean, pinned port checkout; it does not copy the skill tree, register a global plugin, add a model sheet, install hooks or change ADC credentials. It uses the old fork's tested discovery paths and non-overwriting publication pattern. The port router and playbooks remain authoritative. AGY IDE uses the existing agy mapping only where actual capabilities match.

From a dedicated port checkout at a committed revision (POSIX shell, Node 22+ and Git):

```sh
node tools/project-entry.mjs install codex /path/to/project
node tools/project-entry.mjs install kilo /path/to/project
# Choose one AGY registration per worktree until live coexistence is proven.
node tools/project-entry.mjs install antigravity /path/to/project
# Or: node tools/project-entry.mjs install antigravity-vscode /path/to/project
node tools/project-entry.mjs status kilo /path/to/project
node tools/project-entry.mjs uninstall kilo /path/to/project
```

Use `$poteto-mode` in Codex and `/poteto-mode` in AGY or Kilo explicitly. Keep the port checkout at the recorded SHA and keep generated entries out of Git. For Codex, the project entry includes `agents/openai.yaml` with `allow_implicit_invocation: false`; for AGY CLI, a project `.agents/skills.json` points only to the pinned wrapper in `.pstack-entry/antigravity/poteto-mode`. An existing foreign manifest is preserved, not merged. Known alternative registrations, partial registrations and a competing local operation are rejected. An interrupted operation can leave a lock or partial files; inspect them manually before retrying. The tool does not change global configuration or detect every possible native plugin/skill already loaded by the client.

With the clients idle, prepare a separate trusted clean checkout of the desired revision, then use its tool to switch from the previous one:

```sh
node /path/to/new-port/tools/project-entry.mjs switch codex /path/to/project /path/to/old-port
# Rollback: reverse the two checkout locations.
node /path/to/old-port/tools/project-entry.mjs switch codex /path/to/project /path/to/new-port
```

The switch checks exact old registration bytes and unchanged discovery metadata, verifies the new checkout, and renames only the main wrapper within its directory. Cooperating installers use a project-local lock. This is atomic for one entry, not a multi-client or crash-durable release transaction; an adversarial concurrent editor is outside its trust boundary. Registrations from a different template generation require explicit uninstall using the original checkout, then reinstall. The installer does not modify Git ignore files, provider settings, native plugin manifests, or hooks. The source check compares committed workflow bytes/modes with Git blobs even when index flags hide changes. Use a dedicated trusted checkout without ignored dependency/generated files under the plugin tree; packaged releases and dependency staging parity remain separate acceptance work.

For native plugin installations, the port's existing `PSTACK_SESSION_HOOK=off` or model-sheet `session hook: off` setting disables automatic routing injection; this does not itself guarantee the skill is never selected implicitly. Do not install competing native and project entries in the same host profile. Verify actual ordinary-request and explicit-invocation behavior for each CLI/IDE, without changing existing permissions. For a clean profile, use native configuration documented by that client, not a newly invented runner.

Actual Node 22.16.0/Git fixtures: 9/9 passed, including four registration targets, linked worktree isolation, Git index flags, symlink/mode refusal, Codex policy file, AGY manifest, conflict/partial/lock rejection and atomic pointer switch/rollback. Tested remote blobs: `f82e7d5bb00328227045053e82a5ef08141cb92c`, `d2cda052451cfb9a5a5821e7af54d9065f5fc23c`. This does not establish actual native skill discovery or non-activation, Windows behavior, release artifact parity, concurrent external edits or whole-port CI.

## Upstream 0.15.51 preflight (partial)

Used the existing sync.mjs parseSubstitutions/applySubstitutions/denylistHits functions from the exact port source, in an isolated JS evaluator, on six official target files. Before generator stamping:

| Target path under pstack | Existing substitutions | Denylist hits |
| --- | ---: | --- |
| skills/no-prose/SKILL.md | 1 | 1: .cursor/rules path |
| skills/poteto-mode/playbooks/eval.md | 4 | 0 |
| skills/poteto-help/SKILL.md | 6 | 1: Cursor documentation URL |
| skills/poteto-help/references/recipes.md | 1 | 0 |
| skills/statechart/SKILL.md | 0 | 0 |
| skills/statechart/references/render.md | 0 | 0 |

Resolve the new no-prose rule inventory wording while keeping real Cursor rules in audit scope; the denylist is about untranslated host instructions, not suppressing legitimate files. Inspect the existing poteto-help fork and three-way merge before changing its URL wording. Keep no-prose/controller subject isolation and same-model comparisons; do not make a new always-on policy. The generator intentionally removes upstream disable-model-invocation on public skills, so explicit-only project wrappers and negative controls remain important. Any new scoped substitution must be added together with the full sync and validated by --check-rules, which rejects unmatched rules at the old pin. Statechart Lean scripts and the remaining changed paths were not checked in this partial preflight. This is not a dry-run of the full syncComponent, a generated-tree check or a version upgrade. The port pin remains 0.15.48.

The draft PR's temporary CI preview runs the existing sync/generate in a disposable checkout and captures all repository diffs except the nested upstream clone. It does not push or release. Remove the preview before final integration.

## Acceptance and work split

| Area | Authority / next gate |
| --- | --- |
| Official skills, no-prose, Eval | Community sync and generator; full 0.15.51 sync pending |
| Codex CLI/VS Code and agy CLI | Existing native mappings plus project-entry; actual host acceptance and global plugin collision checks pending |
| Kilo/Vertex and agy VS Code | project-entry.mjs; actual picker, positive/negative invocation, model/permission and worktree checks pending |
| Project pin/upgrade/rollback | Single-entry pinned pointer switch and rollback tested; packaged release parity and native installation integration pending |
| Resume and Autopilot | Existing port resume/checkpoint and no-merge workflows; [opt-in recovery probe](aap-recovery-probe.md) ported, actual C3 client and handoff receipts pending |
| AAP verify-aap and context audit | AAP only; switch controller pin after port acceptance, not before; keep deterministic AAP gates |

No user config, global hooks, main branch, release or AAP deployment changed. Existing original-fork results are historical evidence only. No local upstream clone or Bun in this remote session: full sync remains blocked, not complete.
