# Claude Code and Pi integration

Read when: starting, configuring or diagnosing Claude Code or Pi in this checkout — hooks, the Pi extension, archive capture, MCP registration, the allow list, skills, personal agent settings, the Pi pipeline roles and workflow templates.

## Pi

- After project trust, Pi started in this checkout loads `.pi/extensions/mypi.ts`
  (the entry point; its logic lives in `.pi/extensions/mypi-lib/`, which Pi does not
  load as a separate extension) and the skills in `.pi/skills`. Start with `mise exec -- pi` so `node` on PATH is
  Node 24; the extension needs a built engine (`mise exec -- pnpm build`). At each
  session start it registers the `mypi` MCP server with the session id in
  `PI_SESSION_ID` and runs `mypi warmup`; it first registers the session
  (`mypi session register --agent pi`) and passes the registered key to the
  warmup, and unregisters the process when Pi quits; the output is the
  `mypi_context` system-prompt section of every turn. It also appends one codemode
  tool guideline to every turn: `searchTools()`, `describeTool()` and
  `describeNamespace()` return Promises and must be awaited; Pi shows it in the
  prompt rules only while codemode is active. The key is the one saved for
  this conversation, else `MYPI_SCOPE`, else `global`. In remote mode, after its event
  socket is registered, the extension runs `mypi session subscribe --pid` and stops it
  on `session_shutdown` ([sessions, Remote mode](sessions.md#session-registry-and-open)).
  On every `input` with
  `source: "interactive"` (the engineer's own prompt, not socket messages or RPC)
  it waits for the short call `mypi session prompt --agent pi --native-id <id>
  --no-deliver` (2 s), which makes this session the active one of its key and
  prints the switch pointer line or nothing; with the line it returns `transform`
  (the line before the text, at the end for input starting with `/`), else it
  continues the input unchanged. Then it starts `mypi session prompt --agent pi
  --native-id <id>` without waiting for it; that call takes the waiting events of
  the key to its own socket, where they arrive as a follow-up after the engineer's
  input.
  It also registers the /open command (`/open <key...> [--message text]`, the
  rest of the line after --message is the text), which runs mypi open
  and suggests keys while its arguments are typed (the session's project and its
  open tasks in a project or task chat, the organization's projects and their open
  tasks in an organization chat, all projects and open tasks in the main chat; loaded through the CLI and reused for 15 s; none for flags or after
  --message), the /inbox command, which runs the inbox skill as /skill:inbox, the
  /flow command, which runs the Pi-only flow skill as /skill:flow, the /epic
  command, which runs the Pi-only epic skill as /skill:epic, and the /grill command,
  which runs the shared grill skill as /skill:grill. It registers the tool
  `mypi_ask` (direct, run sequentially): `question` and 2–4 `options`, the recommended
  one first; in the TUI it shows its own full-terminal screen (an overlay): the question
  keeps its line breaks and paragraphs, wraps by words to the screen width and scrolls
  with ←/→ and PgUp/PgDn when it does not fit; the options and the hint stay visible at
  the bottom, the first option marked «(рекомендую)», then «Не понимаю вопрос — поясни»,
  and «Своё слово» last, which opens a text input; outside the TUI it shows a select with
  the same options; it returns `{"answer","custom"}`, `{"answer":null,"explain":true}` for
  «Не понимаю вопрос — поясни» (the agent asks the same decision again in plain words with
  the same options), `{"answer":null,"cancelled":true}` when Escape closes the select or
  the input (or the input is empty), and an error result without asking when the session has no
  interactive UI. While a question is open (the select or overlay and the «Своё слово»
  input) the tool emits `herdr:blocked` `{active:true,label:"mypi_ask"}` on the Pi
  extension event bus (`pi.events`) and `{active:false}` when the question ends, however
  it ends; Herdr's Pi extension shows the tab as blocked meanwhile. Without a UI nothing
  is emitted. After an answer (an option or «Своё слово»), in a session with a key, the
  extension runs `mypi journal add --kind decision --data <{by: engineer, question,
  options, chosen, session}> -s <the key's scope>` and ignores its failure; «Не понимаю
  вопрос — поясни» and a cancel record nothing. Before showing a question, in a session
  with a key, the tool runs `mypi ask check --agent pi --native-id <id> --call <tool call
  id> --question … --options <JSON> [--file <session>]` (20 s); on `{"ask":false,…}` it
  returns `{"answer","custom":false,"decidedBy":"question-check","reason"}` without the
  overlay, `herdr:blocked` or `journal add` (the CLI journaled it); a failure asks as
  usual. The call right after «Не понимаю вопрос — поясни» skips the check, so the re-ask
  is always shown. On interactive input that starts with `/`
  or equals «принято» the delivering `session prompt` call gets `--command <text>`, which
  journals a `command`.
  On `agent_before_settle`, when the session has a file and a registered key and the
  turn has not been continued for it yet, the extension runs
  `mypi turn check --agent pi --file <that file> --key <key> --since <leaf entry id>`
  (the leaf at the last `agent_settled` or `session_start`) with a 5-second limit. The
  command reads the turn's `write`, `edit` and `bash` calls and the calls inside
  `codemode` (`nestedCalls`; a large write without recorded arguments, a call list
  Pi did not record completely, and old sessions
  without `nestedCalls`, by a literal `/tmp/….md|.html` path in the code) and applies the
  same check as the Claude Stop hook. On a `reason` the extension appends one
  `custom_message` (`customType` `mypi-save-check`, shown in the TUI, not in the archive
  or `input`) and requests one continuation; a nonzero exit, a timeout or unparsable
  output does nothing. An aborted turn skips the boundary; the flag resets on
  `agent_settled`.
  On every `agent_settled`, after the [event emit](sessions.md#events-and-session-messages),
  in a session with a key and a file, it runs `mypi turn record --agent pi --native-id
  <id> --file <that file> [--since <the previous settle's leaf>]` (5 s, result ignored):
  the CLI reads the full last reply from the file and journals it as a `stop`, with the
  turn's home files and derive links as `artifact` records. Then,
  when its session has a file (`getSessionFile()`; none under `--no-session`) it runs
  `mypi archive capture --agent pi --file <that file>` with a 5-second limit and ignores
  its result: the file is recorded into the conversation archive from its saved offset
  and bound to a key by the session's `sessions` row, else by its `session_info` name
  (`--name <key>` from /open); user messages that start with a mypi frame are stored
  with origin `frame` and hidden from archive search.
  A same-name server in a Pi `mcp.json` overrides the registration, including
  `enabled: false`; `pi -ne` starts without extensions. Shell `pi mcp list` does
  not load extension servers. After updating/rebuilding, reload or restart Pi.
  Inspect diagnostics before claiming an integration works.
- Pi pipeline resources: the tracked `.pi/settings.json` sets pi-subagents'
  `defaultExtensions: []` (children start without ambient extensions, mypi
  included) and `agentScanDirs` to `integrations/pi-flow` and `home/pi-flow`,
  resolved from the engine root, where Pi starts. `integrations/pi-flow/` holds
  the engine's roles (`*.md`) and workflow templates (`*.js`), `home/pi-flow/` the
  engineer's own for all projects; subfolders are scanned too. pi-subagents reads
  only `*.md`, so the templates are not roles; `subagent({ action: "list" })`
  lists the roles. In a Pi session started in the engine root the engine roles
  `scout` and `reviewer` shadow pi-subagents' builtin roles of the same names, also
  inside its builtin `/parallel-review` and `/review-loop`.
- A role file: frontmatter of flat `key: value` lines, then the body. `name`
  equals the file's base name; `description` is one line, and the planner picks a
  role by it (a role for one project says so); `tools` lists Pi tools comma-
  separated — `read, grep, find, ls, bash` for a read-only role, plus
  `edit, write` for one that changes files; `acceptanceRole` is `read-only` or
  `writer`; `inheritProjectContext: true`; `outputSchema` is the answer's JSON
  Schema on one line, an object with `additionalProperties: false`. Never `model`
  (models are personal, see «Personal customization») and never `extensions`
  (`extensions: []` parses as a path; `defaultExtensions` covers every role). The
  body: the input, what to do, what never, when to ask the lead
  (`contact_supervisor`, only at a real fork), the answer. A file without `name` or
  `description` is skipped silently; invalid JSON in one `outputSchema` fails
  every agent definition.
- A workflow template: a pi-subagents workflow script (`runs.run`, `runs.all`,
  `resume`; no filesystem, shell or Pi tools inside; no nested async functions
  (plain helpers returning `runs.run(...)` or Promise chains)) that opens with a `/* … */`
  header naming what it does and each `args` parameter. Run it as
  `subagent({ workflow: "integrations/pi-flow/standard.js", args })`; check it
  without launching children with `subagent({ action: "validate", workflow: … })`,
  not with bare `node --check`, which rejects the top-level `await` and `return`.

## Claude Code

- Start `claude` in the engine root after `mise exec -- pnpm build`. The tracked
  `.mcp.json` starts the `mypi` MCP server with `node dist/src/mcp/main.js`; Claude
  asks once to approve this project server. In remote mode this stdio MCP process
  holds the Claude session's subscription to the server's changes
  ([sessions, Remote mode](sessions.md#session-registry-and-open)). The tracked `.claude/settings.json`
  allows exactly the mypi MCP tools and runs one SessionStart command on every
  source (startup, resume, clear, compact, fork): `mypi session register --agent
  claude --hook` (its output is discarded, its failure does not stop the warmup),
  then `mypi warmup --max-chars 9500`, so each session starts with its scoped
  context: the key saved for this conversation, else `MYPI_SCOPE`, else `global`.
  The budget keeps the hook
  under Claude Code's 10,000-character limit for hook output. The Stop hook runs
  `mypi turn end` and the Notification hook, for `permission_prompt` and
  `elicitation_dialog`, runs `mypi event emit --waiting --hook`; both create an
  event only when the current turn was started by a parent message (`turnOrigin`
  `peer` with the mypi parent-message frame in the transcript). The output of
  `event emit` is discarded. `mypi turn end` (its stderr is discarded) reads the
  turn from the transcript and, once per turn, prints
  `{"decision":"block","reason":…}` when the turn made a `.md`/`.html` document in
  `/tmp`, `os.tmpdir()` or the scratchpad (Write/Edit, Bash `>`, `>>`, `tee`,
  heredoc, `cp`/`mv`) or a publication (`mcp__derive__publish` with `content`,
  `curl` uploading a file from tmp) whose source this turn did not write into home
  (the same name or the same content; an edit of an `INDEX.md` alone does not
  count), or edited an `INDEX.md` map longer than 1,500 characters or with a derive
  URL and no home file on its line; the reason names the level or task folder and
  the steps `cp` → `context_write` → `git -C <home> push`. With `stop_hook_active`
  it always passes; a passing Stop prints nothing; a failed check exits 1,
  never 2, and the event is still created. Files a subagent makes are not seen.
  A second Stop command and the SessionEnd hook (every reason, including
  /clear and exit) run `mypi archive capture --agent claude --hook`: it reads
  `session_id` and `transcript_path` from stdin and records that transcript file
  into the conversation archive from its saved offset, so an answer the file had
  not yet written at Stop arrives on the next Stop or at SessionEnd. Without a
  transcript it writes nothing; its output is discarded, and its failure (exit 1,
  never 2) blocks neither Stop nor exit. The UserPromptSubmit hook runs
  `mypi session prompt --agent claude --hook 2>/dev/null` (5 s): the engineer's
  prompt makes this session the active one of its key and takes the waiting events
  of the key to its own socket; a prompt in a mypi frame or with a `source` other
  than `user` is not counted. Its stdout is the switch pointer line or empty and
  joins the context of the turn. A counted prompt that starts with `/` or equals
  «принято» is journaled as a `command` record in the key's scope. A passing Stop
  journals the full stop text, the turn's home files and derive links and the
  engineer's `AskUserQuestion` answers (`mypi turn end`, see
  [M1-CLI](../M1-CLI.md)); a blocked Stop journals nothing. The PostToolUse hook
  with the matcher `AskUserQuestion` runs `mypi turn decision --hook 2>/dev/null`
  (10 s) and journals one `decision` per answered question with the full answer, except
  the answer «Не понимаю вопрос — поясни» (the Stop journal skips it too); the
  Stop journal skips a call it already recorded. The PreToolUse hook with the matcher
  `AskUserQuestion` runs `mypi ask check --hook 2>/dev/null` (30 s): for a noise question
  it journals a `decision` (`by: question_check`) and answers `deny` with the
  recommended options, which the agent takes and lists as «решено без вас» or «принято без
  вас»; otherwise it prints nothing and the question is shown. The re-ask after «Не
  понимаю вопрос — поясни» is always shown. The OpenRouter key is read at call time from
  `OPENROUTER_API_KEY`, else `openrouter.key` of Pi's `auth.json` (a string or
  `!command`) and is never copied or printed; without a key every question is asked
  ([M1-CLI](../M1-CLI.md), «ask check»).
- When the MCP tool list changes, update the allow list in the same change; a fast
  test compares them. Do not add `enableAllProjectMcpServers`,
  `enabledMcpjsonServers` or `crossSessionInbound` to the tracked settings: project
  settings can only tighten cross-session delivery, so `accept` there changes nothing.
- Personal Claude settings belong in the ignored `.claude/settings.local.json` or in
  user settings. There is no `CLAUDE.md`; Claude Code loads [AGENTS.md](../../AGENTS.md) instead.
- The tracked settings set `autoMemoryEnabled: false`: mypi's memory is home, and
  Claude's auto-memory would be a second memory outside home and Git that Pi does not
  see. The project setting overrides user settings and the `/memory` toggle; an
  installation turns it back on only with `autoMemoryEnabled: true` in
  `.claude/settings.local.json`.
- Shared skills live in `integrations/skills/`; each gets a relative symlink
  `.claude/skills/<name>`, except the Pi-only skills (`flow`, `epic`), which Claude Code
  replaces with its own pipeline skill of the same name. The development pipeline's skills and agents in
  `.claude/` are real directories and files, used only with Claude Code.

## Personal customization

- Customize through personal agent configuration with distinct resource names,
  not by editing tracked `.pi/` or `integrations/` files; do not rely on
  duplicate-name discovery order. Secrets belong in environment variables or
  credential storage, not committed JSON.
- Own Pi roles and workflow templates live in `home/pi-flow/`, in the formats of
  «Pi» above, written with ordinary file tools, each with a line in the home map
  `home/INDEX.md`. Their names differ from every role in `integrations/pi-flow/`:
  the order between same-name roles of the two scan roots is not a contract.
- Model tiers of the Pi roles are personal: `~/.pi/agent/settings.json` →
  `subagents.agentOverrides.<role>` with `model` and `thinking`, never the tracked
  `.pi/settings.json` (project overrides beat personal ones). Tier 1 (fast):
  `scout`, `investigator`; tier 2 (standard): `executor`, `tester`; tier 3 (deep,
  bounded): `reviewer`, `challenger`; tier 4 (intent): `planner`. A tier whose
  model comes from a provider extension (for example litellm) also needs
  `"subagentOnlyExtensions": ["<path to the provider extension>"]` in the same
  override: under `defaultExtensions: []` the role fails before its first turn
  without it.
