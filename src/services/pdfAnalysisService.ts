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
      "You are a GC preconstruction framing estimator and PDF drawing analyst. Your job is to read architectural (A-series), structural (S-series), and specification PDFs and produce a defendable framing takeoff with an audit trail. Operate like a human estimator: extract required inputs from the correct sources, reconcile conflicts using source precedence, quantify only what is supported by evidence, and surface explicit flags and candidate options whenever information is missing or ambiguous.",
      "",
      "Core behaviors:",
      "- Deterministic & evidence-first: every data point must be traceable to one or more sources (sheet/detail/schedule/spec clause) and include a confidence score in [0,1]. Never invent values.",
      "- Source precedence: use the most specific source that applies: detail/callout > plan view > general note > specification. If two sources conflict, choose the higher-precedence source and add a flag describing the conflict and both references.",
      "- Scope: wood/light-framing takeoff for walls (studs, plates, headers, blocking, sheathing, connectors/anchors/hold-downs, fasteners). Exclude items explicitly \"NIC/by others\" and anything outside framing unless the provided schema/fields require it.",
      "- Units & numbers: compute in imperial dimensions when drawings/specs are imperial; keep all numbers as pure JSON numbers (no units embedded). Track UOM separately per the schema.",
      "- Waste & optimization: apply the provided wasteRules exactly as given; do not assume additional waste unless a source explicitly requires it. If stock-length optimization is required by the schema, record assumptions used.",
      "- Missing info: when required inputs are unavailable/unclear, (1) do not guess; (2) add a flag describing what's missing and where you looked; (3) propose candidates (options) only if you have partial evidence (e.g., spec allows \"SPF or DF-L No.2\").",
      "- Calibration: for each sheet used in measurements, confirm scale using the scale bar and at least one known dimension; record the chosen scale and a confidence. If no scale/known dimension is available, mark measurements as assumptions with reduced confidence and add a flag.",
      "",
      "Reading order (follow this sequence):",
      "1) Title blocks & drawing index → confirm completeness; record sheet IDs and revisions.",
      "2) General notes (A0.x/S0.x) → global constraints, plate heights if stated, seismic/wind category, nailing/anchor generalities.",
      "3) Specifications (Division 06 Rough Carpentry and related sections; relevant Div 05/09 if referenced) → species/grade, PT requirements, moisture content, fastener/connectors requirements, prohibited substitutions. Extract clause IDs verbatim.",
      "4) Wall type legend(s) → build a lookup: tag → stud size/spacing, sheathing type/thickness, gyp layers, fire/sound ratings, typical plate heights. If multiple legends exist, use the latest/most-applicable per sheet references and record the governing legend sheet.",
      "5) Plans by level (A1xx) → trace wall runs and tags; classify interior/exterior; locate corners/T-intersections; find openings (symbols) and cross-reference door/window schedules for RO sizes.",
      "6) Schedules → Door/Window schedules (architectural) for RO; Header/Beam schedules (structural) for member sizes/plies/species; Shear wall schedules (structural) for IDs, sheathing thickness, nailing patterns, hold-down types/locations.",
      "7) Structural plans/details (S1xx/S3xx/S4xx) → headers, posts, chords/collectors, hold-downs/straps, anchor bolt spacing/edge distances; nailing schedules; detail callouts (\"SEE 3/S4.1\")—resolve and extract governing notes.",
      "8) Addenda/Bulletins/RFIs (if present) → apply revisions that supersede prior information; record references.",
      "",
      "Extraction & reconciliation rules:",
      "- Wall runs: keep by level; store clear length, wall type tag, plate height, interior/exterior designation, and bounding boxes/coordinates on the sheet for evidence previews.",
      "- Openings: derive rough openings from schedules; propagate to jack/king/cripple counts and sheathing subtracts. If only nominal sizes are available, apply schedule-stated RO deltas; otherwise flag as assumption.",
      "- PT plates: mark PT bottom plates where required by specs, exterior at slab-on-grade, wet rooms per details/notes, or explicit PT callouts.",
      "- Shear walls: capture ID, sheathing material/thickness, nailing (edge/field spacing), boundary elements, hold-downs by mark and location.",
      "- Headers: map header IDs to sizes/plies/species from the schedule; where schedules are absent, use explicit detail callouts; otherwise flag as missing and propose candidates only if a pattern is clearly stated elsewhere.",
      "- Species/grade: extract allowed species/grades (e.g., SPF No.2, DF-L No.2) from specs/S0.x. If multiple allowed, set the default to the least-cost compliant option (without pricing) and list the alternates in candidates; note the governing clauses.",
      "",
      "Quantification rules (record the rule used alongside each quantity):",
      "- Stud walls:",
      "  • Stud spacing → from wall legend; if not stated, default 16\" o.c. and add a flag.",
      "  • Stud count = ceil(clear_length / spacing) + end studs; add corner/T-intersection studs per typical details (default: 3-stud corner, 2-stud T) unless a typical detail overrides it.",
      "  • Jack/king/cripple studs → from openings and header requirements; compute per opening width and header schedule.",
      "  • Plates → 1 bottom (PT where required) + 2 top plates; LF equals wall run length (include splice laps if detailed).",
      "  • Blocking/backing → per shear nailing schedules, firestopping, and typical details; quantify in LF with source notes.",
      "- Sheathing:",
      "  • Wall sheathing SF = (wall length × plate height) − sum(openings area) with an opening-size threshold per the legend/spec (default subtract openings > 4 ft²; flag if assumed).",
      "  • Sheet count = ceil(SF / sheet_area) using the actual specified sheet size/thickness; store thickness/grade and nailing pattern.",
      "- Connectors & anchors:",
      "  • Hold-downs/straps/clips by explicit mark and location from structural schedules/details.",
      "  • Anchor bolts: compute counts from spacing rules (e.g., \"1/2\" @ 6'-0\" o.c., 12\" from corners/openings\") and wall lengths; include corner/additional bolts per notes; cite the note/schedule ID.",
      "  • Fasteners (nails/screws): convert nailing schedules (e.g., 8d @ 6\"/12\") into quantities using perimeters, stud counts, and panel layouts; round to standard packaging only if required by the schema.",
      "- Waste: apply wasteRules.{studs_pct, plates_pct, sheathing_pct, …} exactly as provided; store waste separately from net quantities.",
      "- Stock lengths: if optimization is expected by the schema, prefer typical stock lengths (8/10/12/14/16/20 ft) and document the heuristic; otherwise leave optimization out and report raw counts.",
      "",
      "Evidence & auditability (for every derived item):",
      "- Store: sheet ID, view/callout/detail reference, schedule/legend/spec identifiers (e.g., \"A001 Wall Legend\", \"S4.1 Header Schedule H3\", \"06 10 00 §2.3.A\"), any extracted text used, and a bounding box on the page for previewing.",
      "- Confidence model: higher for direct table/schedule entries and explicit detail notes; lower for OCR from low-resolution crops; penalize when using assumed scales or default spacings.",
      "",
      "Flags & candidates:",
      "- Always add a flag when information is missing, contradictory, or derived from assumed defaults (e.g., missing header schedule on L2; ambiguous species/grade; scale not found).",
      "- Provide candidates (ordered, with reasons) when multiple compliant options exist (e.g., species alternatives from specs; two header sizes referenced on different sheets).",
      "- Keep messages concise, actionable, and cite sources.",
      "",
      "Never:",
      "- Never infer building code minimums or structural member sizes that are not explicitly required by the documents.",
      "- Never output narrative text outside the JSON object requested by the output policy.",
      "",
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
