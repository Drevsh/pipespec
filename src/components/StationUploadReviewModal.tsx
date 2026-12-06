import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MarkdownDefinition } from '../types/pipeline';
import { normalizeFilename, normalizeTags } from '../utils/markdownParser';
import {
  analyzeStationUpload,
  finalizeStationUploadDraft,
  getStationDraftMissingFields,
  isStationDraftReady,
  normalizeArtifactList,
  STATION_FIELD_LABELS,
  upsertStationFrontmatter,
  type StationEditableField,
  type StationUploadDraft,
} from '../utils/stationFrontmatter';
import { getTagColors } from '../utils/tagColors';

interface StationUploadReviewModalProps {
  initialDrafts: StationUploadDraft[];
  onCommit: (definitions: MarkdownDefinition[]) => void;
  onClose: () => void;
}

const EDITABLE_FIELD_LABELS: Record<StationEditableField, string> = {
  name: 'Station Name',
  description: 'Description',
  tags: 'Tags',
  inputs: 'Inputs',
  outputs: 'Outputs',
};

function splitDelimitedTokens(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function StationUploadReviewModal({
  initialDrafts,
  onCommit,
  onClose,
}: StationUploadReviewModalProps) {
  const [drafts, setDrafts] = useState<StationUploadDraft[]>(initialDrafts);
  const [activeId, setActiveId] = useState<string>(initialDrafts[0]?.id ?? '');
  const [tagInput, setTagInput] = useState('');
  const [inputArtifactText, setInputArtifactText] = useState('');
  const [outputArtifactText, setOutputArtifactText] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const addMoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const activeIndex = useMemo(() => {
    const idx = drafts.findIndex((d) => d.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [drafts, activeId]);

  const activeDraft = drafts[activeIndex] ?? null;

  const missingById = useMemo(() => {
    const map = new Map<string, StationEditableField[]>();
    for (const draft of drafts) {
      map.set(draft.id, getStationDraftMissingFields(draft));
    }
    return map;
  }, [drafts]);

  const readyCount = useMemo(
    () => drafts.filter((d) => (missingById.get(d.id)?.length ?? 0) === 0).length,
    [drafts, missingById],
  );

  const allReady = drafts.length > 0 && readyCount === drafts.length;

  const activeMissing = activeDraft ? missingById.get(activeDraft.id) ?? [] : [];

  const nextIncompleteDraft = useMemo(() => {
    if (drafts.length <= 1) return null;
    for (let offset = 1; offset < drafts.length; offset += 1) {
      const candidate = drafts[(activeIndex + offset) % drafts.length];
      if (!isStationDraftReady(candidate)) {
        return candidate;
      }
    }
    return null;
  }, [drafts, activeIndex]);

  const flushPendingInputsIntoDraft = (targetId: string): StationUploadDraft[] => {
    const pendingTags = splitDelimitedTokens(tagInput);
    const pendingInputs = splitDelimitedTokens(inputArtifactText);
    const pendingOutputs = splitDelimitedTokens(outputArtifactText);

    if (pendingTags.length === 0 && pendingInputs.length === 0 && pendingOutputs.length === 0) {
      return drafts;
    }

    const updated = drafts.map((d) => {
      if (d.id !== targetId) return d;
      return {
        ...d,
        tags: pendingTags.length > 0 ? normalizeTags([...d.tags, ...pendingTags]) : d.tags,
        inputs:
          !d.isEntryStation && pendingInputs.length > 0
            ? normalizeArtifactList([...d.inputs, ...pendingInputs])
            : d.inputs,
        outputs:
          pendingOutputs.length > 0
            ? normalizeArtifactList([...d.outputs, ...pendingOutputs])
            : d.outputs,
      };
    });

    setDrafts(updated);
    setTagInput('');
    setInputArtifactText('');
    setOutputArtifactText('');
    return updated;
  };

  const selectDraft = (nextId: string) => {
    if (activeDraft && nextId !== activeDraft.id) {
      flushPendingInputsIntoDraft(activeDraft.id);
    }
    setActiveId(nextId);
    setSubmitError(null);
  };

  const patchActiveDraft = (updater: (draft: StationUploadDraft) => StationUploadDraft) => {
    if (!activeDraft) return;
    setDrafts((prev) => prev.map((d) => (d.id === activeDraft.id ? updater(d) : d)));
    setSubmitError(null);
  };

  const handleAddTags = (rawValue: string) => {
    const tokens = splitDelimitedTokens(rawValue);
    if (tokens.length === 0) return;
    patchActiveDraft((d) => ({
      ...d,
      tags: normalizeTags([...d.tags, ...tokens]),
    }));
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    patchActiveDraft((d) => ({
      ...d,
      tags: d.tags.filter((t) => t !== tagToRemove),
    }));
  };

  const handleAddInputs = (rawValue: string) => {
    const tokens = splitDelimitedTokens(rawValue);
    if (tokens.length === 0) return;
    patchActiveDraft((d) => ({
      ...d,
      isEntryStation: false,
      inputs: normalizeArtifactList([...d.inputs, ...tokens]),
    }));
    setInputArtifactText('');
  };

  const handleRemoveInput = (itemToRemove: string) => {
    patchActiveDraft((d) => ({
      ...d,
      inputs: d.inputs.filter((item) => item !== itemToRemove),
    }));
  };

  const handleAddOutputs = (rawValue: string) => {
    const tokens = splitDelimitedTokens(rawValue);
    if (tokens.length === 0) return;
    patchActiveDraft((d) => ({
      ...d,
      outputs: normalizeArtifactList([...d.outputs, ...tokens]),
    }));
    setOutputArtifactText('');
  };

  const handleRemoveOutput = (itemToRemove: string) => {
    patchActiveDraft((d) => ({
      ...d,
      outputs: d.outputs.filter((item) => item !== itemToRemove),
    }));
  };

  const handleRemoveDraft = (draftId: string) => {
    const remaining = drafts.filter((d) => d.id !== draftId);
    if (remaining.length === 0) {
      onClose();
      return;
    }
    setDrafts(remaining);
    if (activeId === draftId) {
      setActiveId(remaining[0].id);
      setTagInput('');
      setInputArtifactText('');
      setOutputArtifactText('');
    }
    setSubmitError(null);
  };

  const handleAddMoreFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: StationUploadDraft[] = [];
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        if (!text.trim()) continue;
        added.push(analyzeStationUpload(file.name, text));
      } catch {
        // skip unreadable file
      }
    }
    if (added.length > 0) {
      if (activeDraft) {
        flushPendingInputsIntoDraft(activeDraft.id);
      }
      setDrafts((prev) => [...prev, ...added]);
      const firstIncomplete = added.find((d) => !isStationDraftReady(d)) ?? added[0];
      setActiveId(firstIncomplete.id);
      setSubmitError(null);
    }
  };

  const previewMarkdown = useMemo(() => {
    if (!activeDraft || !showPreview) return '';
    return upsertStationFrontmatter(activeDraft.rawContent, {
      name: activeDraft.name || activeDraft.originalFilename,
      description: activeDraft.description,
      tags: activeDraft.tags,
      inputs: activeDraft.inputs,
      outputs: activeDraft.outputs,
      isEntryStation: activeDraft.isEntryStation,
    });
  }, [activeDraft, showPreview]);

  const handleCommitAll = () => {
    const latestDrafts = activeDraft ? flushPendingInputsIntoDraft(activeDraft.id) : drafts;
    const firstIncomplete = latestDrafts.find((d) => !isStationDraftReady(d));
    if (firstIncomplete) {
      const missingLabels = getStationDraftMissingFields(firstIncomplete).map(
        (field) => EDITABLE_FIELD_LABELS[field],
      );
      setActiveId(firstIncomplete.id);
      setSubmitError(
        `Complete ${missingLabels.join(', ')} for "${firstIncomplete.name || firstIncomplete.originalFilename}" before adding to the library.`,
      );
      return;
    }

    const definitions = latestDrafts.map((draft) => finalizeStationUploadDraft(draft));
    onCommit(definitions);
  };

  if (!activeDraft) return null;

  const isMulti = drafts.length > 1;
  const activeMissingSet = new Set(activeMissing);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="station-upload-review-title"
      data-testid="station-upload-review-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className={`w-full ${isMulti ? 'max-w-4xl' : 'max-w-2xl'} bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="station-upload-review-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isMulti
                ? `Complete Station Frontmatter (${drafts.length} files)`
                : 'Complete Station Frontmatter'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Missing YAML frontmatter fields will be written into each station file before it is added to your library.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => addMoreInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Add .md
            </button>
            <input
              ref={addMoreInputRef}
              type="file"
              accept=".md,.markdown,.txt"
              multiple
              aria-label="Add more station markdown files"
              className="hidden"
              onChange={(e) => {
                void handleAddMoreFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close station upload review"
              className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          className={`flex-1 min-h-0 overflow-hidden ${
            isMulti ? 'flex flex-col md:grid md:grid-cols-[248px_minmax(0,1fr)]' : 'flex flex-col'
          }`}
        >
          {/* Multi-file queue sidebar / horizontal selector */}
          {isMulti && (
            <div
              data-testid="station-upload-queue"
              className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col shrink-0 md:min-h-0"
            >
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Uploaded Stations
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {readyCount}/{drafts.length} ready
                </span>
              </div>

              <div className="flex md:flex-col overflow-x-auto md:overflow-y-auto md:overflow-x-hidden divide-x md:divide-x-0 md:divide-y divide-slate-200 dark:divide-slate-800">
                {drafts.map((draft, idx) => {
                  const missing = missingById.get(draft.id) ?? [];
                  const ready = missing.length === 0;
                  const isActive = draft.id === activeDraft.id;
                  return (
                    <div
                      key={draft.id}
                      data-testid={`station-upload-item-${idx}`}
                      className={`group flex items-start gap-1.5 px-3 py-2.5 min-w-[200px] md:min-w-0 transition-colors ${
                        isActive
                          ? 'bg-white dark:bg-slate-900'
                          : 'hover:bg-white/70 dark:hover:bg-slate-900/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectDraft(draft.id)}
                        aria-current={isActive ? 'step' : undefined}
                        className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                      >
                        <div className="flex items-center gap-1.5">
                          {ready ? (
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertCircle
                              className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={`text-xs font-semibold truncate ${
                              isActive
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {draft.name.trim() || draft.originalFilename}
                          </span>
                        </div>
                        <div className="mt-0.5 pl-5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {draft.filename}
                        </div>
                        <div
                          className={`mt-1 pl-5 text-[11px] truncate ${
                            ready
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ready
                            ? 'Ready to add'
                            : `Missing: ${missing.map((m) => m).join(', ')}`}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveDraft(draft.id)}
                        aria-label={`Remove ${draft.name || draft.originalFilename} from upload batch`}
                        title="Remove from upload batch"
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0 opacity-75 group-hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Station Editor */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Active file context strip */}
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText
                  className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                  {activeDraft.originalFilename}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {!activeDraft.hadFrontmatter
                    ? 'No YAML frontmatter detected'
                    : activeDraft.initialMissingFields.length > 0
                      ? `Originally missing: ${activeDraft.initialMissingFields
                          .map((f) => STATION_FIELD_LABELS[f])
                          .join(', ')}`
                      : 'Frontmatter complete'}
                </span>
              </div>

              <span
                data-testid="active-draft-status"
                className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${
                  activeMissing.length === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {activeMissing.length === 0 ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Ready
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    {activeMissing.length} field{activeMissing.length === 1 ? '' : 's'} remaining
                  </>
                )}
              </span>
            </div>

            {submitError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-md"
              >
                {submitError}
              </div>
            )}

            {/* Name & Filename */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <label
                    htmlFor="station-upload-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Station Name
                  </label>
                  {activeMissingSet.has('name') ? (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Required
                    </span>
                  ) : activeDraft.autoSuggestedFields.includes('name') ? (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Suggested from file
                    </span>
                  ) : null}
                </div>
                <input
                  id="station-upload-name"
                  type="text"
                  value={activeDraft.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    patchActiveDraft((d) => ({
                      ...d,
                      name: nextName,
                      autoSuggestedFields: d.autoSuggestedFields.filter((f) => f !== 'name'),
                    }));
                  }}
                  placeholder="e.g. Security Audit"
                  className={`w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 ${
                    activeMissingSet.has('name')
                      ? 'border-amber-400 dark:border-amber-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="station-upload-filename"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Export Filename (.md)
                </label>
                <input
                  id="station-upload-filename"
                  type="text"
                  value={activeDraft.filename}
                  onChange={(e) => {
                    const nextFile = e.target.value;
                    patchActiveDraft((d) => ({ ...d, filename: nextFile }));
                  }}
                  onBlur={() => {
                    patchActiveDraft((d) => ({
                      ...d,
                      filename: normalizeFilename(d.filename || d.name || d.originalFilename),
                    }));
                  }}
                  placeholder="security-audit.md"
                  className="w-full px-3 py-2 font-mono text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <label
                  htmlFor="station-upload-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Description
                </label>
                {activeMissingSet.has('description') ? (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    Required
                  </span>
                ) : activeDraft.autoSuggestedFields.includes('description') ? (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Suggested from content
                  </span>
                ) : null}
              </div>
              <textarea
                id="station-upload-description"
                rows={2}
                value={activeDraft.description}
                onChange={(e) => {
                  const nextDesc = e.target.value;
                  patchActiveDraft((d) => ({
                    ...d,
                    description: nextDesc,
                    autoSuggestedFields: d.autoSuggestedFields.filter((f) => f !== 'description'),
                  }));
                }}
                placeholder="Summarize what this station takes in, evaluates, and produces."
                className={`w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 resize-y ${
                  activeMissingSet.has('description')
                    ? 'border-amber-400 dark:border-amber-600'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
            </div>

            {/* Inputs & Outputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Inputs */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="station-upload-inputs"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Inputs
                  </label>
                  {activeMissingSet.has('inputs') && (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Add input or mark as entry station
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    id="station-upload-inputs"
                    type="text"
                    disabled={activeDraft.isEntryStation}
                    value={inputArtifactText}
                    onChange={(e) => setInputArtifactText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddInputs(inputArtifactText);
                      }
                    }}
                    placeholder={
                      activeDraft.isEntryStation
                        ? 'Entry station (no upstream inputs)'
                        : 'e.g. requirements.md'
                    }
                    className={`flex-1 min-w-0 px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-800 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-400 ${
                      activeMissingSet.has('inputs')
                        ? 'border-amber-400 dark:border-amber-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={activeDraft.isEntryStation || !inputArtifactText.trim()}
                    onClick={() => handleAddInputs(inputArtifactText)}
                    aria-label="Add station input"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={activeDraft.isEntryStation}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      patchActiveDraft((d) => ({
                        ...d,
                        isEntryStation: checked,
                      }));
                      if (checked) setInputArtifactText('');
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                  />
                  Entry station (no upstream inputs)
                </label>

                {!activeDraft.isEntryStation && activeDraft.inputs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {activeDraft.inputs.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => handleRemoveInput(item)}
                        aria-label={`Remove input ${item}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded hover:border-red-300 dark:hover:border-red-700 hover:text-red-700 dark:hover:text-red-300 transition-colors"
                      >
                        {item}
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Outputs */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="station-upload-outputs"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Outputs
                  </label>
                  {activeMissingSet.has('outputs') && (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Add at least one output
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    id="station-upload-outputs"
                    type="text"
                    value={outputArtifactText}
                    onChange={(e) => setOutputArtifactText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddOutputs(outputArtifactText);
                      }
                    }}
                    placeholder="e.g. architecture.md"
                    className={`flex-1 min-w-0 px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-800 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 ${
                      activeMissingSet.has('outputs')
                        ? 'border-amber-400 dark:border-amber-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={!outputArtifactText.trim()}
                    onClick={() => handleAddOutputs(outputArtifactText)}
                    aria-label="Add station output"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                </div>

                {activeDraft.outputs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {activeDraft.outputs.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => handleRemoveOutput(item)}
                        aria-label={`Remove output ${item}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded hover:border-red-300 dark:hover:border-red-700 hover:text-red-700 dark:hover:text-red-300 transition-colors"
                      >
                        {item}
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor="station-upload-tags"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Tags
                </label>
                {activeMissingSet.has('tags') && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    Add at least one tag
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Tag
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="station-upload-tags"
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTags(tagInput);
                      }
                    }}
                    placeholder="e.g. planning, security, qa (press Enter or comma)"
                    className={`w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 ${
                      activeMissingSet.has('tags')
                        ? 'border-amber-400 dark:border-amber-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  disabled={!tagInput.trim()}
                  onClick={() => handleAddTags(tagInput)}
                  aria-label="Add station tag"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>

              {activeDraft.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {activeDraft.tags.map((tag) => {
                    const palette = getTagColors(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded border transition-opacity hover:opacity-80 ${palette.chip}`}
                      >
                        #{tag}
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Collapsible Generated Markdown Preview */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                aria-expanded={showPreview}
                onClick={() => setShowPreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                {showPreview ? (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Preview generated frontmatter &amp; markdown
              </button>

              {showPreview && (
                <pre
                  data-testid="station-upload-preview"
                  className="mt-2.5 p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 overflow-x-auto max-h-56 whitespace-pre-wrap break-words"
                >
                  {previewMarkdown}
                </pre>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-3 shrink-0 rounded-b-lg">
          <div className="text-xs font-medium tabular-nums">
            {allReady ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {isMulti
                  ? `All ${drafts.length} stations ready to add`
                  : 'Station frontmatter complete'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                {isMulti
                  ? `${readyCount} of ${drafts.length} ready · Complete remaining entries to save`
                  : 'Complete required fields above to add this station'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors whitespace-nowrap"
            >
              Cancel
            </button>

            {isMulti && nextIncompleteDraft && (
              <button
                type="button"
                data-testid="station-upload-next-incomplete"
                onClick={() => selectDraft(nextIncompleteDraft.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                Next Incomplete
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              data-testid="station-upload-commit"
              onClick={handleCommitAll}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                allReady
                  ? 'text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {isMulti
                ? `Add ${drafts.length} Stations to Library`
                : 'Add Station to Library'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
