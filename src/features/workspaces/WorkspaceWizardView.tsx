import { Layers } from 'lucide-react';
import type {
  BinaryFileAsset,
  CollectionHarnessPreference,
  MarkdownDefinition,
  McpServerConfig,
} from '../../types/pipeline';
import { HARNESS_PRESETS } from '../../utils/harnessPresets';
import type { SavedWorkflowRecord } from '../../utils/workspaceStore';

interface WorkspaceWizardHeaderProps {
  isDuplicating: boolean;
  step: number;
}

export function WorkspaceWizardHeader({ isDuplicating, step }: WorkspaceWizardHeaderProps) {
  return (
    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex items-center gap-2 min-w-0">
        <Layers className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
          {isDuplicating ? 'Duplicate Workspace' : 'New Workspace'}
        </h2>
      </div>
      <ol aria-label="Workspace creation steps" className="flex gap-3 text-sm">
        {['Details', 'Resources', 'Review'].map((label, index) => (
          <li
            key={label}
            aria-current={step === index ? 'step' : undefined}
            className={`flex-1 border-b-2 pb-2 ${
              step === index
                ? 'border-blue-600 font-semibold text-blue-700 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>
    </div>
  );
}

interface WorkspaceWizardReviewProps {
  name: string;
  description: string;
  preferredHarness: CollectionHarnessPreference;
  selectedIds: string[];
  extraAgentIds: string[];
  extraMcpIds: string[];
  selectedFileIds: string[];
  extraSkillIds: string[];
  workflowById: Map<string, SavedWorkflowRecord>;
  availableAgents: MarkdownDefinition[];
  availableMcpServers: McpServerConfig[];
  availableFiles: BinaryFileAsset[];
  availableSkills: MarkdownDefinition[];
}

export function WorkspaceWizardReview({
  name,
  description,
  preferredHarness,
  selectedIds,
  extraAgentIds,
  extraMcpIds,
  selectedFileIds,
  extraSkillIds,
  workflowById,
  availableAgents,
  availableMcpServers,
  availableFiles,
  availableSkills,
}: WorkspaceWizardReviewProps) {
  const sections = [
    [
      'Workflows',
      selectedIds.map(
        (id) => workflowById.get(id)?.state.workflow.title || `Unavailable workflow (${id})`,
      ),
    ],
    [
      'Agents',
      extraAgentIds.map(
        (id) => availableAgents.find((agent) => agent.id === id)?.name || `Unavailable agent (${id})`,
      ),
    ],
    [
      'MCP servers',
      extraMcpIds.map(
        (id) =>
          availableMcpServers.find((server) => server.id === id)?.name ||
          `Unavailable MCP server (${id})`,
      ),
    ],
    [
      'Files',
      selectedFileIds.map(
        (id) => availableFiles.find((file) => file.id === id)?.name || `Unavailable file (${id})`,
      ),
    ],
    [
      'Skills',
      extraSkillIds.map(
        (id) => availableSkills.find((skill) => skill.id === id)?.name || `Unavailable skill (${id})`,
      ),
    ],
  ] as const;

  const hasAnyResources =
    selectedIds.length > 0 ||
    selectedFileIds.length > 0 ||
    extraMcpIds.length > 0 ||
    extraSkillIds.length > 0 ||
    extraAgentIds.length > 0;

  return (
    <section aria-label="Workspace review" className="space-y-4">
      <h3 className="font-semibold">{name.trim()}</h3>
      {description.trim() && (
        <p className="text-sm text-slate-600 dark:text-slate-400">{description.trim()}</p>
      )}
      <p className="text-sm">
        Default export layout:{' '}
        {preferredHarness === 'auto'
          ? 'Auto (match workflows)'
          : HARNESS_PRESETS.find((preset) => preset.id === preferredHarness)?.label}
      </p>
      {sections.map(([label, names]) => (
        <div key={label}>
          <h4 className="text-sm font-medium">
            {label} ({names.length})
          </h4>
          {names.length ? (
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-600 dark:text-slate-400">
              {names.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">None selected</p>
          )}
        </div>
      ))}
      {!hasAnyResources && (
        <p className="text-sm text-slate-500">
          You can add resources after creating this workspace.
        </p>
      )}
    </section>
  );
}
