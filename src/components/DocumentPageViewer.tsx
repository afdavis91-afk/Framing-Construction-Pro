import React, { useState, useCallback, useEffect } from "react";
import { View, Text } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  runOnJS,
  clamp,
} from "react-native-reanimated";
import { PDFPageInfo, DocumentViewerBBox } from "../types/construction";

interface DocumentPageViewerProps {
  page: PDFPageInfo;
  containerWidth: number;
  containerHeight: number;
  highlights?: DocumentViewerBBox[];
  onZoomChange?: (zoomLevel: number) => void;
  onPanChange?: (panOffset: { x: number; y: number }) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3.0;

export default function DocumentPageViewer({
  page,
  containerWidth,
  containerHeight,
  highlights = [],
  onZoomChange,
  onPanChange,
}: DocumentPageViewerProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const [imageError, setImageError] = useState(false);
  const [imageLoading, setImageLoading] = useState(true);

  const initialScale = Math.min(
    containerWidth / page.width,
    containerHeight / page.height
  );

  const [currentZoom, setCurrentZoom] = useState(initialScale);

  // Debug logging
  useEffect(() => {
    console.log('[DocumentPageViewer] Page info:', {
      pageNumber: page.pageNumber,
      fullImagePath: page.fullImagePath,
      thumbnailPath: page.thumbnailPath,
      width: page.width,
      height: page.height,
      fileSize: page.fileSize
    });
    
    // Additional debug: check if file exists
    import('expo-file-system').then(FileSystem => {
      const cleanPath = page.fullImagePath.replace('file://', '');
      FileSystem.getInfoAsync(cleanPath).then(info => {
        console.log('[DocumentPageViewer] File exists check:', {
          path: cleanPath,
          exists: info.exists,
          size: info.exists && !info.isDirectory ? (info as any).size : 0
        });
      }).catch(err => {
        console.log('[DocumentPageViewer] File check error:', err);
      });
    });
  }, [page]);

  const updateZoom = useCallback(
    (newZoom: number) => {
      setCurrentZoom(newZoom);
      onZoomChange?.(newZoom);
    },
    [onZoomChange]
  );

  const updatePan = useCallback(
    (newPan: { x: number; y: number }) => {
      onPanChange?.(newPan);
    },
    [onPanChange]
  );

  const pinchGesture = Gesture.Pinch()
    .onUpdate((event) => {
      const newScale = clamp(
        savedScale.value * event.scale,
        MIN_ZOOM * initialScale,
        MAX_ZOOM * initialScale
      );
      scale.value = newScale;
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      runOnJS(updateZoom)(scale.value / initialScale);
    });

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      const maxTranslateX = Math.max(0, (page.width * scale.value - containerWidth) / 2);
      const maxTranslateY = Math.max(0, (page.height * scale.value - containerHeight) / 2);
      translateX.value = clamp(
        savedTranslateX.value + event.translationX,
        -maxTranslateX,
        maxTranslateX
      );
      translateY.value = clamp(
        savedTranslateY.value + event.translationY,
        -maxTranslateY,
        maxTranslateY
      );
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
      runOnJS(updatePan)({ x: translateX.value, y: translateY.value });
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const targetScale = scale.value > initialScale * 1.5 ? initialScale : initialScale * 2;
      scale.value = withSpring(targetScale);
      savedScale.value = targetScale;
      if (targetScale === initialScale) {
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
        runOnJS(updatePan)({ x: 0, y: 0 });
      }
      runOnJS(updateZoom)(targetScale / initialScale);
    });

  const composedGesture = Gesture.Simultaneous(
    Gesture.Race(doubleTapGesture, pinchGesture),
    panGesture
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const convertPDFToScreen = (bbox: DocumentViewerBBox) => {
    return {
      left: bbox.x * (currentZoom),
      top: (page.height - bbox.y - bbox.height) * (currentZoom),
      width: bbox.width * (currentZoom),
      height: bbox.height * (currentZoom),
    };
  };

  useEffect(() => {
    scale.value = initialScale;
    savedScale.value = initialScale;
    setCurrentZoom(1);
  }, [initialScale]);

  return (
    <View
      style={{
        width: containerWidth,
        height: containerHeight,
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <GestureDetector gesture={composedGesture}>
        <Animated.View style={[animatedStyle]}>
          <Image
            source={{ uri: page.fullImagePath }}
            style={{
              width: page.width * initialScale,
              height: page.height * initialScale,
            }}
            contentFit="contain"
            transition={200}
            placeholder={{ blurhash: "L6PZfSi_.AyE_3t7t7R**0o#DgR4" }}
            onLoadStart={() => {
              console.log('[DocumentPageViewer] Image loading started for:', page.fullImagePath);
              setImageLoading(true);
              setImageError(false);
            }}
            onLoad={() => {
              console.log('[DocumentPageViewer] Image loaded successfully for:', page.fullImagePath);
              setImageLoading(false);
              setImageError(false);
            }}
            onError={(error) => {
              console.error('[DocumentPageViewer] Image failed to load:', page.fullImagePath, error);
              setImageError(true);
              setImageLoading(false);
            }}
          />

          {imageLoading && (
            <View
              style={{
                position: "absolute",
                width: page.width * initialScale,
                height: page.height * initialScale,
                backgroundColor: "rgba(0, 0, 0, 0.5)",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 1,
              }}
            >
              <Text style={{ color: 'white', fontSize: 16 }}>Loading image...</Text>
            </View>
          )}

          {imageError && (
            <View
              style={{
                position: "absolute",
                width: page.width * initialScale,
                height: page.height * initialScale,
                backgroundColor: "rgba(255, 255, 255, 0.9)",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 1,
                padding: 20,
              }}
            >
              <Text style={{ color: 'red', fontSize: 16, textAlign: 'center', marginBottom: 10 }}>
                Failed to load image
              </Text>
              <Text style={{ color: 'gray', fontSize: 12, textAlign: 'center' }}>
                Path: {page.fullImagePath}
              </Text>
              <Text style={{ color: 'gray', fontSize: 12, textAlign: 'center' }}>
                File size: {page.fileSize} bytes
              </Text>
            </View>
          )}

          {highlights.map((h, idx) => {
            const c = convertPDFToScreen(h);
            return (
              <Animated.View
                key={idx}
                style={{
                  position: "absolute",
                  left: c.left,
                  top: c.top,
                  width: c.width,
                  height: c.height,
                  backgroundColor: h.color || "rgba(255, 255, 0, 0.3)",
                  borderWidth: 2,
                  borderColor: h.color || "rgba(255, 255, 0, 0.8)",
                  borderRadius: 4,
                }}
              />
            );
          })}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
