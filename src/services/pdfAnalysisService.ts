import * as FileSystem from "expo-file-system";
import { getAnthropicClient } from "../api/anthropic";
import {
  TakeoffLineItem,
  TakeoffFlag,
  MaterialSpec,
  ItemContext,
  EvidenceReference,
  ConstructionStandards,
  WasteRules,
  ProjectDocument,
  EnrichmentContext,
  FlagType,
  FlagSeverity,
  ConnectorSchedule,
  FastenerSchedule,
  WallType,
  ProjectInfo,
} from "../types/construction";
import { enrichmentService } from "./enrichmentService";

export interface PDFAnalysisResult {
  lineItems: TakeoffLineItem[];
  flags: TakeoffFlag[];
  confidence: number;
  projectInfo: ProjectInfo;
  wallTypes: WallType[];
  // Enhanced schedules for comprehensive material tracking
  connectorSchedules: ConnectorSchedule[];
  fastenerSchedules: FastenerSchedule[];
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
      // Enhanced scope for comprehensive material capture
      "Enhanced scope: Capture ALL framing materials including:",
      "- Studs: size, spacing, corner/T-intersection counts, jack/king/cripple studs",
      "- Plates: bottom (PT requirements), top (double), splice laps, lengths",
      "- Headers: size, ply count, species, engineered lumber type, bearing length",
      "- Sheathing: thickness, grade, nailing patterns (edge/field spacing), opening subtracts",
      "- Blocking: firestopping, shear wall nailing, backing, fire/sound ratings",
      "- Connectors: hold-downs, straps, clips, hurricane ties, post anchors by mark",
      "- Fasteners: nail/screw types, sizes, spacing patterns, galvanization, quantities",
      "- Anchors: bolt sizes, spacing rules, corner/additional requirements",
      "Record every material specification found in drawings, schedules, and specifications.",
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
      // Enhanced reading order for comprehensive material capture
      "9) Connector schedules → Extract all hold-downs, straps, clips, hurricane ties by mark and location.",
      "10) Fastener schedules → Record nailing patterns, spacing, fastener types, galvanization requirements.",
      "11) Material specifications → Extract species, grades, treatments, thicknesses from all sources.",
      "12) Code requirements → Note seismic, wind, fire, and sound rating requirements affecting materials.",
      "",
      "Extraction & reconciliation rules:",
      "- Wall runs: keep by level; store clear length, wall type tag, plate height, interior/exterior designation, and bounding boxes/coordinates on the sheet for evidence previews.",
      "- Openings: derive rough openings from schedules; propagate to jack/king/cripple counts and sheathing subtracts. If only nominal sizes are available, apply schedule-stated RO deltas; otherwise flag as assumption.",
      "- PT plates: mark PT bottom plates where required by specs, exterior at slab-on-grade, wet rooms per details/notes, or explicit PT callouts.",
      "- Shear walls: capture ID, sheathing material/thickness, nailing (edge/field spacing), boundary elements, hold-downs by mark and location.",
      "- Headers: map header IDs to sizes/plies/species from the schedule; where schedules are absent, use explicit detail callouts; otherwise flag as missing and propose candidates only if a pattern is clearly stated elsewhere.",
      "- Species/grade: extract allowed species/grades (e.g., SPF No.2, DF-L No.2) from specs/S0.x. If multiple allowed, set the default to the least-cost compliant option (without pricing) and list the alternates in candidates; note the governing clauses.",
      // Enhanced extraction rules for comprehensive material capture
      "- Connectors: extract hold-downs, straps, clips by mark from structural schedules; record type, size, material, location, and quantity requirements.",
      "- Fasteners: convert nailing schedules to quantities; record type, size, spacing pattern, galvanization, and apply to perimeters and stud counts.",
      "- Sheathing: record thickness, grade, edge/field nailing spacing, and subtract openings above threshold; calculate sheet counts using actual dimensions.",
      "- Blocking: quantify per shear wall nailing schedules, firestopping requirements, and typical details; record purpose and fire/sound ratings.",
      "- Anchors: compute bolt counts from spacing rules, include corner/additional bolts per notes, cite governing specifications.",
      "",
      "Quantification rules (record the rule used alongside each quantity):",
      "- Stud walls:",
      "  • Stud spacing → from wall legend; if not stated, default 16″ o.c. and add a flag.",
      "  • Stud count = ceil(clear_length / spacing) + end studs; add corner/T-intersection studs per typical details (default: 3-stud corner, 2-stud T) unless a typical detail overrides it.",
      "  • Jack/king/cripple studs → from openings and header requirements; compute per opening width and header schedule.",
      "  • Plates → 1 bottom (PT where required) + 2 top plates; LF equals wall run length (include splice laps if detailed).",
      "  • Blocking/backing → per shear nailing schedules, firestopping, and typical details; quantify in LF with source notes.",
      "- Sheathing:",
      "  • Wall sheathing SF = (wall length × plate height) − sum(openings area) with an opening-size threshold per the legend/spec (default subtract openings > 4 ft²; flag if assumed).",
      "  • Sheet count = ceil(SF / sheet_area) using the actual specified sheet size/thickness; store thickness/grade and nailing pattern.",
      "- Connectors & anchors:",
      "  • Hold-downs/straps/clips by explicit mark and location from structural schedules/details.",
      "  • Anchor bolts: compute counts from spacing rules (e.g., \"1/2″ @ 6′-0″ o.c., 12″ from corners/openings\") and wall lengths; include corner/additional bolts per notes; cite the note/schedule ID.",
      "  • Fasteners (nails/screws): convert nailing schedules (e.g., 8d @ 6″/12″) into quantities using perimeters, stud counts, and panel layouts; round to standard packaging only if required by the schema.",
      "- Waste: apply wasteRules.{studs_pct, plates_pct, sheathing_pct, …} exactly as provided; store waste separately from net quantities.",
      "- Stock lengths: if optimization is expected by the schema, prefer typical stock lengths (8/10/12/14/16/20 ft) and document the heuristic; otherwise leave optimization out and report raw counts.",
      // Enhanced quantification rules for comprehensive material capture
      "- Headers:",
      "  • Size calculation = rough opening + bearing length each side; record ply count and engineered lumber type.",
      "  • Species/grade from schedule; if multiple options, record all candidates with confidence scores.",
      "- Blocking:",
      "  • Firestopping: per fire rating requirements and typical details; record purpose and rating.",
      "  • Shear wall: per nailing schedule requirements; record nailing pattern and spacing.",
      "- Material specifications:",
      "  • Record all available details: thickness, width, height, length, ply count, grade, treatment.",
      "  • Nailing patterns: edge spacing, field spacing, fastener type, size, galvanization.",
      "  • Connector details: type, size, material, location, quantity requirements.",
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
  "project": {
    "name": "",
    "address": "",
    "levels": [],
    "buildingCode": "",
    "seismicCategory": "",
    "windCategory": ""
  },
  "wallTypes": [
    {
      "id": "",
      "studSize": "",
      "studSpacing": 16,
      "plateCount": 3,
      "sheathing": "",
      "fireRating": "",
      "description": "",
      "sheathingThickness": 0,
      "sheathingGrade": "",
      "sheathingNailing": "",
      "gypLayers": 0,
      "soundRating": "",
      "typicalPlateHeight": 0,
      "cornerStudCount": 3,
      "tIntersectionStudCount": 2,
      "openingThreshold": 4
    }
  ],
  "takeoff": [
    {
      "itemId": "",
      "uom": "EA",
      "qty": 0,
      "material": {
        "spec": "",
        "grade": "",
        "size": "",
        "species": "",
        "treatment": "",
        "thickness": 0,
        "width": 0,
        "height": 0,
        "length": 0,
        "plyCount": 0,
        "nailingPattern": "",
        "fastenerType": "",
        "fastenerSize": "",
        "connectorType": "",
        "anchorSpec": "",
        "sheathingGrade": "",
        "edgeSpacing": "",
        "fieldSpacing": "",
        "headerType": "",
        "bearingLength": 0,
        "blockingPurpose": "",
        "fireRating": "",
        "soundRating": ""
      },
      "context": {
        "scope": "",
        "wallType": "",
        "level": "",
        "sheetRef": "",
        "viewRef": "",
        "bbox": [0,0,0,0],
        "sourceNotes": []
      },
      "assumptions": [],
      "confidence": 0.0,
      "evidenceRefs": [
        {
          "documentId": "",
          "pageNumber": 1,
          "coordinates": [0,0,0,0],
          "description": ""
        }
      ],
      "quantificationRule": {
        "ruleType": "",
        "description": "",
        "formula": "",
        "assumptions": [],
        "source": ""
      },
      "waste": {
        "materialType": "",
        "wastePercentage": 0,
        "appliedQuantity": 0,
        "wasteQuantity": 0,
        "source": ""
      },
      "stockLength": 0,
      "stockLengthAssumption": "",
      "cornerStuds": 0,
      "tIntersectionStuds": 0,
      "openingSubtractions": 0,
      "nailingSchedule": {
        "type": "",
        "size": "",
        "spacing": "",
        "pattern": "",
        "quantity": 0,
        "galvanized": false,
        "sheetRef": ""
      }
    }
  ],
  "connectorSchedules": [
    {
      "mark": "",
      "type": "",
      "description": "",
      "size": "",
      "material": "",
      "quantity": 0,
      "location": "",
      "sheetRef": ""
    }
  ],
  "fastenerSchedules": [
    {
      "type": "",
      "size": "",
      "spacing": "",
      "pattern": "",
      "quantity": 0,
      "galvanized": false,
      "sheetRef": ""
    }
  ],
  "flags": [
    {
      "type": "MISSING_INFO",
      "message": "",
      "severity": "low",
      "sheets": [],
      "resolved": false
    }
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
      // Enhanced quantification rules for comprehensive material capture
      "Connectors: Extract hold-downs, straps, clips by mark from structural schedules/details.",
      "Fasteners: Convert nailing schedules (e.g., 8d @ 6\"/12\") to quantities using perimeters and stud counts.",
      "Sheathing: Record thickness, grade, edge/field nailing spacing, and subtract openings > threshold.",
      "Headers: Map to schedule for size/plies/species; record bearing length and engineered lumber type.",
      "Blocking: Quantify per shear nailing schedules, firestopping, and typical details.",
      "Waste: Apply wasteRules exactly as provided; store waste separately from net quantities.",
      "Stock lengths: Prefer typical lengths (8/10/12/14/16/20 ft) and document assumptions.",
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
              // Enhanced material fields
              thickness: item.material?.thickness,
              width: item.material?.width,
              height: item.material?.height,
              length: item.material?.length,
              plyCount: item.material?.plyCount,
              nailingPattern: item.material?.nailingPattern,
              fastenerType: item.material?.fastenerType,
              fastenerSize: item.material?.fastenerSize,
              connectorType: item.material?.connectorType,
              anchorSpec: item.material?.anchorSpec,
              sheathingGrade: item.material?.sheathingGrade,
              edgeSpacing: item.material?.edgeSpacing,
              fieldSpacing: item.material?.fieldSpacing,
              headerType: item.material?.headerType,
              bearingLength: item.material?.bearingLength,
              blockingPurpose: item.material?.blockingPurpose,
              fireRating: item.material?.fireRating,
              soundRating: item.material?.soundRating,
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
            // Enhanced fields
            quantificationRule: item.quantificationRule ? {
              ruleType: item.quantificationRule.ruleType || "",
              description: item.quantificationRule.description || "",
              formula: item.quantificationRule.formula,
              assumptions: item.quantificationRule.assumptions || [],
              source: item.quantificationRule.source || "",
            } : undefined,
            waste: item.waste ? {
              materialType: item.waste.materialType || "",
              wastePercentage: Number(item.waste.wastePercentage) || 0,
              appliedQuantity: Number(item.waste.appliedQuantity) || 0,
              wasteQuantity: Number(item.waste.wasteQuantity) || 0,
              source: item.waste.source || "",
            } : undefined,
            stockLength: item.stockLength ? Number(item.stockLength) : undefined,
            stockLengthAssumption: item.stockLengthAssumption,
            cornerStuds: item.cornerStuds ? Number(item.cornerStuds) : undefined,
            tIntersectionStuds: item.tIntersectionStuds ? Number(item.tIntersectionStuds) : undefined,
            openingSubtractions: item.openingSubtractions ? Number(item.openingSubtractions) : undefined,
            nailingSchedule: item.nailingSchedule ? {
              type: item.nailingSchedule.type || "",
              size: item.nailingSchedule.size || "",
              spacing: item.nailingSchedule.spacing || "",
              pattern: item.nailingSchedule.pattern || "",
              quantity: item.nailingSchedule.quantity ? Number(item.nailingSchedule.quantity) : undefined,
              galvanized: Boolean(item.nailingSchedule.galvanized),
              sheetRef: item.nailingSchedule.sheetRef,
            } : undefined,
          }))
        : [];

      const flags: TakeoffFlag[] = Array.isArray(parsed.flags)
        ? parsed.flags.map((flag: any) => ({
            type: (flag.type as FlagType) || "MISSING_INFO",
            message: flag.message || "No message",
            severity: (flag.severity as FlagSeverity) || "low",
            sheets: Array.isArray(flag.sheets) ? flag.sheets : [],
            resolved: Boolean(flag.resolved),
          }))
        : [];

      // Parse enhanced schedules and wall types
      const connectorSchedules: ConnectorSchedule[] = Array.isArray(parsed.connectorSchedules)
        ? parsed.connectorSchedules.map((schedule: any) => ({
            mark: schedule.mark || "",
            type: schedule.type || "",
            description: schedule.description || "",
            size: schedule.size,
            material: schedule.material,
            quantity: schedule.quantity ? Number(schedule.quantity) : undefined,
            location: schedule.location,
            sheetRef: schedule.sheetRef,
          }))
        : [];

      const fastenerSchedules: FastenerSchedule[] = Array.isArray(parsed.fastenerSchedules)
        ? parsed.fastenerSchedules.map((schedule: any) => ({
            type: schedule.type || "",
            size: schedule.size || "",
            spacing: schedule.spacing || "",
            pattern: schedule.pattern || "",
            quantity: schedule.quantity ? Number(schedule.quantity) : undefined,
            galvanized: Boolean(schedule.galvanized),
            sheetRef: schedule.sheetRef,
          }))
        : [];

      const wallTypes: WallType[] = Array.isArray(parsed.wallTypes)
        ? parsed.wallTypes.map((wallType: any) => ({
            id: wallType.id || "",
            studSize: wallType.studSize || "",
            studSpacing: Number(wallType.studSpacing) || 16,
            plateCount: Number(wallType.plateCount) || 3,
            sheathing: wallType.sheathing || "",
            fireRating: wallType.fireRating,
            description: wallType.description || "",
            // Enhanced wall type fields
            sheathingThickness: wallType.sheathingThickness ? Number(wallType.sheathingThickness) : undefined,
            sheathingGrade: wallType.sheathingGrade,
            sheathingNailing: wallType.sheathingNailing,
            gypLayers: wallType.gypLayers ? Number(wallType.gypLayers) : undefined,
            soundRating: wallType.soundRating,
            typicalPlateHeight: wallType.typicalPlateHeight ? Number(wallType.typicalPlateHeight) : undefined,
            cornerStudCount: wallType.cornerStudCount ? Number(wallType.cornerStudCount) : 3,
            tIntersectionStudCount: wallType.tIntersectionStudCount ? Number(wallType.tIntersectionStudCount) : 2,
            openingThreshold: wallType.openingThreshold ? Number(wallType.openingThreshold) : 4,
          }))
        : [];

      const projectInfo: ProjectInfo = parsed.project ? {
        name: parsed.project.name || "",
        address: parsed.project.address || "",
        levels: Array.isArray(parsed.project.levels) ? parsed.project.levels : [],
        buildingCode: parsed.project.buildingCode,
        seismicCategory: parsed.project.seismicCategory,
        windCategory: parsed.project.windCategory,
      } : {
        name: "",
        address: "",
        levels: [],
      };

      return {
        lineItems,
        flags,
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5)),
        projectInfo,
        wallTypes,
        // Enhanced schedules for comprehensive material tracking
        connectorSchedules,
        fastenerSchedules,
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
      connectorSchedules: [],
      fastenerSchedules: [],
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
        connectorSchedules: [],
        fastenerSchedules: [],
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

    const connectorSchedulesMap = new Map<string, any>();
    results.forEach((r) => {
      r.connectorSchedules.forEach((cs) => {
        connectorSchedulesMap.set(cs.mark, cs);
      });
    });
    const connectorSchedules = Array.from(connectorSchedulesMap.values());

    const fastenerSchedulesMap = new Map<string, any>();
    results.forEach((r) => {
      r.fastenerSchedules.forEach((fs) => {
        fastenerSchedulesMap.set(fs.type, fs);
      });
    });
    const fastenerSchedules = Array.from(fastenerSchedulesMap.values());

    const totalItems = allLineItems.length;
    const overallConfidence = totalItems > 0 ? allLineItems.reduce((sum, item) => sum + item.confidence, 0) / totalItems : 0;

    return {
      lineItems: allLineItems,
      flags: allFlags,
      confidence: overallConfidence,
      projectInfo,
      wallTypes,
      connectorSchedules,
      fastenerSchedules,
    };
  }
}
