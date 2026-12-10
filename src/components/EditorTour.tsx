import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Minus, X } from 'lucide-react';
import type { WorkspaceView } from './TopBar';
import type { ActiveModal } from '../state/uiReducer';

const TOUR_STORAGE_KEY = 'pipespec_editor_tour_v1';

export function readTourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_STORAGE_KEY) === 'seen';
  } catch (error) {
    console.warn('Could not read editor tour status:', error);
    return false;
  }
}

export function saveTourSeen(): void {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, 'seen');
  } catch (error) {
    console.warn('Could not save editor tour status:', error);
  }
}

type TourStep = {
  title: string;
  description: string;
  selectors: string[];
  hint?: string;
};

const libraryFallback = '[data-tour="library-trigger"]';
const inspectorFallback = '[data-tour="inspector-trigger"]';

const STEPS: TourStep[] = [
  {
    title: 'Create a workflow',
    description: 'Choose New in the bar above the canvas, then select a target harness, name, and starting canvas. Create it when you are ready, or continue with your current workflow.',
    selectors: ['[data-testid="new-workflow-button"]'],
  },
  {
    title: 'Explore the editor',
    description: 'The library contains reusable definitions, the canvas holds your workflow, and the inspector shows settings for your selection. The bar above the canvas shows the current workflow and global assignments.',
    selectors: ['[data-testid="global-workflow-scope"]'],
  },
  {
    title: 'Add stations',
    description: 'Open Stations in the library. Drag a station onto the canvas or select + Place. Add at least two to try connecting them. Use the + beside Stations to create a new definition; creating or uploading definitions requires sign-in.',
    selectors: ['[data-testid="toggle-section-station"]', libraryFallback],
    hint: 'Open the Library and clear its search filters if Stations is not visible.',
  },
  {
    title: 'Connect stations',
    description: 'Drag from a station’s output port on the right to another station’s input on the left. You can also tap the output and then the destination. Connections describe the order of the workflow.',
    selectors: ['[data-tour="station-output"]', '[data-testid="pipeline-canvas"]'],
  },
  {
    title: 'Assign skills',
    description: 'Select a station, open Skills in the library, and use + Station to assign a skill. Use Global to assign it to the whole workflow instead, or drag it onto a station.',
    selectors: ['[data-testid="toggle-section-skill"]', libraryFallback],
    hint: 'Open the Library and clear its search filters if Skills is not visible.',
  },
  {
    title: 'Assign agents',
    description: 'Open AI Agents in the library. Assign an agent to the selected station with + Station, drag it onto a station, or use Global for the whole workflow.',
    selectors: ['[data-testid="toggle-section-agent"]', libraryFallback],
    hint: 'Open the Library and clear its search filters if AI Agents is not visible.',
  },
  {
    title: 'Inspect your workflow',
    description: 'Select a station to inspect its details and assignments, or a connection to edit it. With nothing selected, the inspector shows workflow settings. On smaller screens, open the inspector using the canvas toolbar.',
    selectors: ['[data-tour="inspector-tab"]', inspectorFallback],
  },
  {
    title: 'Preview generated Markdown',
    description: 'Choose WORKFLOW.md in the inspector to preview, copy, or download the generated workflow. You can also preview an individual assigned agent from the inspector. Agent definitions are separate files, not AGENTS.md.',
    selectors: ['[data-tour="workflow-preview-tab"]', inspectorFallback],
  },
  {
    title: 'Review diagnostics',
    description: 'Open diagnostics in the canvas toolbar to review errors and warnings and navigate to affected items. Undo, redo, layout, and zoom controls are nearby.',
    selectors: ['[data-testid="diagnostics-toggle"]'],
  },
  {
    title: 'Export your bundle',
    description: 'Choose Export Bundle, review the target harness and generated files, then download the ZIP or WORKFLOW.md. Exporting happens only when you choose a download.',
    selectors: ['[data-tour="export-title"]', '[data-tour="export-button"]'],
  },
];

type Highlight = { left: number; top: number; width: number; height: number };

export function getTourTarget(
  index: number,
  activeView: WorkspaceView,
  activeModal: ActiveModal,
  activeDrawer: 'library' | 'inspector' | null,
): { selectors: string[] | null; drawerInWay: boolean } {
  const drawerInWay = activeDrawer !== null &&
    !((activeDrawer === 'library' && [2, 4, 5].includes(index)) ||
      (activeDrawer === 'inspector' && [6, 7].includes(index)));
  if (activeModal) {
    const selector = activeModal.type === 'new-workflow' && index === 0
      ? '[data-tour="new-workflow-title"]'
      : activeModal.type === 'export' && index === STEPS.length - 1
        ? '[data-tour="export-title"]'
        : null;
    return { selectors: selector ? [selector] : null, drawerInWay };
  }
  if (activeView !== 'editor') return { selectors: null, drawerInWay };
  return {
    selectors: drawerInWay
      ? [`[data-tour="close-${activeDrawer}-drawer"]`]
      : activeDrawer ? STEPS[index].selectors.slice(0, 1) : STEPS[index].selectors,
    drawerInWay,
  };
}

function visibleRect(element: Element): Highlight | null {
  const rect = element.getBoundingClientRect();
  let left = Math.max(0, rect.left);
  let top = Math.max(0, rect.top);
  let right = Math.min(window.innerWidth, rect.right);
  let bottom = Math.min(window.innerHeight, rect.bottom);
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return null;
    if (node !== element && /(auto|scroll|hidden|clip)/.test(`${style.overflow} ${style.overflowX} ${style.overflowY}`)) {
      const bounds = node.getBoundingClientRect();
      left = Math.max(left, bounds.left);
      top = Math.max(top, bounds.top);
      right = Math.min(right, bounds.right);
      bottom = Math.min(bottom, bounds.bottom);
    }
    if (style.position === 'fixed') break;
  }
  return right - left >= 4 && bottom - top >= 4
    ? { left, top, width: right - left, height: bottom - top }
    : null;
}

function findHighlight(selectors: string[]): Highlight | null {
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      const rect = visibleRect(element);
      if (rect) return rect;
    }
  }
  return null;
}

interface EditorTourProps {
  activeView: WorkspaceView;
  activeModal: ActiveModal;
  activeDrawer: 'library' | 'inspector' | null;
  onClose: () => void;
}

export function EditorTour({ activeView, activeModal, activeDrawer, onClose }: EditorTourProps) {
  const [index, setIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [dialog, setDialog] = useState<Element | null>(null);
  const [drawerLayout, setDrawerLayout] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1280);
  const panelRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<Element | null>(null);
  const restorePanelFocus = useRef(false);
  const step = STEPS[index];
  const visibleDrawer = drawerLayout ? activeDrawer : null;
  const { drawerInWay } = getTourTarget(index, activeView, activeModal, visibleDrawer);

  useEffect(() => {
    previouslyFocusedRef.current = document.activeElement;
  }, []);

  useEffect(() => {
    if (minimized) resumeRef.current?.focus();
    else titleRef.current?.focus();
  }, [minimized]);

  useEffect(() => {
    const nextDialog = activeModal
      ? document.querySelector('[role="dialog"][aria-modal="true"]')
      : null;
    if (nextDialog !== dialog) {
      restorePanelFocus.current = Boolean(panelRef.current?.contains(document.activeElement));
      setDialog(nextDialog);
    }
  }, [activeModal, dialog]);

  useEffect(() => {
    if (!restorePanelFocus.current) return;
    restorePanelFocus.current = false;
    if (minimized) resumeRef.current?.focus();
    else titleRef.current?.focus();
  }, [dialog, minimized]);

  useEffect(() => {
    const updateLayout = () => setDrawerLayout(window.innerWidth < 1280);
    window.addEventListener('resize', updateLayout);
    return () => window.removeEventListener('resize', updateLayout);
  }, []);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { selectors } = getTourTarget(index, activeView, activeModal, visibleDrawer);
        const next = selectors ? findHighlight(selectors) : null;
        setHighlight((previous) =>
          previous?.left === next?.left && previous?.top === next?.top &&
          previous?.width === next?.width && previous?.height === next?.height
            ? previous : next,
        );
      });
    };
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-expanded'] });
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('pointerup', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('pointerup', update);
      cancelAnimationFrame(frame);
    };
  }, [activeModal, activeView, visibleDrawer, index]);

  const highlightOnRight = highlight && highlight.left + highlight.width / 2 > window.innerWidth / 2;
  const highlightOnBottom = highlight && highlight.top + highlight.height / 2 > window.innerHeight / 2;
  const closeTour = () => {
    if (panelRef.current?.contains(document.activeElement)) {
      const target = dialog?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled])') ?? previouslyFocusedRef.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    }
    onClose();
  };

  const content = (
    <>
      {highlight && !minimized && (
        <div
          aria-hidden="true"
          data-testid="tour-highlight"
          className="tour-highlight fixed z-[60] pointer-events-none rounded ring-2 ring-blue-600 ring-offset-2 dark:ring-blue-400 dark:ring-offset-slate-900"
          style={highlight}
        />
      )}
      <section
        ref={panelRef}
        aria-label="Editor tour"
        data-testid="editor-tour"
        onClick={(event) => event.stopPropagation()}
        className={`fixed z-[70] max-h-[min(70dvh,28rem)] overflow-y-auto rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 shadow-xl text-slate-900 dark:text-slate-100 ${minimized ? 'left-2 top-1 w-auto max-w-[calc(100vw-1rem)]' : `w-[min(22rem,calc(100vw-1.5rem))] ${highlightOnRight ? 'left-3' : 'right-3'} ${highlightOnBottom ? 'top-3' : 'bottom-3'}`}`}
      >
        {minimized ? (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <button ref={resumeRef} type="button" onClick={() => setMinimized(false)} className="text-sm font-semibold text-blue-700 dark:text-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded">
              Resume tour ({index + 1}/{STEPS.length})
            </button>
            <button type="button" onClick={closeTour} aria-label="Skip tour" className="p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div aria-live="polite" aria-atomic="true">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">Editor tour · {index + 1} of {STEPS.length}</p>
                <h2 ref={titleRef} tabIndex={-1} className="mt-1 text-sm font-semibold focus:outline-none">{step.title}</h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{step.description}</p>
                {activeView !== 'editor' && !activeModal && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Return to Editor to follow this step.</p>
                )}
                {activeModal && !((index === 0 && activeModal.type === 'new-workflow') || (index === STEPS.length - 1 && activeModal.type === 'export')) && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Close the open dialog to return to the editor.</p>
                )}
                {!activeModal && drawerInWay && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Close the {activeDrawer} drawer to follow this step.</p>
                )}
                {!highlight && !activeModal && activeView === 'editor' && step.hint && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{step.hint}</p>
                )}
              </div>
              <div className="flex shrink-0">
                <button type="button" onClick={() => setMinimized(true)} aria-label="Minimize tour" title="Minimize tour while you work" className="p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={closeTour} aria-label="Skip tour" className="p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={closeTour} className="text-xs text-slate-600 dark:text-slate-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded">Skip tour</button>
              <div className="flex gap-2">
                <button type="button" disabled={index === 0} onClick={() => setIndex((current) => current - 1)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                  <ChevronLeft className="w-3 h-3" aria-hidden="true" /> Back
                </button>
                <button type="button" onClick={() => index === STEPS.length - 1 ? closeTour() : setIndex((current) => current + 1)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                  {index === STEPS.length - 1 ? 'Finish' : 'Next'} <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
  return dialog ? createPortal(content, dialog) : content;
}
