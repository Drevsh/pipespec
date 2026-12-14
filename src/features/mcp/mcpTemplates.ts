import type { McpServerConfig } from '../../types/pipeline.ts';
import { prettyJson, sanitizeMcpServerKey } from './mcpHelpers.ts';

export { sanitizeMcpServerKey };

export const STARTER_MCP_SERVERS: McpServerConfig[] = [
  {
    id: 'mcp-filesystem',
    key: 'filesystem',
    name: 'Filesystem',
    description: 'Read, search, and edit files inside the local repository workspace.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    }),
    tags: ['local', 'files'],
  },
  {
    id: 'mcp-github',
    key: 'github',
    name: 'GitHub',
    description: 'Inspect issues, pull requests, branches, and repository metadata via GitHub MCP.',
    opencodeJson: prettyJson({
      type: 'remote',
      url: 'https://api.githubcopilot.com/mcp/',
      oauth: false,
      headers: {
        Authorization: 'Bearer {env:GITHUB_TOKEN}',
      },
    }),
    githubJson: prettyJson({
      type: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      headers: {
        Authorization: 'Bearer ${input:githubToken}',
      },
    }),
    tags: ['git', 'remote'],
  },
  {
    id: 'mcp-context7',
    key: 'context7',
    name: 'Context7 Docs',
    description: 'Fetch up-to-date framework and library documentation directly during implementation.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@upstash/context7-mcp@latest'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@upstash/context7-mcp@latest'],
    }),
    tags: ['docs', 'reference'],
  },
  {
    id: 'mcp-playwright',
    key: 'playwright',
    name: 'Playwright Browser',
    description: 'Automate browser inspection, screenshots, and end-to-end UI verification.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@playwright/mcp@latest'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@playwright/mcp@latest'],
    }),
    tags: ['browser', 'qa'],
  },
  {
    id: 'mcp-mattermost',
    key: 'mattermost',
    name: 'Mattermost',
    description:
      'Connect to a deployed remote Mattermost MCP server to read channels, search threads, and post updates.',
    opencodeJson: prettyJson({
      type: 'remote',
      url: 'https://mattermost.example.com/mcp',
      oauth: false,
      headers: {
        Authorization: 'Bearer {env:MATTERMOST_TOKEN}',
      },
    }),
    githubJson: prettyJson({
      type: 'http',
      url: 'https://mattermost.example.com/mcp',
      headers: {
        Authorization: 'Bearer ${input:mattermostToken}',
      },
    }),
    tags: ['chat', 'remote', 'team'],
  },
];

export interface McpServerTemplate {
  id: string;
  label: string;
  config: Omit<McpServerConfig, 'id'>;
}

export const MCP_SERVER_TEMPLATES: McpServerTemplate[] = [
  {
    id: 'tpl-filesystem',
    label: 'Filesystem',
    config: {
      key: 'filesystem',
      name: 'Filesystem',
      description: 'Read and write files within the local workspace directory.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      }),
      tags: ['local', 'files'],
    },
  },
  {
    id: 'tpl-github',
    label: 'GitHub Remote',
    config: {
      key: 'github',
      name: 'GitHub',
      description: 'Query repositories, issues, and pull requests via GitHub MCP.',
      opencodeJson: prettyJson({
        type: 'remote',
        url: 'https://api.githubcopilot.com/mcp/',
        oauth: false,
        headers: {
          Authorization: 'Bearer {env:GITHUB_TOKEN}',
        },
      }),
      githubJson: prettyJson({
        type: 'http',
        url: 'https://api.githubcopilot.com/mcp/',
        headers: {
          Authorization: 'Bearer ${input:githubToken}',
        },
      }),
      tags: ['git', 'remote'],
    },
  },
  {
    id: 'tpl-context7',
    label: 'Context7 Docs',
    config: {
      key: 'context7',
      name: 'Context7 Docs',
      description: 'Fetch up-to-date framework and library documentation.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@upstash/context7-mcp@latest'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@upstash/context7-mcp@latest'],
      }),
      tags: ['docs', 'reference'],
    },
  },
  {
    id: 'tpl-playwright',
    label: 'Playwright',
    config: {
      key: 'playwright',
      name: 'Playwright Browser',
      description: 'Run headless browser automation and visual verification.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@playwright/mcp@latest'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@playwright/mcp@latest'],
      }),
      tags: ['browser', 'qa'],
    },
  },
  {
    id: 'tpl-postgres',
    label: 'PostgreSQL',
    config: {
      key: 'postgres',
      name: 'PostgreSQL',
      description: 'Inspect schemas and run read-only SQL queries against a database.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@modelcontextprotocol/server-postgres', '{env:POSTGRES_URL}'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-postgres', '${input:postgresUrl}'],
      }),
      tags: ['database', 'sql'],
    },
  },
  {
    id: 'tpl-mattermost',
    label: 'Mattermost Remote',
    config: {
      key: 'mattermost',
      name: 'Mattermost',
      description: 'Connect to a deployed remote Mattermost MCP server.',
      opencodeJson: prettyJson({
        type: 'remote',
        url: 'https://mattermost.example.com/mcp',
        oauth: false,
        headers: {
          Authorization: 'Bearer {env:MATTERMOST_TOKEN}',
        },
      }),
      githubJson: prettyJson({
        type: 'http',
        url: 'https://mattermost.example.com/mcp',
        headers: {
          Authorization: 'Bearer ${input:mattermostToken}',
        },
      }),
      tags: ['chat', 'remote', 'team'],
    },
  },
];
