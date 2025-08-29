import React from "react";
import { View, Text } from "react-native";

interface Props {
  total: number;
  itemsCount: number;
  lastUpdated: Date;
  confidence: number;
}

export default function TotalProjectCostCard({ total, itemsCount, lastUpdated, confidence }: Props) {
  return (
    <View className="bg-white rounded-lg border border-gray-200 p-4 mb-4 mx-4">
      <Text className="text-sm text-gray-500">Total project materials cost</Text>
      <Text className="text-3xl font-bold text-gray-900 mt-1">${total.toFixed(2)}</Text>
      <View className="flex-row justify-between mt-3">
        <Text className="text-xs text-gray-500">{itemsCount} items • {lastUpdated.toLocaleString()}</Text>
        <Text className="text-xs text-gray-500">Confidence {Math.round(confidence * 100)}%</Text>
      </View>
    </View>
  );
}
