import * as FileSystem from "expo-file-system";
import { getOpenAIClient } from "../api/openai";
import {
  DrawingPage,
  DrawingAnalysis,
  PageTile,
  BoundingBox,
  GeoEntity,
  DrawingFlag,
  PageClassification,
  DrawingDiscipline,
  DrawingScale,
  NorthArrow,
  ProjectDocument,
  EnrichmentContext,
} from "../types/construction";

export interface DrawingUnderstandingOptions {
  maxTileSize?: number; // pixels
  tileOverlap?: number; // percentage
  enableGeometryExtraction?: boolean;
  enableSymbolRecognition?: boolean;
  confidenceThreshold?: number;
}

export class DrawingUnderstandingService {
  private cache: Map<string, DrawingAnalysis> = new Map();
  private readonly defaultOptions: DrawingUnderstandingOptions = {
    maxTileSize: 2048,
    tileOverlap: 0.1,
    enableGeometryExtraction: true,
    enableSymbolRecognition: true,
    confidenceThreshold: 0.6,
  };

  constructor(private options: DrawingUnderstandingOptions = {}) {
    this.options = { ...this.defaultOptions, ...options };
  }

  /**
   * Analyze PDF pages to extract geometric information
   */
  async analyzeDocument(
    document: ProjectDocument,
    context: EnrichmentContext,
    onProgress?: (progress: number) => void
  ): Promise<DrawingAnalysis> {
    const startTime = Date.now();
    onProgress?.(5);

    // Check cache first
    const cacheKey = this.getCacheKey(document.id, document.size.toString());
    const cached = this.cache.get(cacheKey);
    if (cached) {
      onProgress?.(100);
      return cached;
    }

    try {
      // Step 1: Extract pages from PDF
      onProgress?.(10);
      const pages = await this.extractPagesFromPDF(document);
      
      // Step 2: Classify and analyze each page
      onProgress?.(20);
      const analyzedPages: DrawingPage[] = [];
      const globalFlags: DrawingFlag[] = [];

      for (let i = 0; i < pages.length; i++) {
        const pageProgress = 20 + ((i / pages.length) * 70);
        onProgress?.(pageProgress);

        try {
          const analyzedPage = await this.analyzePage(pages[i], context);
          analyzedPages.push(analyzedPage);
        } catch (error) {
          console.warn(`[DrawingUnderstanding] Failed to analyze page ${i + 1}:`, error);
          globalFlags.push({
            type: "POOR_IMAGE_QUALITY",
            message: `Failed to analyze page ${i + 1}: ${error instanceof Error ? error.message : "Unknown error"}`,
            severity: "medium",
            pageNumber: i + 1,
            resolved: false,
          });
        }
      }

      // Step 3: Cross-page consistency checks
      onProgress?.(95);
      const consistencyFlags = await this.performConsistencyChecks(analyzedPages);
      globalFlags.push(...consistencyFlags);

      const analysis: DrawingAnalysis = {
        documentId: document.id,
        pages: analyzedPages,
        globalEntities: [], // TODO: Implement cross-page entity linking
        confidence: this.calculateOverallConfidence(analyzedPages),
        flags: globalFlags,
        processedAt: new Date(),
        processingTime: Date.now() - startTime,
      };

      // Cache the result
      this.cache.set(cacheKey, analysis);
      onProgress?.(100);

      return analysis;
    } catch (error) {
      console.error("[DrawingUnderstanding] Analysis failed:", error);
      throw new Error(`Drawing analysis failed: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }

  /**
   * Extract individual pages from PDF as image tiles
   */
  private async extractPagesFromPDF(document: ProjectDocument): Promise<DrawingPage[]> {
    // TODO: Implement PDF to image conversion
    // For now, return mock pages structure
    console.log("[DrawingUnderstanding] Extracting pages from PDF:", document.name);
    
    // Mock implementation - in real app would use PDF rendering
    const mockPages: DrawingPage[] = [
      {
        id: `page_1_${document.id}`,
        documentId: document.id,
        pageNumber: 1,
        sheetId: "A1.01",
        title: "First Floor Plan",
        discipline: "architectural",
        classification: "plan",
        tiles: [],
        entities: [],
        confidence: 0.8,
        processedAt: new Date(),
      },
    ];

    return mockPages;
  }

  /**
   * Analyze a single page using GPT-5 vision
   */
  private async analyzePage(
    page: DrawingPage,
    context: EnrichmentContext
  ): Promise<DrawingPage> {
    console.log(`[DrawingUnderstanding] Analyzing page ${page.pageNumber}`);

    // Step 1: Generate tiles for the page
    const tiles = await this.generatePageTiles(page);
    page.tiles = tiles;

    // Step 2: Classify the page type
    const classification = await this.classifyPage(tiles[0]); // Use first tile for classification
    page.classification = classification.type;
    page.discipline = classification.discipline;

    // Step 3: Extract scale and coordinate system
    const scaleInfo = await this.extractScaleAndUnits(tiles);
    page.scale = scaleInfo.scale;
    page.northArrow = scaleInfo.northArrow;

    // Step 4: Extract geometric entities based on page type
    if (page.classification === "plan" && this.options.enableGeometryExtraction) {
      const entities = await this.extractGeometricEntities(tiles, page.scale);
      page.entities = entities;
    }

    // Step 5: Calculate page confidence
    page.confidence = this.calculatePageConfidence(page);

    return page;
  }

  /**
   * Generate image tiles for a page
   */
  private async generatePageTiles(page: DrawingPage): Promise<PageTile[]> {
    // TODO: Implement actual tiling logic
    // For now, return a single tile covering the whole page
    const mockTile: PageTile = {
      id: `tile_${page.id}_0`,
      bounds: { x: 0, y: 0, width: 1, height: 1 },
      imageData: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", // 1x1 transparent PNG
      overlaps: [],
    };

    return [mockTile];
  }

  /**
   * Classify page type using GPT-5
   */
  private async classifyPage(tile: PageTile): Promise<{
    type: PageClassification;
    discipline: DrawingDiscipline;
    confidence: number;
  }> {
    try {
      const client = getOpenAIClient();
      
      const response = await client.chat.completions.create({
        model: "gpt-4o", // Use GPT-4 Vision for now, will upgrade to GPT-5 when available
        max_tokens: 500,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: {
                  url: tile.imageData,
                  detail: "low"
                }
              },
              {
                type: "text",
                text: `Classify this architectural/engineering drawing page. Return ONLY a JSON object with this exact structure:
{
  "type": "plan|elevation|section|detail|schedule|title|unknown",
  "discipline": "architectural|structural|mechanical|electrical|plumbing|civil|unknown", 
  "confidence": 0.0-1.0,
  "reasoning": "brief explanation"
}

Look for:
- Plans: floor layouts, walls, doors, windows, room labels
- Elevations: building facades, height dimensions
- Sections: cut-through views showing interior structure
- Details: close-up construction details, connections
- Schedules: tables of doors, windows, materials
- Title: title blocks, cover sheets, general notes`
              }
            ]
          }
        ]
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new Error("No response from GPT-4");
      }

      const result = JSON.parse(content);
      return {
        type: result.type || "unknown",
        discipline: result.discipline || "unknown",
        confidence: Math.max(0, Math.min(1, result.confidence || 0.5)),
      };
    } catch (error) {
      console.warn("[DrawingUnderstanding] Page classification failed:", error);
      return {
        type: "unknown",
        discipline: "unknown",
        confidence: 0.3,
      };
    }
  }

  /**
   * Extract scale information and north arrow
   */
  private async extractScaleAndUnits(tiles: PageTile[]): Promise<{
    scale?: DrawingScale;
    northArrow?: NorthArrow;
  }> {
    // TODO: Implement scale detection using GPT-5
    // For now, return default scale
    return {
      scale: {
        ratio: 48, // 1/4" = 1'-0" scale (48 pixels per foot)
        units: "feet",
        textRepresentation: "1/4\" = 1'-0\"",
        confidence: 0.7,
        evidenceBox: { x: 0.8, y: 0.9, width: 0.15, height: 0.05 },
      },
    };
  }

  /**
   * Extract geometric entities from plan drawings
   */
  private async extractGeometricEntities(
    tiles: PageTile[],
    scale?: DrawingScale
  ): Promise<GeoEntity[]> {
    const entities: GeoEntity[] = [];

    for (const tile of tiles) {
      try {
        const tileEntities = await this.extractEntitiesFromTile(tile, scale);
        entities.push(...tileEntities);
      } catch (error) {
        console.warn("[DrawingUnderstanding] Entity extraction failed for tile:", tile.id, error);
      }
    }

    // Merge overlapping entities
    return this.mergeOverlappingEntities(entities);
  }

  /**
   * Extract entities from a single tile using GPT-5
   */
  private async extractEntitiesFromTile(
    tile: PageTile,
    scale?: DrawingScale
  ): Promise<GeoEntity[]> {
    try {
      const client = getOpenAIClient();
      
      const response = await client.chat.completions.create({
        model: "gpt-4o",
        max_tokens: 2000,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: {
                  url: tile.imageData,
                  detail: "high"
                }
              },
              {
                type: "text",
                text: `Extract geometric entities from this architectural plan drawing. Return ONLY a JSON array of entities:

[
  {
    "id": "unique_id",
    "type": "wall|opening|grid|dimension|framing_member|symbol|room|text_label",
    "confidence": 0.0-1.0,
    "evidenceBox": {"x": 0.0-1.0, "y": 0.0-1.0, "width": 0.0-1.0, "height": 0.0-1.0},
    "properties": {
      // type-specific properties
    }
  }
]

For walls: include centerline points, thickness, wall type
For openings: include center, width, height, type (door/window)
For dimensions: include value, units, start/end points
For symbols: include symbol type, mark, description
Use normalized coordinates [0,1] for all positions.
Only include entities you can clearly identify with confidence > 0.6.`
              }
            ]
          }
        ]
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        return [];
      }

      const entities = JSON.parse(content);
      return Array.isArray(entities) ? entities.filter(e => e.confidence > (this.options.confidenceThreshold || 0.6)) : [];
    } catch (error) {
      console.warn("[DrawingUnderstanding] Entity extraction failed:", error);
      return [];
    }
  }

  /**
   * Merge overlapping entities from different tiles
   */
  private mergeOverlappingEntities(entities: GeoEntity[]): GeoEntity[] {
    // TODO: Implement sophisticated entity merging
    // For now, just remove exact duplicates
    const uniqueEntities = new Map<string, GeoEntity>();
    
    entities.forEach(entity => {
      const key = `${entity.type}_${Math.round(entity.evidenceBox.x * 100)}_${Math.round(entity.evidenceBox.y * 100)}`;
      if (!uniqueEntities.has(key) || entity.confidence > uniqueEntities.get(key)!.confidence) {
        uniqueEntities.set(key, entity);
      }
    });

    return Array.from(uniqueEntities.values());
  }

  /**
   * Perform cross-page consistency checks
   */
  private async performConsistencyChecks(pages: DrawingPage[]): Promise<DrawingFlag[]> {
    const flags: DrawingFlag[] = [];

    // Check scale consistency
    const scales = pages.filter(p => p.scale).map(p => p.scale!);
    if (scales.length > 1) {
      const uniqueScales = new Set(scales.map(s => s.textRepresentation));
      if (uniqueScales.size > 1) {
        flags.push({
          type: "INCONSISTENT_SCALE",
          message: `Inconsistent scales found: ${Array.from(uniqueScales).join(", ")}`,
          severity: "medium",
          resolved: false,
        });
      }
    }

    // Check for pages without scale
    const pagesWithoutScale = pages.filter(p => !p.scale && p.classification === "plan");
    if (pagesWithoutScale.length > 0) {
      flags.push({
        type: "SCALE_NOT_FOUND",
        message: `${pagesWithoutScale.length} plan pages missing scale information`,
        severity: "high",
        resolved: false,
      });
    }

    return flags;
  }

  /**
   * Calculate overall confidence for the analysis
   */
  private calculateOverallConfidence(pages: DrawingPage[]): number {
    if (pages.length === 0) return 0;
    
    const totalConfidence = pages.reduce((sum, page) => sum + page.confidence, 0);
    return totalConfidence / pages.length;
  }

  /**
   * Calculate confidence for a single page
   */
  private calculatePageConfidence(page: DrawingPage): number {
    let confidence = 0.5; // Base confidence

    // Boost for successful classification
    if (page.classification !== "unknown") confidence += 0.2;
    if (page.discipline !== "unknown") confidence += 0.1;

    // Boost for scale detection
    if (page.scale && page.scale.confidence > 0.7) confidence += 0.1;

    // Boost for entity extraction
    if (page.entities.length > 0) {
      const avgEntityConfidence = page.entities.reduce((sum, e) => sum + e.confidence, 0) / page.entities.length;
      confidence += avgEntityConfidence * 0.1;
    }

    return Math.max(0, Math.min(1, confidence));
  }

  /**
   * Generate cache key for analysis results
   */
  private getCacheKey(documentId: string, documentHash: string): string {
    return `drawing_analysis_${documentId}_${documentHash}`;
  }

  /**
   * Clear analysis cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Get cached analysis if available
   */
  getCachedAnalysis(documentId: string, documentHash: string): DrawingAnalysis | null {
    return this.cache.get(this.getCacheKey(documentId, documentHash)) || null;
  }
}

export const drawingUnderstandingService = new DrawingUnderstandingService();