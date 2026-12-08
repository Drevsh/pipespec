import { STARTER_DEFINITIONS } from '../data/starterLibrary';
import type { DefinitionKind, PipelineState } from '../types/pipeline';
import { isDefinitionCompatibleWithHarness } from './frontmatterValidator';
import { getWorkflowPolicyIds } from './workflowPolicies';

export function applyNewWorkflowDefaults(
  state: PipelineState,
): { state: PipelineState } | { error: string } {
  const orchestratorId = state.workflow.targetHarness === 'opencode'
    ? 'agent-orchestrator'
    : 'agent-claude-orchestrator';
  const defaults: { id: string; kind: DefinitionKind }[] = [
    { id: orchestratorId, kind: 'agent' },
    { id: 'workflow-strict-handoff', kind: 'workflow' },
  ];
  const definitions = [...state.definitions];

  for (const { id, kind } of defaults) {
    let definition = definitions.find((def) => def.id === id);
    if (!definition) {
      const starter = STARTER_DEFINITIONS.find((def) => def.id === id && def.kind === kind);
      if (!starter) return { error: `Cannot create workflow: built-in definition "${id}" is missing.` };
      definition = { ...starter, tags: [...starter.tags] };
      definitions.push(definition);
    }
    if (definition.kind !== kind || !isDefinitionCompatibleWithHarness(definition, state.workflow.targetHarness)) {
      return { error: `Cannot create workflow: "${definition.name}" is not a compatible ${kind}. Its owner must restore the built-in definition in the shared Library.` };
    }
  }

  return {
    state: {
      ...state,
      definitions,
      workflow: {
        ...state.workflow,
        globalAgentIds: state.workflow.globalAgentIds.includes(orchestratorId)
          ? state.workflow.globalAgentIds
          : [...state.workflow.globalAgentIds, orchestratorId],
        workflowTemplateId: 'workflow-strict-handoff',
        workflowPolicyIds: [...new Set([...getWorkflowPolicyIds(state.workflow, definitions), 'workflow-strict-handoff'])],
      },
    },
  };
}
