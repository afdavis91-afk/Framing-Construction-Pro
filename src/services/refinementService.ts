import { TakeoffLineItem, RefinementChange, RefinementStatus } from '../types/construction';
import { useConstructionStore } from '../state/constructionStore';

export interface RefinementResult {
  success: boolean;
  updatedLineItems: TakeoffLineItem[];
  appliedChanges: RefinementChange[];
  errors: string[];
}

export class RefinementService {
  /**
   * Apply refinements to line items and update the takeoff
   */
  static async applyRefinements(
    projectId: string,
    takeoffId: string,
    lineItems: TakeoffLineItem[],
    refinements: RefinementChange[]
  ): Promise<RefinementResult> {
    const result: RefinementResult = {
      success: true,
      updatedLineItems: [...lineItems],
      appliedChanges: [],
      errors: []
    };

    try {
      // Group refinements by line item
      const refinementsByItem = refinements.reduce((acc, refinement) => {
        if (!acc[refinement.materialLineId]) {
          acc[refinement.materialLineId] = [];
        }
        acc[refinement.materialLineId].push(refinement);
        return acc;
      }, {} as Record<string, RefinementChange[]>);

      // Apply refinements to each line item
      for (const [itemId, itemRefinements] of Object.entries(refinementsByItem)) {
        const lineItemIndex = result.updatedLineItems.findIndex(item => item.itemId === itemId);
        if (lineItemIndex === -1) {
          result.errors.push(`Line item ${itemId} not found`);
          continue;
        }

        const lineItem = result.updatedLineItems[lineItemIndex];
        const updatedItem = { ...lineItem };

        // Apply each refinement
        for (const refinement of itemRefinements) {
          try {
            this.applyRefinementToItem(updatedItem, refinement);
            result.appliedChanges.push(refinement);
          } catch (error) {
            result.errors.push(`Failed to apply refinement to ${itemId}: ${error}`);
          }
        }

        result.updatedLineItems[lineItemIndex] = updatedItem;
      }

      // Update the takeoff in the store
      if (result.success && result.appliedChanges.length > 0) {
        const { updateTakeoff } = useConstructionStore.getState();
        updateTakeoff(takeoffId, {
          lineItems: result.updatedLineItems
        });
      }

    } catch (error) {
      result.success = false;
      result.errors.push(`Failed to apply refinements: ${error}`);
    }

    return result;
  }

  /**
   * Apply a single refinement to a line item
   */
  private static applyRefinementToItem(
    lineItem: TakeoffLineItem,
    refinement: RefinementChange
  ): void {
    const { field, newValue } = refinement;

    // Navigate to the nested field and update it
    const fieldPath = field.split('.');
    let current: any = lineItem;
    
    for (let i = 0; i < fieldPath.length - 1; i++) {
      if (current[fieldPath[i]] === undefined) {
        current[fieldPath[i]] = {};
      }
      current = current[fieldPath[i]];
    }

    const finalField = fieldPath[fieldPath.length - 1];
    current[finalField] = newValue;

    // Update the refinement status
    if (!lineItem.material.refinement) {
      lineItem.material.refinement = {};
    }
    
    // Store the refinement in the material
    (lineItem.material.refinement as any)[finalField] = newValue;
  }

  /**
   * Validate refinements before applying
   */
  static validateRefinements(
    lineItems: TakeoffLineItem[],
    refinements: RefinementChange[]
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (const refinement of refinements) {
      const lineItem = lineItems.find(item => item.itemId === refinement.materialLineId);
      if (!lineItem) {
        errors.push(`Line item ${refinement.materialLineId} not found`);
        continue;
      }

      // Validate field path exists
      const fieldPath = refinement.field.split('.');
      let current: any = lineItem;
      
      for (const field of fieldPath) {
        if (current[field] === undefined) {
          errors.push(`Field path '${refinement.field}' does not exist in line item ${refinement.materialLineId}`);
          break;
        }
        current = current[field];
      }

      // Validate value type
      if (refinement.newValue !== undefined && refinement.newValue !== null) {
        const expectedType = typeof current;
        const actualType = typeof refinement.newValue;
        if (expectedType !== actualType) {
          errors.push(`Field '${refinement.field}' expects ${expectedType}, got ${actualType}`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Get refinement summary for a takeoff
   */
  static getRefinementSummary(
    lineItems: TakeoffLineItem[],
    refinements: RefinementChange[]
  ): {
    totalRefinements: number;
    refinedItems: number;
    pendingItems: number;
    categories: Record<string, number>;
  } {
    const refinedItemIds = new Set(refinements.map(r => r.materialLineId));
    const categories: Record<string, number> = {};

    refinements.forEach(refinement => {
      const category = refinement.field.split('.')[0];
      categories[category] = (categories[category] || 0) + 1;
    });

    return {
      totalRefinements: refinements.length,
      refinedItems: refinedItemIds.size,
      pendingItems: lineItems.length - refinedItemIds.size,
      categories
    };
  }
}
