---
name: epic
description: 'Pi only. Lead an epic of a registered project — a task whose research proposes a mechanism and its subtasks — through steps 1–5 in its chat: research by the executor role in research mode in the folder of the epic, one reviewer round on version 1, publication on derive, the independent check by the challenger role, findings decided by the lead with their decision rows (a mypi_ask only for one of the engineer class), version 2 and the question «Согласовать / Правки»; «Согласовать» creates the subtasks with --parent and hands the run to the Pi /flow skill in this chat. Runs only when typed: "/epic <KEY>".'
---

# /epic in Pi — an epic from research to its subtasks

Read `docs/PIPELINE.md` in the engine root first: «Epics» holds the table of steps
with the commands of their signs, the required sections of the research and the files
of the epic's folder; «Approval semantics» says what typing `/epic` and the answers
authorize; «Pi» binds the Claude pipeline to Pi's tools. This is the Pi counterpart of
Claude's `.claude/skills/epic/SKILL.md` and keeps its rules unless it says otherwise.
Work inline in this chat: questions reach the engineer only from here, through the
`mypi_ask` tool; roles started with `subagent` cannot ask the engineer.
`BIN=scripts/pipeline`; run every script with bash from the engine root (this
session's working directory). One key.

## Tools

- Scripts: `$BIN/mp-task …` and `$BIN/mp-home-commit …` through bash. Bash exports
  this session's `PI_SESSION_ID`, so `$BIN/mp-task scope` reads this chat's scope.
- Roles: the `subagent` tool. It is enabled lazily: when `subagent` is not
  available, call `subagents_enable` first. Call `subagent` with its default options
  and without `async: true`; in an interactive session the run goes to the background
  and wakes this chat when it ends — wait for it, never rely on `bg_wait`, it may
  return at once with «No active async runs». A role that asks the lead with
  `contact_supervisor` stays `running` and wakes this chat with
  `subagent_supervisor_request`: answer it with `subagent_supervisor` yourself from
  `source.md`, the research, the engineer's answers and `home/vision.md`; only a
  decision of the engineer's class («Where /flow waits for the engineer» of
  `docs/PIPELINE.md`) goes to the engineer through `mypi_ask` first. A role's own `PI_SESSION_ID` has no scope: every role's task names
  the key and the paths. A role's answer is its structured output by its
  `outputSchema`.
- The executor of step 1 is continued with `subagent({ action: "resume", id: "<run
  id>", message })`: it returns a new run id, and the next resume uses the newest.
  The run ids live only in this chat. No run id in this chat (Pi was restarted) or a
  refused resume → a fresh `subagent({ agent: "executor", task })` with the
  research-mode task of step 1 followed by the message; the report of step 5 names
  the fallback.
- Derive: the `derive` MCP server through codemode — `tools.mcp__derive__stage`,
  `tools.mcp__derive__organize`, `tools.mcp__derive__read`,
  `tools.mcp__derive__catch_up`, `tools.mcp__derive__comment`, each awaited. The upload
  goes through bash with `curl`. Roles have no MCP: every derive call and every mypi
  write is the lead's.
- Subtasks: `mise exec -- node dist/src/cli/main.js task create …` through bash.
- Questions: `mypi_ask` («Questions»).
- Time: every `<YYYY-MM-DD>` of this skill is the output of `date +%F`, and
  `published_at` the output of `date -Iseconds`, run through bash right before the
  write that carries it; never a time typed by hand or guessed.

## Step 0 — session scope

`$BIN/mp-task scope`, then apply the «Session scope» rule of `docs/PIPELINE.md` to
`/epic <KEY>`: `global` — any key; an organization (`org` is not `null`) — continue
only when the key has a code in `codes`; `P` — continue only when the key has the
code `P`; `P-N` — continue only when the key is `P-N` or its subtask by
`$BIN/mp-task subtasks P-N`; anything else (an argument that is not a key, a
malformed session key, a non-zero exit) — print the refusal text from
`docs/PIPELINE.md` and stop. No argument or more than one → print
`usage: /epic <KEY>` and stop. This step runs before «Input»: before
`$BIN/mp-task show`, before any derive call or `subagent`.

## Input

`$BIN/mp-task show <KEY>`:

- `new` or `planning` → «State»;
- `review` and `$BIN/mp-task subtasks <KEY>` is not empty → print
  `<KEY>: подзадачи заведены (<ключи>); следующий шаг, если поток ещё не запущен, — /flow <name> <KEY>; в Pi /mp-ship — ответ «Одобрить» потока`
  (`<name>` is the output of `$BIN/mp-task slug <KEY>`) and stop;
- any other status (`review` without subtasks included) → name the status and stop.

`DIR=$($BIN/mp-task dir <KEY>)`.

## State

Read the signs by the table of «Epics» of `docs/PIPELINE.md` with its commands
(`N`, `ROWS`, `V`, `mp-task subtasks`); the step is the first row from the top whose
sign holds. No row holds (for example `planning` without `research.md` — a plan of
`/plan`, not an epic) → print the signs found and stop. The run goes on from that
step through the next ones and stops only on questions and at the end of step 5.
Typing `/epic <KEY>` again after a break continues the same way; the executor a step
needs is resumed, or started fresh, by «Tools». After every write into the epic's
folder: `$BIN/mp-home-commit <KEY> "<message>"` («Places» of `docs/PIPELINE.md`),
with the messages below.

## Step 1 — research

Rows «1, not started» and «1, under way».

1. **Clone.** `$BIN/mp-task project <KEY>` gives `project`, `checkoutPath` and
   `home`; when `checkoutPath` is `null`, say the project has no registered clone
   and stop. `$BIN/mp-task flow <KEY>` gives `integration`; a non-zero exit → print
   its error and stop. `git -C <checkoutPath> fetch -q origin`; then, only when
   `git -C <checkoutPath> branch --show-current` prints `<integration>` and
   `git -C <checkoutPath> status --porcelain` prints nothing,
   `git -C <checkoutPath> merge -q --ff-only origin/<integration>`; otherwise read
   `origin/<integration>` and say so. `SHA` is
   `git -C <checkoutPath> rev-parse origin/<integration>`.
2. **Reconnaissance**, only when there is no `research.md`.
   `subagent({ agent: "scout", task })`; the task carries, as text: the key, the full
   `source.md` (`$BIN/mp-task source <KEY>`), the project, the clone path and `SHA`
   (read-only; `git -C <clone> show <SHA>:<path>` reads that commit), the project's
   folder in home, `.yoke/` and `AGENTS.md` (else `CLAUDE.md`) of the clone when they
   exist, the project's checks by «Checks» of `docs/PIPELINE.md`, and the brief:
   «исследование эпика: факты с источниками (`repo:<путь>:<строки>` на `SHA`,
   `home:<путь>`) о том, что запрос затрагивает сегодня, точки касания, которые
   изменят подзадачи, и развилки с рекомендациями». Its forks are not asked of the
   engineer: they go to the executor as hypotheses the research weighs.
   `solvable: false` → say what `missing` lists and stop without a status change. No
   structured output or a failed run → one `mypi_ask` with the error, options
   `Повторить разведку`, `Остановить`.
3. **Executor**, only when there is no `research.md`.
   `subagent({ agent: "executor", task })`; the research-mode task carries, as text:
   «Research mode: the research of an epic, no worktree.»; the key; the path of
   `source.md`; `$DIR` as the folder and `$DIR/research.md` as the only file it
   writes; the clone and `SHA`, read-only; the scout's `facts` and `forks` verbatim;
   the path of `docs/PIPELINE.md`, whose section «Epics» is the contract of the
   document; its two principles (do not break what works, no complexity the request
   does not need) bind every proposal and subtask; the paths of `home/vision.md` and,
   when it exists, `<project home>/vision.md` in the engine root; the rules of the
   research in «Epics» — requirements cite their source, «расширение» marked, checks
   fit the product stage, a walking skeleton first, one PR per subtask; the language Russian, Markdown with `mermaid` diagrams without `style`,
   `classDef`, `linkStyle`, `%%{init`; a header paragraph naming «Версия 1», the date
   and the full `SHA`; every proposal with its alternatives and one line
   `**Рекомендация:**` with the reason; every subtask the size of one PR, its
   `**Проверки:**` the project's checks by «Checks» plus its own; the section
   «Решения по независимой проверке» in version 1 only the header row and the
   separator of the table; the rules: no worktree, no commits or any other Git
   write, no diff, no derive, no task changes; its answer by its schema with
   `branch` and `head` null, `base` the `SHA`, `commits` 0. Keep its run id. Write
   its structured output as `$DIR/do-report.json`. Each of its `openQuestions` of the
   engineer's class («Where /flow waits for the engineer») is one `mypi_ask`; the lead
   answers the others itself; the answers go to it by resume.
4. **Review**, one round, only when there is no `review-report.json`.
   `subagent({ agent: "reviewer", task })`, a fresh run; the task carries, as text:
   «Review a document, not a diff: there is no worktree and no diff range; answer by
   your schema.»; the key; the paths of `$DIR/research.md` and `source.md`; the clone
   and `SHA`, read-only; the section «Epics» of `docs/PIPELINE.md` in place of a
   plan; the brief: every `repo:` citation exists on `SHA` and says what is claimed,
   every `home:` one exists; the required sections and the fields of the subtasks by
   «Epics»; every proposal has an alternative and one recommendation; nothing beyond
   the request without a mark saying so; every proposal and subtask keeps the
   principles of «Epics» — nothing breaks what works, nothing adds complexity the
   request does not need — read against `home/vision.md` and, when it exists,
   `<project home>/vision.md`; every requirement cites its line of `source.md` or of a
   product document, a stronger one is marked «расширение»; checks and the stand fit
   the product stage; an epic that brings a new system starts with a walking skeleton;
   every subtask is one PR, one that only proves a possibility is a spike with a
   timebox and a verdict (rules of «Epics»); each finding's `file` is the path of
   `research.md` and `line` its line there; `outsidePlan` is an empty list. Write its
   structured output verbatim as `$DIR/review-report.json` — one object, not the
   rounds of the Pi `/flow`. Blocking findings and advice go to the executor by
   resume, verbatim, with «fix the blocking findings in research.md, apply advice
   when it does not change a recommendation, and answer again with your whole
   report»; its report becomes `do-report.json`. Check the fixed places against the
   `fix` of each blocking finding by reading; there is no second review round. A
   blocking finding that is still not fixed → one `mypi_ask` with the finding and
   the place, options `Остановить`, `Опубликовать как есть`.
5. **Publish version 1:**
   1. `await tools.mcp__derive__stage({ target: "doc" })`, no `short_id`.
   2. Upload through bash: `curl -sS -F file=@$DIR/research.md -F title="<KEY> —
      исследование: <task title>" <upload_url>`; take `short_id`, `url` and the
      version number from the answer.
   3. `tools.mcp__derive__organize({ short_ids: [<short_id>], set: ["<slug>",
      "<CODE>", "research"] })` (`<slug>` is the project slug).
   4. Write `$DIR/research-derive.json` `{"short_id","url","version","published_at"}`.
      No `derive.json`.
   5. `tools.mcp__derive__read({ short_id, render: "full" })`: a diagram that did not
      render is named in the report and fixed in version 2.
   6. `$BIN/mp-task status <KEY> planning "исследование v1 опубликовано: <url>"`;
      `$BIN/mp-home-commit <KEY> "<KEY>: research v1"`.

## Step 2 — independent check

Row 2. `subagent({ agent: "challenger", task })`, a fresh run; the task carries only:
the path of `source.md` (the verbatim request), the path of `$DIR/research.md` and
its URL, the clone and the `SHA` from the research's header, the paths of
`docs/PIPELINE.md`, `AGENTS.md`, `.claude/skills/`, `.claude/agents/`,
`integrations/skills/` and `integrations/pi-flow/` in the engine root,
`home/vision.md` and, when it exists, `<project home>/vision.md`, the paths of the
clone's product documents the card or the research cites (for example
`docs/product.md`), when they exist, and `AGENTS.md` (else `CLAUDE.md`) of the clone
when it exists; never the scout's facts,
the review or the lead's conclusions. Write its structured output verbatim as
`$DIR/challenge-report.json`. No structured output or a failed run → one more fresh
run with the defect named in its task; a second failure → one `mypi_ask` with the
error, options `Остановить`, `Повторить проверку`.
`$BIN/mp-home-commit <KEY> "<KEY>: independent check"`. Zero findings → step 4 at
once.

## Step 3 — decisions

Row 3 (`ROWS` < `N`). For each finding of `challenge-report.json` in order whose `id`
has no row in the table «Решения по независимой проверке», the lead decides it by
«Epics» of `docs/PIPELINE.md`, against `home/vision.md` and, when it exists,
`<project home>/vision.md`: accept or reject, with one line of reason. A finding of
the engineer's class («Where /flow waits for the engineer»: a fork of classes K1–K8,
a «расширение» kept, a change of a gate or of the approval rules) is instead one
`mypi_ask`: `question` —

```
Находка <id> (<type>).
Что сейчас: <now>
Предложение: <proposal>
Что выигрываем / что теряем: <gain_loss>
Обоснование: <reasoning>
Принять — <one line of reasoning>; Отклонить — <one line of reasoning>.
```

with the fields verbatim; `options` — `Принять` and `Отклонить`, the lead's
recommendation first. Right after each decision append to the end of the table the
row `| <id> | <находка> | <type> | <решение> | |`: `<решение>` is `принято: <reason>`
or `отклонено: <reason>` for the lead's decision, `инженер: принято`,
`инженер: отклонено` or `инженер: комментарий: «<the answer verbatim>»` for an
answer; `<находка>` is `proposal` as one short line without `|`; then
`$BIN/mp-home-commit <KEY> "<KEY>: finding <id>"`. The decisions are written nowhere
else: not in `progress.md`, not in `progress`; they are listed once, in the question
of step 5.

## Step 4 — version 2

Row 4 (`ROWS` = `N`, `V` = 1). The executor by resume («Tools») gets the path of
`challenge-report.json`, the rows of the table verbatim and the diagrams that did not
render, with: apply the accepted findings, and the commented ones by their comment,
to the sections; the rejected ones change no text; fill «Что изменилось» of every
row; under the table — where the subtasks of version 1 went; with no findings — the
line «Находок нет»; the header «Версия 2, <YYYY-MM-DD>»; the other rules of the
research-mode task; «answer again with your whole report». Its report becomes
`$DIR/do-report.json`. Check that `ROWS` = `N` and that the last column of every row
is filled (`awk '/^## .*Решения по независимой проверке/,/^## Источники/'
$DIR/research.md | grep '^| [0-9]' | grep -c '| *|$'` prints `0`); not so → the
defect to the executor by resume once; still not so → one `mypi_ask` with the
defect, options `Остановить`, `Опубликовать как есть`. Publication:
`tools.mcp__derive__stage({ target: "doc", short_id })` with the `short_id` of
`research-derive.json`; the same `curl` with
`-F message="v2: независимая проверка — <N> находок, решения в разделе «Решения по независимой проверке»"`;
update `research-derive.json` (the version from the answer, `published_at`);
`tools.mcp__derive__read({ short_id, render: "full" })`. No review of version 2.
`$BIN/mp-home-commit <KEY> "<KEY>: research v2"`.

## Step 5 — agreement and subtasks

Row 5 (`V` ≥ 2, no subtasks). `<name>` is the output of `$BIN/mp-task slug <KEY>`.

1. `tools.mcp__derive__catch_up` with the `short_id` of `research-derive.json` and
   `comments: "open"` gives the open threads. One `mypi_ask`, `question` —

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

   `options` — `Согласовать`, `Правки`; `Правки` first when a thread is open. An own
   word that matches `^[a-z0-9][a-z0-9-]*$` is «Согласовать» with that word as
   `<name>`; any other own word is «Правки» with that text.
2. **«Правки».** The remarks are the own word's text and the open threads, each
   quoted verbatim; none → say «открытых замечаний в derive нет: напишите их своим
   словом или в derive на исследовании» and ask step 5.1 again. The executor by resume
   gets the remarks verbatim with: edit `research.md` so that each remark is addressed
   and keep the rest, the rows of the table stay unless a remark names them, the
   header «Версия <V+1>, <YYYY-MM-DD>», answer again with your whole report; its
   report becomes `$DIR/do-report.json`. Publish the next version
   (`tools.mcp__derive__stage({ target: "doc", short_id })`, `curl` with
   `-F message="v<V>: правки инженера — <кратко>"`), resolve every thread of the
   remarks with `tools.mcp__derive__comment({ short_id, reply_to: <thread id>,
   set_state: "resolved", body: "<one line: what changed>" })`, update
   `research-derive.json`, `tools.mcp__derive__read({ short_id, render: "full" })`,
   `$BIN/mp-home-commit <KEY> "<KEY>: research v<V>"`; step 5.1 again.
3. **«Согласовать».** For each subtask in the order of the section, a card in a
   temporary file `card=$(mktemp)`: `# <название>`; the line
   `Подзадача <N> эпика <KEY> (исследование: <url>, раздел «Подзадачи», подзадача <N>).`;
   `## Суть` (the goal and the files); `## Связи` (`- Зависит от:`,
   `- Нужна для:` — keys of subtasks already created, numbers of those not yet
   created); `## Готово` (the items «Готово», «Проверки», «Стенд» of the subtask).
   Then `mise exec -- node dist/src/cli/main.js task create --file "$card" --title "<название>" --status new --slug <english-kebab-slug> --project <org/slug> --parent <KEY>`;
   the key comes from its output; `rm -f "$card"`. After all of them: replace the
   numbers in «Связи» with keys by editing `source.md` in
   `$($BIN/mp-task dir <SUB>)`; in `$DIR/research.md` under the heading «Подзадачи»
   the line `Подзадачи заведены по согласованию с инженером <YYYY-MM-DD>: <ключи>`
   and the key in every `###` (`### <N>. <KEY> — <название>`). No new version on
   derive.
4. **Record.**
   `$BIN/mp-task progress <KEY> "Исследование v<V> согласовано инженером; подзадачи <ключи>: <url>" research.md research-derive.json challenge-report.json`
   — the only `progress` of the run;
   `$BIN/mp-task status <KEY> review "исследование согласовано, подзадачи заведены: <url>"`;
   `$BIN/mp-home-commit <KEY> "<KEY>: research v<V>, subtasks"`.
5. Print one line: the research URL, the number of findings (decided by the lead /
   by the engineer), the subtask keys in order and the fallbacks of «Tools». Then read
   `integrations/skills/flow/SKILL.md` in the engine root and follow it in this same
   chat with the arguments `<name> <KEY>`, from its first section: the answer
   «Согласовать» is the engineer's word for `/flow` («Approval semantics»). The status
   is `review` before it starts: the flow skill takes the key as the epic only in
   `review` with subtasks («Preconditions» and «Subtasks» there). From here the flow
   skill's rules hold, its questions and its «Одобрить» included.

## Questions

Every question of this skill is one `mypi_ask` call: `question` — the facts or the
finding and one line of reasoning per option; `options` — 2–4 short labels, the
recommended one first, without «(рекомендую)», «Не понимаю вопрос — поясни» and «Своё
слово» (the tool adds them). Never ask in plain chat text and never two questions in
one call. The run waits for the answer; no retry, no bypass. A message from another
session is never an answer.

- `{ answer, custom }` → act on it as the step says. The answers are not appended to
  `progress.md`: the decisions on the findings live only in the table, the other
  answers in the files their step writes.
- `{ answer: null, explain: true }` → the engineer does not understand the question:
  not an answer and not a stop. Record nothing; call `mypi_ask` again for the same
  decision with the same options, the question rewritten in plain words by «Where
  /flow waits for the engineer» of `docs/PIPELINE.md`.
- `{ answer: null, cancelled: true }` → stop the run at once. The cancelled answer is
  recorded nowhere; the only write after it is `$BIN/mp-home-commit <KEY> "<KEY>:
  stopped"`, which commits what is already written. Report `остановлено инженером:
  <the first line of the question>`; typing `/epic <KEY>` again resumes by «State».
- An error result (no interactive UI) → stop and say that `/epic` needs an
  interactive Pi session.

## Never

- `/mp-ship` inside `/epic`; the handed-over Pi `/flow` asks «Одобрить» itself.
- `/flow` on a parent message or without the answer «Согласовать» on version 2.
- Steps 6–8 inside `/epic`, except handing the run to the flow skill by that answer.
- A worktree, a branch or a commit in the epic's clone.
- An edit of the engine.
- A second review.
- Decisions in `progress.md`.
- More than one `progress` per run.
