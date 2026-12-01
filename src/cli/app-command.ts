import { homedir } from 'node:os';
import type { AppCommand, Artifact, EventType, RecordKind, TextInput } from '../app/commands.js';
import { RECORD_KINDS } from '../app/commands.js';
import { readInputFile } from '../app/input-text.js';
import { captureInput, commandText, decisionInput, hookInput, notificationInput, promptInput, questionInput, sessionHint, stopInput } from '../app/session-input.js';
import { resolveApiTokensPath } from '../app/api-tokens.js';
import { InputError } from '../shared/errors.js';
import { PAGE_LIMIT_DEFAULT } from '../shared/page.js';
import type { Command } from './command.js';

export function appCommand(command: Exclude<Command, { type: 'help' }>, env: Readonly<Record<string, string | undefined>> = {},
  parentPid = process.ppid): AppCommand {
  if (command.type === 'initialize') return { name: 'db_init' };
  if (command.type === 'list') return { name: 'project_list', ...(command.org === undefined ? {} : { org: command.org }) };
  if (command.type === 'add') return { name: 'project_add', identity: command.identity, code: command.code,
    ...(command.checkoutPath === undefined ? {} : { checkoutPath: command.checkoutPath }), repository: command.repository };
  if (command.type === 'update') return { name: 'project_update', identity: command.identity,
    ...(command.checkoutPath === undefined ? {} : { expectedCheckoutPath: command.expectedCheckoutPath ?? null, checkoutPath: command.checkoutPath }),
    ...(command.repository === undefined ? {} : { expectedRepository: command.expectedRepository ?? null, repository: command.repository }) };
  const { name, args: a, options: o } = command;
  const opt = (key: string) => typeof o[key] === 'string' ? o[key] as string : undefined;
  const required = (key: string) => { const value = opt(key); if (!value) throw new InputError('--' + key + ' required'); return value; };
  const scope = opt('scope') === undefined ? { type: 'global' as const } : { reference: opt('scope')! };
  const journalScope = opt('scope') ? { reference: opt('scope')! } : { type: 'global' as const };
  const runtime = env['XDG_RUNTIME_DIR'] ? { runtime: env['XDG_RUNTIME_DIR'] } : {};
  function source(index: number): TextInput {
    if (opt('file') && a[index] !== undefined) throw new InputError('Use text or --file, not both');
    if (opt('file')) return { file: required('file') };
    if (a[index] === undefined) throw new InputError('Text or --file required');
    return { text: a[index] };
  }
  switch (name) {
    case 'bootstrap': return { name: 'bootstrap' };
    case 'capture': return { name: 'capture', source: source(0) };
    case 'note': return { name: 'note_add', title: a[0]!, body: source(1), scope };
    case 'error': return { name: 'error_add', project: a[0]!, text: a[1]! };
    case 'project resolve': return { name: 'project_resolve', path: a[0]! };
    case 'project flow': {
      const value = opt('question-check-threshold');
      if (value === undefined) return { name: 'project_flow', project: a[0]! };
      const threshold = Number(value);
      if (value.trim() === '' || !Number.isFinite(threshold)) throw new InputError('--question-check-threshold must be a number from 0 to 1');
      return { name: 'project_flow', project: a[0]!, questionCheckThreshold: threshold };
    }
    case 'project relativize': return { name: 'project_relativize', apply: Boolean(o['apply']) };
    case 'project remove': return { name: 'project_remove', identity: a[0]!, expectedCode: required('expected-code') };
    case 'org remove': return { name: 'org_remove', org: a[0]! };
    case 'warmup': {
      const hint = sessionHint(env, parentPid);
      return { name: 'warmup', ...(opt('scope') === undefined ? {} : { scope: opt('scope')! }),
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }),
        ...(opt('max-chars') === undefined ? {} : { maxChars: Number(opt('max-chars')) }),
        ...(hint === undefined ? {} : { session: hint }), caller: { pid: parentPid, ...runtime } };
    }
    case 'journal add': {
      const kind = opt('kind');
      if (kind === undefined) {
        if (a[0] === undefined || opt('data') !== undefined) throw new InputError('journal add needs <text>, or --kind with --data');
        return { name: 'journal_add', text: a[0], scope: journalScope };
      }
      if (!(RECORD_KINDS as readonly string[]).includes(kind)) throw new InputError('--kind must be one of ' + RECORD_KINDS.join(', '));
      if (a[0] !== undefined) throw new InputError('Use <text> or --kind with --data, not both');
      let data: unknown;
      try { data = JSON.parse(required('data')); } catch (e) { if (e instanceof InputError) throw e; data = undefined; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new InputError('--data must be a JSON object');
      return { name: 'journal_record', scope: journalScope, kind: kind as RecordKind, data: data as Record<string, unknown> };
    }
    case 'journal import': return { name: 'journal_import' };
    case 'journal read': return { name: 'journal_read', scope: o['all'] ? 'all' : journalScope,
      ...(opt('from') === undefined ? {} : { from: opt('from')! }),
      ...(opt('to') === undefined ? {} : { to: opt('to')! }),
      ...(opt('type') === undefined ? {} : { eventType: opt('type') as EventType }),
      ...(opt('limit') === undefined ? {} : { limit: Number(opt('limit')) }) };
    case 'task create': return { name: 'task_create', title: required('title'), status: required('status'),
      slug: required('slug'), source: source(0), project: required('project'), adoptSource: Boolean(o['adopt-source']),
      ...(opt('parent') === undefined ? {} : { parent: opt('parent')! }) };
    case 'task list': return { name: 'task_list',
      ...(opt('project') === undefined ? {} : { project: opt('project')! }),
      ...(opt('status') === undefined ? {} : { status: opt('status')! }) };
    case 'task show': return { name: 'task_show', key: a[0]! };
    case 'task touch': return { name: 'task_touch', key: a[0]! };
    case 'task worktree': return { name: 'task_worktree', key: a[0]! };
    case 'task status': {
      const hint = sessionHint(env, parentPid);
      return { name: 'task_status', key: a[0]!, status: a[1]!, reason: required('reason'), ...(hint === undefined ? {} : { session: hint }),
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }) };
    }
    case 'task title': return { name: 'task_title', key: a[0]!, title: a[1]!, reason: required('reason') };
    case 'task parent': return { name: 'task_parent', key: a[0]!, parent: a[1] === 'none' ? null : a[1]!, reason: required('reason') };
    case 'task progress': {
      const artifacts: unknown = opt('artifacts') ? JSON.parse(readInputFile(required('artifacts'))) : [];
      if (!Array.isArray(artifacts) || artifacts.some(a => !a || typeof a !== 'object'
        || typeof a.path !== 'string' || (a.text !== undefined && typeof a.text !== 'string')
        || Object.keys(a).some(k => !['path', 'text'].includes(k)))) throw new InputError('Artifacts must be [{path,text?}]');
      return { name: 'task_progress', key: a[0]!, text: a[1]!, artifacts: artifacts as Artifact[] };
    }
    case 'status list': return { name: 'status_list' };
    case 'status add': return { name: 'status_add', code: a[0]!, terminal: Boolean(o['terminal']) };
    case 'status rename': return { name: 'status_rename', code: a[0]!, newCode: a[1]! };
    case 'status terminal':
      if (!['true', 'false'].includes(a[1]!)) throw new InputError('Use true or false');
      return { name: 'status_terminal', code: a[0]!, terminal: a[1] === 'true' };
    case 'status remove': return { name: 'status_remove', code: a[0]! };
    case 'context read': return { name: 'context_read', path: a[0]!, ...(opt('revision') === undefined ? {} : { revision: opt('revision')! }) };
    case 'context commit': return { name: 'context_commit', paths: a, message: required('message') };
    case 'context restore': return { name: 'context_restore', path: a[0]!, revision: required('revision') };
    case 'backup': return o['publish'] ? { name: 'backup_publish', dryRun: Boolean(o['dry-run']), selectedPaths: o['file'] as string[] ?? [] } :
      { name: 'backup', destination: a[0]! };
    case 'restore': return opt('repository') ? { name: 'restore_published', repository: required('repository'), commit: required('commit') } :
      { name: 'restore', backupDirectory: a[0]! };
    case 'home migrate-tasks': return { name: 'home_migrate_tasks', dryRun: Boolean(o['dry-run']) };
    case 'sessions': return { name: 'sessions', ...runtime };
    case 'archive import': {
      const dirs = o['dir'] as string[] | undefined ?? [], agents = o['agent'] as string[] | undefined ?? [];
      if (dirs.length !== agents.length) throw new InputError('Each --dir needs its own --agent claude|pi');
      if (agents.some(agent => agent !== 'claude' && agent !== 'pi')) throw new InputError('--agent must be claude or pi');
      return { name: 'archive_import', home: env['HOME'] || homedir(),
        ...(dirs.length ? { dirs: dirs.map((path, i) => ({ agent: agents[i] as 'claude' | 'pi', path })) } : {}) };
    }
    case 'archive status': return { name: 'archive_status' };
    case 'archive search': return { name: 'archive_search', ...(a[0] === undefined ? {} : { q: a[0] }),
      ...(opt('scope') === undefined ? {} : { scope: opt('scope')! }),
      ...(opt('agent') === undefined ? {} : { agent: opt('agent') as 'claude' | 'pi' }),
      ...(opt('from') === undefined ? {} : { from: opt('from')! }), ...(opt('to') === undefined ? {} : { to: opt('to')! }),
      ...(o['include-peer'] ? { includePeer: true } : {}),
      ...(opt('limit') === undefined ? {} : { limit: Number(opt('limit')) }) };
    case 'archive show': return { name: 'archive_show', ...(a[0] === undefined ? {} : { id: Number(a[0]) }),
      ...(opt('session') === undefined ? {} : { session: opt('session')! }),
      ...(opt('agent') === undefined ? {} : { agent: opt('agent') as 'claude' | 'pi' }),
      ...(opt('before') === undefined ? {} : { before: Number(opt('before')) }), ...(opt('after') === undefined ? {} : { after: Number(opt('after')) }),
      ...(opt('offset') === undefined ? {} : { offset: Number(opt('offset')) }), ...(opt('limit') === undefined ? {} : { limit: Number(opt('limit')) }),
      ...(o['include-peer'] ? { includePeer: true } : {}) };
    case 'session register': {
      const agent = required('agent');
      if (agent !== 'claude' && agent !== 'pi') throw new InputError('--agent must be claude or pi');
      let session: { nativeId: string; name?: string; fork: boolean };
      if (o['hook']) {
        if (agent !== 'claude') throw new InputError('--hook is only for --agent claude');
        if (opt('native-id') !== undefined || opt('name') !== undefined || o['fork']) throw new InputError('Use --hook or --native-id, not both');
        session = hookInput(readInputFile(0));
      } else session = { nativeId: required('native-id'), ...(opt('name') === undefined ? {} : { name: opt('name')! }), fork: Boolean(o['fork']) };
      const socket = opt('socket') ?? (agent === 'claude' && env['CLAUDE_CODE_MESSAGING_SOCKET'] ? env['CLAUDE_CODE_MESSAGING_SOCKET'] : undefined);
      const herdr = /^[a-z][a-z0-9_-]{0,31}$/.test(env['MYPI_HERDR_NAME'] ?? '') ? env['MYPI_HERDR_NAME'] : undefined;
      return { name: 'session_register', agent, pid: Number(required('pid')), nativeId: session.nativeId,
        ...(session.name === undefined ? {} : { sessionName: session.name }), ...(socket === undefined ? {} : { socket }), fork: session.fork,
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }), ...(herdr === undefined ? {} : { herdrName: herdr }), ...runtime };
    }
    case 'session prompt': {
      const agent = required('agent');
      if (agent !== 'claude' && agent !== 'pi') throw new InputError('--agent must be claude or pi');
      let input: { nativeId: string; counted: boolean; command?: string };
      if (o['hook']) {
        if (agent !== 'claude') throw new InputError('--hook is only for --agent claude');
        if (opt('native-id') !== undefined || opt('command') !== undefined) throw new InputError('Use --hook or --native-id, not both');
        input = promptInput(readInputFile(0));
      } else {
        if (opt('command') !== undefined && agent !== 'pi') throw new InputError('--command is only for --agent pi');
        const command = opt('command') === undefined ? undefined : commandText(opt('command')!);
        input = { nativeId: required('native-id'), counted: true, ...(command === undefined ? {} : { command }) };
      }
      return { name: 'session_prompt', agent, nativeId: input.nativeId, counted: input.counted, ...(o['no-deliver'] ? { noDeliver: true } : {}),
        ...(input.command === undefined ? {} : { command: input.command }), ...runtime };
    }
    case 'session unregister': return { name: 'session_unregister', pid: Number(required('pid')), ...runtime };
    case 'session forget': return { name: 'session_forget', key: a[0]!, ...runtime };
    case 'event emit': {
      const envScope = env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] };
      if (o['hook']) {
        if (opt('from') !== undefined || opt('message') !== undefined) throw new InputError('Use --hook or --from, not both');
        if (opt('to') !== undefined) throw new InputError('Use --hook or --to, not both');
        if (!o['waiting']) throw new InputError('--hook requires --waiting');
        const pid = Number(required('pid'));
        const input = notificationInput(readInputFile(0));
        return { name: 'event_emit', kind: 'waiting', message: input.message, notification: input.type,
          session: { agent: 'claude', nativeId: input.nativeId, pid, ...runtime }, ...envScope,
          ...(input.transcript === undefined ? {} : { transcript: input.transcript }) };
      }
      return { name: 'event_emit', kind: o['waiting'] ? 'waiting' : 'turn_end', message: opt('message') ?? '', from: required('from'),
        ...(opt('to') === undefined ? {} : { to: opt('to')! }), ...runtime };
    }
    case 'event list': {
      const kind = opt('kind'), delivered = opt('delivered'), before = opt('before');
      if (kind !== undefined && kind !== 'turn_end' && kind !== 'waiting' && kind !== 'milestone' && kind !== 'message')
        throw new InputError('--kind must be turn_end, waiting, milestone or message');
      if (delivered !== undefined && delivered !== 'true' && delivered !== 'false') throw new InputError('--delivered must be true or false');
      if (before !== undefined && !(Number.isInteger(Number(before)) && Number(before) > 0)) throw new InputError('--before must be an event id');
      return { name: 'event_list', ...(opt('to') === undefined ? {} : { to: opt('to')! }),
        ...(opt('from') === undefined ? {} : { from: opt('from')! }), ...(kind === undefined ? {} : { kind }),
        ...(delivered === undefined ? {} : { delivered: delivered === 'true' }), ...(opt('q') === undefined ? {} : { q: opt('q')! }),
        ...(before === undefined ? {} : { before: Number(before) }),
        limit: opt('limit') === undefined ? PAGE_LIMIT_DEFAULT : Number(opt('limit')) };
    }
    case 'turn end': {
      const pid = Number(required('pid'));
      const input = stopInput(readInputFile(0));
      return { name: 'turn_end', nativeId: input.nativeId, active: input.active, message: input.message, pid,
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }), ...runtime,
        ...(input.transcript === undefined ? {} : { transcript: input.transcript }),
        ...(input.cwd === undefined ? {} : { cwd: input.cwd }), ...(input.scratchpad === undefined ? {} : { scratchpad: input.scratchpad }) };
    }
    case 'turn check': {
      if (required('agent') !== 'pi') throw new InputError('--agent must be pi');
      return { name: 'turn_check', agent: 'pi', file: required('file'), key: required('key'),
        ...(opt('since') === undefined ? {} : { since: opt('since')! }) };
    }
    case 'turn decision': {
      if (!o['hook']) throw new InputError('turn decision requires --hook');
      const input = decisionInput(readInputFile(0));
      return { name: 'turn_decision', agent: 'claude', nativeId: input.nativeId, decisions: input.decisions };
    }
    case 'turn record': {
      if (required('agent') !== 'pi') throw new InputError('--agent must be pi');
      return { name: 'turn_record', agent: 'pi', nativeId: required('native-id'), file: required('file'),
        ...(opt('since') === undefined ? {} : { since: opt('since')! }) };
    }
    case 'ask check': {
      if (o['hook']) {
        if (['agent', 'native-id', 'file', 'call', 'question', 'options'].some(key => o[key] !== undefined)) throw new InputError('ask check --hook takes no other options');
        return { name: 'ask_check', hook: questionInput(readInputFile(0)) };
      }
      const agent = opt('agent'), nativeId = opt('native-id');
      if (agent !== undefined && agent !== 'claude' && agent !== 'pi') throw new InputError('--agent must be claude or pi');
      if ((agent === undefined) !== (nativeId === undefined)) throw new InputError('Use --agent with --native-id');
      let options: unknown;
      try { options = JSON.parse(required('options')); } catch (e) { if (e instanceof InputError) throw e; options = undefined; }
      if (!Array.isArray(options) || options.some(option => typeof option !== 'string')) throw new InputError('--options must be a JSON array of strings');
      const hint = agent === undefined ? sessionHint(env, parentPid) : { agent: agent as 'claude' | 'pi', nativeId: nativeId! };
      return { name: 'ask_check', ...(hint === undefined ? {} : { agent: hint.agent, nativeId: hint.nativeId }), question: required('question'),
        options: options as string[], ...(opt('file') === undefined ? {} : { file: opt('file')! }), ...(opt('call') === undefined ? {} : { call: opt('call')! }) };
    }
    case 'archive capture': {
      const agent = required('agent');
      if (agent !== 'claude' && agent !== 'pi') throw new InputError('--agent must be claude or pi');
      if (o['hook']) {
        if (agent !== 'claude') throw new InputError('--hook is only for --agent claude');
        if (opt('file') !== undefined) throw new InputError('Use --hook or --file, not both');
        const input = captureInput(readInputFile(0));
        return { name: 'archive_capture', agent, nativeId: input.nativeId, ...(input.transcript === undefined ? {} : { file: input.transcript }) };
      }
      return { name: 'archive_capture', agent, file: required('file') };
    }
    case 'archive forget': return { name: 'archive_forget', ...(opt('session') === undefined ? {} : { session: opt('session')! }),
      ...(opt('key') === undefined ? {} : { key: opt('key')! }), ...(opt('before') === undefined ? {} : { before: opt('before')! }) };
    case 'inbox': {
      const hint = sessionHint(env, parentPid);
      return { name: 'inbox', ...(a[0] === undefined ? {} : { key: a[0] }), ...(hint === undefined ? {} : { session: hint }),
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }) };
    }
    case 'send': {
      const hint = sessionHint(env, parentPid);
      return { name: 'message_send', key: a[0]!, body: source(1), ...(hint === undefined ? {} : { session: hint }),
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }), ...runtime };
    }
    case 'open': {
      const agent = opt('agent');
      if (agent !== undefined && agent !== 'claude' && agent !== 'pi') throw new InputError('--agent must be claude or pi');
      const hint = sessionHint(env, parentPid);
      return { name: 'open_session', keys: a, ...(agent === undefined ? {} : { agent }),
        ...(o['new'] ? { new: true } : {}), ...(opt('session') === undefined ? {} : { target: opt('session')! }),
        ...(opt('permission-mode') === undefined ? {} : { permissionMode: opt('permission-mode')! }),
        ...(opt('message') === undefined ? {} : { message: opt('message')! }),
        ...(hint === undefined ? {} : { session: hint }),
        ...(env['MYPI_SCOPE'] === undefined ? {} : { envScope: env['MYPI_SCOPE'] }),
        ...(env['XDG_STATE_HOME'] ? { stateHome: env['XDG_STATE_HOME'] } : {}),
        ...(env['XDG_CONFIG_HOME'] ? { configHome: env['XDG_CONFIG_HOME'] } : {}), ...runtime };
    }
    case 'token create': return { name: 'api_token_create', file: resolveApiTokensPath(env), tokenName: a[0]!, permission: required('permission'),
      ...(opt('sender') === undefined ? {} : { sender: opt('sender')! }) };
    case 'token list': return { name: 'api_token_list', file: resolveApiTokensPath(env) };
    case 'token revoke': return { name: 'api_token_revoke', file: resolveApiTokensPath(env), tokenName: a[0]! };
    default: throw new InputError('Unknown workspace command');
  }
}
