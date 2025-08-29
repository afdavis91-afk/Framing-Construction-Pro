import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  Pressable,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRefinementStore } from '../state/refinementStore';
import { RefinementStatus, RefinementChange } from '../types/construction';

interface RefinementModalProps {
  visible: boolean;
  onClose: () => void;
  lineItemId: string;
  takeoffId: string;
  materialName: string;
}

export default function RefinementModal({
  visible,
  onClose,
  lineItemId,
  takeoffId,
  materialName,
}: RefinementModalProps) {
  const { 
    refinementStatus, 
    addRefinementChange, 
    lockRefinement, 
    unlockRefinement 
  } = useRefinementStore();
  
  const [newField, setNewField] = useState('');
  const [newValue, setNewValue] = useState('');
  const [rationale, setRationale] = useState('');
  
  const status = refinementStatus[lineItemId];
  const isRefined = status?.isRefined || false;
  const isLocked = status?.isLocked || false;
  const changes = status?.changes || [];

  const handleAddRefinement = () => {
    if (!newField.trim() || !newValue.trim()) {
      Alert.alert('Error', 'Please fill in both field and value');
      return;
    }

    addRefinementChange(lineItemId, {
      materialLineId: lineItemId,
      field: newField.trim() as any, // Type assertion needed for dynamic field
      oldValue: undefined,
      newValue: newValue.trim(),
      rationale: rationale.trim() || undefined,
      createdBy: 'user', // TODO: Get actual user ID
    });

    setNewField('');
    setNewValue('');
    setRationale('');
  };

  const handleToggleLock = () => {
    if (isLocked) {
      unlockRefinement(lineItemId);
    } else {
      lockRefinement(lineItemId);
    }
  };

  const formatChange = (change: RefinementChange) => {
    const fieldDisplay = change.field.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
    return `${fieldDisplay}: ${change.oldValue || 'N/A'} → ${change.newValue}`;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView className="flex-1 bg-white">
        {/* Header */}
        <View className="flex-row items-center justify-between p-4 border-b border-gray-200">
          <Text className="text-lg font-semibold">Material Refinements</Text>
          <Pressable onPress={onClose} className="p-2">
            <Ionicons name="close" size={24} color="#666" />
          </Pressable>
        </View>

        {/* Content */}
        <ScrollView className="flex-1 p-4">
          {/* Material Info */}
          <View className="bg-blue-50 p-4 rounded-lg mb-4">
            <Text className="text-sm text-blue-600 font-medium">Material</Text>
            <Text className="text-lg font-semibold text-blue-900">{materialName}</Text>
            <View className="flex-row items-center mt-2">
              <View className={`w-3 h-3 rounded-full mr-2 ${isRefined ? 'bg-green-500' : 'bg-gray-300'}`} />
              <Text className="text-sm text-gray-600">
                {isRefined ? 'Refined' : 'Not Refined'}
              </Text>
            </View>
          </View>

          {/* Status Actions */}
          <View className="flex-row space-x-3 mb-4">
            <Pressable
              onPress={handleToggleLock}
              className={`flex-1 p-3 rounded-lg border ${
                isLocked 
                  ? 'bg-red-50 border-red-200' 
                  : 'bg-green-50 border-green-200'
              }`}
            >
              <View className="flex-row items-center justify-center">
                <Ionicons 
                  name={isLocked ? "lock-closed" : "lock-open"} 
                  size={20} 
                  color={isLocked ? "#dc2626" : "#16a34a"} 
                />
                <Text className={`ml-2 font-medium ${
                  isLocked ? 'text-red-700' : 'text-green-700'
                }`}>
                  {isLocked ? 'Unlock' : 'Lock'}
                </Text>
              </View>
            </Pressable>
          </View>

          {/* Add New Refinement */}
          <View className="bg-gray-50 p-4 rounded-lg mb-4">
            <Text className="text-sm font-medium text-gray-700 mb-3">Add Refinement</Text>
            
            <TextInput
              placeholder="Field name (e.g., species, grade)"
              value={newField}
              onChangeText={setNewField}
              className="bg-white p-3 rounded-lg border border-gray-200 mb-3"
            />
            
            <TextInput
              placeholder="New value"
              value={newValue}
              onChangeText={setNewValue}
              className="bg-white p-3 rounded-lg border border-gray-200 mb-3"
            />
            
            <TextInput
              placeholder="Rationale (optional)"
              value={rationale}
              onChangeText={setRationale}
              className="bg-white p-3 rounded-lg border border-gray-200 mb-3"
              multiline
              numberOfLines={2}
            />
            
            <Pressable
              onPress={handleAddRefinement}
              disabled={!newField.trim() || !newValue.trim()}
              className={`p-3 rounded-lg ${
                newField.trim() && newValue.trim()
                  ? 'bg-blue-500'
                  : 'bg-gray-300'
              }`}
            >
              <Text className="text-white text-center font-medium">
                Add Refinement
              </Text>
            </Pressable>
          </View>

          {/* Existing Refinements */}
          {changes.length > 0 && (
            <View className="bg-white border border-gray-200 rounded-lg p-4">
              <Text className="text-sm font-medium text-gray-700 mb-3">
                Refinement History ({changes.length})
              </Text>
              
              {changes.map((change, index) => (
                <View key={change.id} className="mb-3 p-3 bg-gray-50 rounded-lg">
                  <Text className="font-medium text-gray-900">
                    {formatChange(change)}
                  </Text>
                  {change.rationale && (
                    <Text className="text-sm text-gray-600 mt-1">
                      Reason: {change.rationale}
                    </Text>
                  )}
                  <Text className="text-xs text-gray-500 mt-1">
                    {new Date(change.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {changes.length === 0 && (
            <View className="bg-gray-50 p-8 rounded-lg items-center">
              <Ionicons name="document-text-outline" size={48} color="#9ca3af" />
              <Text className="text-gray-500 text-center mt-2">
                No refinements yet.{'\n'}
                Add specifications to improve material accuracy.
              </Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}



