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

### Active-entry resolution and package acceptance

The second registration format adds the client to the resolve command. A new wrapper must still match the active registration's exact bytes and metadata when resolved; a cached wrapper using this format is refused after uninstall or switch, and an in-progress registration lock is refused. Git queries remove inherited GIT_* variables so the source and target cannot accidentally resolve another worktree. This is an entry-time check, not a sandbox or revocation of instructions already read by an agent. Pre-existing wrappers from earlier experimental commits use the old resolve command and cannot be retroactively revoked; uninstall with the original checkout and reinstall the new format. Project entries are POSIX-only. Actual Node/Git tests: 11/11 passed, tested blobs a89208cc968826c7ecf9682bfbb038268acc73b7 and 88caa73053cc9fce409b457178139e703199c0ab.

The upstream `open-pstack` installer is a machine-level installer. Its native registry hardcodes michael-denyer/pstack-claude for Codex, Claude, Pi, OpenCode and other remote install commands; invoking that installer is not a pinned installation of this fork. Preserve those community commands and use the project-entry tool for the fork's explicit project-local path. Do not change the npm package name, release version, marketplace, provider configuration or global installation as a side effect. The existing stagePlugin function is reused for packaging verification, not duplicated or repurposed as a global installer. Distribution of this fork as a separate package or native marketplace requires an explicit release identity and acceptance decision.

New offline package gate, from a trusted checkout:

```sh
node --test tests/project-package.test.mjs
PSTACK_PACKAGE_FULL=1 node --test tests/project-package.test.mjs
```

The first test copies the existing package.json, prepack stage.mjs and bundle.mjs into a disposable synthetic repository, runs real offline npm pack with an isolated npm home/config, extracts the resulting package, compares exact plugin path/blob/mode sets (including binary bytes and executable scripts), verifies dependency exclusion, and uses the existing AGY stagePlugin exclusion of agents. The second gate archives the committed source, compares it to the Git tree, runs the same pack and checks every committed plugin file plus staged AGY tree. It requires Git, Node, npm and tar, no model calls, and never installs or publishes a package. Both modes passed on synthetic repositories using Node 22.16.0, npm 10.9.2 and Git 2.47.3; the tested packaging sources matched remote blob hashes. The full fork tree currently has 688 plugin files / 4,628,306 bytes in Git metadata, but has not been packaged in this environment. Full release parity is therefore pending. The tests prove byte/mode staging behavior, not native plugin activation or compatibility.

### Managed skill directory ownership

The project-entry tool now inspects the managed skill directory itself as well as the entry and discovery metadata. Foreign companion files, unexpected nested directories and redirected paths are preserved but cause install/status/resolve/uninstall/switch to fail closed. The known empty directories left after uninstall are permitted. A status read during a cooperating installer's lock is refused. This is a local ownership check, not a proof that a client's global catalog is empty, nor an OS sandbox or protection from a noncooperating concurrent writer. The full Node/Git fixture suite passed 13/13 on Node 22.16.0/Git 2.47.3. Tested source and test Git blobs: 5eed3d8fe96ffecd835d53b7fba7f174bfe0726a and 9ae43c1bf0eca3eecab055c85486168c95170657. Earlier counts in this document are historical increments. The full real plugin package has not been verified: the public pinned archive could not be fetched in this environment.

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


### Complete upstream tree delta and remaining local sync gates

2026-12-04 static preflight, before any full synchronization. Community main was rechecked at `46aeee2de99972fe3ca6b977f9804c648e40d2e3`; it has not advanced beyond the 0.9.175 baseline. Compare the complete, non-truncated official Git trees at `ca782ed8b3c2c521cead8e1720d55c3a5dbf2347` (0.15.48) and `aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb` (0.15.51), including mode and blob identity. There are 554 → 643 upstream pstack files, 102 changed paths, 97 within the existing component exclude policy (89 added, 8 modified); 5 excluded documentation/manifest paths. This is complete tree metadata, not a full sync.

| In-scope group | Paths | Bytes at new pin |
| --- | ---: | ---: |
| no-prose | 1 | 4,332 |
| poteto-help | 2 | 19,820 |
| poteto-mode Eval | 1 | 4,185 |
| Statechart skill, reference and CLI/worker | 4 | 32,518 |
| Lean implementation | 22 | 203,759 |
| Statechart tests/corpus | 67 | 231,812 |

In addition to the six earlier Markdown preflight files, apply the existing exact sync.mjs substitution and denylist functions to all 22 new Lean implementation files and the two modified Statechart CLI/worker files fetched at the target commit. The 24 paths have zero substitutions and zero denylist hits (V8 execution). The known two Markdown hits remain unresolved, not waived. The other 67 test/corpus paths are inventoried but not individually passed through substitution/denylist here. This scan precedes deriveSkill, three-way merge, filesystem and generated checks. No port pin or policy file was edited.

**New sync-specific acceptance findings:**
- `tools/generate.mjs::slashCommands` checks that every public skill appears once in the editorial table in `docs/reference.md`. New no-prose needs a reviewed row as part of the sync, not a premature row while the old skill tree is pinned. Review public skill metadata and explicit-only host behavior separately; generation deliberately strips disable-model-invocation.
- Resolve the `.cursor/rules` inventory mention without losing the ability to audit actual Cursor files. Resolve the poteto-help URL in its declared fork with the existing three-way merge. Do not weaken the global denylist or add an unmatched rule at the old pin.
- New `skills/statechart/scripts/lean/ir.ts` pins Lean v4.34.1. `run.ts` tries LEAN_SYSROOT, then matching lean/lake on PATH, then mise where/install using platform-specific checksum-pinned assets. This is not just a Markdown change: use a disposable checkout and an already approved local toolchain for live acceptance. Review the explicit installation permission and process environment, termination, replay/custom-extractor behavior before running arbitrary project inputs. Do not auto-install globally or invoke Lean merely to register P-stack. Preserve the existing TLA+ path. No Lean toolchain was installed here.

**Execution order for the local operator:** work in a clean isolated worktree of this integration branch; confirm the intended HEAD, preserve the previous port. Fetch community upstream and use its accepted sync if available; otherwise run the existing `bun tools/sync.mjs pstack aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb --dry-run` and resolve all conflicts, denied tokens, undeclared/stale forks and new catalog entries using the existing rules. Run the real sync, not a manual pin bump, then the generator and rule checks documented above, full Bun suite, `node --test tests/project-entry.test.mjs`, `PSTACK_PACKAGE_FULL=1 node --test tests/project-package.test.mjs`, and `node tests/manual/codex-recovery-probe.mjs --self-test`. Check Statechart replay/corpus and approved-toolchain tests using their actual test commands after sync. Verify installed native clients separately (including explicit invocation, ordinary-request non-activation, worktree isolation, rollback, and actual recovery); the opt-in `--run-local-codex` probe is not run here.

Keep the community port as orchestration authority. No new runner. Direct GitHub clone still fails DNS in the isolated environment and Bun is unavailable; full sync and real package/host tests remain local gates. No merge, deployment or release authorized.

## Local synchronization plan

The isolated port checkout started clean at `369a592d33efb17add4974ac5aa5aa9bd3b42a07`. Community main `51e1a458782fabcf84b437286a4f44ce758d254e` still pins 0.15.48. Official main reports 0.15.51, and the release revision named above reports the same version. Use the release revision for this branch's sync. Official P-stack's LICENSE blob is unchanged between the two pins.

The full sync dry run against the official Git clone exited 1 with a denylist hit in the new no-prose inventory and one three-way merge conflict in the declared poteto-help fork. Use a no-prose-only substitution that preserves inventory of both Cursor project subdirectories while describing them as audit inputs. Resolve poteto-help by retaining the community help mapping and adding the upstream Statechart and no-prose guidance. Add the no-prose command row for generation and record licensing attribution and the sync result. Keep the Team Kit and Thermos pins.

Use the repo's Bun 1.4.4 in a local tool directory. Bun 1.3.8 could read the root lockfile but rejected version 2 of the frozen plugins lockfile. Run the full sync, generator, rule and fork checks, and package and registration suites. Exercise update and rollback with two different committed pins, and run Statechart tests with the approved local toolchain where available. These checks cover source and fixture behavior. Ordinary-request non-activation and recovery need individual native-host evidence. The project entry publishes only the explicit router and keeps the rest of the port checkout outside the project's discovery paths. A failed sync leaves the old pin in place. Until host acceptance, leave AAP's live guard and existing pin in place.

### Fixture follow-up

The 0.15.51 source sync generated successfully at `d42c1fe`. The full local Bun suite exposed missing Codex guidance for no-prose's principle reference, a release fragment slug with periods, and a stale release-job test. Add a no-prose row in the existing Codex per-skill mapping so the generator stamps the standard preamble and readers can resolve the hidden principle leaf. Preserve standard project activation metadata. Rename the fragment to a valid slug. Mark Node setup and project-entry fixtures as runnable after the release guard fails, and extend its exact test expectation to cover both steps. Check the generator, all fork declarations and the original invariant tests. Resource-contention fixture timeouts are measured separately using the existing 30-second worktree-suite setting.

The `8471e2e` full Bun run passed 2,950 tests and isolated two failures. Both require skills covered by the Codex notes to also carry Antigravity and Copilot notes. Add the matching no-prose entries there and regenerate the corresponding preambles. Keep the existing principle lookup and explicit project entry behavior and rerun the mapping checks and full suite.

### Local verification checkpoint

The official 0.15.51 source pin and cross-client No prose mappings are verified at port `1bd5b1d`. The full Bun suite ran 3,266 tests with 2,952 passed, 314 skipped and zero failures. The generator and targeted cross-client suite passed. Real Lean 4.34.1 corpus and extraction tests passed 18/18. The pinned TLC/Java 21 pipeline and child-environment tests passed 16/16.

At `8471e2e`, full project package parity passed 2/2, project entry passed 13/13, and the four project-local entry types installed, switched between real pins, rolled back and uninstalled. The Codex CLI loopback retry passed all eight scenarios on version 0.169.0. Native CLI and VS Code's bundled app-server each discovered the fixture's explicit entry with networking disabled. This checks registration discovery. Provider execution and session recovery in the editors, Antigravity and Kilo Vertex remain pending. The AAP live guard stays enabled.
