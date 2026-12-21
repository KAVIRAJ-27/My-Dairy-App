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
  Platform,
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
import {
  CardShadow,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';
import {
  persistBillImageLocally,
  validateSupportedBillImage,
} from '@/services/imageStorage';
import { isAnyOcrAvailable, runMilkBillOcr } from '@/services/ocrService';
import { createPendingScanDraft } from '@/services/scanDraftStore';

export default function ScanBillScreen() {
  const router = useRouter();
  const { t } = useLanguage();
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
  const [ocrProgressText, setOcrProgressText] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const ocrSupported = isAnyOcrAvailable();
  const isWeb = Platform.OS === 'web';

  const translateOcrStage = (stage: string): string => {
    if (stage === 'Preparing image for reading...') return t.scan.progressPreparing;
    if (stage === 'Compressing image for upload...') return t.scan.progressCompressing;
    if (stage === 'Reading bill layout with AI OCR...') return t.scan.progressCloudAi;
    if (stage === 'Cloud OCR unavailable — reading on-device...') {
      return t.scan.progressCloudFallback;
    }
    if (stage === 'Reading printed bill text (Pass 1)...') return t.scan.progressPass1;
    if (stage === 'Refining bill focus and retrying...') return t.scan.progressRefining;
    if (stage === 'Checking alternate orientation...') return t.scan.progressRotating;
    return t.scan.progressReadingDefault;
  };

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
        setScanError(t.scan.errNoPhoto);
        return;
      }
      setCapturedUri(photo.uri);
      setCapturedMimeType('image/jpeg');
      setPersistedUri(null);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : t.scan.errCapture);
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
            ? t.scan.errGalleryPermAsk
            : t.scan.errGalleryPermDenied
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
        setScanError(check.error ?? t.scan.errUnsupportedFormat);
        return;
      }

      setCapturedUri(asset.uri);
      setCapturedMimeType(asset.mimeType ?? null);
      setPersistedUri(null);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : t.scan.errGalleryOpen);
    }
  };

  const handleLaunchSystemCameraWithCrop = async () => {
    setScanError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setScanError(
          perm.canAskAgain
            ? t.scan.errCameraPermAsk
            : t.scan.errCameraPermDenied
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
      setScanError(err instanceof Error ? err.message : t.scan.errCameraCropper);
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
      setScanError(err instanceof Error ? err.message : t.scan.errRotate);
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
      throw new Error(t.scan.errNoBillSelected);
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
    setOcrProgressText(t.scan.progressPreparing);
    setIsExtractingOcr(true);
    try {
      const savedImageUri = await ensurePersistedImage();
      const extraction = await runMilkBillOcr(
        savedImageUri,
        capturedMimeType,
        (stage) => setOcrProgressText(translateOcrStage(stage))
      );

      const draftId = createPendingScanDraft({
        localImageUri: savedImageUri,
        extraction,
        ocrError: null,
      });

      router.push({ pathname: '/review-bill', params: { draftId } });
    } catch (err) {
      const message = err instanceof Error ? err.message : t.scan.errOcrFailed;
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
      setScanError(err instanceof Error ? err.message : t.scan.errSaveLocal);
    }
  };

  // Stage 1: Preview & OCR extraction once an image is captured or picked
  if (capturedUri) {
    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={
          <AppHeader
            title={t.scan.previewTitle}
            subtitle={t.scan.previewSubtitle}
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
              title={t.scan.ocrUnavailableTitle}
              message={t.scan.ocrUnavailableMessage}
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
                      ? t.scan.rotatingImage
                      : (ocrProgressText ?? t.scan.progressReadingDefault)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.adjustRow}>
              <AppButton
                label={t.scan.rotate90}
                icon="rotate-right"
                variant="secondary"
                disabled={isExtractingOcr || isAdjusting}
                onPress={() => void handleRotateImage()}
                style={styles.flexButton}
              />
              <AppButton
                label={t.scan.retake}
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
                  ? t.scan.ocrButtonWebOnly
                  : isExtractingOcr
                    ? t.scan.ocrButtonExtracting
                    : scanError
                      ? t.scan.ocrButtonRetry
                      : t.scan.ocrButtonExtract
              }
              icon="text-recognition"
              variant="success"
              loading={isExtractingOcr}
              disabled={!ocrSupported || isAdjusting}
              onPress={() => void handleRunOcrAndReview()}
            />

            <AppButton
              label={t.scan.enterManualWithPhoto}
              icon="pencil-outline"
              variant="secondary"
              disabled={isExtractingOcr || isAdjusting}
              onPress={() => void handleProceedManualWithImage()}
            />

            <AppButton
              label={t.scan.cancelScanning}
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
        header={
          <AppHeader
            title={t.scan.headerTitle}
            subtitle={t.scan.checkingCamera}
            showBack
          />
        }>
        <LoadingState message={t.scan.checkingCameraMsg} />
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
            title={t.scan.headerTitle}
            subtitle={t.scan.permissionNeededSub}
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
                ? t.scan.webUploadTitle
                : permanentlyDenied
                  ? t.scan.cameraDeniedTitle
                  : t.scan.allowCameraTitle}
            </Text>
            <Text style={styles.permissionMessage}>
              {isWeb
                ? t.scan.webUploadMsg
                : permanentlyDenied
                  ? t.scan.cameraDeniedMsg
                  : t.scan.allowCameraMsg}
            </Text>

            <View style={styles.permissionActions}>
              {!isWeb && permanentlyDenied ? (
                <AppButton
                  label={t.scan.openAppSettings}
                  icon="cog-outline"
                  onPress={() => void Linking.openSettings()}
                />
              ) : !isWeb ? (
                <AppButton
                  label={t.scan.allowCameraAccess}
                  icon="camera-outline"
                  onPress={() => void requestCameraPermission()}
                />
              ) : null}
              <AppButton
                label={t.scan.chooseFromGallery}
                icon="image-multiple-outline"
                variant="secondary"
                onPress={() => void handlePickFromGallery()}
              />
              <AppButton
                label={t.scan.enterManually}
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

  // Stage 3: Active camera viewfinder (original clean card layout)
  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title={t.scan.headerTitle}
          subtitle={t.scan.alignHint}
          showBack
          onBackPress={handleCancel}
          rightElement={
            <Pressable
              onPress={() =>
                setFlashMode((prev) => (prev === 'off' ? 'on' : 'off'))
              }
              accessibilityRole="button"
              accessibilityLabel={
                flashMode === 'on' ? t.scan.flashOffA11y : t.scan.flashOnA11y
              }
              style={({ pressed }) => [styles.flashBtn, pressed && styles.pressed]}>
              <MaterialCommunityIcons
                name={flashMode === 'on' ? 'flash' : 'flash-off'}
                size={20}
                color={Palette.white}
              />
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
                <Text style={styles.ocrOverlayText}>{t.scan.startingCamera}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.tipCaption}>{t.scan.alignHint}</Text>

          <AppButton
            label={t.scan.captureA11y}
            icon="camera"
            loading={isCapturing}
            disabled={!cameraReady}
            onPress={() => void handleCapturePhoto()}
          />
        </View>

        <View style={styles.secondaryOptions}>
          <AppButton
            label={t.scan.chooseFromGallery}
            icon="image-edit-outline"
            variant="secondary"
            onPress={() => void handlePickFromGallery()}
          />
          <AppButton
            label={t.scan.crop}
            icon="crop"
            variant="outline"
            onPress={() => void handleLaunchSystemCameraWithCrop()}
          />
          <AppButton
            label={t.common.cancel}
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
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    width: 40,
    height: 40,
    borderRadius: Radii.pill,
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
