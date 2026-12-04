#!/usr/bin/env node

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const marker = "PSTACK_RECOVERY_FIXTURE_COMPLETE";
const idleMs = 700;
const deadlineMs = 15_000;
const requestRetries = 1;
const streamRetries = 1;
const retryAdviceSeconds = 1;
// Use a disposable home for every case. Never inherit provider keys, proxy settings or user configuration.
const environmentKeys = ["PATH", "LANG", "LC_ALL", "TERM"];
const environment = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => environmentKeys.includes(key)),
);
const scenarios = [
  { name: "control", outcomes: ["complete"], expectedStatuses: [200], failure: null },
  { name: "transient-503", outcomes: ["unavailable", "complete"], expectedStatuses: [503, 200], failure: null },
  { name: "429-without-advice", outcomes: ["rate-limit", "complete"], expectedStatuses: [429], failure: "http-429" },
  { name: "transient-429-with-advice", outcomes: ["rate-limit", "complete"], expectedStatuses: [429, 200],
    retryAfterSeconds: retryAdviceSeconds, failure: null },
  { name: "persistent-429-with-advice", outcomes: ["rate-limit"], expectedStatuses: [429, 429],
    retryAfterSeconds: retryAdviceSeconds, failure: "http-429" },
  { name: "transient-stall", outcomes: ["stall", "complete"], expectedStatuses: [200, 200], failure: null },
  { name: "persistent-stall", outcomes: ["stall"], expectedStatuses: [200, 200], failure: "stream-timeout" },
  { name: "context-window-rejection", outcomes: ["context-window", "complete"], expectedStatuses: [200],
    failure: "context-window" },
];
const fixtureErrors = {
  "rate-limit": { status: 429, type: "rate_limit_error" },
  unavailable: { status: 503, type: "server_error" },
};

function frame(type, fields) {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
}

async function runCodex(args, cwd, timeoutMs) {
  const started = performance.now();
  const home = join(cwd, "home");
  const config = join(home, ".config");
  const codex = join(home, ".codex");
  const temp = join(cwd, "tmp");
  await Promise.all([config, codex, temp].map(path => mkdir(path, { recursive: true })));
  const child = spawn("codex", args, { cwd, env: { ...environment, HOME: home, CODEX_HOME: codex, XDG_CONFIG_HOME: config, TMPDIR: temp }, stdio: ["ignore", "pipe", "ignore"] });
  let stdout = "";
  let deadlineReached = false;
  let outputLimitReached = false;
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    if (outputLimitReached) return;
    stdout += chunk;
    if (Buffer.byteLength(stdout) > 2 * 1024 * 1024) { outputLimitReached = true; child.kill("SIGKILL"); }
  });
  const deadline = setTimeout(() => {
    deadlineReached = true;
    child.kill("SIGKILL");
  }, timeoutMs);
  try {
    const [exit, signal] = await once(child, "close");
    if (outputLimitReached) throw new Error("Codex fixture output exceeded limit.");
    return { exit, signal, stdout, deadlineReached, durationMs: Math.round(performance.now() - started) };
  } finally {
    clearTimeout(deadline);
  }
}

function parseEvents(stdout) {
  try {
    return stdout.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
  } catch {
    throw new Error("Codex emitted malformed JSON events.");
  }
}

function describeFailure(events) {
  const turnFailure = events.findLast((event) => event.type === "turn.failed");
  const message = turnFailure?.error?.message ?? "";
  if (/context window/i.test(message)) return "context-window";
  if (/\b429\b|rate.limit/i.test(message)) return "http-429";
  if (/idle|timed?\s*out|timeout/i.test(message)) return "stream-timeout";
  return turnFailure ? "other" : null;
}

async function observe({ name, outcomes, retryAfterSeconds }, cwd) {
  const requests = [];
  let catalogRequests = 0;
  let authorizationHeaderObserved = false;
  let unexpectedRequest = false;
  const started = performance.now();
  const server = createServer((request, response) => {
    // Discard the input body without recording its contents or headers.
    request.resume();
    if (request.headers.authorization !== undefined) {
      authorizationHeaderObserved = true;
      response.writeHead(401).end();
      return;
    }
    if (request.method === "GET" && request.url.split("?")[0] === "/v1/models") {
      catalogRequests += 1;
      response.writeHead(404).end();
      return;
    }
    if (request.method !== "POST" || request.url !== "/v1/responses") {
      unexpectedRequest = true;
      response.writeHead(404).end();
      return;
    }

    const index = requests.length;
    const outcome = outcomes[Math.min(index, outcomes.length - 1)];
    const error = fixtureErrors[outcome];
    const attempt = {
      outcome,
      status: error?.status ?? 200,
      startedMs: Math.round(performance.now() - started),
    };
    requests.push(attempt);
    if (error) {
      const headers = { "Content-Type": "application/json" };
      if (retryAfterSeconds !== undefined) {
        headers["Retry-After"] = String(retryAfterSeconds);
        attempt.retryAfterSeconds = retryAfterSeconds;
      }
      response.writeHead(error.status, headers);
      response.end(JSON.stringify({ error: { message: `Fixture HTTP ${error.status}`, type: error.type } }));
      return;
    }

    const id = `resp_pstack_${index + 1}`;
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write(frame("response.created", { response: { id } }));
    if (outcome === "stall") return;
    if (outcome === "context-window") {
      response.end(frame("response.failed", {
        response: {
          id,
          status: "failed",
          error: { code: "context_length_exceeded", message: "Synthetic input rejected." },
        },
      }));
      return;
    }

    const item = {
      id: `msg_pstack_${index + 1}`,
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text: marker, annotations: [] }],
    };
    response.write(frame("response.output_item.done", { item, output_index: 0 }));
    response.end(frame("response.completed", { response: { id, status: "completed", output: [item] } }));
  });

  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const provider = {
      name: "P-stack recovery loopback fixture",
      base_url: `http://127.0.0.1:${server.address().port}/v1`,
      wire_api: "responses",
      requires_openai_auth: false,
      supports_websockets: false,
      request_max_retries: requestRetries,
      stream_max_retries: streamRetries,
      stream_idle_timeout_ms: idleMs,
    };
    const overrides = Object.entries(provider).flatMap(([key, value]) => [
      "-c", `model_providers.pstack_fixture.${key}=${JSON.stringify(value)}`,
    ]);
    const child = await runCodex([
      "exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only",
      "--json", "-m", "pstack-recovery-fixture", "-c", 'model_provider="pstack_fixture"',
      ...overrides, "Reply with the fixture completion marker. Use no tools.",
    ], cwd, deadlineMs);
    const events = parseEvents(child.stdout);
    return {
      name, requests, catalogRequests, authorizationHeaderObserved, unexpectedRequest,
      exit: child.exit, signal: child.signal, deadlineReached: child.deadlineReached,
      durationMs: child.durationMs,
      turnCompleted: events.some((event) => event.type === "turn.completed"),
      markerObserved: events.some((event) => event.type === "item.completed"
        && event.item?.type === "agent_message" && event.item.text === marker),
      failure: describeFailure(events),
    };
  } finally {
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
  }
}

function matchesExpected(result, scenario) {
  const shouldComplete = scenario.failure === null;
  const statuses = result.requests.map((attempt) => attempt.status);
  const [first, retry] = result.requests;
  const expectedDelayMs = scenario.retryAfterSeconds !== undefined
    ? scenario.retryAfterSeconds * 1_000
    : scenario.outcomes[0] === "stall" ? idleMs : 0;
  // Allow rounding and small differences between client and server timing.
  const delayObserved = expectedDelayMs === 0
    || (retry && retry.startedMs - first.startedMs >= expectedDelayMs - 50);
  return isDeepStrictEqual(statuses, scenario.expectedStatuses)
    && Boolean(delayObserved)
    && result.failure === scenario.failure
    && result.exit === (shouldComplete ? 0 : 1)
    && result.turnCompleted === shouldComplete
    && result.markerObserved === shouldComplete
    && result.signal === null
    && result.deadlineReached === false
    && result.authorizationHeaderObserved === false
    && result.unexpectedRequest === false;
}

// This opt-in client probe was adapted from the old fork's scripts/pstack-recovery-probe.mjs.
// It is never invoked by the ordinary test suite or a native model session.
function selfTest() {
  let checks = 0;
  const check = (ok, label) => { if (!ok) throw new Error("Fixture oracle failed: " + label); checks++; };
  for (const scenario of scenarios) {
    const success = scenario.failure === null;
    const delay = scenario.retryAfterSeconds !== undefined ? scenario.retryAfterSeconds * 1000 : idleMs;
    const receipt = {
      requests: scenario.expectedStatuses.map((status, i) => ({status, startedMs: i * delay})),
      failure: scenario.failure, exit: success ? 0 : 1, turnCompleted: success, markerObserved: success,
      signal: null, deadlineReached: false, authorizationHeaderObserved: false, unexpectedRequest: false,
    };
    check(matchesExpected(receipt, scenario), scenario.name + " positive");
    for (const key of ["deadlineReached", "authorizationHeaderObserved", "unexpectedRequest"]) {
      check(!matchesExpected({...receipt, [key]: true}, scenario), scenario.name + " " + key);
    }
    check(!matchesExpected({...receipt, markerObserved: !success}, scenario), scenario.name + " marker");
    check(!matchesExpected({...receipt, requests: []}, scenario), scenario.name + " requests");
    if (scenario.expectedStatuses.length > 1 && (scenario.retryAfterSeconds !== undefined || scenario.outcomes[0] === "stall")) {
      check(!matchesExpected({...receipt, requests: receipt.requests.map(r => ({...r,startedMs: 0}))}, scenario), scenario.name + " delay");
    }
  }
  check(describeFailure([{type:"turn.failed", error:{message:"HTTP 429"}}]) === "http-429", "429 classification");
  check(describeFailure([{type:"turn.failed", error:{message:"stream timeout"}}]) === "stream-timeout", "timeout classification");
  check(describeFailure([{type:"turn.failed", error:{message:"context window"}}]) === "context-window", "context classification");
  check(describeFailure([]) === null, "no failure");
  let rejected = false;
  try { parseEvents("{bad json}"); } catch { rejected = true; }
  check(rejected, "malformed JSON");
  return checks;
}

async function main() {
  const scratch = await mkdtemp(join(tmpdir(), "pstack-recovery-"));
  try {
    const version = await runCodex(["--version"], await mkdtemp(join(scratch, "version-")), 5_000);
    if (version.exit !== 0 || !/^codex-cli [\d.]+[\w.-]*\s*$/.test(version.stdout)) {
      throw new Error("Could not verify the Codex CLI version.");
    }
    const cases = [];
    for (const scenario of scenarios) {
      const result = await observe(scenario, await mkdtemp(join(scratch, "case-")));
      const matched = matchesExpected(result, scenario);
      cases.push({ ...result, matchesExpected: matched });
      if (!matched) process.exitCode = 1;
      if (result.authorizationHeaderObserved || result.unexpectedRequest || result.deadlineReached
        || (scenario.name === "control" && !matched)) {
        process.exitCode = 1;
        break;
      }
    }
    console.log(JSON.stringify({
      client: version.stdout.trim(), requestRetries, streamRetries, idleMs, deadlineMs, cases,
    }, null, 2));
  } finally {
    await rm(scratch, { recursive: true });
  }

}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--self-test") {
  console.log(JSON.stringify({mode:"oracle-only",checks:selfTest(),clientExecuted:false}));
} else if (args.length === 1 && args[0] === "--run-local-codex") {
  await main();
} else {
  console.error("Usage: node tests/manual/codex-recovery-probe.mjs --self-test | --run-local-codex");
  process.exitCode = 2;
}
