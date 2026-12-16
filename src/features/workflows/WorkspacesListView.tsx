import { Layers } from 'lucide-react';
import { WorkspaceCliDownloadPanel } from '../../components/WorkspaceCliDownloadPanel';
import type { CloudSyncStatus } from '../../hooks/useCloudWorkspaceSync';
import type { WorkflowCollection } from '../../types/pipeline';

interface WorkspacesListViewProps {
  collections: WorkflowCollection[];
  totalCollectionCount: number;
  cloudSyncStatus: CloudSyncStatus;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  canCreate: boolean;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onNotify?: (message: string) => void;
}

export function WorkspacesListView({
  collections,
  totalCollectionCount,
  cloudSyncStatus,
  searchQuery,
  onSearchQueryChange,
  canCreate,
  onSelectWorkspace,
  onCreateWorkspace,
  onNotify,
}: WorkspacesListViewProps) {
  return (
    <section aria-label="Workspaces" className="space-y-5">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Organize workflows, agents, MCP configurations, files, and skills into reusable workspaces.
      </p>
      <input
        type="search"
        aria-label="Search workspaces"
        placeholder="Search workspaces..."
        value={searchQuery}
        onChange={(event) => onSearchQueryChange(event.target.value)}
        className="w-full max-w-lg px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
      />
      {cloudSyncStatus === 'loading' ? (
        <p className="text-sm text-slate-500">Loading workspaces...</p>
      ) : collections.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {collections.map((collection) => (
            <button
              key={collection.id}
              type="button"
              data-testid={`workspace-card-${collection.id}`}
              onClick={() => onSelectWorkspace(collection.id)}
              className="text-left p-5 space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Layers className="w-4 h-4 text-blue-600" aria-hidden="true" />
                {collection.name}
              </span>
              {collection.description && (
                <span className="block text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                  {collection.description}
                </span>
              )}
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {collection.workflowIds.length}{' '}
                {collection.workflowIds.length === 1 ? 'workflow' : 'workflows'} ·{' '}
                {(collection.extraMcpServerIds || []).length} MCP ·{' '}
                {(collection.fileIds || []).length}{' '}
                {(collection.fileIds || []).length === 1 ? 'file' : 'files'} ·{' '}
                {(collection.extraSkillIds || []).length}{' '}
                {(collection.extraSkillIds || []).length === 1 ? 'skill' : 'skills'}
              </span>
              {(collection.extraAgentIds || []).length > 0 && (
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {(collection.extraAgentIds || []).length}{' '}
                  {(collection.extraAgentIds || []).length === 1 ? 'agent' : 'agents'}
                </span>
              )}
              {collection.updatedAt && (
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Updated {new Date(collection.updatedAt).toLocaleDateString()}
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="p-8 text-center bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
          <h2 className="font-semibold">
            {totalCollectionCount ? 'No matching workspaces' : 'Create your first workspace'}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {totalCollectionCount
              ? 'Try a different search.'
              : 'Start empty or add workflows and resources during setup.'}
          </p>
          {!totalCollectionCount && canCreate && (
            <button
              type="button"
              onClick={onCreateWorkspace}
              className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md"
            >
              New Workspace
            </button>
          )}
        </div>
      )}

      <WorkspaceCliDownloadPanel compact onNotify={onNotify} />
    </section>
  );
}

