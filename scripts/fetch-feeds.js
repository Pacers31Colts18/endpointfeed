/**
 * EndpointFeed — RSS fetcher
 * Uses ONLY Node.js built-ins (https, http, zlib, fs).
 * No npm install required.
 */

const https = require("https");
const http = require("http");
const zlib = require("zlib");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PER_FEED_TIMEOUT = 8000;
const BATCH_SIZE = 4;
const MAX_ITEMS = 5;

const FEEDS = require("./sources.json");

// ── HTTP fetch with redirect + gzip support ───────────────────────────────
// options: lookup, checkUrl(url), maxBytes (decompressed), timeout (total, ms)
function fetchUrl(rawUrl, redirects = 5, options = {}) {
  const timeoutMs = options.timeout || PER_FEED_TIMEOUT;
  return new Promise((resolve, reject) => {
    if (redirects < 0) return reject(new Error("Too many redirects"));

    const parsed = new URL(rawUrl);
    if (options.checkUrl) options.checkUrl(parsed);
    const lib = parsed.protocol === "https:" ? https : http;
    const requestOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: "GET",
      timeout: timeoutMs,
      lookup: options.lookup,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; EndpointFeed/2.0)",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
        "Accept-Encoding": "gzip, deflate",
      },
    };

    const req = lib.request(requestOptions, (res) => {
      if (
        [301, 302, 303, 307, 308].includes(res.statusCode) &&
        res.headers.location
      ) {
        const next = new URL(res.headers.location, rawUrl).toString();
        res.resume();
        return resolve(fetchUrl(next, redirects - 1, options));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }

      const chunks = [];
      const enc = (res.headers["content-encoding"] || "").toLowerCase();
      let stream = res;
      if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
      if (enc === "deflate") stream = res.pipe(zlib.createInflate());

      let size = 0;
      stream.on("data", (c) => {
        size += c.length;
        if (options.maxBytes && size > options.maxBytes) {
          req.destroy();
          return reject(new Error("Response too large"));
        }
        chunks.push(c);
      });
      stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      stream.on("error", reject);
    });

    const expire = () => {
      req.destroy();
      reject(new Error(`Timeout after ${timeoutMs}ms`));
    };
    req.on("timeout", expire);
    // The socket timeout only catches idle connections; this caps the total.
    if (options.timeout) {
      const deadline = setTimeout(expire, timeoutMs);
      req.on("close", () => clearTimeout(deadline));
    }
    req.on("error", reject);
    req.end();
  });
}

// ── Minimal XML helpers ───────────────────────────────────────────────────
function tag(xml, name) {
  const re = new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i");
  const m = xml.match(re);
  return m ? m[1].trim() : "";
}

function tagAttr(xml, name, attr) {
  const re = new RegExp(`<${name}[^>]*\\s${attr}="([^"]*)"`, "i");
  const m = xml.match(re);
  return m ? m[1] : "";
}

function allTags(xml, name) {
  const re = new RegExp(`<${name}[\\s>][\\s\\S]*?<\\/${name}>`, "gi");
  return xml.match(re) || [];
}

function stripTags(s) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function decodeCdata(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => c);
}
function decodeEntities(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCharCode(parseInt(h, 16)),
    );
}
function clean(s) {
  return decodeEntities(decodeCdata(s)).trim();
}

// ── Parse feed XML ────────────────────────────────────────────────────────
function parseXml(xml, feedType) {
  const isAtom = /<feed[\s>]/i.test(xml);
  const itemTag = isAtom ? "entry" : "item";
  const rawItems = allTags(xml, itemTag);

  return rawItems.slice(0, MAX_ITEMS).map((raw) => {
    const title = clean(stripTags(tag(raw, "title") || "Untitled"));

    let link = "";
    if (isAtom) {
      link = tagAttr(raw, "link", "href") || clean(tag(raw, "link"));
    } else {
      link = clean(tag(raw, "link")) || clean(tag(raw, "guid"));
    }

    const pubDate =
      clean(
        tag(raw, "pubDate") || tag(raw, "published") || tag(raw, "updated"),
      ) || null;
    let isoDate = null;
    if (pubDate) {
      try {
        isoDate = new Date(pubDate).toISOString();
      } catch (_) {}
    }

    const rawSummary =
      tag(raw, "description") ||
      tag(raw, "summary") ||
      tag(raw, "content") ||
      tag(raw, "media:description") ||
      "";
    const summary = clean(stripTags(rawSummary)).slice(0, 300);
    const rawAuthor =
      tag(raw, "dc:creator") || tag(raw, "author") || tag(raw, "name") || "";
    const author = clean(stripTags(tag(rawAuthor, "name") || rawAuthor));

    let categories = [];
    if (isAtom) {
      const catRe = /<category[^>]+term="([^"]*)"[^>]*\/?>/gi;
      let m;
      while ((m = catRe.exec(raw)) !== null) {
        const c = clean(m[1]);
        if (c) categories.push(c);
      }
    } else {
      const catRe = /<category[^>]*>([\s\S]*?)<\/category>/gi;
      let m;
      while ((m = catRe.exec(raw)) !== null) {
        const c = stripTags(clean(m[1]));
        if (c) categories.push(c);
      }
    }
    categories = [...new Set(categories)].slice(0, 5);

    const base = {
      title,
      link,
      pubDate: isoDate,
      summary,
      author,
      categories,
      type: feedType,
    };

    if (feedType === "video") {
      const videoId = (link.match(/[?&]v=([^&]+)/) || [])[1] || null;
      const thumbUrl = tagAttr(raw, "media:thumbnail", "url");
      base.videoId = videoId;
      base.thumbnail =
        thumbUrl ||
        (videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null);
    }

    return base;
  });
}

// ── Fetch + parse one feed ────────────────────────────────────────────────
async function fetchFeed(feed) {
  const start = Date.now();
  try {
    const xml = await fetchUrl(feed.url);
    const items = parseXml(xml, feed.type);
    console.log(
      `  ✓ ${feed.label} — ${items.length} items (${Date.now() - start}ms)`,
    );
    return { ...feed, items, fetchedAt: new Date().toISOString(), error: null };
  } catch (err) {
    console.warn(
      `  ✗ ${feed.label} — ${err.message} (${Date.now() - start}ms)`,
    );
    return {
      ...feed,
      items: [],
      fetchedAt: new Date().toISOString(),
      error: err.message,
    };
  }
}

// ── Batch with wall-clock cap ─────────────────────────────────────────────
async function fetchBatch(batch) {
  const BATCH_MS = PER_FEED_TIMEOUT * batch.length + 3000;
  const settled = new Array(batch.length).fill(null);
  const promises = batch.map((feed, i) =>
    fetchFeed(feed).then((r) => {
      settled[i] = r;
    }),
  );
  await Promise.race([
    Promise.all(promises),
    new Promise((res) => setTimeout(res, BATCH_MS)),
  ]);
  return settled.map(
    (r, i) =>
      r ?? {
        ...batch[i],
        items: [],
        fetchedAt: new Date().toISOString(),
        error: `batch timeout after ${BATCH_MS}ms`,
      },
  );
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\nEndpointFeed — ${FEEDS.length} feeds, zero npm deps\n`);
  const outFile = path.join(__dirname, "..", "docs", "feeds.json");
  const results = [];
  const batches = Math.ceil(FEEDS.length / BATCH_SIZE);

  for (let i = 0; i < FEEDS.length; i += BATCH_SIZE) {
    const batch = FEEDS.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    console.log(
      `\n── Batch ${batchNum}/${batches}: ${batch.map((f) => f.label).join(", ")}`,
    );
    const res = await fetchBatch(batch);
    results.push(...res);
    fs.writeFileSync(
      outFile,
      JSON.stringify(
        { generatedAt: new Date().toISOString(), feeds: results },
        null,
        2,
      ),
    );
    console.log(`  └─ saved (${results.length}/${FEEDS.length} feeds written)`);
  }

  const ok = results.filter((f) => !f.error).length;
  const items = results.reduce((a, f) => a + f.items.length, 0);
  console.log(
    `\n✅ Complete — ${ok}/${results.length} feeds OK · ${items} total items`,
  );
}

module.exports = { fetchUrl, parseXml };

if (require.main === module) {
  main().catch((e) => {
    console.error("Fatal:", e);
    process.exit(1);
  });
}
