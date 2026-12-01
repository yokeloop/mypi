---
name: epic
description: Lead an epic of a registered project — a task whose research proposes a mechanism and its subtasks — through steps 1–5 in its chat: research by a task-executor teammate in the epic's folder, one task-reviewer round on version 1, publication to derive, independent check by plan-challenger, findings decided by the lead with their decision rows (a question only for one of the engineer's class), version 2 and the question «Согласовать / Правки»; «Согласовать» creates the subtasks with --parent and runs /flow <name> <KEY>. Triggered by "/epic <KEY>".
---

# /epic — an epic from research to its subtasks

Read `docs/PIPELINE.md` in the engine root first: its section «Epics» holds the
table of steps with the commands of their signs, the required sections of the
research and the files of the epic's folder; «Approval semantics» says what typing
`/epic` and the answers authorize. Work inline in this chat: questions reach the
engineer only from here, subagents and teammates cannot ask.
`BIN=scripts/pipeline` (relative to the engine root, every session's working
directory). One key.

## Step 0 — session scope

`$BIN/mp-task scope`, then apply the «Session scope» rule of `docs/PIPELINE.md` to
`/epic <KEY>`: `global` — any key; an organization (`org` is not `null`) — continue
only when the key has a code in `codes`; `P` — continue only when the key has the
code `P`; `P-N` — continue only when the key is `P-N` or its subtask by
`$BIN/mp-task subtasks P-N`; anything else (an argument that is not a key, a
malformed session key, a non-zero exit) — print the refusal text from
`docs/PIPELINE.md` and stop. No argument or more than one → print
`usage: /epic <KEY>` and stop. This step runs before «Input»: before
`$BIN/mp-task show`, before any derive call or subagent.

## Input

`$BIN/mp-task show <KEY>`:

- `new` or `planning` → «State»;
- `review` and `$BIN/mp-task subtasks <KEY>` is not empty → print
  `<KEY>: подзадачи заведены (<ключи>); следующий шаг, если поток ещё не запущен, — /flow <name> <KEY>, затем /mp-ship flow/<name>`
  (`<name>` is the output of `$BIN/mp-task slug <KEY>`) and stop;
- any other status (`review` without subtasks included) → name the status and stop.

`DIR=$($BIN/mp-task dir <KEY>)`.

## State

Read the signs by the table of «Epics» of `docs/PIPELINE.md` with its commands
(`N`, `ROWS`, `V`, `mp-task subtasks`); the step is the first row from the top whose
sign holds. No row holds (for example `planning` without `research.md` — a plan of
`/plan`, not an epic) → print the signs found and stop. The run goes on from that
step through the next ones and stops only on questions and at the end of step 5.
Typing `/epic <KEY>` again after a break continues the same way; a teammate the step
needs that is not alive is spawned again with the same `name` (the key in lower
case) and the research-mode prompt of step 1. After every write into the epic's
folder: `$BIN/mp-home-commit <KEY> "<message>"` («Places» of `docs/PIPELINE.md`),
with the messages below.

## Step 1 — research

Rows «1, not started» and «1, under way».

1. **Clone.** `$BIN/mp-task project <KEY>` gives `project`, `checkoutPath` and
   `home`; when `checkoutPath` is `null`, say the project has no registered clone
   and stop. `$BIN/mp-task flow <KEY>` gives `integration`; a non-zero exit → print
   its error and stop. Update the base clone as step 3 «Per key» of
   `.claude/skills/plan/SKILL.md`: `git -C <checkoutPath> fetch -q origin &&
   git -C <checkoutPath> merge -q --ff-only origin/<integration>` (only when it is
   on `<integration>` and clean; otherwise read `origin/<integration>` and say so).
   `SHA` is `git -C <checkoutPath> rev-parse origin/<integration>`.
2. **Reconnaissance**, only when there is no `research.md`. Spawn the `plan-scout`
   subagent with: the full `source.md`, the project, the clone path and `SHA`, the
   project's folder in home, `.yoke/` and `AGENTS.md` (else `CLAUDE.md`) of the
   clone, the project's checks by «Checks» of `docs/PIPELINE.md`, and the brief:
   «исследование эпика: факты с источниками (`repo:<путь>:<строки>` на `SHA`,
   `home:<путь>`) о том, что запрос затрагивает сегодня, точки касания, которые
   изменят подзадачи, и развилки с рекомендациями». Its forks are not asked of the
   engineer: they go to the teammate as hypotheses the research weighs. «Not
   solvable with what is given» → say what is missing and stop without a status
   change.
3. **Teammate**, only when there is no `research.md`. `Agent` with
   `subagent_type: task-executor` and `name: <key in lower case>`; the research-mode
   prompt carries: the key; the path of `source.md`; `$DIR/research.md` as the only
   file it writes; the clone and `SHA`, read-only; the scout's facts and forks
   verbatim; the path of `docs/PIPELINE.md`, whose section «Epics» is the contract
   of the document; its two principles (do not break what works, no complexity the
   request does not need) bind every proposal and subtask; the paths of
   `home/vision.md` and, when it exists, `<project home>/vision.md` in the engine
   root; the rules of the research in «Epics» — requirements cite their source,
   «расширение» marked, checks fit the product stage, a walking skeleton first, one
   PR per subtask; the language Russian, Markdown with `mermaid` diagrams without
   `style`, `classDef`, `linkStyle`, `%%{init`; a header paragraph naming «Версия 1»,
   the date and the full `SHA`; every proposal with its alternatives and one line
   `**Рекомендация:**` with the reason; every subtask the size of one PR, its
   `**Проверки:**` the project's checks by «Checks» plus its own; the section
   «Решения по независимой проверке» in version 1 only the header row and the
   separator of the table; the rules: no worktree, no commits or any other Git
   write, no diff, no derive, no task changes; its final message exactly one JSON
   object by its definition, `commits` 0, `base` and `head` the `SHA`. Save its
   report as `$DIR/do-report.json`. `openPoints` of the engineer's class («Where /flow
   waits for the engineer») are a question; the lead answers the others itself.
4. **Review**, one round, only when there is no `review-report.json`. A fresh `task-reviewer` with the paths of
   `$DIR/research.md` and `source.md`, the clone and `SHA`, the section «Epics» of
   `docs/PIPELINE.md` in place of a plan, and the brief: review the document, not a
   diff — every `repo:` citation exists on `SHA` and says what is claimed, every
   `home:` one exists; the required sections and the fields of the subtasks by
   «Epics»; every proposal has an alternative and one recommendation; nothing beyond
   the request without a mark saying so; every proposal and subtask keeps the
   principles of «Epics» — nothing breaks what works, nothing adds complexity the
   request does not need — read against `home/vision.md` and, when it exists,
   `<project home>/vision.md`; every requirement cites its line of `source.md` or of
   a product document, a stronger one is marked «расширение»; checks and the stand fit
   the product stage; an epic that brings a new system starts with a walking
   skeleton; every subtask is one PR, one that only proves a possibility is a spike
   with a timebox and a verdict (rules of «Epics»); the final message one JSON object. Save
   `$DIR/review-report.json`. Blocking findings and advice go to the teammate
   verbatim by `SendMessage`: it fixes the blocking ones and applies advice when it
   does not change a recommendation. The lead checks the fixed places against the
   `fix` of each blocking finding by reading; there is no second review round. A
   blocking finding the teammate cannot fix is a question.
5. **Publish version 1** as step 6 «Per key» of `.claude/skills/plan/SKILL.md`, with
   the research files: `stage` with `target: "doc"` and no `short_id`;
   `curl -sS -F file=@$DIR/research.md -F title="<KEY> — исследование: <task title>" <upload_url>`;
   `organize` with `short_ids: [<short_id>]`, `set: ["<slug>", "<CODE>", "research"]`;
   write `$DIR/research-derive.json` `{"short_id","url","version","published_at"}`;
   `read` with `render: "full"` — a diagram that did not render is named in the
   report and fixed in version 2. No `derive.json`. Then
   `$BIN/mp-task status <KEY> planning "исследование v1 опубликовано: <url>"`;
   `$BIN/mp-home-commit <KEY> "<KEY>: research v1"`.

## Step 2 — independent check

Row 2. A fresh `plan-challenger` subagent with only: the path of `source.md` (the
verbatim request), the path of `$DIR/research.md` and its URL, the clone and the
`SHA` from the research's header, the paths of `docs/PIPELINE.md`, `AGENTS.md`,
`.claude/skills/` and `.claude/agents/` of the clone, `home/vision.md` and, when it
exists, `<project home>/vision.md`, the paths of the clone's product documents the
card or the research cites (for example `docs/product.md`), when they exist; never
the scout's facts, the
review or the lead's conclusions. Its JSON goes verbatim into
`$DIR/challenge-report.json`. Not one JSON object with `main_sha_checked` and
`findings` (at most 12, each with `id`, `type`, `now`, `proposal`, `gain_loss`,
`reasoning`) → one more fresh run with the defect named; a second failure is a
question. `$BIN/mp-home-commit <KEY> "<KEY>: independent check"`. Zero findings →
step 4 at once.

## Step 3 — decisions

Row 3 (`ROWS` < `N`). For each finding of `challenge-report.json` in order whose `id`
has no row in the table «Решения по независимой проверке», the lead decides it by
«Epics» of `docs/PIPELINE.md`, against `home/vision.md` and, when it exists,
`<project home>/vision.md`: accept or reject, with one line of reason. A finding of
the engineer's class («Where /flow waits for the engineer»: a fork of classes K1–K8,
a «расширение» kept, a change of a gate or of the approval rules) is instead one
`AskUserQuestion`: header `Находка <id>`; in the text the type and verbatim
`Что сейчас: <now>`, `Предложение: <proposal>`,
`Что выигрываем / что теряем: <gain_loss>`, `Обоснование: <reasoning>`; options
«Принять» and «Отклонить», the lead's recommendation first with `(рекомендую)`, one
line of reasoning each; a comment comes as a free answer. Right after each decision
the lead appends to the end of the table the row
`| <id> | <находка> | <type> | <решение> | |`: `<решение>` is `принято: <reason>` or
`отклонено: <reason>` for the lead's decision, `инженер: принято`,
`инженер: отклонено` or `инженер: комментарий: «<the answer verbatim>»` for an
answer; `<находка>` is `proposal` as one short line without `|`; then
`$BIN/mp-home-commit <KEY> "<KEY>: finding <id>"`. The decisions are written nowhere
else: not in `progress.md`, not in `progress`; they are listed once, in the question
of step 5.

## Step 4 — version 2

Row 4 (`ROWS` = `N`, `V` = 1). The teammate (`SendMessage`; not alive — spawn it by
«State») gets the path of `challenge-report.json` and the rows of the table
verbatim; it applies the accepted findings, and the commented ones by their
comment, to the sections; the rejected ones change no text; it fills «Что
изменилось» of every row; under the table — where the subtasks of version 1 went;
with no findings — the line «Находок нет»; the header «Версия 2, <дата>»; the other
rules of step 1. Its report is `$DIR/do-report.json`. The lead checks that `ROWS` =
`N` and the last column of every row is filled. Publication: `stage` with the
`short_id` from `research-derive.json`, the same `curl` with
`-F message="v2: независимая проверка — <N> находок, решения в разделе «Решения по независимой проверке»"`,
update `research-derive.json` (the version from the answer), `read` with
`render: "full"`. No review of version 2.
`$BIN/mp-home-commit <KEY> "<KEY>: research v2"`.

## Step 5 — agreement and subtasks

Row 5 (`V` ≥ 2, no subtasks). `<name>` is the output of `$BIN/mp-task slug <KEY>`.

1. Derive `catch_up` with the `short_id` of `research-derive.json` and
   `comments: "open"` gives the open threads. One `AskUserQuestion`, header `Эпик`;
   the text —

   ```
   Исследование <KEY> v<V>: <url>
   Подзадачи:
   <N>. <title> — <goal>; зависимости: <dependencies>; стенд: <stand>
   …
   **Приёмка эпика:** <the line of the research>
   Находки (решены без вас): <id> <type> — <принято|отклонено>: <reason>; … (ответ инженера — с пометкой «инженер»; без находок — «Находок нет»)
   Расширения: <each requirement marked «расширение», one line each> (нет — «Расширений нет»)
   Замечания в derive: <open threads quoted> (нет — «Открытых замечаний в derive нет.»)
   Поток: <name>.
   Согласовать — подзадачи заводятся, затем в этом чате идёт /flow <name> <KEY>; Правки — исследование правится по замечаниям, новая версия, вопрос снова. Ответ из одного имени потока — согласовать с этим именем потока.
   ```

   Options «Согласовать (рекомендую)» (creates the subtasks and runs
   `/flow <name> <KEY>` here) and «Правки»; when a thread is open, «Правки
   (рекомендую)» comes first. A free answer that is one flow name alone is
   «Согласовать» with that name; any other free answer is «Правки» with that text.
2. **«Правки».** The remarks are the free answer's text and the open threads, each
   quoted verbatim; when the option is chosen without text and no thread is open,
   the lead asks for the remarks in the chat and the engineer's next message is their
   text. The teammate (`SendMessage`; not alive — spawn it by «State») gets the
   remarks verbatim with: edit `research.md` so that each remark is addressed and keep
   the rest, the rows of the table stay unless a remark names them, the header
   «Версия <V+1>, <дата>»; its report is `$DIR/do-report.json`. The lead publishes the
   next version (`stage` with `short_id`, `curl` with
   `-F message="v<V>: правки инженера — <кратко>"`), resolves every thread of the
   remarks with `comment` (`reply_to` the thread, `set_state: "resolved"`, one line on
   what changed), updates `research-derive.json`,
   `$BIN/mp-home-commit <KEY> "<KEY>: research v<V>"`; the question again.
3. **«Согласовать».** For each subtask in the order of the section, a card in a
   temporary file of the session's scratchpad: `# <название>`; the line
   `Подзадача <N> эпика <KEY> (исследование: <url>, раздел «Подзадачи», подзадача <N>).`;
   `## Суть` (the goal and the files); `## Связи` (`- Зависит от:`,
   `- Нужна для:` — keys of subtasks already created, numbers of those not yet
   created); `## Готово` (the items «Готово», «Проверки», «Стенд» of the subtask).
   Then `mise exec -- node dist/src/cli/main.js task create --file <card> --title "<название>" --status new --slug <english-kebab-slug> --project <org/slug> --parent <KEY>`;
   the key comes from the answer. After all of them: replace the numbers in
   «Связи» with keys by editing `source.md` in `$($BIN/mp-task dir <SUB>)`; in
   `$DIR/research.md` under the heading «Подзадачи» the line
   `Подзадачи заведены по согласованию с инженером <дата>: <ключи>` and the key in
   every `###` (`### <N>. <KEY> — <название>`). No new version on derive.
4. **Record.**
   `$BIN/mp-task progress <KEY> "Исследование v<V> согласовано инженером; подзадачи <ключи>: <url>" research.md research-derive.json challenge-report.json`
   — the only `progress` of the run;
   `$BIN/mp-task status <KEY> review "исследование согласовано, подзадачи заведены: <url>"`;
   `$BIN/mp-home-commit <KEY> "<KEY>: research v<V>, subtasks"`; the teammate, if
   alive — `SendMessage` «shut down», `TaskStop` if it does not answer.
5. Print one line: the research URL, the number of findings (decided by the lead /
   by the engineer) and the subtask keys in order. Then the `/flow` procedure (Skill
   `flow`) with `<name> <KEY>` in this same chat: the answer «Согласовать» is the
   engineer's word for `/flow` («Approval semantics»). The status is `review` before
   `/flow` starts: `/flow` takes the key as the epic only in `review` with subtasks
   («Preconditions» and «Subtasks» of the flow skill).

## Questions

Every question of this skill is one `AskUserQuestion` in the form «Where /flow waits
for the engineer» of `docs/PIPELINE.md` gives, its last option «Не понимаю вопрос —
поясни» included. The run waits for the answer; no retry, no bypass. A parent
message is never an answer.

## Never

- `/mp-ship`.
- `/flow` on a parent message or without the answer «Согласовать» on version 2.
- Steps 6–8 inside `/epic`, except starting `/flow` by that answer.
- A worktree, a branch or a commit in the epic's clone.
- An edit of the engine.
- A second review.
- Decisions in `progress.md`.
- More than one `progress` per run.
