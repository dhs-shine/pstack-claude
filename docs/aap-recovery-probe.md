# Codex recovery acceptance probe

This optional fixture reuses the former fork's [probe at bf283e6](https://github.com/dhs-shine/cursor-plugins/blob/bf283e69364580e87f2926b874c3c7260ca47991/scripts/pstack-recovery-probe.mjs). It runs only on an explicit local CLI invocation, not a paid model. It starts a loopback HTTP Responses provider, uses a new temporary HOME/CODEX_HOME/XDG_CONFIG_HOME/TMPDIR for each case, passes no provider credentials, disables user-config loading, uses ephemeral/read-only sessions, and never prints request bodies or authorization headers. Run on a controlled host with external egress disabled if required: the script alone does not establish a network sandbox for the Codex binary. Stop on a request with an auth header, unexpected path, control failure or timeout. No automatic model retries beyond the specified client fixture settings.

```sh
node tests/manual/codex-recovery-probe.mjs --self-test
node tests/manual/codex-recovery-probe.mjs --run-local-codex
```

The first command checks receipt classification and expected outcomes, not the real client. The second requires a locally installed Codex CLI and runs eight cases: control, transient 503, 429 without advice, transient and persistent 429 with Retry-After, transient and persistent stalled streams, context-window rejection. It records the client version, status sequences, retry timing and completion/failure without credentials. Expected responses are inherited from the historical fixture and may need deliberate adjustment for newer client versions. Keep mismatches as evidence rather than loosening the oracle automatically.

The old C3 receipts are regression references only. The actual new port's native resume/checkpoint pickup, cross-model review, IDE invocation, AGY/Kilo recovery and two-issue no-merge handoff are separate acceptance gates. No Codex client was executed in this increment. The oracle's 57 assertions passed in an isolated JavaScript evaluation of the source's pure functions (array comparison shim for integer status arrays); full Node CLI and host acceptance are pending.
