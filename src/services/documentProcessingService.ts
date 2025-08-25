import { PDFAnalysisService } from "./pdfAnalysisService";
import { useConstructionStore } from "../state/constructionStore";
import { ProjectDocument, Takeoff } from "../types/construction";

export class DocumentProcessingService {
  private analysisService: PDFAnalysisService;

  constructor() {
    // Initialize with default standards - will be updated when processing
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
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const store = useConstructionStore.getState();
    const project = store.projects.find(p => p.id === projectId);
    const document = project?.documents.find(d => d.id === documentId);

    if (!project || !document) {
      throw new Error("Project or document not found");
    }

    try {
      // Update processing status
      store.updateDocument(documentId, { processingStatus: "processing" });
      store.setProcessingStatus(true, 0);

      // Update analysis service with current standards
      this.analysisService = new PDFAnalysisService(store.constructionStandards);

      onProgress?.(10);

      // Analyze the document
      const analysisResult = await this.analysisService.analyzePDF(
        document,
        store.constructionStandards.wasteFactors,
        (progress) => {
          const adjustedProgress = 10 + (progress * 0.8); // 10-90%
          onProgress?.(adjustedProgress);
          store.setProcessingStatus(true, adjustedProgress);
        }
      );

      onProgress?.(90);

      // Create takeoff from analysis result
      const takeoff: Omit<Takeoff, "id"> = {
        projectId,
        createdAt: new Date(),
        updatedAt: new Date(),
        lineItems: analysisResult.lineItems,
        wasteRules: store.constructionStandards.wasteFactors,
        flags: analysisResult.flags,
        confidence: analysisResult.confidence,
      };

      // Add takeoff to project
      store.addTakeoff(projectId, takeoff);

      // Update project info if we got better data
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

      // Mark document as processed
      store.updateDocument(documentId, { 
        processingStatus: "completed", 
        processed: true 
      });

      onProgress?.(100);
      store.setProcessingStatus(false, 0);

    } catch (error) {
      console.error("Document processing error:", error);
      
      // Mark as failed
      store.updateDocument(documentId, { processingStatus: "failed" });
      store.setProcessingStatus(false, 0);
      
      throw error;
    }
  }

  async processMultipleDocuments(
    projectId: string,
    documentIds: string[],
    onProgress?: (documentIndex: number, progress: number) => void
  ): Promise<void> {
    const store = useConstructionStore.getState();
    const project = store.projects.find(p => p.id === projectId);

    if (!project) {
      throw new Error("Project not found");
    }

    const documents = documentIds
      .map(id => project.documents.find(d => d.id === id))
      .filter((doc): doc is ProjectDocument => doc !== undefined);

    if (documents.length === 0) {
      throw new Error("No valid documents found");
    }

    try {
      store.setProcessingStatus(true, 0);

      // Update analysis service with current standards
      this.analysisService = new PDFAnalysisService(store.constructionStandards);

      // Process documents in batch
      const analysisResults = await this.analysisService.batchAnalyzeDocuments(
        documents,
        store.constructionStandards.wasteFactors,
        (docIndex, progress) => {
          onProgress?.(docIndex, progress);
          const overallProgress = ((docIndex * 100) + progress) / documents.length;
          store.setProcessingStatus(true, overallProgress);
        }
      );

      // Combine results from all documents
      const combinedResult = this.analysisService.combineAnalysisResults(analysisResults);

      // Create comprehensive takeoff
      const takeoff: Omit<Takeoff, "id"> = {
        projectId,
        createdAt: new Date(),
        updatedAt: new Date(),
        lineItems: combinedResult.lineItems,
        wasteRules: store.constructionStandards.wasteFactors,
        flags: combinedResult.flags,
        confidence: combinedResult.confidence,
      };

      // Add takeoff to project
      store.addTakeoff(projectId, takeoff);

      // Update project info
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

      // Mark all documents as processed
      documents.forEach(doc => {
        store.updateDocument(doc.id, { 
          processingStatus: "completed", 
          processed: true 
        });
      });

      store.setProcessingStatus(false, 0);

    } catch (error) {
      console.error("Batch processing error:", error);
      
      // Mark all documents as failed
      documents.forEach(doc => {
        store.updateDocument(doc.id, { processingStatus: "failed" });
      });
      
      store.setProcessingStatus(false, 0);
      throw error;
    }
  }

  async generateTakeoffFromProcessedDocuments(
    projectId: string,
    onProgress?: (progress: number) => void
  ): Promise<string> {
    const store = useConstructionStore.getState();
    const project = store.projects.find(p => p.id === projectId);

    if (!project) {
      throw new Error("Project not found");
    }

    const processedDocuments = project.documents.filter(d => d.processed);

    if (processedDocuments.length === 0) {
      throw new Error("No processed documents found. Please process documents first.");
    }

    try {
      onProgress?.(10);

      // For now, we'll create a simple takeoff based on existing processed documents
      // In a real implementation, this would combine and reconcile data from multiple documents
      
      const takeoff: Omit<Takeoff, "id"> = {
        projectId,
        createdAt: new Date(),
        updatedAt: new Date(),
        lineItems: [], // Would be populated from document analysis
        wasteRules: store.constructionStandards.wasteFactors,
        flags: [
          {
            type: "ASSUMPTION",
            message: "Takeoff generated from processed documents. Review all quantities and assumptions.",
            severity: "medium",
            sheets: processedDocuments.map(d => d.name),
            resolved: false,
          },
        ],
        confidence: 0.75,
      };

      onProgress?.(90);

      const takeoffId = store.addTakeoff(projectId, takeoff);

      onProgress?.(100);

      return takeoffId;

    } catch (error) {
      console.error("Takeoff generation error:", error);
      throw error;
    }
  }
}

// Export singleton instance
export const documentProcessingService = new DocumentProcessingService();