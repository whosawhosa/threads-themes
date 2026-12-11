import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = (path) => readFileSync(new URL('../threads-outlook-extension/' + path, import.meta.url), 'utf8');
const window = {};
runInNewContext(source('src/security.js'), { window, URL });
const { httpUrl, externalUrl, threadsUrl, postUrl, mediaUrl } = window.TO_SECURITY;
const origin = 'https://www.threads.com';

test('external links permit ordinary HTTP(S) URLs only', () => {
  assert.equal(externalUrl('https://example.org/news'), 'https://example.org/news');
  assert.equal(httpUrl('http://example.org'), 'http://example.org/');
  for (const value of ['', null, 'javascript:alert(1)', 'data:text/plain,hello', 'file:///tmp/example', '//example.org', 'https://user:pass@example.org', 'https://example.org/\n']) {
    assert.equal(httpUrl(value), '', String(value));
  }
});

test('redirect targets are validated after decoding', () => {
  const wrap = (value) => 'https://l.threads.com/?u=' + encodeURIComponent(value);
  assert.equal(externalUrl(wrap('https://example.org/a?b=c')), 'https://example.org/a?b=c');
  for (const target of ['javascript:alert(1)', 'data:text/plain,hello', 'file:///tmp/example', 'https://user@example.org', 'https://l.threads.com/?u=https://example.org', '/relative', 'https://[bad']) {
    assert.equal(externalUrl(wrap(target)), '', target);
  }
  assert.equal(externalUrl('https://l.threads.com/'), '');
});

test('native navigation is limited to Threads HTTPS post URLs', () => {
  assert.equal(postUrl('/@demo/post/ABC_123', origin), origin + '/@demo/post/ABC_123');
  assert.equal(threadsUrl('/@demo', origin), origin + '/@demo');
  for (const value of ['https://example.org/@demo/post/ABC', 'https://threads.com.example.org/@demo/post/ABC', 'http://threads.com/@demo/post/ABC', 'https://www.threads.com:444/@demo/post/ABC', 'javascript:alert(1)', '/@demo', '/@demo/post/ABC/extra']) {
    assert.equal(postUrl(value, origin), '', value);
  }
});

test('media URL policy allows HTTP(S) and same-origin blobs', () => {
  assert.equal(mediaUrl('https://example.org/img.jpg', origin), 'https://example.org/img.jpg');
  assert.equal(mediaUrl('blob:https://www.threads.com/demo', origin), 'blob:https://www.threads.com/demo');
  for (const value of ['blob:https://example.org/demo', 'javascript:alert(1)', 'file:///tmp/example', 'data:image/svg+xml,test', 'https://user@example.org/x']) {
    assert.equal(mediaUrl(value, origin), '', value);
  }
});

test('boot cache drops legacy titles and keeps only expected values', () => {
  let cache = JSON.stringify({ enabled: false, disguiseTab: true, theme: 'gmail', tabTitle: 'private@example.invalid', recipientName: 'demo' });
  const localStorage = { getItem: () => cache, setItem: (_, value) => { cache = value; } };
  runInNewContext(source('src/boot.js'), { localStorage, document: { documentElement: {} } });
  assert.deepEqual(JSON.parse(cache), { enabled: false, disguiseTab: true, theme: 'gmail' });
});

test('settings migration preserves local values, removes synced keys only after local write', async () => {
  const local = { enabled: false };
  const sync = { enabled: true, theme: 'gmail', accountEmail: 'sample@example.invalid' };
  const events = [];
  let handler;
  let installed;
  const chrome = {
    runtime: { id: 'extension', onInstalled: { addListener: (fn) => { installed = fn; } }, onMessage: { addListener: (fn) => { handler = fn; } } },
    commands: { onCommand: { addListener() {} } },
    storage: {
      local: { get: async (keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(local, k)).map(k => [k, local[k]])), set: async (patch) => { events.push('local-write'); Object.assign(local, patch); } },
      sync: { get: async (keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(sync, k)).map(k => [k, sync[k]])), remove: async (keys) => { events.push('sync-remove'); keys.forEach(k => delete sync[k]); } }
    }
  };
  runInNewContext(source('src/background.js'), { chrome, console });
  installed();
  const get = () => new Promise(resolve => assert.equal(handler({ type: 'GET_SETTINGS' }, { id: 'extension' }, resolve), true));
  const [a,b] = await Promise.all([get(),get()]);
  assert.equal(a.ok, true);
  assert.equal(a.settings.enabled, false);
  assert.equal(b.settings.theme, 'gmail');
  assert.equal(local.accountEmail, 'sample@example.invalid');
  assert.equal(local.settingsLocalV1, true);
  assert.deepEqual(events, ['local-write', 'sync-remove']);
  assert.deepEqual(sync, {});
  assert.equal(handler({ type: 'GET_SETTINGS' }, { id: 'other' }, () => assert.fail('untrusted sender')), undefined);
});
