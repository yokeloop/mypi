# ADR 0007: Any session messages any session

Date: 2026-12-17
Status: accepted

Amends ADR 0004 and ADR 0005.

## Context

A message between sessions (MCP `send_message`, CLI `mypi send`, `/open <key>
--message`) went only from a direct parent to its child: a project or an
organization chat to its task, the main chat to a project or an organization
(ADR 0004, decision 2). The engine refused everything else, and the role prompts
forbade messaging other sessions. In FSK-95 a Pi task chat twice refused to send a
finished handoff to its organization chat, and the engineer forwarded the text by
hand. The engineer's words:

> в рамках задачи FKS-95 агент не смог почему то отправить сообщение в одну из родительских сессий из за каких то ролей. Посмотри историю этого чата и давай заведем задачу на исправление этого ограничения - агенты должны иметь возможность без ограничений общаться друг с другом - любые с любыми

## Decision

1. Any registered key (`global`, an organization, a project, a task; Claude and
   Pi) writes to any other: up, down, sideways, into another organization. A
   message is refused only for an unknown recipient, empty text or the sender's
   own key. This replaces decision 2 of ADR 0004.
2. The server computes the relation of the sender to the recipient from
   `parents()`: `parent` when the sender is a parent of the recipient, `child`
   when the recipient is a parent of the sender, `other` otherwise. It puts it in
   the field `relation` of the message rows that `claim`, `pending` and `browse`
   return, without a migration. The frame follows it: `parentFrame` for a parent,
   `[mypi: сообщение дочерней сессии …]` for a child,
   `[mypi: сообщение сессии …]` otherwise and for a row without the field. The
   parent frame and `PARENT_MESSAGE` do not change; the two new frames do not
   match `PARENT_MESSAGE`.
3. `turn_end` and `waiting` are still created only in a turn that a parent's
   message opened. The milestone goes to the last **parent** that wrote to the
   task, else the project chat; a message from another session does not move it.
   This refines decision 4 of ADR 0005.
4. Decision 5 of ADR 0004 is widened: a message from any other session never
   stands in for the engineer's word for /do, /mp-ship, merge, release, migration
   or an engine update.
5. The operation `parent_check` is removed; a device and a server of different
   versions are separated by `version_mismatch`.

## Consequences

- The recipient of a message from a non-parent answers with an explicit
  `send_message`; automatic answers and finding sessions are MP-127.
- A message to the main chat records its `message_sent` fact in the global
  journal scope.
- Role prompts, tool descriptions, CLI help, skills and documentation allow
  messaging any session when the work needs it or the engineer asks.
