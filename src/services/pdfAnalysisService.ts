import * as FileSystem from "expo-file-system";
import { getAnthropicClient } from "../api/anthropic";
import {
  TakeoffLineItem,
  TakeoffFlag,
  WasteRules,
  ConstructionStandards,
  ProjectDocument,
  EnrichmentContext,
} from "../types/construction";
import { enrichmentService } from "./enrichmentService";

export interface PDFAnalysisResult {
  lineItems: TakeoffLineItem[];
  flags: TakeoffFlag[];
  confidence: number;
  projectInfo: {
    name: string;
    address: string;
    levels: string[];
  };
  wallTypes: Array<{
    id: string;
    studSize: string;
    studSpacing: number;
    description: string;
  }>;
}

export class PDFAnalysisService {
  private constructionStandards: ConstructionStandards;

  constructor(standards: ConstructionStandards) {
    this.constructionStandards = standards;
  }

  async analyzePDF(
    document: ProjectDocument,
    wasteRules: WasteRules,
    onProgress?: (progress: number) => void,
    projectDocuments?: ProjectDocument[],
  ): Promise<PDFAnalysisResult> {
    try {
      onProgress?.(5);

      // Read the PDF file as base64
      const base64Data = await FileSystem.readAsStringAsync(document.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // Basic size guard (approximate bytes from base64): bytes ≈ length * 3/4
      const approxBytes = Math.floor((base64Data.length * 3) / 4);
      const maxBytes = 32 * 1024 * 1024; // 32MB Anthropic request limit
      if (approxBytes > maxBytes) {
        return this.safeResultWithFlags(
          "PDF exceeds API size limits; split by levels or specific sheets and re-run.",
          [document.name],
        );
      }

      onProgress?.(25);

      // Create the analysis prompt with strict JSON-only instructions
      const analysisPrompt = this.createAnalysisPrompt(document.type, wasteRules);

      onProgress?.(40);

      // Use Anthropic PDF support directly
      const client = getAnthropicClient();
      const model = "claude-sonnet-4-20250514"; // supports PDFs

      const response = await client.messages.create({
        model,
        max_tokens: 4000,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "document",
                source: {
                  type: "base64",
                  media_type: "application/pdf",
                  data: base64Data,
                },
              },
              {
                type: "text",
                text: analysisPrompt,
              },
            ],
          },
        ],
      } as any);

      onProgress?.(70);

      // Extract concatenated text from content blocks
      const aiText = (response.content || []).reduce((acc: string, block: any) => {
        if (block && typeof block === "object" && "text" in block) {
          return acc + String((block as any).text || "");
        }
        return acc;
      }, "");

      onProgress?.(70);

      // Parse the response robustly
      const baselineResult = this.parseAnalysisResponse(aiText);

      onProgress?.(80);

      // Apply enrichment if we have project documents
      if (projectDocuments && projectDocuments.length > 1) {
        const enrichmentContext: EnrichmentContext = {
          projectDocuments,
          baselineAnalysis: baselineResult,
          constructionStandards: this.constructionStandards,
        };

        const enrichmentResult = await enrichmentService.enrichAnalysis(
          baselineResult.lineItems,
          enrichmentContext,
          (progress) => onProgress?.(80 + progress * 0.15)
        );

        // Merge enrichment results back into baseline
        const enrichedAnalysis = {
          ...baselineResult,
          lineItems: enrichmentResult.enrichedLineItems,
          flags: [...baselineResult.flags, ...enrichmentResult.flags],
          confidence: Math.max(baselineResult.confidence, enrichmentResult.confidence),
        };

        onProgress?.(100);
        return enrichedAnalysis;
      }

      onProgress?.(100);
      return baselineResult;
    } catch (e) {
      // Friendly fallback with flags
      return this.safeResultWithFlags(
        `Failed to analyze document: ${e instanceof Error ? e.message : "Unknown error"}`,
        [document.name],
      );
    }
  }

  private createAnalysisPrompt(documentType: string, wasteRules: WasteRules): string {
    const policy = [
      "You are a professional construction estimator analyzing PDFs (architectural/structural/specs).",
      "Output policy:",
      "- Return ONLY a single JSON object that matches the schema below.",
      "- Do NOT include any prose before or after the JSON.",
      "- Wrap the JSON in ```json fences only if necessary; otherwise plain JSON is fine.",
      "- All numbers must be valid JSON numbers (no units embedded).",
      "- confidence fields must be in [0,1].",
      "- If required info is missing, return empty arrays and add a flag explaining the gap.",
    ].join("\n");

    const standards = [
      `Default stud spacing: ${this.constructionStandards.studSpacingDefault} in o.c.`,
      `Corner studs: ${this.constructionStandards.cornerStudCount}`,
      `T-intersection studs: ${this.constructionStandards.tIntersectionStudCount}`,
      `Header bearing: ${this.constructionStandards.headerBearing} in each side`,
    ].join("\n");

    const waste = [
      `Studs: ${wasteRules.studsPct}%`,
      `Plates: ${wasteRules.platesPct}%`,
      `Sheathing: ${wasteRules.sheathingPct}%`,
      `Blocking: ${wasteRules.blockingPct}%`,
      `Fasteners: ${wasteRules.fastenersPct}%`,
    ].join("\n");

    const schema = `{
  "project": {"name": "", "address": "", "levels": []},
  "wallTypes": [
    {"id": "", "studSize": "", "studSpacing": 16, "description": ""}
  ],
  "takeoff": [
    {
      "itemId": "",
      "uom": "EA",
      "qty": 0,
      "material": {"spec": "", "grade": "", "size": "", "species": "", "treatment": ""},
      "context": {"scope": "", "wallType": "", "level": "", "sheetRef": "", "viewRef": "", "bbox": [0,0,0,0], "sourceNotes": []},
      "assumptions": [],
      "confidence": 0.0,
      "evidenceRefs": [{"documentId": "", "pageNumber": 1, "coordinates": [0,0,0,0], "description": ""}]
    }
  ],
  "flags": [
    {"type": "MISSING_INFO", "message": "", "severity": "low", "sheets": [], "resolved": false}
  ],
  "confidence": 0.0
}`;

    const quantRules = [
      "Stud spacing: from legend; default 16 in o.c. if absent (flag).",
      "Stud count = ceil(clear_length/spacing) + end studs + corners/Ts per typicals.",
      "Plates: 1 bottom (PT where required), 2 top (double).",
      "Headers: RO + bearing each side; species/size/ply per schedule.",
      "Sheathing SF = wall length * plate height − openings > 4 sf; sheet count = ceil(SF/sheet_area).",
      "Connectors/fasteners from S-notes and nailing schedules; round up by boxes/kegs.",
    ].join("\n");

    return [
      policy,
      "",
      `Document type: ${documentType}`,
      "Construction standards:",
      standards,
      "",
      "Waste factors:",
      waste,
      "",
      "Quantification rules:",
      quantRules,
      "",
      "Return strictly this JSON schema (no extra keys):",
      schema,
    ].join("\n");
  }

  private parseAnalysisResponse(response: string): PDFAnalysisResult {
    // Try fenced JSON first
    const fenceMatch = response.match(/```json\s*([\s\S]*?)\s*```/i);
    let jsonText: string | null = null;
    if (fenceMatch && fenceMatch[1]) {
      jsonText = fenceMatch[1].trim();
    }
    if (!jsonText) {
      const braceMatch = response.match(/\{[\s\S]*\}/);
      if (braceMatch) jsonText = braceMatch[0];
    }
    if (!jsonText) {
      return this.safeResultWithFlags("No JSON found in model response.", ["All"]);
    }

    try {
      const parsed = JSON.parse(jsonText);

      const lineItems: TakeoffLineItem[] = Array.isArray(parsed.takeoff)
        ? parsed.takeoff.map((item: any) => ({
            itemId: item.itemId || `ITEM_${Date.now()}`,
            uom: item.uom || "EA",
            qty: Number(item.qty) || 0,
            material: {
              spec: item.material?.spec || "Unknown",
              grade: item.material?.grade || "Standard",
              size: item.material?.size,
              species: item.material?.species,
              treatment: item.material?.treatment,
            },
            context: {
              scope: item.context?.scope || "Unknown",
              wallType: item.context?.wallType,
              level: item.context?.level || "L1",
              sheetRef: item.context?.sheetRef || "Unknown",
              viewRef: item.context?.viewRef || "Plan",
              bbox: item.context?.bbox,
              sourceNotes: item.context?.sourceNotes || [],
            },
            assumptions: item.assumptions || [],
            confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0.5)),
            evidenceRefs: Array.isArray(item.evidenceRefs)
              ? item.evidenceRefs.map((ref: any) => ({
                  documentId: ref.documentId || "unknown",
                  pageNumber: Number(ref.pageNumber) || 1,
                  coordinates: ref.coordinates,
                  description: ref.description || "No description",
                }))
              : [],
          }))
        : [];

      const flags: TakeoffFlag[] = Array.isArray(parsed.flags)
        ? parsed.flags.map((flag: any) => ({
            type: flag.type || "ASSUMPTION",
            message: flag.message || "No message",
            severity: flag.severity || "medium",
            sheets: Array.isArray(flag.sheets) ? flag.sheets : [],
            resolved: Boolean(flag.resolved),
          }))
        : [];

      return {
        lineItems,
        flags,
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5)),
        projectInfo: {
          name: parsed.project?.name || "Unknown Project",
          address: parsed.project?.address || "",
          levels: Array.isArray(parsed.project?.levels) ? parsed.project.levels : ["L1"],
        },
        wallTypes: Array.isArray(parsed.wallTypes)
          ? parsed.wallTypes.map((wt: any) => ({
              id: wt.id || "W1",
              studSize: wt.studSize || "2x4",
              studSpacing: Number(wt.studSpacing) || 16,
              description: wt.description || "Standard wall",
            }))
          : [],
      };
    } catch (e) {
      return this.safeResultWithFlags(
        `Failed to parse JSON from model: ${e instanceof Error ? e.message : "Unknown error"}`,
        ["All"],
      );
    }
  }

  private safeResultWithFlags(message: string, sheets: string[]): PDFAnalysisResult {
    return {
      lineItems: [],
      flags: [
        {
          type: "MISSING_INFO",
          message,
          severity: "critical",
          sheets,
          resolved: false,
        },
      ],
      confidence: 0.1,
      projectInfo: {
        name: "Unknown Project",
        address: "",
        levels: ["L1"],
      },
      wallTypes: [],
    };
  }

  async batchAnalyzeDocuments(
    documents: ProjectDocument[],
    wasteRules: WasteRules,
    onProgress?: (documentIndex: number, progress: number) => void,
  ): Promise<PDFAnalysisResult[]> {
    const results: PDFAnalysisResult[] = [];

    for (let i = 0; i < documents.length; i++) {
      const document = documents[i];

      try {
        const result = await this.analyzePDF(
          document,
          wasteRules,
          (progress) => onProgress?.(i, progress),
        );
        results.push(result);
      } catch (error) {
        results.push(
          this.safeResultWithFlags(
            `Failed to analyze document: ${error instanceof Error ? error.message : "Unknown error"}`,
            [document.name],
          ),
        );
      }
    }

    return results;
  }

  combineAnalysisResults(results: PDFAnalysisResult[]): PDFAnalysisResult {
    if (results.length === 0) {
      return {
        lineItems: [],
        flags: [],
        confidence: 0,
        projectInfo: {
          name: "Unknown Project",
          address: "",
          levels: ["L1"],
        },
        wallTypes: [],
      };
    }

    const allLineItems = results.flatMap((r) => r.lineItems);
    const allFlags = results.flatMap((r) => r.flags);
    const projectInfo = results.find((r) => r.projectInfo.name !== "Unknown Project")?.projectInfo || results[0].projectInfo;

    const wallTypesMap = new Map<string, any>();
    results.forEach((r) => {
      r.wallTypes.forEach((wt) => {
        wallTypesMap.set(wt.id, wt);
      });
    });
    const wallTypes = Array.from(wallTypesMap.values());

    const totalItems = allLineItems.length;
    const overallConfidence = totalItems > 0 ? allLineItems.reduce((sum, item) => sum + item.confidence, 0) / totalItems : 0;

    return {
      lineItems: allLineItems,
      flags: allFlags,
      confidence: overallConfidence,
      projectInfo,
      wallTypes,
    };
  }
}
