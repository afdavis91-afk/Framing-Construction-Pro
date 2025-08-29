import AsyncStorage from "@react-native-async-storage/async-storage";

export type ScrapeResult = {
  unitPrice: number;
  url: string;
  vendor: string;
  confidence: number;
  source: "scrape" | "api";
  stale?: boolean;
  packSize?: number;
  matchedVia?: "jsonld" | "meta" | "regex";
};

export type RetailerAdapter = {
  id: string;
  name: string;
  buildSearchUrl: (query: string, zip?: string) => string;
  extractFirstResultUrl: (html: string) => string | null;
  extractPriceFromDetail: (html: string) => { price: number | null; packSize?: number; matchedVia?: ScrapeResult["matchedVia"]; };
};

const TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_SCRAPE_TIMEOUT_MS || 15000);
const TTL_HOURS = Number(process.env.EXPO_PUBLIC_SCRAPE_TTL_HOURS || 4);

function cacheKey(retailerId: string, query: string, zip?: string) {
  return `scrape:${retailerId}:${(zip || "").toLowerCase()}:${query.toLowerCase()}`;
}

async function fetchWithTimeout(url: string): Promise<string> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: controller.signal,
    } as any);
    return await res.text();
  } finally {
    clearTimeout(id);
  }
}

function extractJsonLdPrice(html: string): { price: number | null } {
  try {
    const blocks = html.match(/<script[^>]*type=["']application\/(?:ld\+json)["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const block of blocks) {
      const m = block.replace(/<script[^>]*>/i, "").replace(/<\/script>/i, "");
      // avoid JSON.parse issues, do a lenient price search first
      const priceMatch = m.match(/"price"\s*:\s*"?(\d{1,5}(?:\.\d{1,2})?)"?/i);
      if (priceMatch) {
        const n = parseFloat(priceMatch[1]);
        if (Number.isFinite(n)) return { price: n };
      }
    }
  } catch {}
  return { price: null };
}

function extractMetaPrice(html: string): { price: number | null } {
  const meta = html.match(/itemprop=["']price["'][^>]*content=["'](\d{1,5}(?:\.\d{1,2})?)["']/i);
  if (meta) {
    const n = parseFloat(meta[1]);
    if (Number.isFinite(n)) return { price: n };
  }
  return { price: null };
}

function extractRegexPrice(html: string): { price: number | null } {
  const re = /(\$|USD\s*)(\d{1,4}(?:[.,]\d{2})?)(?!\s*\/\s*1000)/i; // avoid per-thousand
  const m = re.exec(html);
  if (m) {
    const n = parseFloat(m[2].replace(/,/g, ""));
    if (Number.isFinite(n)) return { price: n };
  }
  return { price: null };
}

function extractPackSize(text: string): number | undefined {
  const m = text.match(/(\d{1,3})\s*[-\s]*pack|\((\d{1,3})\s*pack\)/i);
  const n = m ? parseInt(m[1] || m[2], 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// Retailer adapters (simple regex heuristics)
const HomeDepot: RetailerAdapter = {
  id: "home_depot",
  name: "Home Depot",
  buildSearchUrl: (q) => `https://www.homedepot.com/s/${encodeURIComponent(q)}`,
  extractFirstResultUrl: (html) => {
    const m = html.match(/href=\"(\/p\/[^"]+)\"/i);
    return m ? `https://www.homedepot.com${m[1]}` : null;
  },
  extractPriceFromDetail: (html) => {
    let matchedVia: ScrapeResult["matchedVia"] | undefined;
    let p = extractJsonLdPrice(html).price; if (p != null) matchedVia = "jsonld";
    if (p == null) { const m = extractMetaPrice(html).price; if (m != null) { p = m; matchedVia = "meta"; } }
    if (p == null) { const r = extractRegexPrice(html).price; if (r != null) { p = r; matchedVia = "regex"; } }
    const pack = extractPackSize(html);
    return { price: p, packSize: pack, matchedVia };
  }
};

const Lowes: RetailerAdapter = {
  id: "lowes",
  name: "Lowe's",
  buildSearchUrl: (q) => `https://www.lowes.com/search?searchTerm=${encodeURIComponent(q)}`,
  extractFirstResultUrl: (html) => {
    const m = html.match(/href=\"(\/pd\/[^"]+)\"/i);
    return m ? `https://www.lowes.com${m[1]}` : null;
  },
  extractPriceFromDetail: (html) => {
    let matchedVia: ScrapeResult["matchedVia"] | undefined;
    let p = extractJsonLdPrice(html).price; if (p != null) matchedVia = "jsonld";
    if (p == null) { const m = extractMetaPrice(html).price; if (m != null) { p = m; matchedVia = "meta"; } }
    if (p == null) { const r = extractRegexPrice(html).price; if (r != null) { p = r; matchedVia = "regex"; } }
    const pack = extractPackSize(html);
    return { price: p, packSize: pack, matchedVia };
  }
};

const Menards: RetailerAdapter = {
  id: "menards",
  name: "Menards",
  buildSearchUrl: (q) => `https://www.menards.com/main/search.html?search=${encodeURIComponent(q)}`,
  extractFirstResultUrl: (html) => {
    const m = html.match(/href=\"(\/[^"]*\/p-\d+\.htm)\"/i);
    return m ? `https://www.menards.com${m[1]}` : null;
  },
  extractPriceFromDetail: (html) => {
    let matchedVia: ScrapeResult["matchedVia"] | undefined;
    let p = extractJsonLdPrice(html).price; if (p != null) matchedVia = "jsonld";
    if (p == null) { const r = extractRegexPrice(html).price; if (r != null) { p = r; matchedVia = "regex"; } }
    const pack = extractPackSize(html);
    return { price: p, packSize: pack, matchedVia };
  }
};

const DunnLumber: RetailerAdapter = {
  id: "dunn_lumber",
  name: "Dunn Lumber",
  buildSearchUrl: (q) => `https://www.dunnlumber.com/catalogsearch/result/?q=${encodeURIComponent(q)}`,
  extractFirstResultUrl: (html) => {
    const m = html.match(/href=\"(\/[^\"]*(?:product|catalog)[^\"]*)\"/i);
    return m ? `https://www.dunnlumber.com${m[1]}` : null;
  },
  extractPriceFromDetail: (html) => {
    let matchedVia: ScrapeResult["matchedVia"] | undefined;
    let p = extractJsonLdPrice(html).price; if (p != null) matchedVia = "jsonld";
    if (p == null) { const m = extractMetaPrice(html).price; if (m != null) { p = m; matchedVia = "meta"; } }
    if (p == null) { const r = extractRegexPrice(html).price; if (r != null) { p = r; matchedVia = "regex"; } }
    const pack = extractPackSize(html);
    return { price: p, packSize: pack, matchedVia };
  }
};

const ChinookLumber: RetailerAdapter = {
  id: "chinook_lumber",
  name: "Chinook Lumber",
  buildSearchUrl: (q) => `https://www.chinooklumber.com/catalogsearch/result/?q=${encodeURIComponent(q)}`,
  extractFirstResultUrl: (html) => {
    const m = html.match(/href=\"(\/[^\"]*(?:product|catalog)[^\"]*)\"/i);
    return m ? `https://www.chinooklumber.com${m[1]}` : null;
  },
  extractPriceFromDetail: (html) => {
    let matchedVia: ScrapeResult["matchedVia"] | undefined;
    // Prefer JSON-LD
    let p = extractJsonLdPrice(html).price; if (p != null) matchedVia = "jsonld";
    // Meta fallback
    if (p == null) { const m = extractMetaPrice(html).price; if (m != null) { p = m; matchedVia = "meta"; } }
    // Regex fallback with cents normalization support
    if (p == null) {
      // Try standard $xx.xx first
      const dec = html.match(/\$\s*(\d{1,5}\.\d{2})/);
      if (dec) {
        const n = parseFloat(dec[1]);
        if (Number.isFinite(n)) { p = n; matchedVia = "regex"; }
      }
    }
    if (p == null) {
      // Handle integer cents like $477 => 4.77, $1035 => 10.35
      const cents = html.match(/\$\s*(\d{3,5})(?!\.)/);
      if (cents) {
        const raw = parseInt(cents[1], 10);
        if (Number.isFinite(raw) && raw >= 100 && raw <= 100000) {
          p = raw / 100;
          matchedVia = "regex";
        }
      }
    }
    if (p == null) { const r = extractRegexPrice(html).price; if (r != null) { p = r; matchedVia = "regex"; } }
    const pack = extractPackSize(html);
    return { price: p, packSize: pack, matchedVia };
  }
};

const ADAPTERS: RetailerAdapter[] = [HomeDepot, Lowes, Menards, DunnLumber, ChinookLumber];

async function getCached(retailerId: string, query: string, zip?: string): Promise<ScrapeResult | null> {
  try {
    const key = cacheKey(retailerId, query, zip);
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const stale = (Date.now() - parsed.savedAt) > TTL_HOURS * 3600 * 1000;
    if (stale) return null;
    return parsed.data as ScrapeResult;
  } catch { return null; }
}

async function setCached(retailerId: string, query: string, data: ScrapeResult, zip?: string) {
  const key = cacheKey(retailerId, query, zip);
  await AsyncStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
}

export class ScraperService {
  static async getPriceForQuery(query: string, vendorHint?: string, zip?: string): Promise<ScrapeResult | null> {
    const ordered = vendorHint
      ? [...ADAPTERS.filter(a => a.name.toLowerCase().includes(vendorHint.toLowerCase())), ...ADAPTERS]
      : ADAPTERS;

    for (const a of ordered) {
      const cached = await getCached(a.id, query, zip);
      if (cached) return { ...cached, stale: false };

      try {
        const searchUrl = a.buildSearchUrl(query, zip);
        const searchHtml = await fetchWithTimeout(searchUrl);
        const detailUrl = a.extractFirstResultUrl(searchHtml) || searchUrl; // fallback: use search page
        const detailHtml = detailUrl === searchUrl ? searchHtml : await fetchWithTimeout(detailUrl);
        const { price, packSize, matchedVia } = a.extractPriceFromDetail(detailHtml);
        if (price != null && price > 0) {
          const unitPrice = packSize && packSize > 1 ? price / packSize : price;
          const confidenceBase = matchedVia === "jsonld" ? 0.85 : matchedVia === "meta" ? 0.75 : 0.65;
          const result: ScrapeResult = {
            unitPrice,
            url: detailUrl,
            vendor: a.name,
            confidence: confidenceBase,
            source: "scrape",
            packSize,
            matchedVia,
          };
          await setCached(a.id, query, result, zip);
          return result;
        }
      } catch {
        // try next adapter
      }
    }

    return null;
  }

  static async clearCache(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const toRemove = keys.filter(k => k.startsWith("scrape:"));
      if (toRemove.length > 0) await AsyncStorage.multiRemove(toRemove);
    } catch {}
  }
}
