import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface Flag {
  type: string;
  message: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  sheets?: string[];
  confidence?: number;
  [key: string]: any;
}

interface OrganizedFlagsAndIssuesProps {
  flags: Flag[];
  onReprocess?: () => void;
}

interface FlagCategory {
  id: string;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bgColor: string;
  borderColor: string;
  priority: number;
}

const FLAG_CATEGORIES: FlagCategory[] = [
  {
    id: 'critical',
    title: 'Critical Issues',
    description: 'Requires immediate attention',
    icon: 'warning',
    color: '#DC2626',
    bgColor: '#FEF2F2',
    borderColor: '#FECACA',
    priority: 1,
  },
  {
    id: 'missing',
    title: 'Missing Information',
    description: 'Information not found or unclear',
    icon: 'help-circle',
    color: '#EA580C',
    bgColor: '#FFF7ED',
    borderColor: '#FED7AA',
    priority: 2,
  },
  {
    id: 'quality',
    title: 'Quality Concerns',
    description: 'Image or document quality issues',
    icon: 'eye',
    color: '#CA8A04',
    bgColor: '#FEFCE8',
    borderColor: '#FEF3C7',
    priority: 3,
  },
  {
    id: 'processing',
    title: 'Processing Issues',
    description: 'Technical or processing errors',
    icon: 'settings',
    color: '#9333EA',
    bgColor: '#FAF5FF',
    borderColor: '#E9D5FF',
    priority: 4,
  },
  {
    id: 'assumptions',
    title: 'AI Assumptions',
    description: 'Intelligent decisions made by AI',
    icon: 'bulb',
    color: '#059669',
    bgColor: '#F0FDF4',
    borderColor: '#BBF7D0',
    priority: 5,
  },
  {
    id: 'other',
    title: 'Other',
    description: 'Additional information and notes',
    icon: 'information-circle',
    color: '#6B7280',
    bgColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    priority: 6,
  },
];

const categorizeFlag = (flag: Flag): string => {
  const type = flag.type?.toLowerCase() || '';
  const message = flag.message?.toLowerCase() || '';
  const severity = flag.severity?.toLowerCase() || '';

  // Critical issues
  if (severity === 'critical' || type.includes('critical') || message.includes('critical')) {
    return 'critical';
  }

  // Missing information
  if (type.includes('missing') || message.includes('missing') || 
      message.includes('not found') || message.includes('unclear') ||
      type.includes('missing_info') || type.includes('spec_unclear')) {
    return 'missing';
  }

  // Quality concerns
  if (message.includes('quality') || message.includes('blurry') || 
      message.includes('illegible') || message.includes('unclear')) {
    return 'quality';
  }

  // Processing issues
  if (message.includes('process') || message.includes('error') || 
      message.includes('failed') || type.includes('conflict') ||
      type.includes('policy_violation')) {
    return 'processing';
  }

  // AI assumptions
  if (type === 'assumption' || message.includes('assum') || 
      type.includes('assumption')) {
    return 'assumptions';
  }

  return 'other';
};

export const OrganizedFlagsAndIssues: React.FC<OrganizedFlagsAndIssuesProps> = ({
  flags,
  onReprocess,
}) => {
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [expandAll, setExpandAll] = useState(false);

  const categorizedFlags = useMemo(() => {
    const categorized = new Map<string, Flag[]>();
    
    flags.forEach(flag => {
      const category = categorizeFlag(flag);
      if (!categorized.has(category)) {
        categorized.set(category, []);
      }
      categorized.get(category)!.push(flag);
    });

    // Sort categories by priority
    return Array.from(categorized.entries())
      .sort(([a], [b]) => {
        const catA = FLAG_CATEGORIES.find(c => c.id === a);
        const catB = FLAG_CATEGORIES.find(c => c.id === b);
        return (catA?.priority || 999) - (catB?.priority || 999);
      });
  }, [flags]);

  const toggleCategory = (categoryId: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(categoryId)) {
      newExpanded.delete(categoryId);
    } else {
      newExpanded.add(categoryId);
    }
    setExpandedCategories(newExpanded);
  };

  const toggleExpandAll = () => {
    if (expandAll) {
      setExpandedCategories(new Set());
    } else {
      setExpandedCategories(new Set(FLAG_CATEGORIES.map(c => c.id)));
    }
    setExpandAll(!expandAll);
  };

  const getTotalFlags = () => flags.length;
  const getCriticalCount = () => categorizedFlags.find(([id]) => id === 'critical')?.[1]?.length || 0;

  if (flags.length === 0) {
    return (
      <View className="bg-green-50 p-4 rounded-lg border border-green-200 items-center">
        <Ionicons name="checkmark-circle" size={24} color="#059669" />
        <Text className="text-green-700 mt-2 font-medium">No issues found</Text>
        <Text className="text-green-600 text-sm mt-1 text-center">
          All items processed successfully
        </Text>
      </View>
    );
  }

  return (
    <View className="space-y-4">
      {/* Header with summary */}
      <View className="flex-row justify-between items-center">
        <View>
          <Text className="text-lg font-semibold text-gray-900">
            Flags & Issues ({getTotalFlags()})
          </Text>
          {getCriticalCount() > 0 && (
            <Text className="text-sm text-red-600 font-medium mt-1">
              {getCriticalCount()} critical issue{getCriticalCount() !== 1 ? 's' : ''} require{getCriticalCount() !== 1 ? '' : 's'} attention
            </Text>
          )}
        </View>
        <View className="flex-row space-x-2">
          <Pressable
            onPress={toggleExpandAll}
            className="px-3 py-2 bg-gray-100 rounded-lg"
          >
            <Text className="text-sm text-gray-700 font-medium">
              {expandAll ? 'Collapse All' : 'Expand All'}
            </Text>
          </Pressable>
          {onReprocess && getCriticalCount() > 0 && (
            <Pressable
              onPress={onReprocess}
              className="px-3 py-2 bg-red-600 rounded-lg"
            >
              <Text className="text-sm text-white font-medium">Reprocess</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Category statistics */}
      <View className="flex-row flex-wrap gap-2">
        {categorizedFlags.map(([categoryId, categoryFlags]) => {
          const category = FLAG_CATEGORIES.find(c => c.id === categoryId);
          if (!category || categoryFlags.length === 0) return null;
          
          return (
            <View
              key={categoryId}
              className="px-3 py-2 rounded-full flex-row items-center space-x-2"
              style={{ backgroundColor: `${category.color}20` }}
            >
              <Ionicons name={category.icon} size={16} color={category.color} />
              <Text className="text-sm font-medium" style={{ color: category.color }}>
                {category.title}: {categoryFlags.length}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Categorized flags */}
      {categorizedFlags.map(([categoryId, categoryFlags]) => {
        const category = FLAG_CATEGORIES.find(c => c.id === categoryId);
        if (!category || categoryFlags.length === 0) return null;

        const isExpanded = expandedCategories.has(categoryId);

        return (
          <View
            key={categoryId}
            className="rounded-lg border"
            style={{ 
              backgroundColor: category.bgColor,
              borderColor: category.borderColor 
            }}
          >
            {/* Category header */}
            <Pressable
              onPress={() => toggleCategory(categoryId)}
              className="p-4 flex-row items-center justify-between"
            >
              <View className="flex-row items-center space-x-3">
                <Ionicons name={category.icon} size={20} color={category.color} />
                <View>
                  <Text className="font-semibold text-gray-900">{category.title}</Text>
                  <Text className="text-sm text-gray-600">{category.description}</Text>
                </View>
              </View>
              <View className="flex-row items-center space-x-2">
                <View
                  className="px-2 py-1 rounded-full"
                  style={{ backgroundColor: `${category.color}20` }}
                >
                  <Text className="text-xs font-medium" style={{ color: category.color }}>
                    {categoryFlags.length}
                  </Text>
                </View>
                <Ionicons
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={category.color}
                />
              </View>
            </Pressable>

            {/* Category content */}
            {isExpanded && (
              <View className="px-4 pb-4 space-y-3">
                {categoryFlags.map((flag, index) => (
                  <View
                    key={`${categoryId}-${index}`}
                    className="p-3 rounded-lg bg-white border border-gray-200"
                  >
                    <View className="flex-row items-start space-x-3">
                      <View
                        className="w-2 h-2 rounded-full mt-2"
                        style={{ backgroundColor: category.color }}
                      />
                      <View className="flex-1">
                        <Text className="font-medium text-gray-900">
                          {flag.type.replace(/_/g, ' ')}
                        </Text>
                        <Text className="text-sm text-gray-700 mt-1">
                          {flag.message}
                        </Text>
                        
                        {/* Confidence score */}
                        {flag.confidence !== undefined && (
                          <View className="flex-row items-center mt-2 space-x-2">
                            <Text className="text-xs text-gray-500">Confidence:</Text>
                            <View className="flex-1 bg-gray-200 rounded-full h-2">
                              <View
                                className="h-2 rounded-full"
                                style={{
                                  width: `${flag.confidence * 100}%`,
                                  backgroundColor: flag.confidence > 0.8 ? '#10B981' : 
                                                flag.confidence > 0.6 ? '#F59E0B' : '#EF4444'
                                }}
                              />
                            </View>
                            <Text className="text-xs text-gray-500">
                              {Math.round(flag.confidence * 100)}%
                            </Text>
                          </View>
                        )}

                        {/* Affected sheets */}
                        {flag.sheets && flag.sheets.length > 0 && (
                          <View className="mt-2">
                            <Text className="text-xs text-gray-500 mb-1">
                              {categoryId === 'assumptions' ? 'Applied to:' : 'Affected sheets:'}
                            </Text>
                            <View className="flex-row flex-wrap gap-1">
                              {flag.sheets.map((sheet, sheetIndex) => (
                                <View
                                  key={sheetIndex}
                                  className="px-2 py-1 rounded-full bg-gray-100"
                                >
                                  <Text className="text-xs text-gray-600">{sheet}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
};
