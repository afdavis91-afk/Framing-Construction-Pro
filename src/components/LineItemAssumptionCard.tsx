import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TakeoffLineItem } from '../types/construction';
import { useRefinementStore } from '../state/refinementStore';
import LineItemRefinementModal from './LineItemRefinementModal';

interface LineItemAssumptionCardProps {
  item: TakeoffLineItem;
  projectId: string;
  takeoffId: string;
}

export default function LineItemAssumptionCard({ item, projectId, takeoffId }: LineItemAssumptionCardProps) {
  const [showRefinementModal, setShowRefinementModal] = useState(false);
  
  const { queueRefinement } = useRefinementStore();
  
  const handleRefinementQueued = (takeoffId: string, change: any) => {
    queueRefinement(takeoffId, change);
    setShowRefinementModal(false);
  };
  
  const getMaterialIcon = (spec: string) => {
    const specLower = spec.toLowerCase();
    if (specLower.includes('stud') || specLower.includes('plate') || specLower.includes('header')) {
      return 'construct-outline';
    } else if (specLower.includes('ply') || specLower.includes('osb') || specLower.includes('sheathing')) {
      return 'layers-outline';
    } else if (specLower.includes('joist') || specLower.includes('rafter') || specLower.includes('beam')) {
      return 'grid-outline';
    } else if (specLower.includes('nail') || specLower.includes('screw') || specLower.includes('fastener')) {
      return 'hammer-outline';
    } else if (specLower.includes('connector') || specLower.includes('hanger') || specLower.includes('strap')) {
      return 'link-outline';
    }
    return 'cube-outline';
  };
  
  const getMaterialColor = (spec: string) => {
    const specLower = spec.toLowerCase();
    if (specLower.includes('stud') || specLower.includes('plate') || specLower.includes('header')) {
      return '#3B82F6'; // blue
    } else if (specLower.includes('ply') || specLower.includes('osb') || specLower.includes('sheathing')) {
      return '#10B981'; // green
    } else if (specLower.includes('joist') || specLower.includes('rafter') || specLower.includes('beam')) {
      return '#8B5CF6'; // purple
    } else if (specLower.includes('nail') || specLower.includes('screw') || specLower.includes('fastener')) {
      return '#EF4444'; // red
    } else if (specLower.includes('connector') || specLower.includes('hanger') || specLower.includes('strap')) {
      return '#F59E0B'; // amber
    }
    return '#6B7280'; // gray
  };
  
  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.8) return '#10B981'; // green
    if (confidence >= 0.6) return '#F59E0B'; // amber
    return '#EF4444'; // red
  };
  
  const getConfidenceBadgeBg = (confidence: number) => {
    if (confidence >= 0.8) return '#10B981'; // green
    if (confidence >= 0.6) return '#F59E0B'; // amber
    return '#EF4444'; // red
  };
  
  return (
    <>
      <View className="bg-white p-4 rounded-lg border border-gray-200">
        {/* Material Header */}
        <View className="flex-row items-start mb-3">
          <View 
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
            style={{ backgroundColor: `${getMaterialColor(item.material.spec)}20` }}
          >
            <Ionicons 
              name={getMaterialIcon(item.material.spec) as keyof typeof Ionicons.glyphMap} 
              size={20} 
              color={getMaterialColor(item.material.spec)} 
            />
          </View>
          
          <View className="flex-1">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="font-medium text-gray-900 text-lg">
                {item.material.spec}
              </Text>
              <View 
                className="px-2 py-1 rounded-full"
                style={{ backgroundColor: `${getConfidenceBadgeBg(item.confidence)}20` }}
              >
                <Text 
                  className="text-xs font-medium"
                  style={{ color: getConfidenceColor(item.confidence) }}
                >
                  {Math.round(item.confidence * 100)}%
                </Text>
              </View>
            </View>
            
            <Text className="text-gray-600">
              {item.qty} {item.uom} • {item.context.scope}
            </Text>
            
            <Text className="text-sm text-gray-500 mt-1">
              {item.context.level} • {item.context.sheetRef}
            </Text>
            
            {item.material.grade && (
              <Text className="text-sm text-gray-500">
                Grade: {item.material.grade}
              </Text>
            )}
          </View>
        </View>
        
        {/* Assumptions */}
        {item.assumptions && item.assumptions.length > 0 && (
          <View className="mb-3">
            <Text className="text-sm font-medium text-gray-700 mb-2">
              Assumptions ({item.assumptions.length})
            </Text>
            <View className="space-y-2">
              {item.assumptions.map((assumption, idx) => (
                <View key={idx} className="bg-amber-50 p-3 rounded border border-amber-200">
                  <View className="flex-row items-start">
                    <Ionicons name="help-circle-outline" size={16} color="#F59E0B" className="mt-0.5 mr-2" />
                    <Text className="text-amber-800 text-sm flex-1">{assumption}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
        
        {/* Refinement Status */}
        {item.refinementStatus && (
          <View className="mb-3 p-3 bg-green-50 rounded border border-green-200">
            <View className="flex-row items-center">
              <Ionicons name="checkmark-circle-outline" size={16} color="#10B981" className="mr-2" />
              <Text className="text-green-800 text-sm font-medium">Refined</Text>
            </View>
            {item.refinementStatus.lastRefinedAt && (
              <Text className="text-green-700 text-xs mt-1">
                Last refined: {new Date(item.refinementStatus.lastRefinedAt).toLocaleDateString()}
              </Text>
            )}
            {item.refinementStatus.isLocked && (
              <View className="flex-row items-center mt-1">
                <Ionicons name="lock-closed" size={12} color="#10B981" className="mr-1" />
                <Text className="text-green-700 text-xs">Locked</Text>
              </View>
            )}
          </View>
        )}
        
        {/* Action Buttons */}
        <View className="flex-row space-x-2">
          <Pressable
            onPress={() => setShowRefinementModal(true)}
            className="flex-1 bg-blue-100 px-3 py-2 rounded"
          >
            <Text className="text-blue-700 text-sm font-medium text-center">
              {item.refinementStatus ? 'Edit Refinement' : 'Refine Specs'}
            </Text>
          </Pressable>
          
          <Pressable
            onPress={() => {
              // View evidence and context
              // TODO: Implement evidence viewer
            }}
            className="flex-1 bg-gray-100 px-3 py-2 rounded"
          >
            <Text className="text-gray-700 text-sm font-medium text-center">View Evidence</Text>
          </Pressable>
        </View>
      </View>
      
      {/* Refinement Modal */}
      <LineItemRefinementModal
        visible={showRefinementModal}
        onClose={() => setShowRefinementModal(false)}
        lineItem={item}
        takeoffId={takeoffId}
        onRefinementQueued={handleRefinementQueued}
      />
    </>
  );
}
