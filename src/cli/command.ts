import type { WorkspaceCommand } from './workspace-command.js';
import { parseWorkspaceCommand } from './workspace-command.js';
import { parseArgs } from 'node:util';
import { InputError } from '../shared/errors.js';

export type Command =
  | WorkspaceCommand
  | { type: 'help' }
  | { type: 'initialize' }
  | { type: 'list'; org?: string }
  | { type: 'add'; identity: string; code: string; checkoutPath?: string; repository: string }
  | { type: 'update'; identity: string; expectedCheckoutPath?: string | null; checkoutPath?: string;
    expectedRepository?: string | null; repository?: string };

export const usage = `mypi db init
mypi project add <org/project> --code <CODE> --repository <git-url> [--path <checkout>]
mypi project update <org/project> [(--expected-path <previous> | --expected-unset) --path <new-absolute-directory>] [(--expected-repository <previous> | --expected-repository-unset) --repository <git-url>]
mypi project list [--org <org>] | resolve <absolute-path>
mypi project flow <CODE|org/project> [--question-check-threshold <0..1>] (the project's branch flow from home/projects/<org>/<project>/flow.json, defaults without it; with the option writes that one field into flow.json and commits home)
mypi project relativize [--apply] (rewrites checkout and worktree paths stored absolute under this device's mypi root as projects/<org>/<project>[--<task>]; without --apply prints the plan)
mypi project remove <org/project> --expected-code <CODE> | org remove <org> (unreferenced registrations only; home folders stay)
mypi bootstrap | warmup [-s global|org|CODE|CODE-N] [--max-chars n]
mypi session register --agent claude|pi --pid <pid> (--native-id <id> [--name <name>] [--fork] | --hook) [--socket <path>]
mypi session prompt --agent claude --hook | --agent pi --native-id <id> [--no-deliver] [--command <text>] (marks the engineer's input: the session becomes the scope's active one and takes the waiting events of the key; after a switch to a session that already had a turn prints one pointer line, else nothing; --no-deliver only marks and prints; an input starting with / or equal to «принято» is journaled as a command)
mypi session unregister --pid <pid> | forget <key>
mypi session subscribe --pid <pid> (remote mode: holds the Pi session's subscription to the server's changes and delivers its claimed events to its socket; exits at once without server.json)
mypi sessions
mypi archive import [--dir <directory> --agent claude|pi]... | status (conversation archive archive.sqlite3 beside the state DB: import reads the engine root's Claude and Pi transcripts, or each --dir with its --agent, from each file's saved offset; status counts sessions, messages and bound keys and never creates the file)
mypi archive search [query] [-s global|org|CODE|CODE-N] [--agent claude|pi] [--from date|UTC] [--to date|UTC] [--limit n] [--include-peer] | show <id> [--before n --after n] | show --session <native-id> [--agent claude|pi] [--offset n --limit n] [--include-peer] (full-text search of the conversation archive: human turns and final answers, ranked, with snippets; without a query it lists sessions; show reads around a hit or pages a session)
mypi archive capture --agent claude --hook | --agent claude|pi --file <transcript> (records one transcript file into the conversation archive from its saved offset; --hook reads Claude's Stop or SessionEnd input from stdin; without a transcript it writes nothing; errors exit 1, never 2)
mypi archive forget [--session <native-id>] [--key <key>] [--before date|UTC] (deletes the matching messages from the conversation archive; at least one option, all given ones must match, --key is exact; session rows and their read offsets stay, so import and capture do not bring the text back; only on the user's explicit request)
mypi event emit --from <key> [--to <parent>] [--waiting] [--message text] | --waiting --hook --pid <pid> (records the event for the parent that started the turn, default the task's project, then sends that parent's undelivered events to its live Pi or Claude session)
mypi event list [--to <key>] [--from <key>] [--kind turn_end|waiting|milestone|message] [--delivered true|false] [--q text] [--before <id>] [--limit n] (events newest first, read-only; never marks them delivered)
mypi turn end --pid <pid> (reads Claude's Stop hook input from stdin; prints nothing, or one block decision per turn for documents made outside home and edited maps over 1500 characters; errors exit 1, never 2)
mypi turn check --agent pi --file <session> --key <key> [--since <entry-id>] (checks the Pi turn after that session entry; prints {} or {"reason":…} for documents made outside home and edited maps over 1500 characters; errors exit 1)
mypi turn record --agent pi --native-id <id> --file <session> [--since <entry-id>] (journals the Pi turn after that session entry: the full last reply as a stop and the turn's home files and derive links as artifacts, in the session key's scope; prints nothing)
mypi turn decision --hook (reads Claude's PostToolUse input for AskUserQuestion from stdin and journals one decision per answered question with the full answer; prints nothing)
mypi ask check --hook (reads Claude's PreToolUse input for AskUserQuestion from stdin; a noise question is journaled as a question_check decision and denied with the recommended option, otherwise prints nothing)
mypi ask check [--agent claude|pi --native-id <id>] [--file <session>] [--call <id>] --question <text> --options <JSON array> (the same check for one question; prints {"ask":true} or {"ask":false,"chosen":…,"reason":…})
mypi inbox [org|CODE|CODE-N|global|all] (prints and marks delivered the undelivered events; default: the session's registered key, else MYPI_SCOPE, else global)
mypi send <key> [text | --file source] (a parent's instruction to its child session: delivered live or queued until the next open)
mypi open <key...> [--agent claude|pi] [--new | --session <native-id>] [--permission-mode mode] [--message text]
mypi serve [--listen <IP>] [--port <n>] (HTTP API in the foreground: 127.0.0.1:8737 by default; see docs/HTTP-API.md)
mypi token create <name> --permission read|write|device [--sender global|CODE] | list | revoke <name> (HTTP API tokens in $XDG_CONFIG_HOME/mypi/api-tokens.json; create prints the token once; device tokens are for a device's server.json)
mypi capture [text | --file source]
mypi note <title> [text | --file source] [-s org | org/project]
mypi error <org/project> <text>
mypi journal add <text> [-s scope] | add --kind decision|command|stop|artifact|milestone --data <json> [-s scope] | read [-s scope | --all] [--from UTC --to UTC --type type --limit n] | import (journal -s: global (default), an organization (tb-ff), a project code (MP), a task key (MP-12), org/project, or type:key (org:tb-ff, project:MP, task:MP-12); global is not the whole journal, --all reads it all)
mypi task create [source | --file source] --title title --status code --slug slug --project org/project [--parent <key>] [--adopt-source]
mypi task list [--project org/project --status code] | show <key>
mypi task status <key> <code> --reason text | title <key> <title> --reason text | parent <key> <parent-key|none> --reason text
mypi task progress <key> <text> [--artifacts JSON-file] | touch <key> | worktree <key>
mypi status list | add <code> [--terminal] | rename <code> <new> | terminal <code> <true|false> | remove <code>
mypi context read <path> [--revision SHA] | commit <paths...> --message text | restore <path> --revision SHA
mypi backup <directory> | backup --publish [--dry-run] [--file exact-relative-path ...]
mypi restore <backup-directory> | restore --repository <absolute-local-clone> --commit <full-SHA>
mypi home migrate-tasks [--dry-run]
Task and journal saves are local SQLite operations, not Git commits or remote backups.
Import legacy JSONL explicitly after stopping old writers; keep the original files.
Local backup still requires clean, published context files. Publication uses existing home origin/main.
Results and errors are JSON; warmup prints Markdown (scope: -s, else the session's registered key, else MYPI_SCOPE, else global; --max-chars n caps it at n characters instead of 64 KiB).
open keys: an organization slug (tb-ff), a project code (MP), CODE-N, org/project or org/project#N; it needs a running Herdr server.
Set XDG_STATE_HOME to isolated state for development.
With $XDG_CONFIG_HOME/mypi/server.json (remote mode) project, org remove, status, task, journal add|read, event list|emit, note, capture, error, context, session register|unregister|prompt|forget, sessions, open, warmup, turn end, turn check, turn decision, turn record, ask check, inbox, send and archive run against that mypi serve with this device's home and session registry; other commands are refused (docs/M1-CLI.md).
`;

export function parseCommand(args: string[]): Command {
  if (args.length === 0 || (args.length === 1 && args[0] === '--help')) return { type: 'help' };
  const [group, action, ...rest] = args;
  if (group === 'db' && action === 'init' && rest.length === 0) return { type: 'initialize' };
  if (group === 'project' && action === 'list') {
    const { values, positionals } = parseArgs({ args: rest, options: { org: { type: 'string' } }, allowPositionals: true });
    if (positionals.length) throw new InputError('project list takes no positional arguments');
    return values.org === undefined ? { type: 'list' } : { type: 'list', org: values.org };
  }
  if (group === 'project' && action === 'add') {
    const { values, positionals } = parseArgs({
      args: rest, options: { code: { type: 'string' }, path: { type: 'string' }, repository: { type: 'string' } }, allowPositionals: true,
    });
    if (positionals.length !== 1 || !values.code || !values.repository) throw new InputError('project add requires org/project, --code and --repository <git-url>');
    const command: Command = { type: 'add', identity: positionals[0]!, code: values.code, repository: values.repository };
    if (values.path !== undefined) command.checkoutPath = values.path;
    return command;
  }
  if (group === 'project' && action === 'update') {
    const { values, positionals } = parseArgs({ args: rest, options: {
      'expected-path': { type: 'string' }, 'expected-unset': { type: 'boolean' }, path: { type: 'string' },
      'expected-repository': { type: 'string' }, 'expected-repository-unset': { type: 'boolean' }, repository: { type: 'string' },
    }, allowPositionals: true });
    const checkout = values.path !== undefined || values['expected-path'] !== undefined || values['expected-unset'] !== undefined;
    const source = values.repository !== undefined || values['expected-repository'] !== undefined
      || values['expected-repository-unset'] !== undefined;
    if (positionals.length !== 1 || (!checkout && !source)) throw new InputError('project update requires org/project and --path or --repository');
    if (checkout && (!values.path || (values['expected-path'] === undefined) !== (values['expected-unset'] === true))) {
      throw new InputError('project update requires org/project, --path and exactly one of --expected-path or --expected-unset');
    }
    if (source && (!values.repository
      || (values['expected-repository'] === undefined) !== (values['expected-repository-unset'] === true))) {
      throw new InputError('project update requires --repository and exactly one of --expected-repository or --expected-repository-unset');
    }
    return { type: 'update', identity: positionals[0]!,
      ...(checkout ? { expectedCheckoutPath: values['expected-path'] ?? null, checkoutPath: values.path! } : {}),
      ...(source ? { expectedRepository: values['expected-repository'] ?? null, repository: values.repository! } : {}) };
  }
  return parseWorkspaceCommand(args);
}
