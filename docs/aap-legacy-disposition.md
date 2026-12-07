# Legacy compatibility disposition (AAP #132)

Audit base: old fork bf283e69364580e87f2926b874c3c7260ca47991 against official base 792440e8a560a4a3f63748cdee70491ecd412982, 35 commits ahead, 0 behind, 35 changed paths; no changes under the old fork's upstream skill tree. New port base 46aeee2de99972fe3ca6b977f9804c648e40d2e3. The following accounts for every changed path, but is a path/feature review, not a line-by-line equivalence proof.

| Old path (or explicit group) | Count | Disposition and authority |
| --- | ---: | --- |
| .github/workflows/validate-plugins.yml; README.md | 2 | Replace with current port CI and README. Preserve project-entry tests and migration guide only. |
| docs/pstack/README.md; c0-design.md; c1-design.md; c2-design.md; compatibility.md | 5 | Historical design reference; use new migration guide and port docs/reference.md. Preserve worktree/discovery/opt-in acceptance. |
| docs/pstack/c1-verification.md; c2-verification.md | 2 | Historical evidence for Codex/AGY/Kilo; repeat against new port, don't copy as new verification. |
| docs/pstack/c3-native-design.md; c3-native-verification.md; c3-native-decisions.tsv; c3-native-receipts.json | 4 | Preserve old receipt set; existing native tool mappings and resume.mjs are authority; repeat native session and independent review. |
| docs/pstack/c3-handoff-design.md; c3-handoff-verification.md; c3-handoff-decisions.tsv; c3-handoff-receipts.json | 4 | Preserve old two-issue handoff evidence. Existing Autopilot workflows have no-merge, patch-id and HEAD gates; test instead of reimplementing. |
| docs/pstack/c3-recovery-design.md; c3-recovery-verification.md; c3-recovery-decisions.tsv; c3-recovery-receipts.json | 4 | Preserve old provider-failure evidence; rerun opt-in loopback probe and checkpoint pickup; never claim provider recovery from synthetic receipts alone. |
| harness/antigravity/poteto-mode/SKILL.md; harness/kilo/poteto-mode.md | 2 | Replaced for project-local AGY VS Code and Kilo by tools/project-entry.mjs; native AGY CLI plugin preferred. Validate actual picker and provider preservation. |
| harness/codex/poteto-mode/SKILL.md; agents/openai.yaml; bundle-paths.mjs; references/codex.md (all relative to harness/codex/poteto-mode/) | 4 | Existing native Codex plugin and codex-tools.md replace tool mapping. Retain the explicit-only project-local entry and discovery requirement as a gap: the native poteto-mode has no agents/openai.yaml opt-in flag and turning off SessionStart alone does not prove implicit invocation is disabled. |
| harness/pstack-source.json | 1 | tools/upstream.json pins each component; separate clean port checkout pins the transformed release. No second sync source lock. |
| scripts/pstack-bundle.mjs; scripts/pstack-bundle.test.mjs | 2 | Existing installer/lib/bundle.mjs stages and swaps shared copies. Project-entry validates committed workflow blobs and supports restoring a prior separate checkout, tested with linked worktrees. Full atomic project release switch and packaged release digest parity still a gap. No generic bundle clone. |
| scripts/pstack-client.mjs; scripts/pstack-client.test.mjs | 2 | Project-entry replaces two local discovery adapters, preserving non-overwriting publication. Native AGY CLI discovery stays in port; its project-only fallback and old .agents/skills.json collision cases remain acceptance gaps. |
| scripts/pstack-codex.mjs; scripts/pstack-codex.test.mjs | 2 | Don't port the old installer wholesale. Explicit-only native or project-local Codex capability must be proven; old registration tests remain reference. |
| scripts/pstack-recovery-probe.mjs | 1 | Port the existing opt-in synthetic HTTP Responses fixture (no new runner) only for native client acceptance; avoid live model use and credentials, repeat exact old scenarios. |
| **Total** | **35** | |

## Important decision: normal development must remain normal

The port's Codex and AGY CLI plugin install exposes SessionStart auto-routing, default on when no sheet exists. Existing session hook off setting is necessary for native plugin use, not sufficient proof of explicit-only invocation: poteto-mode is a discoverable skill, and the generator deliberately removes upstream disable-model-invocation. A project-local entry can avoid global hooks but cannot neutralize separately installed native plugins. Use separate clean host profiles for acceptance, check both explicit invocation and ordinary task negative controls. Do not silently alter a user's global configuration. No claim of explicit-only Codex/AGY until tested on actual host versions.

## This increment

The new project-entry checks real Git blob contents, modes and parent directories against the pinned commit, even when index flags hide dirty files. Actual Node 22.16.0 / Git 2.47.3 fixtures: 6/6 passing, including linked worktrees and manual restoration via a separate pinned checkout. Git blob hashes of tested source and remote source match: 725178343f1e4bf9b96a9b9c66b17b8decdfda4a, 8c426e04261a91c684bcb251252236ae0a9609b0. It is a POSIX trusted-checkout integrity check, not a signature or OS isolation boundary; local concurrent tampering and model-read behavior are not proved.

The migration PR includes a temporary own-fork CI preview using the existing sync/generate tooling in a disposable checkout. It captures logs/patch for review, has read-only permissions, does not push or publish a release, and cannot establish actual migration until conflicts and CI are resolved and committed. Remove preview steps before final integration. No automatic merging.

## Follow-up implementation

The project-entry tool now covers all four registration targets, including the old Codex opt-in metadata and AGY CLI project manifest. Nine real Node/Git fixtures passed. Single-entry switch/rollback uses a separate pinned checkout and one atomic rename; whole-package installation/rollback and actual client acceptance remain gaps. The former provider-failure probe is now ported under tests/manual/; its pure oracle has passed but the native client was not executed. See [migration guide](aap-compatibility-migration.md) for exact current commands, limitations and upstream 0.15.51 preflight. The earlier six-check result above is historical, not the current count.
