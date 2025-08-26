import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { createRobustJSONStorage } from "../utils/storageUtils";

interface SettingsState {
  enableDrawingAnalysis: boolean;
  enableVisionAnalysis: boolean;
  setEnableDrawingAnalysis: (value: boolean) => void;
  setEnableVisionAnalysis: (value: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      enableDrawingAnalysis: true,
      enableVisionAnalysis: true,
      setEnableDrawingAnalysis: (value) => set({ enableDrawingAnalysis: value }),
      setEnableVisionAnalysis: (value) => set({ enableVisionAnalysis: value }),
    }),
    {
      name: "settings-storage",
      storage: createJSONStorage(() =>
        createRobustJSONStorage({
          validateState: (state) => {
            if (typeof state !== "object" || state === null) return false;
            const s = state as Partial<SettingsState>;
            return typeof s.enableDrawingAnalysis === "boolean" && 
                   typeof s.enableVisionAnalysis === "boolean";
          },
          onError: (error, key) => {
            console.warn(`[SettingsStore] Storage error for ${key}:`, error.message);
          },
        })
      ),
      partialize: (state) => ({
        enableDrawingAnalysis: state.enableDrawingAnalysis,
        enableVisionAnalysis: state.enableVisionAnalysis,
      }),
    }
  )
);
