---
name: grill
description: Grill a plan in mypi — "/grill <plan or topic>" interviews the engineer one question at a time about the plan's open product decisions and records each answer verbatim in the knowledge tree of the session's level (decisions.md, glossary.md, adr/ in home), never in a clone. Use when the engineer asks to grill a plan, stress-test it against recorded decisions or capture decisions while discussing it.
---

# Grill

## The loop — for every decision question

Mandatory, in this order, for every decision question about the plan:

1. Ask exactly one decision question with the question tool (see «How to ask»).
2. When the answer arrives, before anything else — before thinking about or asking the
   next question — record it: append it to the level's `decisions.md` (and `glossary.md`
   or `adr/` when they apply, see «Record each answer»), call `context_write`, then push
   home with `git -C <engine root>/home push origin main` — a rejected push follows the
   «Home» rule of the engine's `AGENTS.md` (pull `--no-rebase`, push again; ask only on a
   conflict).
3. Only then go to the next question.

A decision question whose record is not committed and pushed is not finished. The
closing summary lists the commits.

Two questions are not decision questions and are not recorded: «what to grill» when there
are no arguments (see «Input») and «keep going or wrap up» near 15 questions (see «When
to stop»).

## Input

The arguments after the command are the plan, design or topic to grill. Without
arguments, the first question asks what to grill: its options are candidate plans or
topics from the level (its open tasks, recent plans), and the free answer covers the
rest. This question is not recorded.

## Level files

The target level is the session's scope from its warmup. Paths are relative to home:

- `global` → `INDEX.md`, `decisions.md`, `glossary.md`, `adr/` at the root of home;
- an organization → `projects/<org>/…`;
- a project → `projects/<org>/<project>/…`;
- a task (`CODE-N`) → the level of its project, and the decision line names the task key.

If the level's `INDEX.md` already links a decisions branch or a glossary under another
name, write there. Create files and branches lazily, only when there is something to
write. A new branch gets a line in the level's `INDEX.md` in the same commit, following
the neighbouring lines, in the language of that `INDEX.md`.

## Before the first question

This is the material the plan is checked against. Do not mention missing files.

- Read (`context_read`) the level's `INDEX.md`, its `decisions.md`, `glossary.md` and
  `adr/`, where they exist.
- For a project or task level, also read the project's clone `projects/<org>/<project>/`
  at the engine root: its `AGENTS.md` and the code the plan touches.
- Read the history of the clone's affected files:
  `git -C <clone> log -n 50 --format='%h %s%n%b' -- <files>`. A `Rejected:` or
  `Constraint:` trailer found there is grill material; cite it when the plan argues with
  it.
- If a question can be answered by exploring the codebase, explore the codebase instead.
  The same holds for the knowledge tree: read, do not ask.
- Before the first write, check `git -C <engine root>/home status --short` and leave
  other changes alone.

## What to ask

Ask only about the plan's open product decisions — what the engineer would notice
looking at one result. Walk down each branch of the design tree, resolving dependencies
between decisions one-by-one. Do not batch unrelated questions. Do not ask:

- what the plan, the card or the engineer's latest words already say;
- what the engineer could answer only by knowing the agent's internals;
- a bare «continue?»;
- for confirmation of your own recommendation.

Decide those yourself and collect them for the summary under «Принято без вас».

## How to ask

Every question is a decision between options, never an open «why» or «what triggers
this» question. Each question is clear without the session's context: it carries its
context, explains every term in plain words, says for each option what it leads to for
the engineer, and gives one recommendation. One question, one decision; wait for the
answer before moving on.

Write the question, the header, the option labels and the rationales in the engineer's
language — the language of their message and of the topic. The recommended option is
always option 1. Never add an «Other» or «Другое» option yourself: the tool adds the free
answer. The tool depends on the agent:

- Claude Code — `AskUserQuestion`: a header of at most 12 characters, two or three
  options of yours; the label of option 1 ends with exactly `(рекомендую)`, and each
  option has a one-line rationale; the last option is always «Не понимаю вопрос —
  поясни» («Where /flow waits for the engineer» of `docs/PIPELINE.md`). Claude Code adds
  the free answer itself.
- Pi — `mypi_ask`: `question` and 2–4 `options`, the recommended one first, without
  «(рекомендую)», «Не понимаю вопрос — поясни» and «Своё слово» (the tool adds them
  itself). The answer comes as `{answer, custom}`, or `{"answer":null,"explain":true}`.

When the engineer chooses «Не понимаю вопрос — поясни», record nothing and ask the same
decision again in plain words with the same options. In Pi, if the question is
cancelled (`cancelled`) or the tool returns an error (no interactive UI), stop asking, go
to the summary and list the unasked questions in it.

## During the session

Here "glossary" means the level's `glossary.md` together with its recorded decisions
(`decisions.md` and `adr/`).

### Challenge against the glossary

When the engineer uses a term that conflicts with the existing language in the
glossary, call it out immediately. "Your glossary defines 'cancellation' as X, but you
seem to mean Y — which is it?"

### Sharpen fuzzy language

When the engineer uses vague or overloaded terms, propose a precise canonical term.
"You're saying 'account' — do you mean the Customer or the User? Those are different
things."

### Discuss concrete scenarios

When discussing domain relationships, stress-test them with specific scenarios. Invent
scenarios that probe edge cases and force the engineer to be precise about the
boundaries between concepts.

### Cross-reference with code

When the engineer states how something works, check whether the clone's code agrees. On
finding a contradiction, surface it: "Your code cancels entire Orders, but you just said
partial cancellation is possible — which is right?"

## Record each answer

This is step 2 of the loop. Don't batch these up — capture them as they happen.

- Append the engineer's answer verbatim as a line to the level's `decisions.md`:
  `- **<decision>** (<YYYY-MM-DD>, <task key or topic>): «<verbatim answer>»`, following
  the file's existing lines, if there are any.
- Write a resolved term to `glossary.md` per
  [reference/GLOSSARY-FORMAT.md](reference/GLOSSARY-FORMAT.md).
- A decision that meets all three ADR conditions also gets `adr/NNNN-<slug>.md` per
  [reference/ADR-FORMAT.md](reference/ADR-FORMAT.md), and its line in `decisions.md`
  ends with the link `— [ADR NNNN](adr/NNNN-<slug>.md)`.

Edit the files with file tools. `context_write` gets exactly the changed paths,
`INDEX.md` when a branch is new, and the message `grill: <level> — <short decision>`. A
rejected push follows the «Home» rule of the engine's `AGENTS.md`: pull `--no-rebase`, push
again, and ask the engineer only on a merge conflict, naming the files; the commit stays.
Never write into a clone or the engine source.

## When to stop

When a full pass down the decision tree surfaces no new open decisions. Around 15
questions, ask with the same tool whether to keep going or wrap up. This question is not
recorded.

## Closing summary

The summary has four parts:

1. the engineer's decisions, with quotes;
2. «Принято без вас» — the agent's decisions, each with its reason;
3. the files written, with their commits and the push result;
4. questions not asked or left open.

## Scope

The skill creates no tasks, changes no statuses, writes no `plan.md` and no code. It does
not change a task's plan: if a task's plan was grilled, the summary names what in the
plan disagrees with the answers.
