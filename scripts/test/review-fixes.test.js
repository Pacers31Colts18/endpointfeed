const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const f = require('../fetch-feeds.js');
const c = require('../check-source.js');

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
const settles = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('never settled')), ms).unref())]);

test('a malformed redirect rejects instead of crashing', () =>
  serve((req, res) => { res.writeHead(302, { location: 'http://' }); res.end(); }, async url => {
    await assert.rejects(f.fetchUrl(url), /Invalid URL/);
  }));
test('a truncated gzip response rejects', () =>
  serve((req, res) => {
    const body = zlib.gzipSync('x'.repeat(100000));
    res.writeHead(200, { 'content-encoding': 'gzip', 'content-length': body.length });
    res.write(body.subarray(0, 40), () => res.socket.destroy());
  }, async url => {
    await assert.rejects(settles(f.fetchUrl(url), 3000), e => e.message !== 'never settled');
  }));
test('the site fetch gives up on a trickling feed', { timeout: 40000 }, () =>
  serve((req, res) => {
    const t = setInterval(() => res.write('x'), 500);
    res.on('close', () => clearInterval(t));
  }, async url => {
    const r = await settles(f.fetchFeed({ id: 'x', label: 'x', type: 'rss', url }), 30000);
    assert.match(r.error, /Timeout/);
  }));

test('hostile markup parses in linear time', async () => {
  const start = Date.now();
  for (const unit of ['<item ', '<item>', '<?', '<!--', '<enclosure ', '<![CDATA[', '<', '<title>', '<link ', '<category>']) {
    const flood = unit.repeat(100000);
    f.parseXml(`<rss>${flood}`, 'video');
    f.parseXml(`<rss><item>${flood}</item></rss>`, 'video');
    for (const type of ['rss', 'audio']) {
      await c.checkSubmission({ name: 'N', type, url: 'https://x.test/f' }, [], async () => `${flood}`);
      await c.checkSubmission({ name: 'N', type, url: 'https://x.test/f' }, [], async () => `<rss><item></item>${flood}`);
    }
  }
  assert.ok(Date.now() - start < 8000, `${Date.now() - start}ms`);
});
test('CDATA titles, summaries and authors survive', () => {
  const [i] = f.parseXml('<rss><item><title><![CDATA[Hello <World>s]]></title><link>https://x.test/1</link>' +
    '<description><![CDATA[<p>Body</p>]]></description><dc:creator><![CDATA[Ann]]></dc:creator></item></rss>', 'rss');
  assert.equal(i.title, 'Hello s');
  assert.equal(i.summary, 'Body');
  assert.equal(i.author, 'Ann');
});

// Runs a workflow step's script against a throwaway repo and a stub gh.
const workflow = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'check-source.yml'), 'utf8').replace(/\r/g, '');
function stepScript(name) {
  const step = workflow.split(/^      - name: /m).find(s => s.startsWith(name));
  assert.ok(step, `no step ${name}`);
  return step.split('        run: |\n')[1].split('\n').map(l => l.slice(10)).join('\n');
}
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
function runStep(name, { prs, reviewerCommit }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ef-wf-'));
  const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=r@x.test', ...a], { cwd, stdio: 'pipe' }).toString();
  const origin = path.join(dir, 'origin.git');
  const work = path.join(dir, 'work');
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'clone', '-q', origin, work);
  fs.mkdirSync(path.join(work, 'scripts'));
  const sources = path.join(work, 'scripts', 'sources.json');
  fs.writeFileSync(sources, '[]\n');
  git(work, 'switch', '-qc', 'main');
  git(work, 'add', '.');
  git(work, 'commit', '-qm', 'base');
  git(work, 'push', '-q', 'origin', 'main');
  if (reviewerCommit) {
    git(work, 'switch', '-qc', 'source/issue-5');
    fs.writeFileSync(sources, '["badge"]\n');
    git(work, 'commit', '-qam', 'add badge');
    git(work, 'push', '-q', 'origin', 'source/issue-5');
    git(work, 'switch', '-q', 'main');
  }
  fs.writeFileSync(sources, '["new"]\n');
  fs.writeFileSync(path.join(work, 'pr-body.md'), 'b');
  // Stub gh: log every call, and answer "pr list" the way the --jq filter would.
  const log = path.join(dir, 'gh.log').replace(/\\/g, '/');
  const list = JSON.stringify(prs).replace(/\\/g, '/');
  const stub = `gh() { echo "$*" >> '${log}'; if [ "$1 $2" = "pr list" ]; then PRS='${list}' ARGS="$*" node -e '
    let p = JSON.parse(process.env.PRS);
    if (process.env.ARGS.includes("select(.isCrossRepository|not)")) p = p.filter(x => !x.isCrossRepository);
    if (p[0]) console.log(p[0].number)'; fi; }\n`;
  execFileSync(bash, ['-e', '-c', stub + stepScript(name)], { cwd: work, env: { ...process.env, ISSUE: '5' }, stdio: 'pipe' });
  const remote = () => git(origin, 'show', 'source/issue-5:scripts/sources.json').trim();
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  return { calls, remote, work };
}
const fork = [{ number: 66, isCrossRepository: true }];

test('a fork pull request with the same branch name is ignored', () => {
  const ok = runStep('Open or update the pull request', { prs: fork });
  assert.match(ok.calls, /pr create/);
  assert.doesNotMatch(ok.calls, /pr edit/);
  assert.doesNotMatch(runStep('Explain the failure', { prs: fork }).calls, /pr close/);
});
test('a reviewer commit is never overwritten', () => {
  const r = runStep('Open or update the pull request', { prs: [{ number: 8 }], reviewerCommit: true });
  assert.equal(r.remote(), '["badge"]');
  assert.match(r.calls, /issue comment 5/);
});
test('a check that dies without a result still replies and closes the old pull request', () => {
  const r = runStep('Explain the failure', { prs: [{ number: 8 }] });
  assert.match(r.calls, /issue comment 5/);
  assert.match(r.calls, /pr close 8/);
  assert.match(fs.readFileSync(path.join(r.work, 'comment.md'), 'utf8'), /could not finish/);
  assert.match(workflow, /if: always\(\) && steps\.check\.outputs\.ok != 'true'/);
});
