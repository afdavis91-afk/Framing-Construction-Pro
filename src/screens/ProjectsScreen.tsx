import React, { useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Alert,
  Modal,
  TextInput,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/AppNavigator";
import { useConstructionStore } from "../state/constructionStore";
import { Project } from "../types/construction";

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export default function ProjectsScreen() {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { projects, createProject, deleteProject } = useConstructionStore();
  
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectAddress, setProjectAddress] = useState("");

  const handleCreateProject = () => {
    if (!projectName.trim()) {
      Alert.alert("Error", "Please enter a project name");
      return;
    }
    
    createProject(projectName.trim(), projectAddress.trim());
    setProjectName("");
    setProjectAddress("");
    setShowCreateModal(false);
  };

  const handleDeleteProject = (project: Project) => {
    Alert.alert(
      "Delete Project",
      `Are you sure you want to delete "${project.name}"? This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteProject(project.id),
        },
      ]
    );
  };

  const renderProject = ({ item }: { item: Project }) => (
    <Pressable
      className="bg-white mx-4 mb-3 p-4 rounded-lg shadow-sm border border-gray-200"
      onPress={() => navigation.navigate("ProjectDetails", { projectId: item.id })}
    >
      <View className="flex-row justify-between items-start">
        <View className="flex-1">
          <Text className="text-lg font-semibold text-gray-900 mb-1">
            {item.name}
          </Text>
          {item.address ? (
            <Text className="text-sm text-gray-600 mb-2">{item.address}</Text>
          ) : null}
          <View className="flex-row items-center">
            <Ionicons name="document-outline" size={16} color="#6B7280" />
            <Text className="text-sm text-gray-500 ml-1">
              {item.documents.length} documents
            </Text>
            <Ionicons name="calculator-outline" size={16} color="#6B7280" className="ml-4" />
            <Text className="text-sm text-gray-500 ml-1">
              {item.takeoffs.length} takeoffs
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => handleDeleteProject(item)}
          className="p-2"
        >
          <Ionicons name="trash-outline" size={20} color="#EF4444" />
        </Pressable>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView className="flex-1 bg-gray-50" style={{ paddingTop: insets.top }}>
      <View className="flex-row justify-between items-center px-4 py-3 bg-white border-b border-gray-200">
        <Text className="text-2xl font-bold text-gray-900">Projects</Text>
        <Pressable
          onPress={() => setShowCreateModal(true)}
          className="bg-blue-500 px-4 py-2 rounded-lg flex-row items-center"
        >
          <Ionicons name="add" size={20} color="white" />
          <Text className="text-white font-medium ml-1">New Project</Text>
        </Pressable>
      </View>

      {projects.length === 0 ? (
        <View className="flex-1 justify-center items-center px-8">
          <Ionicons name="folder-outline" size={64} color="#9CA3AF" />
          <Text className="text-xl font-medium text-gray-600 mt-4 text-center">
            No Projects Yet
          </Text>
          <Text className="text-gray-500 text-center mt-2">
            Create your first project to start analyzing construction documents and generating takeoffs.
          </Text>
          <Pressable
            onPress={() => setShowCreateModal(true)}
            className="bg-blue-500 px-6 py-3 rounded-lg mt-6"
          >
            <Text className="text-white font-medium">Create First Project</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={projects}
          renderItem={renderProject}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <Modal
        visible={showCreateModal}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <SafeAreaView className="flex-1 bg-white">
          <View className="flex-row justify-between items-center px-4 py-3 border-b border-gray-200">
            <Pressable onPress={() => setShowCreateModal(false)}>
              <Text className="text-blue-500 text-lg">Cancel</Text>
            </Pressable>
            <Text className="text-lg font-semibold">New Project</Text>
            <Pressable onPress={handleCreateProject}>
              <Text className="text-blue-500 text-lg font-medium">Create</Text>
            </Pressable>
          </View>

          <View className="p-4">
            <View className="mb-4">
              <Text className="text-gray-700 font-medium mb-2">Project Name *</Text>
              <TextInput
                value={projectName}
                onChangeText={setProjectName}
                placeholder="Enter project name"
                className="border border-gray-300 rounded-lg px-3 py-3 text-base"
                autoFocus
              />
            </View>

            <View className="mb-4">
              <Text className="text-gray-700 font-medium mb-2">Address</Text>
              <TextInput
                value={projectAddress}
                onChangeText={setProjectAddress}
                placeholder="Enter project address (optional)"
                className="border border-gray-300 rounded-lg px-3 py-3 text-base"
                multiline
                numberOfLines={2}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}