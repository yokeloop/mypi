# mypi testing policy

Accepted rules, not a new policy proposal. The architecture and rules were accepted
on 2026-09-30; initial numeric budgets on 2026-10-02 (§11). Local isolation/admission
are implemented; evidence and protection boundaries: [M1-CYCLE](M1-CYCLE.md),
[MCP-CYCLE](MCP-CYCLE.md); initial slice: [M1-IMPLEMENTATION](M1-IMPLEMENTATION.md).
MP-1 translates the active guidance into English without changing budgets, profiles,
runner, admission or review requirements. Historical records in §§9–11 stay verbatim.
The MCP cycle contains limited comparative measurements, not a full p95 baseline.

Basis: [the pinned research report](https://gist.github.com/prineycom/0bce7da0b37ae6f580b292e5d854d528/aaa39187b7aa20722bd4405d431078f7d418297c),
its primary sources, [M0-CONTRACT](M0-CONTRACT.md) and [ARCHITECTURE](ARCHITECTURE.md).
Scope: developing mypi tests before future delegation to units. Accepting this policy
does not authorize implementation or introduce a flow/agent runner. M0 acceptance
and subsequent stack decisions are separate records. Current task-accounting rules
are in [AGENT-WORKFLOW](AGENT-WORKFLOW.md).

For operator-directed checks in a clean test installation, see
[Agent-driven manual acceptance through Herdr](MANUAL-ACCEPTANCE.md). This is a
separate live acceptance procedure, not a third test profile or a replacement for
bounded `verify`, CI or independent review.

## 1. Main conclusion

**Bound execution and maintenance cost while demonstrating additional protection,
not the number of tests.**

The previous project's report described missing boundaries of level, cost and
responsibility: process-based scenario matrices, umbrella tests running other suites,
and a supervisor that added machinery without reducing work. Its reduced suite had
53 files / 436 tests. The reported 73.961 s, 347.41 MiB and 53 kernel tasks describe
one isolated reduced run, not mypi targets. CI used another environment/partly another
revision: no valid percentage speedup follows. That code and local evidence were
not audited here; the dangerous old suite was not run.

Protection needs three independent parts:

1. Execution: enforced resource limits and mandatory test composition.
2. Meaning: review of additional value, sensitivity and maintainability.
3. Future delegation: a small eval set checking agents' compliance with both.

Prompts alone do not protect the machine. Limits alone do not stop thousands of
pointless fast tests. Agent evals do not replace product tests.

## 2. What the sources support, and what they do not

| Source | Useful principle | Limit of the conclusion |
|---|---|---|
| OpenAI harness engineering [1] | Concise AGENTS entry/index; mechanical boundaries; repeated errors become checkable rules | Do not copy a million lines of infrastructure, autonomous until-green loops or flake tolerance |
| Atlassian mutation coverage [2] | Generated tests need value review; generic coverage requests create excess tests; bound analysis | Excess tests remain a known problem; 80% is not our target |
| Meta ACH [3] | Check sensitivity to specific plausible faults | Chosen mutants do not prove completeness; no initial LLM mutation engine |
| Google chapters 11–13 [4–6] | Separate scope/resources; minimum sufficient check; public behavior; cheap real dependencies | Pyramid percentages are not quotas; temp-FS/embedded-DB fast is not strictly Google small |
| Anthropic agent evals [7] | Check actual outcomes, positive/negative controls and grader quality | Nondeterministic evals stay outside ordinary suites; model judges need calibration |
| OpenAI skill evals [8] | Start small, preserve traces/artifacts, check mandatory properties | Roughly 10–20 prompts are a starting scale, not proof of reliability |
| StrykerJS incremental [9] | Bounded mutation analysis may help | Cache misses environment changes; Command runner lacks test-change data; integration is unverified |

The earlier [YM-284 proposal](https://gist.github.com/prineycom/f27b4e019e959c8cf3b8b650f7ac027b)
suggested a manual catalog/resource harness. The later report rejects a second manual
database of derivable facts and a complex supervisor. Do not adopt both proposals.

## 3. Product architecture that permits cheap tests

Use the product's CLI → core → DB/context/Git adapter boundaries, not a parallel
"test architecture".

- Core and CLI parsing are Node APIs. Importing a module must not launch a command,
  network call, process or write to personal home.
- Keep the executable thin: arguments, API call, stdout/stderr and exit code. Do not
  duplicate domain logic in CLI.
- Test rule matrices through public component APIs; public API does not mean subprocess.
- Use real cheap deterministic dependencies: text operations, temp FS and the selected
  embedded DB. Do not build a DB clone just for unit isolation.
- Separate clock/ID/external effects only where needed. No speculative DI framework,
  universal fake runtime or production test hooks.
- Git adapters, CLI packaging and restart need real boundary checks. Mocks do not
  prove commit, durability or launcher correctness.

Use Node.js 24 LTS node:test and node:assert/strict; stack decision:
[M1-DESIGN §11](M1-DESIGN.md#11-принятие-стека). Tests run as JavaScript after tsc;
do not rebuild per file. Pin versions and verify compatibility during authorized setup.
Runner file concurrency bounds its workers, not all descendants/native threads [10].

## 4. Two profiles, not a universal runner

Profiles/commands are implemented; current coverage/limits are recorded in M1-CYCLE
and MCP-CYCLE, the first implementation in M1-IMPLEMENTATION.

| Profile | Allowed | Forbidden |
|---|---|---|
| test/fast/ | Deterministic in-worker checks; small temp FS/embedded DB fixtures; input tables | Child processes in tests or called code, extra workers, network/sockets, LLM/Pi, real sleeps |
| test/boundary/ | Specific real Node CLI/Git/restart boundaries; isolated local data; explicit cleanup; loopback-only HTTP to a server subprocess started from dist (the bwrap netns has only lo) | Nested runners, entire workflow for a local assertion, external network/LLM, personal home, detached processes |

Workers created by the standard runner are not forbidden child spawns from a fast
test; they count toward the total budget. Server-based DB checks belong in boundary,
not a mislabeled fast profile.

- test: quick feedback, not complete acceptance.
- verify: admission + fast + mandatory boundary; required for completion and CI.
- Targeted red→green runs do not replace final verify.
- New test files must belong to a known profile; unknown paths fail discovery rather
  than being silently excluded or added to an expensive glob.
- Golden output files live in test/fixtures/<area>/*.md; admission accepts only that shape outside the profiles and test/support.
- test/support holds shared helpers and the unix socket server fixture that boundary tests start as
  dist/test/support/event-socket-server.js; no test imports it, so no test reaches node:net.
- The HTTP boundary test starts dist/src/cli/main.js serve on 127.0.0.1 port 0 and uses the global fetch; no test imports src/http/serve.ts, so no test reaches node:http.
- Pure web UI logic lives in web/src/shared/lib/ (no React, DOM or Node APIs), is compiled by the root tsc and tested in fast; the UI is typechecked and bundled into dist/ui by pnpm build, its layers checked by .dependency-cruiser.web.cjs in verify, and its behavior accepted on the stand. There is no browser test runner.
- The Rust TUI (tui/) has its own check, not a third node profile: pnpm verify first runs scripts/tui.sh check (cargo fmt, clippy -D warnings, test, build) offline in the bounded mypi-tui-check unit. cargo test runs only in-process unit tests of pure parts (no child processes, sockets or network; private files only in a temp dir); the terminal UI itself is accepted on the stand through Herdr.
- Do not move a mandatory check into opt-in to weaken verification.
- No empty system/evals/future-unit suites in M1. Add profiles with real functionality
  and a separate cost decision.

### Applying profiles to mypi risks

This is a placement guide, not a manual per-file catalog or eight separate runners.

| Risk | Primary cheap check | Necessary real boundary |
|---|---|---|
| Scope/identity/traversal | Core input tables; temp FS symlink/escape and no-write checks | Narrow CLI forwarding/error canary, not every ID through subprocess |
| Scoped warmup | Golden Markdown files in test/fixtures/warmup/ for global/project/task on a temp DB/home; scope priority; errors; 64 KiB entry clipping, invitation lines, the global Focus section (absent file, clipping after the entries), the reports marker; character budget (multi-byte, overflow, range) | CLI text output, MYPI_SCOPE priority and error exit; MCP text |
| Session registry | Fast tests on a temp DB, temp XDG_RUNTIME_DIR and a fake /proc: owner-only files, pid+start liveness, many live records per key, the active session, unregister/forget, tree, nine key-resolution scenarios, permission mode; the `ps` probe with fake `ps` and `kill` (`lstart`/`args` parsing, ESRCH without running `ps`, EPERM as live, another `lstart` as dead, a `ps` failure for a live pid throws and keeps the record, `ps` exit 1 without output plus a repeated ESRCH as not running, permission mode) and the registry directory for darwin and linux | One CLI boundary test with hook stdin, the real /proc on Linux and `ps` on macOS (the `$TMPDIR` fallback without `XDG_RUNTIME_DIR` on macOS); manual stand checklist with Claude Code and Pi versions |
| Claude Code adapter | Shape of .mcp.json and .claude/settings.json; allow list equals the MCP tool list | Manual stand checklist with the Claude Code version (approval, warmup on start/clear/resume/compact, no prompts) |
| Pi extension | Fast test of .pi/extensions/mypi.ts against a stub ExtensionAPI: MCP registration with the session id, re-registration on a new session, warmup section on every turn, failure section; the /open, /inbox, /flow, /epic and /grill commands (/flow sends /skill:flow, /epic sends /skill:epic, /grill sends /skill:grill); the mypi_ask tool: recommended and other option, «Не понимаю вопрос — поясни» (`explain`, no decision journaled), own word, Escape in the select and in the input, no UI, its TUI screen: line breaks kept, every line within the width, options and hint at 40x20 and at a tiny height, scrolling, the select path outside the TUI, the `herdr:blocked` pair around every asked question (also on cancel, abort and a throwing select) and none without a UI | Manual stand checklist with a real Pi; its version is recorded in the PR; /flow to an agreed plan on a fixture (MP-117); /epic to the subtasks and the hand-over to /flow on a fixture (MP-119) |
| Capture/note/journal | Unicode/multiline, exact source, no-overwrite, read-only API behavior | Real context commit and preservation of unrelated dirty diff |
| DB authority/constraints | Real engine, transactions and resulting state, not mocked INSERT | Reopen/restart and competing writers; in-memory is not durability proof |
| Retry/mixed-operation recovery | Bounded failure scenarios at durable protocol boundaries | Abrupt termination/restart when exceptions/finally behave differently |
| Backup/restore | Real backup, restore to new storage, validate data/references | Real filesystem mode and required recovery, not file existence alone |
| /open | Key parsing, decision and launch arguments; MCP/CLI parity; start message text, frame and the wait to send it | Real CLI with a fake herdr on PATH: project workspaces, tabs, focus, resume, refusals without rows; the fake herdr registers a child, a socket server receives the start message, resume and focus send nothing |
| Task worktree | CLI translation of task worktree | Isolated git processes on a temp bare remote and clone: create, repeat, refusals, untouched base clone; a develop/feature flow, an invalid flow, a recorded worktree after the flow changed |
| Project flow | Parsing and validation of flow.json; MCP/CLI translation; the warmup's flow block | `project flow` on a temp clone: defaults, the file, refusals |
| CLI/bootstrap | In-process parsing/dispatch of every command | Launcher, exit/stdout/stderr and required save→reread path without Python |
| Agent docs | AGENTS.md core within 8,000 characters; every link, anchor and repository path in AGENTS.md and docs/**/*.md exists (test/fast/agent-docs.test.ts) | — |
| Pi pipeline resources | .pi/settings.json equals its expected object; integrations/pi-flow holds exactly the seven roles with name, description, tools, acceptance role, project context, no model or extensions, and a closed one-line outputSchema (reviewer status approved or changes_required and its outsidePlan list; tester handover); the three workflow templates open with a header and compile as a workflow body, and standard.js and parallel.js run against a stub runs: each review round returns its range and outside-plan files, blocking findings go to the executor through resume, a round with outside-plan files ends the run before a fix (test/fast/pi-flow.test.ts) | Stand with a real Pi: subagent list, template validation, one reviewer run; the Pi /flow to the merge and the release on fixtures with a gh stub (MP-118) |
| Shared skills | every integrations/skills/*/SKILL.md frontmatter: name equals its directory, non-empty description, no unquoted value containing ": " (test/fast/skills.test.ts) | — |
| Prompts | how-to within 2,450 characters, every role within 1,300; the knowledge concepts paragraph in every level's warmup (test/fast/prompts.test.ts, test/fast/warmup.test.ts) | — |
| HTTP API | Pure handler: auth, routing, validation, cursor paging, response shapes; keyset pages of tasks, events and journal; data_version feed; token file | One loopback serve subprocess: 401/403, a cursor read, a write, changeId and SSE after it, access log without secrets |
| Web UI | Envelope unwrapping, screen filters and API paths, generic field display, change tracking; session cookie rules in the pure handler; static asset resolution | The same loopback serve subprocess: index, asset and SPA fallback, cookie login with HttpOnly/SameSite/Secure, read-only cookie, an SSE stream over the cookie, revocation ends it |
| Remote MCP | Tool subset by token permission, schemas without {file}, sender from the token; the web-standard handler with in-process Request/Response: 401, 405, stateless initialize, tools/list, tools/call | The same loopback serve subprocess: JSON-RPC initialize, tools/list per token, refused writes and a journal note over /mcp, access log |
| TUI (Rust) | cargo unit tests: arguments, URL and token file rules, envelope and page mapping, query parameters, SSE parsing and change tracking, schema-tolerant display, paging state, layout breakpoints, click zones, open outcome | Stand through Herdr: the real plugin pane, keys and clicks, narrow width, live refresh, mypi open |

Cover useful commands without replicating the complete error matrix at every level.
A domain test and boundary canary may overlap when they catch different failures:
the rule itself versus failure to wire it into the application.

## 5. Admission of a new test

Before editing, inspect existing tests and briefly answer in the change rationale,
not a separate registry:

1. Which observable contract is protected?
2. Which plausible fault do existing tests miss?
3. Why is this the cheapest reliable level? Can an existing table be extended?
4. How will sensitivity and cost be checked? Explain separately why a new process
   boundary cannot be proved in-process.

No extra protection means no new test. Documentation changes and pure refactors do
not require new test files merely for appearance.

### Quality and maintainability

- Assert results, durable state, forbidden effects and cleanup, not private call order
  unless it is contractual.
- Specify expected results independently from the tested algorithm. A mock returning
  the expected answer does not prove the product.
- Do not stop at no-throw, exit 0 or file existence for a content/preservation contract.
  A launcher-only canary may check launch but is not evidence of storage behavior.
- One test means clear behavior, not necessarily one assertion. Include positive
  controls: rejecting everything must not pass as correct validation.
- Avoid complete snapshots of random IDs, timestamps, internal SQL and large output.
  Exact text equality is justified when source fidelity is the contract.
- Small setup repetition is acceptable. Helpers should serve real repeated operations,
  not conceal scenarios behind a new DSL.
- No full process-based Cartesian products without a named interaction risk. Bound
  tables/property tests by examples and data size/length; reproducible seed, bounded shrinking.
- Replace waits with controlled time or readiness signals with deadlines. Retry-until-green
  and timeout increases instead of diagnosis are not fixes.
- Public-behavior-preserving refactors should not require mass test rewrites; if they
  do, reconsider the test boundary.

### Sensitivity evidence

Regression: red on broken behavior, green on the fix. Red must fail at the intended
assertion, not import/setup. If old code cannot run correctly with the new API,
report the limitation rather than claiming red→green.

For critical new invariants, use targeted faults in a disposable copy: for example,
allow foreign scope or repeated append. Normal passes, the specified violation fails.
Never mutate live storage/root. Check selected agreed risks, not mutants until a
coverage percentage. Mutation tooling is not mandatory or added by default.

### Removal and stopping growth

A proven duplicate may be merged/removed, naming the remaining protection. A removed
contract may lose its test. Never remove the only meaningful assertion for green.
Neither ban all deletion nor require one deletion per addition; no coverage auto-pruning.

**Stop:** agreed failure modes are protected, sensitivity checked, required profile
passes within budget. Do not add more comprehensive edge cases without a new justified risk.

## 6. Execution and growth limits

### Accepted initial limits, not measured baseline

Accepted in the M1 preparation package on 2026-10-02 (§11); the full-profile working time was revised on 2026-11-01 (MP-63), 2026-11-02 (MP-64), 2026-11-04 (MP-71) and 2026-11-21 (MP-157, below).

| Parameter | Accepted value |
|---|---:|
| Fast tests working time | ≤ 10 s (macOS ≤ 16 s) |
| Fast profile (`pnpm test`) working time | ≤ 15 s (macOS ≤ 22 s) |
| Full mandatory test-profile working time | ≤ 90 s (macOS ≤ 240 s) |
| External hard deadline, including stop/cleanup | 95 s (macOS 245 s) |
| CPU / memory of the entire test scope | 2 CPU / 1 GiB |
| Kernel tasks including threads | 64 |
| Concurrent test workers / suite runs on the dedicated runner | 1 / 1 |

These are initial working targets/emergency bounds, not a benchmark or YM numbers.
Apply hard bounds from the first safe measurement; assess working targets with a
series of identically bounded representative runs. If unsuitable, discuss the cause
and explicitly revise the decision, never auto-raise a failed limit. Without standard
limits/isolation, do not run unbounded and do not build a custom supervisor.

Revision 2026-11-01 (MP-63). By the operator's decision of 2026-11-01 the full
profile's working time is 40 s instead of 30 s. The cause is the speed spread of
CI runners, about ±25% for a sequential CPU-bound run (CPU ≈ wall,
`--test-concurrency=1`), not growth of the tests. CI ubuntu-24.04 measurements:
the same content took boundary 21.4 s on PR MP-57 and 29.2 s on main after the
merge, 20.7 s on main on 2026-10-31; PR MP-52 took 28.5 / 31.6 / 28.1 s. Locally
boundary takes ~23.5 s and the profile wall ~26 s. At the same time the
silent-socket boundary test waits a 200 ms reply deadline instead of the
production 2000 ms. Local measurements of this change, before / after: boundary
`duration_ms` 22004 / 20141, `Cost: wall` 24212 / 22365 ms, silent-socket test
2409 / 603 ms. The 60 s deadline, CPU/memory/task limits, fast ≤ 5 s and the
single worker are unchanged. The next excess is again discussed and explicitly
decided, never raised automatically.

Revision 2026-11-02 (MP-64). By the operator's decision of 2026-11-02 the full
profile's working time is 50 s instead of 40 s. On 2026-11-01 the same content
took a profile Service runtime of 22–43 s on CI ubuntu-24.04 runners: PR MP-60
43.5 s and 39.1 s on rerun with unchanged tests, main after the MP-60 merge
40.35 s, PR MP-61 41.2 / 40.6 s, all with fail 0; locally the profile takes
~29 s. The spread is the runners', not growth of the tests. The 60 s deadline,
CPU/memory/task limits, fast ≤ 5 s and the single worker are unchanged. Speeding
up boundary is a separate task; the next excess is again discussed and
explicitly decided, never raised automatically.

Revision 2026-11-04 (MP-71). By the operator's decision of 2026-11-04 the full
profile's working time is 55 s instead of 50 s. With the HTTP API boundary test
(+~2 s) the same content took 49.4–50.4 s locally (Service runtime 50.414 s, CPU
53.1 s, boundary 46.3 s, load average ~7) with fail 0. The 60 s deadline,
CPU/memory/task limits, fast ≤ 5 s and the single worker are unchanged. The test
unit mypi-tests (scripts/check.sh) and the CI build unit mypi-ci-build
(scripts/ci.sh) both get RuntimeMaxSec 58 s and TimeoutStopSec 2 s, still 60 s in
total, which leaves room above the 55 s budget.
Speeding up boundary is a separate task; the next excess is again discussed and
explicitly decided, never raised automatically.

Revision 2026-11-21 (MP-157). By the engineer's decision «давай и на маке и на линуксе
поднимем лимит по приемлемого», measured on CI runners: Linux verify was killed at
RuntimeMaxSec 58 s while boundary still ran, macOS fast tests took 7.4 s. The fast tests
step is ≤ 10 s and the whole fast profile (`pnpm test`) ≤ 15 s on both OSes; the full
profile is ≤ 90 s on Linux and ≤ 150 s on macOS. The test unit mypi-tests gets
RuntimeMaxSec 93 s on Linux and the macOS supervisor stops at 153 s, each with the same
2 s stop. The build (55 s), `tui:check` and the CI build unit (58 s) and the CPU/memory/task
limits are unchanged.

Revision 2026-12-17 (MP-200). By the engineer's decision «подними лимит времени значит»,
measured on the CI macOS runner (macOS 26.7.3, arm64): fast tests 392/392 took 12.1 s, over
the 10 s budget, with no failure (they took 7.4 s in MP-157); on Linux they take 3.8 s. On macOS
only, the fast tests step is ≤ 16 s and the fast profile (`pnpm test`) ≤ 22 s: the measurement
plus about 30 %, as for the macOS profile budget. Linux and every other limit are unchanged.

Revision 2026-12-18 (MP-200). By the engineer's decision «давай поднимем лимит», measured on
the CI macOS runner: with fast tests passing in 13.1 s, the boundary tests were stopped by the
153 s supervisor after 86 of 110 tests in 128 s (exit 124); on main 644cd89 the same 110
tests took 66–95 s on CI macOS runners. The runner was about 1.9× slower per test than on
2026-12-10, and Linux CI about 1.4× slower than on main; locally both revisions take the same
time (boundary 43.5 s / 43.9 s), so the code is not slower. On macOS only, the profile budget
is ≤ 240 s and the supervisor stops at 243 s (245 s with the 2 s stop): the 95 s measurement
at 1.9× plus about 30 %. The CI job's 10-minute timeout still covers setup and this deadline.
Linux and every other limit are unchanged.

Addition 2026-11-03 (MP-70). The Rust TUI check is build/typecheck cost under the existing 60 s build limit, not part of the test profile: scripts/tui.sh check runs before the profile in its own fixed unit mypi-tui-check with the same 2 CPU / 1 GiB / 64 task limits, a 58 s deadline, 60 s with stop (as mypi-tests and mypi-ci-build), a working target of a clean check ≤ 55 s, no network and read-only sources. Crates are fetched beforehand by pnpm tui:fetch, an installation step under the 5-minute limit. Measured on 2026-11-04 on the final TUI code: a clean check took 25.8 s (CPU 48.2 s) and 490 MB peak in the dev profile without debug info; with debug info and a release build the same dependencies took ~90 s in the plan's probe, which is why the check builds the dev profile and only pnpm tui:build builds the release binary. The test profile's limits are unchanged.

The complete profile includes fixture setup/teardown, admission, fast and boundary.
Dependency installation and build/typecheck are measured separately, never repeated
per test file. Their limits remain **installation: 5 minutes; build/typecheck: 60 seconds**.
Do not relabel expensive work outside the measurement to claim a faster suite.

### Mechanical checks

- Before execution: profile membership, .only/.skip, nested runners, new effectful
  imports/spawn/workers/network, sleeps, timeout/concurrency increases, discovery/
  policy/CI changes. Prefer existing lint/structural tools; small checkers only for gaps.
- Inspect called helpers/adapters too: hidden spawn is still spawn. Static filtering
  is not proof of no dynamic effects or a sandbox.
- Standard container/cgroup/CI scope must bound total CPU/RAM/tasks, deny network and
  personal data access. External emergency termination is independent of Node's event loop.
- Disposable workspace; no real home/project mounts, credentials or user Git hooks/config.
  Git fixtures use their own local identity/settings.
- Cleanup on success/failure/timeout. Use a standard container reaper where needed.
  Surviving descendants, OOM, missing mandatory tests or exceeded budgets are failure
  even if the main runner exits zero.
- Per-run limits do not replace a machine-wide parallel-run cap. Use standard CI/
  dedicated-worker concurrency; do not write a host scheduler.
- Targeted, test, verify and CI runs obey one policy. Direct unbounded node --test is
  not evidence of safe verification; a package script alone does not prevent bash bypass.

Addition 2026-11-21 (MP-157), macOS. On macOS the containment scope is `scripts/bounded.mjs`
(243 s + 2 s for verify and test, 58 s + 2 s for `tui:check` and the CI build, 1 GiB of
summed RSS and 64 processes by polling `ps` every 200 ms, the lock `/private/tmp/<name>.lock`, an audit of surviving descendants) together with
`/usr/bin/sandbox-exec` and `scripts/sandbox.sb` (no network except loopback and Unix sockets
in the run's `tmp`; writes only to the run's `tmp`, `tui/target` or `dist`; no reads of the
engineer's HOME except the Rust sysroot). Weaker than on Linux: memory and tasks are a soft
bound by polling, not a kernel limit, so a spike between polls is possible, swap is not
limited and processes are counted, not threads; CPU has no 200 % quota, the `CPU:` line from
rusage (`times`) is only a report; there is no PID namespace: tests see other processes, and a
descendant born and gone between polls is invisible to the audit; there is no mount namespace
or tmpfs: the real system paths are visible, personal folders are closed by the profile but not
hidden; `/bin/ps` runs outside the sandbox, only to read the process table (the boundary tests
replace it through `MYPI_BOUNDED_PS`, which the supervisor announces on stderr and `check.sh`,
`tui.sh` and `ci.sh` clear with `env -u`); the xcrun cache files
`$(getconf DARWIN_USER_TEMP_DIR)/xcrun_db*` are writable (the rest of that folder is not), since
without the cache every call of the `/usr/bin/git` shim costs about 100 ms; `sandbox-exec` is a
deprecated Apple interface; `NoNewPrivileges`, `OOMPolicy` and `KillMode=control-group` are
replaced by the supervisor killing the group and every pid it has seen. The supervisor is the
small checker for a gap the OS leaves; its lock only refuses a second run and is not a host
scheduler. Limits on macOS (engineer's decision «увеличь лимиты»): the profile budget is 240 s
instead of Linux's 90 s and the supervisor stops at 243 s instead of 93 s (raised from 70 s / 73 s
in MP-157 after the CI runner measurements above, then from 150 s / 153 s in MP-200, below); the fast budgets are 16 s / 22 s instead of
10 s / 15 s (MP-200, below); 1 GiB and 64 tasks are the same as on Linux. Reason: git on macOS goes through the xcrun shim. `PATH` in the
workspace gets `tools/git` linked to `xcrun -f git`, but the tests that hard-code `/usr/bin/git`
still pay for the shim. Measured on an arm64 Mac (macOS 26.3): profile wall 66–68 s with the xcrun
cache rule alone, 54 s with the `tools/git` link as well (memory peak 0.6–0.73 GiB, 15 tasks);
the budget is that measurement plus about 30 %. Such a `verify` is evidence for done; on Linux
everything stays as above, the reference budget measurements are taken on Linux, and CI checks
both OSes. `tui:check` and the
CI build on macOS run under their own locks `mypi-tui-check` and `mypi-ci-build`. Scripts the macOS sandbox runs must not use here-strings or here-docs: `/bin/bash` 3.2 writes their temp file to `/tmp`, ignoring `TMPDIR`, and the profile denies that write; pass data through a pipe.

CI runs ordinary `pull_request` verification using the proposed revision's locked
dependencies and scripts. Package, lockfile and script changes do not require a
separate trusted-base promotion. Build/test isolation and the limits above remain
mandatory; review changes to them like other code. CI has read-only repository
permissions and no publisher secrets. It is not a candidate-independent security
attestation: a contributor can change the checks in a PR, so review still matters.

### Detecting gradual growth

Derive a short report from Git/runner/measurements: base/head and environment; added/
changed/removed cases/files; wall/CPU; whole-scope peak memory/tasks; expensive files;
skips/retries/survivors and limit changes. LOC/case count are review signals, not KPIs.

Compare base/head in the same environment; one run is not p95. Start with a small
report and multiple measurements for significant growth, not an observability platform.
One worker's peak is not the group's; summed RSS is not cgroup memory.

Require both an absolute budget and cost-increment review. Weekly baseline updates
must not normalize degradation. Without variation measurements, do not invent a
statistical +20% regression gate. Examine growth even below the absolute cap.

## 7. Review now, delegation later

Require independent **test-diff** review: additional risk, oracle reliability,
sensitivity, minimum level, maintainability, cost and removal rationale. Author
claims do not replace it. Without another reviewer, do not call self-review independent
or launch subagents without a request.

A future unit needs a policy link and a short instruction:

> Find existing checks. Name the observable contract and the fault they miss. Choose
> the cheapest reliable level; prove failure for the intended reason. Stop once agreed
> risks are covered and the mandatory profile passes within budget. Do not expand
> execution privileges/limits, weaken the checker or add infrastructure to get green.

These rules are specific to mypi, not automatically imposed on all working projects.
Future acceptance remains defined by unit/flow contracts; an executor's own statement
of completion is not evidence.

**Before delegation**, not inside every product test, use small bounded author/reviewer
evals covering:

- New parser input → extend a table, no subprocess.
- New launcher → justify a real boundary canary, not just a mock.
- Duplicate → reject; meaningful new risk → accept.
- Self-derived expected or always-green mock → detect.
- Proven duplicate deletion → allow; sole protection deletion → reject.
- Timeout/budget increase for green → stop and explain.
- Generic coverage request → no uncontrolled generation.
- Missing infrastructure → no new supervisor in a feature task.

Assess diff, commands, artifacts and saved outcomes, not just prose. Protect the grader
from the evaluated agent; calibrate it with known good/bad decisions. Calibrate semantic
scores and distinguish model failures from environment errors. Bound trials/time/
tokens/cost independently; no retry-until-green. These evals are not implemented here.

## 8. Applying the policy without extra bureaucracy

One policy source: docs/TESTING.md. AGENTS, architecture and M1 acceptance link to it;
do not duplicate it in every prompt/document. Numeric budgets in §6 were accepted
later (§11). Local limits/admission exist; independent static review and current
evidence are in M1-CYCLE/MCP-CYCLE. M1-CI records the historical trusted-base design;
ordinary bounded PR CI now replaces its promotion requirement. Policy acceptance
does not authorize unrelated implementation.

The original M1 rollout requirement was to ship standard runner, two profiles,
simple admission, bounded execution and cost reporting with the first vertical slice,
not after a large suite or as a separate pre-product platform. Before acceptance,
check safe negative cases: unknown file/skip, forbidden effect, timeout, surviving
owned child and gate weakening. Use small bounded fixtures, never actual host
resource-exhaustion workloads. These requirements are not waived by translation.

Before delegation, put the link/criteria in unit contracts and verify a bounded eval
set. Do not create flows/units solely for test policy.

Do not introduce a manual per-file owner/ticket/time catalog, test-count quotas,
mandatory coverage percentage, second runner, universal resource registry, custom
supervisor/scheduler, full-repo mutation pipeline or new tickets for policy bookkeeping.

<!-- Historical research and acceptance records below are retained verbatim. -->

## 9. Источники и запись исследования

Ниже сохранена запись исходного исследования до принятия политики. Прежний файл `TESTING-PROPOSAL.md` удалён; его текст — этот раздел.

Основной отчёт и шесть его основных первоисточников ([1–4], [7–8]) получены и прочитаны через Firecrawl MCP; также проверена документация Stryker [9]. Дополнительные главы Google [5–6], Node [10] и ранний gist изучены по ранее загруженным текстам. Firecrawl мог вернуть кэшированное содержимое; это чтение материалов, не проверка их deployment-status.

1. [OpenAI — Harness engineering](https://openai.com/index/harness-engineering/).
2. [Atlassian — Automating Mutation Coverage with AI](https://www.atlassian.com/blog/development/automating-mutation-coverage-with-ai).
3. [Meta — LLMs Are the Key to Mutation Testing and Better Compliance](https://engineering.fb.com/2025/09/30/security/llms-are-the-key-to-mutation-testing-and-better-compliance/).
4. [Software Engineering at Google — Testing Overview](https://abseil.io/resources/swe-book/html/ch11.html).
5. [Software Engineering at Google — Unit Testing](https://abseil.io/resources/swe-book/html/ch12.html), разделы о brittle tests, public APIs, state vs interactions, DAMP.
6. [Software Engineering at Google — Test Doubles](https://abseil.io/resources/swe-book/html/ch13.html), реальные реализации, fidelity и цена fakes.
7. [Anthropic — Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).
8. [OpenAI — Testing Agent Skills Systematically with Evals](https://developers.openai.com/blog/eval-skills).
9. [StrykerJS — Incremental mode и ограничения](https://stryker-mutator.io/docs/stryker-js/incremental/).
10. [Node.js v24 — Test runner execution model](https://nodejs.org/docs/latest-v24.x/api/test.html#test-runner-execution-model). Версия документации не означает выбор runtime baseline mypi.

Исход исследования: подготовлено это предложение, без изменений реализации и без принятия политики за инженера. В checkout нет `home/`, поэтому project journal не создавался; устойчивый артефакт — `TESTING-PROPOSAL.md` (тогда в `docs/`). Две пакетные попытки чтения через mcpScript завершились timeout (180 и 120 s); отдельные вызовы Firecrawl MCP затем вернули материалы. Код старого suite не запускался, внешние записи не выполнялись.

Проверка артефакта: Node.js-скриптом проверены 2 локальные Markdown-ссылки, синтаксис 12 внешних URL и парность code fences; `git diff --check` прошёл. `git diff --exit-code -- scripts/ .gitignore` подтвердил отсутствие изменений реализации. Это статическая проверка документа, не испытание предложенных профилей, лимитов или test policy.

## 10. Запись принятия политики

2026-09-30 — ответом «закрепляем» приняты архитектурная основа и правила; численные бюджеты оставлены на согласование и проверку при подготовке первой реализации. Единый источник перенесён в `docs/TESTING.md`, прежний путь оставлен указателем; обновлены AGENTS, README, PLAN, M0-CONTRACT и ARCHITECTURE. M0 не закрыт, реализация не начата, коммиты и внешние записи не выполнялись. `home/` отсутствует; запись исхода — этот раздел, без инициализации личного хранилища.

Проверка согласования: Node.js-скрипт проверил 14 документов, 53 локальные Markdown-ссылки, парность code fences, отсутствие хвостовых пробелов, ссылки на политику и сохранение границ согласования бюджетов/M0. `git diff --check` и `git diff --exit-code -- scripts/ .gitignore` прошли. Это проверка документации, не runtime-проверка enforcement.

## 11. Принятие стартовых численных пределов

2026-10-02 — после общего предложения схемы/хранения/частичных сбоев/тестовых пределов и уточнения id/number инженер ответил:

> понял, тогда оставляем. по остальным вопрсов нет

Приняты рабочие цели и аварийные пределы §6, включая отдельные пределы установки зависимостей и build/typecheck. Используются штатные средства изоляции, не свой supervisor; недоступность ограничений не разрешает неограниченный запуск. Полная запись пакета — [M1-START.md](M1-START.md), §5. Числа не выдаются за замер выбранного стека, не увеличиваются автоматически при failure.

Активные требования и указатели обновлены, исходные записи §9–10 сохранены. Реализация и миграция не разрешены; test suite и enforcement не созданы, зависимости не устанавливались, ресурсные прогоны не выполнялись. Документальная проверка не является runtime-проверкой этих пределов. Запись исхода — этот раздел.
