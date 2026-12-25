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

const FEEDS = [
  // ── Blogs ──────────────────────────────────────────────────────────────────
  {
    id: "ugurkoc",
    label: "Ugur Koc",
    type: "rss",
    badge: "mvp",
    url: "https://ugurkoc.de/feed",
  },
  {
    id: "tiagocarvalho",
    label: "Tiago S. Carvahlo",
    type: "rss",
    url: "https://www.tiagoscarvalho.com/rss.xml",
  },
  {
    id: "stealthpuppy",
    label: "Aaron Parker",
    type: "rss",
    url: "https://stealthpuppy.com/feed.xml",
  },
  {
    id: "TechByJeff",
    label: "Jeffrey Stuhr",
    type: "rss",
    url: "https://www.techbyjeff.net/index.xml",
  },
  {
    id: "modernworkspacehub",
    label: "modernworkspacehub.com - Alex Durrant",
    type: "rss",
    url: "https://modernworkspacehub.com/feed/",
  },
  {
    id: "AndreiShchetkin",
    label: "shchetkin.dev - Andrei Shchetkin",
    type: "rss",
    url: "https://shchetkin.dev/rss/",
  },
  {
    id: "emsroute",
    label: "emsroute.com - Shehan Perera",
    type: "rss",
    badge: "MVP",
    url: "https://emsroute.com/feed/",
  },
  {
    id: "petervanderwoude",
    label: "petervanderwoude.nl",
    type: "rss",
    url: "https://petervanderwoude.nl/feed/",
  },
  {
    id: "manishbangia",
    label: "manishbangia.com",
    badge: 'MVP',
    type: "rss",
    url: "https://www.manishbangia.com/feed/",
  },
  {
    id: "evil365",
    label: "evil365.com - Mads Johansen",
    badge: 'MVP',
    type: "rss",
    url: "https://evil365.com/feed.xml",
  },
  {
    id: "powershellisfun",
    label: "powershellisfun.com - Harm Veenstra",
    badge: 'MVP',
    type: "rss",
    url: "https://powershellisfun.com/feed/",
  },
  {
    id: "smbtothecloud",
    label: "smbtothecloud.com - Gannon Novak",
    badge: 'MVP',
    type: "rss",
    url: "https://smbtothecloud.com/feed/",
  },
  {
    id: "scloud.work",
    label: "scloud.work - Florian Salzmann",
    badge: 'MVP',
    type: "rss",
    url: "https://scloud.work/en/rss.xml",
  },
  {
    id: "dominiekverham",
    label: "dominiekverham.com",
    badge: 'MVP',
    type: "rss",
    url: "https://dominiekverham.com/feed/",
  },
  {
    id: "DieterKempeneers",
    label: "kempeneers.eu - Dieter Kempeneers",
    badge: 'MVP',
    type: "rss",
    url: "https://kempeneers.eu/feed/",
  },
  {
    id: "ccmtune",
    label: "CCMTune.fr - Christopher Mogis",
    badge: 'MVP',
    type: "rss",
    url: "https://www.ccmtune.fr/feeds/posts/default?alt=rss",
  },
  {
    id: "askaresh",
    label: "askaresh.com",
    badge: 'MVP',
    type: "rss",
    url: "https://askaresh.com/feed/",
  },
  {
    id: "andrewstaylor",
    label: "andrewstaylor.com",
    badge: 'MVP',
    type: "rss",
    url: "https://andrewstaylor.com/feed/",
  },
  {
    id: "cybercloudops",
    label: "cybercloudops.com - Ricard Barbosa",
    badge: 'MVP',
    type: "rss",
    url: "https://cybercloudops.com/rss.xml",
  },
  {
    id: "skiptotheendpoint",
    label: "skiptotheendpoint.co.uk - James Robinson",
    badge: 'MVP',
    type: "rss",
    url: "https://skiptotheendpoint.co.uk/rss",
  },
  {
    id: "oddsandendpoints",
    label: "oddsandendpoints.co.uk",
    type: "rss",
    url: "https://www.oddsandendpoints.co.uk/index.xml",
  },
  {
    id: "systanddeploy",
    label: "systanddeploy.com",
    type: "rss",
    url: "https://www.systanddeploy.com/feeds/posts/default?alt=rss",
  },
  {
    id: "justaboutthemodernworkplace",
    label: "justaboutthemodernworkplace.com",
    type: "rss",
    url: "https://intunestuff.com/feed/",
  },
  {
    id: "intunestuff",
    label: "intunestuff.com",
    type: "rss",
    url: "https://joostgelijsteen.com/feed/",
  },
  {
    id: "euc365",
    label: "euc365.com - David Brook",
    type: "rss",
    url: "https://euc365.com/feed/",
  },
  {
    id: "niallbrady",
    label: "Niall Brady - niallbrady.com",
    type: "rss",
    url: "https://www.niallbrady.com/feed/",
  },
  {
    id: "garytown",
    label: "garytown.com - Gary Blok",
    badge: 'MVP',
    type: "rss",
    url: "https://garytown.com/feed",
  },
  {
    id: "deploymentresearch",
    label: "deploymentresearch.com - Johan Arwidmark",
    badge: 'MVP',
    type: "rss",
    url: "https://www.deploymentresearch.com/feed",
  },
  {
    id: "mattzaske",
    label: "mattzaske.com - Matt Zaske",
    type: "rss",
    url: "https://mattzaske.com/rss.xml",
  },
  {
    id: "msendpointmgr",
    label: "msendpointmgr.com",
    type: "rss",
    url: "https://msendpointmgr.com/feed/",
  },
  {
    id: "oofhours",
    label: "oofhours.com - Mike Niehaus",
    badge: 'MVP',
    type: "rss",
    url: "https://oofhours.com/feed/",
  },
  {
    id: "ccmexec",
    label: "ccmexec.com - Jörgen Nilsson",
    type: "rss",
    url: "https://ccmexec.com/feed/",
  },
  {
    id: "krebs",
    label: "krebsonsecurity.com - Brian Krebs",
    type: "rss",
    url: "https://krebsonsecurity.com/feed/",
  },
  {
    id: "nathanmcnulty",
    label: "nathanmcnulty.com - Nathan McNulty",
    badge: 'MVP',
    type: "rss",
    url: "https://nathanmcnulty.com/index.xml",
  },
  {
    id: "mobile-jon",
    label: "mobile-jon.com",
    badge: 'MVP',
    type: "rss",
    url: "https://mobile-jon.com/feed/",
  },
  {
    id: "bigchriscloud",
    label: "bigchriscloud.com - Chris Cavazos",
    badge: 'MVP',
    type: "rss",
    url: "https://bigchriscloud.com/feed/",
  },
  {
    id: "office365itpro",
    label: "office365itpros.com",
    type: "rss",
    url: "https://office365itpros.com/feed/",
  },
  {
    id: "dirkjan",
    label: "dirkjanm.io",
    type: "rss",
    url: "https://dirkjanm.io/feed.xml",
  },
  {
    id: "merill",
    label: "merill.net - Merrill Fernando",
    type: "rss",
    url: "http://feeds.feedburner.com/merill",
  },
  {
    id: "andykemp",
    label: "andykemp.com",
    type: "rss",
    url: "https://www.andykemp.com/feed/",
  },
  {
    id: "conditionalaccess",
    label: "conditionalaccess.uk - Lewis Berry",
    badge: 'MVP',
    type: "rss",
    url: "https://conditionalaccess.uk/blog/feed/",
  },
  {
    id: "kandji",
    label: "kandji.io",
    type: "rss",
    url: "https://www.kandji.io/blog/rss.xml",
  },
  {
    id: "allthingscloud",
    label: "allthingscloud.blog",
    type: "rss",
    url: "https://allthingscloud.blog/feed/",
  },
  {
    id: "macadminsnews",
    label: "macadmins.news",
    type: "rss",
    url: "https://macadmins.news/rss",
  },
  {
    id: "macadminmusings",
    label: "macadminmusings.com",
    type: "rss",
    url: "https://macadminmusings.com/feed.xml",
  },
  {
    id: "deploymentbunny",
    label: "deploymentbunny.com - Mikael Nyström",
    badge: 'MVP',
    type: "rss",
    url: "https://deploymentbunny.com/feed/",
  },
  {
    id: "welkasworld",
    label: "welkasworld.com - Ewelina Paczkowska",
    type: "rss",
    url: "https://www.welkasworld.com/blog-feed.xml",
  },
  {
    id: "emptygarden",
    label: "emptygarden.info - Matthew Teegarden",
    type: "rss",
    url: "https://emptygarden.info/feed/",
  },
  {
    id: "z-nerd",
    label: "z-nerd.com - Nathan Ziehnert",
    type: "rss",
    url: "https://z-nerd.com/index.xml",
  },
  {
    id: "jorgeasaur",
    label: "jorgeasaur.us - Jorge Suarez",
    badge: 'MVP',
    type: "rss",
    url: "https://www.jorgeasaur.us/rss.xml",
  },
  {
    id: "microsoftcloudblog",
    label: "The Microsoft Cloud Blog - Richard Hogan",
    type: "rss",
    url: "https://themicrosoftcloudblog.com/feed.xml",
  },

  // ── Video ─────────────────────────────────────────────────────────────────
    {
    id: "yt-intunetraining",
    label: "Intune.Training",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCfmMlhX5TW8cicxHw6ExYVA",
  },
    {
    id: "yt-macdevopsyvr",
    label: "MacDevOpsYRV",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCIZgKKNrG-ty72Bez8b2qHg",
  },
    {
    id: "yt-fleet",
    label: "FleetDM",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCZyoqZ4exJvoibmTKJrQ-dQ",
  },
    {
    id: "yt-jamf",
    label: "JAMF",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCUGhY1mOxdEA4hyEnnB1NSw",
  },
      {
    id: "yt-outofband",
    label: "Out of Band: A Microsoft Security Podcast",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCHL-s4wzp7rw7G0yHuiWUfw",
  },
    {
    id: "yt-cloudywithachanceofinsights",
    label: "Cloudy With A Chance of Insights",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCucmCxhbeXzaqZI5RmPUiPA",
  },
    {
    id: "yt-cyrusacademy",
    label: "Cyrus Academy - Microsoft",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC8TOAKuC8x7WpOc1VmbgSPw",
  },
  {
    id: "yt-savill",
    label: "John Savill Tech Training",
    badge: 'MVP',
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCpIn7ox7j7bH_OFj7tYouOQ",
  },
  {
    id: "yt-5bytes",
    label: "5 Bytes Podcast",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC5CI6Etl3fmyhcmxovhowtw",
  },
  {
    id: "yt-entrachat",
    label: "Entra.Chat Podcast",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCb9SI6Qyx82z9ZAkIk5c8UQ",
  },
  {
    id: "yt-deanellerby",
    label: "Dean Ellerby",
    badge: 'MVP',
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCAmbRekXkFXq4kdbH5KTIYw",
  },
  {
    id: "yt-getrubix",
    label: "Get Rubix",
    badge: 'MVP',
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCF6q8UjlE5AFO52ht-G_L6A",
  },
  {
    id: "yt-bearded365",
    label: "Bearded 365 Guy",
    badge: 'MVP',
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCsv09iEutfmPwHGm40og7dg",
  },
  {
    id: "yt-patchmypc",
    label: "Patch My PC",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCT9BKiLpbO1pGxXsU1-_zBg",
  },
  {
    id: "yt-travis",
    label: "Travis Roberts",
    badge: 'MVP',
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCuB24cID6NnypDWSLe4gfqA",
  },
  {
    id: "yt-viamonstra",
    label: "ViaMonstra Online Academy",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCAXqG7Om_1_3cIuI7xSgR-g",
  },
  {
    id: "yt-windowsitpro",
    label: "Windows IT Pro",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCwGH_AJb4PfDbE1jdzUpzqw",
  },
  {
    id: "yt-macadminseu",
    label: "Mac Admins EU",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCk6vrP4NESzLh0MWglD3DJQ",
  },
  {
    id: "yt-mmsmoa",
    label: "Midwest Management Summit",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCdLyCpZOXHLEU90qE3HzzNQ",
  },
  {
    id: "yt-macaduk",
    label: "MacADUK",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCZP5rDzvqsbRMwGRexzfWuA",
  },
  {
    id: "yt-workplaceninjassummit",
    label: "Workplace Ninjas Summit",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCK_cRU36_m2d68BArcSbHcg",
  },
  {
    id: "yt-cloudarchitectsnetwork",
    label: "Cloud Architects Network",
    type: "video",
    url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC2L2yLOfoP_7A6fw4QTjvtA",
  },

  // ──Official ───────────────────────────────────────────────
  {
    id: "nerdio-blog",
    label: "Nerdio Blog",
    type: "official",
    badge: "Nerdio",
    url: "https://getnerdio.com/resources/feed/",
  },
  {
    id: "recast-blog",
    label: "Recast Software Blog",
    type: "official",
    badge: "Recast Software",
    url: "https://www.recastsoftware.com/blog/feed/",
  },
  {
    id: "patchmypc-blog",
    label: "Patch My PC Blog",
    type: "official",
    badge: "Patch My PC",
    url: "https://patchmypc.com/feed",
  },
  {
    id: "microsoft365blog",
    label: "Microsoft Tech Community - M365 Blog",
    type: "official",
    badge: "Microsoft",
    url: "https://techcommunity.microsoft.com/t5/s/gxcuf89792/rss/board?board.id=microsoft_365blog",
  },
  {
    id: "officereleases",
    label: "Microsoft Office Semi-Annual Channel Release Notes",
    type: "official",
    badge: "Microsoft",
    url: "https://learn.microsoft.com/api/search/rss?search=%22Release+notes+for+Semi-Annual+Enterprise+Channel+releases+-+Office+release+notes%22&locale=en-us&%24filter=%28category+eq+%27Documentation%27%29",
  },
  {
    id: "configmgrblog",
    label: "Microsoft Tech Community - Configuration Manager Blog",
    type: "official",
    badge: "Microsoft",
    url: "https://techcommunity.microsoft.com/t5/s/gxcuf89792/rss/board?board.id=ConfigurationManagerBlog",
  },
  {
    id: "indevelopment-intune",
    label: "In Development - Microsoft Intune",
    type: "official",
    badge: "Microsoft",
    url: "https://learn.microsoft.com/api/search/rss?search=%22%2Fintune%2Fintune-service%2Ffundamentals%2Fin-development%22&locale=en-us&%24filter=%28category+eq+%27Documentation%27%29",
  },
  {
    id: "intunecustomersuccess",
    label: "Intune Customer Success",
    type: "official",
    badge: "Microsoft",
    url: "https://techcommunity.microsoft.com/t5/s/gxcuf89792/rss/board?board.id=IntuneCustomerSuccess",
  },
  {
    id: "whatsnewintune",
    label: "Whats New in Intune",
    type: "official",
    badge: "Microsoft",
    url: "https://learn.microsoft.com/api/search/rss?search=%22What%27s+new+in+microsoft+intune%22%2B%22learn+what%27s+new%22&locale=en-us&facet=&%24filter=scopes%2Fany%28t%3A+t+eq+%27Intune%27%29",
  },
  {
    id: "jamf",
    label: "JAMF Software Blog",
    type: "official",
    badge: "JAMF Software",
    url: "https://www.jamf.com/blog/rss/",
  },
  {
    id: "2pint",
    label: "2Pint Software Blog",
    type: "official",
    badge: "2Pint Software",
    url: "https://2pintsoftware.com/news/rss",
  },

  // ── Audio ─────────────────────────────────────────────────────────────────
  {
    id: "pod-runasradio",
    label: "RunAs Radio",
    type: "audio",
    url: "https://feeds.simplecast.com/cRTTfxcT",
  },
  {
    id: "pod-everydaydefender",
    label: "Everyday Defender Podcast",
    type: "audio",
    url: "https://media.rss.com/df3ndr/feed.xml",
  },
  {
    id: "pod-powershell",
    label: "PowerShell Podcast",
    type: "audio",
    url: "https://feed.podbean.com/powershellpodcast/feed.xml",
  },
  {
    id: "pod-macadmins",
    label: "MacAdmins Podcast",
    type: "audio",
    url: "https://podcast.macadmins.org/feed/",
  },
  {
    id: "pod-cloudywithachanceofinsights",
    label: "Cloudy With A Chance of Insights Podcast",
    type: "audio",
    url: "https://anchor.fm/s/fb7dd7f4/podcast/rss",
  },
];

// ── HTTP fetch with redirect + gzip support ───────────────────────────────
function fetchUrl(rawUrl, redirects = 5) {
  return new Promise((resolve, reject) => {
    if (redirects < 0) return reject(new Error("Too many redirects"));

    const parsed = new URL(rawUrl);
    const lib = parsed.protocol === "https:" ? https : http;
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: "GET",
      timeout: PER_FEED_TIMEOUT,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; EndpointFeed/2.0)",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
        "Accept-Encoding": "gzip, deflate",
      },
    };

    const req = lib.request(options, (res) => {
      if (
        [301, 302, 303, 307, 308].includes(res.statusCode) &&
        res.headers.location
      ) {
        const next = new URL(res.headers.location, rawUrl).toString();
        res.resume();
        return resolve(fetchUrl(next, redirects - 1));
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

      stream.on("data", (c) => chunks.push(c));
      stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      stream.on("error", reject);
    });

    req.on("timeout", () => {
      req.destroy();
      reject(new Error(`Timeout after ${PER_FEED_TIMEOUT}ms`));
    });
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

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(1);
});
