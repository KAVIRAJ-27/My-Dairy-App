import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type FlashMode } from 'expo-camera';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { DemoBanner } from '@/components/DemoBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { LoadingState } from '@/components/StateView';
import { CardShadow, Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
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
  const [scanError, setScanError] = useState<string | null>(null);

  const ocrSupported = isOnDeviceOcrAvailable();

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
    setIsExtractingOcr(true);
    try {
      const savedImageUri = await ensurePersistedImage();
      const extraction = await runOnDeviceBillOcr(savedImageUri, capturedMimeType);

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

  // Stage 1: Preview & OCR extraction once an image is captured or picked
  if (capturedUri) {
    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={
          <AppHeader
            title="Preview Milk Bill"
            subtitle="Check clarity before OCR extraction"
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
                      : 'Reading printed milk bill (OCR)...'}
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
                isExtractingOcr ? 'Extracting Bill Text...' : 'Extract Bill Details (OCR)'
              }
              icon="text-recognition"
              variant="success"
              loading={isExtractingOcr}
              disabled={isAdjusting}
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
              {permanentlyDenied
                ? 'Camera Access Denied'
                : 'Allow Camera to Scan Milk Bills'}
            </Text>
            <Text style={styles.permissionMessage}>
              {permanentlyDenied
                ? 'Camera access was disabled for My Dairy. Open Android Settings to enable Camera, or pick an existing bill photo from your gallery.'
                : 'My Dairy uses your phone camera only to scan milk society slips and save the receipt locally.'}
            </Text>

            <View style={styles.permissionActions}>
              {permanentlyDenied ? (
                <AppButton
                  label="Open App Settings"
                  icon="cog-outline"
                  onPress={() => void Linking.openSettings()}
                />
              ) : (
                <AppButton
                  label="Allow Camera Access"
                  icon="camera-outline"
                  onPress={() => void requestCameraPermission()}
                />
              )}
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

  // Stage 3: Active camera viewfinder
  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title="Scan Milk Bill"
          subtitle="Align receipt inside frame"
          showBack
          onBackPress={handleCancel}
          rightElement={
            <Pressable
              onPress={() =>
                setFlashMode((prev) => (prev === 'off' ? 'on' : 'off'))
              }
              accessibilityRole="button"
              accessibilityLabel="Toggle camera flash"
              style={({ pressed }) => [styles.flashBtn, pressed && styles.pressed]}>
              <MaterialCommunityIcons
                name={flashMode === 'on' ? 'flash' : 'flash-off'}
                size={20}
                color={Palette.white}
              />
              <Text style={styles.flashText}>
                {flashMode === 'on' ? 'Flash On' : 'Flash'}
              </Text>
            </Pressable>
          }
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

        <View style={[styles.cameraCard, CardShadow]}>
          <View style={styles.cameraBox}>
            <CameraView
              ref={cameraRef}
              style={styles.cameraPreview}
              facing="back"
              flash={flashMode}
              onCameraReady={() => setCameraReady(true)}
            />
            <View pointerEvents="none" style={styles.guideOverlay}>
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />
            </View>
            {!cameraReady ? (
              <View style={styles.cameraStartingOverlay}>
                <ActivityIndicator size="large" color={Palette.white} />
                <Text style={styles.ocrOverlayText}>Starting camera...</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.tipCaption}>
            Keep the printed receipt flat in good light so Liters, Fat, SNF, Rate, and Total are sharp.
          </Text>

          <AppButton
            label={isCapturing ? 'Capturing...' : 'Capture Milk Bill'}
            icon="camera"
            loading={isCapturing}
            disabled={!cameraReady}
            onPress={() => void handleCapturePhoto()}
          />
        </View>

        <View style={styles.secondaryOptions}>
          <AppButton
            label="Pick from Gallery (with Crop)"
            icon="image-edit-outline"
            variant="secondary"
            onPress={() => void handlePickFromGallery()}
          />
          <AppButton
            label="System Camera + Crop"
            icon="crop"
            variant="outline"
            onPress={() => void handleLaunchSystemCameraWithCrop()}
          />
          <AppButton
            label="Cancel"
            icon="close"
            variant="outline"
            onPress={handleCancel}
          />
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const CORNER_SIZE = 24;
const CORNER_THICKNESS = 3;

const styles = StyleSheet.create({
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  flashBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  flashText: {
    ...Typography.caption,
    color: Palette.white,
    fontWeight: '700',
  },
  cameraCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cameraBox: {
    height: 360,
    borderRadius: Radii.md,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  cameraPreview: {
    flex: 1,
  },
  guideOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    margin: Spacing.lg,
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
  cameraStartingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  tipCaption: {
    ...Typography.caption,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  secondaryOptions: {
    gap: Spacing.sm,
  },
  previewCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  previewImageFrame: {
    height: 340,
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
    backgroundColor: 'rgba(13, 71, 161, 0.78)',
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
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  permissionIconCircle: {
    width: TouchTargets.minHeight + 24,
    height: TouchTargets.minHeight + 24,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    ...Typography.sectionTitle,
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
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
  },
  bannerIcon: {
    marginTop: 1,
  },
  errorText: {
    flex: 1,
    ...Typography.caption,
    color: Palette.danger,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
  },
});
