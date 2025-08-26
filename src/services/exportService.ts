import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Takeoff, Project, TakeoffLineItem } from "../types/construction";
import { PricingComparison } from "../pricing/types";
import { useConstructionStore } from "../state/constructionStore";

export interface ExportOptions {
  format: "json" | "csv" | "summary" | "pricing_comparison";
  includeEvidence: boolean;
  includeAssumptions: boolean;
  includeFlags: boolean;
  includePricing?: boolean;
}

export class ExportService {
  async exportTakeoff(
    takeoff: Takeoff,
    project: Project,
    options: ExportOptions,
    pricingComparisons?: PricingComparison[]
  ): Promise<void> {
    try {
      let content: string;
      let filename: string;
      let mimeType: string;

      switch (options.format) {
        case "json":
          content = this.generateJSONExport(takeoff, project, options);
          filename = `${this.sanitizeFilename(project.name)}_takeoff_${takeoff.id}.json`;
          mimeType = "application/json";
          break;
        case "csv":
          content = this.generateCSVExport(takeoff, project, options);
          filename = `${this.sanitizeFilename(project.name)}_takeoff_${takeoff.id}.csv`;
          mimeType = "text/csv";
          break;
        case "summary":
          content = this.generateSummaryExport(takeoff, project, options);
          filename = `${this.sanitizeFilename(project.name)}_takeoff_summary_${takeoff.id}.txt`;
          mimeType = "text/plain";
          break;
        case "pricing_comparison":
          content = this.generatePricingComparisonExport(takeoff, project, options, pricingComparisons || []);
          filename = `${this.sanitizeFilename(project.name)}_pricing_comparison_${takeoff.id}.csv`;
          mimeType = "text/csv";
          break;
        default:
          throw new Error("Unsupported export format");
      }

      // Write to temporary file
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, content, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      // Share the file
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType,
          dialogTitle: `Export Takeoff - ${project.name}`,
        });
      } else {
        throw new Error("Sharing is not available on this device");
      }

      // Clean up temporary file
      setTimeout(async () => {
        try {
          await FileSystem.deleteAsync(fileUri, { idempotent: true });
        } catch (error) {
          console.warn("Failed to clean up temporary file:", error);
        }
      }, 5000);

    } catch (error) {
      console.error("Export error:", error);
      throw new Error(`Failed to export takeoff: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }

  private generateJSONExport(
    takeoff: Takeoff,
    project: Project,
    options: ExportOptions
  ): string {
    const exportData = {
      project: {
        id: project.id,
        name: project.name,
        address: project.address,
        levels: project.levels,
        exportDate: new Date().toISOString(),
      },
      takeoff: {
        id: takeoff.id,
        createdAt: takeoff.createdAt,
        updatedAt: takeoff.updatedAt,
        confidence: takeoff.confidence,
        // wasteRules are stored in construction standards, not in takeoff
        lineItems: takeoff.lineItems.map(item => ({
          ...item,
          evidenceRefs: options.includeEvidence ? item.evidenceRefs : undefined,
          assumptions: options.includeAssumptions ? item.assumptions : undefined,
        })),
        flags: options.includeFlags ? takeoff.flags : undefined,
      },
      exportOptions: options,
    };

    return JSON.stringify(exportData, null, 2);
  }

  private generateCSVExport(
    takeoff: Takeoff,
    project: Project,
    options: ExportOptions
  ): string {
    const headers = [
      "Item ID",
      "Quantity",
      "Unit",
      "Material Spec",
      "Grade",
      "Scope",
      "Level",
      "Sheet Ref",
      "Confidence",
    ];

    if (options.includeAssumptions) {
      headers.push("Assumptions");
    }

    if (options.includeEvidence) {
      headers.push("Evidence");
    }

    const rows = [headers.join(",")];

    takeoff.lineItems.forEach(item => {
      const row = [
        this.escapeCSV(item.itemId),
        item.qty.toString(),
        item.uom,
        this.escapeCSV(item.material.spec),
        this.escapeCSV(item.material.grade),
        this.escapeCSV(item.context.scope),
        this.escapeCSV(item.context.level),
        this.escapeCSV(item.context.sheetRef),
        (item.confidence * 100).toFixed(1) + "%",
      ];

      if (options.includeAssumptions) {
        row.push(this.escapeCSV(item.assumptions.join("; ")));
      }

      if (options.includeEvidence) {
        const evidence = item.evidenceRefs
          .map(ref => `${ref.description} (Page ${ref.pageNumber})`)
          .join("; ");
        row.push(this.escapeCSV(evidence));
      }

      rows.push(row.join(","));
    });

    // Add project info header
    const projectInfo = [
      `# Takeoff Export - ${project.name}`,
      `# Address: ${project.address || "Not specified"}`,
      `# Export Date: ${new Date().toLocaleDateString()}`,
      `# Takeoff ID: ${takeoff.id}`,
      `# Overall Confidence: ${(takeoff.confidence * 100).toFixed(1)}%`,
      `# Total Line Items: ${takeoff.lineItems.length}`,
      "",
    ];

    return projectInfo.join("\n") + rows.join("\n");
  }

  private generateSummaryExport(
    takeoff: Takeoff,
    project: Project,
    options: ExportOptions
  ): string {
    const lines = [
      "CONSTRUCTION TAKEOFF SUMMARY",
      "=" .repeat(50),
      "",
      `Project: ${project.name}`,
      `Address: ${project.address || "Not specified"}`,
      `Export Date: ${new Date().toLocaleDateString()}`,
      `Takeoff ID: ${takeoff.id}`,
      `Overall Confidence: ${(takeoff.confidence * 100).toFixed(1)}%`,
      "",
      "SUMMARY BY MATERIAL TYPE",
      "-" .repeat(30),
    ];

    // Group items by material type
    const materialGroups = this.groupLineItemsByMaterial(takeoff.lineItems);
    
    Object.entries(materialGroups).forEach(([materialType, items]) => {
      lines.push(`\n${materialType.toUpperCase()}:`);
      
      const totalQty = items.reduce((sum, item) => {
        // Only sum if same unit of measure
        const firstUom = items[0].uom;
        return item.uom === firstUom ? sum + item.qty : sum;
      }, 0);
      
      const avgConfidence = items.reduce((sum, item) => sum + item.confidence, 0) / items.length;
      
      lines.push(`  Total Quantity: ${totalQty} ${items[0].uom}`);
      lines.push(`  Average Confidence: ${(avgConfidence * 100).toFixed(1)}%`);
      lines.push(`  Line Items: ${items.length}`);
    });

    // Add detailed line items
    lines.push("\n\nDETAILED LINE ITEMS");
    lines.push("-" .repeat(30));

    takeoff.lineItems.forEach((item, index) => {
      lines.push(`\n${index + 1}. ${item.itemId}`);
      lines.push(`   Quantity: ${item.qty} ${item.uom}`);
      lines.push(`   Material: ${item.material.spec} ${item.material.grade}`);
      lines.push(`   Location: ${item.context.level} - ${item.context.scope}`);
      lines.push(`   Reference: ${item.context.sheetRef}`);
      lines.push(`   Confidence: ${(item.confidence * 100).toFixed(1)}%`);
      
      if (options.includeAssumptions && item.assumptions.length > 0) {
        lines.push(`   Assumptions: ${item.assumptions.join(", ")}`);
      }
    });

    // Add flags if requested
    if (options.includeFlags && takeoff.flags.length > 0) {
      lines.push("\n\nFLAGS AND ISSUES");
      lines.push("-" .repeat(30));
      
      takeoff.flags.forEach((flag, index) => {
        lines.push(`\n${index + 1}. ${flag.type.replace(/_/g, " ")} (${flag.severity.toUpperCase()})`);
        lines.push(`   ${flag.message}`);
        if (flag.sheets.length > 0) {
          lines.push(`   Sheets: ${flag.sheets.join(", ")}`);
        }
      });
    }

    // Add waste factors from construction standards
    const constructionStandards = useConstructionStore.getState().constructionStandards;
    lines.push("\n\nWASTE FACTORS APPLIED");
    lines.push("-" .repeat(30));
    lines.push(`Studs: ${constructionStandards.wasteFactors.studsPct}%`);
    lines.push(`Plates: ${constructionStandards.wasteFactors.platesPct}%`);
    lines.push(`Sheathing: ${constructionStandards.wasteFactors.sheathingPct}%`);
    lines.push(`Blocking: ${constructionStandards.wasteFactors.blockingPct}%`);
    lines.push(`Fasteners: ${constructionStandards.wasteFactors.fastenersPct}%`);

    return lines.join("\n");
  }

  private generatePricingComparisonExport(
    takeoff: Takeoff,
    project: Project,
    _options: ExportOptions,
    pricingComparisons: PricingComparison[]
  ): string {
    const headers = [
      "Item ID",
      "Material Spec",
      "Quantity",
      "Unit",
      "Live Retail Price",
      "Live Retail Supplier",
      "Baseline Price",
      "Price Delta ($)",
      "Price Delta (%)",
      "Recommended Option",
      "Confidence",
      "Availability",
      "Lead Time (days)",
      "Location",
      "CCI Factor"
    ];

    const rows = [headers.join(",")];

    // Add project info header
    const projectInfo = [
      `# Pricing Comparison Export - ${project.name}`,
      `# Address: ${project.address || "Not specified"}`,
      `# Export Date: ${new Date().toLocaleDateString()}`,
      `# Takeoff ID: ${takeoff.id}`,
      `# Total Comparisons: ${pricingComparisons.length}`,
      "",
    ];

    pricingComparisons.forEach(comparison => {
      const row = [
        this.escapeCSV(comparison.lineItemId),
        this.escapeCSV(comparison.materialSpec),
        comparison.quantity.toString(),
        comparison.unit,
        comparison.liveRetail.bestQuote.totalPrice.toFixed(2),
        this.escapeCSV(comparison.liveRetail.bestQuote.supplierName),
        comparison.baseline.cciAdjustedPrice.toFixed(2),
        comparison.delta.absolute.toFixed(2),
        comparison.delta.percentage.toFixed(1) + "%",
        comparison.recommendation.preferredOption.replace("_", " "),
        (comparison.overallConfidence * 100).toFixed(1) + "%",
        comparison.liveRetail.marketAvailability.replace("_", " "),
        comparison.liveRetail.bestQuote.leadTime.toString(),
        `${comparison.location.city}, ${comparison.location.state}`,
        comparison.location.costIndex.toFixed(2)
      ];

      rows.push(row.join(","));
    });

    // Add summary statistics
    if (pricingComparisons.length > 0) {
      const totalLiveRetail = pricingComparisons.reduce((sum, c) => sum + c.liveRetail.bestQuote.totalPrice, 0);
      const totalBaseline = pricingComparisons.reduce((sum, c) => sum + c.baseline.cciAdjustedPrice, 0);
      const avgConfidence = pricingComparisons.reduce((sum, c) => sum + c.overallConfidence, 0) / pricingComparisons.length;
      
      const summaryRows = [
        "",
        "# SUMMARY STATISTICS",
        `# Total Live Retail: $${totalLiveRetail.toFixed(2)}`,
        `# Total Baseline: $${totalBaseline.toFixed(2)}`,
        `# Potential Savings: $${Math.abs(totalBaseline - totalLiveRetail).toFixed(2)}`,
        `# Average Confidence: ${(avgConfidence * 100).toFixed(1)}%`,
        `# Items Analyzed: ${pricingComparisons.length}`,
      ];
      
      rows.push(...summaryRows);
    }

    return projectInfo.join("\n") + rows.join("\n");
  }

  private groupLineItemsByMaterial(lineItems: TakeoffLineItem[]): Record<string, TakeoffLineItem[]> {
    const groups: Record<string, TakeoffLineItem[]> = {};
    
    lineItems.forEach(item => {
      const materialType = this.getMaterialType(item.itemId);
      if (!groups[materialType]) {
        groups[materialType] = [];
      }
      groups[materialType].push(item);
    });
    
    return groups;
  }

  private getMaterialType(itemId: string): string {
    const id = itemId.toLowerCase();
    if (id.includes("stud")) return "studs";
    if (id.includes("plate")) return "plates";
    if (id.includes("sheath")) return "sheathing";
    if (id.includes("header")) return "headers";
    if (id.includes("block")) return "blocking";
    if (id.includes("nail") || id.includes("screw") || id.includes("fastener")) return "fasteners";
    if (id.includes("connector") || id.includes("strap") || id.includes("anchor")) return "connectors";
    return "other";
  }

  private escapeCSV(value: string): string {
    if (value.includes(",") || value.includes("\"") || value.includes("\n")) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private sanitizeFilename(filename: string): string {
    return filename
      .replace(/[^a-zA-Z0-9\-_\s]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 50);
  }

  async exportMultipleTakeoffs(
    takeoffs: Takeoff[],
    project: Project,
    options: ExportOptions
  ): Promise<void> {
    if (takeoffs.length === 0) {
      throw new Error("No takeoffs to export");
    }

    if (takeoffs.length === 1) {
      return this.exportTakeoff(takeoffs[0], project, options);
    }

    // For multiple takeoffs, create a combined export
    const combinedData = {
      project: {
        id: project.id,
        name: project.name,
        address: project.address,
        levels: project.levels,
        exportDate: new Date().toISOString(),
      },
      takeoffs: takeoffs.map(takeoff => ({
        id: takeoff.id,
        createdAt: takeoff.createdAt,
        confidence: takeoff.confidence,
        lineItemCount: takeoff.lineItems.length,
        flagCount: takeoff.flags.length,
        lineItems: options.format === "json" ? takeoff.lineItems : undefined,
        flags: options.format === "json" && options.includeFlags ? takeoff.flags : undefined,
      })),
      summary: {
        totalTakeoffs: takeoffs.length,
        totalLineItems: takeoffs.reduce((sum, t) => sum + t.lineItems.length, 0),
        totalFlags: takeoffs.reduce((sum, t) => sum + t.flags.length, 0),
        averageConfidence: takeoffs.reduce((sum, t) => sum + t.confidence, 0) / takeoffs.length,
      },
    };

    const content = JSON.stringify(combinedData, null, 2);
    const filename = `${this.sanitizeFilename(project.name)}_multiple_takeoffs.json`;
    
    const fileUri = `${FileSystem.documentDirectory}${filename}`;
    await FileSystem.writeAsStringAsync(fileUri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        mimeType: "application/json",
        dialogTitle: `Export Multiple Takeoffs - ${project.name}`,
      });
    }

    // Clean up
    setTimeout(async () => {
      try {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
      } catch (error) {
        console.warn("Failed to clean up temporary file:", error);
      }
    }, 5000);
  }
}

export const exportService = new ExportService();