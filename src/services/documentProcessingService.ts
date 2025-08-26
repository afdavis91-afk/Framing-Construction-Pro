import { PDFAnalysisService } from "./pdfAnalysisService";
import { drawingUnderstandingService } from "./drawingUnderstandingService";
import { useConstructionStore } from "../state/constructionStore";
import { ProjectDocument, Takeoff, EnrichmentContext } from "../types/construction";

export class DocumentProcessingService {
  private analysisService: PDFAnalysisService;

  constructor() {
    this.analysisService = new PDFAnalysisService({
      studSpacingDefault: 16,
      cornerStudCount: 3,
      tIntersectionStudCount: 2,
      headerBearing: 1.5,
      wasteFactors: {
        studsPct: 10,
        platesPct: 5,
        sheathingPct: 10,
        blockingPct: 15,
        fastenersPct: 5,
      },
    });
  }

  async processDocument(
    projectId: string,
    documentId: string,
    onProgress?: (progress: number) => void,
  ): Promise<string> {
    const store = useConstructionStore.getState();
    const project = store.projects.find((p) => p.id === projectId);
    const document = project?.documents.find((d) => d.id === documentId);

    if (!project || !document) {
      throw new Error("Project or document not found");
    }

    try {
      store.updateDocument(documentId, { processingStatus: "processing" });
      store.setProcessingStatus(true, 0);

      this.analysisService = new PDFAnalysisService(store.constructionStandards);
      onProgress?.(10);

      // Step 1: Basic PDF analysis for material quantities
      let analysisResult;
      try {
        analysisResult = await this.analysisService.analyzePDF(
          document,
          store.constructionStandards.wasteFactors,
          (progress) => {
            const adjusted = 10 + progress * 0.4; // 10-50%
            onProgress?.(adjusted);
            store.setProcessingStatus(true, adjusted);
          },
          project.documents, // Pass all project documents for enrichment
        );
      } catch (error) {
        console.error("[DocumentProcessing] PDF analysis failed:", error);
        // Continue with basic processing if enhanced analysis fails
        analysisResult = this.createBasicAnalysisResult(document);
      }

      onProgress?.(50);

      // Step 2: Geometric entity extraction using DrawingUnderstandingService
      let drawingAnalysis;
      try {
        const enrichmentContext: EnrichmentContext = {
          projectDocuments: project.documents,
          baselineAnalysis: analysisResult,
          constructionStandards: store.constructionStandards,
        };

        drawingAnalysis = await drawingUnderstandingService.analyzeDocument(
          document,
          enrichmentContext,
          (progress) => {
            const adjusted = 50 + progress * 0.3; // 50-80%
            onProgress?.(adjusted);
            store.setProcessingStatus(true, adjusted);
          }
        );
      } catch (error) {
        console.error("[DocumentProcessing] Geometric analysis failed:", error);
        // Create a minimal drawing analysis if enhanced analysis fails
        drawingAnalysis = this.createMinimalDrawingAnalysis(document);
      }

      onProgress?.(80);

      // Step 3: Merge geometric data with material takeoff
      let enrichedLineItems;
      try {
        enrichedLineItems = this.mergeGeometricData(
          analysisResult.lineItems,
          drawingAnalysis,
          document
        );
      } catch (error) {
        console.error("[DocumentProcessing] Data merging failed:", error);
        // Use original line items if merging fails
        enrichedLineItems = analysisResult.lineItems;
      }

      onProgress?.(90);

      const takeoff: Omit<Takeoff, "id" | "createdAt" | "updatedAt"> = {
        project: analysisResult.projectInfo,
        wallTypes: [],
        lineItems: enrichedLineItems,
        connectorSchedules: [],
        fastenerSchedules: [],
        joistSystems: [],
        roofFraming: [],
        sheathingSystems: [],
        flags: [
          ...analysisResult.flags,
          ...(drawingAnalysis?.flags || []),
          // Add processing flags
          {
            type: "PROCESSING_COMPLETE",
            message: "Document processing completed successfully",
            severity: "low",
            resolved: true,
          }
        ],
        confidence: Math.max(analysisResult.confidence, drawingAnalysis?.confidence || 0),
      };

      const takeoffId = store.addTakeoff(projectId, takeoff);

      if (analysisResult.projectInfo.name !== "Unknown Project") {
        store.updateProject(projectId, {
          name: analysisResult.projectInfo.name,
          address: analysisResult.projectInfo.address,
        });
      }

      store.updateDocument(documentId, { 
        processed: true, 
        processingStatus: "completed"
      });

      store.setProcessingStatus(false, 0);
      onProgress?.(100);

      return takeoffId;
    } catch (error) {
      console.error("[DocumentProcessing] Processing failed:", error);
      
      // Add detailed error information
      const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";

      store.updateDocument(documentId, { 
        processingStatus: "failed",
        processed: false 
      });
      store.setProcessingStatus(false, 0);
      
      throw new Error(`Document processing failed: ${errorMessage}`);
    }
  }

  /**
   * Create basic analysis result when enhanced analysis fails
   */
  private createBasicAnalysisResult(document: ProjectDocument): any {
    return {
      lineItems: [],
      flags: [{
        type: "BASIC_ANALYSIS_ONLY",
        message: "Enhanced PDF analysis failed, using basic processing",
        severity: "medium",
        resolved: false,
      }],
      confidence: 0.3,
      projectInfo: {
        name: "Unknown Project",
        address: "Unknown",
        levels: ["Unknown"],
      },
    };
  }

  /**
   * Create minimal drawing analysis when enhanced analysis fails
   */
  private createMinimalDrawingAnalysis(document: ProjectDocument): any {
    return {
      documentId: document.id,
      pages: [{
        id: `page_1_${document.id}`,
        documentId: document.id,
        pageNumber: 1,
        sheetId: "A1.01",
        title: "Construction Drawing",
        discipline: "architectural",
        classification: "plan",
        tiles: [],
        entities: [],
        confidence: 0.3,
        processedAt: new Date(),
      }],
      globalEntities: [],
      confidence: 0.3,
      flags: [{
        type: "BASIC_GEOMETRIC_ANALYSIS",
        message: "Enhanced geometric analysis failed, using basic processing",
        severity: "medium",
        resolved: false,
      }],
      processedAt: new Date(),
      processingTime: 0,
    };
  }

  /**
   * Merge geometric entity data with material takeoff line items
   */
  private mergeGeometricData(
    lineItems: any[],
    drawingAnalysis: any,
    document: ProjectDocument
  ): any[] {
    const enrichedItems = [...lineItems];

    // Extract wall types and specifications from drawing analysis
    const wallTypes = this.extractWallTypes(drawingAnalysis);
    const materialSpecs = this.extractMaterialSpecifications(drawingAnalysis);

    // Enhance existing line items with geometric data
    for (const item of enrichedItems) {
      // Find matching wall type
      const wallType = this.findMatchingWallType(item, wallTypes);
      if (wallType) {
        item.context.wallType = wallType.id;
        item.material = { ...item.material, ...wallType.materialSpecs };
      }

      // Find matching material specifications
      const materialSpec = this.findMatchingMaterialSpec(item, materialSpecs);
      if (materialSpec) {
        item.material = { ...item.material, ...materialSpec };
      }

      // Add geometric evidence references
      const geometricEvidence = this.findGeometricEvidence(item, drawingAnalysis);
      if (geometricEvidence.length > 0) {
        item.evidenceRefs = [...(item.evidenceRefs || []), ...geometricEvidence];
      }
    }

    // Add new line items for geometric entities not covered by basic analysis
    const newItems = this.createLineItemsFromGeometricEntities(drawingAnalysis, document);
    enrichedItems.push(...newItems);

    return enrichedItems;
  }

  /**
   * Extract wall types from drawing analysis
   */
  private extractWallTypes(drawingAnalysis: any): any[] {
    const wallTypes: any[] = [];

    // Extract from global entities
    for (const entity of drawingAnalysis.globalEntities || []) {
      if (entity.type === "wall_type") {
        wallTypes.push({
          id: entity.id,
          materialSpecs: entity.properties,
          location: entity.location,
        });
      }
    }

    // Extract from page entities
    for (const page of drawingAnalysis.pages || []) {
      for (const entity of page.entities || []) {
        if (entity.type === "wall_type") {
          wallTypes.push({
            id: entity.id,
            materialSpecs: entity.properties,
            location: entity.location,
          });
        }
      }
    }

    return wallTypes;
  }

  /**
   * Extract material specifications from drawing analysis
   */
  private extractMaterialSpecifications(drawingAnalysis: any): any[] {
    const materialSpecs: any[] = [];

    // Extract from global entities
    for (const entity of drawingAnalysis.globalEntities || []) {
      if (entity.type === "material") {
        materialSpecs.push({
          id: entity.id,
          ...entity.properties,
          location: entity.location,
        });
      }
    }

    // Extract from page entities
    for (const page of drawingAnalysis.pages || []) {
      for (const entity of page.entities || []) {
        if (entity.type === "material") {
          materialSpecs.push({
            id: entity.id,
            ...entity.properties,
            location: entity.location,
          });
        }
      }
    }

    return materialSpecs;
  }

  /**
   * Find matching wall type for a line item
   */
  private findMatchingWallType(item: any, wallTypes: any[]): any | null {
    // Match based on material spec, location, or context
    for (const wallType of wallTypes) {
      if (this.matchesWallType(item, wallType)) {
        return wallType;
      }
    }
    return null;
  }

  /**
   * Check if a line item matches a wall type
   */
  private matchesWallType(item: any, wallType: any): boolean {
    // Match based on material specifications
    if (item.material?.spec && wallType.materialSpecs?.studSize) {
      return item.material.spec.includes(wallType.materialSpecs.studSize);
    }

    // Match based on location
    if (item.context?.level && wallType.location?.level) {
      return item.context.level === wallType.location.level;
    }

    return false;
  }

  /**
   * Find matching material specification for a line item
   */
  private findMatchingMaterialSpec(item: any, materialSpecs: any[]): any | null {
    for (const spec of materialSpecs) {
      if (this.matchesMaterialSpec(item, spec)) {
        return spec;
      }
    }
    return null;
  }

  /**
   * Check if a line item matches a material specification
   */
  private matchesMaterialSpec(item: any, spec: any): boolean {
    // Match based on material type
    if (item.material?.spec && spec.material) {
      return item.material.spec.toLowerCase().includes(spec.material.toLowerCase());
    }

    // Match based on size
    if (item.material?.size && spec.size) {
      return item.material.size === spec.size;
    }

    return false;
  }

  /**
   * Find geometric evidence for a line item
   */
  private findGeometricEvidence(item: any, drawingAnalysis: any): any[] {
    const evidence: any[] = [];

    // Search through all pages and entities
    for (const page of drawingAnalysis.pages || []) {
      for (const entity of page.entities || []) {
        if (this.entitySupportsLineItem(entity, item)) {
          evidence.push({
            documentId: drawingAnalysis.documentId,
            pageNumber: page.pageNumber,
            coordinates: entity.evidenceBox,
            description: `Geometric entity: ${entity.type} - ${entity.properties?.description || ''}`,
          });
        }
      }
    }

    return evidence;
  }

  /**
   * Check if a geometric entity supports a line item
   */
  private entitySupportsLineItem(entity: any, item: any): boolean {
    // Check if entity type matches item type
    if (entity.type === "wall" && item.itemId.toLowerCase().includes("stud")) {
      return true;
    }
    if (entity.type === "opening" && item.itemId.toLowerCase().includes("header")) {
      return true;
    }
    if (entity.type === "sheathing" && item.itemId.toLowerCase().includes("sheathing")) {
      return true;
    }

    return false;
  }

  /**
   * Create new line items from geometric entities
   */
  private createLineItemsFromGeometricEntities(drawingAnalysis: any, document: ProjectDocument): any[] {
    const newItems: any[] = [];

    // Process each page for new entities
    for (const page of drawingAnalysis.pages || []) {
      for (const entity of page.entities || []) {
        const lineItem = this.convertEntityToLineItem(entity, document, page);
        if (lineItem) {
          newItems.push(lineItem);
        }
      }
    }

    return newItems;
  }

  /**
   * Convert a geometric entity to a takeoff line item
   */
  private convertEntityToLineItem(entity: any, document: ProjectDocument, page: any): any | null {
    // Convert walls to stud/plate items
    if (entity.type === "wall") {
      return this.createWallLineItem(entity, document, page);
    }

    // Convert openings to header items
    if (entity.type === "opening") {
      return this.createOpeningLineItem(entity, document, page);
    }

    // Convert sheathing to sheathing items
    if (entity.type === "sheathing") {
      return this.createSheathingLineItem(entity, document, page);
    }

    // Convert connectors to connector items
    if (entity.type === "connector") {
      return this.createConnectorLineItem(entity, document, page);
    }

    // Convert fasteners to fastener items
    if (entity.type === "fastener") {
      return this.createFastenerLineItem(entity, document, page);
    }

    return null;
  }

  /**
   * Create a wall line item from a wall entity
   */
  private createWallLineItem(entity: any, document: ProjectDocument, page: any): any {
    const props = entity.properties || {};
    
    return {
      itemId: `${entity.type.toUpperCase()}_${props.studSize || 'STUD'}`,
      uom: "EA",
      qty: this.calculateStudCount(props.length, props.studSpacing),
      material: {
        spec: props.studSize || "2x4",
        grade: props.grade || "No.2",
        species: props.species || "SPF",
        treatment: props.treatment || "",
        thickness: props.thickness || 0,
        width: props.width || 0,
        height: props.height || 0,
        length: props.length || 0,
      },
      context: {
        scope: props.wallType || "wall",
        wallType: entity.id,
        level: entity.location?.level || "UNKNOWN",
        sheetRef: page.sheetId,
        viewRef: page.title,
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [
        `Stud spacing: ${props.studSpacing || 16}" o.c.`,
        `Wall height: ${props.height || 8}'`,
        `Corner studs: ${props.cornerStudCount || 3}`,
      ],
      confidence: entity.confidence || 0.8,
      evidenceRefs: [{
        documentId: document.id,
        pageNumber: page.pageNumber,
        coordinates: entity.evidenceBox,
        description: `Wall entity: ${entity.type}`,
      }],
      quantificationRule: {
        ruleType: "stud_count",
        description: "Stud count = ceil(length / spacing) + corner studs",
        formula: `ceil(${props.length || 0} / ${props.studSpacing || 16}) + ${props.cornerStudCount || 3}`,
        assumptions: ["Standard stud spacing", "Corner stud count from typical details"],
        source: page.sheetId,
      },
    };
  }

  /**
   * Create an opening line item from an opening entity
   */
  private createOpeningLineItem(entity: any, document: ProjectDocument, page: any): any {
    const props = entity.properties || {};
    
    return {
      itemId: `${entity.type.toUpperCase()}_${props.openingType || 'OPENING'}`,
      uom: "EA",
      qty: 1,
      material: {
        spec: props.headerSize || "2x8",
        grade: props.grade || "No.2",
        species: props.species || "SPF",
        treatment: props.treatment || "",
        thickness: props.thickness || 0,
        width: props.width || 0,
        height: props.height || 0,
        length: props.roughOpening || 0,
        plyCount: props.headerPlyCount || 2,
      },
      context: {
        scope: "opening",
        wallType: "",
        level: entity.location?.level || "UNKNOWN",
        sheetRef: page.sheetId,
        viewRef: page.title,
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [
        `Header size: ${props.headerSize || "2x8"}`,
        `Ply count: ${props.headerPlyCount || 2}`,
        `Rough opening: ${props.roughOpening || 0}"`,
      ],
      confidence: entity.confidence || 0.8,
      evidenceRefs: [{
        documentId: document.id,
        pageNumber: page.pageNumber,
        coordinates: entity.evidenceBox,
        description: `Opening entity: ${entity.type}`,
      }],
      quantificationRule: {
        ruleType: "opening_count",
        description: "Count of openings requiring headers",
        formula: "1",
        assumptions: ["Each opening requires one header"],
        source: page.sheetId,
      },
    };
  }

  /**
   * Create a sheathing line item from a sheathing entity
   */
  private createSheathingLineItem(entity: any, document: ProjectDocument, page: any): any {
    const props = entity.properties || {};
    
    return {
      itemId: `${entity.type.toUpperCase()}_${props.material || 'SHEATHING'}`,
      uom: "SF",
      qty: this.calculateSheathingArea(props.length, props.height, props.openings),
      material: {
        spec: props.material || "plywood",
        grade: props.grade || "STRUCT 1",
        thickness: props.thickness || 0.5,
        width: props.width || 0,
        height: props.height || 0,
        length: props.length || 0,
        sheathingGrade: props.grade || "STRUCT 1",
        edgeSpacing: props.edgeSpacing || "6\"",
        fieldSpacing: props.fieldSpacing || "12\"",
      },
      context: {
        scope: "sheathing",
        wallType: "",
        level: entity.location?.level || "UNKNOWN",
        sheetRef: page.sheetId,
        viewRef: page.title,
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [
        `Material: ${props.material || "plywood"}`,
        `Thickness: ${props.thickness || 0.5}"`,
        `Grade: ${props.grade || "STRUCT 1"}`,
        `Nailing: ${props.edgeSpacing || "6"}" edge, ${props.fieldSpacing || "12"}" field`,
      ],
      confidence: entity.confidence || 0.8,
      evidenceRefs: [{
        documentId: document.id,
        pageNumber: page.pageNumber,
        coordinates: entity.evidenceBox,
        description: `Sheathing entity: ${entity.type}`,
      }],
      quantificationRule: {
        ruleType: "sheathing_area",
        description: "Sheathing area = wall area - openings",
        formula: `${props.length || 0} × ${props.height || 0} - ${props.openings || 0}`,
        assumptions: ["Openings > 4 SF subtracted", "Standard sheet sizes"],
        source: page.sheetId,
      },
    };
  }

  /**
   * Create a connector line item from a connector entity
   */
  private createConnectorLineItem(entity: any, document: ProjectDocument, page: any): any {
    const props = entity.properties || {};
    
    return {
      itemId: `${entity.type.toUpperCase()}_${props.connectorType || 'CONNECTOR'}`,
      uom: "EA",
      qty: props.quantity || 1,
      material: {
        spec: props.connectorType || "connector",
        grade: props.grade || "",
        species: props.material || "steel",
        treatment: props.treatment || "",
        thickness: props.thickness || 0,
        width: props.width || 0,
        height: props.height || 0,
        length: props.length || 0,
        connectorType: props.connectorType || "connector",
      },
      context: {
        scope: "connector",
        wallType: "",
        level: entity.location?.level || "UNKNOWN",
        sheetRef: page.sheetId,
        viewRef: page.title,
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [
        `Type: ${props.connectorType || "connector"}`,
        `Size: ${props.size || "standard"}`,
        `Material: ${props.material || "steel"}`,
      ],
      confidence: entity.confidence || 0.8,
      evidenceRefs: [{
        documentId: document.id,
        pageNumber: page.pageNumber,
        coordinates: entity.evidenceBox,
        description: `Connector entity: ${entity.type}`,
      }],
      quantificationRule: {
        ruleType: "connector_count",
        description: "Count of connectors required",
        formula: `${props.quantity || 1}`,
        assumptions: ["Quantity from schedule or detail"],
        source: page.sheetId,
      },
    };
  }

  /**
   * Create a fastener line item from a fastener entity
   */
  private createFastenerLineItem(entity: any, document: ProjectDocument, page: any): any {
    const props = entity.properties || {};
    
    return {
      itemId: `${entity.type.toUpperCase()}_${props.fastenerType || 'FASTENER'}`,
      uom: "EA",
      qty: props.quantity || 0,
      material: {
        spec: props.fastenerType || "nail",
        grade: props.grade || "",
        species: props.material || "steel",
        treatment: props.treatment || "",
        thickness: props.thickness || 0,
        width: props.width || 0,
        height: props.height || 0,
        length: props.length || 0,
        fastenerType: props.fastenerType || "nail",
        fastenerSize: props.size || "",
      },
      context: {
        scope: "fastener",
        wallType: "",
        level: entity.location?.level || "UNKNOWN",
        sheetRef: page.sheetId,
        viewRef: page.title,
        bbox: [0, 0, 0, 0],
        sourceNotes: [],
      },
      assumptions: [
        `Type: ${props.fastenerType || "nail"}`,
        `Size: ${props.size || "standard"}`,
        `Spacing: ${props.spacing || "standard"}`,
        `Galvanized: ${props.galvanized || false}`,
      ],
      confidence: entity.confidence || 0.8,
      evidenceRefs: [{
        documentId: document.id,
        pageNumber: page.pageNumber,
        coordinates: entity.evidenceBox,
        description: `Fastener entity: ${entity.type}`,
      }],
      quantificationRule: {
        ruleType: "fastener_count",
        description: "Count of fasteners required",
        formula: `${props.quantity || 0}`,
        assumptions: ["Quantity from nailing schedule"],
        source: page.sheetId,
      },
    };
  }

  /**
   * Calculate stud count based on wall length and spacing
   */
  private calculateStudCount(length: number, spacing: number): number {
    if (!length || !spacing) return 0;
    return Math.ceil(length / spacing) + 2; // +2 for end studs
  }

  /**
   * Calculate sheathing area with opening subtractions
   */
  private calculateSheathingArea(length: number, height: number, openings: number): number {
    if (!length || !height) return 0;
    const totalArea = length * height;
    return totalArea - (openings || 0);
  }

  async processMultipleDocuments(
    projectId: string,
    documentIds: string[],
    onProgress?: (documentIndex: number, progress: number) => void,
  ): Promise<string> {
    const store = useConstructionStore.getState();
    const project = store.projects.find((p) => p.id === projectId);

    if (!project) {
      throw new Error("Project not found");
    }

    const documents = documentIds
      .map((id) => project.documents.find((d) => d.id === id))
      .filter((d): d is ProjectDocument => !!d);

    if (documents.length === 0) {
      throw new Error("No valid documents found");
    }

    try {
      store.setProcessingStatus(true, 0);
      this.analysisService = new PDFAnalysisService(store.constructionStandards);

      const analysisResults = await this.analysisService.batchAnalyzeDocuments(
        documents,
        store.constructionStandards.wasteFactors,
        (docIndex, progress) => {
          onProgress?.(docIndex, progress);
          const overall = ((docIndex * 100) + progress) / documents.length;
          store.setProcessingStatus(true, overall);
        },
      );

      const combinedResult = this.analysisService.combineAnalysisResults(analysisResults);

      const takeoff: Omit<Takeoff, "id" | "createdAt" | "updatedAt"> = {
        project: combinedResult.projectInfo,
        wallTypes: [],
        lineItems: combinedResult.lineItems,
        connectorSchedules: [],
        fastenerSchedules: [],
        joistSystems: [],
        roofFraming: [],
        sheathingSystems: [],
        flags: combinedResult.flags,
        confidence: combinedResult.confidence,
      };

      const takeoffId = store.addTakeoff(projectId, takeoff);

      if (combinedResult.projectInfo.name !== "Unknown Project") {
        const updates: any = {};
        if (project.name === "Untitled Project" || !project.name) {
          updates.name = combinedResult.projectInfo.name;
        }
        if (!project.address && combinedResult.projectInfo.address) {
          updates.address = combinedResult.projectInfo.address;
        }
        if (combinedResult.projectInfo.levels.length > 0) {
          updates.levels = [...new Set([...project.levels, ...combinedResult.projectInfo.levels])];
        }
        if (Object.keys(updates).length > 0) {
          store.updateProject(projectId, updates);
        }
      }

      documents.forEach((doc) => {
        store.updateDocument(doc.id, { processingStatus: "completed", processed: true });
      });

      store.setProcessingStatus(false, 0);
      return takeoffId;
    } catch (error) {
      documents.forEach((doc) => {
        store.updateDocument(doc.id, { processingStatus: "failed" });
      });
      store.setProcessingStatus(false, 0);
      throw error;
    }
  }

  async generateTakeoffFromProcessedDocuments(
    projectId: string,
    onProgress?: (progress: number) => void,
  ): Promise<string> {
    const store = useConstructionStore.getState();
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) throw new Error("Project not found");

    const processed = project.documents.filter((d) => d.processed).map((d) => d.id);
    if (processed.length === 0) {
      throw new Error("No processed documents found. Please process documents first.");
    }
    return this.processMultipleDocuments(projectId, processed, (i, p) => onProgress?.(p));
  }
}

export const documentProcessingService = new DocumentProcessingService();