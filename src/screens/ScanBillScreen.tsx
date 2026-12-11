import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type FlashMode } from 'expo-camera';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { DemoBanner } from '@/components/DemoBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { LoadingState } from '@/components/StateView';
import {
  CardShadow,
  MaxContentWidth,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import {
  persistBillImageLocally,
  validateSupportedBillImage,
} from '@/services/imageStorage';
import { isOnDeviceOcrAvailable, runOnDeviceBillOcr } from '@/services/ocrService';
import { createPendingScanDraft } from '@/services/scanDraftStore';

export default function ScanBillScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [cameraReady, setCameraReady] = useState(false);
  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [capturedMimeType, setCapturedMimeType] = useState<string | null>(null);
  const [persistedUri, setPersistedUri] = useState<string | null>(null);

  const [isCapturing, setIsCapturing] = useState(false);
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [isExtractingOcr, setIsExtractingOcr] = useState(false);
  const [ocrProgressText, setOcrProgressText] = useState('Reading printed milk bill (OCR)...');
  const [scanError, setScanError] = useState<string | null>(null);

  const ocrSupported = isOnDeviceOcrAvailable();
  const isWeb = Platform.OS === 'web';

  const handleCancel = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleCapturePhoto = async () => {
    if (!cameraRef.current || !cameraReady || isCapturing) {
      return;
    }

    setScanError(null);
    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
      });
      if (!photo?.uri) {
        setScanError('Camera did not return a photo. Please try again.');
        return;
      }
      setCapturedUri(photo.uri);
      setCapturedMimeType('image/jpeg');
      setPersistedUri(null);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to capture photo from camera.'
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handlePickFromGallery = async () => {
    setScanError(null);
    try {
      const mediaPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!mediaPerm.granted) {
        setScanError(
          mediaPerm.canAskAgain
            ? 'Gallery permission is needed to pick an existing milk bill image.'
            : 'Gallery permission was denied. Enable Photos access in Android Settings.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.92,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return;
      }

      const asset = result.assets[0];
      const check = validateSupportedBillImage(asset.uri, asset.mimeType);
      if (!check.valid) {
        setScanError(check.error ?? 'Unsupported image format.');
        return;
      }

      setCapturedUri(asset.uri);
      setCapturedMimeType(asset.mimeType ?? null);
      setPersistedUri(null);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Could not open photo gallery.'
      );
    }
  };

  const handleLaunchSystemCameraWithCrop = async () => {
    setScanError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setScanError(
          perm.canAskAgain
            ? 'Camera permission is required to photograph a milk bill.'
            : 'Camera permission was denied. Enable Camera access in Android Settings.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.92,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return;
      }

      const asset = result.assets[0];
      setCapturedUri(asset.uri);
      setCapturedMimeType(asset.mimeType ?? 'image/jpeg');
      setPersistedUri(null);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to launch camera cropper.'
      );
    }
  };

  const handleRotateImage = async () => {
    if (!capturedUri || isAdjusting) {
      return;
    }

    setScanError(null);
    setIsAdjusting(true);
    try {
      const context = ImageManipulator.manipulate(capturedUri);
      context.rotate(90);
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.92,
      });
      setCapturedUri(saved.uri);
      setCapturedMimeType('image/jpeg');
      setPersistedUri(null);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Could not rotate this image.'
      );
    } finally {
      setIsAdjusting(false);
    }
  };

  const handleRetake = () => {
    setCapturedUri(null);
    setCapturedMimeType(null);
    setPersistedUri(null);
    setScanError(null);
  };

  const ensurePersistedImage = async (): Promise<string> => {
    if (persistedUri) {
      return persistedUri;
    }
    if (!capturedUri) {
      throw new Error('No bill image selected.');
    }
    const saved = await persistBillImageLocally(capturedUri, capturedMimeType);
    setPersistedUri(saved);
    return saved;
  };

  const handleRunOcrAndReview = async () => {
    if (!capturedUri || isExtractingOcr) {
      return;
    }

    setScanError(null);
    setOcrProgressText('Preparing image for reading...');
    setIsExtractingOcr(true);
    try {
      const savedImageUri = await ensurePersistedImage();
      const extraction = await runOnDeviceBillOcr(
        savedImageUri,
        capturedMimeType,
        (stage) => setOcrProgressText(stage)
      );

      const draftId = createPendingScanDraft({
        localImageUri: savedImageUri,
        extraction,
        ocrError: null,
      });

      router.push({ pathname: '/review-bill', params: { draftId } });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'OCR text extraction failed.';
      setScanError(message);
    } finally {
      setIsExtractingOcr(false);
    }
  };

  const handleProceedManualWithImage = async () => {
    if (!capturedUri) {
      router.push({ pathname: '/review-bill', params: { mode: 'new' } });
      return;
    }

    setScanError(null);
    try {
      const savedImageUri = await ensurePersistedImage();
      const draftId = createPendingScanDraft({
        localImageUri: savedImageUri,
        extraction: null,
        ocrError: scanError,
      });
      router.push({ pathname: '/review-bill', params: { draftId } });
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to save bill image locally.'
      );
    }
  };

  // Stage 1: Captured / Picked image preview & OCR extraction
  if (capturedUri) {
    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={
          <AppHeader
            title="Preview Milk Bill"
            subtitle="Check bill clarity before extraction"
            showBack
            onBackPress={handleCancel}
          />
        }>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {!ocrSupported ? (
            <DemoBanner
              tone="warning"
              title="On-Device OCR Unavailable Here"
              message="ML Kit OCR runs on Android/iOS development builds (not web). You can still attach this photo and enter bill numbers manually."
            />
          ) : null}

          {scanError ? (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={20}
                color={Palette.danger}
                style={styles.bannerIcon}
              />
              <Text style={styles.errorText}>{scanError}</Text>
            </View>
          ) : null}

          <View style={[styles.previewCard, CardShadow]}>
            <View style={styles.previewImageFrame}>
              <Image
                source={{ uri: capturedUri }}
                style={styles.previewImage}
                contentFit="contain"
              />
              {isExtractingOcr || isAdjusting ? (
                <View style={styles.ocrOverlay}>
                  <ActivityIndicator size="large" color={Palette.white} />
                  <Text style={styles.ocrOverlayText}>
                    {isAdjusting
                      ? 'Rotating image...'
                      : ocrProgressText}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.adjustRow}>
              <AppButton
                label="Rotate 90°"
                icon="rotate-right"
                variant="secondary"
                disabled={isExtractingOcr || isAdjusting}
                onPress={() => void handleRotateImage()}
                style={styles.flexButton}
              />
              <AppButton
                label="Retake"
                icon="camera-retake-outline"
                variant="outline"
                disabled={isExtractingOcr || isAdjusting}
                onPress={handleRetake}
                style={styles.flexButton}
              />
            </View>
          </View>

          <View style={styles.actionsStack}>
            <AppButton
              label={
                !ocrSupported
                  ? 'On-Device OCR Runs on Android APK Only'
                  : isExtractingOcr
                    ? 'Extracting Bill Text...'
                    : 'Extract Bill Details (OCR)'
              }
              icon="text-recognition"
              variant="success"
              loading={isExtractingOcr}
              disabled={!ocrSupported || isAdjusting}
              onPress={() => void handleRunOcrAndReview()}
            />

            <AppButton
              label="Enter Manually With This Photo"
              icon="pencil-outline"
              variant="secondary"
              disabled={isExtractingOcr || isAdjusting}
              onPress={() => void handleProceedManualWithImage()}
            />

            <AppButton
              label="Cancel Scanning"
              icon="close"
              variant="outline"
              disabled={isExtractingOcr}
              onPress={handleCancel}
            />
          </View>
        </ScrollView>
      </ScreenContainer>
    );
  }

  // Stage 2: Camera permission loading / request / denied state
  if (!cameraPermission) {
    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={<AppHeader title="Scan Milk Bill" subtitle="Checking camera..." showBack />}>
        <LoadingState message="Checking camera permission..." />
      </ScreenContainer>
    );
  }

  if (!cameraPermission.granted) {
    const permanentlyDenied = !cameraPermission.canAskAgain;

    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={
          <AppHeader
            title="Scan Milk Bill"
            subtitle="Camera Permission Needed"
            showBack
            onBackPress={handleCancel}
          />
        }>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {scanError ? (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={20}
                color={Palette.danger}
                style={styles.bannerIcon}
              />
              <Text style={styles.errorText}>{scanError}</Text>
            </View>
          ) : null}

          <View style={[styles.permissionCard, CardShadow]}>
            <View style={styles.permissionIconCircle}>
              <MaterialCommunityIcons
                name={permanentlyDenied ? 'camera-off-outline' : 'camera-outline'}
                size={38}
                color={permanentlyDenied ? Palette.warning : Palette.primary}
              />
            </View>
            <Text style={styles.permissionTitle}>
              {isWeb
                ? 'Browser Bill Upload'
                : permanentlyDenied
                  ? 'Camera Access Denied'
                  : 'Allow Camera to Scan Milk Bills'}
            </Text>
            <Text style={styles.permissionMessage}>
              {isWeb
                ? 'In a laptop or desktop browser, pick an existing milk bill photo from your computer or enter bill details manually. Live camera OCR runs on the Android APK.'
                : permanentlyDenied
                  ? 'Camera access was disabled for My Dairy. Open Android Settings to enable Camera, or pick an existing bill photo from your gallery.'
                  : 'My Dairy uses your phone camera only to scan milk society slips and store verified records locally.'}
            </Text>

            <View style={styles.permissionActions}>
              {!isWeb && permanentlyDenied ? (
                <AppButton
                  label="Open App Settings"
                  icon="cog-outline"
                  onPress={() => void Linking.openSettings()}
                />
              ) : !isWeb ? (
                <AppButton
                  label="Allow Camera Access"
                  icon="camera-outline"
                  onPress={() => void requestCameraPermission()}
                />
              ) : null}
              <AppButton
                label="Choose Photo from Gallery"
                icon="image-multiple-outline"
                variant="secondary"
                onPress={() => void handlePickFromGallery()}
              />
              <AppButton
                label="Enter Bill Manually"
                icon="pencil-plus-outline"
                variant="outline"
                onPress={() =>
                  router.push({ pathname: '/review-bill', params: { mode: 'new' } })
                }
              />
            </View>
          </View>
        </ScrollView>
      </ScreenContainer>
    );
  }

  // Stage 3: Full-screen camera interface matching reference
  return (
    <SafeAreaView style={styles.cameraScreenSafe} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.cameraScreenInner}>
        {/* Dark Top Bar */}
        <View style={styles.cameraTopBar}>
          <Pressable
            onPress={handleCancel}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.topCircleBtn, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="arrow-left" size={24} color={Palette.white} />
          </Pressable>

          <Text style={styles.cameraTitle}>Scan Milk Bill</Text>

          <Pressable
            onPress={() =>
              setFlashMode((prev) => (prev === 'off' ? 'on' : 'off'))
            }
            accessibilityRole="button"
            accessibilityLabel={flashMode === 'on' ? 'Turn flash off' : 'Turn flash on'}
            style={({ pressed }) => [
              styles.topCircleBtn,
              flashMode === 'on' && styles.flashActiveBtn,
              pressed && styles.pressed,
            ]}>
            <MaterialCommunityIcons
              name={flashMode === 'on' ? 'flash' : 'flash-off'}
              size={22}
              color={flashMode === 'on' ? '#FDE047' : Palette.white}
            />
          </Pressable>
        </View>

        {scanError ? (
          <View style={styles.cameraErrorBanner}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={Palette.white}
            />
            <Text style={styles.cameraErrorText}>{scanError}</Text>
          </View>
        ) : null}

        {/* Full-screen Live Viewfinder + Bracket Frame */}
        <View style={styles.viewfinderWrap}>
          <CameraView
            ref={cameraRef}
            style={styles.cameraPreview}
            facing="back"
            flash={flashMode}
            onCameraReady={() => setCameraReady(true)}
          />

          <View pointerEvents="none" style={styles.frameOverlayContainer}>
            <View style={styles.guideFrame}>
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />
            </View>
            <View style={styles.alignCaptionPill}>
              <Text style={styles.alignCaptionText}>
                Align the bill within the frame
              </Text>
            </View>
          </View>

          {!cameraReady ? (
            <View style={styles.cameraStartingOverlay}>
              <ActivityIndicator size="large" color={Palette.white} />
              <Text style={styles.ocrOverlayText}>Starting camera...</Text>
            </View>
          ) : null}
        </View>

        {/* Bottom Dark Shutter Controls */}
        <View style={styles.bottomControlBar}>
          <Pressable
            onPress={() => void handlePickFromGallery()}
            accessibilityRole="button"
            accessibilityLabel="Choose bill photo from gallery"
            style={({ pressed }) => [styles.galleryBtn, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name="image-outline"
              size={26}
              color={Palette.white}
            />
          </Pressable>

          <Pressable
            onPress={() => void handleCapturePhoto()}
            disabled={!cameraReady || isCapturing}
            accessibilityRole="button"
            accessibilityLabel="Capture milk bill photo"
            style={({ pressed }) => [
              styles.shutterOuter,
              (!cameraReady || isCapturing) && styles.disabledBtn,
              pressed && styles.shutterPressed,
            ]}>
            <View style={styles.shutterInner}>
              {isCapturing ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
            </View>
          </Pressable>

          <Pressable
            onPress={() => void handleLaunchSystemCameraWithCrop()}
            accessibilityRole="button"
            accessibilityLabel="Capture and crop with system camera"
            style={({ pressed }) => [styles.cropActionBtn, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="crop" size={22} color={Palette.white} />
            <Text style={styles.cropActionText}>Crop</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const CORNER_SIZE = 32;
const CORNER_THICKNESS = 3.5;

const styles = StyleSheet.create({
  cameraScreenSafe: {
    flex: 1,
    backgroundColor: '#060A12',
    alignItems: 'center',
  },
  cameraScreenInner: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    backgroundColor: '#060A12',
  },
  cameraTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: 'rgba(6, 10, 18, 0.92)',
  },
  topCircleBtn: {
    width: TouchTargets.minHeight,
    height: TouchTargets.minHeight,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flashActiveBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  cameraTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: Palette.white,
  },
  cameraErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
    backgroundColor: 'rgba(211, 47, 47, 0.9)',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  cameraErrorText: {
    flex: 1,
    ...Typography.caption,
    color: Palette.white,
    fontWeight: '600',
  },
  viewfinderWrap: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#0B1220',
  },
  cameraPreview: {
    flex: 1,
  },
  frameOverlayContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xxl,
    gap: Spacing.lg,
  },
  guideFrame: {
    width: '100%',
    height: '68%',
    maxHeight: 430,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: Palette.white,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 6,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 6,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 6,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 6,
  },
  alignCaptionPill: {
    backgroundColor: 'rgba(6, 10, 18, 0.65)',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  alignCaptionText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.white,
  },
  cameraStartingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 18, 32, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  bottomControlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.xl,
    backgroundColor: '#060A12',
  },
  galleryBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: {
    transform: [{ scale: 0.94 }],
  },
  cropActionBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  cropActionText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: Palette.white,
  },
  disabledBtn: {
    opacity: 0.5,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  previewCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  previewImageFrame: {
    height: 360,
    borderRadius: Radii.md,
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  ocrOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 76, 151, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  ocrOverlayText: {
    ...Typography.cardTitle,
    color: Palette.white,
    textAlign: 'center',
  },
  adjustRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  actionsStack: {
    gap: Spacing.sm,
  },
  permissionCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  permissionIconCircle: {
    width: 76,
    height: 76,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    ...Typography.title,
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  permissionMessage: {
    ...Typography.body,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  permissionActions: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Palette.dangerTint,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    padding: Spacing.md,
  },
  bannerIcon: {
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    ...Typography.body,
    fontSize: 14,
    color: Palette.danger,
  },
  pressed: {
    opacity: 0.78,
  },
});
