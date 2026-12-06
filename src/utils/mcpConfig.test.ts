import test from 'node:test';
import assert from 'node:assert/strict';
import type { McpServerConfig } from '../types/pipeline';
import {
  buildMcpExportFiles,
  checkMcpServerHarnessCompatibility,
  convertGithubJsonToOpenCodeJson,
  convertOpenCodeJsonToGithubJson,
  evaluateMcpExportCompatibility,
  evaluateMcpServer,
  generateClaudeMcpJson,
  generateCopilotMcpJson,
  generateOpenCodeMcpJson,
  isMcpConfigFilename,
  MCP_SERVER_TEMPLATES,
  mergeMcpServers,
  normalizeMcpServer,
  parseMcpConfigJson,
  sanitizeMcpServerKey,
  STARTER_MCP_SERVERS,
  validateGithubMcpJson,
  validateMcpServer,
  validateOpenCodeMcpJson,
} from './mcpConfig';

const DUAL_SERVERS: McpServerConfig[] = [
  {
    id: 'mcp-1',
    key: 'filesystem',
    name: 'Filesystem',
    description: 'Workspace files',
    opencodeJson: JSON.stringify(
      {
        type: 'local',
        command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
        environment: { WORKSPACE_ROOT: '{env:PWD}' },
        timeout: 15000,
      },
      null,
      2,
    ),
    githubJson: JSON.stringify(
      {
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
        env: { WORKSPACE_ROOT: '${env:PWD}' },
        cwd: '${workspaceFolder}',
      },
      null,
      2,
    ),
  },
  {
    id: 'mcp-2',
    key: 'github',
    name: 'GitHub',
    description: 'Remote GitHub MCP',
    opencodeJson: JSON.stringify(
      {
        type: 'remote',
        url: 'https://api.githubcopilot.com/mcp/',
        oauth: false,
        headers: { Authorization: 'Bearer {env:GITHUB_TOKEN}' },
      },
      null,
      2,
    ),
    githubJson: JSON.stringify(
      {
        type: 'http',
        url: 'https://api.githubcopilot.com/mcp/',
        headers: { Authorization: 'Bearer ${input:githubToken}' },
      },
      null,
      2,
    ),
  },
];

const OPENCODE_ONLY_SERVER: McpServerConfig = {
  id: 'mcp-oc-only',
  key: 'internal-oc',
  name: 'Internal OpenCode Tool',
  description: 'Only configured for OpenCode',
  opencodeJson: JSON.stringify(
    {
      type: 'local',
      command: ['uvx', 'internal-mcp-tool'],
      timeout: 30000,
    },
    null,
    2,
  ),
};

test('sanitizeMcpServerKey normalizes arbitrary names to kebab-case keys', () => {
  assert.equal(sanitizeMcpServerKey('  GitHub Enterprise!  '), 'github-enterprise');
  assert.equal(sanitizeMcpServerKey('my_custom_MCP'), 'my_custom_mcp');
  assert.equal(sanitizeMcpServerKey('---'), '');
});

test('validateOpenCodeMcpJson validates OpenCode schema and flags GitHub/VS Code mismatches', () => {
  const validLocal = validateOpenCodeMcpJson(
    JSON.stringify({
      type: 'local',
      command: ['npx', '-y', '@upstash/context7-mcp@latest'],
      environment: { API_KEY: '{env:API_KEY}' },
      timeout: 10000,
    }),
  );
  assert.equal(validLocal.valid, true);
  assert.equal(validLocal.warnings.length, 0);

  // Copilot-style stdio config pasted into OpenCode tab should warn clearly
  const wrongSchema = validateOpenCodeMcpJson(
    JSON.stringify({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@upstash/context7-mcp@latest'],
      env: { API_KEY: '${input:apiKey}' },
    }),
  );
  assert.equal(wrongSchema.configured, true);
  assert.equal(wrongSchema.parseError, undefined);
  assert.equal(wrongSchema.valid, false);
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"local"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('string array')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"args"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"environment"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('{env:VAR_NAME}')));

  // Broken JSON syntax
  const badSyntax = validateOpenCodeMcpJson('{ "type": "local", ');
  assert.equal(badSyntax.valid, false);
  assert.ok(badSyntax.parseError?.includes('Invalid JSON'));
});

test('validateGithubMcpJson validates GitHub Copilot schema and flags OpenCode mismatches', () => {
  const validHttp = validateGithubMcpJson(
    JSON.stringify({
      type: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      headers: { Authorization: 'Bearer ${input:githubToken}' },
    }),
  );
  assert.equal(validHttp.valid, true);
  assert.equal(validHttp.warnings.length, 0);

  // OpenCode-style local config pasted into GitHub tab should warn clearly
  const wrongSchema = validateGithubMcpJson(
    JSON.stringify({
      type: 'local',
      command: ['npx', '-y', '@upstash/context7-mcp@latest'],
      environment: { KEY: '{env:MY_KEY}' },
      oauth: false,
    }),
  );
  assert.equal(wrongSchema.configured, true);
  assert.equal(wrongSchema.parseError, undefined);
  assert.equal(wrongSchema.valid, false);
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"stdio"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('separate "args"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"env"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('"oauth"')));
  assert.ok(wrongSchema.warnings.some((w) => w.includes('${env:VAR}')));
});

test('validateMcpServer requires at least one JSON config and valid syntax, while allowing schema warnings', () => {
  const emptyErrors = validateMcpServer({
    id: 'a',
    key: 'demo',
    name: 'Demo',
    description: '',
  });
  assert.ok(emptyErrors.some((e) => e.includes('at least OpenCode or GitHub')));

  const duplicateErrors = validateMcpServer(OPENCODE_ONLY_SERVER, ['internal-oc']);
  assert.ok(duplicateErrors.some((e) => e.includes('already used')));

  // Valid JSON with custom/non-standard schema still saves (not rigid)
  const customValid = validateMcpServer({
    id: 'custom',
    key: 'custom-srv',
    name: 'Custom',
    description: '',
    opencodeJson: JSON.stringify({ type: 'local', command: ['my-bin'], customField: 42 }),
  });
  assert.equal(customValid.length, 0);
});

test('generateOpenCodeMcpJson and generateCopilotMcpJson preserve verbatim JSON fields and extract inputs', () => {
  const ocJson = JSON.parse(generateOpenCodeMcpJson([...DUAL_SERVERS, OPENCODE_ONLY_SERVER]));
  assert.equal(ocJson.$schema, 'https://opencode.ai/config.json');
  assert.equal(ocJson.mcp.servers.filesystem.timeout, 15000);
  assert.equal(ocJson.mcp.servers['internal-oc'].timeout, 30000);
  assert.equal(ocJson.mcp.servers.github.oauth, false);

  const cpJson = JSON.parse(generateCopilotMcpJson([...DUAL_SERVERS, OPENCODE_ONLY_SERVER]));
  assert.equal(cpJson.$schema, 'https://json.schemastore.org/mcp.json');
  assert.equal(cpJson.servers.filesystem.cwd, '${workspaceFolder}');
  // OpenCode-only server is NOT emitted to .vscode/mcp.json
  assert.equal(cpJson.servers['internal-oc'], undefined);
  assert.equal(cpJson.inputs.length, 1);
  assert.equal(cpJson.inputs[0].id, 'githubToken');
  assert.equal(cpJson.inputs[0].password, true);

  const claudeJson = JSON.parse(generateClaudeMcpJson([...DUAL_SERVERS, OPENCODE_ONLY_SERVER]));
  assert.equal(claudeJson.mcpServers.filesystem.env.WORKSPACE_ROOT, '${PWD}');
  assert.equal(claudeJson.mcpServers.github.headers.Authorization, 'Bearer ${GITHUB_TOKEN}');
  assert.equal(claudeJson.mcpServers['internal-oc'], undefined);
});

test('checkMcpServerHarnessCompatibility and evaluateMcpExportCompatibility flag unsupported workflows', () => {
  const ocOnOc = checkMcpServerHarnessCompatibility(OPENCODE_ONLY_SERVER, 'opencode');
  assert.equal(ocOnOc.supported, true);

  const ocOnGithub = checkMcpServerHarnessCompatibility(OPENCODE_ONLY_SERVER, 'github-claude');
  assert.equal(ocOnGithub.supported, false);
  assert.deepEqual(ocOnGithub.missingTargets, ['github']);

  // Exporting an OpenCode-only server to a GitHub Copilot workflow flags an unsupported error
  const exportReport = evaluateMcpExportCompatibility(
    [OPENCODE_ONLY_SERVER],
    'github-copilot',
    true,
  );
  assert.equal(exportReport.unsupportedCount, 1);
  assert.equal(exportReport.issues[0].kind, 'unsupported-harness');
  assert.equal(exportReport.issues[0].severity, 'error');

  // Exporting an OpenCode-only server only produces opencode.json, NOT an empty .vscode/mcp.json
  const files = buildMcpExportFiles([OPENCODE_ONLY_SERVER], 'opencode', {
    includeBothCopilotAndOpenCode: true,
  });
  assert.deepEqual(
    files.map((f) => f.path),
    ['opencode.json'],
  );
});

test('parseMcpConfigJson and mergeMcpServers combine opencode.json and .vscode/mcp.json cleanly', () => {
  const ocStr = generateOpenCodeMcpJson(DUAL_SERVERS);
  const cpStr = generateCopilotMcpJson(DUAL_SERVERS);

  const fromOc = parseMcpConfigJson(ocStr);
  const fromCp = parseMcpConfigJson(cpStr);

  assert.equal(fromOc.length, 2);
  assert.equal(evaluateMcpServer(fromOc[0]).supportsOpenCode, true);
  assert.equal(evaluateMcpServer(fromOc[0]).supportsGithub, false);

  assert.equal(fromCp.length, 2);
  assert.equal(evaluateMcpServer(fromCp[0]).supportsOpenCode, false);
  assert.equal(evaluateMcpServer(fromCp[0]).supportsGithub, true);

  const merged = mergeMcpServers(fromOc, fromCp);
  assert.equal(merged.length, 2);
  assert.equal(evaluateMcpServer(merged[0]).supportsOpenCode, true);
  assert.equal(evaluateMcpServer(merged[0]).supportsGithub, true);
  assert.equal(isMcpConfigFilename('.vscode/mcp.json'), true);
  assert.equal(isMcpConfigFilename('opencode.json'), true);
});

test('normalizeMcpServer migrates legacy structured servers and cross-converters translate cleanly', () => {
  const migrated = normalizeMcpServer({
    id: 'legacy-1',
    key: 'legacy',
    name: 'Legacy Server',
    description: 'Old format',
    transport: 'http',
    url: 'https://mcp.example.com/mcp',
    headers: { Authorization: 'Bearer ${input:myToken}' },
    oauth: false,
  });
  assert.equal(evaluateMcpServer(migrated).opencode.valid, true);
  assert.equal(evaluateMcpServer(migrated).github.valid, true);

  const convertedToGh = convertOpenCodeJsonToGithubJson(OPENCODE_ONLY_SERVER.opencodeJson!);
  assert.ok(convertedToGh);
  assert.equal(validateGithubMcpJson(convertedToGh).valid, true);

  const convertedToOc = convertGithubJsonToOpenCodeJson(DUAL_SERVERS[1].githubJson!);
  assert.ok(convertedToOc);
  assert.equal(validateOpenCodeMcpJson(convertedToOc).valid, true);
});

test('built-in Mattermost MCP server starter and template validate as remote MCP configs', () => {
  const starter = STARTER_MCP_SERVERS.find((s) => s.key === 'mattermost');
  assert.ok(starter, 'Expected mattermost in STARTER_MCP_SERVERS');
  const template = MCP_SERVER_TEMPLATES.find((t) => t.config.key === 'mattermost');
  assert.ok(template, 'Expected mattermost in MCP_SERVER_TEMPLATES');

  const evaluation = evaluateMcpServer(starter);
  assert.equal(evaluation.supportsOpenCode, true);
  assert.equal(evaluation.supportsGithub, true);
  assert.equal(evaluation.opencode.valid, true);
  assert.equal(evaluation.opencode.warnings.length, 0);
  assert.equal(evaluation.github.valid, true);
  assert.equal(evaluation.github.warnings.length, 0);

  const ocExport = JSON.parse(generateOpenCodeMcpJson([starter]));
  assert.equal(ocExport.mcp.servers.mattermost.type, 'remote');
  assert.ok(ocExport.mcp.servers.mattermost.url.startsWith('https://'));
  assert.equal(ocExport.mcp.servers.mattermost.oauth, false);
  assert.equal(
    ocExport.mcp.servers.mattermost.headers.Authorization,
    'Bearer {env:MATTERMOST_TOKEN}',
  );

  const cpExport = JSON.parse(generateCopilotMcpJson([starter]));
  assert.equal(cpExport.servers.mattermost.type, 'http');
  assert.ok(cpExport.servers.mattermost.url.startsWith('https://'));
  assert.equal(
    cpExport.servers.mattermost.headers.Authorization,
    'Bearer ${input:mattermostToken}',
  );
  assert.ok(
    cpExport.inputs.some(
      (i: { id: string; password?: boolean }) => i.id === 'mattermostToken' && i.password === true,
    ),
    'Expected mattermostToken password input in Copilot .vscode/mcp.json',
  );
});
