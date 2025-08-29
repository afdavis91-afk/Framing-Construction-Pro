import React, { useMemo, useState } from "react";
import { View, Text, Pressable, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export type PricingLine = {
  materialId: string;
  unitPrice: number;
  vendor: string;
  priceAsOfUsed: string;
  currency: string;
  score: number;
  quotes?: Array<{
    vendor: string;
    unitPrice: number;
    stock?: string;
    priceAsOf: string;
    weight: number;
    url?: string;
    matchedVia?: "jsonld" | "meta" | "regex";
    stale?: boolean;
    packSize?: number;
  }>;
};

export default function PricingLineItemCard({
  line,
  qty,
  uom,
  onAuditPress,
}: {
  line: PricingLine;
  qty?: number;
  uom?: string;
  onAuditPress?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const bestQuote = useMemo(() => {
    if (!Array.isArray(line.quotes) || line.quotes.length === 0) return null;
    return [...line.quotes].sort((a, b) => a.unitPrice - b.unitPrice)[0];
  }, [line.quotes]);

  const otherQuotes = useMemo(() => {
    if (!Array.isArray(line.quotes) || line.quotes.length <= 1) return [];
    const sorted = [...line.quotes].sort((a, b) => a.unitPrice - b.unitPrice);
    return sorted.slice(1);
  }, [line.quotes]);

  const confidenceColor = line.score >= 0.8 ? "bg-green-500" : line.score >= 0.6 ? "bg-yellow-500" : "bg-red-500";
  const confidenceBadgeBg = line.score >= 0.8 ? "bg-green-100" : line.score >= 0.6 ? "bg-yellow-100" : "bg-red-100";
  const confidenceBadgeText = line.score >= 0.8 ? "text-green-700" : line.score >= 0.6 ? "text-yellow-700" : "text-red-700";

  const onOpenBestLink = () => {
    const url = bestQuote?.url;
    if (url && typeof url === "string") Linking.openURL(url);
  };

  const pillBg = bestQuote ? "#FEF3C7" : "#E5E7EB";
  const pillBorder = bestQuote ? "#FDE68A" : "#E5E7EB";
  const pillText = bestQuote ? "#92400E" : "#374151";

  return (
    <View className="bg-white p-4 rounded-lg border border-gray-200 mb-3">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((v) => !v)}>
        <View className="flex-row justify-between items-start mb-2">
          <View className="flex-1 pr-2">
            <View className="flex-row items-center flex-wrap">
              <Text className="font-medium text-gray-900 mr-2">{line.materialId}</Text>
              <View className="px-2 py-0.5 rounded-full border" style={{ backgroundColor: pillBg, borderColor: pillBorder }}>
                <Text className="text-xxs" style={{ color: pillText }}>{bestQuote ? "Live" : "Estimated"}</Text>
              </View>
            </View>
          </View>
          <View className="flex-row items-center">
            <Text className="text-lg font-semibold text-gray-900">{Number.isFinite(qty as number) ? qty : "—"}</Text>
            <Text className="text-sm text-gray-500 ml-1">{uom || ""}</Text>
          </View>
        </View>

        <Text className="text-sm text-gray-600 mb-2">
          {line.vendor} • {new Date(line.priceAsOfUsed).toLocaleDateString()}
        </Text>

        {bestQuote && (
          <View className="mb-2 p-2 bg-green-50 border border-green-200 rounded">
            <View className="flex-row items-center mb-1">
              <Ionicons name="checkmark-circle" size={16} color="#059669" />
              <Text className="text-xs font-medium text-green-700 ml-1">Best Quote</Text>
            </View>
            <View className="flex-row items-center justify-between">
              <Text className="text-sm text-green-800 font-medium">${bestQuote.unitPrice.toFixed(2)} from {bestQuote.vendor}</Text>
              {bestQuote.url ? (
                <Pressable onPress={onOpenBestLink} className="px-2 py-1 rounded border border-green-300">
                  <Ionicons name="link-outline" size={14} color="#059669" />
                </Pressable>
              ) : null}
            </View>
            <View className="flex-row items-center mt-1">
              {bestQuote.matchedVia ? (
                <View className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 mr-2">
                  <Text className="text-emerald-700 text-xxs">Scraped • {bestQuote.matchedVia}</Text>
                </View>
              ) : null}
              {bestQuote.stale ? (
                <View className="px-2 py-0.5 rounded-full bg-yellow-50 border border-yellow-200">
                  <Text className="text-yellow-700 text-xxs">Stale</Text>
                </View>
              ) : null}
            </View>
          </View>
        )}

        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center">
            <View className={`w-2 h-2 rounded-full mr-2 ${confidenceColor}`} />
            <Text className="text-xs text-gray-500">{Math.round(line.score * 100)}% confidence</Text>
          </View>
          <View className="flex-row items-center">
            <View className="flex-row items-center mr-3">
              <Ionicons name="information-circle-outline" size={16} color="#6B7280" />
              <Text className="text-xs text-gray-500 ml-1">{line.quotes?.length || 0} quotes</Text>
            </View>
            {onAuditPress && (
              <Pressable onPress={onAuditPress} className="flex-row items-center px-3 py-2 rounded-lg border border-blue-300" style={{ backgroundColor: "#EFF6FF" }}>
                <Ionicons name="analytics-outline" size={16} color="#3B82F6" />
                <Text className="text-xs text-blue-600 ml-1 font-medium">Audit</Text>
              </Pressable>
            )}
            <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color="#9CA3AF" style={{ marginLeft: 8 }} />
          </View>
        </View>
      </Pressable>

      {expanded && (
        <View>
          <View className="h-px bg-gray-200 my-3" />
          {otherQuotes.length === 0 ? (
            <Text className="text-sm text-gray-500">No additional quotes</Text>
          ) : (
            <View>
              <Text className="text-sm font-semibold text-gray-900 mb-2">Other Quotes</Text>
              {otherQuotes.map((q, idx) => (
                <View key={idx} className="flex-row items-center justify-between py-2">
                  <View className="flex-1 pr-3">
                    <Text className="text-sm text-gray-800">${q.unitPrice.toFixed(2)} • {q.vendor}</Text>
                    <Text className="text-xs text-gray-500">{new Date(q.priceAsOf).toLocaleDateString()} • {q.stock || ""}</Text>
                    <View className="flex-row items-center mt-1">
                      {q.matchedVia ? (
                        <View className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 mr-2">
                          <Text className="text-emerald-700 text-xxs">Scraped • {q.matchedVia}</Text>
                        </View>
                      ) : null}
                      {q.stale ? (
                        <View className="px-2 py-0.5 rounded-full bg-yellow-50 border border-yellow-200">
                          <Text className="text-yellow-700 text-xxs">Stale</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {q.url ? (
                    <Pressable onPress={() => Linking.openURL(q.url!)} className="px-3 py-1 rounded-full border border-gray-300">
                      <Text className="text-xs text-gray-700">Open</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          )}
          <View className={`px-2 py-1 rounded-full ${confidenceBadgeBg} self-start mt-2`}>
            <Text className={`text-xs ${confidenceBadgeText}`}>Selected price ${line.unitPrice.toFixed(2)}</Text>
          </View>
        </View>
      )}
    </View>
  );
}
