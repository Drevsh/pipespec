export interface TagColorClasses {
  /** Interactive chip / filter button (unselected) */
  chip: string;
  /** Interactive chip / filter button (selected / active) */
  chipActive: string;
  /** Inline compact tag badge on cards, tables, and inspector */
  inline: string;
  /** Active inline compact tag badge */
  inlineActive: string;
}

const PALETTES: Record<string, TagColorClasses> = {
  blue: {
    chip: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 hover:border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80 dark:hover:bg-blue-900/60',
    chipActive: 'bg-blue-700 text-white border-blue-700 dark:bg-blue-500 dark:text-slate-950 dark:border-blue-400',
    inline: 'bg-blue-50 text-blue-700 border-blue-200/80 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70 dark:hover:bg-blue-900/60',
    inlineActive: 'bg-blue-700 text-white border-blue-700 dark:bg-blue-500 dark:text-slate-950 dark:border-blue-400',
  },
  emerald: {
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80 dark:hover:bg-emerald-900/60',
    chipActive: 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400',
    inline: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70 dark:hover:bg-emerald-900/60',
    inlineActive: 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400',
  },
  rose: {
    chip: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 hover:border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80 dark:hover:bg-rose-900/60',
    chipActive: 'bg-rose-700 text-white border-rose-700 dark:bg-rose-500 dark:text-slate-950 dark:border-rose-400',
    inline: 'bg-rose-50 text-rose-700 border-rose-200/80 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70 dark:hover:bg-rose-900/60',
    inlineActive: 'bg-rose-700 text-white border-rose-700 dark:bg-rose-500 dark:text-slate-950 dark:border-rose-400',
  },
  indigo: {
    chip: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 hover:border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80 dark:hover:bg-indigo-900/60',
    chipActive: 'bg-indigo-700 text-white border-indigo-700 dark:bg-indigo-500 dark:text-slate-950 dark:border-indigo-400',
    inline: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70 dark:hover:bg-indigo-900/60',
    inlineActive: 'bg-indigo-700 text-white border-indigo-700 dark:bg-indigo-500 dark:text-slate-950 dark:border-indigo-400',
  },
  amber: {
    chip: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 hover:border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80 dark:hover:bg-amber-900/60',
    chipActive: 'bg-amber-700 text-white border-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400',
    inline: 'bg-amber-50 text-amber-800 border-amber-200/80 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70 dark:hover:bg-amber-900/60',
    inlineActive: 'bg-amber-700 text-white border-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400',
  },
  violet: {
    chip: 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100 hover:border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/80 dark:hover:bg-violet-900/60',
    chipActive: 'bg-violet-700 text-white border-violet-700 dark:bg-violet-500 dark:text-slate-950 dark:border-violet-400',
    inline: 'bg-violet-50 text-violet-700 border-violet-200/80 hover:bg-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/70 dark:hover:bg-violet-900/60',
    inlineActive: 'bg-violet-700 text-white border-violet-700 dark:bg-violet-500 dark:text-slate-950 dark:border-violet-400',
  },
  teal: {
    chip: 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 hover:border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/80 dark:hover:bg-teal-900/60',
    chipActive: 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-400',
    inline: 'bg-teal-50 text-teal-700 border-teal-200/80 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/70 dark:hover:bg-teal-900/60',
    inlineActive: 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-400',
  },
  orange: {
    chip: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100 hover:border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/80 dark:hover:bg-orange-900/60',
    chipActive: 'bg-orange-700 text-white border-orange-700 dark:bg-orange-500 dark:text-slate-950 dark:border-orange-400',
    inline: 'bg-orange-50 text-orange-800 border-orange-200/80 hover:bg-orange-100 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/70 dark:hover:bg-orange-900/60',
    inlineActive: 'bg-orange-700 text-white border-orange-700 dark:bg-orange-500 dark:text-slate-950 dark:border-orange-400',
  },
};

const PALETTE_KEYS = Object.keys(PALETTES);

const SEMANTIC_TAG_MAP: Record<string, keyof typeof PALETTES> = {
  planning: 'blue',
  specs: 'blue',
  spec: 'blue',
  intake: 'blue',
  requirements: 'blue',
  architecture: 'blue',
  design: 'blue',
  qa: 'emerald',
  testing: 'emerald',
  test: 'emerald',
  tdd: 'emerald',
  verification: 'emerald',
  security: 'rose',
  audit: 'rose',
  owasp: 'rose',
  compliance: 'rose',
  auth: 'rose',
  coding: 'indigo',
  engineering: 'indigo',
  typescript: 'indigo',
  build: 'indigo',
  frontend: 'indigo',
  backend: 'indigo',
  git: 'amber',
  hygiene: 'amber',
  handoff: 'amber',
  policy: 'amber',
  orchestration: 'violet',
  workflow: 'violet',
  pipeline: 'violet',
  agent: 'violet',
  research: 'teal',
  discovery: 'teal',
  docs: 'teal',
  api: 'teal',
  data: 'teal',
  release: 'orange',
  deployment: 'orange',
  deploy: 'orange',
  ops: 'orange',
  devops: 'orange',
};

export function getTagColorKey(tag: string): string {
  const normalized = tag.trim().toLowerCase().replace(/^#+/, '');
  if (!normalized) return 'blue';
  if (SEMANTIC_TAG_MAP[normalized]) {
    return SEMANTIC_TAG_MAP[normalized];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return PALETTE_KEYS[hash % PALETTE_KEYS.length];
}

export function getTagColors(tag: string): TagColorClasses {
  return PALETTES[getTagColorKey(tag)] || PALETTES.blue;
}
