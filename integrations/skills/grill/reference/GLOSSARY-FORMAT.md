# Glossary Format

The glossary is `glossary.md` in the folder of the session's level (see «Level files» in
`SKILL.md`).

## Structure

```md
# {Level name} · Glossary

{One or two sentences: whose language this is and why it exists.}

**Order**:
{A one or two sentence description of the term}
_Avoid_: Purchase, transaction

**Invoice**:
A request for payment sent to a customer after delivery.
_Avoid_: Bill, payment request

**Customer**:
A person or organization that places orders.
_Avoid_: Client, buyer, account
```

## Rules

- **Be opinionated.** When multiple words exist for the same concept, pick the best one and list the others as aliases to avoid.
- **Flag conflicts explicitly.** If a term is used ambiguously, call it out in "Flagged ambiguities" with a clear resolution.
- **Keep definitions tight.** One or two sentences max. Define what it IS, not what it does.
- **Show relationships.** Use bold term names and express cardinality where obvious.
- **Only include terms specific to this level.** General programming concepts (timeouts, error types, utility patterns) don't belong even if the level uses them extensively. Before adding a term, ask: is this a concept unique to this level, or a general programming concept? Only the former belongs.
- **Group terms under subheadings** when natural clusters emerge. If all terms belong to a single cohesive area, a flat list is fine.

## Location and language

Create `glossary.md` lazily, when the first term is resolved. Write it in the language of
the level's existing documents (its `INDEX.md`).

Keep it free of implementation details. Do not treat it as a spec, a scratchpad, or a
repository for implementation decisions. It is a glossary and nothing else.
