import * as FileSystem from "expo-file-system";
import { getAnthropicTextResponse } from "../api/chat-service";
import { AIMessage } from "../types/ai";
import { 
  TakeoffLineItem, 
  TakeoffFlag, 
  WasteRules, 
  ConstructionStandards,
  ProjectDocument 
} from "../types/construction";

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
    onProgress?: (progress: number) => void
  ): Promise<PDFAnalysisResult> {
    try {
      onProgress?.(10);

      // Read the PDF file as base64
      const base64Data = await FileSystem.readAsStringAsync(document.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      onProgress?.(30);

      // Create the analysis prompt
      const analysisPrompt = this.createAnalysisPrompt(document.type, wasteRules);

      onProgress?.(40);

      // Send to Claude for analysis
      const messages: AIMessage[] = [
        {
          role: "user",
          content: `${analysisPrompt}\n\n[PDF Document attached as base64: ${base64Data.substring(0, 100)}...]`,
        },
      ];

      onProgress?.(60);

      const response = await getAnthropicTextResponse(messages, {
        model: "claude-3-5-sonnet-20241022",
        maxTokens: 4000,
        temperature: 0.1,
      });

      onProgress?.(80);

      // Parse the response
      const analysisResult = this.parseAnalysisResponse(response.content);

      onProgress?.(100);

      return analysisResult;
    } catch (error) {
      console.error("PDF Analysis Error:", error);
      throw new Error(`Failed to analyze PDF: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }

  private createAnalysisPrompt(documentType: string, wasteRules: WasteRules): string {
    return `You are a professional construction estimator analyzing ${documentType} drawings for a framing takeoff. 

ANALYSIS REQUIREMENTS:
1. Extract project information (name, address, levels)
2. Identify wall types and their specifications
3. Measure and quantify framing materials
4. Flag any missing information or conflicts
5. Provide confidence scores for all quantities

CONSTRUCTION STANDARDS:
- Default stud spacing: ${this.constructionStandards.studSpacingDefault}" o.c.
- Corner studs: ${this.constructionStandards.cornerStudCount} per corner
- T-intersection studs: ${this.constructionStandards.tIntersectionStudCount} per intersection
- Header bearing: ${this.constructionStandards.headerBearing}" each side

WASTE FACTORS:
- Studs: ${wasteRules.studsPct}%
- Plates: ${wasteRules.platesPct}%
- Sheathing: ${wasteRules.sheathingPct}%
- Blocking: ${wasteRules.blockingPct}%
- Fasteners: ${wasteRules.fastenersPct}%

QUANTIFICATION RULES:
- Stud count = ceil(wall_length / spacing) + end_studs + corner_studs
- Plates: 1 bottom + 2 top plates per linear foot of wall
- Headers: RO width + bearing on each side
- Sheathing: wall area minus large openings (>4 sq ft)

Please analyze this document and return a JSON response with the following structure:

{
  "project": {
    "name": "extracted project name",
    "address": "extracted address",
    "levels": ["L1", "L2", "Roof"]
  },
  "wallTypes": [
    {
      "id": "W1",
      "studSize": "2x6",
      "studSpacing": 16,
      "description": "Interior bearing wall"
    }
  ],
  "takeoff": [
    {
      "itemId": "WALL-STUDS-W1-L1-01",
      "uom": "EA",
      "qty": 184,
      "material": {
        "spec": "2x6 SPF No.2",
        "grade": "per specs"
      },
      "context": {
        "scope": "interior bearing wall",
        "wallType": "W1",
        "level": "L1",
        "sheetRef": "A102",
        "viewRef": "Plan",
        "sourceNotes": ["Wall type legend A001"]
      },
      "assumptions": ["16 in o.c. per W1 legend", "Plate height 10'-0\\""],
      "confidence": 0.86,
      "evidenceRefs": [
        {
          "documentId": "${documentType}",
          "pageNumber": 1,
          "description": "Wall layout plan"
        }
      ]
    }
  ],
  "flags": [
    {
      "type": "MISSING_INFO",
      "message": "Header schedule not found for L2",
      "severity": "high",
      "sheets": ["S401"],
      "resolved": false
    }
  ],
  "confidence": 0.82
}

Focus on accuracy and provide detailed evidence for all quantities. Flag any assumptions or missing information.`;
  }

  private parseAnalysisResponse(response: string): PDFAnalysisResult {
    try {
      // Try to extract JSON from the response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("No JSON found in response");
      }

      const parsed = JSON.parse(jsonMatch[0]);

      // Transform the parsed data to match our types
      const lineItems: TakeoffLineItem[] = (parsed.takeoff || []).map((item: any) => ({
        itemId: item.itemId || `ITEM_${Date.now()}`,
        uom: item.uom || "EA",
        qty: item.qty || 0,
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
        confidence: item.confidence || 0.5,
        evidenceRefs: (item.evidenceRefs || []).map((ref: any) => ({
          documentId: ref.documentId || "unknown",
          pageNumber: ref.pageNumber || 1,
          coordinates: ref.coordinates,
          description: ref.description || "No description",
        })),
      }));

      const flags: TakeoffFlag[] = (parsed.flags || []).map((flag: any) => ({
        type: flag.type || "ASSUMPTION",
        message: flag.message || "No message",
        severity: flag.severity || "medium",
        sheets: flag.sheets || [],
        resolved: flag.resolved || false,
      }));

      return {
        lineItems,
        flags,
        confidence: parsed.confidence || 0.5,
        projectInfo: {
          name: parsed.project?.name || "Unknown Project",
          address: parsed.project?.address || "",
          levels: parsed.project?.levels || ["L1"],
        },
        wallTypes: (parsed.wallTypes || []).map((wt: any) => ({
          id: wt.id || "W1",
          studSize: wt.studSize || "2x4",
          studSpacing: wt.studSpacing || 16,
          description: wt.description || "Standard wall",
        })),
      };
    } catch (error) {
      console.error("Error parsing analysis response:", error);
      
      // Return a fallback result with flags indicating parsing issues
      return {
        lineItems: [],
        flags: [
          {
            type: "MISSING_INFO",
            message: "Failed to parse document analysis. Manual review required.",
            severity: "critical",
            sheets: ["All"],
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
  }

  async batchAnalyzeDocuments(
    documents: ProjectDocument[],
    wasteRules: WasteRules,
    onProgress?: (documentIndex: number, progress: number) => void
  ): Promise<PDFAnalysisResult[]> {
    const results: PDFAnalysisResult[] = [];

    for (let i = 0; i < documents.length; i++) {
      const document = documents[i];
      
      try {
        const result = await this.analyzePDF(
          document,
          wasteRules,
          (progress) => onProgress?.(i, progress)
        );
        results.push(result);
      } catch (error) {
        console.error(`Failed to analyze document ${document.name}:`, error);
        
        // Add a failed result
        results.push({
          lineItems: [],
          flags: [
            {
              type: "MISSING_INFO",
              message: `Failed to analyze document: ${error instanceof Error ? error.message : "Unknown error"}`,
              severity: "critical",
              sheets: [document.name],
              resolved: false,
            },
          ],
          confidence: 0,
          projectInfo: {
            name: "Unknown Project",
            address: "",
            levels: ["L1"],
          },
          wallTypes: [],
        });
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

    // Combine all line items
    const allLineItems = results.flatMap(r => r.lineItems);
    
    // Combine all flags
    const allFlags = results.flatMap(r => r.flags);
    
    // Use project info from the first successful result
    const projectInfo = results.find(r => r.projectInfo.name !== "Unknown Project")?.projectInfo || results[0].projectInfo;
    
    // Combine wall types (deduplicate by id)
    const wallTypesMap = new Map();
    results.forEach(r => {
      r.wallTypes.forEach(wt => {
        wallTypesMap.set(wt.id, wt);
      });
    });
    const wallTypes = Array.from(wallTypesMap.values());
    
    // Calculate overall confidence as weighted average
    const totalItems = allLineItems.length;
    const overallConfidence = totalItems > 0 
      ? allLineItems.reduce((sum, item) => sum + item.confidence, 0) / totalItems
      : 0;

    return {
      lineItems: allLineItems,
      flags: allFlags,
      confidence: overallConfidence,
      projectInfo,
      wallTypes,
    };
  }
}