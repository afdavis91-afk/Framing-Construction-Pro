import React from "react";
import { View, Text, Pressable, SafeAreaView } from "react-native";
import { useRoute, RouteProp, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "../navigation/AppNavigator";
import { usePricingStore } from "../state/pricingStore";
import { useConstructionStore } from "../state/constructionStore";
import PricingResultsList from "../components/pricing/PricingResultsList";
import TotalProjectCostCard from "../components/pricing/TotalProjectCostCard";
import { ScraperService } from "../services/scraping/ScraperService";

type ProjectPricingRouteProp = RouteProp<RootStackParamList, "ProjectPricing">;

export default function ProjectPricingScreen() {
  const route = useRoute<ProjectPricingRouteProp>();
  const navigation = useNavigation<any>();
  const { projectId } = route.params;
  
  const { lastResultByProject, runPricing, status } = usePricingStore();
  const result = lastResultByProject[projectId];
  const { projects } = useConstructionStore();
  const project = projects.find(p => p.id === projectId);
  const takeoff = project?.takeoffs?.slice().sort((a,b)=> new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
  const qtyMap: Record<string, number> = {};
  const uomMap: Record<string, string> = {} as any;
  (takeoff?.lineItems || []).forEach(li => { qtyMap[li.itemId] = li.qty; uomMap[li.itemId] = li.uom as any; });
  const total = (result?.lines || []).reduce((sum, line) => sum + (line.unitPrice * (qtyMap[line.materialId] || 0)), 0);
  const avgConfidence = (result?.lines || []).length > 0 ? (result.lines.reduce((s, l) => s + l.score, 0) / result.lines.length) : 0;
  
  if (!result) {
    return (
      <SafeAreaView className="flex-1 bg-gray-50 justify-center items-center">
        <Ionicons name="pricetag-outline" size={48} color="#9CA3AF" />
        <Text className="text-gray-600 font-medium mt-3 text-center">
          No Pricing Results
        </Text>
        <Text className="text-gray-500 text-center mt-1">
          Run pricing analysis from Project Details to see results
        </Text>
        <Pressable
          onPress={() => navigation.navigate("ProjectDetails", { projectId })}
          className="mt-4 bg-blue-500 px-4 py-2 rounded-lg"
        >
          <Text className="text-white font-medium">Back to Project</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  
  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      <View className="bg-white p-4 border-b border-gray-200">
        <View className="flex-row justify-between items-center">
          <View>
            <Text className="text-lg font-semibold text-gray-900 mb-1">Project Pricing</Text>
            <Text className="text-sm text-gray-500">{result.lines.length} items priced • {project ? `${project.address || ''}` : ''}</Text>
          </View>
          <View className="flex-row">
            <Pressable
              onPress={() => navigation.navigate("MainTabs", { screen: "Settings", params: { openLocationModal: true } } as any)}
              className="px-3 py-2 rounded border border-gray-300 mr-2"
            >
              <Text className="text-xs text-gray-700">Change Location</Text>
            </Pressable>
            <Pressable
              onPress={async () => { await ScraperService.clearCache(); if (takeoff) { await runPricing(projectId, takeoff.lineItems); } }}
              className="px-3 py-2 rounded border border-gray-300 mr-2"
            >
              <Text className="text-xs text-gray-700">Clear Cache</Text>
            </Pressable>
            <Pressable
              onPress={async () => { if (takeoff) { await runPricing(projectId, takeoff.lineItems); } }}
              className="px-3 py-2 rounded border border-blue-500"
            >
              <Text className="text-xs text-blue-600">Refresh</Text>
            </Pressable>
          </View>
        </View>
      </View>
      <TotalProjectCostCard total={total} itemsCount={result.lines.length} lastUpdated={new Date(result.asOfISO)} confidence={avgConfidence} />
      <PricingResultsList
        result={result}
        qtyMap={qtyMap}
        uomMap={uomMap}
        onLinePress={() => {}}
        onAuditPress={() => {}}
      />
    </SafeAreaView>
  );
}
