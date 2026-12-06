import {
  AlertTriangle,
  Check,
  Cloud,
  CloudUpload,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getFirestoreUpgradeUrl } from '../firebase';
import type { CloudSyncStatus } from '../hooks/useCloudWorkspaceSync';
import { useAuth } from '../state/AuthContext';

interface CloudAccountMenuProps {
  cloudSyncStatus: CloudSyncStatus;
  cloudError: string | null;
  lastSyncedAt: string | null;
  onPublishCurrentWorkflow: () => Promise<void>;
  onReloadCatalog: () => Promise<void>;
}

function getInitials(displayName: string | null, email: string | null): string {
  const source = (displayName || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function CloudAccountMenu({
  cloudSyncStatus,
  cloudError,
  lastSyncedAt,
  onPublishCurrentWorkflow,
  onReloadCatalog,
}: CloudAccountMenuProps) {
  const { user, authReady, authBusy, authError, signInWithGoogle, signOutUser } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!authReady) {
    return null;
  }

  if (!user) {
    return (
      <div className="relative" ref={containerRef}>
        <button
          type="button"
          data-testid="topbar-signin-button"
          aria-label="Sign in with Google"
          disabled={authBusy}
          onClick={() => void signInWithGoogle()}
          title="Sign in with Google to upload agents, skills, stations, MCP servers, and publish shared workflows"
          className="inline-flex items-center gap-1.5 px-2.5 md:px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-[34px] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {authBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Sign in</span>
        </button>
        {authError && (
          <div className="absolute right-0 mt-2 w-72 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-3 shadow-lg z-50 text-xs text-red-700 dark:text-red-300">
            {authError}
          </div>
        )}
      </div>
    );
  }

  const initials = getInitials(user.displayName, user.email);
  const isBusy = cloudSyncStatus === 'loading' || cloudSyncStatus === 'saving';
  const hasError = cloudSyncStatus === 'error' || cloudSyncStatus === 'quota-exceeded';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        data-testid="topbar-account-button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={user.email || user.displayName || 'Signed-in contributor'}
        className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors shrink-0 min-h-[36px] md:min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="w-5 h-5 rounded-full object-cover"
          />
        ) : (
          <span className="w-5 h-5 rounded-full bg-blue-700 text-white text-[10px] font-semibold inline-flex items-center justify-center">
            {initials}
          </span>
        )}
        {isBusy ? (
          <Loader2
            className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin"
            aria-hidden="true"
          />
        ) : hasError ? (
          <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
        ) : (
          <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {user.displayName || 'Signed in'}
            </div>
            {user.email && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </div>
            )}
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Uploads &amp; published workflows are shared publicly in the database.
            </div>
          </div>

          <div className="p-3 space-y-3">
            {cloudSyncStatus === 'ready' && (
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg px-3 py-2">
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Shared catalog connected
                  {lastSyncedAt
                    ? ` · ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </span>
              </div>
            )}

            {(cloudSyncStatus === 'saving' || cloudSyncStatus === 'loading') && (
              <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-lg px-3 py-2">
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
                <span>
                  {cloudSyncStatus === 'loading'
                    ? 'Loading shared catalog...'
                    : 'Saving to shared database...'}
                </span>
              </div>
            )}

            {(cloudSyncStatus === 'error' || cloudSyncStatus === 'quota-exceeded') && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 space-y-2 text-xs text-red-800 dark:text-red-300">
                <p className="leading-relaxed break-words">
                  {cloudError || 'Unable to sync with shared database.'}
                </p>
                {cloudSyncStatus === 'quota-exceeded' && (
                  <a
                    href={getFirestoreUpgradeUrl()}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block underline font-medium text-red-900 dark:text-red-200"
                  >
                    Open Firestore console
                  </a>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onPublishCurrentWorkflow()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50"
              >
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                Save Workflow
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onReloadCatalog()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 p-2">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => {
                setOpen(false);
                void signOutUser();
              }}
              className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
