import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import express from 'express';
import JSZip from 'jszip';
import {
  generateBashWorkspaceScript,
  generatePowerShellWorkspaceScript,
  resolveScriptOrigin,
  sanitizeScriptOrigin,
} from './workspaceScriptGenerator.ts';
import { createWorkspaceScriptRouter } from './workspaceScriptRoutes.ts';
import { buildWorkspaceCliCommands } from '../utils/workspaceCliCommands.ts';

function isPureAscii(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 127) {
      return false;
    }
  }
  return true;
}

function runBashAsync(
  args: string[],
  options?: { env?: NodeJS.ProcessEnv },
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', args, {
      env: options?.env ?? process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (status) => {
      resolve({ status, stdout, stderr });
    });
  });
}

describe('workspaceScriptGenerator origin sanitization', () => {
  it('accepts valid http and https origins and strips paths/trailing slashes', () => {
    assert.equal(
      sanitizeScriptOrigin('https://pipespec.example.com/some/path/'),
      'https://pipespec.example.com',
    );
    assert.equal(sanitizeScriptOrigin('http://localhost:3000'), 'http://localhost:3000');
    assert.equal(sanitizeScriptOrigin('http://[::1]:3000'), 'http://[::1]:3000');
  });

  it('rejects injection attempts, invalid schemes, and embedded credentials', () => {
    assert.equal(sanitizeScriptOrigin("https://evil.com'; rm -rf /"), null);
    assert.equal(sanitizeScriptOrigin('https://$(whoami).example.com'), null);
    assert.equal(sanitizeScriptOrigin('https://example.com\nrm -rf /'), null);
    assert.equal(sanitizeScriptOrigin('javascript:alert(1)'), null);
    assert.equal(sanitizeScriptOrigin('https://user:pass@example.com'), null);
    assert.equal(sanitizeScriptOrigin(''), null);
  });

  it('resolves origin from safe forwarded headers with fallback to APP_URL and localhost', () => {
    assert.equal(
      resolveScriptOrigin({
        forwardedProto: 'https',
        forwardedHost: 'app.example.com',
        host: 'localhost:3000',
      }),
      'https://app.example.com',
    );

    // Poisoned forwarded host falls back to configured APP_URL
    assert.equal(
      resolveScriptOrigin({
        forwardedProto: 'https',
        forwardedHost: "evil.com';id",
        configuredAppUrl: 'https://safe.example.com',
      }),
      'https://safe.example.com',
    );

    assert.equal(resolveScriptOrigin({}), 'http://localhost:3000');
  });
});

describe('generated Bash and PowerShell scripts', () => {
  it('generates pure ASCII scripts with baked origin and safe structure', () => {
    const bash = generateBashWorkspaceScript('https://demo.pipespec.dev');
    const ps1 = generatePowerShellWorkspaceScript('https://demo.pipespec.dev');

    assert.equal(isPureAscii(bash), true, 'Bash script must be pure ASCII');
    assert.equal(isPureAscii(ps1), true, 'PowerShell script must be pure ASCII');

    assert.match(bash, /^#!\/usr\/bin\/env bash/);
    assert.match(bash, /DEFAULT_BASE_URL='https:\/\/demo\.pipespec\.dev'/);
    assert.match(bash, /\/dev\/tty/);
    assert.match(bash, /--workspace/);
    assert.match(bash, /--harness/);
    assert.match(bash, /--force/);

    assert.match(ps1, /\$DefaultBaseUrl = 'https:\/\/demo\.pipespec\.dev'/);
    assert.match(ps1, /\[CmdletBinding\(\)\]/);
    assert.match(ps1, /\[string\]\$Workspace/);
    assert.match(ps1, /\[string\]\$Harness/);
    assert.match(ps1, /\[switch\]\$Force/);
    assert.match(ps1, /ZipFile/);
  });

  it('passes bash -n syntax validation', () => {
    const bash = generateBashWorkspaceScript('http://127.0.0.1:3000');
    const result = spawnSync('bash', ['-n'], {
      input: bash,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, `bash -n failed: ${result.stderr}`);
  });

  it('lists, downloads, unzips into target dir, sends API key, and blocks zip-slip end-to-end', async () => {
    const goodZip = new JSZip();
    goodZip.file('WORKFLOW.md', '# Good Workflow\n');
    goodZip.file('.opencode/skills/review/SKILL.md', '# Review Skill\n');
    const goodZipBuf = await goodZip.generateAsync({ type: 'nodebuffer' });

    const maliciousZip = new JSZip();
    maliciousZip.file('../escaped.txt', 'should never be written');
    const maliciousZipBuf = await maliciousZip.generateAsync({ type: 'nodebuffer' });

    let receivedAuthHeader: string | undefined;
    let receivedBundlePath: string | undefined;

    const server = http.createServer((req, res) => {
      if (req.url === '/api/v1/collections') {
        receivedAuthHeader = req.headers.authorization;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            collections: [
              {
                id: 'col-demo-1',
                slug: 'starter-ws',
                name: 'Starter Workspace',
                description: 'Demo workspace bundle',
                preferredHarness: 'opencode',
                workflowIds: ['wf-1', 'wf-2'],
              },
              {
                id: 'col-evil-1',
                slug: 'evil-ws',
                name: 'Evil Zip Workspace',
                description: 'Zip-slip test',
                preferredHarness: 'generic',
                workflowIds: ['wf-3'],
              },
            ],
          }),
        );
        return;
      }

      if (req.url?.startsWith('/api/v1/collections/col-demo-1/bundle')) {
        receivedBundlePath = req.url;
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(goodZipBuf);
        return;
      }

      if (req.url?.startsWith('/api/v1/collections/col-evil-1/bundle')) {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(maliciousZipBuf);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipespec-script-test-'));
    const scriptPath = path.join(workDir, 'download-workspace.sh');
    const extractDir = path.join(workDir, 'project');
    fs.mkdirSync(extractDir, { recursive: true });
    fs.writeFileSync(scriptPath, generateBashWorkspaceScript(baseUrl), { mode: 0o755 });

    try {
      // 1) --list works
      const listRun = await runBashAsync([scriptPath, '--list'], {
        env: { ...process.env, PIPESPEC_API_KEY: 'ps_test_secret_token' },
      });
      assert.equal(listRun.status, 0, `list failed: ${listRun.stderr}`);
      assert.match(listRun.stdout, /Starter Workspace \[starter-ws\]/);
      assert.equal(receivedAuthHeader, 'Bearer ps_test_secret_token');

      // 2) Direct download & extract into target directory
      const dlRun = await runBashAsync([
        scriptPath,
        '--workspace',
        'starter-ws',
        '--harness',
        'claude-code',
        '--dir',
        extractDir,
        '--force',
      ]);
      assert.equal(dlRun.status, 0, `download failed: ${dlRun.stderr}\n${dlRun.stdout}`);
      assert.equal(
        receivedBundlePath,
        '/api/v1/collections/col-demo-1/bundle?format=zip&harness=claude-code',
      );
      assert.equal(
        fs.readFileSync(path.join(extractDir, 'WORKFLOW.md'), 'utf8'),
        '# Good Workflow\n',
      );
      assert.equal(
        fs.readFileSync(path.join(extractDir, '.opencode/skills/review/SKILL.md'), 'utf8'),
        '# Review Skill\n',
      );

      // 3) Zip-slip archive is rejected and does NOT write outside extractDir
      const evilRun = await runBashAsync([
        scriptPath,
        '--workspace',
        'evil-ws',
        '--harness',
        'generic',
        '--dir',
        extractDir,
        '--force',
      ]);
      assert.notEqual(evilRun.status, 0, 'zip-slip archive should fail');
      assert.match(evilRun.stderr, /Refusing to extract unsafe archive path/);
      assert.equal(fs.existsSync(path.join(workDir, 'escaped.txt')), false);
    } finally {
      server.close();
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });
});

describe('createWorkspaceScriptRouter HTTP endpoints', () => {
  it('serves both Bash and PowerShell scripts with expected headers and safe origin', async () => {
    const app = express();
    app.use('/scripts', createWorkspaceScriptRouter());
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const origin = `http://127.0.0.1:${address.port}`;

      const bashRes = await fetch(`${origin}/scripts/download-workspace.sh`);
      assert.equal(bashRes.status, 200);
      assert.match(bashRes.headers.get('content-type') ?? '', /text\/x-shellscript/);
      assert.equal(bashRes.headers.get('cache-control'), 'no-store');
      assert.equal(bashRes.headers.get('x-content-type-options'), 'nosniff');
      assert.match(bashRes.headers.get('content-disposition') ?? '', /^inline;/);
      const bashBody = await bashRes.text();
      assert.ok(bashBody.includes(`DEFAULT_BASE_URL='${origin}'`));

      const psRes = await fetch(`${origin}/scripts/download-workspace.ps1?download=1`);
      assert.equal(psRes.status, 200);
      assert.match(psRes.headers.get('content-type') ?? '', /text\/plain/);
      assert.match(
        psRes.headers.get('content-disposition') ?? '',
        /^attachment; filename="download-workspace\.ps1"$/,
      );
      const psBody = await psRes.text();
      assert.ok(psBody.includes(`$DefaultBaseUrl = '${origin}'`));
    } finally {
      server.close();
    }
  });
});

describe('buildWorkspaceCliCommands', () => {
  it('builds interactive and direct Bash and PowerShell commands', () => {
    const cmds = buildWorkspaceCliCommands('https://pipes.example.com/', {
      workspaceSlug: 'team-alpha',
      harness: 'opencode',
    });

    assert.equal(
      cmds.bashInteractive,
      "curl -fsSL 'https://pipes.example.com/scripts/download-workspace.sh' | bash",
    );
    assert.equal(
      cmds.powershellInteractive,
      "irm 'https://pipes.example.com/scripts/download-workspace.ps1' | iex",
    );
    assert.equal(
      cmds.bashDirect,
      "curl -fsSL 'https://pipes.example.com/scripts/download-workspace.sh' | bash -s -- --workspace 'team-alpha' --harness 'opencode'",
    );
    assert.equal(
      cmds.powershellDirect,
      "& ([scriptblock]::Create((irm 'https://pipes.example.com/scripts/download-workspace.ps1'))) -Workspace 'team-alpha' -Harness 'opencode'",
    );
  });

  it('omits harness flag when set to auto', () => {
    const cmds = buildWorkspaceCliCommands('http://localhost:3000', {
      workspaceSlug: 'my-ws',
      harness: 'auto',
    });
    assert.equal(cmds.bashDirect.includes('--harness'), false);
    assert.equal(cmds.powershellDirect.includes('-Harness'), false);
  });
});
