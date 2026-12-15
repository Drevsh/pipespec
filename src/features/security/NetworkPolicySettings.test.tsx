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
  assert.match(html, /id="network-policy-enabled"[^>]*checked/);
  assert.match(html, /aria-labelledby="allowed-destinations-heading"[^>]*aria-disabled="false"/);
  assert.match(html, /aria-labelledby="add-destination-heading"[^>]*aria-disabled="false"/);
  assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*aria-label="Remove destination api\.internal/);
  assert.doesNotMatch(html, /<input[^>]*aria-label="Network destination host"[^>]*disabled=""/);
});

test('disabled security policy retains destinations and disables destination editing controls', () => {
  const html = renderToStaticMarkup(
    <NetworkPolicySettings
      policy={{
        enabled: false,
        destinations: [{ host: 'api.internal', protocol: 'https', path: '/jobs', operations: ['GET'] }],
      }}
      onChange={() => true}
    />,
  );
  assert.doesNotMatch(html, /id="network-policy-enabled"[^>]*checked/);
  assert.match(html, /Exports omit network restrictions/);
  assert.match(html, /api\.internal/);
  assert.doesNotMatch(html, /OpenCode permissions|Browser use is prohibited|denies all network calls/);
  assert.match(html, /aria-labelledby="allowed-destinations-heading"[^>]*aria-disabled="true"/);
  assert.match(html, /aria-labelledby="add-destination-heading"[^>]*aria-disabled="true"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Remove destination api\.internal/);
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /<input[^>]*aria-label="Network destination host"[^>]*disabled=""/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>.*Add allowed destination<\/button>/);
});
