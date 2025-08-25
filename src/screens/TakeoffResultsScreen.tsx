import React, { useState } from "react";
import { View, Text, ScrollView, Pressable, Alert, Modal, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRoute, RouteProp } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "../navigation/AppNavigator";
import { useConstructionStore } from "../state/constructionStore";
import { exportService, ExportOptions } from "../services/exportService";

type TakeoffResultsRouteProp = RouteProp<RootStackParamList, "TakeoffResults">;

export default function TakeoffResultsScreen() {
  const route = useRoute<TakeoffResultsRouteProp>();
  const { takeoffId, projectId } = route.params;
  
  const { projects } = useConstructionStore();
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    format: "json",
    includeEvidence: true,
    includeAssumptions: true,
    includeFlags: true,
  });
  const [isExporting, setIsExporting] = useState(false);
  
  const project = projects.find(p => p.id === projectId);
  const takeoff = project?.takeoffs.find(t => t.id === takeoffId);

  const handleExport = async () => {
    if (!takeoff || !project) return;
    
    try {
      setIsExporting(true);
      await exportService.exportTakeoff(takeoff, project, exportOptions);
      setShowExportModal(false);
      Alert.alert("Export Complete", "Takeoff has been exported successfully.");
    } catch (error) {
      console.error("Export error:", error);
      Alert.alert("Export Failed", "Failed to export takeoff. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  if (!takeoff) {
    return (
      <SafeAreaView className="flex-1 bg-gray-50 justify-center items-center">
        <Text className="text-gray-500">Takeoff not found</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        {/* Takeoff Header */}
        <View className="bg-white p-4 border-b border-gray-200">
          <Text className="text-lg font-semibold text-gray-900 mb-2">
            Takeoff Results
          </Text>
          <View className="flex-row items-center">
            <Text className="text-sm text-gray-500">
              {takeoff.lineItems.length} line items
            </Text>
            <Text className="text-sm text-gray-400 mx-2">•</Text>
            <Text className="text-sm text-gray-500">
              {Math.round(takeoff.confidence * 100)}% confidence
            </Text>
          </View>
        </View>

        {/* Flags Section */}
        {takeoff.flags.length > 0 && (
          <View className="p-4">
            <Text className="text-lg font-semibold text-gray-900 mb-3">
              Flags & Issues
            </Text>
            {takeoff.flags.map((flag, index) => (
              <View 
                key={index}
                className={`p-3 rounded-lg mb-2 border ${
                  flag.severity === "critical" 
                    ? "bg-red-50 border-red-200"
                    : flag.severity === "high"
                    ? "bg-orange-50 border-orange-200"
                    : flag.severity === "medium"
                    ? "bg-yellow-50 border-yellow-200"
                    : "bg-blue-50 border-blue-200"
                }`}
              >
                <View className="flex-row items-start">
                  <Ionicons 
                    name={
                      flag.severity === "critical" || flag.severity === "high"
                        ? "warning"
                        : "information-circle"
                    }
                    size={20}
                    color={
                      flag.severity === "critical" 
                        ? "#EF4444"
                        : flag.severity === "high"
                        ? "#F97316"
                        : flag.severity === "medium"
                        ? "#EAB308"
                        : "#3B82F6"
                    }
                  />
                  <View className="flex-1 ml-2">
                    <Text className={`font-medium ${
                      flag.severity === "critical" 
                        ? "text-red-800"
                        : flag.severity === "high"
                        ? "text-orange-800"
                        : flag.severity === "medium"
                        ? "text-yellow-800"
                        : "text-blue-800"
                    }`}>
                      {flag.type.replace(/_/g, " ")}
                    </Text>
                    <Text className={`text-sm mt-1 ${
                      flag.severity === "critical" 
                        ? "text-red-700"
                        : flag.severity === "high"
                        ? "text-orange-700"
                        : flag.severity === "medium"
                        ? "text-yellow-700"
                        : "text-blue-700"
                    }`}>
                      {flag.message}
                    </Text>
                    {flag.sheets.length > 0 && (
                      <Text className={`text-xs mt-1 ${
                        flag.severity === "critical" 
                          ? "text-red-600"
                          : flag.severity === "high"
                          ? "text-orange-600"
                          : flag.severity === "medium"
                          ? "text-yellow-600"
                          : "text-blue-600"
                      }`}>
                        Sheets: {flag.sheets.join(", ")}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Line Items Section */}
        <View className="p-4">
          <Text className="text-lg font-semibold text-gray-900 mb-3">
            Line Items
          </Text>
          
          {takeoff.lineItems.length === 0 ? (
            <View className="bg-white p-8 rounded-lg border border-gray-200 items-center">
              <Ionicons name="calculator-outline" size={48} color="#9CA3AF" />
              <Text className="text-gray-600 font-medium mt-3 text-center">
                No Line Items
              </Text>
              <Text className="text-gray-500 text-center mt-1">
                Takeoff analysis did not generate any line items
              </Text>
            </View>
          ) : (
            takeoff.lineItems.map((item, index) => (
              <View key={index} className="bg-white p-4 rounded-lg border border-gray-200 mb-3">
                <View className="flex-row justify-between items-start mb-2">
                  <Text className="font-medium text-gray-900 flex-1">
                    {item.itemId}
                  </Text>
                  <View className="flex-row items-center">
                    <Text className="text-lg font-semibold text-gray-900">
                      {item.qty}
                    </Text>
                    <Text className="text-sm text-gray-500 ml-1">
                      {item.uom}
                    </Text>
                  </View>
                </View>
                
                <Text className="text-sm text-gray-600 mb-2">
                  {item.material.spec} {item.material.grade}
                </Text>
                
                <View className="flex-row items-center mb-2">
                  <Text className="text-xs text-gray-500">
                    {item.context.scope} • {item.context.level} • {item.context.sheetRef}
                  </Text>
                </View>
                
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center">
                    <View className={`w-2 h-2 rounded-full mr-2 ${
                      item.confidence >= 0.8 
                        ? "bg-green-500"
                        : item.confidence >= 0.6
                        ? "bg-yellow-500"
                        : "bg-red-500"
                    }`} />
                    <Text className="text-xs text-gray-500">
                      {Math.round(item.confidence * 100)}% confidence
                    </Text>
                  </View>
                  
                  {item.assumptions.length > 0 && (
                    <Pressable className="flex-row items-center">
                      <Ionicons name="information-circle-outline" size={16} color="#6B7280" />
                      <Text className="text-xs text-gray-500 ml-1">
                        {item.assumptions.length} assumptions
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))
          )}
        </View>

        {/* Export Section */}
        <View className="p-4">
          <Pressable 
            onPress={() => setShowExportModal(true)}
            className="bg-green-500 p-4 rounded-lg flex-row items-center justify-center"
          >
            <Ionicons name="download-outline" size={20} color="white" />
            <Text className="text-white font-medium ml-2">Export Takeoff</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Export Options Modal */}
      <Modal
        visible={showExportModal}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <SafeAreaView className="flex-1 bg-white">
          <View className="flex-row justify-between items-center px-4 py-3 border-b border-gray-200">
            <Pressable onPress={() => setShowExportModal(false)}>
              <Text className="text-blue-500 text-lg">Cancel</Text>
            </Pressable>
            <Text className="text-lg font-semibold">Export Options</Text>
            <Pressable onPress={handleExport} disabled={isExporting}>
              <Text className="text-blue-500 text-lg font-medium">
                {isExporting ? "Exporting..." : "Export"}
              </Text>
            </Pressable>
          </View>

          <ScrollView className="flex-1 p-4">
            {/* Format Selection */}
            <View className="mb-6">
              <Text className="text-lg font-semibold text-gray-900 mb-3">Export Format</Text>
              
              <Pressable
                onPress={() => setExportOptions(prev => ({ ...prev, format: "json" }))}
                className={`p-4 rounded-lg border mb-2 ${
                  exportOptions.format === "json" 
                    ? "border-blue-500 bg-blue-50" 
                    : "border-gray-200 bg-white"
                }`}
              >
                <View className="flex-row items-center">
                  <Ionicons 
                    name={exportOptions.format === "json" ? "radio-button-on" : "radio-button-off"} 
                    size={20} 
                    color={exportOptions.format === "json" ? "#3B82F6" : "#9CA3AF"} 
                  />
                  <View className="ml-3 flex-1">
                    <Text className="font-medium text-gray-900">JSON</Text>
                    <Text className="text-sm text-gray-500">
                      Complete data with all details and evidence
                    </Text>
                  </View>
                </View>
              </Pressable>

              <Pressable
                onPress={() => setExportOptions(prev => ({ ...prev, format: "csv" }))}
                className={`p-4 rounded-lg border mb-2 ${
                  exportOptions.format === "csv" 
                    ? "border-blue-500 bg-blue-50" 
                    : "border-gray-200 bg-white"
                }`}
              >
                <View className="flex-row items-center">
                  <Ionicons 
                    name={exportOptions.format === "csv" ? "radio-button-on" : "radio-button-off"} 
                    size={20} 
                    color={exportOptions.format === "csv" ? "#3B82F6" : "#9CA3AF"} 
                  />
                  <View className="ml-3 flex-1">
                    <Text className="font-medium text-gray-900">CSV</Text>
                    <Text className="text-sm text-gray-500">
                      Spreadsheet format for further analysis
                    </Text>
                  </View>
                </View>
              </Pressable>

              <Pressable
                onPress={() => setExportOptions(prev => ({ ...prev, format: "summary" }))}
                className={`p-4 rounded-lg border ${
                  exportOptions.format === "summary" 
                    ? "border-blue-500 bg-blue-50" 
                    : "border-gray-200 bg-white"
                }`}
              >
                <View className="flex-row items-center">
                  <Ionicons 
                    name={exportOptions.format === "summary" ? "radio-button-on" : "radio-button-off"} 
                    size={20} 
                    color={exportOptions.format === "summary" ? "#3B82F6" : "#9CA3AF"} 
                  />
                  <View className="ml-3 flex-1">
                    <Text className="font-medium text-gray-900">Summary Report</Text>
                    <Text className="text-sm text-gray-500">
                      Human-readable summary for review
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>

            {/* Include Options */}
            <View className="mb-6">
              <Text className="text-lg font-semibold text-gray-900 mb-3">Include</Text>
              
              <View className="bg-white rounded-lg border border-gray-200">
                <View className="flex-row items-center justify-between p-4 border-b border-gray-100">
                  <View className="flex-1">
                    <Text className="font-medium text-gray-900">Evidence References</Text>
                    <Text className="text-sm text-gray-500">
                      Source document references and page numbers
                    </Text>
                  </View>
                  <Switch
                    value={exportOptions.includeEvidence}
                    onValueChange={(value) => 
                      setExportOptions(prev => ({ ...prev, includeEvidence: value }))
                    }
                    trackColor={{ false: "#E5E7EB", true: "#3B82F6" }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View className="flex-row items-center justify-between p-4 border-b border-gray-100">
                  <View className="flex-1">
                    <Text className="font-medium text-gray-900">Assumptions</Text>
                    <Text className="text-sm text-gray-500">
                      AI assumptions made during analysis
                    </Text>
                  </View>
                  <Switch
                    value={exportOptions.includeAssumptions}
                    onValueChange={(value) => 
                      setExportOptions(prev => ({ ...prev, includeAssumptions: value }))
                    }
                    trackColor={{ false: "#E5E7EB", true: "#3B82F6" }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View className="flex-row items-center justify-between p-4">
                  <View className="flex-1">
                    <Text className="font-medium text-gray-900">Flags & Issues</Text>
                    <Text className="text-sm text-gray-500">
                      Warnings and missing information alerts
                    </Text>
                  </View>
                  <Switch
                    value={exportOptions.includeFlags}
                    onValueChange={(value) => 
                      setExportOptions(prev => ({ ...prev, includeFlags: value }))
                    }
                    trackColor={{ false: "#E5E7EB", true: "#3B82F6" }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
            </View>

            {/* Export Info */}
            <View className="bg-blue-50 p-4 rounded-lg border border-blue-200">
              <View className="flex-row items-start">
                <Ionicons name="information-circle" size={20} color="#3B82F6" />
                <View className="flex-1 ml-2">
                  <Text className="text-blue-800 font-medium">Export Information</Text>
                  <Text className="text-blue-700 text-sm mt-1">
                    The exported file will include project details, takeoff data, and selected options. 
                    You can share it via email, save to files, or import into other estimating software.
                  </Text>
                </View>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}