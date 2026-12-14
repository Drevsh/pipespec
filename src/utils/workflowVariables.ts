import type { PipelineState, WorkflowVariable } from '../types/pipeline.ts';

const VARIABLE_TOKEN_REGEX = /\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g;

export function sanitizeVariableKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
}

export function extractVariableReferences(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  VARIABLE_TOKEN_REGEX.lastIndex = 0;
  while ((match = VARIABLE_TOKEN_REGEX.exec(text)) !== null) {
    const key = match[1];
    if (key && !seen.has(key)) {
      seen.add(key);
      found.push(key);
    }
  }
  return found;
}

export function substituteVariables(
  text: string,
  variables: WorkflowVariable[] = [],
): string {
  if (!text || variables.length === 0) return text;
  const valueMap = new Map<string, string>();
  for (const v of variables) {
    const key = v.key.trim();
    if (key) {
      valueMap.set(key, v.defaultValue);
    }
  }
  if (valueMap.size === 0) return text;

  VARIABLE_TOKEN_REGEX.lastIndex = 0;
  return text.replace(VARIABLE_TOKEN_REGEX, (fullMatch, key: string) => {
    if (valueMap.has(key)) {
      return valueMap.get(key)!;
    }
    return fullMatch;
  });
}

export interface UndefinedVariableUsage {
  key: string;
  location: string;
  target:
    | { kind: 'workflow' }
    | { kind: 'station'; stationId: string }
    | { kind: 'edge'; edgeId: string };
}

export function findUndefinedVariables(state: PipelineState): UndefinedVariableUsage[] {
  const definedKeys = new Set(
    (state.workflow.variables || [])
      .map((v) => v.key.trim())
      .filter(Boolean),
  );
  const usages: UndefinedVariableUsage[] = [];
  const dedupe = new Set<string>();

  const checkText = (
    text: string | undefined,
    location: string,
    target: UndefinedVariableUsage['target'],
    scopeId: string,
  ) => {
    if (!text) return;
    for (const ref of extractVariableReferences(text)) {
      if (!definedKeys.has(ref)) {
        const keyId = `${scopeId}:${ref}`;
        if (!dedupe.has(keyId)) {
          dedupe.add(keyId);
          usages.push({ key: ref, location, target });
        }
      }
    }
  };

  checkText(state.workflow.description, 'Workflow description', { kind: 'workflow' }, 'wf');
  checkText(
    state.workflow.executionNotes,
    'Global execution instructions',
    { kind: 'workflow' },
    'wf',
  );

  for (const station of state.stations) {
    checkText(
      station.notes,
      `Station "${station.label}" notes`,
      { kind: 'station', stationId: station.id },
      `st:${station.id}`,
    );
  }

  for (const edge of state.edges) {
    checkText(
      edge.label,
      'Connection label',
      { kind: 'edge', edgeId: edge.id },
      `edge:${edge.id}`,
    );
    checkText(
      edge.approvalPrompt,
      'Approval gate prompt',
      { kind: 'edge', edgeId: edge.id },
      `edge:${edge.id}`,
    );
  }

  return usages;
}
