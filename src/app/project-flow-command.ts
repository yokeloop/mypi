import { flowFile, readProjectFlow } from './project-flow.js';
import { contextFiles } from '../infrastructure/filesystem/context-files.js';
import { contextGit } from '../infrastructure/git/context-git.js';
import { projectGit } from '../infrastructure/git/project-git.js';
import { DEFAULT_QUESTION_CHECK_THRESHOLD, DEFAULT_TASK_BRANCH, parseFlow, parseIdentity } from '../modules/projects/public.js';
import type { Project } from '../modules/projects/public.js';
import { InputError } from '../shared/errors.js';

function findProject(projects: Project[], reference: string): Project {
  const project = (() => {
    if (/^[A-Z]+$/.test(reference)) return projects.find(p => p.code === reference);
    const { org, slug } = parseIdentity(reference);
    return projects.find(p => p.org === org && p.slug === slug);
  })();
  if (!project) throw new InputError('Unknown project: ' + reference);
  return project;
}

export function projectFlow(projects: Project[], root: string, reference: string) {
  const project = findProject(projects, reference);
  const files = contextFiles(root);
  const { source, flow } = readProjectFlow(files, project);
  const integration = flow.integration
    ?? (project.checkoutPath === null ? 'main' : projectGit(project.checkoutPath).defaultBranch() ?? 'main');
  return {
    project: project.org + '/' + project.slug, code: project.code, source, file: files.path(flowFile(project)),
    integration, taskBranch: flow.taskBranch ?? DEFAULT_TASK_BRANCH, prTarget: flow.prTarget ?? integration,
    mergeMethod: flow.mergeMethod ?? 'merge', release: flow.release ?? null,
    questionCheckThreshold: flow.questionCheckThreshold ?? DEFAULT_QUESTION_CHECK_THRESHOLD,
  };
}

export function setQuestionCheckThreshold(projects: Project[], root: string, reference: string, value: number) {
  const project = findProject(projects, reference);
  const files = contextFiles(root);
  const path = flowFile(project);
  const expected = files.read(path);
  const object: Record<string, unknown> = {};
  if (expected !== undefined) {
    parseFlow(expected, files.path(path));
    Object.assign(object, JSON.parse(expected));
  }
  object.questionCheckThreshold = value;
  const text = JSON.stringify(object, null, 2) + '\n';
  parseFlow(text, files.path(path));
  if (expected === undefined) files.create(path, text);
  else files.replace(path, text, expected);
  contextGit(root).commit([path], 'Set questionCheckThreshold of ' + project.code + ' to ' + value);
  return projectFlow(projects, root, reference);
}
