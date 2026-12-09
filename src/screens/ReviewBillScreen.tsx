import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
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
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/StateView';
import { CardShadow, Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { formatCurrency } from '@/services/analytics';
import { getMilkRecordById } from '@/services/database';
import { doesLocalBillImageExist } from '@/services/imageStorage';
import {
  getPendingScanDraft,
  removePendingScanDraft,
  type PendingScanDraft,
} from '@/services/scanDraftStore';
import { getSignedBillImageUrl } from '@/services/syncService';
import type {
  FarmerProfile,
  MilkBillInput,
  MilkBillRecord,
  MilkShift,
  MilkType,
} from '@/types/dairy';
import type { FieldConfidence, OcrConfidenceMap, OcrFieldKey } from '@/types/ocr';

interface FormErrors {
  billNumber?: string;
  collectionDate?: string;
  societyName?: string;
  farmerName?: string;
  quantityLiters?: string;
  fatPercent?: string;
  snfPercent?: string;
  proteinPercent?: string;
  ratePerLiter?: string;
  totalAmount?: string;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildConfidenceMap(draft: PendingScanDraft | null): OcrConfidenceMap {
  if (!draft?.extraction) {
    return {};
  }
  const ex = draft.extraction;
  return {
    farmerName: ex.farmerName.confidence,
    farmerCode: ex.farmerCode.confidence,
    societyName: ex.societyName.confidence,
    billNumber: ex.billNumber.confidence,
    collectionDate: ex.collectionDate.confidence,
    shift: ex.shift.confidence,
    milkType: ex.milkType.confidence,
    quantityLiters: ex.quantityLiters.confidence,
    fatPercent: ex.fatPercent.confidence,
    snfPercent: ex.snfPercent.confidence,
    proteinPercent: ex.proteinPercent.confidence,
    ratePerLiter: ex.ratePerLiter.confidence,
    totalAmount: ex.totalAmount.confidence,
  };
}

interface ReviewBillFormProps {
  existingRecord: MilkBillRecord | null;
  scanDraft: PendingScanDraft | null;
  profile: FarmerProfile;
  onSaveRecord: (input: MilkBillInput) => Promise<MilkBillRecord>;
  onRetrySync: (recordId: string) => Promise<{ ok: boolean; error?: string }>;
  onCheckDuplicate: (params: {
    billNumber: string;
    collectionDate: string;
    shift: MilkShift;
    totalAmount: number;
    excludeId?: string;
  }) => Promise<MilkBillRecord | null>;
  onRemoveRecord: (id: string) => Promise<void>;
}

function ReviewBillForm({
  existingRecord,
  scanDraft,
  profile,
  onSaveRecord,
  onRetrySync,
  onCheckDuplicate,
  onRemoveRecord,
}: ReviewBillFormProps) {
  const router = useRouter();
  const { isSignedIn, user, supabaseConfig } = useAuth();
  const today = getTodayIso();
  const extraction = scanDraft?.extraction ?? null;
  const isOcrMode = Boolean(scanDraft);
  const confidenceMap = buildConfidenceMap(scanDraft);

  const [billNumber, setBillNumber] = useState(
    existingRecord
      ? existingRecord.billNumber
      : extraction
        ? (extraction.billNumber.value ?? '')
        : `BILL-${today.replaceAll('-', '').slice(2)}`
  );
  const [collectionDate, setCollectionDate] = useState(
    existingRecord
      ? existingRecord.collectionDate
      : extraction
        ? (extraction.collectionDate.value ?? '')
        : today
  );
  const [shift, setShift] = useState<MilkShift>(
    existingRecord
      ? existingRecord.shift
      : extraction?.shift.value ?? 'Morning'
  );
  const [milkType, setMilkType] = useState<MilkType>(
    existingRecord
      ? existingRecord.milkType
      : extraction?.milkType.value ?? profile.preferredMilkType
  );
  const [societyName, setSocietyName] = useState(
    existingRecord
      ? existingRecord.societyName
      : extraction
        ? (extraction.societyName.value ?? '')
        : profile.societyName
  );
  const [farmerName, setFarmerName] = useState(
    existingRecord
      ? existingRecord.farmerName
      : extraction
        ? (extraction.farmerName.value ?? '')
        : profile.farmerName
  );
  const [farmerCode, setFarmerCode] = useState(
    existingRecord
      ? existingRecord.farmerCode
      : extraction
        ? (extraction.farmerCode.value ?? '')
        : profile.farmerCode
  );
  const [quantityLiters, setQuantityLiters] = useState(
    existingRecord
      ? String(existingRecord.quantityLiters)
      : extraction?.quantityLiters.value !== null &&
          extraction?.quantityLiters.value !== undefined
        ? String(extraction.quantityLiters.value)
        : ''
  );
  const [fatPercent, setFatPercent] = useState(
    existingRecord
      ? String(existingRecord.fatPercent)
      : extraction?.fatPercent.value !== null &&
          extraction?.fatPercent.value !== undefined
        ? String(extraction.fatPercent.value)
        : ''
  );
  const [snfPercent, setSnfPercent] = useState(
    existingRecord
      ? String(existingRecord.snfPercent)
      : extraction?.snfPercent.value !== null &&
          extraction?.snfPercent.value !== undefined
        ? String(extraction.snfPercent.value)
        : ''
  );
  const [proteinPercent, setProteinPercent] = useState(
    existingRecord && existingRecord.proteinPercent !== null
      ? String(existingRecord.proteinPercent)
      : extraction?.proteinPercent.value !== null &&
          extraction?.proteinPercent.value !== undefined
        ? String(extraction.proteinPercent.value)
        : ''
  );
  const [ratePerLiter, setRatePerLiter] = useState(
    existingRecord && existingRecord.ratePerLiter !== null
      ? String(existingRecord.ratePerLiter)
      : extraction?.ratePerLiter.value !== null &&
          extraction?.ratePerLiter.value !== undefined
        ? String(extraction.ratePerLiter.value)
        : ''
  );
  const [totalAmount, setTotalAmount] = useState(
    existingRecord
      ? String(existingRecord.totalAmount)
      : extraction?.totalAmount.value !== null &&
          extraction?.totalAmount.value !== undefined
        ? String(extraction.totalAmount.value)
        : ''
  );
  const [notes, setNotes] = useState(existingRecord ? existingRecord.notes : '');

  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [signedCloudImageUrl, setSignedCloudImageUrl] = useState<string | null>(null);
  const [loadingCloudImage, setLoadingCloudImage] = useState<boolean>(false);

  const attachedImageUri =
    scanDraft?.localImageUri ?? existingRecord?.localImageUri ?? null;
  const imageAvailableOnDisk = doesLocalBillImageExist(attachedImageUri);
  const remoteReceiptPath = existingRecord?.receiptImagePath ?? null;

  useEffect(() => {
    if (imageAvailableOnDisk || !remoteReceiptPath || !user?.id) {
      return;
    }
    let cancelled = false;
    async function loadSignedUrl(path: string, userId: string) {
      setLoadingCloudImage(true);
      try {
        const url = await getSignedBillImageUrl(path, userId);
        if (!cancelled && url) {
          setSignedCloudImageUrl(url);
        }
      } finally {
        if (!cancelled) {
          setLoadingCloudImage(false);
        }
      }
    }
    void loadSignedUrl(remoteReceiptPath, user.id);
    return () => {
      cancelled = true;
    };
  }, [imageAvailableOnDisk, remoteReceiptPath, user?.id]);

  const displayImageUri = imageAvailableOnDisk
    ? attachedImageUri
    : signedCloudImageUrl;
  const hasAnyReceiptSource = Boolean(attachedImageUri || remoteReceiptPath);

  const getAttentionBadge = (
    key: OcrFieldKey,
    currentVal: string
  ): 'missing' | 'uncertain' | undefined => {
    if (!isOcrMode) return undefined;
    const conf: FieldConfidence | undefined = confidenceMap[key];
    if (!currentVal.trim() && (conf === 'missing' || !conf)) {
      return 'missing';
    }
    if (conf === 'uncertain') {
      return 'uncertain';
    }
    return undefined;
  };

  const validateForm = (): boolean => {
    const nextErrors: FormErrors = {};

    if (!billNumber.trim()) {
      nextErrors.billNumber = 'Bill number is required.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(collectionDate.trim())) {
      nextErrors.collectionDate = 'Use YYYY-MM-DD format (e.g. 2026-12-08).';
    }
    if (!societyName.trim()) {
      nextErrors.societyName = 'Society name is required.';
    }

    const qty = Number(quantityLiters);
    if (!quantityLiters.trim() || !Number.isFinite(qty) || qty <= 0 || qty > 5000) {
      nextErrors.quantityLiters = 'Enter milk quantity between 0.1 and 5000 L.';
    }

    const fat = Number(fatPercent);
    if (!fatPercent.trim() || !Number.isFinite(fat) || fat <= 0 || fat > 20) {
      nextErrors.fatPercent = 'Enter Fat % between 0.1 and 20.';
    }

    const snf = Number(snfPercent);
    if (!snfPercent.trim() || !Number.isFinite(snf) || snf <= 0 || snf > 20) {
      nextErrors.snfPercent = 'Enter SNF % between 0.1 and 20.';
    }

    if (proteinPercent.trim()) {
      const protein = Number(proteinPercent);
      if (!Number.isFinite(protein) || protein <= 0 || protein > 15) {
        nextErrors.proteinPercent = 'Enter valid Protein % or leave blank.';
      }
    }

    if (ratePerLiter.trim()) {
      const rate = Number(ratePerLiter);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 500) {
        nextErrors.ratePerLiter = 'Enter valid rate per liter or leave blank.';
      }
    }

    const total = Number(totalAmount);
    if (!totalAmount.trim() || !Number.isFinite(total) || total <= 0) {
      nextErrors.totalAmount = 'Enter printed payment amount greater than 0.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const performSave = async () => {
    setSaving(true);
    try {
      const isEditingDemo = existingRecord?.isDemo ?? false;
      const entrySource = existingRecord
        ? existingRecord.entrySource
        : scanDraft
          ? 'ocr_scan'
          : 'manual_draft';

      const ownerUserId =
        existingRecord?.userId !== undefined && existingRecord.userId !== null
          ? existingRecord.userId
          : (user?.id ?? null);

      const receiptImagePath = existingRecord?.receiptImagePath ?? null;

      await onSaveRecord({
        id: existingRecord?.id,
        cloudId: existingRecord?.cloudId ?? undefined,
        userId: ownerUserId,
        billNumber,
        collectionDate,
        shift,
        milkType,
        societyName,
        farmerName: farmerName.trim(),
        farmerCode: farmerCode.trim() || profile.farmerCode,
        quantityLiters: Number(quantityLiters),
        fatPercent: Number(fatPercent),
        snfPercent: Number(snfPercent),
        proteinPercent: proteinPercent.trim() ? Number(proteinPercent) : null,
        ratePerLiter: ratePerLiter.trim() ? Number(ratePerLiter) : null,
        totalAmount: Number(totalAmount),
        localImageUri: attachedImageUri,
        receiptImagePath,
        ocrRawText:
          extraction?.rawText ?? existingRecord?.ocrRawText ?? null,
        isDemo: isEditingDemo,
        entrySource,
        syncStatus: isEditingDemo ? 'demo_sample' : 'pending',
        notes,
      });

      if (scanDraft) {
        removePendingScanDraft(scanDraft.id);
      }

      Alert.alert(
        'Saved Locally',
        'Verified milk bill details and receipt reference have been saved in SQLite.',
        [
          {
            text: 'OK',
            onPress: () => {
              router.replace('/(tabs)/history');
            },
          },
        ]
      );
    } catch (err) {
      // Scanned image remains persisted on disk and attached in UI so retry never loses it.
      Alert.alert(
        'Save Failed',
        err instanceof Error
          ? `${err.message} Your scanned bill image is still preserved.`
          : 'Unable to save milk bill. Your scanned image is preserved.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSavePress = async () => {
    if (!validateForm()) {
      return;
    }

    const total = Number(totalAmount);
    const duplicate = await onCheckDuplicate({
      billNumber: billNumber.trim(),
      collectionDate: collectionDate.trim(),
      shift,
      totalAmount: total,
      excludeId: existingRecord?.id,
    });

    if (duplicate) {
      Alert.alert(
        'Possible Duplicate Bill',
        `A record (${duplicate.billNumber} on ${duplicate.collectionDate}, ${duplicate.shift}) with ${formatCurrency(duplicate.totalAmount, profile.currencySymbol)} already exists. Save anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save Anyway', onPress: () => void performSave() },
        ]
      );
      return;
    }

    if (isOcrMode) {
      Alert.alert(
        'Confirm Bill Details',
        `Save verified bill ${billNumber.trim()} (${quantityLiters.trim()} L, Fat ${fatPercent.trim()}%, SNF ${snfPercent.trim()}%, Total ${formatCurrency(total, profile.currencySymbol)}) to SQLite?`,
        [
          { text: 'Review Again', style: 'cancel' },
          { text: 'Confirm & Save', onPress: () => void performSave() },
        ]
      );
      return;
    }

    await performSave();
  };

  const handleDelete = () => {
    if (!existingRecord) return;

    Alert.alert(
      'Delete Bill Record?',
      `Remove ${existingRecord.billNumber} and any attached local receipt photo?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await onRemoveRecord(existingRecord.id);
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)/history');
              }
            } catch (err) {
              Alert.alert(
                'Delete Failed',
                err instanceof Error ? err.message : 'Could not delete record.'
              );
            }
          },
        },
      ]
    );
  };

  const parsedTotal = Number(totalAmount);
  const displayTotal = Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 0;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {existingRecord?.isDemo ? (
          <DemoBanner
            title="Sample Demo Bill"
            message="This is sample demo data for testing. Changes you save are stored locally in SQLite on your phone."
          />
        ) : scanDraft?.ocrError ? (
          <DemoBanner
            tone="warning"
            title="OCR Did Not Complete"
            message={`${scanDraft.ocrError} Your receipt photo is attached below so you can verify and enter details manually.`}
          />
        ) : isOcrMode ? (
          <DemoBanner
            title="Verify OCR Bill Details"
            message="Fields highlighted in amber were not clearly printed or could not be recognized. Check every number against your bill photo before saving."
          />
        ) : (
          <DemoBanner
            title="Manual Entry Mode"
            message="Enter printed bill details directly from your milk society receipt. Nothing is saved until you confirm."
          />
        )}

        {extraction?.warnings.map((warning) => (
          <DemoBanner
            key={warning}
            tone="warning"
            title="Verification Check"
            message={warning}
          />
        ))}

        {hasAnyReceiptSource ? (
          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.imageHeaderRow}>
              <Text style={styles.sectionTitle}>Scanned Bill Receipt</Text>
              {displayImageUri ? (
                <Pressable
                  onPress={() => setShowImageModal(true)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.zoomBtn, pressed && styles.pressed]}>
                  <MaterialCommunityIcons
                    name="magnify-plus-outline"
                    size={16}
                    color={Palette.primary}
                  />
                  <Text style={styles.zoomBtnText}>Enlarge</Text>
                </Pressable>
              ) : null}
            </View>

            {displayImageUri ? (
              <Pressable
                onPress={() => setShowImageModal(true)}
                accessibilityRole="button"
                accessibilityLabel="Enlarge scanned milk bill photo">
                <Image
                  source={{ uri: displayImageUri }}
                  style={styles.receiptPreview}
                  contentFit="contain"
                />
              </Pressable>
            ) : (
              <View style={styles.missingImageBox}>
                <MaterialCommunityIcons
                  name={loadingCloudImage ? 'cloud-download-outline' : 'image-broken-variant'}
                  size={28}
                  color={loadingCloudImage ? Palette.primary : Palette.warning}
                />
                <Text style={styles.missingImageText}>
                  {loadingCloudImage
                    ? 'Loading your private receipt photo from cloud...'
                    : remoteReceiptPath && !isSignedIn
                      ? 'Sign in with Google to view your private cloud receipt image.'
                      : 'Private receipt image is unavailable offline.'}
                </Text>
              </View>
            )}

            {extraction?.rawText || existingRecord?.ocrRawText ? (
              <View style={styles.rawTextBlock}>
                <Pressable
                  onPress={() => setShowRawText((prev) => !prev)}
                  accessibilityRole="button"
                  style={styles.rawTextToggle}>
                  <Text style={styles.rawTextToggleLabel}>
                    {showRawText ? 'Hide Recognized OCR Text' : 'View Recognized OCR Text'}
                  </Text>
                  <MaterialCommunityIcons
                    name={showRawText ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={Palette.primary}
                  />
                </Pressable>
                {showRawText ? (
                  <Text style={styles.rawTextContent} selectable>
                    {extraction?.rawText || existingRecord?.ocrRawText}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.totalBanner, CardShadow]}>
          <View>
            <Text style={styles.totalLabel}>Printed Bill Payment</Text>
            <Text style={styles.totalValue}>
              {displayTotal > 0
                ? formatCurrency(displayTotal, profile.currencySymbol)
                : 'Not entered'}
            </Text>
          </View>
          <View style={styles.societyBadge}>
            <MaterialCommunityIcons
              name="receipt-text-check-outline"
              size={18}
              color={Palette.success}
            />
            <Text style={styles.societyBadgeText}>Society Calculated</Text>
          </View>
        </View>

        <View style={[styles.sectionCard, CardShadow]}>
          <Text style={styles.sectionTitle}>Collection Info</Text>

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Bill Number"
                value={billNumber}
                onChangeText={setBillNumber}
                placeholder="BILL-261208"
                error={errors.billNumber}
                attentionBadge={getAttentionBadge('billNumber', billNumber)}
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Date (YYYY-MM-DD)"
                value={collectionDate}
                onChangeText={setCollectionDate}
                placeholder="2026-12-08"
                error={errors.collectionDate}
                attentionBadge={getAttentionBadge('collectionDate', collectionDate)}
              />
            </View>
          </View>

          <View style={styles.selectorHeader}>
            <Text style={styles.selectorLabel}>Milk Session</Text>
            {isOcrMode && confidenceMap.shift !== 'high' ? (
              <Text style={styles.selectorHint}>Verify session</Text>
            ) : null}
          </View>
          <View style={styles.chipRow}>
            {(['Morning', 'Evening'] as const).map((option) => {
              const selected = shift === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setShift(option)}
                  accessibilityRole="button"
                  style={[
                    styles.choiceChip,
                    selected && styles.choiceChipSelected,
                  ]}>
                  <Text
                    style={[
                      styles.choiceChipText,
                      selected && styles.choiceChipTextSelected,
                    ]}>
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.selectorHeader}>
            <Text style={styles.selectorLabel}>Milk Type</Text>
            {isOcrMode && confidenceMap.milkType !== 'high' ? (
              <Text style={styles.selectorHint}>Verify milk type</Text>
            ) : null}
          </View>
          <View style={styles.chipRow}>
            {(['Buffalo', 'Cow', 'Mixed'] as const).map((option) => {
              const selected = milkType === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setMilkType(option)}
                  accessibilityRole="button"
                  style={[
                    styles.choiceChip,
                    selected && styles.choiceChipSelected,
                  ]}>
                  <Text
                    style={[
                      styles.choiceChipText,
                      selected && styles.choiceChipTextSelected,
                    ]}>
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <FormField
            label="Milk Society Name"
            value={societyName}
            onChangeText={setSocietyName}
            placeholder="Society Name"
            error={errors.societyName}
            attentionBadge={getAttentionBadge('societyName', societyName)}
          />

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Farmer Name"
                value={farmerName}
                onChangeText={setFarmerName}
                placeholder="Farmer Name"
                attentionBadge={getAttentionBadge('farmerName', farmerName)}
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Farmer Code / ID"
                value={farmerCode}
                onChangeText={setFarmerCode}
                placeholder="FM-1042"
                attentionBadge={getAttentionBadge('farmerCode', farmerCode)}
              />
            </View>
          </View>
        </View>

        <View style={[styles.sectionCard, CardShadow]}>
          <Text style={styles.sectionTitle}>Milk Quantity, Quality & Payment</Text>

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Quantity"
                value={quantityLiters}
                onChangeText={setQuantityLiters}
                placeholder="18.5"
                unit="L"
                keyboardType="decimal-pad"
                error={errors.quantityLiters}
                attentionBadge={getAttentionBadge('quantityLiters', quantityLiters)}
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Rate / Litre (Optional)"
                value={ratePerLiter}
                onChangeText={setRatePerLiter}
                placeholder="If printed"
                unit={`${profile.currencySymbol}/L`}
                keyboardType="decimal-pad"
                error={errors.ratePerLiter}
                attentionBadge={
                  confidenceMap.ratePerLiter === 'uncertain' ? 'uncertain' : undefined
                }
              />
            </View>
          </View>

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Fat"
                value={fatPercent}
                onChangeText={setFatPercent}
                placeholder="6.8"
                unit="%"
                keyboardType="decimal-pad"
                error={errors.fatPercent}
                attentionBadge={getAttentionBadge('fatPercent', fatPercent)}
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="SNF"
                value={snfPercent}
                onChangeText={setSnfPercent}
                placeholder="9.1"
                unit="%"
                keyboardType="decimal-pad"
                error={errors.snfPercent}
                attentionBadge={getAttentionBadge('snfPercent', snfPercent)}
              />
            </View>
          </View>

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Protein (If Printed)"
                value={proteinPercent}
                onChangeText={setProteinPercent}
                placeholder="Optional"
                unit="%"
                keyboardType="decimal-pad"
                error={errors.proteinPercent}
                attentionBadge={
                  confidenceMap.proteinPercent === 'uncertain' ? 'uncertain' : undefined
                }
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Total Amount"
                value={totalAmount}
                onChangeText={setTotalAmount}
                placeholder="1080.40"
                unit={profile.currencySymbol}
                keyboardType="decimal-pad"
                error={errors.totalAmount}
                attentionBadge={getAttentionBadge('totalAmount', totalAmount)}
              />
            </View>
          </View>

          <FormField
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Any remarks about quality or deduction"
            multiline
          />
        </View>

        <View style={styles.cloudNoticeCard}>
          <View style={styles.cloudNoticeHeader}>
            <MaterialCommunityIcons
              name={
                existingRecord?.syncStatus === 'failed'
                  ? 'cloud-alert-outline'
                  : existingRecord?.syncStatus === 'synced'
                    ? 'cloud-check-outline'
                    : isSignedIn && supabaseConfig.isConfigured
                      ? 'cloud-upload-outline'
                      : 'cloud-off-outline'
              }
              size={20}
              color={
                existingRecord?.syncStatus === 'failed'
                  ? Palette.danger
                  : existingRecord?.syncStatus === 'synced'
                    ? Palette.success
                    : isSignedIn && supabaseConfig.isConfigured
                      ? Palette.primary
                      : Palette.textSecondary
              }
            />
            <Text style={styles.cloudNoticeText}>
              {existingRecord?.isDemo
                ? 'Demo sample bill stays local on this device and never uploads to Supabase.'
                : existingRecord?.syncStatus === 'synced'
                  ? `Synced to Supabase${existingRecord.receiptImagePath ? ' (including private receipt photo)' : ''}.`
                  : existingRecord?.syncStatus === 'failed'
                    ? `Cloud sync failed: ${existingRecord.syncError ?? 'Please retry when online.'}`
                    : existingRecord?.syncStatus === 'syncing'
                      ? 'Uploading bill to Supabase...'
                      : isSignedIn && user && supabaseConfig.isConfigured
                        ? `Signed in as ${user.email}. Record will save locally first and sync to Supabase automatically.`
                        : 'Offline / signed-out mode: record saves safely to SQLite and will sync after signing in.'}
            </Text>
          </View>

          {existingRecord &&
          !existingRecord.isDemo &&
          isSignedIn &&
          supabaseConfig.isConfigured &&
          existingRecord.syncStatus !== 'synced' ? (
            <AppButton
              label={retryingSync ? 'Syncing Bill...' : 'Retry Cloud Sync'}
              icon="cloud-sync-outline"
              variant={existingRecord.syncStatus === 'failed' ? 'primary' : 'secondary'}
              loading={retryingSync}
              onPress={async () => {
                setRetryingSync(true);
                try {
                  const res = await onRetrySync(existingRecord.id);
                  if (!res.ok && res.error) {
                    Alert.alert('Cloud Sync Notice', res.error);
                  }
                } finally {
                  setRetryingSync(false);
                }
              }}
            />
          ) : null}
        </View>

        <View style={styles.actionsWrap}>
          <AppButton
            label={
              isOcrMode
                ? 'Confirm & Save Verified Bill'
                : 'Save to Phone (SQLite)'
            }
            icon="content-save-check-outline"
            variant="success"
            loading={saving}
            onPress={() => void handleSavePress()}
          />
          {existingRecord ? (
            <AppButton
              label="Delete Record"
              icon="trash-can-outline"
              variant="outline"
              onPress={handleDelete}
            />
          ) : null}
        </View>
      </ScrollView>

      {displayImageUri ? (
        <Modal
          visible={showImageModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowImageModal(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Scanned Milk Bill</Text>
              <Pressable
                onPress={() => setShowImageModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Close full image preview"
                style={styles.modalCloseBtn}>
                <MaterialCommunityIcons name="close" size={24} color={Palette.white} />
              </Pressable>
            </View>
            <Image
              source={{ uri: displayImageUri }}
              style={styles.modalImage}
              contentFit="contain"
            />
          </View>
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export default function ReviewBillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string;
    mode?: string;
    draftId?: string;
  }>();

  const recordId = typeof params.id === 'string' ? params.id : undefined;
  const draftId = typeof params.draftId === 'string' ? params.draftId : undefined;
  const scanDraft = draftId ? getPendingScanDraft(draftId) : null;
  const isNewMode = params.mode === 'new' || Boolean(draftId) || !recordId;

  const {
    records,
    profile,
    activeUserId,
    saveRecord,
    retryRecordSync,
    checkDuplicateRecord,
    removeRecord,
  } = useDairy();

  const [loadingRecord, setLoadingRecord] = useState<boolean>(!isNewMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [existingRecord, setExistingRecord] = useState<MilkBillRecord | null>(null);

  useEffect(() => {
    if (isNewMode || !recordId) {
      return;
    }

    let cancelled = false;
    async function fetchRecord(id: string) {
      try {
        const found = await getMilkRecordById(id, activeUserId);
        if (cancelled) return;
        if (!found) {
          setLoadError('This milk bill record could not be found for your account.');
        } else {
          setExistingRecord(found);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load bill details.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingRecord(false);
        }
      }
    }

    void fetchRecord(recordId);
    return () => {
      cancelled = true;
    };
  }, [isNewMode, recordId, activeUserId]);

  const liveRecord = !isNewMode && recordId
    ? (records.find((r) => r.id === recordId) ?? existingRecord)
    : null;
  const activeRecord = isNewMode ? null : liveRecord;

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title={
            activeRecord
              ? 'Review Bill Details'
              : scanDraft
                ? 'Verify Scanned Bill'
                : 'New Milk Bill'
          }
          subtitle={
            activeRecord?.isDemo
              ? 'Demo Sample Record'
              : scanDraft
                ? 'Check OCR values before saving'
                : 'Manual Local Entry (SQLite)'
          }
          showBack
        />
      }>
      {loadingRecord && !isNewMode ? (
        <LoadingState message="Loading bill details..." />
      ) : loadError && !isNewMode ? (
        <View style={styles.errorWrap}>
          <ErrorState
            message={loadError}
            onRetry={() => router.replace('/(tabs)/history')}
          />
        </View>
      ) : (
        <ReviewBillForm
          key={
            scanDraft
              ? scanDraft.id
              : isNewMode
                ? 'new-bill'
                : (activeRecord?.updatedAt ?? recordId)
          }
          existingRecord={activeRecord}
          scanDraft={scanDraft}
          profile={profile}
          onSaveRecord={saveRecord}
          onRetrySync={retryRecordSync}
          onCheckDuplicate={checkDuplicateRecord}
          onRemoveRecord={removeRecord}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  errorWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  imageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  zoomBtnText: {
    ...Typography.caption,
    color: Palette.primary,
    fontWeight: '700',
  },
  receiptPreview: {
    width: '100%',
    height: 220,
    borderRadius: Radii.md,
    backgroundColor: '#0F172A',
  },
  missingImageBox: {
    padding: Spacing.lg,
    borderRadius: Radii.md,
    backgroundColor: Palette.warningTint,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  missingImageText: {
    ...Typography.caption,
    color: Palette.warning,
    textAlign: 'center',
  },
  rawTextBlock: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  rawTextToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  rawTextToggleLabel: {
    ...Typography.label,
    color: Palette.primary,
  },
  rawTextContent: {
    ...Typography.caption,
    color: Palette.textSecondary,
    backgroundColor: Palette.surfaceMuted,
    padding: Spacing.md,
    borderRadius: Radii.sm,
    lineHeight: 18,
  },
  totalBanner: {
    backgroundColor: Palette.successTint,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
  totalLabel: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '700',
  },
  totalValue: {
    ...Typography.heroNumber,
    fontSize: 26,
    color: Palette.success,
    marginTop: 2,
  },
  societyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  societyBadgeText: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '700',
  },
  sectionCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  halfField: {
    flex: 1,
  },
  selectorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  selectorLabel: {
    ...Typography.label,
    color: Palette.textPrimary,
  },
  selectorHint: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.warning,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  choiceChip: {
    flex: 1,
    minWidth: 92,
    minHeight: TouchTargets.minHeight,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  choiceChipSelected: {
    backgroundColor: Palette.primaryTint,
    borderColor: Palette.primary,
  },
  choiceChipText: {
    ...Typography.label,
    color: Palette.textSecondary,
  },
  choiceChipTextSelected: {
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  cloudNoticeCard: {
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cloudNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cloudNoticeText: {
    flex: 1,
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  actionsWrap: {
    gap: Spacing.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    padding: Spacing.lg,
    justifyContent: 'center',
    gap: Spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.lg,
  },
  modalTitle: {
    ...Typography.sectionTitle,
    color: Palette.white,
  },
  modalCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalImage: {
    flex: 1,
    width: '100%',
  },
  pressed: {
    opacity: 0.75,
  },
});
