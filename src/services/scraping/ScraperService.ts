import AsyncStorage from "@react-native-async-storage/async-storage";

export type ScrapeResult = {
  unitPrice: number;
  url: string;
  vendor: string;
  confidence: number;
  source: "scrape" | "api";
};

export type Retailer = {
  name: string;
  id: string;
  searchUrl: (q: string, zip?: string) => string;
  priceRegexes: RegExp[];
  resultLinkSelector?: RegExp;
};

const RETAILERS: Retailer[] = [
  {
    name: "Home Depot",
    id: "home_depot",
    searchUrl: (q) => `https://www.homedepot.com/s/${encodeURIComponent(q)}`,
    priceRegexes: [/(?:\$|USD\s*)(\d{1,4}(?:[.,]\d{2})?)/i],
  },
  {
    name: "Lowe's",
    id: "lowes",
    searchUrl: (q) => `https://www.lowes.com/search?searchTerm=${encodeURIComponent(q)}`,
    priceRegexes: [/(?:\$|USD\s*)(\d{1,4}(?:[.,]\d{2})?)/i],
  },
  {
    name: "Menards",
    id: "menards",
    searchUrl: (q) => `https://www.menards.com/main/search.html?search=${encodeURIComponent(q)}`,
    priceRegexes: [/(?:\$|USD\s*)(\d{1,4}(?:[.,]\d{2})?)/i],
  },
];

const TTL_HOURS = Number(process.env.EXPO_PUBLIC_SCRAPE_TTL_HOURS || 4);
const TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_SCRAPE_TIMEOUT_MS || 12000);

function cacheKey(retailerId: string, query: string, zip?: string) {
  return `scrape:${retailerId}:${zip || ""}:${query.toLowerCase()}`;
}

async function getCached(retailerId: string, query: string, zip?: string): Promise<ScrapeResult | null> {
  try {
    const key = cacheKey(retailerId, query, zip);
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.savedAt > TTL_HOURS * 3600 * 1000) {
      await AsyncStorage.removeItem(key);
      return null;
    }
    return parsed.data as ScrapeResult;
  } catch {
    return null;
  }
}

async function setCached(retailerId: string, query: string, data: ScrapeResult, zip?: string) {
  const key = cacheKey(retailerId, query, zip);
  await AsyncStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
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
    const html = await res.text();
    return html;
  } finally {
    clearTimeout(id);
  }
}

function parsePrice(html: string, patterns: RegExp[]): number | null {
  // Try a few times to avoid false positives (like per thousand)
  for (const re of patterns) {
    const m = re.exec(html);
    if (m && m[1]) {
      const num = parseFloat(m[1].replace(/,/g, ""));
      if (Number.isFinite(num)) return num;
    }
  }
  return null;
}

export class ScraperService {
  static async getPriceForQuery(query: string, vendorHint?: string, zip?: string): Promise<ScrapeResult | null> {
    // Try retailer matching hint first
    const ordered = vendorHint
      ? [...RETAILERS.filter((r) => r.name.toLowerCase().includes(vendorHint.toLowerCase())), ...RETAILERS]
      : RETAILERS;

    for (const r of ordered) {
      const cached = await getCached(r.id, query, zip);
      if (cached) return cached;

      try {
        const url = r.searchUrl(query, zip);
        const html = await fetchWithTimeout(url);
        const price = parsePrice(html, r.priceRegexes);
        if (price != null && price > 0) {
          const result: ScrapeResult = { unitPrice: price, url, vendor: r.name, confidence: 0.6, source: "scrape" };
          await setCached(r.id, query, result, zip);
          return result;
        }
      } catch {
        // Try next retailer
      }
    }

    return null;
  }
}
