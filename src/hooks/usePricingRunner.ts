import { useState, useCallback } from "react";
import { usePricingStore } from "../state/pricingStore";
import { pricingOrchestrator } from "../pricing";
import { TakeoffLineItem } from "../types/construction";

export const usePricingRunner = (projectId: string) => {
  const [isRunning, setIsRunning] = useState(false);
  const { status, error, runPricing, clearError } = usePricingStore();
  
  const runPricingForProject = useCallback(async (lineItems: TakeoffLineItem[]) => {
    setIsRunning(true);
    try {
      // Backend handles all options automatically - no user input needed
      await runPricing(projectId);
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
    runPricingForProject,
    cancelPricing,
    clearError
  };
};