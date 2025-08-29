import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { OrganizedFlagsAndIssues, Flag } from './OrganizedFlagsAndIssues';

// Sample flag data for demonstration
const sampleFlags: Flag[] = [
  {
    type: 'MISSING_INFO',
    message: 'Material specification not found for wall section A-B',
    severity: 'high',
    sheets: ['Sheet A1', 'Sheet A2'],
    confidence: 0.3,
  },
  {
    type: 'ASSUMPTION',
    message: 'Assumed standard 16" stud spacing based on typical construction',
    severity: 'low',
    sheets: ['Sheet B1'],
    confidence: 0.9,
  },
  {
    type: 'CONFLICT',
    message: 'Conflicting specifications detected between schedule and drawings',
    severity: 'critical',
    sheets: ['Sheet C1', 'Sheet C2'],
    confidence: 0.1,
  },
  {
    type: 'LOW_CONFIDENCE',
    message: 'Image quality is blurry, may affect measurement accuracy',
    severity: 'medium',
    sheets: ['Sheet D1'],
    confidence: 0.4,
  },
  {
    type: 'SPEC_UNCLEAR',
    message: 'Material grade specification is ambiguous',
    severity: 'medium',
    sheets: ['Sheet E1'],
    confidence: 0.5,
  },
  {
    type: 'ASSUMPTION',
    message: 'Assumed fire rating based on wall assembly type',
    severity: 'low',
    sheets: ['Sheet F1'],
    confidence: 0.85,
  },
];

export const OrganizedFlagsAndIssuesDemo: React.FC = () => {
  const handleReprocess = () => {
    console.log('Reprocess requested');
    // In a real app, this would trigger the reprocessing workflow
  };

  return (
    <ScrollView className="flex-1 bg-gray-50">
      <View className="p-4">
        <Text className="text-2xl font-bold text-gray-900 mb-4">
          Organized Flags & Issues Demo
        </Text>
        
        <Text className="text-gray-600 mb-6">
          This component organizes construction flags and issues into logical categories
          with expandable sections, visual hierarchy, and actionable insights.
        </Text>

        <OrganizedFlagsAndIssues
          flags={sampleFlags}
          onReprocess={handleReprocess}
        />

        <View className="mt-8 p-4 bg-blue-50 rounded-lg border border-blue-200">
          <Text className="text-blue-900 font-medium mb-2">Features Demonstrated:</Text>
          <Text className="text-blue-800 text-sm mb-1">• Categorized flag organization</Text>
          <Text className="text-blue-800 text-sm mb-1">• Priority-based ordering (critical first)</Text>
          <Text className="text-blue-800 text-sm mb-1">• Expandable/collapsible sections</Text>
          <Text className="text-blue-800 text-sm mb-1">• Confidence score visualization</Text>
          <Text className="text-blue-800 text-sm mb-1">• Affected sheets display</Text>
          <Text className="text-blue-800 text-sm mb-1">• Reprocess button for critical issues</Text>
          <Text className="text-blue-800 text-sm">• Empty state handling</Text>
        </View>
      </View>
    </ScrollView>
  );
};
