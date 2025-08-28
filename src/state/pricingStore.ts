import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type CostOptions = {
  priceAsOf?: string;
  minAccept: number;
  maxConcurrent: number;
  retries: number;
  timeoutMs: number;
  vendorPrefs?: string[];
  currency: "USD" | string;
  fxRate?: number;
};

export type PricingStatus = "idle" | "running" | "success" | "error";

export type PricingResult = {
  projectId: string;
  asOfISO: string;
  lines: Array<{
    materialId: string;
    unitPrice: number;
    vendor: string;
    priceAsOfUsed: string;
    currency: string;
    score: number;
  }>;
  providerMeta?: Record<string, unknown>;
};

interface PricingStore {
  // State
  options: CostOptions;
  status: PricingStatus;
  error?: string;
  lastResultByProject: Record<string, PricingResult>;
  
  // Actions
  setOptions: (p: Partial<CostOptions>) => void;
  runPricing: (projectId: string) => Promise<void>;
  clearError: () => void;
  setPricingResult: (projectId: string, result: PricingResult) => void;
}

const defaultOptions: CostOptions = {
  minAccept: 0.8,
  maxConcurrent: 5,
  retries: 3,
  timeoutMs: 30000,
  currency: "USD"
};

export const usePricingStore = create<PricingStore>()(
  persist(
    (set, get) => ({
      options: defaultOptions,
      status: "idle",
      error: undefined,
      lastResultByProject: {},
      
      setOptions: (newOptions) =>
        set((state) => ({
          options: { ...state.options, ...newOptions }
        })),
      
      runPricing: async (projectId: string) => {
        set({ status: "running", error: undefined });
        try {
          // TODO: Implement actual pricing logic
          // This will call providerRunner.getBestQuotes
          
          // Mock result for testing
          const mockResult: PricingResult = {
            projectId,
            asOfISO: new Date().toISOString(),
            lines: [
              {
                materialId: "2x4-stud-8ft",
                unitPrice: 3.45,
                vendor: "Home Depot",
                priceAsOfUsed: new Date().toISOString(),
                currency: "USD",
                score: 0.95
              },
              {
                materialId: "plywood-4x8-1/2",
                unitPrice: 28.99,
                vendor: "Lowes",
                priceAsOfUsed: new Date().toISOString(),
                currency: "USD",
                score: 0.92
              }
            ]
          };
          
          set((state) => ({
            status: "success",
            lastResultByProject: {
              ...state.lastResultByProject,
              [projectId]: mockResult
            }
          }));
        } catch (error) {
          set({ 
            status: "error", 
            error: error instanceof Error ? error.message : "Unknown error" 
          });
        }
      },
      
      clearError: () => set({ error: undefined }),
      
      setPricingResult: (projectId: string, result: PricingResult) =>
        set((state) => ({
          lastResultByProject: {
            ...state.lastResultByProject,
            [projectId]: result
          }
        }))
    }),
    {
      name: "pricing-store",
      storage: createJSONStorage(() => AsyncStorage)
    }
  )
);
