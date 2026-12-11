# Node CLI M1

From the engine checkout: `mise exec -- pnpm build`, then
`mise exec -- node dist/src/cli/main.js --help`. Results are JSON; error/partial means
nonzero exit and JSON on stderr, never a false success on stdout. Core does not call
an LLM or execute flow. Full command syntax is in help.

These are optional commands, not an agent startup or task-registration procedure.
The former mandatory workflow is [withdrawn](AGENT-WORKFLOW.md).

MCP exposes only agent operations. db init, bootstrap, backup (including --publish), restore, journal import, status list/add/rename/terminal/remove, context restore, project remove, org remove, home migrate-tasks, archive import, archive status, archive capture, archive forget, task worktree and project relativize exist only in this CLI.

## Storage and context operations

DB: `$XDG_STATE_HOME/mypi/state.sqlite3` (fallback `~/.local/state/mypi/state.sqlite3`),
outside Git. Context: this checkout's `home/`, a separate Git repository. `db init`
initializes only DB; `bootstrap` initializes DB/context Git, without fetch/pull/push.
Use only with explicit intent; stop other writers for bootstrap/restore.

```text
project add org/project --code MP --repository <git-url> [--path /absolute/checkout]
project update org/project [(--expected-path <stored text> | --expected-unset) --path <new-absolute-directory>] [(--expected-repository <previous> | --expected-repository-unset) --repository <git-url>]
project list [--org org]
project resolve /absolute/existing-directory
project flow MP|org/project [--question-check-threshold <0..1>]
project relativize [--apply]
project remove org/project --expected-code MP
org remove org
capture "original text"
capture --file /path/to/utf8-source
note "title" "text" [-s org/project]
note "title" --file /path/to/text [-s org/project]
error org/project "error or dead end"
warmup [-s global | org | CODE | CODE-N] [--max-chars n]
session register --agent claude|pi --pid <pid> (--native-id <id> [--name <name>] [--fork] | --hook) [--socket <path>]
session unregister --pid <pid> | forget <key>
session subscribe --pid <pid>
sessions
archive import [--dir <directory> --agent claude|pi]...
archive status
archive search ["query words"] [-s MP] [--agent claude|pi] [--from 2026-10-01] [--to 2026-10-31] [--limit n] [--include-peer]
archive show <id> [--before n] [--after n] | show --session <native-id> [--agent claude|pi] [--offset n] [--limit n]
archive capture --agent claude --hook | --agent claude|pi --file <transcript>
archive forget [--session <native-id>] [--key MP-12] [--before 2026-10-01]
event emit --from <key> [--to <parent>] [--waiting] [--message text] | --waiting --hook --pid <pid>
event list [--to <key>] [--from <key>] [--kind turn_end|waiting|milestone|message] [--delivered true|false] [--q text] [--before <id>] [--limit n]
turn end --pid <pid>
turn check --agent pi --file <session> --key <key> [--since <entry-id>]
turn decision --hook
ask check --hook
ask check [--agent claude|pi --native-id <id>] [--file <session>] [--call <id>] --question <text> --options <JSON array>
inbox [org | CODE | CODE-N | global | all]
send MP-12 "next step" | send MP-12 --file step.md
open MP MP-12 | open tb-ff | open MP-12 --message "next step"
```

Without -s, notes are global.
Capture creates a separate immutable inbox/*.md original, not a SQL copy; no BOM/CRLF
stripping. It does not replace a task card or authorize execution. Notes never
silently overwrite another note with the same topic. `warmup` prints
Markdown, not JSON: personal instructions, the focus `planner/FOCUS.md` (global, omitted when absent), role, how to work in mypi, the knowledge entries of the level and its parents, then
the project list (global), the organization's projects with their open tasks by status (organization),
open tasks and a journal line with the count of the project's and its tasks' entries and the newest date (project), or task card, worktree and the task's last five journal entries (task); both name the `journal read` command that reads more.
Without -s it uses the session's registered key, else MYPI_SCOPE, else global. Unknown keys, REQ tasks without a project
and projects without a clone exit 1 with a JSON error. Over
64 KiB the farthest entry is clipped first from its end with a line naming `context_read`
and, in parentheses, `context read <path>`; the global focus is clipped after the entries, by the same rule; reports left out are counted with the
`events` call and `event list`. `--max-chars n` (1–21845) applies the same cut at n characters instead; the Claude Code hook uses 9500. `journal read` global remains global-only.
`event list` prints the same rows as MCP `events`, newest first, and never marks them delivered.
Task cards from task show and task list include worktreePath (null until a worktree is
recorded) and parent (the key of the parent task, or null).
`project resolve` returns `{match:"project",identity,code,scope}` or `{match:"none"}`
or `{match:"ambiguous",projects}` using the registered checkout resolver; sibling
worktrees are not inferred. On a device it compares the path with the checkout paths of
this device's `project list`. `--expected-path` of `project update` is compared with the
stored text: `projects/<org>/<project>` for a clone under the mypi root.
`project add` requires `--repository`, the project's Git remote URL (https://, ssh://, file://, [user@]host:path or an absolute path); `local` is refused in `add` and `update`. A row registered earlier without a repository gets one with `project update <org/project> --expected-repository-unset --repository <url>`; a row registered as `local` with `project update <org/project> --expected-repository local --repository <url>`. Until then both keep working: `open` refuses the first with "no repository to clone it from" and runs `git init` for the second.
`project remove` deletes a registration only when its code matches `--expected-code`
and no tasks, sessions, journal entries of the project or its tasks, or events
reference it; otherwise it exits 1 and lists each kind of reference with its count.
`org remove` deletes an organization without projects, sessions or events with its slug
(otherwise it exits 1 and lists each kind of reference with its count); an organization left empty by
`project remove` stays. Neither deletes `home/` folders. Result:
`{removed:{project}|{organization}, homeFolder}`, where `homeFolder` is the path of
the remaining folder or null.
`session register` writes the `sessions` row and the live record for one agent process (`--pid`, start time from /proc on Linux, `ps -o lstart` on macOS); `--hook` reads Claude's SessionStart input from stdin. Result: `{key, registered}`. `session prompt` marks the engineer's input, takes the waiting events of the key to the session's own socket and prints one pointer line after a switch to a session that already had a turn, else nothing; `--no-deliver` skips the claim and the send. An engineer's input that starts with `/` or equals «принято» (any case) is journaled as a `command` record in the session key's scope: the Claude hook takes it from the counted prompt, Pi passes it as `--command <text>` (only `--agent pi`) on the delivering call. `session unregister --pid` removes only that process's records; the row stays. `session forget <key>` deletes every row of the key and reports `live`. `sessions` prints the tree. In remote mode the tree comes from the server's rows; `live` is known only for this device's sessions, rows of other devices are `closed`. All need `XDG_RUNTIME_DIR` on Linux; on macOS without it the registry is `$TMPDIR/mypi/sessions`.
`event emit --from <key>` writes one event from a task key to `--to <parent>` when that is a parent of the task (its project or its organization), else to its project key (`turn_end`, or `waiting` with `--waiting`; `--message` is its text); `--waiting --hook --pid` reads Claude's Notification input from stdin instead and can write only for `permission_prompt` and `elicitation_dialog`, never for `idle_prompt`. `turn end --pid` reads Claude's Stop input from stdin (also `cwd` and `scratchpad_dir`) and can write a `turn_end` event with `last_assistant_message`, also when `stop_hook_active` is set. Without `stop_hook_active` it first checks the turn in the transcript: a `.md`/`.html` document in `/tmp`, `os.tmpdir()` or the scratchpad, or a derive publication, whose source the turn did not write into home, or an edited `INDEX.md` over 1,500 characters or with a bare derive URL, makes it print `{"decision":"block","reason":…}` and write no event; that Stop's successor with `stop_hook_active` always passes and writes the event. On a pass it prints nothing and journals the turn in one `journal_turn` for a session with a key: a `stop` with the full `last_assistant_message`, an `artifact` per home path the whole turn saved (with its commit when committed) and per derive link it published, and a `decision` per answered `AskUserQuestion` (from `toolUseResult.answers`, else from the result text; a call already recorded by `turn decision` is skipped); a blocked Stop writes nothing. `turn end` and `turn record` send the stop on its own first, then the artifacts and decisions in batches of up to 200; an entry the record rejects is skipped, the rest is still written, and the command then exits 1 naming the rejected entries. A failed check or journal write still writes the event and exits 1, never 2. `turn decision --hook` reads Claude's PostToolUse input for `AskUserQuestion` from stdin and journals one `decision` (`by: engineer`) per answered question with the full answer; it prints nothing. `turn record --agent pi --native-id <id> --file <session> [--since <entry-id>]` journals the Pi turn after that entry the same way: the full last reply as a `stop` and the turn's artifacts; it prints nothing. `turn check` reads the Pi session file after the `--since` entry (all of it without one; an unknown entry checks nothing), prints `{}` or `{"reason":…}` with the same text as the Claude Stop block and the save folder of `--key`, and writes nothing; errors exit 1. Both hook forms resolve the key like `session register` and write only when the transcript entry (`transcript_path`) that opened the current turn has `turnOrigin` `peer` and carries the mypi parent-message frame, and address the sender of that frame as `--to`; `--hook` with `--to` is refused; a turn a person started, an unreadable transcript or a missing mark writes nothing. `--from` is not subject to this rule. A project or global key writes nothing. Result of `event emit`: `{"event":<number>}` or `{"event":null}`; errors exit 1, never 2. `inbox` prints the undelivered rows of a key as `{events: [{id, from, to, kind, createdAt, text}]}` with `text` in its frame, marks them delivered and records the calling session in `claimed_by`: for a project or organization the events addressed to it and the main chat's messages to it, for a task its parent's messages (`kind` `message`), for `all` the events of all projects without messages, empty for global; without a key it resolves the key like `warmup`. `send <key> (text | --file source)` writes a parent message (`kind` `message`) from the calling session's key (resolved like `warmup`: registered key, else `MYPI_SCOPE`, else `global`, so an unresolved caller counts as global and may send only to projects and organizations) to its direct child (for a task its project or its organization) and sends it at once to a live child; any other caller is refused with the allowed parent's name. Result: `{"message":<id>,"delivered":true|false}`; a closed child gets it once at the next `open`. A project or organization `warmup` also shows and marks the undelivered events addressed to it and lists the last delivered `turn_end` of each open task.
`open <key...> [--agent claude|pi] [--new | --session <native-id>]` takes an organization slug (tb-ff), a project code (MP), CODE-N, org/project or org/project#N. An organization key opens the agent `org-<slug>` in the workspace labelled `<slug>`, with no clone or worktree; an organization without registered projects is refused. For each key it chooses a session of this device: without `--new` and `--session` the live active session, else the live session active last, else it resumes the session active last, else it starts a new one; `--agent` limits this to that agent's sessions and starts a new session of that agent when it has none (default agent `defaultAgent` in home/settings.json, else claude); `--new` starts a new session; `--session <native-id>` (one key, not with `--new`) returns to that session of the key on this device, and a session of another device cannot be returned to: these refusals come before Herdr and any clone. It focuses a live session's Herdr agent (`herdr agent focus <name from the registry record>`), or opens a new `--no-focus` tab with the engine root as cwd and `MYPI_SCOPE=<key>` and `MYPI_HERDR_NAME=<name>` in the workspace labelled with the key's project (`org/project`, the first match in `herdr workspace list`), and starts the agent there. Without that workspace it creates it (`--cwd` the engine root, `--env MYPI_SCOPE=<key>`), renames its first tab to the name and starts the agent in it; the name is the key in lower case, and a second session of the key gets `<key>-<agent>`, then numbered; a task key does not start its project's session. The caller's `HERDR_WORKSPACE_ID` is not used. A project without a clone is first cloned from its registered `repository` (`local`: `git init` on `main` with one empty commit) into `<engine root>/projects/<org>/<project>`, verified (top level, `remote.origin.url`) and registered as its checkout path; an existing directory there is adopted only when it is that clone, otherwise the key is refused and nothing changes; the key's `notes` get `clone prepared: cloned|initialized|adopted <path>`. While cloning it writes progress lines prefixed "mypi: " to stderr (stdout keeps its JSON); SIGINT or SIGTERM stops git, removes the temporary clone and exits 130 or 143 with the JSON error "open cancelled while cloning <repository> into <path>; nothing was registered". A leftover .<project>.mypi-clone-<pid> directory of a process that is gone is removed by the next open; one of a running process makes open refuse. A task key creates its worktree first (as `task worktree`). `--permission-mode` is passed to Claude only (default the calling session's mode). A started (not resumed or focused) session gets one start message in the frame `[mypi: стартовое сообщение для <key>. …]` through the same socket as events: for an organization the open tasks of each of its projects by status, for a project its code and identity, for a task its key and title, then a line asking to wait for directions or propose the next step; the rest is in the warmup; it is state, not an instruction, and creates no events. If it cannot be delivered, the key's `notes` get `start message not delivered: <reason>` and the command still succeeds; for Claude in `bypassPermissions` delivery is not promised. `--message <text>` (one key; the caller must be its parent; otherwise nothing opens) queues a parent message after the focus or start and delivers it live, after a resume, or in the same message as the start text. Result: `{opened: [{key, agent, action, workspaceId, tabId, worktreePath, notes, message}]}`; a failure after an opened key is partial. Without a running Herdr server, for a project without a clone and without a repository, for global, all, REQ and unknown keys it exits 1 with no tab, worktree or session rows; it writes `active_at` of the opened session (and the row of a started one) before delivery. Sessions of the key on other devices are never chosen: when this device has none of the key (with `--agent`, of that agent) and other devices have some, a new one starts and the key's `notes` get `sessions of <KEY> on <devices> stay there; started a new one`. In remote mode the snapshot, the clone, the worktree, `active_at`, `session_opened` and messages are written as operations on the server, while Herdr, the registry, Git and the start message stay on the device; the tab gets the caller's `XDG_CONFIG_HOME` when it is set.

## Tasks and journal

```text
task create --project org/project --title "Title" --status research --slug short-slug --file /path/to/source
task create --project org/project --title "Subtask" --status new --slug subtask --parent MP-1 --file /path/to/source
task list [--project org/project] [--status code]
task show MP-1
task worktree MP-1
task status MP-1 review --reason "ready for review"
task title MP-1 "Better title" --reason "clarification"
task parent MP-2 MP-1 --reason "part of the epic"
task parent MP-2 none --reason "split out"
task progress MP-1 "actual outcome" [--artifacts /path/to/artifacts.json]
status list
status add accepted --terminal
status rename accepted verified
status terminal unused-code true
status remove unused-code
journal add "outcome" -s org/project
journal add "checked current state" -s task:MP-1
journal add --kind milestone --data '{"what":"PR opened","link":"https://example.test/pr/1"}' -s task:MP-1
journal read -s project:MP --from 2026-09-01T00:00:00Z --limit 10
journal read -s MP-12 --type decision --limit 5
journal read --all --type status_changed
```

These are independent syntax examples, not a mandatory sequence. `task status` to `review`, `blocked`, `merged` or a terminal status also queues one `milestone` event (inbox, warmup) for the parent that last sent the task a message, else the project chat, unless the caller is that recipient itself (its registered key, else `MYPI_SCOPE`, as for `warmup`); milestones are never sent live. Tasks belong to a
registered project; existing standalone REQ records remain readable. A parent task is a task of the same project, never the task itself and never one of its own subtasks (no cycles); `task parent` writes a `note` `Parent: <old|none> → <new|none>. <reason>` to the task's journal.

`ask check` is the question check that runs before a question to the engineer. `--hook`
reads Claude's PreToolUse input for `AskUserQuestion` from stdin (`session_id`,
`transcript_path`, `tool_use_id`, each question and its option labels) and takes no
other option; it drops the label «Не понимаю вопрос — поясни» and the mark
« (рекомендую)», so a question is checked, sent to Jev and journaled with the agent's
own options and the first of them is the one taken. Without `--hook` it checks one
question for Pi's `mypi_ask`: `--question`, `--options` as a JSON array taken as given,
`--call` the tool call id, `--file` the Pi session file; the session is `--agent` with
`--native-id`, else `CLAUDE_CODE_SESSION_ID` or `PI_SESSION_ID`. The order: a session
without a key asks; `t` is the `questionCheckThreshold` of the key's project (`0.7`
without a project); `t = 1` asks without calling Jev; a hard word in the question or an
option (release, migration, data deletion, secrets, money, someone else's machine)
asks; a question with fewer than two options asks; an input that looks like a secret
asks, a task card that does so is left out; without an OpenRouter key (`OPENROUTER_API_KEY`,
else `openrouter.key` in Pi's `auth.json`, a string or `!command`) it asks. Otherwise Jev
(`typesafe/jev-1.14` on OpenRouter, one call, 15 s) rates the question with the home
and project `vision.md`, the task's `source.md` (read only in a task session; an
organization chat such as `tb-ff` sends an empty card and uses `0.7`), the engineer's
last message and the agent's text before the question; it asks when `product_fork` > 1 − t or no noise sign
(`answered`, `continue`, `implementation`, `obvious`) is above t. Claude's re-ask after
the answer «Не понимаю вопрос — поясни» in the same turn is always asked, and so is every
`--hook` question without a readable transcript, where that re-ask could not be seen; Pi's `mypi_ask`
skips the check for it itself. Several questions in one call are removed only when each
is noise. A removed question is journaled as a `decision` with `by: question_check`,
the options, the first option as `chosen`, the reason, the session and the call; then
`--hook` prints a PreToolUse `deny` whose reason names the taken options and tells the
agent to go on with them and list them as «решено без вас» or «принято без вас», and the
other form prints `{"ask":false,"chosen":…,"reason":…}`. Otherwise `--hook` prints
nothing and the other form `{"ask":true}`. Any failure — Jev, the network, a timeout, a
bad answer, a rejected journal write — asks: nothing is journaled, the hook prints
nothing and exits 0. The key is never printed, logged or stored.

`project flow MP` (or `org/project`) prints the project's branch flow from
`home/projects/<org>/<project>/flow.json`:
`{project,code,source,file,integration,taskBranch,prTarget,mergeMethod,release,questionCheckThreshold}`.
`source` is `file` or `default`. Without the file: `integration` is the clone's
`origin/HEAD` (read locally, no fetch), else `main`, and `main` without a clone;
`taskBranch` `task/{KEY}-{slug}`, `prTarget` the integration branch, `mergeMethod`
`merge`, `release` `null`, `questionCheckThreshold` `0.7`. Fields not in the file take the same defaults. The file
accepts exactly these fields; an unknown field, a wrong type, an invalid branch name,
a template without `{KEY}` or with other placeholders, a merge method other than
`merge`, `squash` or `rebase`, or a release that is neither an https URL nor a path
relative to the clone, or a `questionCheckThreshold` that is not a number from 0 to 1,
is refused with `Invalid flow <absolute file>: <field> …`. An unknown project is
refused. Without the option it only reads. `--question-check-threshold <0..1>` (MCP
`projects` action `flow` with `questionCheckThreshold`) writes that one field into
`flow.json` — the file is created when missing, other fields keep their values and
order — and commits it in home as `Set questionCheckThreshold of <CODE> to <value>`;
it does not push. An invalid existing file or a value outside 0–1 is refused and the
file stays as it was. The threshold is the question check's `t` (`ask check`); `1`
turns the check off for the project.

`project relativize` prints the checkout and worktree paths stored absolute under this
device's mypi root with the relative text they would get:
`{applied,projects:[{identity,from,to}],worktrees:[{key,from,to}]}`; it writes nothing.
`--apply` rewrites them, each checkout with the stored absolute path as the expected
value. A repeat finds nothing to change, paths outside `<root>/projects/` stay as they
are, and no journal entry is written.

`task worktree MP-1` works in the project's registered base clone: it fetches
`origin`, fast-forwards the integration branch of the project's flow (without
`integration`: `origin/HEAD`, else `main`) without switching the clone's branch,
creates the task branch by the flow's template (default `task/MP-1-<slug>`) from it
in `<clone>--MP-1-<slug>` and records the path as the card's `worktreePath`. It prints
`{key,branch,worktreePath,created,createdBranch}`. A repeated call returns the
recorded worktree (`created: false`) with its actual branch, whatever the flow says
now, without fetching. An invalid flow is refused before anything is created or
recorded. It refuses tasks without a project, projects without a clone, an
integration branch that cannot be fetched or fast-forwarded, a branch checked out in
another worktree and a foreign directory at the path. It installs no
dependencies and has no MCP tool; a created worktree leaves one `worktree_created`
journal entry in the task scope (`worktree <path>, branch <branch>, base
<integration>`), a repeated call none; removing worktrees and branches stays manual.

Progress artifacts: JSON array `[{"path":"research/result.md","text":"new content"}]`;
omit text to reference an existing file. Paths are relative to the task directory.
New content is created without overwrite. `progress` commits the named files in home
(it does not push) and the journal stores each as `{path, commit}` with the
home-relative path and the full commit SHA. The files stay editable; an entry reads
its own version with `context read <path> --revision <commit>`. Entries from before
schema 11 store plain paths; their files stay frozen by a fingerprint.
Read the DB status dictionary and choose explicitly; used status terminality cannot
change. Legacy REQ records keep their own numbering and task scope. Title does not rename the folder;
terminal tasks cannot reopen. `source.md` is editable; correct a card by editing it
and committing.

Journal scope (`-s`): global (default), an organization slug (`tb-ff`), a
project code (`MP`), a task key (`MP-12`), `org/project` (resolved through the DB), or
`type:key` (`org:tb-ff`, `project:MP`, `task:MP-12`); the same short forms as `warmup -s`.
An unknown project code or an invalid value is refused with an error that lists these forms. Global is not the whole journal. Results are time-ordered; limit
selects the newest entries across the whole filtered selection. Do not duplicate
task progress by recording the same event in the project journal.

`journal add --kind decision|command|stop|artifact|milestone --data <json> [-s scope]`
writes one typed record (`journal_record`) instead of a note: `--data` is a JSON object
by the schema of the kind (decision `{by: engineer|lead|question_check|plan_gate,
question, options, chosen, reason?, session?, call?}`; command and stop `{text, agent:
claude|pi, session}`; artifact `{url}` or `{path, commit?}` with optional `title`,
`agent`, `session`; milestone `{what, link?}`), unknown keys are refused, secrets in any
field become `[redacted]`, and the entry's text is built from the data. It prints
`{"saved":"<id>"}`. A positional text together with `--kind` is refused. `journal read
--type <kind>` filters in SQL; with `--limit` it reads newest first and stops at the
limit.

## Moving task folders

`home migrate-tasks [--dry-run]` moves every task folder from `requests/` to `tasks/`
(home root for legacy REQ records, `projects/<org>/<project>/` for project tasks) with
`git mv`, commits once in home as `Move task directories from requests/ to tasks/`, then
rewrites `context_dir`, file fingerprints and plain journal artifact paths of exactly
those folders in one SQLite transaction; `{path, commit}` references keep the path of
their commit. `--dry-run` prints `{status:"preview",moves,rewrites}`
and changes nothing. A dirty home or an existing target folder refuses; a folder already
moved by hand gets only the DB rewrite; nothing left to do returns `{status:"noop"}`.
Never pushes. Run `backup` before and after.

## Partial: reconcile before retrying

1. Read the card and specific files; inspect Git status and journal.
2. If the entry exists, do not append again. Complete only a verified missing commit:
   `context commit journal/2026-10.jsonl projects/one/project/tasks/MP-1-slug/source.md --message "Finish checked partial"`.
3. If the SQL card is absent but source exists, a checked repeat create with
   `--adopt-source` is possible. Exact source is validated; changed numbering/path
   stops the operation. Never use adoption as an unchecked retry switch.
4. For uncertain transition history, record a factual note of observed state, not
   an invented status_changed event.
5. If progress artifacts/journal/Git are saved but activity timestamp is missing,
   explicitly complete it with `task touch KEY`.
6. In remote mode a `task create` partial means the card and its `task_created` entry
   are on the server but `source.md` is missing in this home — write it at the reported
   path. A `task progress` partial after the home commit (`saved` contains `git`) is
   repaired by repeating `task progress KEY <text> --artifacts <file>` with the same
   paths and no `text` in the artifacts — the commit is a no-op and returns HEAD.

`context read path [--revision FULL_SHA]` does not create files; missing means error;
with `--revision` it reads the file as committed there. `context restore path
--revision FULL_SHA` restores a mutable file (including a deleted one) from a saved
full Git revision in a new commit. Commit/restore take exact files, not directories.
Dirty/staged preimages are preserved; frozen plain-path artifacts of old entries,
`journal/`, `inbox/` and `errors.md` cannot be restored this way. Git cannot restore data it never contained.

## Conversation archive

`archive.sqlite3` lies beside the state DB, file 0600 in a 0700 directory, with its own
schema version. It holds only the human turns and final answers of Claude and Pi
sessions (Claude `end_turn`, Pi `stop`); parent messages, task notifications and mypi
frames are kept with their origin and hidden from search and show unless
`--include-peer`. A session is bound to a key through its `sessions` row, else through a
registered session name; other sessions stay unbound.

`archive import` reads the engine root's folders of both agents by default, else each
`--dir` with its `--agent`; only top-level `*.jsonl` files. Each file is read from its
saved offset, a file shorter than its offset from the start; a failing file is listed in
`failed` and retried next time. `archive status` counts sessions, messages and bound
keys and never creates the file.

`archive search` and `archive show` (also MCP `archive_search`, `archive_show`) read it.
Query words are quoted, a trailing `*` makes a prefix, `-s` filters by scope (a project
includes its tasks, an organization its projects), dates are `YYYY-MM-DD` or UTC, and
without a query search lists sessions. `show` reads around a hit id or pages a session.
A missing archive is an error that names `archive import`.

`archive capture` is run by the Claude Stop and SessionEnd hooks and by the Pi extension
after each settled turn, never by hand in normal use. Without a transcript it writes
nothing; errors exit 1, never 2, so a broken archive shows Claude only a non-blocking
Stop hook error line. Claude's Stop hook can run before the final answer is written, and
Claude may append a non-message line after SessionEnd; the next capture or import reads
both from the saved offset without duplicates.

`archive forget` needs at least one of `--session` (the full native id as search prints
it), `--key` (exact: `MP` does not include `MP-12`; unbound sessions are reached only by
`--session` or `--before`) and `--before` (`YYYY-MM-DD` is midnight UTC; messages strictly
earlier); all given options must match. It deletes in one transaction and prints
`{"archive":"<path>","sessions":n,"messages":n}`; without an archive file it prints zeros
and creates nothing. Session rows and offsets stay, so `archive status` still counts the
sessions, import and capture do not bring the text back and later turns of that session
are still archived. It deletes only the archive copy: native transcripts in
`~/.claude/projects/` and `~/.pi/agent/sessions/` stay and are the user's to delete. If a
native file becomes shorter than its saved offset, the next import rereads it from the
start and restores what forget removed; delete the native file too to remove a
conversation for good. Run it only on the user's explicit request; there is no dry run
or confirmation.

Retention: the archive is kept indefinitely, with no age or size limit and nothing to
configure. It is not part of `backup`, `backup --publish` or `restore`. Text is stored as
written: secrets pasted into a chat are in the archive as they are in the transcript.
Deleting the file is safe; the next import or capture recreates it.

In remote mode the same commands work with the server's archive beside its database.
`capture` and `import` read transcripts on the device and write to the server with an
offset check: when another capture moved the offset in between, the write is refused
with `Archive offset of <agent> <id> changed: expected <a>, found <b>; capture again`
and the next capture continues without duplicates. A large tail goes in records of
about 512 KiB, and a single turn larger than that is cut with a visible
`[mypi: truncated N bytes]` marker. `search`, `show`, `status` and `forget` work with
the server's archive from any device.

## Backup and restore

`backup /existing-parent/new-backup-directory` uses SQLite backup API, a separate Git
bundle and checksum manifest. Cooperating writers are locked; dirty context/broken
references need reconciliation: every `{path, commit}` reference must resolve in the
saved home history (`Unresolvable artifact reference: <path>@<commit>`). DB-only
backup is allowed without home. Snapshots
are outside Git; the manifest is written last. Incomplete backup is not success.

`restore /backup-directory` targets a new installation with absent DB/home. It never
overwrites current data; repetition refuses without changes. It checks hashes,
schema/integrity/FKs, sources and that every artifact reference resolves in the
restored home history. Preserve damaged data
separately before recovery; there is no automatic deletion or retention policy.
Neither backup nor restore includes the conversation archive (see Conversation archive).

`backup --publish [--dry-run] [--file exact-relative-path ...]` previews or publishes
an SQLite snapshot and committed home baseline to the already configured home
`origin/main`. Repeat `--file` for additional exact files; task `source.md` files and
old plain-path artifacts are selected automatically, and every `{path, commit}`
reference must resolve in the published history. Preview reports selected/excluded paths, unpushed
ancestor commits and destination without saving, committing or pushing. Publication
returns `preview`, `published` or `partial`, with `snapshotSaved`, optional `commit`,
`publicationConfirmed`, and error details. A partial result exits nonzero; inspect
the local commit and remote ref before retry, especially after an uncertain push.
The index and unrelated worktree changes are preserved. Credentials, token stores,
chat transcripts and caches are not automatically selected; review committed text
for secrets before publication. Previously unpushed ancestor commits are published
as part of the branch. `.mypi-backup/` contains the generated snapshot and manifest;
older binary snapshots remain in Git history and increase repository size. The live
DB remains outside home. Publication is not atomic across Git and SQLite and does
not save external project clones, native chats or unsaved machine state.

`restore --repository /absolute/local/clone --commit FULL_SHA` reads one immutable
published commit (including its snapshot) from an existing clone into absent home
and DB targets of the selected installation. It does not migrate or overwrite data,
restore external clones or provide missing credentials; checkout paths may require
manual reconfiguration. Stop other writers before restoring. The local-directory
`backup` and `restore` forms above remain available.

Context commits use the mypi identity, without user hooks/fsmonitor/signing; private
Git attributes preserve exact bytes without EOL/encoding/filter transformations.
These commands do not modify working clones, branches or remote synchronization.

## HTTP API server

```text
mypi serve [--listen <IP>] [--port <n>] (HTTP API in the foreground: 127.0.0.1:8737 by default; see docs/HTTP-API.md)
mypi token create <name> --permission read|write|device [--sender global|CODE] | list | revoke <name> (HTTP API tokens in $XDG_CONFIG_HOME/mypi/api-tokens.json; create prints the token once; device tokens are for a device's server.json)
```

Routes, tokens, response shapes and change streams: [docs/HTTP-API.md](HTTP-API.md).

## Remote mode

A device works against the database of a `mypi serve` on another machine when it has
`$XDG_CONFIG_HOME/mypi/server.json` (`~/.config/mypi/…` without `XDG_CONFIG_HOME`):

```json
{ "url": "http://100.64.0.1:8737", "token": "mypi_…", "device": "laptop" }
```

- The file is private (0600), not a symlink, and holds exactly `url`, `token` and an
  optional `device`; anything else is refused and every command except `--help`
  fails, as does the stdio MCP server. `url` is an `http` or `https` origin without a
  path. The token comes from `mypi token create <name> --permission device` on the
  server.
- `project list|add|update|resolve|remove|flow`, `org remove`, `status *`,
  `task list|show`, `journal read` and `event list`, and the MCP tools over them, run
  on the server. The local database is neither opened nor created; project paths are
  canonicalized on the device.
- `task create|status|title|parent|touch|progress`, `journal add`, `note`, `capture`,
  `error` and `context read|commit|restore` work with this device's home (Git); their
  database writes are operations on the server. `task create` first writes the card and
  its `task_created` entry on the server, then `source.md` in home; `task progress
  --artifacts` writes the files and their commit in home, then the journal entry with
  `{path, commit}` and the activity timestamp on the server. Fingerprints of registered
  files are read from the server and compared on the device. `--adopt-source` answers
  `adopt-source is not available in remote mode`.
- `session register|unregister|prompt|forget`, `warmup`, `event emit`, `turn end`,
  `turn check`, `turn decision`, `ask check`, `inbox` and `send`, and the MCP tools `warmup`, `inbox` and `send_message`, run their
  database work as operations on the server. The session registry, sockets, transcripts,
  home and Git stay on the device; session rows and events live on the server.
  `session prompt` waits for the server at most 1.5 s. `session subscribe --pid <pid>`
  holds the Pi session's subscription to the server's changes and delivers its claimed
  events to its socket; without `server.json` it exits at once with code 0.
- `archive import|capture|status|search|show|forget`, and the MCP tools
  `archive_search` and `archive_show`, run on the server's archive; transcripts are
  read on the device. The archive hooks (`Stop`/`SessionEnd` `archive capture` and the
  Pi extension on `agent_settled`) work in remote mode.
- `sessions`, `task worktree` and `open`, and the MCP tools `sessions` and
  `open_session`, work: their data are operations on the server, clones and worktrees
  stay on the device. A path under the mypi root is stored as
  `projects/<org>/<project>[--<task>]` and each device resolves it from its own root;
  a path outside the root is stored absolute and works only on its device. A clone on a
  new device is made by hand with `git clone <repository> <path>`; until then `task worktree` and `open` of a task
  answer `clone <path> of <org/slug> is not on this device; git clone <repository> <path>`.
  A session of another device is not resumed.
- Every other command, including `db init`, `bootstrap`, `backup`, `restore`,
  `token`, `serve`, `home migrate-tasks` and `journal import`, answers
  `<command> is not available in remote mode`. The session, event and archive hooks of
  Claude and Pi work in remote mode.
- A server that does not answer within 10 s ends the command with code 1 and
  `mypi server unreachable: <url>`.
- Device and server run one engine version, else
  `engine version <a> differs from server <b>`.
- `device` replaces `os.hostname()` as the device name of the session rows this device saves.
- In remote mode the home writes of one device are not serialized by a database lock
  between processes: a concurrent `error` can lose an appended line and concurrent
  commits fail on `index.lock`; repeat the command.

## Verification

`mise exec -- pnpm verify`: admission + fast + boundary under systemd/bubblewrap,
without personal home/network. Build changed source first; stale dist is rejected.
[M1-CYCLE](M1-CYCLE.md) and [MCP-CYCLE](MCP-CYCLE.md) record functional checks and
review/gate limits. Numeric budgets exist only in [TESTING](TESTING.md).
