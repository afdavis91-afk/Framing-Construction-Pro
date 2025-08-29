import { Qty } from "./Uom";
import { PriceQuote } from "./PriceQuote";
import { regionalize } from "./RegionIndex";
import { landedUnitPrice } from "./Landed";
import { selectPrice, SelectorOptions } from "./Selector";
import { createLedgerEntry, LedgerEntry } from "./Ledger";
import { pricingOrchestrator } from "./index";
import { TakeoffLineItem } from "../types/construction";
import { SpecKey, toStableKey } from "./SpecKey";

export interface PricingRequest {
  specKey: SpecKey;
  qty: Qty;
  options: {
    useRegionalIndex: boolean;
    useLanded: boolean;
    blendCatalogLive: number; // kept for compat, unused
    requireInStock: boolean;
    maxQuoteAgeDays: number;
    minAccept: number;
    priceAsOf?: string;
    currency: "USD";
    fxRate?: number;
    preferVendors?: string[];
  };
  projectZip?: string;
}

export interface PricingResult {
  unitPrice: number;
  score: number;
  p25: number;
  p75: number;
  quotes: PriceQuote[];
  selectionBasis: "LIVE";
  specKeyStable: string;
  ledger: LedgerEntry[];
}

export class ProviderRunner {
  private ledger: LedgerEntry[] = [];

  async getBestQuotes(request: PricingRequest): Promise<PricingResult> {
    const specKeyStable = toStableKey(request.specKey);
    this.ledger = [];

    this.addLedgerEntry("ASSUMPTION", specKeyStable, "Pricing request initiated", {
      specKey: request.specKey,
      qty: request.qty,
      options: request.options,
      projectZip: request.projectZip,
    });

    try {
      const lineItem = this.specKeyToLineItem(request.specKey, request.qty);
      // Pull live pricing preferences (including location) from settings store
      let preferences = pricingOrchestrator.getDefaultPreferences();
      try {
        const { useDualPricingStore } = require("../state/dualPricingStore");
        const storePrefs = useDualPricingStore.getState().preferences;
        if (storePrefs && storePrefs.defaultLocation) {
          // Ensure region and costIndex are present
          const { getRegionFromState, getCostIndex } = require("../pricing/catalog");
          const city = storePrefs.defaultLocation.city;
          const state = storePrefs.defaultLocation.state;
          const region = storePrefs.defaultLocation.region || getRegionFromState(state);
          const costIndex = typeof storePrefs.defaultLocation.costIndex === "number" && storePrefs.defaultLocation.costIndex > 0
            ? storePrefs.defaultLocation.costIndex
            : getCostIndex(city, state);
          preferences = {
            ...storePrefs,
            defaultLocation: { city, state, costIndex, region }
          };
        }
      } catch {}

      const comparison = await pricingOrchestrator.getDualPricing(lineItem, preferences);

      const liveQuotes: PriceQuote[] = [];
      if (comparison.liveRetail && comparison.liveRetail.quotes) {
        comparison.liveRetail.quotes.forEach((quote) => {
          liveQuotes.push({
            vendor: quote.supplierName,
            currency: "USD",
            unitPrice: quote.unitPrice,
            priceAsOf: quote.validUntil.toISOString(),
            fetchedAt: new Date().toISOString(),
            stock:
              quote.availability === "in_stock"
                ? "IN_STOCK"
                : quote.availability === "limited"
                ? "LIMITED"
                : "BACKORDER",
            location: quote.metadata?.location,
            minQty: quote.metadata?.minimumOrder,
            parsingScore: quote.confidence,
            vendorReliability: quote.metadata?.reliability ?? 0.7,
            metadata: {
              scrapedUrl: quote.metadata?.scrapedUrl,
              matchedVia: quote.metadata?.matchedVia,
              packSize: quote.metadata?.packSize,
              stale: quote.metadata?.stale,
            },
            sourceLocator: (quote.metadata?.scrapedUrl as string) || quote.supplierId,
          });
        });
      }

      // Regional index
      if (request.options.useRegionalIndex && request.specKey.region) {
        this.addLedgerEntry("ASSUMPTION", specKeyStable, "Regional index applied", {
          region: request.specKey.region,
          marketIndex: regionalize(1, request.specKey.region),
        });
        liveQuotes.forEach((q) => {
          q.unitPrice = regionalize(q.unitPrice, request.specKey.region!);
        });
      }

      // Landed cost
      if (request.options.useLanded && request.projectZip) {
        this.addLedgerEntry("ASSUMPTION", specKeyStable, "Landed cost calculation enabled", {
          projectZip: request.projectZip,
        });
        liveQuotes.forEach((q) => {
          q.unitPrice = landedUnitPrice(q, request.qty, request.projectZip!);
        });
      }

      // FX
      if (request.options.fxRate && request.options.fxRate !== 1.0) {
        this.addLedgerEntry("ASSUMPTION", specKeyStable, "Currency conversion applied", {
          fxRate: request.options.fxRate,
          fromCurrency: "USD",
          toCurrency: request.options.currency,
        });
        liveQuotes.forEach((q) => {
          q.unitPrice *= request.options.fxRate!;
        });
      }

      const deduplicated = this.deduplicateQuotes(liveQuotes);
      this.addLedgerEntry("INFERENCE", specKeyStable, "Quote deduplication completed", {
        originalCount: liveQuotes.length,
        deduplicatedCount: deduplicated.length,
        removedCount: liveQuotes.length - deduplicated.length,
      });

      const selectorOptions: SelectorOptions = {
        maxQuoteAgeDays: request.options.maxQuoteAgeDays,
        minAccept: request.options.minAccept,
        preferVendors: request.options.preferVendors,
        requireInStock: request.options.requireInStock,
      };

      if (deduplicated.length === 0) throw new Error("No valid pricing data available");

      const prices = deduplicated.map((q) => q.unitPrice);
      const selected = selectPrice(prices, deduplicated, selectorOptions);

      this.addLedgerEntry("INFERENCE", specKeyStable, "Live pricing selection completed", {
        quotesCount: deduplicated.length,
        selectedPrice: selected.unitPrice,
        confidence: selected.score,
        p25: selected.p25,
        p75: selected.p75,
      });

      const finalResult: PricingResult = {
        unitPrice: selected.unitPrice,
        score: selected.score,
        p25: selected.p25,
        p75: selected.p75,
        quotes: selected.used,
        selectionBasis: "LIVE",
        specKeyStable,
        ledger: [...this.ledger],
      };

      this.addLedgerEntry("DECISION", specKeyStable, "Live pricing selected", {
        reason: "Live quotes available and preferred",
        selectedPrice: selected.unitPrice,
        confidence: selected.score,
      });

      return finalResult;
    } catch (error) {
      this.addLedgerEntry("DECISION", specKeyStable, "Pricing failed", {
        error: error instanceof Error ? error.message : "Unknown error",
      });
      throw error;
    }
  }

  private addLedgerEntry(
    type: "ASSUMPTION" | "INFERENCE" | "DECISION",
    specKeyStable: string,
    message: string,
    data?: Record<string, any>
  ) {
    const entry = createLedgerEntry(type, specKeyStable, message, data);
    this.ledger.push(entry);
  }

  private deduplicateQuotes(quotes: PriceQuote[]): PriceQuote[] {
    const seen = new Set<string>();
    return quotes.filter((q) => {
      const key = `${q.sourceLocator}_${q.priceAsOf}_${Math.round(q.unitPrice * 100)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private specKeyToLineItem(specKey: SpecKey, qty: Qty): TakeoffLineItem {
    return {
      itemId: toStableKey(specKey),
      material: {
        spec: `${specKey.profile || ""} ${specKey.species || ""} ${specKey.grade || ""}`.trim(),
        grade: specKey.grade || "STD",
        size: specKey.profile,
        species: specKey.species,
        treatment: specKey.coating,
      },
      qty: qty.value,
      uom: qty.uom as any,
      context: {
        scope: `${specKey.profile || ""} ${specKey.species || ""}`.trim(),
        wallType: "unknown",
        level: "unknown",
        sheetRef: "unknown",
        viewRef: "unknown",
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [],
      confidence: 0.9,
      evidenceRefs: [],
    };
  }
}

export const providerRunner = new ProviderRunner();
