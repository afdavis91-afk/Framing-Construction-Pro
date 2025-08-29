import React from "react";
import { View, Text, FlatList } from "react-native";
import { PricingResult } from "../../state/pricingStore";

interface PricingResultsListProps {
  result: PricingResult;
  qtyMap?: Record<string, number>;
  uomMap?: Record<string, string>;
  onLinePress?: (lineIndex: number) => void;
  onAuditPress?: (lineIndex: number) => void;
}

import PricingLineItemCard from "./PricingLineItemCard";

export default function PricingResultsList({
  result,
  qtyMap,
  uomMap,
  onLinePress,
  onAuditPress
}: PricingResultsListProps) {
  const renderLineItem = ({ item, index }: { item: any; index: number }) => {
    return (
      <PricingLineItemCard
        line={item}
        qty={qtyMap ? qtyMap[item.materialId] : undefined}
        uom={uomMap ? uomMap[item.materialId] : undefined}
        onAuditPress={() => onAuditPress?.(index)}
      />
    );
  };
  
  return (
    <View className="flex-1">
      <View className="p-4 bg-white border-b border-gray-100">
        <Text className="text-lg font-semibold text-gray-900">
          Pricing Results ({result.lines.length} items)
        </Text>
        <Text className="text-sm text-gray-500 mt-1">
          Generated {new Date(result.asOfISO).toLocaleString()}
        </Text>
      </View>
      
      <FlatList
        data={result.lines}
        keyExtractor={(item, index) => `${item.materialId}-${index}`}
        renderItem={renderLineItem}
        contentContainerStyle={{ padding: 16 }}
      />
    </View>
  );
}
