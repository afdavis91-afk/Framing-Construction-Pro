import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TakeoffFlag, TakeoffLineItem } from '../types/construction';
import { useRefinementStore } from '../state/refinementStore';
import LineItemRefinementModal from './LineItemRefinementModal';

interface FlagCardProps {
  flag: TakeoffFlag;
  projectId: string;
  takeoffId: string;
  lineItems: TakeoffLineItem[];
}

export default function FlagCard({ flag, projectId, takeoffId, lineItems }: FlagCardProps) {
  const [showRefinementModal, setShowRefinementModal] = useState(false);
  const [selectedLineItem, setSelectedLineItem] = useState<TakeoffLineItem | null>(null);
  
  const { queueRefinement } = useRefinementStore();
  
  const getFlagIcon = (type: TakeoffFlag['type']) => {
    switch (type) {
      case 'MISSING_INFO':
        return 'information-circle-outline';
      case 'CONFLICT':
        return 'warning-outline';
      case 'ASSUMPTION':
        return 'help-circle-outline';
      case 'LOW_CONFIDENCE':
        return 'alert-circle-outline';
      case 'SPEC_UNCLEAR':
        return 'document-text-outline';
      default:
        return 'help-circle-outline';
    }
  };
  
  const getFlagColor = (type: TakeoffFlag['type']) => {
    switch (type) {
      case 'MISSING_INFO':
        return '#3B82F6'; // blue
      case 'CONFLICT':
        return '#EF4444'; // red
      case 'ASSUMPTION':
        return '#F59E0B'; // amber
      case 'LOW_CONFIDENCE':
        return '#8B5CF6'; // purple
      case 'SPEC_UNCLEAR':
        return '#10B981'; // green
      default:
        return '#6B7280'; // gray
    }
  };
  
  const getSeverityColor = (severity: TakeoffFlag['severity']) => {
    switch (severity) {
      case 'low':
        return '#10B981'; // green
      case 'medium':
        return '#F59E0B'; // amber
      case 'high':
        return '#EF4444'; // red
      case 'critical':
        return '#DC2626'; // red-600
      default:
        return '#6B7280'; // gray
    }
  };
  
  const handleRefineAssumption = (lineItem: TakeoffLineItem) => {
    setSelectedLineItem(lineItem);
    setShowRefinementModal(true);
  };
  
  const handleRefinementQueued = (takeoffId: string, change: any) => {
    queueRefinement(takeoffId, change);
    setShowRefinementModal(false);
    setSelectedLineItem(null);
  };
  
  // Find line items that might be related to this flag
  const relatedLineItems = lineItems.filter(item => {
    // Simple heuristic: check if flag message contains material-related keywords
    const materialKeywords = ['stud', 'plate', 'header', 'sheathing', 'fastener', 'connector'];
    const hasMaterialKeyword = materialKeywords.some(keyword => 
      flag.message.toLowerCase().includes(keyword)
    );
    
    // Check if item has assumptions that might relate to the flag
    const hasRelatedAssumption = item.assumptions?.some(assumption =>
      flag.message.toLowerCase().includes(assumption.toLowerCase().substring(0, 20))
    );
    
    return hasMaterialKeyword || hasRelatedAssumption;
  });
  
  return (
    <>
      <View className="bg-white p-4 rounded-lg border border-gray-200">
        {/* Flag Header */}
        <View className="flex-row items-start mb-3">
          <View 
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
            style={{ backgroundColor: `${getFlagColor(flag.type)}20` }}
          >
            <Ionicons 
              name={getFlagIcon(flag.type) as keyof typeof Ionicons.glyphMap} 
              size={20} 
              color={getFlagColor(flag.type)} 
            />
          </View>
          
          <View className="flex-1">
            <View className="flex-row items-center mb-1">
              <Text className="font-medium text-gray-900 capitalize">
                {flag.type.replace(/_/g, ' ')}
              </Text>
              <View 
                className="ml-2 px-2 py-1 rounded-full"
                style={{ backgroundColor: `${getSeverityColor(flag.severity)}20` }}
              >
                <Text 
                  className="text-xs font-medium capitalize"
                  style={{ color: getSeverityColor(flag.severity) }}
                >
                  {flag.severity}
                </Text>
              </View>
            </View>
            
            <Text className="text-gray-700">{flag.message}</Text>
            
            {flag.sheets.length > 0 && (
              <Text className="text-sm text-gray-500 mt-1">
                Sheets: {flag.sheets.join(', ')}
              </Text>
            )}
          </View>
        </View>
        
        {/* Related Line Items */}
        {relatedLineItems.length > 0 && (
          <View className="mb-3">
            <Text className="text-sm font-medium text-gray-700 mb-2">
              Related Line Items ({relatedLineItems.length})
            </Text>
            <View className="space-y-2">
              {relatedLineItems.slice(0, 3).map((item, idx) => (
                <View key={idx} className="bg-gray-50 p-3 rounded border border-gray-100">
                  <Text className="font-medium text-gray-900">{item.material.spec}</Text>
                  <Text className="text-sm text-gray-600">
                    {item.qty} {item.uom} • {item.context.scope}
                  </Text>
                  {item.assumptions && item.assumptions.length > 0 && (
                    <View className="mt-2">
                      <Text className="text-xs text-gray-500 mb-1">Assumptions:</Text>
                      {item.assumptions.slice(0, 2).map((assumption, aIdx) => (
                        <Text key={aIdx} className="text-xs text-gray-600">
                          • {assumption}
                        </Text>
                      ))}
                      {item.assumptions.length > 2 && (
                        <Text className="text-xs text-gray-500">
                          +{item.assumptions.length - 2} more...
                        </Text>
                      )}
                    </View>
                  )}
                  
                  <Pressable
                    onPress={() => handleRefineAssumption(item)}
                    className="mt-2 bg-blue-100 px-3 py-1 rounded self-start"
                  >
                    <Text className="text-blue-700 text-xs font-medium">Refine</Text>
                  </Pressable>
                </View>
              ))}
              
              {relatedLineItems.length > 3 && (
                <Text className="text-sm text-gray-500 text-center">
                  +{relatedLineItems.length - 3} more items...
                </Text>
              )}
            </View>
          </View>
        )}
        
        {/* Action Buttons */}
        <View className="flex-row space-x-2">
          {!flag.resolved && (
            <Pressable
              onPress={() => {
                // Mark flag as resolved
                // TODO: Implement flag resolution
              }}
              className="flex-1 bg-green-100 px-3 py-2 rounded"
            >
              <Text className="text-green-700 text-sm font-medium text-center">Mark Resolved</Text>
            </Pressable>
          )}
          
          <Pressable
            onPress={() => {
              // Show more details or navigate to related items
              // TODO: Implement detailed view
            }}
            className="flex-1 bg-gray-100 px-3 py-2 rounded"
          >
            <Text className="text-gray-700 text-sm font-medium text-center">View Details</Text>
          </Pressable>
        </View>
      </View>
      
      {/* Refinement Modal */}
      {selectedLineItem && (
        <LineItemRefinementModal
          visible={showRefinementModal}
          onClose={() => {
            setShowRefinementModal(false);
            setSelectedLineItem(null);
          }}
          lineItem={selectedLineItem}
          takeoffId={takeoffId}
          onRefinementQueued={handleRefinementQueued}
        />
      )}
    </>
  );
}
