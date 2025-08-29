import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRefinementStore } from '../state/refinementStore';
import { RefinementService } from '../services/refinementService';
import { useConstructionStore } from '../state/constructionStore';

interface RefinementSummaryCardProps {
  takeoffId: string;
  projectId: string;
}

export default function RefinementSummaryCard({ takeoffId, projectId }: RefinementSummaryCardProps) {
  const [isApplying, setIsApplying] = useState(false);
  
  const { projects } = useConstructionStore();
  const project = projects.find(p => p.id === projectId);
  const takeoff = project?.takeoffs.find(t => t.id === takeoffId);
  const lineItems = takeoff?.lineItems || [];
  
  const { 
    clearRefinements,
    getPendingRefinements,
    getAppliedRefinements,
    refinementStatus
  } = useRefinementStore();
  
  const pendingChanges = getPendingRefinements(takeoffId);
  const appliedChanges = getAppliedRefinements(takeoffId);
  const hasPendingChanges = pendingChanges.length > 0;
  const hasAppliedChanges = appliedChanges.length > 0;
  
  const handleApplyAllRefinements = async () => {
    if (!hasPendingChanges || !takeoff) return;
    
    setIsApplying(true);
    try {
      // Get all pending refinements
      const pendingRefinementChanges = pendingChanges.flatMap(itemId => {
        const status = refinementStatus[itemId];
        return status?.changes || [];
      });

      // Apply refinements using the service
      const result = await RefinementService.applyRefinements(
        projectId,
        takeoffId,
        lineItems,
        pendingRefinementChanges
      );

      if (result.success) {
        // Clear pending refinements after successful application
        clearRefinements(takeoffId);
      } else {
        console.error('Failed to apply refinements:', result.errors);
        // TODO: Show error message to user
      }
      
    } catch (error) {
      console.error('Failed to apply refinements:', error);
      // TODO: Show error message to user
    } finally {
      setIsApplying(false);
    }
  };
  
  const handleClearAllRefinements = () => {
    clearRefinements(takeoffId);
  };
  
  if (!hasPendingChanges && !hasAppliedChanges) {
    return (
      <View className="bg-blue-50 p-4 rounded-lg border border-blue-200">
        <View className="flex-row items-center">
          <Ionicons name="information-circle-outline" size={24} color="#3B82F6" />
          <View className="ml-3">
            <Text className="text-blue-900 font-medium">No Refinements</Text>
            <Text className="text-blue-700 text-sm">
              All line items have complete specifications. No refinements needed.
            </Text>
          </View>
        </View>
      </View>
    );
  }
  
  return (
    <View className="bg-white p-4 rounded-lg border border-gray-200">
      {/* Header */}
      <View className="flex-row items-center justify-between mb-4">
        <Text className="text-lg font-semibold text-gray-900">Refinement Status</Text>
        <View className="flex-row space-x-2">
          {hasPendingChanges && (
            <View className="bg-blue-100 px-2 py-1 rounded-full">
              <Text className="text-blue-700 text-xs font-medium">
                {pendingChanges.length} pending
              </Text>
            </View>
          )}
          {hasAppliedChanges && (
            <View className="bg-green-100 px-2 py-1 rounded-full">
              <Text className="text-green-700 text-xs font-medium">
                {appliedChanges.length} applied
              </Text>
            </View>
          )}
        </View>
      </View>
      
      {/* Pending Refinements */}
      {hasPendingChanges && (
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">
            Pending Refinements
          </Text>
          <View className="space-y-2">
            {pendingChanges.slice(0, 3).map((itemId, idx) => {
              const status = refinementStatus[itemId];
              const latestChange = status?.changes[status.changes.length - 1];
              if (!latestChange) return null;
              
              return (
                <View key={idx} className="bg-blue-50 p-3 rounded border border-blue-200">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1">
                      <Text className="text-blue-900 font-medium">
                        {latestChange.field.replace(/([A-Z])/g, ' $1').trim()}
                      </Text>
                      <Text className="text-blue-700 text-sm">
                        {latestChange.oldValue ? `${latestChange.oldValue} → ` : ''}{latestChange.newValue}
                      </Text>
                      {latestChange.rationale && (
                        <Text className="text-blue-600 text-xs mt-1">
                          {latestChange.rationale}
                        </Text>
                      )}
                    </View>
                    <Ionicons name="time-outline" size={16} color="#3B82F6" />
                  </View>
                </View>
              );
            })}
            
            {pendingChanges.length > 3 && (
              <Text className="text-sm text-gray-500 text-center">
                +{pendingChanges.length - 3} more refinements...
              </Text>
            )}
          </View>
        </View>
      )}
      
      {/* Applied Refinements */}
      {hasAppliedChanges && (
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">
            Applied Refinements
          </Text>
          <View className="space-y-2">
            {appliedChanges.slice(0, 2).map((change, idx) => (
              <View key={idx} className="bg-green-50 p-3 rounded border border-green-200">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text className="text-green-900 font-medium">
                      {change.field.replace(/([A-Z])/g, ' $1').trim()}
                    </Text>
                    <Text className="text-green-700 text-sm">
                      {change.oldValue ? `${change.oldValue} → ` : ''}{change.newValue}
                    </Text>
                    <Text className="text-green-600 text-xs mt-1">
                      Applied {new Date(change.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <Ionicons name="checkmark-circle-outline" size={16} color="#10B981" />
                </View>
              </View>
            ))}
            
            {appliedChanges.length > 2 && (
              <Text className="text-sm text-gray-500 text-center">
                +{appliedChanges.length - 2} more applied...
              </Text>
            )}
          </View>
        </View>
      )}
      
      {/* Action Buttons */}
      {hasPendingChanges && (
        <View className="flex-row space-x-2">
          <Pressable
            onPress={handleApplyAllRefinements}
            disabled={isApplying}
            className="flex-1 bg-blue-600 px-4 py-3 rounded-lg flex-row items-center justify-center"
          >
            {isApplying ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Ionicons name="checkmark" size={20} color="white" />
            )}
            <Text className="text-white font-medium ml-2">
              {isApplying ? 'Applying...' : `Apply ${pendingChanges.length} Refinement(s)`}
            </Text>
          </Pressable>
          
          <Pressable
            onPress={handleClearAllRefinements}
            className="bg-gray-100 px-4 py-3 rounded-lg"
          >
            <Text className="text-gray-700 font-medium">Clear All</Text>
          </Pressable>
        </View>
      )}
      
      {/* Info Text */}
      <View className="mt-3 p-3 bg-gray-50 rounded border border-gray-200">
        <Text className="text-gray-600 text-sm">
          <Ionicons name="information-circle-outline" size={14} color="#6B7280" className="mr-1" />
          Refinements allow you to specify actual lumber species, grades, lengths, and treatments. 
          Apply refinements to update pricing and quantities with real specifications.
        </Text>
      </View>
    </View>
  );
}
