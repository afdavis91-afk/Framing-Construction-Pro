import {
  DualPricingRequest,
  PricingComparison,
  BatchPricingRequest,
  BatchPricingResult,
  PricingPreferences,
  LiveRetailPricing,
  BaselinePricing,
  PricingError,
  PriceQuote
} from "./types";
import { TakeoffLineItem } from "../types/construction";
import { liveRetailProvider } from "./providers/liveRetail";
import { getWasteFactor, categorizeMaterial, getCostIndex, getRegionFromState } from "./catalog";

// Main pricing orchestrator (live pricing only)
export class PricingOrchestrator {
  private requestQueue: Map<string, BatchPricingRequest> = new Map();
  private results: Map<string, BatchPricingResult> = new Map();

  async getDualPricing(
    lineItem: TakeoffLineItem,
    preferences: PricingPreferences
  ): Promise<PricingComparison> {
    const category = categorizeMaterial(lineItem.itemId, lineItem.material);
    const wasteFactorPct = getWasteFactor(category);

    const request: DualPricingRequest = {
      lineItem,
      location: preferences.defaultLocation,
      wasteFactorPct,
      urgency: "standard",
      preferredSuppliers: preferences.preferredSuppliers,
    };

    // Live pricing only
    const liveQuotes: PriceQuote[] = preferences.enableLiveRetail
      ? await liveRetailProvider.getPricing(request)
      : [];

    const liveRetail = this.processLiveRetailQuotes(liveQuotes);

    // Baseline removed: provide stub for compatibility with existing types
    const baseline: BaselinePricing = {
      rsMeansPrice: 0,
      cciAdjustedPrice: 0,
      historicalTrend: { direction: "stable", percentChange: 0, volatility: 0 },
      seasonalFactor: 1.0,
      confidence: 0,
      dataAge: 0,
      source: "estimated",
    };

    return this.createComparison(lineItem, request.location, liveRetail, baseline);
  }

  async getBatchPricing(batchRequest: BatchPricingRequest): Promise<string> {
    const requestId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    this.requestQueue.set(requestId, batchRequest);
    this.results.set(requestId, {
      requestId,
      status: "pending",
      progress: 0,
      results: [],
      errors: [],
      startedAt: new Date(),
      summary: {
        totalItems: batchRequest.lineItems.length,
        successfulItems: 0,
        failedItems: 0,
        averageConfidence: 0,
        totalEstimatedCost: {
          liveRetail: 0,
          baseline: 0,
          recommended: 0,
        },
      },
    });

    // fire and forget
    this.processBatchPricing(requestId);
    return requestId;
  }

  private async processBatchPricing(requestId: string) {
    const request = this.requestQueue.get(requestId);
    if (!request) return;

    const result = this.results.get(requestId)!;
    result.status = "processing";

    try {
      const comparisons: PricingComparison[] = [];
      const errors: PricingError[] = [];

      for (let i = 0; i < request.lineItems.length; i++) {
        try {
          const comparison = await this.getDualPricing(
            request.lineItems[i],
            request.preferences
          );
          comparisons.push(comparison);
          result.summary.successfulItems++;
        } catch (e: any) {
          errors.push({ code: "PRICING_FAILED", message: e?.message || "Unknown error", retryable: true });
          result.summary.failedItems++;
        }
        result.progress = (i + 1) / request.lineItems.length;
        this.results.set(requestId, result);
      }

      if (comparisons.length > 0) {
        result.summary.averageConfidence =
          comparisons.reduce((sum, c) => sum + c.overallConfidence, 0) / comparisons.length;

        comparisons.forEach((c) => {
          const liveTotal = c.liveRetail.bestQuote ? c.liveRetail.bestQuote.totalPrice : 0;
          result.summary.totalEstimatedCost.liveRetail += liveTotal;
          // Baseline removed
          result.summary.totalEstimatedCost.recommended += liveTotal;
        });
      }

      result.results = comparisons;
      result.errors = errors;
      result.status = "completed";
      result.completedAt = new Date();
    } catch (e: any) {
      result.status = "failed";
      result.errors.push({ code: "BATCH_FAILED", message: e?.message || "Unknown error", retryable: false });
    }

    this.results.set(requestId, result);
  }

  private processLiveRetailQuotes(quotes: PriceQuote[]): LiveRetailPricing {
    if (!quotes || quotes.length === 0) {
      return {
        quotes: [],
        bestQuote: null as any,
        averagePrice: 0,
        priceRange: { min: 0, max: 0 },
        marketAvailability: "unavailable",
        confidence: 0,
        lastUpdated: new Date(),
        supplierCoverage: 0,
      };
    }
    const prices = quotes.map((q) => q.unitPrice);
    const bestQuote = quotes.reduce((best, current) =>
      current.confidence > best.confidence ? current : best
    );
    return {
      quotes,
      bestQuote,
      averagePrice: prices.reduce((s, p) => s + p, 0) / prices.length,
      priceRange: { min: Math.min(...prices), max: Math.max(...prices) },
      marketAvailability: quotes.some((q) => q.availability === "in_stock") ? "in_stock" : "limited",
      confidence: bestQuote.confidence,
      lastUpdated: new Date(),
      supplierCoverage: quotes.length / Math.max(quotes.length, 1),
    };
  }

  private createComparison(
    lineItem: TakeoffLineItem,
    location: any,
    liveRetail: LiveRetailPricing,
    baseline: BaselinePricing
  ): PricingComparison {
    const liveRetailTotal = liveRetail.bestQuote ? liveRetail.bestQuote.totalPrice : 0;
    const baselineTotal = baseline.cciAdjustedPrice;

    // Live-only recommendation
    const preferredOption: "live_retail" = "live_retail";

    return {
      lineItemId: lineItem.itemId,
      materialSpec: lineItem.material.spec,
      quantity: lineItem.qty,
      unit: lineItem.uom,
      location,
      originalLineItem: {
        itemId: lineItem.itemId,
        material: lineItem.material,
      },
      liveRetail,
      baseline,
      delta: {
        absolute: Math.abs(liveRetailTotal - baselineTotal),
        percentage: baselineTotal > 0 ? (Math.abs(liveRetailTotal - baselineTotal) / baselineTotal) * 100 : 0,
        direction:
          Math.abs(liveRetailTotal - baselineTotal) < 0.01
            ? "equal"
            : liveRetailTotal > baselineTotal
            ? "live_higher"
            : "baseline_higher",
      },
      recommendation: {
        preferredOption,
        reasoning: ["Live retail pricing only configuration"],
        riskFactors: [],
        alternativeActions: [],
      },
      overallConfidence: liveRetail.confidence,
      timestamp: new Date(),
    };
  }

  async validateLocation(city: string, state: string): Promise<boolean> {
    const costIndex = getCostIndex(state, city);
    const region = getRegionFromState(state);
    return costIndex > 0 && region !== null;
  }

  getDefaultPreferences(): PricingPreferences {
    return {
      defaultLocation: { city: "Denver", state: "CO", costIndex: 1.12, region: "west" },
      preferredSuppliers: [],
      maxPriceAge: 24,
      confidenceThreshold: 0.7,
      enableLiveRetail: true,
      enableBaseline: false,
      wasteFactorOverrides: {},
      budgetBuffer: 10,
    };
  }

  clearAllCaches(): void {
    liveRetailProvider.clearCache();
  }
}

export const pricingOrchestrator = new PricingOrchestrator();
export { categorizeMaterial };
export * from "./SpecKey";
export * from "./Uom";
export * from "./PriceQuote";
export * from "./RegionIndex";
export * from "./Landed";
export * from "./Selector";
export * from "./Blend";
export * from "./Ledger";
export * from "./ProviderRunner";
