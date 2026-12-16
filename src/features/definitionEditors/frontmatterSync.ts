import { parseFrontmatter } from '../../utils/markdownParser.ts';

function formatYamlScalar(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '""';
  if (/[:#[\]{}&*!|>'"%@`]/.test(trimmed) || /^\s|\s$/.test(trimmed)) {
    return `"${trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return trimmed;
}

/**
 * Inserts, updates, or removes a top-level YAML scalar key in Markdown frontmatter
 * while preserving all other frontmatter keys and body content.
 */
export function upsertFrontmatterScalar(
  markdown: string,
  key: string,
  rawValue: string,
): string {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const parsed = parseFrontmatter(normalized);
  const trimmedValue = rawValue.trim();
  const nextLine = trimmedValue ? `${key}: ${formatYamlScalar(trimmedValue)}` : null;

  if (!parsed.hasFrontmatter) {
    if (!nextLine) return normalized;
    return `---\n${nextLine}\n---\n\n${normalized.trimStart()}`;
  }

  const lines = parsed.rawYaml.replace(/\n+$/, '').split('\n');
  const outputLines: string[] = [];
  const keyPattern = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i');
  let replaced = false;
  let skippingBlock = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (skippingBlock) {
      if ((indent > 0 && trimmed) || trimmed.startsWith('- ')) {
        continue;
      }
      skippingBlock = false;
    }

    if (indent === 0 && keyPattern.test(trimmed)) {
      replaced = true;
      const afterColon = trimmed.slice(trimmed.indexOf(':') + 1).trim();
      if (!afterColon || afterColon === '>' || afterColon === '|' || afterColon === '|-') {
        skippingBlock = true;
      }
      if (nextLine) {
        outputLines.push(nextLine);
      }
      continue;
    }

    outputLines.push(line);
  }

  if (!replaced && nextLine) {
    outputLines.push(nextLine);
  }

  const nextYaml = outputLines.join('\n').replace(/\n+$/, '');
  const bodyPart = parsed.body.trim() ? `\n\n${parsed.body.trimStart()}` : '\n';
  return `---\n${nextYaml}\n---${bodyPart}`;
}

/**
 * Inserts, updates, or removes a top-level YAML list key (e.g. `inputs`, `outputs`)
 * in Markdown frontmatter while preserving other keys and body text.
 */
export function upsertFrontmatterList(
  markdown: string,
  key: string,
  items: string[],
): string {
  const cleanItems = Array.from(
    new Set(items.map((item) => item.trim()).filter(Boolean)),
  );
  const normalized = markdown.replace(/\r\n/g, '\n');
  const parsed = parseFrontmatter(normalized);

  const listBlock =
    cleanItems.length > 0
      ? [
          `${key}:`,
          ...cleanItems.map((item) => `  - ${formatYamlScalar(item)}`),
        ]
      : null;

  if (!parsed.hasFrontmatter) {
    if (!listBlock) return normalized;
    return `---\n${listBlock.join('\n')}\n---\n\n${normalized.trimStart()}`;
  }

  const lines = parsed.rawYaml.replace(/\n+$/, '').split('\n');
  const outputLines: string[] = [];
  const keyPattern = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i');
  let replaced = false;
  let skippingArray = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (skippingArray) {
      if ((indent > 0 && trimmed) || trimmed.startsWith('- ')) {
        continue;
      }
      skippingArray = false;
    }

    if (indent === 0 && keyPattern.test(trimmed)) {
      replaced = true;
      const afterColon = trimmed.slice(trimmed.indexOf(':') + 1).trim();
      if (!afterColon) {
        skippingArray = true;
      }
      if (listBlock) {
        outputLines.push(...listBlock);
      }
      continue;
    }

    outputLines.push(line);
  }

  if (!replaced && listBlock) {
    outputLines.push(...listBlock);
  }

  const nextYaml = outputLines.join('\n').replace(/\n+$/, '');
  const bodyPart = parsed.body.trim() ? `\n\n${parsed.body.trimStart()}` : '\n';
  return `---\n${nextYaml}\n---${bodyPart}`;
}

export interface StationFrontmatterFields {
  description: string;
  inputs: string[];
  outputs: string[];
}

export function extractStationFrontmatterFields(markdown: string): StationFrontmatterFields {
  const { meta } = parseFrontmatter(markdown);
  const description = typeof meta.description === 'string' ? meta.description : '';
  const inputsRaw = meta.inputs ?? meta.input;
  const outputsRaw = meta.outputs ?? meta.output;

  const toList = (val: unknown): string[] => {
    if (Array.isArray(val)) {
      return val.map((item) => String(item).trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
    return [];
  };

  return {
    description,
    inputs: toList(inputsRaw),
    outputs: toList(outputsRaw),
  };
}

export interface AgentFrontmatterFields {
  name: string;
  description: string;
  mode: string;
  model: string;
  temperature: string;
  permissionMode: string;
  toolsSummary: string[];
}

export function extractAgentFrontmatterFields(markdown: string): AgentFrontmatterFields {
  const { meta } = parseFrontmatter(markdown);
  const toolsSummary: string[] = [];
  if (Array.isArray(meta.tools)) {
    for (const item of meta.tools) {
      if (String(item).trim()) toolsSummary.push(String(item).trim());
    }
  } else if (meta.tools && typeof meta.tools === 'object') {
    for (const [k, v] of Object.entries(meta.tools)) {
      toolsSummary.push(`${k}: ${String(v)}`);
    }
  } else if (typeof meta.tools === 'string' && meta.tools.trim()) {
    toolsSummary.push(
      ...meta.tools
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    );
  }

  return {
    name: typeof meta.name === 'string' ? meta.name : '',
    description: typeof meta.description === 'string' ? meta.description : '',
    mode: typeof meta.mode === 'string' ? meta.mode : '',
    model: typeof meta.model === 'string' ? meta.model : '',
    temperature: typeof meta.temperature === 'string' ? meta.temperature : '',
    permissionMode: typeof meta.permissionmode === 'string' ? meta.permissionmode : '',
    toolsSummary,
  };
}

export interface SkillFrontmatterFields {
  slugName: string;
  description: string;
  license: string;
  compatibility: string;
  allowedTools: string;
}

export function extractSkillFrontmatterFields(markdown: string): SkillFrontmatterFields {
  const { meta } = parseFrontmatter(markdown);
  const allowedToolsRaw = meta['allowed-tools'];
  const allowedTools = Array.isArray(allowedToolsRaw)
    ? allowedToolsRaw.join(' ')
    : typeof allowedToolsRaw === 'string'
      ? allowedToolsRaw
      : '';

  return {
    slugName: typeof meta.name === 'string' ? meta.name : '',
    description: typeof meta.description === 'string' ? meta.description : '',
    license: typeof meta.license === 'string' ? meta.license : '',
    compatibility: typeof meta.compatibility === 'string' ? meta.compatibility : '',
    allowedTools,
  };
}
