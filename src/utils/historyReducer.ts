export const DEFAULT_MAX_HISTORY = 50;

export interface HistoryEntry<T> {
  state: T;
  label: string;
}

export interface HistoryState<T> {
  past: HistoryEntry<T>[];
  present: T;
  future: HistoryEntry<T>[];
  pendingSnapshot: T | null;
  pendingLabel: string | null;
}

export function createHistoryState<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    pendingSnapshot: null,
    pendingLabel: null,
  };
}

/**
 * Commits a discrete undoable state transition onto the bounded past stack
 * and clears the redo future stack.
 */
export function commitHistoryChange<T>(
  history: HistoryState<T>,
  nextState: T,
  label: string,
  maxDepth: number = DEFAULT_MAX_HISTORY,
): HistoryState<T> {
  if (Object.is(nextState, history.present)) {
    return history;
  }

  const nextPast = [...history.past, { state: history.present, label }];
  const trimmedPast =
    nextPast.length > maxDepth ? nextPast.slice(nextPast.length - maxDepth) : nextPast;

  return {
    past: trimmedPast,
    present: nextState,
    future: [],
    pendingSnapshot: null,
    pendingLabel: null,
  };
}

/**
 * Starts a coalesced transaction (e.g. station drag or continuous nudge)
 * by snapshotting the pre-interaction state once.
 */
export function beginHistoryTransaction<T>(
  history: HistoryState<T>,
  label: string,
): HistoryState<T> {
  if (history.pendingSnapshot !== null) {
    return {
      ...history,
      pendingLabel: label,
    };
  }
  return {
    ...history,
    pendingSnapshot: history.present,
    pendingLabel: label,
  };
}

/**
 * Updates `present` live during an active transaction without pushing
 * intermediate frames onto `past`.
 */
export function updateHistoryTransaction<T>(
  history: HistoryState<T>,
  nextState: T,
): HistoryState<T> {
  if (Object.is(nextState, history.present)) {
    return history;
  }
  return {
    ...history,
    present: nextState,
  };
}

/**
 * Commits an active transaction as a single history step if `present`
 * actually changed since `beginHistoryTransaction`.
 */
export function endHistoryTransaction<T>(
  history: HistoryState<T>,
  labelOverride?: string,
  maxDepth: number = DEFAULT_MAX_HISTORY,
): HistoryState<T> {
  if (history.pendingSnapshot === null) {
    return history;
  }

  const snapshot = history.pendingSnapshot;
  const label = labelOverride || history.pendingLabel || 'Edit';

  if (Object.is(snapshot, history.present)) {
    return {
      ...history,
      pendingSnapshot: null,
      pendingLabel: null,
    };
  }

  const nextPast = [...history.past, { state: snapshot, label }];
  const trimmedPast =
    nextPast.length > maxDepth ? nextPast.slice(nextPast.length - maxDepth) : nextPast;

  return {
    past: trimmedPast,
    present: history.present,
    future: [],
    pendingSnapshot: null,
    pendingLabel: null,
  };
}

export function undoHistory<T>(
  history: HistoryState<T>,
): { history: HistoryState<T>; undoneLabel: string | null } {
  const settled =
    history.pendingSnapshot !== null ? endHistoryTransaction(history) : history;

  if (settled.past.length === 0) {
    return { history: settled, undoneLabel: null };
  }

  const previous = settled.past[settled.past.length - 1];
  const nextPast = settled.past.slice(0, -1);

  return {
    history: {
      past: nextPast,
      present: previous.state,
      future: [{ state: settled.present, label: previous.label }, ...settled.future],
      pendingSnapshot: null,
      pendingLabel: null,
    },
    undoneLabel: previous.label,
  };
}

export function redoHistory<T>(
  history: HistoryState<T>,
): { history: HistoryState<T>; redoneLabel: string | null } {
  if (history.future.length === 0) {
    return { history, redoneLabel: null };
  }

  const [next, ...remainingFuture] = history.future;

  return {
    history: {
      past: [...history.past, { state: history.present, label: next.label }],
      present: next.state,
      future: remainingFuture,
      pendingSnapshot: null,
      pendingLabel: null,
    },
    redoneLabel: next.label,
  };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0;
}

export function getNextUndoLabel<T>(history: HistoryState<T>): string | null {
  return history.past.length > 0 ? history.past[history.past.length - 1].label : null;
}

export function getNextRedoLabel<T>(history: HistoryState<T>): string | null {
  return history.future.length > 0 ? history.future[0].label : null;
}
