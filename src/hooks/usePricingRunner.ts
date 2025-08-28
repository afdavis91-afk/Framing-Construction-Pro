import { useState, useCallback } from "react";
import { usePricingStore } from "../state/pricingStore";
import { pricingOrchestrator } from "../pricing";
import { TakeoffLineItem } from "../types/construction";

export const usePricingRunner = (projectId: string) => {
  const [isRunning, setIsRunning] = useState(false);
  const { options, status, error, runPricing, clearError } = usePricingStore();
  
  const runPricingForProject = useCallback(async (lineItems: TakeoffLineItem[]) => {
    setIsRunning(true);
    try {
      await runPricing(projectId);
      // TODO: Implement actual pricing logic using pricingOrchestrator
    } finally {
      setIsRunning(false);
    }
  }, [projectId, runPricing]);
  
  const cancelPricing = useCallback(() => {
    // TODO: Implement cancellation logic
    setIsRunning(false);
  }, []);
  
  return {
    isRunning,
    status,
    error,
    options,
    runPricingForProject,
    cancelPricing,
    clearError
  };
};
