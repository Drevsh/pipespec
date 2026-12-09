import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../state/AuthContext';
import type { MarkdownDefinition } from '../../types/pipeline';
import { fetchSkillCatalog, normalizeSkillCatalogUrl } from './skillCatalog';
import { addSkillCatalog, deleteSkillCatalog, listSkillCatalogs, type SharedSkillCatalog } from './skillCatalogStore';

interface SkillCatalogSettingsProps {
  userId: string | null;
  canContribute: boolean;
  onImport: (definitions: MarkdownDefinition[]) => Promise<{ saved: number; skipped: string[] } | null>;
}

export function SkillCatalogSettings({ userId, canContribute, onImport }: SkillCatalogSettingsProps) {
  const { user } = useAuth();
  const [catalogs, setCatalogs] = useState<SharedSkillCatalog[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCatalogs = useCallback(async () => {
    setCatalogs(await listSkillCatalogs());
    setLoaded(true);
  }, []);

  useEffect(() => {
    void loadCatalogs().catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : 'Could not load skill catalogs.');
    });
  }, [loadCatalogs]);

  const add = async () => {
    if (!userId || !canContribute || !user) {
      setError('Sign in with a verified Google account to add a catalog.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const normalized = normalizeSkillCatalogUrl(url);
      if (catalogs.some((catalog) => catalog.url === normalized)) {
        throw new Error('This catalog URL is already listed.');
      }
      const idToken = await user.getIdToken();
      const added = await addSkillCatalog(normalized, idToken);
      setCatalogs((previous) => [...previous, added].sort((a, b) => a.url.localeCompare(b.url)));
      setLoaded(true);
      setUrl('');
      setMessage('Catalog added to the shared database.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add the skill catalog.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (catalog: SharedSkillCatalog) => {
    if (!user) {
      setError('Sign in with a verified Google account to remove a catalog.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const idToken = await user.getIdToken();
      await deleteSkillCatalog(catalog.id, idToken);
      setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
      setMessage('Catalog removed. Previously imported skills remain in the library.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove the skill catalog.');
    } finally {
      setBusy(false);
    }
  };

  const importSkills = async (catalog: SharedSkillCatalog) => {
    if (!canContribute) {
      setError('Sign in with a verified Google account to import skills.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await fetchSkillCatalog(catalog.url);
      const saved = await onImport(result.definitions);
      if (!saved) throw new Error('Could not save skills to the shared database. Check the database sync error.');
      const parts = [`Saved ${saved.saved} skill${saved.saved === 1 ? '' : 's'} to the shared database.`];
      if (saved.skipped.length) parts.push(`Not updated (owned by another contributor or conflicts with a non-skill): ${saved.skipped.join(', ')}.`);
      if (result.omittedFiles.length) {
        const shown = result.omittedFiles.slice(0, 10).join(', ');
        const remainder = result.omittedFiles.length - 10;
        parts.push(`Supporting files were not imported: ${shown}${remainder > 0 ? ` and ${remainder} more` : ''}.`);
      }
      setMessage(parts.join(' '));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import catalog skills.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="skill-catalog-heading" className="space-y-4">
      <h2 id="skill-catalog-heading" className="font-display text-sm font-semibold">Skills catalogs</h2>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="skill-catalog-url" className="sr-only">Skill catalog base URL</label>
        <input id="skill-catalog-url" type="url" value={url} onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com/skills/" className="flex-1 min-w-48 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md" />
        <button type="button" disabled={busy || !canContribute} onClick={() => void add()}
          className="px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md disabled:opacity-50">Add catalog</button>
      </div>
      {!canContribute && <p className="text-xs text-slate-500">Sign in with a verified Google account to add catalogs and import skills.</p>}
      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400 break-words">{error}</p>}
      {message && <p role="status" className="text-xs text-slate-700 dark:text-slate-300 break-words">{message}</p>}
      {loaded && catalogs.length === 0 ? (
        <p className="text-xs text-slate-500">No shared skill catalogs configured.</p>
      ) : catalogs.length > 0 ? (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg">
          {catalogs.map((catalog) => (
            <li key={catalog.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span className="text-xs font-mono break-all">{catalog.url}</span>
              <div className="flex gap-2">
                <button type="button" disabled={busy || !canContribute} onClick={() => void importSkills(catalog)}
                  aria-label={`Fetch skills from ${catalog.url}`} className="px-3 py-1.5 text-xs font-semibold border rounded-md disabled:opacity-50">Fetch skills</button>
                {canContribute && userId === catalog.ownerId && (
                  <button type="button" disabled={busy} onClick={() => void remove(catalog)}
                    aria-label={`Remove catalog ${catalog.url}`} className="px-3 py-1.5 text-xs border rounded-md disabled:opacity-50">Remove</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
