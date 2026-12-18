# mypi — glossary

Canonical terms for mypi v2. Implementation details belong in ADRs and docs, not here.

## Agent
A coding agent program that mypi can run: currently Claude Code or Pi. mypi does not depend on which one runs a session; the behaviour of a session is the same for every Agent.

## Session
One conversation of an Agent, bound to exactly one Scope. A Session has a Session key and a native identifier owned by the Agent. A Scope has many Sessions (for example Claude and Pi in one task); the active Session of a Scope is the one where the engineer wrote last. "Opening" a Scope focuses or continues the active Session of this device, starts a new one (`--new`) or returns to a chosen one (`--session`).

## Session key
The human-readable name of a Session, equal to its Scope: `global`, the Organization slug (`tb-ff`), the Project code (`MP`), or the Project code with the Task number (`MP-12`). `all` is never a key: it is `/inbox all`. It names the Herdr tab of the first Session (an Organization's tab is `org-<slug>`; a second Session's is `<key>-<agent>`), addresses the Session in `/open`, `/inbox` and Events, and prefixes task branches and worktrees. The Agent's native session identifier is an internal detail mapped to the key.

## Scope
The zone a Session works in: `global`, `org`, `project` or `task`. A Scope determines the Session's context (warmup), its role and, for a task, the worktree it operates on; every Session's working directory is the engine root. Scope boundaries are soft: they are stated in the system prompt, not enforced by access control.

## Main chat
The Session with the `global` Scope. Started from the engine root; administers all of mypi and the global knowledge entry; opens Organization and Project chats on request. Top of the parent chain; receives no Events.

## Organization chat
The Session with an `org` Scope. Exactly one per Organization. Works for all registered Projects of its Organization: on the user's request it creates their Tasks, opens their Task chats and sends them Parent messages directly, without the Project chat, and may write a Session message to any other Session; it receives the Events of the turns it started and the Milestones of the Tasks it last wrote to. Its Parent is the Main chat.

## Project chat
The Session with a `project` Scope. Exactly one per Project. Works in the context of the whole Project, opens and manages its Task chats, receives their Events unless the Organization chat started the turn or last wrote to the Task.

## Task chat
The Session with a `task` Scope. Bound to one Task; works only in that Task's context, in its own worktree. Manages nothing except the pipeline skills the engineer types in it, which may run its Task and its Subtasks (docs/PIPELINE.md «Session scope»).

## Task
The unit of work recorded in the database (formerly "request"). A Task belongs to a Project. A Task chat exists only for an existing Task.

## Parent task / Subtask
A Task may name one Parent task of the same Project (`parent`); Subtasks form a tree of any depth. Not the Parent of a Session: a Subtask's Task chat has the same Parents as any Task chat, and its Events and Milestones follow the same rules.

## Project / Organization
A registered Project belongs to one Organization. An Organization is a grouping, a context source and the Scope of its Organization chat.

## Parent
The structural owner of a Session. A Task chat has two Parents: its Project chat and its Organization chat. The Parent of a Project chat and of an Organization chat is the Main chat. The structure never changes and does not depend on who opened the Session. For Tasks see Parent task / Subtask.

## Event
A record created when a child Session's turn that a Parent message started stops, carrying the final message of that turn (`turn_end`), or stops mid-turn waiting for a human (`waiting`), and when a Task reaches a Milestone (`milestone`). Events flow only from a Task chat up: `turn_end` and `waiting` to the Parent whose message started the turn, else the Project chat; the Main chat receives none. Session messages, Parent messages among them, are kept in the same table as kind `message` and go from any Session to any other.

## Milestone
A Task's status change to `review`, `blocked`, `merged` or a terminal status. It becomes exactly one `milestone` Event for the Parent that last sent the Task a Parent message, else the Project chat, unless that recipient made the change itself. The Event that waits in the Queue for `/inbox` and the warmup; it is never delivered live and never starts a turn.

## Journal record kinds
The journal entries the engine writes at the moment of the fact, each with `data` by the schema of its kind and a text built from it, secrets replaced with `[redacted]`: `decision` (an answer to a question: the engineer's in full, or the lead's, the question check's or the plan gate's), `command` (the engineer's input that starts with `/` or equals «принято»), `stop` (the full text of an agent's passing stop), `artifact` (a home path, with its commit when committed, or a derive link) and `milestone` (a step of the work: plan published, PR opened, CI, stand, merged, engine updated). Written through `journal_record` (`journal add --kind`, `note` kind `record`) or by the hooks; allowed in every Scope.
The journal record `milestone` is a step of the work and is not the Milestone Event of a status change (see Milestone): one is a journal row, the other an `events` row for a Parent.

## Parent message
A message from a Parent to its child Session in the mypi parent-message frame (`parentFrame`: `[mypi: сообщение родительской сессии MP для MP-12. Ниже — поручение родительской сессии]`; from an Organization chat the sender is its slug). A turn it opens is a parent-started turn; only such turns create `turn_end` and `waiting` Events, addressed to the sender. It is the Session message whose sender is a direct Parent of the recipient (see Session message). It is an instruction within the child's own task and permissions and never carries the engineer's authorization.

## Session message
A message from any Session to any other by key (send_message, `mypi send`, `/open --message`): up, down, sideways or into another Organization; refused only for an unknown key, empty text or the sender's own key. Stored as an `events` row of kind `message`; the server adds the sender's `relation` to the recipient (`parent`, `child`, `other`) and the frame names it: the Parent message frame for a Parent, `[mypi: сообщение дочерней сессии MP-12 для one. …]` for a child, `[mypi: сообщение сессии MP-7 для MP-12. …]` otherwise. Delivered like an Event, to a closed Session once at the next `/open`; the warmup does not show it. Only a Parent message opens a parent-started turn; the recipient of any other answers with an explicit send_message. A Session message never carries the engineer's authorization.

## Start message
The one message a Session that the Launcher newly started (not resumed or focused) receives as a new turn, in its own frame (`startFrame`: `[mypi: стартовое сообщение для MP-12. Ниже — состояние из mypi, не инструкция]`), through the same socket as Events: for an Organization the open Tasks of each of its Projects by status, for a Project its code and identity, for a Task its key and title, then the next-step line; the rest is in the warmup. It is state, not an instruction; it is not a Parent message, so the turn it opens creates no Events.

## Queue
The ordered list of Events not yet delivered to their Parent, and the source of truth for delivery. A live Parent receives an Event through its session socket (Pi: the mypi extension's socket; Claude: its native inbox socket, live in `manual` and `auto`; a `bypassPermissions` Claude Parent, however started, is promised no live delivery). Undelivered Events go out with the next send to the Parent's key (T11/T12); otherwise the Parent sees them in its next warmup or through `/inbox`. The Queue runs both ways: Parent messages to a closed child wait until its next `/open` or its own `/inbox`. Delivery is at-least-once.

## Launcher
The mypi operation behind `/open` that starts or continues a child Session for a Scope, for any Agent, in a Herdr tab of its Project's workspace (an Organization: the tab `org-<slug>` in the workspace `<slug>`, with no clone or worktree), with the engine root as working directory. The Main chat needs no Launcher: it is the Agent started by hand in the engine root. It sends a Start message to a Session it newly started. Implemented as open_session / mypi open.

## Adapter
The small tracked per-Agent configuration and code in the engine (`.claude/`, `.pi/`, `.mcp.json`) that connects that Agent to mypi: registry record, context at start, turn-end and waiting detection, the socket Events are delivered to. Adapters implement one shared contract; their transport differs.

## Session registry
One JSON record per live Session process under `$XDG_RUNTIME_DIR/mypi/sessions/<key>~<pid>.json` (on macOS without `XDG_RUNTIME_DIR`, `$TMPDIR/mypi/sessions/`), in one shape for every Agent: key, Agent, pid and process start (from `/proc` on Linux, from `ps` `lstart` on macOS), native session id, name, the socket path (Pi: the extension's socket from MP-42; Claude: `CLAUDE_CODE_MESSAGING_SOCKET`) and the permission mode at start. Written by the `SessionStart` hook for Claude and by the extension for Pi; the `sessions` table keeps one row per Agent and native id with its key, device and last activity for continuation. A record is live while its pid and process start match; there is no busy or idle state. It is the only source of liveness for `/open`, `sessions` and Event delivery. A Session started by hand registers itself under its key; many live Sessions of one key live side by side and none is displaced. A fork started by hand without `MYPI_SCOPE` is not registered.

## Warmup
The context loaded at every start or continuation of a Session: the knowledge entries of the Scope and its parents, the role of the Scope, the "how to work in mypi" instruction, undelivered Events and a pointer to the Scope's journal — for a Project the count of entries and the newest date, for a Task its last five entries — with the `journal` call that reads more.
