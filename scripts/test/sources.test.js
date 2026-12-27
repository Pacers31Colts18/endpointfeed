const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

test('sources.json entries are well formed and unique', () => {
  const s = require('../sources.json');
  assert.ok(s.length >= 89);
  for (const f of s) {
    assert.ok(f.id && f.label && f.url);
    assert.ok(['rss', 'audio', 'video', 'official'].includes(f.type));
  }
  assert.equal(new Set(s.map(f => f.id)).size, s.length);
});

test('requiring the fetcher does not start a fetch', () => {
  assert.equal(typeof require('../fetch-feeds.js').parseXml, 'function');
});

async function serve(handler, run) {
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    await run(`http://127.0.0.1:${server.address().port}/`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('fetchUrl rejects a response over maxBytes', async () => {
  const { fetchUrl } = require('../fetch-feeds.js');
  await serve((req, res) => res.end('x'.repeat(2000)), async url => {
    await assert.rejects(fetchUrl(url, 5, { maxBytes: 1000 }), /too large/);
  });
});

test('fetchUrl gives up on a response that trickles past the timeout', async () => {
  const { fetchUrl } = require('../fetch-feeds.js');
  await serve((req, res) => {
    const t = setInterval(() => res.write('x'), 50);
    res.on('close', () => clearInterval(t));
  }, async url => {
    await assert.rejects(fetchUrl(url, 5, { timeout: 300 }), /Timeout/);
  });
});

test('fetchUrl applies checkUrl to redirect targets', async () => {
  const { fetchUrl } = require('../fetch-feeds.js');
  await serve((req, res) => { res.writeHead(302, { location: '/blocked' }); res.end(); }, async url => {
    const checkUrl = u => { if (u.pathname === '/blocked') throw new Error('blocked'); };
    await assert.rejects(fetchUrl(url, 5, { checkUrl }), /blocked/);
  });
});
