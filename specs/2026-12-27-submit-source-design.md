# Submit a Source: design

Status: approved 2026-12-27.

## Intent

Let readers suggest sources for EndpointFeed. Nothing is added until the maintainer
reviews it, including whether the author is a Microsoft MVP.

## Goals

- A "Submit a source" page with plain instructions for finding a feed URL.
- Name, type (rss, audio, video) and feed URL collected on a GitHub issue form.
- The feed is checked automatically, and a passing submission becomes a pull request.

## Not doing

- No submissions without a GitHub account.
- No backend, Cloudflare Worker or third-party form service.
- No `official` type from submitters. No self-declared MVP badge.
- No automatic merge.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A (chosen) | Guide page on the site, form on GitHub | One form. It looks like GitHub. |
| B | Form on the site that pre-fills an issue | Matches the site. Two forms to keep in step. |
| C | GitHub issue form only | Least work. Little room for RSS instructions. |

A was chosen for room to explain RSS without building the form twice.

## Parts

### `docs/submit.html`

Same look and theme toggle as `index.html`. Explains what a feed is, how to find one
(common paths such as `/feed`, `/rss.xml`, `/index.xml`; view page source and search
for `application/rss+xml`; podcast hosts publish an RSS link; for YouTube, paste the
channel link), and how review works. One button opens the issue form. `index.html`
links to it from the header and the Sources view.

### `.github/ISSUE_TEMPLATE/submit-source.yml`

Required fields: name (label), type (dropdown), URL. Applies the
`source-submission` label, which has to exist in the repo.

### `scripts/sources.json`

The `FEEDS` array moves here unchanged. `fetch-feeds.js` reads it. A submission then
changes data only, never code.

### `.github/workflows/check-source.yml` and `scripts/check-source.js`

Runs when a `source-submission` issue is opened, edited or reopened.

Checks, in order:

1. Name is 1 to 80 characters, one line.
2. URL is http or https and resolves to a public address, including after redirects.
3. For video, a YouTube channel link is turned into its feed URL.
4. The response is under a size limit, parses as RSS or Atom, and has at least one item.
   Audio feeds need at least one item with an audio enclosure.
5. Neither the URL nor the name is already listed.

If a check fails, it comments on the issue with the reason. Editing the issue runs it
again. If all pass, it adds the entry to `sources.json` without a badge, opens a pull
request that closes the issue, and lists the latest three titles for review. Editing
the issue updates the same pull request.

Issue text is untrusted. The script reads it from the event file and never places it
into a shell command. Mentions are neutralised in anything posted back.

### Review

Check the site and MVP status, add `"badge": "MVP"` if it applies, and merge. Closing
the pull request rejects the submission.

### Repo setting

"Allow GitHub Actions to create and approve pull requests" has to be turned on.

### README

"Adding More Feeds" is updated to point at `sources.json` and the submit page.

## Testing

Checker tests with saved feed samples: valid RSS, valid Atom, HTML page, empty feed,
duplicate, private address, YouTube channel link. Moving the list is checked by
comparing feed ids before and after. One real test issue end to end.

## Publishing without pushing to `main`

The `main` ruleset requires pull requests and has no bypass, while the fetch workflow
pushes `feeds.json` straight to `main`. The workflow stops committing: it fetches the
feeds and deploys `docs/` to GitHub Pages as a workflow artifact. This is done first.

- Runs on the schedule, by hand, and on every push to `main`, so a merged source or
  page change goes live without waiting.
- `docs/feeds.json` is removed from git and ignored.
- A failed run leaves the last deployed site in place.
- The Pages source setting changes to "GitHub Actions". The custom domain stays.
- The ruleset stays as it is, with no bypass.

Chosen over a deploy key bypass (anything holding the key skips review) and removing
the ruleset. The cost is losing the git history of feed data.

## Left to the builder

Wording, page layout, size and time limits, branch naming.
