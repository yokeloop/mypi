# mypi task pipeline

Tooling for running the tasks of any registered project from the engine root; every
session starts there, so each pipeline skill checks the session scope first (see
«Session scope»). It is tracked in the engine repository: this file, `docs/PLAN-FORMAT.md`, the scripts in
`scripts/pipeline/`, the skills `/plan`, `/do`, `/epic`, `/flow`, `/mp-ship`, `/board` in
`.claude/skills/` and the roles in `.claude/agents/` (copied from yokemate; `plan-challenger` is the pipeline's own). For Pi, the roles and workflow templates in `integrations/pi-flow/`,
found through `.pi/settings.json` («Roles»), and the Pi skills `/flow`
(`integrations/skills/flow/SKILL.md`) and `/epic`
(`integrations/skills/epic/SKILL.md`) («Pi»). Claude
Code loads the skills and roles when it starts in the engine root; the scripts act on
the installation they are run from and refuse any other working directory.

The cycle per task: `/plan` → the engineer reads the plan on derive → `/do`
→ automatic review and checks → PR → the engineer's manual check → `/mp-ship`.
`/flow` runs that cycle for one or more tasks of one project, one task at a time,
asks the engineer only the decisions that are the engineer's («Where /flow waits for
the engineer») and merges the tasks into one flow branch the engineer checks as a whole. An epic goes `/epic <KEY>` → `/flow <name> <KEY>` → `/mp-ship flow/<name>` («Epics»). In this file «flow» alone is that run; the project's
flow is the project's branch and merge settings (`flow.json`, `mp-task flow`).

## Places

- Installation root: the installed engine checkout, never edited, with `home/` and
  `projects/` beside it. Every session's cwd; every path below is relative to it. The `mypi` CLI is `mise exec -- node dist/src/cli/main.js` there;
  `scripts/pipeline/mp-task` wraps it.
- Base clone: the project's `checkoutPath` from `scripts/pipeline/mp-task project <KEY>`
  (MP: `projects/yokeloop/mypi`), on the integration branch of the project's flow
  (`scripts/pipeline/mp-task flow <KEY>`; without `flow.json`: `origin/HEAD`, else `main`).
  The pipeline only fetches and fast-forwards it; never commit or switch there.
- Task worktree: `<checkoutPath>--<KEY>-<slug>`
  on the task branch of the flow (default `task/<KEY>-<slug>`). One writer per worktree. `scripts/pipeline/mp-worktree`
  creates it and installs dependencies only when it has a `pnpm-lock.yaml`.
- Project home: the `home` field of `mp-task project` (`home/projects/<org>/<slug>`).
  The clone path comes only from `checkoutPath`, the home only from `org/slug`; neither
  is derived from the other (TBA: clone `projects/TB-FF/tbff-automations`, home
  `home/projects/tb-ff/tbff-automations`).
- Task folder in mypi home (its own Git repository, direct `main`):
  `<project home>/tasks/<KEY>-<slug>/`
  (`requests/` until `mypi home migrate-tasks` has run on this home — T14 (MP-45);
  `scripts/pipeline/mp-task dir <KEY>` prints the actual folder). Every file of
  the folder may be edited. `task progress … <files>` commits the named files in
  home and records each as `{path, commit}`: the entry always reads the version it
  registered (`mypi context read <path> --revision <commit>`). Registered directly:
  `plan.md` (`/plan`); `research.md`, `research-derive.json`, `challenge-report.json` (`/epic`); `plan.md`, `pr.md`, `do-report.json`, `review-report.json`
  (`/do`); `pr.md`, `progress.md` (`/mp-ship`). A card is corrected by editing
  `source.md` and running `mp-home-commit`. The
  `plan-v<N>.md`, `*-final.md` and `addendum.md` files of earlier tasks remain
  history and are no longer created. After every write:
  `scripts/pipeline/mp-home-commit <KEY|CODE> "<message>"` (the `requests`, `tasks`,
  `flows` and `batches` folders of that project). On a rejected push it merges
  `origin/main` (`git pull --no-rebase`) and pushes again (`"merged":true` in its JSON); on a
  merge conflict it aborts the merge and exits 1 with the files.
- Flow score: `<project home>/flows/<name>.md`. The
  `batches/` scores of the former `/batch` stay as history.
- Derive: the general plan is the derive artifact a task card links, if any (the v2
  cards of MP link `b7wieok9`, https://draft.yokeloop.com/artifacts/mypi-v2-b7wieok9);
  every task plan is its own artifact, `short_id` and `url` in the task folder's
  `derive.json`.
- `scripts/pipeline/mp-task` subcommands: `scope` (session scope as JSON), `project`
  (project record as JSON: `code`, `project`, `checkoutPath`, `home`, `repository`;
  `repository` is `owner/name` from the project's `repository` field, null for
  `local`, else from the clone's `origin`; takes a CODE or a KEY), `show`, `dir`, `slug`, `source`, `status`, `progress`,
  `board` (board rows of a project as JSON lines; terminal statuses with `all`). Run
  it without arguments for usage.

## Session scope

Every session (the main chat, an organization chat, a project chat, a task chat) starts in the engine root
and sees the pipeline skills. Each of the six skills checks the session scope as its
Step 0.

The key: `scripts/pipeline/mp-task scope` prints `{"key", "project", "org", "codes", "source"}`.
`org` is the key when it is the slug of a registered organization with at least one
project, and `codes` the sorted codes of its projects; otherwise both are `null`. It
takes the `sessions` row with this conversation's agent and native id
(`CLAUDE_CODE_SESSION_ID`, else `PI_SESSION_ID`), else `MYPI_SCOPE` (set by
`/open`), else `global`. Inside a Claude Code subagent `CLAUDE_CODE_SESSION_ID` is
the parent chat's id. Inside a pi-subagents child `PI_SESSION_ID` is the child's
own id, which has no `sessions` row, so a child's scope falls back to
`MYPI_SCOPE`, then `global`; the Pi lead therefore names the key and the paths in
each role's task. This is
the order of `warmup` without an argument, except the live record by pid: through
`mise exec` the pid does not match, and `MYPI_SCOPE`, which `/open` sets to the same
key, takes its place. The subcommand only reads (`mypi sessions`); neither `warmup`
nor `inbox` is used for the check, because both mark events delivered.

The rule:

- `global`: `/plan`, `/do`, `/epic` and `/mp-ship` take tasks of any project; `/flow` and
  `/mp-ship flow/<name>` take the keys of one project.
- `O` (an organization): `/plan`, `/do`, `/epic` and `/mp-ship` take keys whose code is in
  `codes`; `/flow` and `/mp-ship flow/<name>` take the keys of one project from `codes`
  (the flow score lives in that project's home).
- `P` (any project): every typed key has the code `P`; a flow holds keys of `P`,
  `/mp-ship flow/<name>` takes a flow of project `P`.
- `P-N`: `/plan`, `/do`, `/epic`, `/flow` and `/mp-ship` take P-N and its subtasks — every task
  whose chain of parents reaches P-N (`mp-task subtasks P-N`); `/mp-ship flow/<name>` —
  when every key of the flow score `<home of P>/flows/<name>.md` is P-N or its subtask.
- A typed argument that is not a key `CODE-N` (other than `flow/<name>` of `/mp-ship`
  and the run name of `/flow`), a malformed session key (`project` and `org` are both
  `null` and the key is not `global`) or a non-zero exit of `mp-task scope`: refused.
- `/board`: in a session of project P or its task P-N — the board of P; a typed CODE
  must equal P. In an organization `O` — a typed CODE must be in `codes`; without a
  CODE the boards of all `codes`, one after another. In global — the typed CODE, MP
  by default. A malformed key, an unknown
  code or a non-zero exit of mp-task scope — refused.
- A non-zero exit of `mp-task scope`: refused, with its output.

A refusal prints its text and stops. Nothing runs before it except `mp-task scope`:
no `mp-task show/status/progress`, no `git fetch`, no `mp-worktree`, no
`mp-home-commit`, no derive calls, no subagents (`/board` also runs `mp-task project`
and `project list`). In a `P-N` session `mp-task subtasks P-N` may run too, and for
`/mp-ship flow/<name>` also `mp-task project P` and reading the flow score. The same holds for the Pi `/flow <name>` typed without keys, which resumes the
keys of that score. The texts (`<cmd>`, the typed
arguments and `<key>` substituted):

- `/board` with another project's code: `/board <CODE> is not allowed in session scope <key>; this chat shows the board of <P> only. Use /board here or /open global for another project.`
- `/board` in an organization with a code outside `codes`: `/board <CODE> is not allowed in session scope <key>; this chat shows the boards of <codes> only. Use /board here or /open global for another project.`
- `/board` with a malformed key: `The board cannot tell this session's project (scope <key>). Open the main chat with /open global.`
- `/board` with an unknown code: `Unknown project code <P>; registered codes: <codes>.`
- a changing skill with another project's key: `/<cmd> <args> is not allowed in session scope <key>; nothing was written. This chat runs tasks of <P> only; run it in that task's or project's chat (/open <CODE>) or in the main chat (/open global).`
  (`<CODE>` is the code of the typed key.) In a `P-N` chat append: ` This chat may run /plan, /do, /epic, /flow and /mp-ship for P-N and its subtasks (<keys>|none) only.`
- a changing skill in an organization with a key outside `codes`: `/<cmd> <args> is not allowed in session scope <key>; nothing was written. This chat runs tasks of <codes> only; run it in the main chat (/open global).`
- a non-zero exit of `mp-task subtasks`: `/<cmd> cannot read the subtasks of <key>: <output>; nothing was written.`
- `/mp-ship flow/<name>` in a `P-N` chat without the flow score: `/mp-ship flow/<name>: no flow score <path>; nothing was written.`
- a changing skill with a malformed session key or a non-zero `mp-task scope`: `/<cmd> cannot tell this session's project (scope <key>); nothing was written. Run it in the main chat (/open global).`
- a changing skill with an argument that is not a key: `/<cmd>: <arg> is not a task key (CODE-N); nothing was written.`
- `/flow` in `global` with keys of several projects: `/flow <args> mixes projects <codes>; a flow holds tasks of one project; nothing was written.`

This is an instruction for the agent, not access control: the scripts still work
from any session.

## Subtasks

A task may name one parent task of the same project; the relation is stored in mypi
(`parent` of a task card), set with `mypi task create --parent <KEY>` and changed or
cleared with `mypi task parent <KEY> <parent-key|none> --reason …`. Subtasks form a
tree of any depth. `mp-task subtasks <KEY>` prints the recursive descendants of a
task as JSON lines, subtasks before their parent.

`/flow` expands every typed key into its subtasks and runs them in the same cycle
as the typed keys (`.claude/skills/flow/SKILL.md`; in Pi `integrations/skills/flow/SKILL.md`;
«Subtasks»). The status of a
subtask decides:

- `merged` or a terminal status: skipped, named in the announced order;
- `new`, `planning`, `in_progress`, or `review` with `pr.md` of this flow: runs
  like a typed key;
- `review` not of this flow: skipped, named; it has its own PR or flow already;
- `blocked` or any other non-terminal status (`research`, `paused`, a custom one):
  one `AskUserQuestion` (in Pi one `mypi_ask`) «include or skip». An included subtask gets
  `mp-task status <KEY> planning "в потоке <name>: включена инженером"` and goes on
  as `planning`;
- a typed key in `review` with subtasks and no `pr.md` of this flow is the epic:
  not scouted, planned or executed, its status unchanged by the run, named in
  the announced order and the flow score as «эпик — идут его подзадачи». When
  its `research.md` has `**Приёмка эпика:** да: <criterion>`, «Finish» of the
  flow skill runs one acceptance of the epic on the flow branch before the PR,
  `acceptance.md` in the epic's folder.

The order: subtasks before their parent, then the «Связи» dependencies and shared
files on top of it. While the flow runs a subtask that has a live tab of its own,
`/do` is not run in that tab (one writer per worktree); no code enforces it.
Milestones of subtasks whose status the epic's tab changes go, as always, to the
parent that last sent the subtask a message, else the project chat
(`src/app/task-work.ts`). The events of a task's session still go to the Parent
whose message started the turn, else the project chat.

## Epics

An epic is a task whose research proposes a mechanism and its subtasks.
`/epic <KEY>` (`.claude/skills/epic/SKILL.md`; in Pi
`integrations/skills/epic/SKILL.md`, «Pi») leads steps 1–5 in the epic's chat:
research, independent check (`plan-challenger`), the lead's decision on each
finding, version 2, the engineer's «Согласовать» on it and the subtasks. `/flow <name>
<KEY>` runs steps 6–8 (the epic key and the epic acceptance of «Subtasks» above),
started by that «Согласовать» or typed; `/mp-ship flow/<name>` merges. In Pi the answer starts the Pi `/flow`,
whose answer «Одобрить» merges in place of a typed `/mp-ship`. The step comes from the epic's status
and the files of its folder; there is no epic status, field or engine command.

Two principles hold for the research, both its versions and every subtask:
do not break what works — behaviour, compatibility, existing data and its migrations
stay as they are unless the request changes them; add no complexity the request does
not need — no entity, layer, rule or step it does not ask for. What a good result is:
`home/vision.md` («What a good result is») and, when it exists,
`<project home>/vision.md`.

Rules of the research, checked by the review of version 1 and by the independent
check. Every requirement cites its source — a line of `source.md` or of the project's
product documents; a requirement stronger than its source is marked «расширение» and
listed in the question on version 2. The threat model, the rigour of checks and the
stand fit the stage of the product (prototype, pilot, production) that the card or the
vision files name, else the research records the stage it assumed; no ledgers, hashes,
signatures or budgets in seconds unless «Готово» asks for them. An epic that brings a
new system starts with a walking skeleton: its first subtask is the smallest end-to-end
run, visible with one command; proofs of properties come after. Every subtask is the
size of one PR (one part of the system, few areas); a subtask that only proves a
possibility is a spike with a timebox and a verdict, not a PR. The lead decides each
finding of the independent check by `home/vision.md` («The agent decides») and writes
its row; only a finding of the engineer's class («Where /flow waits for the engineer»)
is a question; the decided findings are listed once, in the question on version 2.

`DIR` is `scripts/pipeline/mp-task dir <KEY>`; `N` —
`python3 -c 'import json,sys;print(len(json.load(open(sys.argv[1]))["findings"]))' $DIR/challenge-report.json`;
`ROWS` — `awk '/^## .*Решения по независимой проверке/,/^## Источники/' $DIR/research.md | grep -c '^| [0-9]'`;
`V` — `python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' $DIR/research-derive.json`.
The first row from the top whose sign holds is the step:

| Sign | Step | Next |
| --- | --- | --- |
| status `new`, no `research.md` | 1, not started | `/epic <KEY>`: research |
| `research.md`, no `research-derive.json` | 1, under way | `/epic <KEY>`: review, version 1 published |
| `research-derive.json`, no `challenge-report.json` | 2 | `/epic <KEY>`: independent check |
| `ROWS` < `N` | 3 | `/epic <KEY>`: the lead decides each remaining finding |
| `ROWS` = `N`, `V` = 1 | 4 | `/epic <KEY>`: version 2 |
| `V` ≥ 2, `mp-task subtasks <KEY>` empty | 5 | `/epic <KEY>`: the question «Согласовать / Правки» on version 2 |
| `mp-task subtasks <KEY>` not empty | 6–8 | `/flow <name> <KEY>`, then `/mp-ship flow/<name>` (in Pi the answer «Одобрить» of the flow) |

Statuses of an epic: `new` while the research is written; `planning` with the
research URL once version 1 is published; `review` once the subtasks are
created; `done` is the engineer's word. An epic researched by `/plan` and `/do`
before `/epic` existed reads the same: the signs are files, not their author.

The research, `research.md`: Markdown with `mermaid`, in Russian; its header
paragraph names the version, the date and the full SHA of the clone's
`origin/<integration>` it was written on. The later steps read these sections,
so they are required; everything else is free:

- `## <n>. Итог`;
- `## <n>. Подзадачи`: the line `**Приёмка эпика:** да: <criterion>` or
  `нет: <reason>` — whether the epic as a whole is accepted on a stand and by
  what criterion; then each subtask in order as `### <N>. <title>` (after
  creation `### <N>. <KEY> — <title>`) with one-line fields `**Цель:**`,
  `**Файлы:**`, `**Документация и карта:**`, `**Зависимости:**`, `**Готово:**`,
  `**Проверки:**`, `**Стенд:**`;
- `## <n>. Решения по независимой проверке`: the table
  `| # | Находка | Тип | Решение | Что изменилось |`, no rows in
  version 1, one row per finding of `challenge-report.json` added by `/epic`
  right after its decision — the lead's `принято: <reason>` or `отклонено: <reason>`,
  or `инженер: <answer>` for a finding of the engineer's class, the last column and the line on where the subtasks
  of version 1 went filled by version 2; «Находок нет» when there are none;
- `## Источники`.

The epic's folder: `source.md`; `research.md`; `research-derive.json`
(`{"short_id","url","version","published_at"}`); `do-report.json` (the
`task-executor` teammate, which writes `research.md` in the folder: no worktree,
no commits, no diff); `review-report.json` (one `task-reviewer` round on
version 1); `challenge-report.json` (the `plan-challenger` answer, verbatim);
`acceptance.md` and its evidence (the epic acceptance, «Subtasks»). The journal gets one
`progress` per `/epic` run, at step 5, with `research.md`,
`research-derive.json` and `challenge-report.json`; the decisions live only in
the table. In Pi these files come from the roles `executor` in research mode,
`reviewer` and `challenger` («Pi»).

## Temporary scripts

Two of the three scripts stand in for mypi features the v2 plan adds later; each
is removed by the task that makes it redundant, and that task's done criteria say
so:

- `scripts/pipeline/mp-task` — stays after MP-36 (T5): the Claude adapter gives
  the main chat the mypi MCP (`task_show`, `task_update`), but the skills also
  read `inbox`, which arrives with MP-41 (T10); the script goes once the skills
  call the MCP tools.
- `scripts/pipeline/mp-worktree` — its single mode delegates to `mypi task worktree`;
  it stays for the flow mode, the dirty check and `pnpm install`.
- `scripts/pipeline/mp-home-commit` has no planned replacement: `context commit`
  commits locally only and publication goes through `backup --publish`. It merges
  `origin/main` on a rejected push, as the «Home» rule of `AGENTS.md` asks.

## Roles

Subagent types from `.claude/agents/`: `plan-scout` (read-only reconnaissance),
`plan-writer` (writes `plan.md` by `docs/PLAN-FORMAT.md`), `task-executor` (implements
one task in its worktree), `task-reviewer` (fresh-eyes review of a diff against the
plan), `task-investigator` (one question about existing behaviour, read-only),
`plan-challenger` (read-only independent check of a research document against the engineer's verbatim request; `/epic`).

The executor runs as an in-process **teammate** named by the key in lower case
(`mp-33`), spawned with `subagent_type: task-executor` and `name`. It stays alive
through the review loop, so reviewer findings go to it by `SendMessage` and it fixes
in the same context. Reviewer, investigator and challenger are ordinary subagents: fresh
context every time, never the lead's conclusions. When a task reaches `review`
the lead asks the teammate to shut down. Under `/flow` it does so after the key is
recorded in the flow score.

What every executor prompt carries: the task key, the plan path, the worktree path,
the task folder path, the base branch, this file's path, and the rule that its
final message is exactly one JSON object per its definition. Under `/epic` the epic's folder and the clone's SHA take the place of the worktree and the base branch («Epics»). In the Pi `/epic` the role `executor` runs in that research mode, and `subagent({ action: "resume" })` of its run takes the place of the teammate and `SendMessage` («Pi»).

Pi's roles live in `integrations/pi-flow/`: `scout`, `planner`, `executor`,
`reviewer`, `tester`, `investigator`, `challenger`, each a `*.md` file whose
answer schema is its `outputSchema`, beside the workflow templates `standard.js`
(implement, review, fix through `resume`, at most two review rounds; each round
returns its `range`, and a round whose reviewer lists files in `outsidePlan` ends it
before a fix),
`parallel.js` (the same chain for several worktrees at once) and `investigate.js`
(read-only fan-out of scouts or investigators). `tester` also builds the stand for
the engineer and leaves it up (`handover`). `.pi/settings.json` makes
pi-subagents scan `integrations/pi-flow` and `home/pi-flow` (the engineer's own
roles and templates) and starts children without ambient extensions. The bodies
follow the Claude roles above without their defects: the executor reports the
worktree's real branch name and separates `openQuestions` from `deviations`, each
check with its expected exit code; the planner saves `plan.md` in the task's
folder and writes the plan's «Execution» section. File formats, own roles and
model tiers: `docs/agents/agent-integration.md`.

## Pi

Pi runs `/flow` from `integrations/skills/flow/SKILL.md` and `/epic` from
`integrations/skills/epic/SKILL.md`; both are Pi-only and keep the rules of their
Claude skills with these bindings:

| Claude | Pi |
| --- | --- |
| the skill `.claude/skills/flow` | the extension command `/flow`, which sends `/skill:flow <args>` |
| the skill `.claude/skills/epic` | the extension command `/epic`, which sends `/skill:epic <args>` |
| `AskUserQuestion` | the extension tool `mypi_ask`: `question` and 2–4 `options`, the recommended one first; the tool marks it «(рекомендую)» and adds «Не понимаю вопрос — поясни» and «Своё слово»; the first returns `{"answer":null,"explain":true}` and the lead asks again explained («Where /flow waits for the engineer») |
| the `plan` skill with `plan-scout` and `plan-writer` | `subagent`: `integrations/pi-flow/investigate.js` with `scout`, then `planner` |
| `/do <KEY> --base flow/<name>` with `task-executor` and `task-reviewer` | the plan's «Execution»: a template of `integrations/pi-flow/` or `home/pi-flow/` through `subagent`, fixes by `subagent({ action: "resume" })` of the executor |
| the live acceptance of `/flow` | the `tester` role by the project's stand document `<project home>/stand.md` |
| the manual check, then a typed `/mp-ship flow/<name>` | the stand handed over in the question «Одобрить / Замечания / Стоп»; «Одобрить» runs the `/mp-ship` procedure and the release |
| the `task-executor` teammate of `/epic` and `SendMessage` | the `executor` role in research mode through `subagent`; the review findings, version 2 and the remarks of «Правки» on version 2 by `subagent({ action: "resume" })`, a fresh `executor` with the research-mode task when the run is not retained |
| `task-reviewer` and `plan-challenger` of `/epic` | the roles `reviewer` (a review of the document, `outsidePlan` empty) and `challenger` |
| «Согласовать» on version 2 of `/epic` runs the `flow` skill | the lead reads `integrations/skills/flow/SKILL.md` and follows it in the same chat with `<name> <KEY>` |
| the derive MCP tools | `mcp__derive__*` through codemode; the upload by `curl` |
| `CLAUDE_CODE_SESSION_ID` for `mp-task scope` | `PI_SESSION_ID`, exported by Pi's bash |
| re-typing the command | the same; `/flow <name>` without keys in a project or task chat resumes the keys of the flow score |

The run's state is the flow score, the task statuses and the task folders, so a
restarted Pi continues where it stopped: no `plan.md` — reconnaissance and plan;
`plan.md` without `derive.json` — publication; `derive.json` without the line
` — план v<version> согласован` on the key in the score — the «Согласовать /
Правки» question; with it — the plan is agreed. «Правки» or an own word sends the
plan back to `planner` with the remarks and the open derive threads, publishes a new
version of the same artifact and asks again. The answers go to the key's
`progress.md`. A cancelled `mypi_ask` stops the run: the cancelled answer is not
recorded, and only `mp-home-commit` commits the answers already written.
After «Согласовать» the key executes by its plan's «Execution»: the base check,
the task worktree from `mp-worktree --base flow/<name>`, the template through
`subagent` in the background while the next key's plan is agreed,
`do-report.json` and `review-report.json` written by the lead as soon as the
template returns (rounds with `range`, `outsidePlan` and each finding's
`resolution`), the reviewer's `outsidePlan` as one question per key, fixes by
resuming the executor, the project's checks by the lead, the `--no-ff` merge into
the flow branch and the self-test where the plan names it. Then the checks of the
assembled branch, the epic acceptance, the PR and CI, the stand for the engineer
by the project's stand document (none — the PR alone) and one question
«Одобрить / Замечания / Стоп». «Замечания» sends the keys they touch back to the
plan rework and executes them again on the same worktree; «Одобрить» merges the PR
by the `/mp-ship` procedure and runs the project's `release` procedure, none — the
merge only. The flow lines of the score (`- Приёмка эпика:`, `- PR:`, `- Стенд:`,
`- Замечания:`, `- Стоп:`, `- Одобрено:`, `- Смержено:`, `- Релиз начат:`,
`- Релиз:`) let a restarted run continue.
The statuses end at `merged`; `done` stays the engineer's.

The Pi `/epic` keeps its state where «Epics» says, so a restarted Pi continues by
the signs; a resume of the executor that is no longer retained becomes a fresh
`executor` with the research-mode task, named in the report. The lead decides the
findings by «Epics»; a finding of the engineer's class is one `mypi_ask` («Принять» /
«Отклонить», an own word is a comment) and its row in the table. The question on
version 2 has «Согласовать» and «Правки»; an own word is a remark, and one flow name
alone agrees and runs with that name.
Its answers are not written to `progress.md`. A cancelled `mypi_ask` stops the run;
only `mp-home-commit` commits what is already written.

## Statuses in mypi

`new → planning → in_progress → review → merged → done`, plus `blocked`.

- `planning`: `plan.md` written and published to derive; waiting for the engineer.
  Set by `/plan`.
- `in_progress`: `/do` started; the worktree exists.
- `review`: implementation finished, review clean, checks green, PR open (single
  mode) or merged into the flow branch (flow mode). Waiting for the engineer's
  manual check.
- `merged`: the PR is merged into the PR target by `/mp-ship` (in Pi, by `/flow` after
  «Одобрить»).
- `done`: the engineer's word after the installed engine runs the change. The
  pipeline never sets it.
- `blocked`: the pipeline stopped on an open point; the reason names it.

Every status reason carries the relevant link: derive URL or PR URL.

## Journal

One writer per fact; nothing is written twice.

- The engine writes the facts it knows, once, at the moment they happen, inside
  the application command, so every entry point (CLI, MCP, HTTP API, `/open`)
  leaves the same entry. The types are `EVENT_TYPES` in
  `src/modules/knowledge/model.ts`; their texts:
  - `task_created` (task scope): `Task registered.`, with ` Parent: <KEY>.` when
    the task has a parent;
  - `status_changed` (task): `<before> → <after>. <reason>`. A repeated status
    changes nothing on the card but leaves a `note` `<status> (unchanged).
    <reason>`, so a rework reason goes into that status call; a repeated title
    writes nothing;
  - `title_changed` (task): `Title: "<before>" → "<after>". <reason>`;
  - `worktree_created` (task): `worktree <path>, branch <branch>, base
    <integration>`, by `task worktree` when it creates the worktree (the single
    mode of `mp-worktree`; the flow mode calls git itself and leaves no entry);
  - `session_opened` (task, project or organization): `started <agent>` or
    `resumed <agent>`, with `, worktree <path>` for a task; nothing on focus;
  - `message_sent` (the recipient's scope): `message <id> from <from>: <first
    line>`;
  - `clone_prepared` (project): `clone prepared: <action> <path>`, with ` from
    <repository>` when cloned;
  - `note`: everything else — `progress`, `task parent`, the repeated-status
    note above and the `journal` kind of the `note` tool.
  A skill never repeats these facts in a status reason or a `progress` text: no
  worktree path, no branch, no session, no parent message.
- A skill writes what only it knows — the outcome of a step and its link — as
  one `progress` entry (`mp-task progress`: a `note` with the step's files as
  artifacts) at its «Record» step: `/plan` the published plan (`plan.md`), `/do`
  the PR or the flow merge (`plan.md`, `pr.md`, `do-report.json`,
  `review-report.json`), `/mp-ship` the merge (`pr.md`, `progress.md`), `/epic` the checked research and its subtasks (`research.md`, `research-derive.json`, `challenge-report.json`). Every
  status reason carries the relevant link («Statuses in mypi»); a reason set by
  `/flow` itself or by `/do` stage 1 in flow mode starts with `в потоке <name>`.
  `/flow` writes no `progress` of its own: its record is the flow score.
- The project chat, or the organization chat for a project of its organization,
  writes one `note` in the project scope (`note` kind `journal`, scope
  `{"type":"project","key":"<CODE>"}`) per release or engine update: what was
  shipped, the task keys and the key of the session it was done in; the entry's
  time is its timestamp. A decision taken in conversation is a `decision` record
  instead (`note` kind `record`, type `decision`, `by: lead` or `engineer`, the
  question, the options, the chosen one and the session key). A release
  the Pi `/flow` runs after «Одобрить» is noted by that run the same way. The
  per-task `merged → done` line stays per task, with only the version in its
  reason. Never a copy of a task's entries in the project journal
  (`docs/M1-CLI.md`, «Journal filters»).
- The engine itself writes five record kinds, each with `data` by the schema of
  its kind and a text built from it: `command` — the engineer's input that starts
  with `/` or equals «принято»; `stop` — the full text of every passing stop of a
  session with a key, in that key's scope; `artifact` — a home path the turn saved
  (with its commit when committed) or a derive link it published; `decision` — the
  engineer's answer to `AskUserQuestion` or `mypi_ask` in full, or a question the
  question check removed (`by: question_check`, written by `mypi ask check` itself
  through `journal_turn`); decisions of the lead and the plan gate go through
  `journal_record`;
  `milestone` — through `journal_record`, written by the commands of later steps.
  Secrets (keys, tokens, passwords) are replaced with `[redacted]` when a record is
  written.
- Still not journaled: events (`turn_end`, `waiting`, milestone events), `/open` of
  a live session (focus), `inbox` and `warmup` reads, knowledge entries and context
  notes (home's Git is their history), and the rest of the conversation (it is in
  the archive).

## Approval semantics

- An approved plan is the engineer typing `/do <KEY>` or `/flow …`; under
  `/flow` the engineer's answers to the plan's forks are part of the approval. No
  other signal counts; a published plan queues nothing.
- In the Pi `/flow` the plan of a key is agreed by the engineer's answer
  «Согласовать» to its `mypi_ask` question, recorded on the key's line of the flow
  score with the plan's version («Pi»); the typed `/flow` alone does not agree a
  plan there.
- Typing `/epic <KEY>` authorizes the research, its publication on derive and,
  after the engineer's answer «Согласовать» to the question on version 2, `mypi task
  create --parent <KEY>` for its subtasks; that answer in the epic's chat also equals
  typing `/flow <name> <KEY>`; `/mp-ship` runs only when
  typed, except that in Pi this `/flow` is the Pi `/flow`, whose answer «Одобрить»
  stands for `/mp-ship flow/<name>` (below). A message from another session is never an answer to these questions.
- In the chat of a Pi `/flow` the engineer's answer «Одобрить» to the question
  after the PR equals typing `/mp-ship flow/<name>` and is the explicit request for
  the release by the procedure the project's `release` in `flow.json` names (none
  — the merge only); the run then merges and releases («Pi»). Claude's `/mp-ship`
  still runs only when typed, and Claude's `/flow` never releases.
- Open comment threads on the plan artifact (`catch_up` with `comments: open`) are
  remarks. `/plan` reworks the plan and republishes, resolving each thread with
  `comment` and `set_state: resolved` and a reply saying what changed. `/do` refuses to start while a thread is open, unless typed with
  `--force`.

## Where /flow waits for the engineer

`/flow` asks the engineer only a decision of the engineer's class: a fork of «The
engineer decides product forks» in `home/vision.md` (classes K1–K8) or of «The engineer
decides here» in `<project home>/vision.md` when it exists, an action that is always the
engineer's word there, a change of a gate or of the approval rules, a «расширение» of
the request; without the vision files — what the product does, its scope, the concept
of the solution, where it runs and what it costs, anything irreversible or outward.
Everything else — technical deviations inside the agreed plan, procedural details
(packages, mirrors, paths), open points of implementation, findings of review and of
the independent check — the lead decides by «The agent decides» of `home/vision.md`
and writes as `- <YYYY-MM-DD HH:MM> принято без вас: <decision> — <reason>` into the
key's `progress.md`, a section «Принято без вас» of `pr.md` and the run's report. A new
version of a plan comes only from a change of its scope or of its Acceptance
(«Готово»); other details go to `progress.md` without a new agreement. `/plan` (step 4)
and `/do` in flow mode keep the same rule. Each point below is one `AskUserQuestion`
(in Pi one `mypi_ask`, «Pi») in the flow's chat, and the run waits for the answer.
Every `AskUserQuestion` of `/plan`, `/do`, `/flow` and `/epic` has this form: header
≤ 12 characters; two or three options of the lead, the recommended one first and
labelled `(рекомендую)`, one line of reasoning per option; and always the last option
«Не понимаю вопрос — поясни». Choosing it is neither an answer nor a retry: the lead
records nothing and asks the same decision again in plain words — the context, each
term explained, what each option leads to for the engineer, the recommendation — with
the same options, as often as the engineer chooses it. In Pi `mypi_ask` adds
«(рекомендую)», «Не понимаю вопрос — поясни» and «Своё слово» itself and returns
`{"answer":null,"explain":true}` for that option (`docs/agents/agent-integration.md`).
Before every question the engine runs the question check (Claude: the PreToolUse hook
`mypi ask check --hook`; Pi: inside `mypi_ask`). It removes only a question that Jev
rated as noise, and that is not a bypass: the agent takes the recommended option, and
the decision is recorded — at the plan stage as a line «решено без вас» in «Решения
плана», in `/do`, `/flow` and `/epic` as an item of the «принято без вас» list of the
stage's report; the `decision` record (`by: question_check`) is in the journal already.
The re-ask after «Не понимаю вопрос — поясни» is never removed. The threshold is the
project's `questionCheckThreshold` in `flow.json` (`docs/M1-CLI.md`, «ask check»).
No retry, no bypass, no weakened check in its place; `blocked` only when the engineer
answers so.

- a dependency outside the run that is not `review`, `merged` or `done`;
- a fork of a plan of the engineer's class, one question at a time; the lead decides
  the other forks and the plan records them as decided without asking («Assumptions»
  of `docs/PLAN-FORMAT.md`);
- in Pi, every published plan: «Согласовать» or «Правки»;
- in Pi, the files the reviewer lists outside the plan, one question per key for
  all of them: «Убрать» or «Оставить»;
- in Pi, after the PR: «Одобрить», «Замечания» or «Стоп», with the stand by the
  project's stand document when it has one;
- in Pi, a release step that would commit, switch a branch or change tracked
  files in the base clone, and a failed release step;
- an edit of the lead to a plan beyond the plan-writer's output (or an explicit
  line in the report);
- `openPoints` of the executor of the engineer's class;
- a review finding that needs a decision beyond the plan, findings still blocking
  after the second review round, a fix — of a finding or of advice — that would
  change the plan's scope or its Acceptance;
- red checks or CI the plan's scope cannot fix, or still red after three attempts;
  CI red only on the test budget with `fail 0` is reported with the measurements,
  never rerun in a loop;
- an exceeded budget, a change of scope, a new task found on the way;
- a subtask in `blocked` or another status that is not taken as it is (include or
  skip);
- a cycle between the subtask tree and the «Связи» dependencies (the tree's order,
  or stop);
- red checks on the assembled flow branch before the PR.

Cheap review advice inside the plan's scope is fixed by the executor, followed
by one more review round; other advice goes into `pr.md` and the PR. The order of
the tasks is announced with its reasoning before the start, not asked. A live
acceptance the plan names runs as part of the run, without a question,
and so does the epic acceptance the epic's research names («Finish» of the flow
skill, before the PR); an exceeded stand budget or a failure that needs a
decision is a question. A question about a stand names, per option, what preparing
the stand costs and whether it touches the engineer's machine. After a compaction of
the chat the lead first rereads the flow score and the current key's task folder and
prints `продолжаю /flow <name>, <KEY>, <stage>`, then goes on from that stage.

## Checks

The checks of a task come from the project's instructions: `<checkoutPath>/AGENTS.md`,
else `<checkoutPath>/CLAUDE.md`.

- MP:
  - In the worktree: `mise exec -- pnpm build`, then `mise exec -- pnpm verify`
    (`pnpm test` is the fast profile, not sufficient for done).
  - `pnpm verify` runs in the fixed systemd user unit `mypi-tests` on Linux and under
    the `scripts/bounded.mjs` lock `/private/tmp/mypi-tests.lock` on macOS; two runs at
    once fail by design. One verify at a time on the whole machine. On
    `Unit mypi-tests already exists` or `already running`: wait 60 s and retry, at
    most 5 times, then report it as an open point.
- When the project's instructions name no checks, the check commands of the approved
  plan (its Acceptance section) are the checks: the engineer approved the plan, and
  with it those commands.
- When neither names any, `/do` stops in its Preconditions, before the worktree and
  before any status change, and says what is missing.
- Every project: tests use disposable data under the sandbox only. Never the personal
  database, never `home/`.

## Branches and merging

- The flow comes from `scripts/pipeline/mp-task flow <KEY|CODE>` (`integration`,
  `taskBranch`, `prTarget`, `mergeMethod`). An invalid `flow.json` is refused: the
  skill prints the error and stops before any write.
- Single mode: base `origin/<integration>` of the project's clone; PR from the task
  branch → `<prTarget>` in the `repository` from `mp-task project` (`gh pr create --repo
  <repository>`), merged by `/mp-ship` after the engineer's check.
- Flow mode: the keys of one project; base `flow/<name>` created in the project's
  clone from `origin/<integration>` and pushed, flow worktree
  `<checkoutPath>--flow-<name>`; each task branch merges `--no-ff` into
  `flow/<name>` right after its review, checks and live acceptance where its plan
  names one; one PR `flow/<name>` → `<prTarget>` at the end, also for one task.
  The engineer checks the flow branch. Tasks run strictly one at a time, in the
  order announced before the start.
- `/mp-ship` merges with `gh pr merge --<mergeMethod>`.
- Commits: English, imperative, one concern, no code comments, no attribution
  trailers (the `task-executor` rule).
- Never force-push. Never delete a remote branch. Worktrees are removed only by
  `/mp-ship` (in Pi, by `/flow` after «Одобрить»), after the merge is verified and the tree inspected.

## Hard rules

- A task of any project never edits the installed engine, its `AGENTS.md` or shipped
  resources. Never run migrations, bootstrap, release or restore, nor, for MP, the
  engine update: those are the engineer's separate authorizations (for MP, task T14
  of the plan). Under `/flow` too: no GitHub Release or other publication and no
  migration of the personal database without the engineer's separate permission.
  The one exception is the Pi `/flow`: its answer «Одобрить» is that permission for
  the project's `release` procedure («Approval semantics»).
- Record state in mypi (`status`, `progress` with artifacts) and in the task
  folder by «Journal» above; commit home after each change. Artifacts are the
  task folder's files named in `progress`; each entry points at the home commit
  `progress` made. Never rewrite or force-push home history: the references live
  in it.
- A stage is passed by its named condition with the command output as evidence,
  never by "looks done". A check still red after three fix attempts is an open
  point, not a fourth attempt. Never a weakened check.
