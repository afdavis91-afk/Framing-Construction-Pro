import { PDFAnalysisService } from "./pdfAnalysisService";
import { useConstructionStore } from "../state/constructionStore";
import { ProjectDocument, Takeoff } from "../types/construction";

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

      const analysisResult = await this.analysisService.analyzePDF(
        document,
        store.constructionStandards.wasteFactors,
        (progress) => {
          const adjusted = 10 + progress * 0.8; // 10-90%
          onProgress?.(adjusted);
          store.setProcessingStatus(true, adjusted);
        },
        project.documents, // Pass all project documents for enrichment
      );

      onProgress?.(90);

      const takeoff: Omit<Takeoff, "id"> = {
        projectId,
        createdAt: new Date(),
        updatedAt: new Date(),
        lineItems: analysisResult.lineItems,
        wasteRules: store.constructionStandards.wasteFactors,
        flags: analysisResult.flags,
        confidence: analysisResult.confidence,
      };

      const takeoffId = store.addTakeoff(projectId, takeoff);

      if (analysisResult.projectInfo.name !== "Unknown Project") {
        const updates: any = {};
        if (project.name === "Untitled Project" || !project.name) {
          updates.name = analysisResult.projectInfo.name;
        }
        if (!project.address && analysisResult.projectInfo.address) {
          updates.address = analysisResult.projectInfo.address;
        }
        if (analysisResult.projectInfo.levels.length > 0) {
          updates.levels = [...new Set([...project.levels, ...analysisResult.projectInfo.levels])];
        }
        if (Object.keys(updates).length > 0) {
          store.updateProject(projectId, updates);
        }
      }

      store.updateDocument(documentId, { processingStatus: "completed", processed: true });
      onProgress?.(100);
      store.setProcessingStatus(false, 0);
      return takeoffId;
    } catch (error) {
      store.updateDocument(documentId, { processingStatus: "failed" });
      store.setProcessingStatus(false, 0);
      throw error;
    }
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

      const takeoff: Omit<Takeoff, "id"> = {
        projectId,
        createdAt: new Date(),
        updatedAt: new Date(),
        lineItems: combinedResult.lineItems,
        wasteRules: store.constructionStandards.wasteFactors,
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