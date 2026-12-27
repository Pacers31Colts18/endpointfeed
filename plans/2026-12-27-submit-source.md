# Submit a Source Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Readers can suggest a source through a GitHub issue form, and nothing is added until the maintainer merges a pull request.

**Architecture:** The feed workflow deploys `docs/` to GitHub Pages as an artifact and stops committing. The source list moves to `scripts/sources.json`. An Action checks each submission issue and opens a pull request that adds one entry to that file.

**Tech Stack:** Node built-ins only (`node:test`, `node:dns`, `node:net`), GitHub Actions, `gh` CLI, static HTML.

**Spec:** `specs/2026-12-27-submit-source-design.md`

## Global Constraints

- No npm dependencies.
- No backend, Cloudflare Worker or third-party form service.
- Submittable types are exactly `rss`, `audio`, `video`. Submissions never set `badge`. Nothing merges automatically.
- Name is 1 to 80 characters, one line. Label is `source-submission`.
- Issue text is read from the event file, never placed into a shell command or `${{ }}` inside `run:`.
- The `main` ruleset is not changed and gets no bypass.
- Plan and spec stay out of `docs/`, which is the published site.
- **Ask the maintainer before** every push, pull request, merge and repository setting change. Commits go on a feature branch.

## Review Focus

1. A large podcast feed (several MB): accepted. The size limit is 25 MB, and the timeout is 20 s.
2. A website address in place of a feed (HTML containing `<item>` elements): rejected with a message saying how to find the feed.
3. A URL that redirects, or resolves, to a private or loopback address: rejected.
4. The same feed written differently (`http` vs `https`, `www.`, trailing slash, host case): reported as a duplicate.
5. A name containing quotes, `@mentions` or `<script>`: stored as plain JSON, mentions neutralised in comments.

## Order

Task 1 ships as its own pull request, because the feed refresh fails until it does. Tasks 2 to 5 ship together as a second one.

---

### Task 1: Publish without pushing to `main`

**Files:**
- Modify: `.github/workflows/fetch-feeds.yml`
- Modify: `README.md` (setup steps, project structure)
- Create: `.gitignore` containing `docs/feeds.json`
- Delete from git: `docs/feeds.json`

**Interfaces:**
- Produces: workflow "Fetch RSS Feeds", which publishes `docs/` on schedule, dispatch and push to `main`.

- [ ] **Step 1: Branch from current `main`** (local is behind)

```bash
git switch main && git pull --ff-only && git switch -c fix/pages-deploy
```

- [ ] **Step 2: Rewrite the workflow**
  - `on`: existing `schedule` and `workflow_dispatch`, plus `push: branches: [main]`.
  - `permissions`: `contents: read`, `pages: write`, `id-token: write`.
  - `concurrency`: `group: pages`, `cancel-in-progress: false`.
  - One job, `environment: { name: github-pages, url: ${{ steps.deploy.outputs.page_url }} }`, `timeout-minutes: 15` (the source list is fetched in batches and grows).
  - Steps: `actions/checkout@v6`, `actions/setup-node@v6` (node `22`), `node scripts/fetch-feeds.js`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` with `path: docs`, `actions/deploy-pages@v5` with `id: deploy`.
  - Remove the commit step.
- [ ] **Step 3: Untrack the data file:** `git rm --cached docs/feeds.json`, add `.gitignore`.
- [ ] **Step 4: Update README:** Pages source is "GitHub Actions"; run `node scripts/fetch-feeds.js` before previewing locally.
- [ ] **Step 5: Verify locally**

Run: `node scripts/fetch-feeds.js; git status --short`
Expected: "Complete" line, and `docs/feeds.json` does not appear as modified or untracked.

- [ ] **Step 6: Commit** `ci: deploy Pages from the workflow instead of committing feeds.json`
- [ ] **Step 7: Roll out (ask first).** Push and open the pull request. **Before merging**, set Settings → Pages → Source to "GitHub Actions", and confirm the custom domain still reads `endpointfeed.com`. Then merge. If `docs/feeds.json` conflicts, resolve by deleting it.
- [ ] **Step 8: Verify live**

Run: `gh run watch`, then `curl -s https://endpointfeed.com/feeds.json | head -c 80`
Expected: run succeeds, and `generatedAt` is the time of that run.

---

### Task 2: Move the source list to `sources.json`

**Files:**
- Create: `scripts/sources.json` (JSON array, same order, same fields)
- Modify: `scripts/fetch-feeds.js`
- Delete: `scripts/fetch-feeds.backup.js` only if the maintainer says so; otherwise leave it
- Test: `scripts/test/sources.test.js`

**Interfaces:**
- Produces: `scripts/sources.json`, entries `{ id, label, type, badge?, url }`.
- Produces: `module.exports = { fetchUrl, parseXml }` from `fetch-feeds.js`; `main()` runs only when `require.main === module`.
- Produces: `fetchUrl(rawUrl, redirects = 5, options = {})` where `options` is `{ lookup?, maxBytes?, timeout?, checkUrl?: (url: URL) => void }`, all passed down through redirects. `maxBytes` counts decompressed bytes. Without options, behaviour is unchanged.

- [ ] **Step 1: Branch:** `git switch main && git pull --ff-only && git switch -c feat/submit-source`
- [ ] **Step 2: Save the current list for comparison** into the session scratchpad (id, label, type, badge, url of every entry).
- [ ] **Step 3: Write the failing test**

```js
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
```

- [ ] **Step 4:** Run `node --test scripts/test/sources.test.js`. Expected: FAIL, cannot find `sources.json`.
- [ ] **Step 5:** Generate `sources.json` from the array (do not retype it), replace `FEEDS` with `require('./sources.json')`, add the export and the `fetchUrl` options.
- [ ] **Step 6:** Run the test (PASS), then compare against Step 2. Expected: no differences.
- [ ] **Step 7: Commit** `refactor: move the source list to sources.json`

---

### Task 3: Submission checker

**Files:**
- Create: `scripts/check-source.js`
- Test: `scripts/test/check-source.test.js`, samples in `scripts/test/fixtures/`

**Interfaces:**
- Consumes: `fetchUrl`, `parseXml`, `sources.json` from Task 2.
- Produces:
  - `parseIssueBody(body: string): { name, type, url }`. Reads the issue form headings `### Name`, `### Type`, `### Feed URL`.
  - `isPublicAddress(ip: string): boolean`
  - `normalizeUrl(url: string): string`
  - `checkSubmission(submission, sources, fetch): Promise<{ ok: true, entry, titles: string[] } | { ok: false, reason: string }>`, where `fetch(url): Promise<string>`.
  - CLI: reads `GITHUB_EVENT_PATH`; on pass, writes the entry to `sources.json` and `pr-body.md`; on fail, writes `comment.md`. Writes `ok=true|false` to `GITHUB_OUTPUT`. Exits 0 in both cases, nonzero only on a crash.

Rules not in the signatures:
- `entry.id` is a slug of the name (`[a-z0-9-]`), prefixed `yt-` for video and `pod-` for audio, with `-2`, `-3` on collision.
- The new entry goes after the last entry of the same type.
- The fetch used by the CLI passes a `lookup` that rejects non-public addresses, a `checkUrl` that rejects non-http(s) and private IP literals (`lookup` is not called for literals), `maxBytes` 25 MB and `timeout` 20000.
- A feed's root element is `<rss`, `<feed` or `<rdf:RDF`.
- Audio needs an `<enclosure>` with `type="audio/..."`.
- YouTube: only for `youtube.com` / `www.youtube.com` hosts. A `/channel/UC...` path gives the ID directly; otherwise read the `application/rss+xml` alternate link from the channel page.

- [ ] **Step 1: Write the failing tests**, with a fake `fetch` returning fixture text:

| Test | Input | Assert |
|---|---|---|
| valid RSS | fixture, type `rss` | `ok`, `entry.badge === undefined`, `titles.length <= 3` |
| valid Atom | fixture | `ok` |
| HTML page with `<item>` | fixture | `!ok`, reason matches `/not an RSS or Atom feed/` |
| empty feed | fixture | `!ok`, matches `/no items/` |
| audio without enclosure | RSS fixture, type `audio` | `!ok`, matches `/audio/` |
| large feed | 8 MB generated feed | `ok` |
| duplicate URL | `http://WWW.example.com/feed/` vs listed `https://example.com/feed` | `!ok`, matches `/already listed/` |
| duplicate name | different case | `!ok`, matches `/already listed/` |
| bad name | empty, 81 chars, two lines | `!ok`, matches `/Name/` |
| bad scheme | `file:///etc/passwd` | `!ok`, `fetch` not called |
| private addresses | `127.0.0.1`, `10.1.2.3`, `172.16.0.1`, `192.168.1.1`, `169.254.169.254`, `100.64.0.1`, `::1`, `fd00::1`, `::ffff:127.0.0.1` | `isPublicAddress` false; `8.8.8.8` true |
| redirect to private | local server returning 302 to `http://127.0.0.1/` through the real guarded fetch | rejects |
| YouTube handle | channel page fixture | `entry.url` is the `feeds/videos.xml?channel_id=` URL |
| hostile name | `"><script> @octocat` | stored verbatim in `entry.label`; `comment.md` / `pr-body.md` contain no live `@octocat` |
| form body | sample issue body | `parseIssueBody` returns the three values |

- [ ] **Step 2:** Run `node --test scripts/test/check-source.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `scripts/check-source.js` to the interface above.
- [ ] **Step 4:** Run the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: add source submission checker`

---

### Task 4: Issue form and workflow

**Files:**
- Create: `.github/ISSUE_TEMPLATE/submit-source.yml`
- Create: `.github/workflows/check-source.yml`

**Interfaces:**
- Consumes: the CLI contract from Task 3.
- Produces: form URL `https://github.com/Pacers31Colts18/endpointfeed/issues/new?template=submit-source.yml`

- [ ] **Step 1: Write the form:** `labels: [source-submission]`; required `input` "Name", `dropdown` "Type" (`rss`, `audio`, `video`), `input` "Feed URL". The labels must match the headings `parseIssueBody` reads. Short markdown note linking to `https://endpointfeed.com/submit.html`.
- [ ] **Step 2: Write the workflow**
  - `on: issues: [opened, edited, reopened]`; job `if` the issue carries `source-submission`.
  - `permissions`: `contents: write`, `pull-requests: write`, `issues: write`.
  - `concurrency: source-${{ github.event.issue.number }}`.
  - Steps: checkout `main`, setup-node `22`, `node scripts/check-source.js`.
  - `ok=false`: `gh issue comment` with `--body-file comment.md`.
  - `ok=true`: branch `source/issue-<number>`, commit `scripts/sources.json` only, force-push, create or update the pull request with `--body-file pr-body.md`. Body includes `Closes #<number>`. Title is `Add source from #<number>` (no submitter text).
  - `GH_TOKEN: ${{ github.token }}`.
- [ ] **Step 3: Verify**

Run: `git grep -nE "issue\.(body|title)" .github/workflows`
Expected: no matches.

- [ ] **Step 4: Commit** `feat: add source submission form and workflow`

---

### Task 5: Submit page, links and README

**Files:**
- Create: `docs/submit.html`
- Modify: `docs/index.html` (header next to `#mcp-link`, and `renderSources()` page head)
- Modify: `README.md` ("Adding More Feeds", project structure)

**Interfaces:**
- Consumes: the form URL from Task 4.

- [ ] **Step 1: Write `submit.html`**, following `mcp.html` for header, theme tokens and the `ef-theme` toggle. Content, per the spec: what a feed is; finding it (`/feed`, `/rss.xml`, `/index.xml`; view source and search `application/rss+xml`; podcast hosts publish an RSS link; YouTube, paste the channel link); how review works (checked automatically, then reviewed by hand, MVP badge added by the maintainer); a note that a GitHub account is needed; one button to the form URL.
- [ ] **Step 2:** Add a "Submit a source" link in both places in `index.html`. At widths of 820px and below the header link shows its icon only, like `#mcp-link`, with an `aria-label`.
- [ ] **Step 3:** Update the README: add a source by editing `scripts/sources.json` or using the submit page. Remove the toolbar filter button instruction, which no longer applies.
- [ ] **Step 4: Verify in a browser:** `npx --yes serve docs`, then check `submit.html` and the Sources view in both themes and at 375px wide. Expected: no horizontal scroll, button opens the form URL.
- [ ] **Step 5: Commit** `feat: add Submit a Source page`

---

### Task 6: Roll out and test end to end (ask before each)

- [ ] Run `node --test scripts/test/sources.test.js scripts/test/check-source.test.js`. Expected: all PASS.
- [ ] Create the label: `gh label create source-submission --description "Suggested source"`
- [ ] Settings → Actions → General → turn on "Allow GitHub Actions to create and approve pull requests" (currently off).
- [ ] Push, open the pull request, merge. Confirm the deploy run succeeds.
- [ ] Submit one bad URL: expect a comment explaining why. Edit it to a real unlisted feed: expect a pull request.
- [ ] Confirm the pull request cannot reach `main` without a click. The ruleset has "require extra approval for unattributed changes" on; if it asks for an approval on the bot's pull request, approve it.
- [ ] Close the test pull request and issue, or merge if the source is wanted.
