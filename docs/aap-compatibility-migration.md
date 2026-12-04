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

## First compatibility increment: local explicit entries

The port's native Codex/agy CLI plugins, model mapping, installer, resume.mjs and Autopilot remain the implementation to reuse. The old fork's project-local Kilo and Antigravity VS Code discovery paths are not supplied by this port. The new port-only tool registers **one explicit entry**, pointing at a separate clean, pinned port checkout; it does not copy the skill tree, register a global plugin, add a model sheet, install hooks or change ADC credentials. It uses the old fork's tested discovery paths and non-overwriting publication pattern. The port router and playbooks remain authoritative. AGY IDE uses the existing agy mapping only where actual capabilities match.

From a dedicated port checkout at a committed revision (POSIX shell, Node 22+ and Git):

```sh
node tools/project-entry.mjs install kilo /path/to/project
node tools/project-entry.mjs install antigravity-vscode /path/to/project
node tools/project-entry.mjs status kilo /path/to/project
node tools/project-entry.mjs uninstall kilo /path/to/project
```

Use /poteto-mode explicitly in the target client. Keep the port checkout at the recorded SHA, and keep generated project entries out of Git. To switch revisions, uninstall using the original checkout/revision, then register from a separate new pinned checkout; the old entry is not overwritten. This is a minimal entry mechanism, not the full old bundle manager, an atomic upgrade/rollback manager or a hardened OS sandbox. The resolve command checks actual project root, recorded port HEAD and tracked/untracked/ignored workflow status, not a cryptographic digest of every file or an adversarial local filesystem. Do not run it from a mutable or untrusted source checkout. Existing native installations and hook settings are not modified; a global native plugin may still inject routing. Before acceptance, use a clean client profile or explicitly disable routing with the port's supported settings and verify the ordinary-request negative case. Do not register two competing entries of the same skill.

The fixture tests use real Git temporary repositories and Node 22.16.0: 3/3 passed for per-project install/status/remove, wrong checkout and modified source refusal, preservation of user entries and symlink parent rejection. The remote code/test blobs matched the locally tested Git hashes (4aac216 and 577876c). This does not establish live Kilo/Vertex or AGY IDE execution, actual linked-worktree concurrency, Windows compatibility, full CI or native plugin collision behavior.

## Acceptance and work split

| Area | Authority / next gate |
| --- | --- |
| Official skills, no-prose, Eval | Community sync and generator; full 0.15.51 sync pending |
| Codex CLI/VS Code and agy CLI | Existing native plugins/mappings; verify explicit opt-in, project isolation and existing provider settings |
| Kilo/Vertex and agy VS Code | project-entry.mjs; actual picker, positive/negative invocation, model/permission and worktree checks pending |
| Project pin/upgrade/rollback | Compare existing installer/bundle with former fork; no second generic installer; finish release-level verification and safe switching |
| Resume and Autopilot | Existing port resume/checkpoint and no-merge workflows; re-run former C3 provider failure, independent review and handoff receipts |
| AAP verify-aap and context audit | AAP only; switch controller pin after port acceptance, not before; keep deterministic AAP gates |

No user config, global hooks, main branch, release or AAP deployment changed. Existing original-fork results are historical evidence only. No local upstream clone or Bun in this remote session: full sync remains blocked, not complete.
