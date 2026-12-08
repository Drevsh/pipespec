import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { NetworkPolicySettings } from './NetworkPolicySettings';

test('security settings explain OpenCode tool restrictions and external enforcement', () => {
  const html = renderToStaticMarkup(
    <NetworkPolicySettings
      policy={{
        enabled: true,
        destinations: [{ host: 'api.internal', protocol: 'https', path: '/jobs', operations: ['GET'] }],
      }}
      onChange={() => true}
    />,
  );
  assert.match(html, /OpenCode permissions/);
  assert.match(html, /<details[^>]*><summary/);
  assert.match(html, /webfetch: deny by default/);
  assert.match(html, /websearch: deny/);
  assert.match(html, /webfetch: allow https:\/\/api\.internal\/jobs/);
  assert.doesNotMatch(html, /api\.internal:443/);
  assert.match(html, /only URLs that omit the port/);
  assert.match(html, /Enforce the destination allowlist independently/);
  assert.match(html, /Leaving the port blank permits any port/);
});
