import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TakeoffLineItem, RefinementChange } from '../types/construction';

interface LineItemRefinementModalProps {
  visible: boolean;
  onClose: () => void;
  lineItem: TakeoffLineItem;
  takeoffId: string;
  onRefinementQueued: (takeoffId: string, change: Omit<RefinementChange, 'id' | 'createdAt'>) => void;
}

export default function LineItemRefinementModal({
  visible,
  onClose,
  lineItem,
  takeoffId,
  onRefinementQueued,
}: LineItemRefinementModalProps) {
  const [species, setSpecies] = useState('');
  const [grade, setGrade] = useState('');
  const [nominal, setNominal] = useState('');
  const [actual, setActual] = useState('');
  const [lengthFt, setLengthFt] = useState('');
  const [treatment, setTreatment] = useState('');
  const [sku, setSku] = useState('');
  const [rationale, setRationale] = useState('');
  
  // Initialize with existing refinement values
  useEffect(() => {
    if (lineItem.material.refinement) {
      const refinement = lineItem.material.refinement;
      setSpecies(refinement.species || '');
      setGrade(refinement.grade || '');
      setNominal(refinement.nominal || '');
      setActual(refinement.actual || '');
      setLengthFt(refinement.lengthFt?.toString() || '');
      setTreatment(refinement.treatment || '');
      setSku(refinement.sku || '');
    }
  }, [lineItem]);
  
  const handleSaveRefinement = () => {
    // Validate required fields
    if (!species && !grade && !lengthFt && !treatment) {
      // TODO: Show validation error
      return;
    }
    
    // Create refinement changes for each modified field
    const changes: Omit<RefinementChange, 'id' | 'createdAt'>[] = [];
    
    if (species && species !== lineItem.material.species) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.species',
        oldValue: lineItem.material.species,
        newValue: species,
        rationale: rationale || 'Species specification added',
        createdBy: 'user' // TODO: Get actual user ID
      });
    }
    
    if (grade && grade !== lineItem.material.grade) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.grade',
        oldValue: lineItem.material.grade,
        newValue: grade,
        rationale: rationale || 'Grade specification added',
        createdBy: 'user'
      });
    }
    
    if (nominal && nominal !== lineItem.material.size) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.size',
        oldValue: lineItem.material.size,
        newValue: nominal,
        rationale: rationale || 'Nominal size specification added',
        createdBy: 'user'
      });
    }
    
    if (actual && actual !== lineItem.material.size) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.size',
        oldValue: lineItem.material.size,
        newValue: actual,
        rationale: rationale || 'Actual size specification added',
        createdBy: 'user'
      });
    }
    
    if (lengthFt && parseFloat(lengthFt) !== lineItem.stockLength) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'stockLength',
        oldValue: lineItem.stockLength,
        newValue: parseFloat(lengthFt),
        rationale: rationale || 'Length specification added',
        createdBy: 'user'
      });
    }
    
    if (treatment && treatment !== lineItem.material.treatment) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.treatment',
        oldValue: lineItem.material.treatment,
        newValue: treatment,
        rationale: rationale || 'Treatment specification added',
        createdBy: 'user'
      });
    }
    
    if (sku) {
      changes.push({
        materialLineId: lineItem.itemId,
        field: 'material.sku',
        oldValue: undefined,
        newValue: sku,
        rationale: rationale || 'SKU specification added',
        createdBy: 'user'
      });
    }
    
    if (changes.length === 0) {
      // TODO: Show "no changes" message
      return;
    }
    
    // Queue all changes
    changes.forEach(change => {
      onRefinementQueued(takeoffId, change);
    });
    
    onClose();
  };
  
  const getCurrentSpec = () => {
    const refinement = lineItem.material.refinement;
    if (!refinement) return lineItem.material.spec;
    
    const parts: string[] = [];
    if (refinement.species) parts.push(refinement.species);
    if (refinement.nominal || refinement.actual) parts.push(refinement.nominal || refinement.actual || "");
    if (refinement.grade) parts.push(refinement.grade);
    if (refinement.lengthFt) parts.push(`${refinement.lengthFt}ft`);
    if (refinement.treatment && refinement.treatment !== 'None') parts.push(refinement.treatment);
    
    return parts.length > 0 ? parts.join(' ') : lineItem.material.spec;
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
        <View className="flex-row justify-between items-center px-4 py-3 border-b border-gray-200">
          <Pressable onPress={onClose}>
            <Text className="text-blue-500 text-lg">Cancel</Text>
          </Pressable>
          <Text className="text-lg font-semibold">Refine Line Item</Text>
          <View style={{ width: 52 }} />
        </View>
        
        <ScrollView className="flex-1 p-4">
          {/* Current Spec Display */}
          <View className="mb-6 p-4 bg-gray-50 rounded-lg">
            <Text className="text-sm text-gray-600 mb-2">Current Specification</Text>
            <Text className="text-lg font-medium text-gray-900">{getCurrentSpec()}</Text>
            <Text className="text-sm text-gray-500 mt-1">
              {lineItem.qty} {lineItem.uom} • {lineItem.context.scope}
            </Text>
          </View>
          
          {/* Refinement Fields */}
          <View className="space-y-4">
            {/* Species */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">Species</Text>
              <View className="flex-row flex-wrap gap-2 mb-2">
                {['SPF', 'DF', 'SYP', 'Hem-Fir', 'Cedar', 'Pine', 'Fir'].map(s => (
                  <Pressable
                    key={s}
                    onPress={() => setSpecies(species === s ? '' : s)}
                    className={`px-3 py-2 rounded-lg border ${
                      species === s ? 'bg-blue-100 border-blue-300' : 'bg-white border-gray-300'
                    }`}
                  >
                    <Text className={species === s ? 'text-blue-700 font-medium' : 'text-gray-700'}>
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={species}
                onChangeText={setSpecies}
                placeholder="Or enter custom species"
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
            
            {/* Grade */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">Grade</Text>
              <View className="flex-row flex-wrap gap-2 mb-2">
                {['No.1', 'No.2', 'No.3', 'Stud', 'Select', 'Premium'].map(g => (
                  <Pressable
                    key={g}
                    onPress={() => setGrade(grade === g ? '' : g)}
                    className={`px-3 py-2 rounded-lg border ${
                      grade === g ? 'bg-blue-100 border-blue-300' : 'bg-white border-gray-300'
                    }`}
                  >
                    <Text className={grade === g ? 'text-blue-700 font-medium' : 'text-gray-700'}>
                      {g}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={grade}
                onChangeText={setGrade}
                placeholder="Or enter custom grade"
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
            
            {/* Dimensions */}
            <View className="flex-row space-x-3">
              <View className="flex-1">
                <Text className="text-sm font-medium text-gray-700 mb-2">Nominal Size</Text>
                <TextInput
                  value={nominal}
                  onChangeText={setNominal}
                  placeholder="e.g., 2x4"
                  className="border border-gray-300 rounded-lg px-3 py-2"
                />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-medium text-gray-700 mb-2">Actual Size</Text>
                <TextInput
                  value={actual}
                  onChangeText={setActual}
                  placeholder="e.g., 1.5x3.5"
                  className="border border-gray-300 rounded-lg px-3 py-2"
                />
              </View>
            </View>
            
            {/* Length */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">Length (feet)</Text>
              <View className="flex-row flex-wrap gap-2 mb-2">
                {[8, 10, 12, 14, 16, 18, 20, 24].map(l => (
                  <Pressable
                    key={l}
                    onPress={() => setLengthFt(lengthFt === l.toString() ? '' : l.toString())}
                    className={`px-3 py-2 rounded-lg border ${
                      lengthFt === l.toString() ? 'bg-blue-100 border-blue-300' : 'bg-white border-gray-300'
                    }`}
                  >
                    <Text className={lengthFt === l.toString() ? 'text-blue-700 font-medium' : 'text-gray-700'}>
                      {l}'
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={lengthFt}
                onChangeText={setLengthFt}
                placeholder="Or enter custom length"
                keyboardType="numeric"
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
            
            {/* Treatment */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">Treatment</Text>
              <View className="flex-row flex-wrap gap-2 mb-2">
                {['None', 'PT', 'Fire-Retardant', 'Borate', 'ACQ'].map(t => (
                  <Pressable
                    key={t}
                    onPress={() => setTreatment(treatment === t ? '' : t)}
                    className={`px-3 py-2 rounded-lg border ${
                      treatment === t ? 'bg-blue-100 border-blue-300' : 'bg-white border-gray-300'
                    }`}
                  >
                    <Text className={treatment === t ? 'text-blue-700 font-medium' : 'text-gray-700'}>
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={treatment}
                onChangeText={setTreatment}
                placeholder="Or enter custom treatment"
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
            
            {/* SKU */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">SKU / Part Number</Text>
              <TextInput
                value={sku}
                onChangeText={setSku}
                placeholder="Optional: Enter vendor SKU"
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
            
            {/* Rationale */}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-2">Rationale (Optional)</Text>
              <TextInput
                value={rationale}
                onChangeText={setRationale}
                placeholder="Why this refinement? (e.g., vendor preference, code requirement)"
                multiline
                numberOfLines={3}
                className="border border-gray-300 rounded-lg px-3 py-2"
              />
            </View>
          </View>
        </ScrollView>
        
        {/* Footer Actions */}
        <View className="p-4 border-t border-gray-200 bg-white">
          <Pressable
            onPress={handleSaveRefinement}
            className="bg-blue-600 px-6 py-3 rounded-lg"
          >
            <Text className="text-white font-medium text-center">Save Refinement</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}



