import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Switch,
  Alert,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useConstructionStore } from "../state/constructionStore";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { constructionStandards, updateConstructionStandards } = useConstructionStore();
  
  const [studSpacing, setStudSpacing] = useState(constructionStandards.studSpacingDefault.toString());
  const [cornerStuds, setCornerStuds] = useState(constructionStandards.cornerStudCount.toString());
  const [tStuds, setTStuds] = useState(constructionStandards.tIntersectionStudCount.toString());
  const [headerBearing, setHeaderBearing] = useState(constructionStandards.headerBearing.toString());
  
  const [studWaste, setStudWaste] = useState(constructionStandards.wasteFactors.studsPct.toString());
  const [plateWaste, setPlateWaste] = useState(constructionStandards.wasteFactors.platesPct.toString());
  const [sheathingWaste, setSheathingWaste] = useState(constructionStandards.wasteFactors.sheathingPct.toString());
  const [blockingWaste, setBlockingWaste] = useState(constructionStandards.wasteFactors.blockingPct.toString());
  const [fastenerWaste, setFastenerWaste] = useState(constructionStandards.wasteFactors.fastenersPct.toString());
  
  const [autoProcess, setAutoProcess] = useState(false);
  const [highConfidenceOnly, setHighConfidenceOnly] = useState(true);

  const handleSaveSettings = () => {
    try {
      const updatedStandards = {
        studSpacingDefault: parseFloat(studSpacing) || 16,
        cornerStudCount: parseInt(cornerStuds) || 3,
        tIntersectionStudCount: parseInt(tStuds) || 2,
        headerBearing: parseFloat(headerBearing) || 1.5,
        wasteFactors: {
          studsPct: parseFloat(studWaste) || 10,
          platesPct: parseFloat(plateWaste) || 5,
          sheathingPct: parseFloat(sheathingWaste) || 10,
          blockingPct: parseFloat(blockingWaste) || 15,
          fastenersPct: parseFloat(fastenerWaste) || 5,
        },
      };
      
      updateConstructionStandards(updatedStandards);
      Alert.alert("Settings Saved", "Construction standards have been updated.");
    } catch (error) {
      Alert.alert("Error", "Failed to save settings. Please check your inputs.");
    }
  };

  const handleResetDefaults = () => {
    Alert.alert(
      "Reset to Defaults",
      "Are you sure you want to reset all settings to default values?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: () => {
            setStudSpacing("16");
            setCornerStuds("3");
            setTStuds("2");
            setHeaderBearing("1.5");
            setStudWaste("10");
            setPlateWaste("5");
            setSheathingWaste("10");
            setBlockingWaste("15");
            setFastenerWaste("5");
            setAutoProcess(false);
            setHighConfidenceOnly(true);
          },
        },
      ]
    );
  };

  const SettingRow = ({ 
    title, 
    value, 
    onChangeText, 
    unit, 
    keyboardType = "numeric" 
  }: {
    title: string;
    value: string;
    onChangeText: (text: string) => void;
    unit?: string;
    keyboardType?: "numeric" | "default";
  }) => (
    <View className="flex-row items-center justify-between py-3 border-b border-gray-100">
      <Text className="text-gray-700 flex-1">{title}</Text>
      <View className="flex-row items-center">
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          className="border border-gray-300 rounded px-3 py-2 text-right min-w-16"
        />
        {unit && <Text className="text-gray-500 ml-2">{unit}</Text>}
      </View>
    </View>
  );

  const SwitchRow = ({ 
    title, 
    description, 
    value, 
    onValueChange 
  }: {
    title: string;
    description?: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }) => (
    <View className="flex-row items-center justify-between py-3 border-b border-gray-100">
      <View className="flex-1">
        <Text className="text-gray-700">{title}</Text>
        {description && (
          <Text className="text-sm text-gray-500 mt-1">{description}</Text>
        )}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#E5E7EB", true: "#3B82F6" }}
        thumbColor={value ? "#FFFFFF" : "#FFFFFF"}
      />
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-gray-50" style={{ paddingTop: insets.top }}>
      <View className="flex-row justify-between items-center px-4 py-3 bg-white border-b border-gray-200">
        <Text className="text-2xl font-bold text-gray-900">Settings</Text>
        <Pressable
          onPress={handleSaveSettings}
          className="bg-blue-500 px-4 py-2 rounded-lg"
        >
          <Text className="text-white font-medium">Save</Text>
        </Pressable>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        {/* Framing Standards */}
        <View className="bg-white mx-4 mt-4 rounded-lg border border-gray-200">
          <View className="p-4 border-b border-gray-100">
            <Text className="text-lg font-semibold text-gray-900">Framing Standards</Text>
            <Text className="text-sm text-gray-500 mt-1">
              Default values used for takeoff calculations
            </Text>
          </View>
          
          <View className="p-4">
            <SettingRow
              title="Default Stud Spacing"
              value={studSpacing}
              onChangeText={setStudSpacing}
              unit="inches"
            />
            <SettingRow
              title="Corner Stud Count"
              value={cornerStuds}
              onChangeText={setCornerStuds}
              unit="studs"
            />
            <SettingRow
              title="T-Intersection Stud Count"
              value={tStuds}
              onChangeText={setTStuds}
              unit="studs"
            />
            <SettingRow
              title="Header Bearing"
              value={headerBearing}
              onChangeText={setHeaderBearing}
              unit="inches"
            />
          </View>
        </View>

        {/* Waste Factors */}
        <View className="bg-white mx-4 mt-4 rounded-lg border border-gray-200">
          <View className="p-4 border-b border-gray-100">
            <Text className="text-lg font-semibold text-gray-900">Waste Factors</Text>
            <Text className="text-sm text-gray-500 mt-1">
              Percentage waste added to material quantities
            </Text>
          </View>
          
          <View className="p-4">
            <SettingRow
              title="Studs"
              value={studWaste}
              onChangeText={setStudWaste}
              unit="%"
            />
            <SettingRow
              title="Plates"
              value={plateWaste}
              onChangeText={setPlateWaste}
              unit="%"
            />
            <SettingRow
              title="Sheathing"
              value={sheathingWaste}
              onChangeText={setSheathingWaste}
              unit="%"
            />
            <SettingRow
              title="Blocking"
              value={blockingWaste}
              onChangeText={setBlockingWaste}
              unit="%"
            />
            <SettingRow
              title="Fasteners"
              value={fastenerWaste}
              onChangeText={setFastenerWaste}
              unit="%"
            />
          </View>
        </View>

        {/* Processing Options */}
        <View className="bg-white mx-4 mt-4 rounded-lg border border-gray-200">
          <View className="p-4 border-b border-gray-100">
            <Text className="text-lg font-semibold text-gray-900">Processing Options</Text>
            <Text className="text-sm text-gray-500 mt-1">
              Configure how documents are processed
            </Text>
          </View>
          
          <View className="p-4">
            <SwitchRow
              title="Auto-Process Documents"
              description="Automatically process documents after upload"
              value={autoProcess}
              onValueChange={setAutoProcess}
            />
            <SwitchRow
              title="High Confidence Only"
              description="Only include line items with high confidence scores"
              value={highConfidenceOnly}
              onValueChange={setHighConfidenceOnly}
            />
          </View>
        </View>

        {/* Actions */}
        <View className="p-4">
          <Pressable
            onPress={handleResetDefaults}
            className="bg-gray-500 p-4 rounded-lg flex-row items-center justify-center mb-4"
          >
            <Ionicons name="refresh-outline" size={20} color="white" />
            <Text className="text-white font-medium ml-2">Reset to Defaults</Text>
          </Pressable>
          
          <View className="bg-blue-50 p-4 rounded-lg border border-blue-200">
            <View className="flex-row items-start">
              <Ionicons name="information-circle" size={20} color="#3B82F6" />
              <View className="flex-1 ml-2">
                <Text className="text-blue-800 font-medium">About Construction Standards</Text>
                <Text className="text-blue-700 text-sm mt-1">
                  These settings control how the AI interprets construction documents and calculates quantities. 
                  Adjust them based on your local building codes and practices.
                </Text>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}