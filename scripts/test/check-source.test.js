const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const c = require('../check-source.js');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const listed = [{ id: 'ex', label: 'Example Blog', type: 'rss', url: 'https://example.com/feed' }];
const run = (over, body = fixture('rss.xml'), sources = listed) =>
  c.checkSubmission({ name: 'New Blog', type: 'rss', url: 'https://new.test/feed', ...over }, sources, async () => body);
const rejects = async (promise, pattern) => {
  const r = await promise;
  assert.equal(r.ok, false);
  assert.match(r.reason, pattern);
};

test('accepts a valid RSS feed without a badge', async () => {
  const r = await run({});
  assert.equal(r.ok, true);
  assert.deepEqual(r.entry, { id: 'new-blog', label: 'New Blog', type: 'rss', url: 'https://new.test/feed' });
  assert.deepEqual(r.titles, ['First', 'Second', 'Third']);
});
test('accepts a valid Atom feed', async () => assert.equal((await run({}, fixture('atom.xml'))).ok, true));
test('rejects an HTML page containing item elements', () =>
  rejects(run({}, fixture('page.html')), /not an RSS or Atom feed/));
test('rejects an empty feed', () => rejects(run({}, fixture('empty.xml')), /no items/));
test('rejects audio without an audio enclosure', () => rejects(run({ type: 'audio' }), /audio/));
test('accepts audio with an enclosure and prefixes the id', async () => {
  const r = await run({ type: 'audio' }, fixture('podcast.xml'));
  assert.equal(r.entry.id, 'pod-new-blog');
});
test('accepts an 8 MB feed', async () => {
  const item = `<item><title>T</title><link>https://new.test/1</link><description>${'x'.repeat(4000)}</description></item>`;
  const big = `<?xml version="1.0"?><rss><channel>${item.repeat(2000)}</channel></rss>`;
  assert.ok(big.length > 8e6);
  assert.equal((await run({}, big)).ok, true);
});
test('rejects a listed URL written differently', () =>
  rejects(run({ url: 'http://WWW.example.com/feed/' }), /already listed/));
test('rejects a listed name in a different case', () =>
  rejects(run({ name: 'EXAMPLE blog' }), /already listed/));
test('rejects bad names', async () => {
  for (const name of ['', 'a'.repeat(81), 'two\nlines']) await rejects(run({ name }), /Name/);
});
test('rejects a type that cannot be submitted', () => rejects(run({ type: 'official' }), /Type/));
test('adds a number when the id is taken', async () => {
  const r = await run({ name: 'Ex' });
  assert.equal(r.entry.id, 'ex-2');
});
test('never fetches a non-http or private literal URL', async () => {
  for (const url of ['file:///etc/passwd', 'http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/']) {
    let called = false;
    const r = await c.checkSubmission({ name: 'N', type: 'rss', url }, [], async () => { called = true; return ''; });
    assert.equal(r.ok, false, url);
    assert.equal(called, false, url);
  }
});
test('classifies addresses', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1']) {
    assert.equal(c.isPublicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(c.isPublicAddress(ip), true, ip);
});
test('guarded fetch rejects a redirect to a private address', async () => {
  const server = http.createServer((req, res) => { res.writeHead(302, { location: 'http://10.0.0.1/' }); res.end(); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const fetch = c.createGuardedFetch(ip => ip === '127.0.0.1');
  try {
    await assert.rejects(fetch(`http://127.0.0.1:${server.address().port}/`), /non-public/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
test('guarded fetch rejects a hostname that resolves to loopback', async () => {
  await assert.rejects(c.createGuardedFetch()('http://localhost:9/'), /non-public/);
});
test('turns a YouTube handle link into the feed URL', async () => {
  const feed = 'https://www.youtube.com/feeds/videos.xml?channel_id=UCabc123';
  const r = await c.checkSubmission({ name: 'Chan', type: 'video', url: 'https://www.youtube.com/@chan' }, [],
    async u => (u === feed ? fixture('atom.xml') : fixture('channel.html')));
  assert.equal(r.entry.url, feed);
  assert.equal(r.entry.id, 'yt-chan');
});
test('turns a YouTube channel link into the feed URL without reading the page', async () => {
  const seen = [];
  await c.checkSubmission({ name: 'Chan', type: 'video', url: 'https://youtube.com/channel/UCabc123' }, [],
    async u => { seen.push(u); return fixture('atom.xml'); });
  assert.deepEqual(seen, ['https://www.youtube.com/feeds/videos.xml?channel_id=UCabc123']);
});
test('stores a hostile name verbatim and neutralises mentions in replies', async () => {
  const name = '"><script> @octocat #1';
  const r = await run({ name });
  assert.equal(r.entry.label, name);
  const body = c.formatPrBody(r, 7);
  assert.match(body, /Closes #7\b/);
  assert.doesNotMatch(body, /@octocat|#1\b/);
  assert.doesNotMatch(c.formatComment('bad `@octocat`'), /@octocat/);
});
test('reads the three values from an issue form body', () => {
  const body = '### Name\r\n\r\nMy Blog\r\n\r\n### Type\r\n\r\nrss\r\n\r\n### Feed URL\r\n\r\nhttps://x.test/feed\r\n';
  assert.deepEqual(c.parseIssueBody(body), { name: 'My Blog', type: 'rss', url: 'https://x.test/feed' });
});
test('inserts a new entry after the last of its type', () => {
  const s = [{ id: 'a', type: 'rss' }, { id: 'b', type: 'video' }];
  assert.deepEqual(c.addEntry(s, { id: 'c', type: 'rss' }).map(f => f.id), ['a', 'c', 'b']);
});
test('command line writes a comment and ok=false for a rejected issue', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ef-'));
  const event = path.join(dir, 'event.json');
  const output = path.join(dir, 'output');
  fs.writeFileSync(event, JSON.stringify({ issue: { number: 3, body: '### Name\n\nX\n\n### Type\n\nrss\n\n### Feed URL\n\nftp://x.test/' } }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'check-source.js')],
    { cwd: dir, env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output } });
  assert.match(fs.readFileSync(output, 'utf8'), /ok=false/);
  assert.match(fs.readFileSync(path.join(dir, 'comment.md'), 'utf8'), /http/);
  fs.rmSync(dir, { recursive: true });
});
