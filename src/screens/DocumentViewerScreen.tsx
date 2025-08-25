import React, { useState } from "react";
import { View, Text, Alert, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRoute, RouteProp } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import { RootStackParamList } from "../navigation/AppNavigator";
import { useConstructionStore } from "../state/constructionStore";
import { documentProcessingService } from "../services/documentProcessingService";

type DocumentViewerRouteProp = RouteProp<RootStackParamList, "DocumentViewer">;

export default function DocumentViewerScreen() {
  const route = useRoute<DocumentViewerRouteProp>();
  const { documentId, projectId } = route.params;
  
  const { projects } = useConstructionStore();
  const [isProcessing, setIsProcessing] = useState(false);
  
  
  const project = projects.find(p => p.id === projectId);
  const document = project?.documents.find(d => d.id === documentId);

  const handleProcessDocument = async () => {
    if (!document) return;
    
    try {
      setIsProcessing(true);
      
      await documentProcessingService.processDocument(projectId, documentId);
      
      Alert.alert(
        "Processing Complete",
        "Document has been analyzed and is ready for takeoff generation."
      );
    } catch (error) {
      console.error("Error processing document:", error);
      Alert.alert("Error", "Failed to process document. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (!document) {
    return (
      <SafeAreaView className="flex-1 bg-gray-50 justify-center items-center">
        <Text className="text-gray-500">Document not found</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      <View className="bg-white p-4 border-b border-gray-200">
        <Text className="text-lg font-semibold text-gray-900 mb-2">
          {document.name}
        </Text>
        <View className="flex-row items-center">
          <Text className="text-sm text-gray-500 capitalize">{document.type}</Text>
          <Text className="text-sm text-gray-400 mx-2">•</Text>
          <Text className="text-sm text-gray-500">
            {(document.size / 1024 / 1024).toFixed(1)} MB
          </Text>
        </View>
      </View>

      {/* PDF Actions */}
      <View className="flex-1 items-center justify-center p-8">
        <Ionicons name="document-text-outline" size={64} color="#9CA3AF" />
        <Text className="text-gray-600 mt-3 text-center">
          Open the PDF in your device viewer to inspect details.
        </Text>
        <Pressable
          onPress={async () => {
            try {
              if (!(await Sharing.isAvailableAsync())) {
                Alert.alert("Not Available", "Sharing is not available on this device.");
                return;
              }
              await Sharing.shareAsync(document.uri);
            } catch (e) {
              Alert.alert("Error", "Unable to open PDF. Please try again.");
            }
          }}
          className="bg-gray-800 px-5 py-3 rounded-lg mt-4"
        >
          <Text className="text-white font-medium">Open PDF</Text>
        </Pressable>
      </View>

      {/* Action Buttons */}
      <View className="bg-white p-4 border-t border-gray-200">
        {!document.processed && document.processingStatus === "pending" && (
          <Pressable
            onPress={handleProcessDocument}
            disabled={isProcessing}
            className="bg-blue-500 px-6 py-3 rounded-lg flex-row items-center justify-center"
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Ionicons name="analytics-outline" size={20} color="white" />
            )}
            <Text className="text-white font-medium ml-2">
              {isProcessing ? "Processing..." : "Process Document"}
            </Text>
          </Pressable>
        )}
        
        {document.processed && (
          <View className="items-center">
            <View className="flex-row items-center mb-2">
              <Ionicons name="checkmark-circle" size={24} color="#10B981" />
              <Text className="text-green-600 font-medium ml-2">
                Document Processed
              </Text>
            </View>
            <Text className="text-gray-500 text-center text-sm">
              This document is ready for takeoff generation
            </Text>
          </View>
        )}
        
        {document.processingStatus === "processing" && (
          <View className="items-center">
            <ActivityIndicator size="small" color="#3B82F6" />
            <Text className="text-blue-600 font-medium mt-2">
              Processing Document...
            </Text>
          </View>
        )}
        
        {document.processingStatus === "failed" && (
          <View className="items-center">
            <View className="flex-row items-center mb-2">
              <Ionicons name="alert-circle" size={24} color="#EF4444" />
              <Text className="text-red-600 font-medium ml-2">
                Processing Failed
              </Text>
            </View>
            <Pressable
              onPress={handleProcessDocument}
              disabled={isProcessing}
              className="bg-blue-500 px-4 py-2 rounded-lg"
            >
              <Text className="text-white font-medium">Retry Processing</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}