import type { MarkdownDefinition, PipelineState, WorkflowConfig } from '../types/pipeline.ts';
import { parseFrontmatter } from './markdownParser.ts';

export function getWorkflowPolicyIds(
  workflow: WorkflowConfig,
  definitions: MarkdownDefinition[],
): string[] {
  const assigned = Array.isArray(workflow.workflowPolicyIds)
    ? workflow.workflowPolicyIds
    : workflow.workflowTemplateId ? [workflow.workflowTemplateId] : [];
  const strictHandoffDefinition = definitions.find(
    (def) =>
      def.kind === 'workflow'
      && (def.id === 'workflow-strict-handoff' || def.filename === 'strict-artifact-handoff.md'),
  );
  return [...new Set([
    ...(strictHandoffDefinition ? [strictHandoffDefinition.id] : []),
    ...assigned.filter((id): id is string => typeof id === 'string'),
    ...definitions.filter((def) => def.kind === 'workflow' && def.mandatory === true).map((def) => def.id),
  ])];
}

export function applyMandatoryWorkflowPolicies(state: PipelineState): PipelineState {
  const workflowPolicyIds = getWorkflowPolicyIds(state.workflow, state.definitions);
  return {
    ...state,
    workflow: {
      ...state.workflow,
      workflowTemplateId: workflowPolicyIds[0] ?? null,
      workflowPolicyIds,
      inlineDefinitions: false,
    },
  };
}

export function workflowPolicyExportContent(def: MarkdownDefinition): string {
  if (def.kind !== 'workflow') return def.content;
  const parsed = parseFrontmatter(def.content);
  if (parsed.unclosedFrontmatter) {
    throw new Error(`Cannot export policy "${def.name}": its frontmatter is not closed.`);
  }
  const yaml = parsed.hasFrontmatter
    ? parsed.rawYaml.split('\n').filter((line) => !/^mandatory\s*:/i.test(line)).join('\n').trimEnd()
    : '';
  return `---\n${yaml ? `${yaml}\n` : ''}mandatory: ${def.mandatory === true}\n---\n\n${parsed.body.trim()}\n`;
}
