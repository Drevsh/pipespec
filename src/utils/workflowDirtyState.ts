import type { PipelineState } from '../types/pipeline';

/**
 * Produces a deterministic fingerprint of a workflow's authorable content
 * (workflow config, stations, edges, and visual annotations) independent of catalog-level lists
 * so published workflows can accurately detect unpublished local edits.
 */
export function computeWorkflowContentFingerprint(
  state: Pick<PipelineState, 'workflow' | 'stations' | 'edges' | 'canvasAnnotations'>,
): string {
  const wf = state.workflow;
  const normalized = {
    workflow: {
      slug: wf.slug,
      title: wf.title,
      description: wf.description,
      targetHarness: wf.targetHarness === 'github-claude' ? 'github-claude' : 'opencode',
      executionNotes: wf.executionNotes || '',
      globalAgentIds: [...(wf.globalAgentIds || [])],
      globalSkillIds: [...(wf.globalSkillIds || [])],
      globalBinaryFileIds: [...(wf.globalBinaryFileIds || [])],
      workflowTemplateId: wf.workflowTemplateId ?? null,
      workflowPolicyIds: [...(wf.workflowPolicyIds || [])],
      mcpServerIds: [...(wf.mcpServerIds || [])],
      inlineDefinitions: Boolean(wf.inlineDefinitions),
      variables: (wf.variables || []).map((v) => ({
        key: v.key,
        defaultValue: v.defaultValue,
        description: v.description || '',
      })),
    },
    stations: (state.stations || []).map((s) => ({
      id: s.id,
      definitionId: s.definitionId,
      label: s.label,
      x: Math.round(s.x),
      y: Math.round(s.y),
      width: s.width ?? null,
      optional: Boolean(s.optional),
      notes: s.notes || '',
      agentIds: [...(s.agentIds || [])],
      skillIds: [...(s.skillIds || [])],
      binaryFileIds: [...(s.binaryFileIds || [])],
    })),
    edges: (state.edges || []).map((e) => ({
      id: e.id,
      sourceId: e.sourceId,
      targetId: e.targetId,
      label: e.label || '',
      conditionType: e.conditionType || 'default',
      maxRetries: e.maxRetries ?? null,
      requiresApproval: Boolean(e.requiresApproval),
      approvalPrompt: e.approvalPrompt || '',
    })),
    canvasAnnotations: {
      phaseFrames: (state.canvasAnnotations?.phaseFrames || []).map((frame) => ({
        id: frame.id,
        label: frame.label,
        stationIds: [...frame.stationIds],
      })),
      stickyNotes: (state.canvasAnnotations?.stickyNotes || []).map((note) => ({
        id: note.id,
        text: note.text,
        x: Math.round(note.x),
        y: Math.round(note.y),
      })),
    },
  };

  return JSON.stringify(normalized);
}

export function hasWorkflowUnpublishedChanges(
  localState: Pick<PipelineState, 'workflow' | 'stations' | 'edges' | 'canvasAnnotations'>,
  publishedState: Pick<PipelineState, 'workflow' | 'stations' | 'edges' | 'canvasAnnotations'> | null | undefined,
): boolean {
  if (!publishedState) return false;
  return (
    computeWorkflowContentFingerprint(localState) !==
    computeWorkflowContentFingerprint(publishedState)
  );
}
