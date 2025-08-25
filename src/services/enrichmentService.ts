import {
  TakeoffLineItem,
  ProjectDocument,
  EnrichmentContext,
  SpecCandidate,
  ScheduleCandidate,
  CalloutResolution,
  TakeoffFlag,
} from "../types/construction";

export interface EnrichmentModule {
  name: string;
  process(
    lineItems: TakeoffLineItem[],
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<EnrichmentResult>;
}

export interface EnrichmentResult {
  enrichedLineItems: TakeoffLineItem[];
  flags: TakeoffFlag[];
  confidence: number;
}

export class EnrichmentService {
  private modules: EnrichmentModule[] = [];
  private evidenceStore: Map<string, any> = new Map();

  constructor() {
    this.modules = [
      new SpecHarvesterModule(),
      new ScheduleExtractorModule(),
      new CalloutResolverModule(),
    ];
  }

  async enrichAnalysis(
    lineItems: TakeoffLineItem[],
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<EnrichmentResult> {
    let enrichedItems = [...lineItems];
    const allFlags: TakeoffFlag[] = [];
    let totalConfidenceBoost = 0;

    onProgress?.(5);

    for (let i = 0; i < this.modules.length; i++) {
      const module = this.modules[i];
      const moduleProgress = (i / this.modules.length) * 80 + 10;
      
      try {
        const result = await module.process(
          enrichedItems,
          context,
          (progress) => onProgress?.(moduleProgress + (progress * 0.8) / this.modules.length)
        );
        
        enrichedItems = result.enrichedLineItems;
        allFlags.push(...result.flags);
        totalConfidenceBoost += result.confidence;
      } catch (error) {
        allFlags.push({
          type: "ASSUMPTION",
          message: `Module ${module.name} failed: ${error instanceof Error ? error.message : "Unknown error"}`,
          severity: "medium",
          sheets: [],
          resolved: false,
        });
      }
    }

    onProgress?.(95);

    // Apply confidence boost to items that were enriched
    const finalItems = enrichedItems.map(item => {
      if (item.enrichmentData && item.enrichmentData.confidenceBoost > 0) {
        return {
          ...item,
          confidence: Math.min(1.0, item.confidence + item.enrichmentData.confidenceBoost),
        };
      }
      return item;
    });

    onProgress?.(100);

    return {
      enrichedLineItems: finalItems,
      flags: allFlags,
      confidence: totalConfidenceBoost / this.modules.length,
    };
  }

  // Cache management for deterministic results
  getCacheKey(projectId: string, documentHashes: string[]): string {
    return `enrichment_${projectId}_${documentHashes.sort().join("_")}`;
  }

  async getCachedResult(cacheKey: string): Promise<EnrichmentResult | null> {
    return this.evidenceStore.get(cacheKey) || null;
  }

  setCachedResult(cacheKey: string, result: EnrichmentResult): void {
    this.evidenceStore.set(cacheKey, result);
  }
}

// SpecHarvester Module - Extracts missing specifications from documents
class SpecHarvesterModule implements EnrichmentModule {
  name = "SpecHarvester";

  async process(
    lineItems: TakeoffLineItem[],
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<EnrichmentResult> {
    onProgress?.(10);

    const itemsNeedingSpecs = lineItems.filter(
      item => !item.material.spec || item.material.spec === "Unknown" || item.confidence < 0.7
    );

    if (itemsNeedingSpecs.length === 0) {
      return { enrichedLineItems: lineItems, flags: [], confidence: 0 };
    }

    onProgress?.(30);

    // Find specification documents
    const specDocs = context.projectDocuments.filter(
      doc => doc.type === "specifications" || doc.name.toLowerCase().includes("spec")
    );

    if (specDocs.length === 0) {
    return {
      enrichedLineItems: lineItems,
      flags: [{
        type: "MISSING_INFO",
        message: "No specification documents found for spec harvesting",
        severity: "medium",
        sheets: [],
        resolved: false,
      }],
      confidence: 0,
    };
    }

    onProgress?.(50);

    const enrichedItems = [...lineItems];
    const flags: TakeoffFlag[] = [];
    let specCandidatesFound = 0;

    // Process each item needing specs
    for (let i = 0; i < itemsNeedingSpecs.length; i++) {
      const item = itemsNeedingSpecs[i];
      const candidates = await this.findSpecCandidates(item, specDocs);
      
      if (candidates.length > 0) {
        const bestCandidate = candidates[0]; // Highest confidence
        const itemIndex = enrichedItems.findIndex(ei => ei.itemId === item.itemId);
        
        if (itemIndex !== -1) {
          enrichedItems[itemIndex] = {
            ...enrichedItems[itemIndex],
            material: {
              ...enrichedItems[itemIndex].material,
              spec: bestCandidate.specification,
            },
            enrichmentData: {
              ...enrichedItems[itemIndex].enrichmentData,
              specCandidates: candidates,
              confidenceBoost: 0.15,
              enrichmentFlags: [],
              scheduleCandidates: [],
              calloutResolutions: [],
            },
          };
          specCandidatesFound++;
        }
      }
      
      onProgress?.(50 + ((i + 1) / itemsNeedingSpecs.length) * 40);
    }

    if (specCandidatesFound > 0) {
      flags.push({
        type: "ASSUMPTION",
        message: `Found specifications for ${specCandidatesFound} items`,
        severity: "low",
        sheets: [],
        resolved: true,
      });
    }

    onProgress?.(100);

    return {
      enrichedLineItems: enrichedItems,
      flags,
      confidence: specCandidatesFound / itemsNeedingSpecs.length,
    };
  }

  private async findSpecCandidates(
    item: TakeoffLineItem,
    specDocs: ProjectDocument[]
  ): Promise<SpecCandidate[]> {
    // Mock implementation - in real app would use AI to extract specs from PDFs
    const mockSpecs = [
      "Douglas Fir-Larch, Construction Grade",
      "Southern Pine, Stud Grade",
      "SPF, Construction Grade",
      "Engineered Lumber, LVL",
    ];

    const candidates: SpecCandidate[] = [];
    
    // Simulate finding relevant specs based on item context
    if (item.material.size?.includes("2x")) {
      candidates.push({
        id: `spec_${Date.now()}`,
        source: specDocs[0]?.name || "Specifications",
        specification: mockSpecs[Math.floor(Math.random() * mockSpecs.length)],
        confidence: 0.8 + Math.random() * 0.15,
        documentId: specDocs[0]?.id || "unknown",
        pageNumber: Math.floor(Math.random() * 10) + 1,
      });
    }

    return candidates.sort((a, b) => b.confidence - a.confidence);
  }
}

// ScheduleExtractor Module - Finds material schedules and quantities
class ScheduleExtractorModule implements EnrichmentModule {
  name = "ScheduleExtractor";

  async process(
    lineItems: TakeoffLineItem[],
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<EnrichmentResult> {
    onProgress?.(10);

    const structuralDocs = context.projectDocuments.filter(
      doc => doc.type === "structural" || doc.name.toLowerCase().includes("struct")
    );

    if (structuralDocs.length === 0) {
      return {
        enrichedLineItems: lineItems,
        flags: [{
          type: "MISSING_INFO",
          message: "No structural documents found for schedule extraction",
          severity: "medium",
          sheets: [],
          resolved: false,
        }],
        confidence: 0,
      };
    }

    onProgress?.(50);

    const enrichedItems = [...lineItems];
    const flags: TakeoffFlag[] = [];
    let schedulesFound = 0;

    // Mock schedule extraction - would use AI to find actual schedules
    const mockSchedules: ScheduleCandidate[] = [
      {
        id: "sched_1",
        scheduleType: "Beam Schedule",
        items: [
          { mark: "B1", description: "Glulam Beam", size: "5.125x12", material: "DF-L", quantity: 8 },
          { mark: "B2", description: "Steel Beam", size: "W12x26", material: "A992", quantity: 4 },
        ],
        documentId: structuralDocs[0]?.id || "unknown",
        pageNumber: 3,
        confidence: 0.85,
      },
      {
        id: "sched_2",
        scheduleType: "Column Schedule",
        items: [
          { mark: "C1", description: "Wood Column", size: "6x6", material: "DF-L", quantity: 12 },
        ],
        documentId: structuralDocs[0]?.id || "unknown",
        pageNumber: 4,
        confidence: 0.78,
      },
    ];

    // Match line items to schedule items
    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      const matchingSchedule = this.findMatchingSchedule(item, mockSchedules);
      
      if (matchingSchedule) {
        const itemIndex = enrichedItems.findIndex(ei => ei.itemId === item.itemId);
        if (itemIndex !== -1) {
          enrichedItems[itemIndex] = {
            ...enrichedItems[itemIndex],
            enrichmentData: {
              ...enrichedItems[itemIndex].enrichmentData,
              scheduleCandidates: [matchingSchedule],
              confidenceBoost: 0.12,
              specCandidates: enrichedItems[itemIndex].enrichmentData?.specCandidates || [],
              calloutResolutions: enrichedItems[itemIndex].enrichmentData?.calloutResolutions || [],
              enrichmentFlags: [],
            },
          };
          schedulesFound++;
        }
      }
      
      onProgress?.(50 + ((i + 1) / lineItems.length) * 40);
    }

    if (schedulesFound > 0) {
      flags.push({
        type: "ASSUMPTION",
        message: `Matched ${schedulesFound} items to structural schedules`,
        severity: "low",
        sheets: [],
        resolved: true,
      });
    }

    onProgress?.(100);

    return {
      enrichedLineItems: enrichedItems,
      flags,
      confidence: schedulesFound / lineItems.length,
    };
  }

  private findMatchingSchedule(
    item: TakeoffLineItem,
    schedules: ScheduleCandidate[]
  ): ScheduleCandidate | null {
    // Simple matching logic - would be more sophisticated in real implementation
    for (const schedule of schedules) {
      for (const scheduleItem of schedule.items) {
        if (
          item.material.size === scheduleItem.size ||
          item.context.scope.toLowerCase().includes(scheduleItem.description.toLowerCase())
        ) {
          return schedule;
        }
      }
    }
    return null;
  }
}

// CalloutResolver Module - Resolves cross-references between documents
class CalloutResolverModule implements EnrichmentModule {
  name = "CalloutResolver";

  async process(
    lineItems: TakeoffLineItem[],
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<EnrichmentResult> {
    onProgress?.(20);

    const enrichedItems = [...lineItems];
    const flags: TakeoffFlag[] = [];
    let calloutsResolved = 0;

    // Mock callout resolution - would use AI to find actual cross-references
    const mockCallouts: CalloutResolution[] = [
      {
        callout: "See Detail 3/A5.1",
        resolvedTo: "Typical Wall Framing Detail",
        confidence: 0.9,
        sourceDocument: "Architectural Plans",
        targetDocument: "Detail Sheets",
      },
      {
        callout: "Typ. per S-1",
        resolvedTo: "Structural General Notes",
        confidence: 0.85,
        sourceDocument: "Floor Plans",
        targetDocument: "Structural Plans",
      },
    ];

    onProgress?.(60);

    // Apply callout resolutions to items that reference them
    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      const relevantCallouts = mockCallouts.filter(callout =>
        item.context.sourceNotes.some(note =>
          note.toLowerCase().includes(callout.callout.toLowerCase().substring(0, 10))
        )
      );

      if (relevantCallouts.length > 0) {
        const itemIndex = enrichedItems.findIndex(ei => ei.itemId === item.itemId);
        if (itemIndex !== -1) {
          enrichedItems[itemIndex] = {
            ...enrichedItems[itemIndex],
            enrichmentData: {
              ...enrichedItems[itemIndex].enrichmentData,
              calloutResolutions: relevantCallouts,
              confidenceBoost: (enrichedItems[itemIndex].enrichmentData?.confidenceBoost || 0) + 0.08,
              specCandidates: enrichedItems[itemIndex].enrichmentData?.specCandidates || [],
              scheduleCandidates: enrichedItems[itemIndex].enrichmentData?.scheduleCandidates || [],
              enrichmentFlags: [],
            },
          };
          calloutsResolved++;
        }
      }
      
      onProgress?.(60 + ((i + 1) / lineItems.length) * 30);
    }

    if (calloutsResolved > 0) {
      flags.push({
        type: "ASSUMPTION",
        message: `Resolved ${calloutsResolved} callout references`,
        severity: "low",
        sheets: [],
        resolved: true,
      });
    }

    onProgress?.(100);

    return {
      enrichedLineItems: enrichedItems,
      flags,
      confidence: calloutsResolved / lineItems.length,
    };
  }
}

export const enrichmentService = new EnrichmentService();