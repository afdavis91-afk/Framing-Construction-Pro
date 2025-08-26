import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { createRobustJSONStorage } from "../utils/storageUtils";

interface SettingsState {
  enableDrawingAnalysis: boolean;
  setEnableDrawingAnalysis: (value: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      enableDrawingAnalysis: true,
      setEnableDrawingAnalysis: (value) => set({ enableDrawingAnalysis: value }),
    }),
    {
      name: "settings-storage",
      storage: createJSONStorage(() =>
        createRobustJSONStorage({
          validateState: (state) => {
            if (typeof state !== "object" || state === null) return false;
            const s = state as Partial<SettingsState>;
            return typeof s.enableDrawingAnalysis === "boolean";
          },
          onError: (error, key) => {
            console.warn(`[SettingsStore] Storage error for ${key}:`, error.message);
          },
        })
      ),
      partialize: (state) => ({
        enableDrawingAnalysis: state.enableDrawingAnalysis,
      }),
    }
  )
);
