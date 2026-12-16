import type { DefinitionKind, MarkdownDefinition } from '../../types/pipeline.ts';

export type EditableDefinitionKind = DefinitionKind;

export interface OpenEditorTab {
  tabId: string;
  kind: EditableDefinitionKind;
  /** `null` until a newly created definition has been saved for the first time. */
  definitionId: string | null;
  title: string;
  isNew: boolean;
  isDirty: boolean;
  initialMarkdownView?: 'source' | 'preview';
}

export function isTabEditableKind(kind: DefinitionKind): kind is EditableDefinitionKind {
  return kind === 'station' || kind === 'agent' || kind === 'skill' || kind === 'workflow';
}

export function getEditableKindLabel(kind: EditableDefinitionKind): string {
  switch (kind) {
    case 'station':
      return 'Station';
    case 'agent':
      return 'AI Agent';
    case 'skill':
      return 'Skill';
    case 'workflow':
      return 'Workflow Policy';
  }
}

export function getNewTabDefaultTitle(kind: EditableDefinitionKind): string {
  return `New ${getEditableKindLabel(kind)}`;
}

export function buildExistingTabId(definitionId: string): string {
  return `def:${definitionId}`;
}

export function buildNewTabId(kind: EditableDefinitionKind, sequence: number): string {
  return `new:${kind}:${sequence}`;
}

export interface OpenTabResult {
  tabs: OpenEditorTab[];
  activeTabId: string;
  nextSequence: number;
}

/**
 * Opens an editor tab for an existing definition (focusing it if already open)
 * or creates a brand-new untitled tab when `definition` is null.
 */
export function openEditorTabInList(
  tabs: OpenEditorTab[],
  params: {
    definition: Pick<MarkdownDefinition, 'id' | 'name' | 'kind'> | null;
    kind: EditableDefinitionKind;
    initialMarkdownView?: 'source' | 'preview';
  },
  nextSequence: number,
): OpenTabResult {
  if (params.definition) {
    const existing = tabs.find((tab) => tab.definitionId === params.definition!.id);
    if (existing) {
      return {
        tabs: tabs.map((tab) =>
          tab.tabId === existing.tabId
            ? {
                ...tab,
                title: tab.isDirty ? tab.title : params.definition!.name,
              }
            : tab,
        ),
        activeTabId: existing.tabId,
        nextSequence,
      };
    }

    const tabId = buildExistingTabId(params.definition.id);
    const created: OpenEditorTab = {
      tabId,
      kind: params.kind,
      definitionId: params.definition.id,
      title: params.definition.name,
      isNew: false,
      isDirty: false,
      initialMarkdownView: params.initialMarkdownView,
    };
    return {
      tabs: [...tabs, created],
      activeTabId: tabId,
      nextSequence,
    };
  }

  const tabId = buildNewTabId(params.kind, nextSequence);
  const created: OpenEditorTab = {
    tabId,
    kind: params.kind,
    definitionId: null,
    title: getNewTabDefaultTitle(params.kind),
    isNew: true,
    isDirty: false,
    initialMarkdownView: params.initialMarkdownView,
  };
  return {
    tabs: [...tabs, created],
    activeTabId: tabId,
    nextSequence: nextSequence + 1,
  };
}

export interface CloseTabResult {
  tabs: OpenEditorTab[];
  activeTabId: string | null;
}

/**
 * Closes a tab and selects an adjacent remaining tab if the closed tab was active,
 * or returns `null` (returning to the underlying workspace view) when no tabs remain.
 */
export function closeEditorTabInList(
  tabs: OpenEditorTab[],
  activeTabId: string | null,
  tabIdToClose: string,
): CloseTabResult {
  const index = tabs.findIndex((tab) => tab.tabId === tabIdToClose);
  if (index === -1) {
    return { tabs, activeTabId };
  }

  const nextTabs = tabs.filter((tab) => tab.tabId !== tabIdToClose);
  if (activeTabId !== tabIdToClose) {
    return { tabs: nextTabs, activeTabId };
  }

  if (nextTabs.length === 0) {
    return { tabs: nextTabs, activeTabId: null };
  }

  const fallbackIndex = Math.min(index, nextTabs.length - 1);
  return {
    tabs: nextTabs,
    activeTabId: nextTabs[fallbackIndex].tabId,
  };
}

export function updateEditorTabInList(
  tabs: OpenEditorTab[],
  tabId: string,
  patch: Partial<Pick<OpenEditorTab, 'title' | 'isDirty'>>,
): OpenEditorTab[] {
  return tabs.map((tab) => (tab.tabId === tabId ? { ...tab, ...patch } : tab));
}

/**
 * Upgrades a tab after saving (e.g., turns a new untitled tab into a saved definition tab
 * and clears its dirty flag).
 */
export function syncSavedEditorTabInList(
  tabs: OpenEditorTab[],
  activeTabId: string | null,
  tabId: string,
  savedDefinition: Pick<MarkdownDefinition, 'id' | 'name'>,
): { tabs: OpenEditorTab[]; activeTabId: string | null } {
  const nextTabs = tabs.map((tab) =>
    tab.tabId === tabId
      ? {
          ...tab,
          definitionId: savedDefinition.id,
          title: savedDefinition.name,
          isNew: false,
          isDirty: false,
        }
      : tab,
  );
  return { tabs: nextTabs, activeTabId };
}

/**
 * Removes any open tabs pointing to a deleted definition.
 */
export function removeTabsForDefinitionInList(
  tabs: OpenEditorTab[],
  activeTabId: string | null,
  definitionId: string,
): CloseTabResult {
  const target = tabs.find((tab) => tab.definitionId === definitionId);
  if (!target) {
    return { tabs, activeTabId };
  }
  return closeEditorTabInList(tabs, activeTabId, target.tabId);
}
