import { 
  DualPricingRequest, 
  PricingComparison, 
  BatchPricingRequest, 
  BatchPricingResult,
  PricingPreferences,
  LiveRetailPricing,
  BaselinePricing,
  PricingRecommendation,
  PricingError,
  PriceQuote
} from "./types";
import { TakeoffLineItem } from "../types/construction";
import { liveRetailProvider } from "./providers/liveRetail";
import { rsMeansProvider } from "./providers/rsmeans";
import { getWasteFactor, categorizeMaterial, getCostIndex, getRegionFromState } from "./catalog";

// Main pricing orchestrator - coordinates dual pricing system
export class PricingOrchestrator {
  private requestQueue: Map<string, BatchPricingRequest> = new Map();
  private results: Map<string, BatchPricingResult> = new Map();
  
  // Get dual pricing comparison for a single line item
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
      preferredSuppliers: preferences.preferredSuppliers
    };
    
    try {
      // Get pricing from both providers in parallel
      const [liveQuotes, baselineQuotes] = await Promise.allSettled([
        preferences.enableLiveRetail ? liveRetailProvider.getPricing(request) : Promise.resolve([]),
        preferences.enableBaseline ? rsMeansProvider.getPricing(request) : Promise.resolve([])
      ]);
      
      // Process live retail results
      const liveRetailPricing = this.processLiveRetailQuotes(
        liveQuotes.status === "fulfilled" ? liveQuotes.value : []
      );
      
      // Process baseline results  
      const baselinePricing = await this.processBaselineQuotes(
        baselineQuotes.status === "fulfilled" ? baselineQuotes.value : [],
        request
      );
      
      // Create comparison
      const comparison = this.createComparison(
        lineItem,
        request.location,
        liveRetailPricing,
        baselinePricing
      );
      
      return comparison;
      
    } catch (error) {
      console.error("Pricing error:", error);
      throw new Error(`Failed to get dual pricing: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }
  
  // Batch pricing for multiple line items
  async getBatchPricing(batchRequest: BatchPricingRequest): Promise<string> {
    const requestId = this.generateRequestId();
    
    // Initialize batch result
    const batchResult: BatchPricingResult = {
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
          recommended: 0
        }
      }
    };
    
    this.requestQueue.set(requestId, batchRequest);
    this.results.set(requestId, batchResult);
    
    // Process batch asynchronously
    this.processBatchAsync(requestId, batchRequest, batchResult);
    
    return requestId;
  }
  
  // Get batch pricing status and results
  getBatchResult(requestId: string): BatchPricingResult | null {
    return this.results.get(requestId) || null;
  }
  
  // Process batch pricing asynchronously
  private async processBatchAsync(
    _requestId: string,
    batchRequest: BatchPricingRequest,
    batchResult: BatchPricingResult
  ): Promise<void> {
    
    batchResult.status = "processing";
    
    const totalItems = batchRequest.lineItems.length;
    let processedItems = 0;
    
    // Process items in chunks to avoid overwhelming APIs
    const chunkSize = 5;
    const chunks = this.chunkArray(batchRequest.lineItems, chunkSize);
    
    for (const chunk of chunks) {
      const chunkPromises = chunk.map(async (lineItem) => {
        try {
          const comparison = await this.getDualPricing(lineItem, batchRequest.preferences);
          batchResult.results.push(comparison);
          batchResult.summary.successfulItems++;
          
          // Update cost totals
          batchResult.summary.totalEstimatedCost.liveRetail += comparison.liveRetail.bestQuote.totalPrice;
          batchResult.summary.totalEstimatedCost.baseline += comparison.baseline.cciAdjustedPrice;
          
          const recommendedPrice = comparison.recommendation.preferredOption === "live_retail" 
            ? comparison.liveRetail.bestQuote.totalPrice
            : comparison.baseline.cciAdjustedPrice;
          batchResult.summary.totalEstimatedCost.recommended += recommendedPrice;
          
        } catch (error) {
          const pricingError: PricingError = {
            code: "NETWORK_ERROR",
            message: error instanceof Error ? error.message : "Unknown error",
            retryable: true,
            details: { lineItemId: lineItem.itemId }
          };
          
          batchResult.errors.push(pricingError);
          batchResult.summary.failedItems++;
        }
        
        processedItems++;
        batchResult.progress = processedItems / totalItems;
      });
      
      await Promise.allSettled(chunkPromises);
      
      // Small delay between chunks to be respectful to APIs
      if (chunks.indexOf(chunk) < chunks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    
    // Calculate average confidence
    if (batchResult.results.length > 0) {
      batchResult.summary.averageConfidence = 
        batchResult.results.reduce((sum, result) => sum + result.overallConfidence, 0) / 
        batchResult.results.length;
    }
    
    batchResult.status = "completed";
    batchResult.completedAt = new Date();
  }
  
  private processLiveRetailQuotes(quotes: PriceQuote[]): LiveRetailPricing {
    if (quotes.length === 0) {
      return {
        quotes: [],
        bestQuote: this.createEmptyQuote(),
        averagePrice: 0,
        priceRange: { min: 0, max: 0 },
        marketAvailability: "unavailable",
        confidence: 0,
        lastUpdated: new Date(),
        supplierCoverage: 0
      };
    }
    
    // Find best quote (lowest total price with good availability)
    const availableQuotes = quotes.filter(q => 
      q.availability === "in_stock" || q.availability === "limited"
    );
    
    const bestQuote = availableQuotes.length > 0 
      ? availableQuotes.reduce((best, current) => 
          current.totalPrice < best.totalPrice ? current : best
        )
      : quotes.reduce((best, current) => 
          current.totalPrice < best.totalPrice ? current : best
        );
    
    // Calculate metrics
    const prices = quotes.map(q => q.totalPrice);
    const averagePrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
    const priceRange = {
      min: Math.min(...prices),
      max: Math.max(...prices)
    };
    
    // Determine market availability
    const inStockCount = quotes.filter(q => q.availability === "in_stock").length;
    const limitedCount = quotes.filter(q => q.availability === "limited").length;
    
    let marketAvailability: "in_stock" | "limited" | "special_order" | "unavailable";
    if (inStockCount > 0) marketAvailability = "in_stock";
    else if (limitedCount > 0) marketAvailability = "limited";
    else if (quotes.length > 0) marketAvailability = "special_order";
    else marketAvailability = "unavailable";
    
    // Calculate overall confidence
    const confidence = quotes.reduce((sum, quote) => sum + quote.confidence, 0) / quotes.length;
    
    return {
      quotes,
      bestQuote,
      averagePrice,
      priceRange,
      marketAvailability,
      confidence,
      lastUpdated: new Date(),
      supplierCoverage: quotes.length / 3 // Assuming 3 target suppliers per region
    };
  }
  
  private async processBaselineQuotes(quotes: PriceQuote[], request: DualPricingRequest): Promise<BaselinePricing> {
    if (quotes.length === 0) {
      // Fallback baseline pricing
      const category = categorizeMaterial(request.lineItem.itemId, request.lineItem.material);
      const trends = rsMeansProvider.getMarketTrends(category);
      
      return {
        rsMeansPrice: 1.0,
        cciAdjustedPrice: 1.0 * request.location.costIndex,
        historicalTrend: trends,
        seasonalFactor: 1.0,
        confidence: 0.5,
        dataAge: 30,
        source: "estimated"
      };
    }
    
    const quote = quotes[0]; // Baseline provider returns single quote
    const metadata = quote.metadata as any;
    
    return {
      rsMeansPrice: metadata?.rsMeansPrice || quote.unitPrice,
      cciAdjustedPrice: quote.totalPrice,
      historicalTrend: metadata?.historicalTrend || { direction: "stable", percentChange: 0, volatility: 0.1 },
      seasonalFactor: metadata?.seasonalFactor || 1.0,
      confidence: quote.confidence,
      dataAge: metadata?.dataAge || 30,
      source: "historical"
    };
  }
  
  private createComparison(
    lineItem: TakeoffLineItem,
    location: any,
    liveRetail: LiveRetailPricing,
    baseline: BaselinePricing
  ): PricingComparison {
    
    // Calculate delta
    const livePrice = liveRetail.bestQuote.totalPrice || 0;
    const baselinePrice = baseline.cciAdjustedPrice || 0;
    
    const delta = {
      absolute: Math.abs(livePrice - baselinePrice),
      percentage: baselinePrice > 0 ? ((livePrice - baselinePrice) / baselinePrice) * 100 : 0,
      direction: livePrice > baselinePrice ? "live_higher" : 
                 livePrice < baselinePrice ? "baseline_higher" : "equal"
    } as const;
    
    // Generate recommendation
    const recommendation = this.generateRecommendation(liveRetail, baseline, delta);
    
    // Calculate overall confidence
    const overallConfidence = (liveRetail.confidence + baseline.confidence) / 2;

    const category = categorizeMaterial(lineItem.itemId, lineItem.material);
    
    return {
      lineItemId: lineItem.itemId,
      materialSpec: lineItem.material.spec,
      quantity: lineItem.qty,
      unit: lineItem.uom,
      location,
      originalLineItem: {
        itemId: lineItem.itemId,
        material: {
          spec: lineItem.material.spec,
          grade: lineItem.material.grade,
          size: lineItem.material.size,
          species: lineItem.material.species,
          treatment: lineItem.material.treatment,
        },
        category,
      },
      liveRetail,
      baseline,
      delta,
      recommendation,
      overallConfidence,
      timestamp: new Date()
    };
  }
  
  private generateRecommendation(
    liveRetail: LiveRetailPricing,
    baseline: BaselinePricing,
    delta: any
  ): PricingRecommendation {
    
    const reasoning: string[] = [];
    const riskFactors: string[] = [];
    const alternativeActions: string[] = [];
    
    let preferredOption: "live_retail" | "baseline" | "mixed" = "mixed";
    
    // Decision logic
    if (liveRetail.confidence > 0.8 && liveRetail.marketAvailability === "in_stock") {
      if (delta.direction === "baseline_higher" || Math.abs(delta.percentage) < 10) {
        preferredOption = "live_retail";
        reasoning.push("Live retail pricing available with good confidence and availability");
        if (delta.direction === "baseline_higher") {
          reasoning.push(`Live retail is ${Math.abs(delta.percentage).toFixed(1)}% lower than baseline`);
        }
      }
    }
    
    if (baseline.confidence > 0.85 && baseline.dataAge < 30) {
      if (delta.direction === "live_higher" && Math.abs(delta.percentage) > 15) {
        preferredOption = "baseline";
        reasoning.push("Baseline pricing significantly lower with high confidence");
        reasoning.push(`Baseline is ${Math.abs(delta.percentage).toFixed(1)}% lower than live retail`);
      }
    }
    
    // Risk factors
    if (liveRetail.supplierCoverage < 0.5) {
      riskFactors.push("Limited supplier coverage for live pricing");
    }
    
    if (baseline.historicalTrend.volatility > 0.3) {
      riskFactors.push("High price volatility in this material category");
    }
    
    if (liveRetail.marketAvailability === "special_order") {
      riskFactors.push("Material requires special order - extended lead times");
    }
    
    // Alternative actions
    if (Math.abs(delta.percentage) > 20) {
      alternativeActions.push("Consider bulk purchasing to negotiate better pricing");
    }
    
    if (liveRetail.marketAvailability !== "in_stock") {
      alternativeActions.push("Check alternative suppliers or substitute materials");
    }
    
    if (baseline.historicalTrend.direction === "up" && baseline.historicalTrend.percentChange > 10) {
      alternativeActions.push("Consider accelerating purchase due to rising price trend");
    }
    
    return {
      preferredOption,
      reasoning,
      riskFactors,
      alternativeActions
    };
  }
  
  private createEmptyQuote(): PriceQuote {
    return {
      supplierId: "none",
      supplierName: "No Supplier",
      materialSpec: "",
      quantity: 0,
      unit: "EA",
      unitPrice: 0,
      totalPrice: 0,
      availability: "unavailable",
      leadTime: 0,
      validUntil: new Date(),
      confidence: 0,
      source: "estimated",
      metadata: {}
    };
  }
  
  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }
  
  private generateRequestId(): string {
    return `pricing_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
  }
  
  // Utility methods
  async validateLocation(city: string, state: string): Promise<boolean> {
    const costIndex = getCostIndex(city, state);
    const region = getRegionFromState(state);
    return costIndex > 0 && region !== null;
  }
  
  getDefaultPreferences(): PricingPreferences {
    return {
      defaultLocation: {
        city: "Denver",
        state: "CO",
        costIndex: 1.12,
        region: "west"
      },
      preferredSuppliers: [],
      maxPriceAge: 24, // hours
      confidenceThreshold: 0.7,
      enableLiveRetail: true,
      enableBaseline: true,
      wasteFactorOverrides: {},
      budgetBuffer: 10 // 10% buffer
    };
  }
  
  // Clear all caches
  clearAllCaches(): void {
    liveRetailProvider.clearCache();
    rsMeansProvider.clearCache();
  }
}

// Export singleton instance
export const pricingOrchestrator = new PricingOrchestrator();

// Export utility functions
export { 
  categorizeMaterial, 
  normalizeMaterial, 
  getWasteFactor, 
  getCostIndex, 
  getRegionFromState 
} from "./catalog";

export { liveRetailProvider } from "./providers/liveRetail";
export { rsMeansProvider } from "./providers/rsmeans";
export * from "./types";