/**
 * Checks a source submission issue and, if it passes, adds it to sources.json.
 * Node built-ins only. Everything in the issue and the fetched feed is untrusted.
 */

const dns = require("dns");
const fs = require("fs");
const net = require("net");
const path = require("path");
const { fetchUrl, parseXml } = require("./fetch-feeds.js");

const TYPES = ["rss", "audio", "video"];
const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT = 20000;
const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com"];
const YOUTUBE_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=";

// ── Addresses ─────────────────────────────────────────────────────────────
const blocked4 = new net.BlockList();
[
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
].forEach(([ip, bits]) => blocked4.addSubnet(ip, bits, "ipv4"));

// IPv6 is allow-listed: only global unicast, minus the ranges that wrap IPv4.
const global6 = new net.BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const blocked6 = new net.BlockList();
[["2001::", 32], ["2001:db8::", 32], ["2002::", 16]]
  .forEach(([ip, bits]) => blocked6.addSubnet(ip, bits, "ipv6"));

function isPublicAddress(ip) {
  if (net.isIPv4(ip)) return !blocked4.check(ip, "ipv4");
  if (net.isIPv6(ip)) return global6.check(ip, "ipv6") && !blocked6.check(ip, "ipv6");
  return false;
}

// ── Guarded fetch ─────────────────────────────────────────────────────────
function createGuardedFetch(isAllowed = isPublicAddress) {
  const refuse = () => new Error("Address is non-public");

  // Runs on every connection, so redirects and DNS answers are both covered.
  const lookup = (host, options, callback) => {
    dns.lookup(host, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err);
      if (!addresses.every((a) => isAllowed(a.address))) return callback(refuse());
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };

  // lookup is not called for IP literals, so check those here.
  const checkUrl = (url) => {
    if (!/^https?:$/.test(url.protocol)) throw new Error("Only http and https are allowed");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && !isAllowed(host)) throw refuse();
  };

  return (url) =>
    fetchUrl(url, 5, { lookup, checkUrl, maxBytes: MAX_BYTES, timeout: TIMEOUT });
}

// ── Issue and list helpers ────────────────────────────────────────────────
function parseIssueBody(body) {
  const sections = {};
  for (const part of String(body || "").replace(/\r/g, "").split(/^### /m)) {
    const [heading, ...rest] = part.split("\n");
    const value = rest.join("\n").trim();
    sections[heading.trim()] = value === "_No response_" ? "" : value;
  }
  return {
    name: sections.Name || "",
    type: sections.Type || "",
    url: sections["Feed URL"] || "",
  };
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    const host = u.host.replace(/^www\./, "");
    return host + u.pathname.replace(/\/+$/, "") + u.search;
  } catch (_) {
    return String(url);
  }
}

function makeId(name, type, sources) {
  const prefix = { video: "yt-", audio: "pod-" }[type] || "";
  const slug =
    name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "source";
  const taken = new Set(sources.map((s) => s.id.toLowerCase()));
  let id = prefix + slug;
  for (let n = 2; taken.has(id); n++) id = `${prefix}${slug}-${n}`;
  return id;
}

function addEntry(sources, entry) {
  const last = sources.map((s) => s.type).lastIndexOf(entry.type);
  const at = last === -1 ? sources.length : last + 1;
  return [...sources.slice(0, at), entry, ...sources.slice(at)];
}

function isListed(sources, name, url) {
  return sources.some(
    (s) =>
      s.label.trim().toLowerCase() === name.toLowerCase() ||
      normalizeUrl(s.url) === normalizeUrl(url),
  );
}

// ── YouTube ───────────────────────────────────────────────────────────────
async function resolveYouTube(url, fetch) {
  if (!YOUTUBE_HOSTS.includes(url.hostname) || url.pathname === "/feeds/videos.xml") {
    return url.href;
  }
  const channel = url.pathname.match(/^\/channel\/(UC[\w-]+)/);
  if (channel) return YOUTUBE_FEED + channel[1];

  const page = await fetch(url.href);
  for (const link of page.match(/<link\b[^<>]*>/gi) || []) {
    if (!/application\/rss\+xml/i.test(link)) continue;
    const id = link.match(/feeds\/videos\.xml\?channel_id=(UC[\w-]+)/);
    if (id) return YOUTUBE_FEED + id[1];
  }
  throw new Error("No channel feed found on that YouTube page");
}

function rootElement(xml) {
  // Skip the prolog with indexOf: a lazy regex is quadratic on unclosed markers.
  let at = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    at = xml.indexOf("<", at);
    if (at === -1) return "";
    const end = xml.startsWith("<?", at) ? "?>"
      : xml.startsWith("<!--", at) ? "-->"
      : xml.startsWith("<!", at) ? ">" : null;
    if (!end) break;
    const close = xml.indexOf(end, at + 2);
    if (close === -1) return "";
    at = close + end.length;
  }
  const name = /[\w:-]+/y;
  name.lastIndex = at + 1;
  return (name.exec(xml) || [""])[0];
}

// ── Checks ────────────────────────────────────────────────────────────────
async function checkSubmission(submission, sources, fetch) {
  const fail = (reason) => ({ ok: false, reason });
  const name = String(submission.name || "").trim();
  const { type } = submission;

  if (!name || name.length > 80 || /[\u0000-\u001f\u007f\u2028\u2029]/.test(name)) {
    return fail("Name must be 1 to 80 characters on one line.");
  }
  if (!TYPES.includes(type)) return fail("Type must be rss, audio or video.");

  let url;
  try {
    url = new URL(String(submission.url || "").trim());
  } catch (_) {
    return fail("The feed URL is not a valid URL. It should start with http or https.");
  }
  if (!/^https?:$/.test(url.protocol)) return fail("The feed URL must start with http or https.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) return fail("The feed URL must be a public address.");
  if (isListed(sources, name, url.href)) return fail("That name or feed URL is already listed.");

  let feedUrl;
  let xml;
  try {
    feedUrl = type === "video" ? await resolveYouTube(url, fetch) : url.href;
    if (isListed(sources, name, feedUrl)) return fail("That name or feed URL is already listed.");
    xml = await fetch(feedUrl);
  } catch (err) {
    return fail(`Could not read the URL: ${err.message}`);
  }

  if (!["rss", "feed", "rdf:RDF"].includes(rootElement(xml))) {
    return fail(
      "That URL is not an RSS or Atom feed. It may be the website's home page. " +
        "See https://endpointfeed.com/submit.html for how to find the feed.",
    );
  }
  const items = parseXml(xml, type);
  if (!items.length) return fail("The feed has no items yet.");
  if (type === "audio" && !/<enclosure\b[^<>]*\btype\s*=\s*["']audio\//i.test(xml)) {
    return fail("The type is audio, but the feed has no audio episodes.");
  }

  const entry = { id: makeId(name, type, sources), label: name, type, url: feedUrl };
  return { ok: true, entry, titles: items.slice(0, 3).map((i) => i.title) };
}

// ── Replies ───────────────────────────────────────────────────────────────
// Code span, with mentions and issue references broken, so GitHub runs nothing.
function quote(text) {
  const safe = String(text).replace(/[`\r\n]+/g, " ").replace(/([@#])/g, "$1\u200b");
  return "`" + safe.slice(0, 300) + "`";
}

function formatComment(reason) {
  return `This submission did not pass the check:\n\n${quote(reason)}\n\nEdit the issue to run the check again.\n`;
}

function formatPrBody(result, issueNumber) {
  const { entry, titles } = result;
  return [
    `Closes #${Number(issueNumber)}`,
    "",
    `- Name: ${quote(entry.label)}`,
    `- Type: \`${entry.type}\``,
    `- Feed: <${new URL(entry.url).href}>`,
    "",
    "Latest items:",
    ...titles.map((t) => `- ${quote(t)}`),
    "",
    'Before merging: check the site and MVP status. Add `"badge": "MVP"` if it applies.',
    "Closing this pull request rejects the submission. Close the issue too, or an edit reopens it.",
    "Once you commit to this branch, issue edits no longer update it. Delete the branch to rebuild.",
    "",
  ].join("\n");
}

// ── Command line ──────────────────────────────────────────────────────────
async function main() {
  const { issue } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const sourcesFile = path.join(__dirname, "sources.json");
  const sources = JSON.parse(fs.readFileSync(sourcesFile, "utf8"));
  const result = await checkSubmission(parseIssueBody(issue.body), sources, createGuardedFetch());

  if (result.ok) {
    const updated = addEntry(sources, result.entry);
    fs.writeFileSync(sourcesFile, JSON.stringify(updated, null, 2) + "\n");
    fs.writeFileSync("pr-body.md", formatPrBody(result, issue.number));
  } else {
    fs.writeFileSync("comment.md", formatComment(result.reason));
  }
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `ok=${result.ok}\n`);
  console.log(result.ok ? `Accepted: ${result.entry.id}` : `Rejected: ${result.reason}`);
}

module.exports = {
  parseIssueBody, isPublicAddress, normalizeUrl, checkSubmission,
  createGuardedFetch, addEntry, formatComment, formatPrBody,
};

if (require.main === module) {
  main().then(
    () => process.exit(0), // don't wait on abandoned sockets
    (err) => {
      console.error("Fatal:", err);
      process.exit(1);
    },
  );
}
