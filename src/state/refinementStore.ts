import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { createRobustJSONStorage } from '../utils/storageUtils';
import { RefinementStatus, RefinementChange } from '../types/construction';

interface RefinementState {
  // Refinement status by takeoff line item
  refinementStatus: Record<string, RefinementStatus>;
  
  // Actions
  setRefinementStatus: (lineItemId: string, status: RefinementStatus) => void;
  addRefinementChange: (lineItemId: string, change: Omit<RefinementChange, 'id' | 'createdAt'>) => void;
  getPendingRefinements: (takeoffId: string) => string[];
  getAppliedRefinements: (takeoffId: string) => RefinementChange[];
  queueRefinement: (takeoffId: string, change: Omit<RefinementChange, 'id' | 'createdAt'>) => void;
  lockRefinement: (lineItemId: string) => void;
  unlockRefinement: (lineItemId: string) => void;
  clearRefinements: (takeoffId: string) => void;
}

export const useRefinementStore = create<RefinementState>()(
  persist(
    (set, get) => ({
      refinementStatus: {},

      setRefinementStatus: (lineItemId: string, status: RefinementStatus) => {
        set((state) => ({
          refinementStatus: {
            ...state.refinementStatus,
            [lineItemId]: status,
          },
        }));
      },

      addRefinementChange: (lineItemId: string, change: Omit<RefinementChange, 'id' | 'createdAt'>) => {
        const newChange: RefinementChange = {
          ...change,
          id: `refinement_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
          createdAt: new Date().toISOString(),
        };

        set((state) => {
          const currentStatus = state.refinementStatus[lineItemId];
          const updatedStatus: RefinementStatus = {
            isRefined: true,
            isLocked: currentStatus?.isLocked || false,
            changes: [...(currentStatus?.changes || []), newChange],
            lastRefinedAt: new Date().toISOString(),
            lastRefinedBy: change.createdBy,
          };

          return {
            refinementStatus: {
              ...state.refinementStatus,
              [lineItemId]: updatedStatus,
            },
          };
        });
      },

      getPendingRefinements: (takeoffId: string) => {
        const state = get();
        return Object.entries(state.refinementStatus)
          .filter(([lineItemId, status]) => 
            lineItemId.startsWith(takeoffId) && 
            status.isRefined && 
            !status.isLocked
          )
          .map(([lineItemId]) => lineItemId);
      },

      getAppliedRefinements: (takeoffId: string) => {
        const state = get();
        const allChanges: RefinementChange[] = [];
        
        Object.entries(state.refinementStatus)
          .filter(([lineItemId, status]) => 
            lineItemId.startsWith(takeoffId) && 
            status.isRefined
          )
          .forEach(([_, status]) => {
            allChanges.push(...status.changes);
          });
        
        return allChanges;
      },

      queueRefinement: (takeoffId: string, change: Omit<RefinementChange, 'id' | 'createdAt'>) => {
        const { addRefinementChange } = get();
        addRefinementChange(change.materialLineId, change);
      },

      lockRefinement: (lineItemId: string) => {
        set((state) => {
          const currentStatus = state.refinementStatus[lineItemId];
          if (!currentStatus) return state;

          return {
            refinementStatus: {
              ...state.refinementStatus,
              [lineItemId]: {
                ...currentStatus,
                isLocked: true,
              },
            },
          };
        });
      },

      unlockRefinement: (lineItemId: string) => {
        set((state) => {
          const currentStatus = state.refinementStatus[lineItemId];
          if (!currentStatus) return state;

          return {
            refinementStatus: {
              ...state.refinementStatus,
              [lineItemId]: {
                ...currentStatus,
                isLocked: false,
              },
            },
          };
        });
      },

      clearRefinements: (takeoffId: string) => {
        set((state) => {
          const filteredStatus = Object.fromEntries(
            Object.entries(state.refinementStatus).filter(
              ([lineItemId]) => !lineItemId.startsWith(takeoffId)
            )
          );

          return {
            refinementStatus: filteredStatus,
          };
        });
      },
    }),
    {
      name: 'refinement-storage',
      storage: createJSONStorage(() => createRobustJSONStorage()),
    }
  )
);



