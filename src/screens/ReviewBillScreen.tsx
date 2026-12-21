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
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/StateView';
import {
  CardShadow,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { getLocalizedMilkType, getLocalizedShift } from '@/i18n';
import { formatCurrency, formatShortDate } from '@/services/analytics';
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
import type {
  ConfidenceTier,
  FieldConfidence,
  OcrConfidenceMap,
  OcrFieldKey,
  OcrTierMap,
} from '@/types/ocr';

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
    societyId: ex.societyId?.confidence,
    billNumber: ex.billNumber.confidence,
    collectionDate: ex.collectionDate.confidence,
    shift: ex.shift.confidence,
    milkType: ex.milkType.confidence,
    quantityLiters: ex.quantityLiters.confidence,
    fatPercent: ex.fatPercent.confidence,
    snfPercent: ex.snfPercent.confidence,
    proteinPercent: ex.proteinPercent.confidence,
    waterStatus: ex.waterStatus?.confidence,
    ratePerLiter: ex.ratePerLiter.confidence,
    grossAmount: ex.grossAmount?.confidence,
    deductionsAmount: ex.deductionsAmount?.confidence,
    totalAmount: ex.totalAmount.confidence,
  };
}

function buildTierMap(draft: PendingScanDraft | null): OcrTierMap {
  if (!draft?.extraction) {
    return {};
  }
  const ex = draft.extraction;
  const pickTier = (
    f?: { confidence: FieldConfidence; confidenceTier?: ConfidenceTier }
  ): ConfidenceTier | undefined => {
    if (!f) return undefined;
    if (f.confidenceTier) return f.confidenceTier;
    return f.confidence === 'high'
      ? 'high'
      : f.confidence === 'uncertain'
        ? 'medium'
        : 'missing';
  };

  return {
    farmerName: pickTier(ex.farmerName),
    farmerCode: pickTier(ex.farmerCode),
    societyName: pickTier(ex.societyName),
    societyId: pickTier(ex.societyId),
    billNumber: pickTier(ex.billNumber),
    collectionDate: pickTier(ex.collectionDate),
    shift: pickTier(ex.shift),
    milkType: pickTier(ex.milkType),
    quantityLiters: pickTier(ex.quantityLiters),
    fatPercent: pickTier(ex.fatPercent),
    snfPercent: pickTier(ex.snfPercent),
    proteinPercent: pickTier(ex.proteinPercent),
    waterStatus: pickTier(ex.waterStatus),
    ratePerLiter: pickTier(ex.ratePerLiter),
    grossAmount: pickTier(ex.grossAmount),
    deductionsAmount: pickTier(ex.deductionsAmount),
    totalAmount: pickTier(ex.totalAmount),
  };
}

interface SummaryFieldRowProps {
  label: string;
  value: string;
  badge?: 'missing' | 'uncertain';
  tier?: ConfidenceTier;
  optionalField?: boolean;
  highlightValue?: boolean;
  highlightedRow?: boolean;
  profileTag?: boolean;
  onPress?: () => void;
}

function SummaryFieldRow({
  label,
  value,
  badge,
  tier,
  optionalField = false,
  highlightValue = false,
  highlightedRow = false,
  profileTag = false,
  onPress,
}: SummaryFieldRowProps) {
  const { t } = useLanguage();
  const isMissing = !value.trim();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.summaryRow,
        highlightedRow && styles.totalSummaryHighlightRow,
        badge || tier === 'low' || tier === 'medium'
          ? styles.summaryRowAttention
          : null,
        pressed && onPress && styles.summaryRowPressed,
      ]}>
      <Text style={[styles.summaryLabel, highlightedRow && styles.totalSummaryHighlightLabel]}>
        {label}
      </Text>
      <Text style={styles.summaryColon}>:</Text>
      <View style={styles.summaryValueWrap}>
        <Text
          style={[
            styles.summaryValue,
            highlightValue && styles.summaryValueBold,
            isMissing && styles.summaryValueEmpty,
          ]}
          numberOfLines={2}>
          {isMissing
            ? optionalField
              ? t.review.notPrinted
              : t.review.notFoundTapEdit
            : value}
        </Text>
        {profileTag ? (
          <View style={styles.profileTagPill}>
            <Text style={styles.profileTagText}>{t.review.fromProfile}</Text>
          </View>
        ) : tier === 'low' ? (
          <View style={[styles.rowWarningPill, styles.rowLowPill]}>
            <Text style={[styles.rowWarningText, styles.rowLowText]}>{t.review.lowOcr}</Text>
          </View>
        ) : badge === 'uncertain' || tier === 'medium' ? (
          <View style={styles.rowWarningPill}>
            <Text style={styles.rowWarningText}>{t.review.verify}</Text>
          </View>
        ) : badge === 'missing' ? (
          <View style={styles.rowWarningPill}>
            <Text style={styles.rowWarningText}>{t.review.missing}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

interface ReviewBillFormProps {
  existingRecord: MilkBillRecord | null;
  scanDraft: PendingScanDraft | null;
  profile: FarmerProfile;
  isNewManualMode: boolean;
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
  isNewManualMode,
  onSaveRecord,
  onRetrySync,
  onCheckDuplicate,
  onRemoveRecord,
}: ReviewBillFormProps) {
  const router = useRouter();
  const { isSignedIn, user, supabaseConfig } = useAuth();
  const { t, format } = useLanguage();
  const { palette } = useTheme();
  const today = getTodayIso();
  const extraction = scanDraft?.extraction ?? null;
  const isOcrMode = Boolean(scanDraft);
  const confidenceMap = buildConfidenceMap(scanDraft);
  const tierMap = buildTierMap(scanDraft);
  const [manuallyEditedFields, setManuallyEditedFields] = useState<Set<OcrFieldKey>>(
    () => new Set()
  );

  const markFieldEdited = (key: OcrFieldKey) => {
    setManuallyEditedFields((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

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
  const defaultProfileFarmerName =
    profile.farmerName.trim() || user?.fullName?.trim() || '';
  const farmerNameFromBill = extraction?.farmerName.value?.trim() || null;

  const [farmerName, setFarmerName] = useState(
    existingRecord
      ? existingRecord.farmerName
      : extraction
        ? (farmerNameFromBill ?? defaultProfileFarmerName)
        : defaultProfileFarmerName
  );
  const isFarmerNameFromProfile =
    isOcrMode &&
    !farmerNameFromBill &&
    Boolean(farmerName.trim()) &&
    !manuallyEditedFields.has('farmerName');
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
  const [waterValue, setWaterValue] = useState(
    extraction?.waterStatus?.value ?? ''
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

  const hasMissingCoreOcr =
    isOcrMode &&
    (!collectionDate.trim() ||
      !quantityLiters.trim() ||
      !fatPercent.trim() ||
      !snfPercent.trim() ||
      !totalAmount.trim());

  const [isEditing, setIsEditing] = useState(
    isNewManualMode || Boolean(scanDraft?.ocrError) || hasMissingCoreOcr
  );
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

  const OPTIONAL_OCR_KEYS = new Set<OcrFieldKey>([
    'farmerName',
    'farmerCode',
    'societyName',
    'societyId',
    'billNumber',
    'ratePerLiter',
    'grossAmount',
    'deductionsAmount',
    'proteinPercent',
    'waterStatus',
  ]);

  const getAttentionBadge = (
    key: OcrFieldKey,
    currentVal: string
  ): 'missing' | 'uncertain' | undefined => {
    if (!isOcrMode) return undefined;
    // Never flag a field as needing OCR check once the farmer has manually corrected it.
    if (manuallyEditedFields.has(key) && currentVal.trim()) {
      return undefined;
    }
    // Farmer name omitted from the bill defaults from profile and is never mandatory.
    if (key === 'farmerName' && !farmerNameFromBill) {
      return undefined;
    }
    const conf: FieldConfidence | undefined = confidenceMap[key];
    if (!OPTIONAL_OCR_KEYS.has(key) && !currentVal.trim() && (conf === 'missing' || !conf)) {
      return 'missing';
    }
    if (conf === 'uncertain') {
      return 'uncertain';
    }
    return undefined;
  };

  const getFieldTier = (
    key: OcrFieldKey,
    currentVal: string
  ): ConfidenceTier | undefined => {
    if (!isOcrMode) return undefined;
    if (manuallyEditedFields.has(key) && currentVal.trim()) {
      return 'high';
    }
    if (key === 'farmerName' && !farmerNameFromBill) {
      return undefined;
    }
    return tierMap[key];
  };

  const hasAnyUncertainOrMissing =
    isOcrMode &&
    (Boolean(scanDraft?.ocrError) ||
      Boolean(extraction?.warnings.length) ||
      (confidenceMap.farmerCode === 'uncertain' && !manuallyEditedFields.has('farmerCode')) ||
      (confidenceMap.ratePerLiter === 'uncertain' && !manuallyEditedFields.has('ratePerLiter')) ||
      Boolean(getAttentionBadge('collectionDate', collectionDate)) ||
      Boolean(getAttentionBadge('quantityLiters', quantityLiters)) ||
      Boolean(getAttentionBadge('fatPercent', fatPercent)) ||
      Boolean(getAttentionBadge('snfPercent', snfPercent)) ||
      Boolean(getAttentionBadge('totalAmount', totalAmount)));

  const validateForm = (): boolean => {
    const nextErrors: FormErrors = {};

    if (!/^\d{4}-\d{2}-\d{2}$/.test(collectionDate.trim())) {
      nextErrors.collectionDate = t.review.validations.invalidDate;
    }

    const qty = Number(quantityLiters);
    if (!quantityLiters.trim() || !Number.isFinite(qty) || qty <= 0 || qty > 5000) {
      nextErrors.quantityLiters = t.review.validations.invalidQuantity;
    }

    const fat = Number(fatPercent);
    if (!fatPercent.trim() || !Number.isFinite(fat) || fat <= 0 || fat > 20) {
      nextErrors.fatPercent = t.review.validations.invalidFat;
    }

    const snf = Number(snfPercent);
    if (!snfPercent.trim() || !Number.isFinite(snf) || snf <= 0 || snf > 20) {
      nextErrors.snfPercent = t.review.validations.invalidSnf;
    }

    if (proteinPercent.trim()) {
      const protein = Number(proteinPercent);
      if (!Number.isFinite(protein) || protein <= 0 || protein > 15) {
        nextErrors.proteinPercent = t.review.validations.invalidProtein;
      }
    }

    if (ratePerLiter.trim()) {
      const rate = Number(ratePerLiter);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 500) {
        nextErrors.ratePerLiter = t.review.validations.invalidRate;
      }
    }

    const total = Number(totalAmount);
    if (!totalAmount.trim() || !Number.isFinite(total) || total <= 0) {
      nextErrors.totalAmount = t.review.validations.invalidTotal;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const performSave = async () => {
    setSaving(true);
    try {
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

      const combinedNotes = waterValue.trim()
        ? notes.trim().toLowerCase().includes('water:')
          ? notes.trim()
          : `${notes.trim() ? `${notes.trim()} | ` : ''}Water: ${waterValue.trim()}`
        : notes.trim();

      await onSaveRecord({
        id: existingRecord?.id,
        cloudId: existingRecord?.cloudId ?? undefined,
        userId: ownerUserId,
        billNumber: billNumber.trim(),
        collectionDate: collectionDate.trim(),
        shift,
        milkType,
        societyName: societyName.trim() || profile.societyName,
        farmerName: farmerName.trim(),
        farmerCode: farmerCode.trim(),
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
        isDemo: false,
        entrySource,
        syncStatus: 'pending',
        notes: combinedNotes,
      });

      if (scanDraft) {
        removePendingScanDraft(scanDraft.id);
      }

      Alert.alert(
        t.review.alerts.savedTitle,
        t.review.alerts.savedMessage,
        [
          {
            text: t.common.ok,
            onPress: () => {
              router.replace('/(tabs)/history');
            },
          },
        ]
      );
    } catch (err) {
      Alert.alert(
        t.review.alerts.saveFailedTitle,
        err instanceof Error
          ? format(t.review.alerts.saveFailedPreserve, { error: err.message })
          : t.review.alerts.saveFailedDefault
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSavePress = async () => {
    if (!validateForm()) {
      setIsEditing(true);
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
        t.review.alerts.duplicateTitle,
        format(t.review.alerts.duplicateMessage, {
          billNo: duplicate.billNumber,
          date: duplicate.collectionDate,
          shift: getLocalizedShift(duplicate.shift, t),
          amount: formatCurrency(duplicate.totalAmount, profile.currencySymbol),
        }),
        [
          { text: t.common.cancel, style: 'cancel' },
          { text: t.review.alerts.saveAnyway, onPress: () => void performSave() },
        ]
      );
      return;
    }

    if (isOcrMode) {
      Alert.alert(
        t.review.alerts.confirmTitle,
        format(t.review.alerts.confirmMessage, {
          billNo: billNumber.trim(),
          qty: quantityLiters.trim(),
          fat: fatPercent.trim(),
          snf: snfPercent.trim(),
          amount: formatCurrency(total, profile.currencySymbol),
        }),
        [
          { text: t.review.alerts.reviewAgain, style: 'cancel' },
          { text: t.review.alerts.confirmSave, onPress: () => void performSave() },
        ]
      );
      return;
    }

    await performSave();
  };

  const handleDelete = () => {
    if (!existingRecord) return;

    Alert.alert(
      t.review.alerts.deleteTitle,
      format(t.review.alerts.deleteMessage, { billNo: existingRecord.billNumber }),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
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
                t.review.alerts.deleteFailedTitle,
                err instanceof Error ? err.message : t.review.alerts.deleteFailedDefault
              );
            }
          },
        },
      ]
    );
  };

  const localizeOcrWarning = (warning: string): string => {
    if (warning.startsWith('No readable text was detected')) {
      return t.review.warnings.noReadableText;
    }
    if (warning.startsWith('Multiple milk slips')) {
      return format(t.review.warnings.multiSlip, {
        count: extraction?.multiReceiptCount ?? 2,
      });
    }
    if (warning.startsWith('Extracted Total Amount differs noticeably')) {
      return t.review.warnings.totalMismatch;
    }
    if (warning.startsWith('Total Amount is not higher than Rate per Litre')) {
      return t.review.warnings.rateAmountConfusion;
    }
    if (warning.startsWith('Total Payable differs from Gross Amount minus Deductions')) {
      return t.review.warnings.netPayableMismatch;
    }
    if (warning.startsWith('This photo appears to be a retail')) {
      return t.review.warnings.nonDairy;
    }
    if (warning.startsWith('Could not clearly confirm a dairy society bill layout')) {
      return t.review.warnings.unconfirmedLayout;
    }
    return warning;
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
        {/* Top OCR Success / Warning / Status Pill matching reference */}
        {isOcrMode && !scanDraft?.ocrError && !hasAnyUncertainOrMissing ? (
          <View style={styles.successPillBanner}>
            <View style={styles.pillIconCircleGreen}>
              <MaterialCommunityIcons name="check" size={16} color={Palette.white} />
            </View>
            <Text style={styles.successPillText}>
              {t.review.extractedSuccess}
            </Text>
          </View>
        ) : isOcrMode ? (
          <View style={styles.warningPillBanner}>
            <MaterialCommunityIcons
              name="alert-circle"
              size={22}
              color={Palette.warning}
            />
            <Text style={styles.warningPillText}>
              {scanDraft?.ocrError
                ? scanDraft.ocrError
                : t.review.ocrAttentionFallback}
            </Text>
          </View>
        ) : isNewManualMode ? (
          <View style={styles.infoPillBanner}>
            <MaterialCommunityIcons
              name="information"
              size={20}
              color={Palette.primary}
            />
            <Text style={styles.infoPillText}>
              {t.review.manualNotice}
            </Text>
          </View>
        ) : null}

        {isOcrMode && (extraction?.detectedFormat || extraction?.detectedFormatLabel) ? (
          <View
            style={[
              styles.formatPill,
              extraction.isLikelyDairyBill === false && styles.formatPillWarn,
            ]}>
            <MaterialCommunityIcons
              name={
                extraction.isLikelyDairyBill === false
                  ? 'alert-decagram-outline'
                  : 'receipt-text-check-outline'
              }
              size={16}
              color={
                extraction.isLikelyDairyBill === false
                  ? Palette.danger
                  : Palette.primary
              }
            />
            <Text
              style={[
                styles.formatPillText,
                extraction.isLikelyDairyBill === false && {
                  color: Palette.danger,
                },
              ]}>
              {format(t.review.formatLabel, {
                format: extraction.detectedFormat
                  ? t.review.formats[extraction.detectedFormat]
                  : (extraction.detectedFormatLabel ?? ''),
              })}
            </Text>
          </View>
        ) : null}

        {extraction?.warnings.map((warning) => (
          <View key={warning} style={styles.warningPillBanner}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={Palette.warning}
            />
            <Text style={styles.warningPillText}>
              {localizeOcrWarning(warning)}
            </Text>
          </View>
        ))}

        {/* Structured Details Card (when not actively editing inputs) */}
        {!isEditing ? (
          <View
            style={[
              styles.summarySheetCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
              CardShadow,
            ]}>
            <View style={styles.summaryGroup}>
              <SummaryFieldRow
                label={t.review.farmerId}
                value={farmerCode}
                optionalField
                tier={getFieldTier('farmerCode', farmerCode)}
                badge={getAttentionBadge('farmerCode', farmerCode)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.farmerName}
                value={farmerName}
                optionalField
                profileTag={isFarmerNameFromProfile}
                tier={getFieldTier('farmerName', farmerName)}
                badge={getAttentionBadge('farmerName', farmerName)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.society}
                value={societyName}
                optionalField
                tier={getFieldTier('societyName', societyName)}
                badge={getAttentionBadge('societyName', societyName)}
                onPress={() => setIsEditing(true)}
              />
              {extraction?.societyId?.value &&
              extraction.societyId.value !== billNumber.trim() ? (
                <SummaryFieldRow
                  label={t.review.societyId}
                  value={extraction.societyId.value}
                  optionalField
                  tier={getFieldTier('societyId', extraction.societyId.value)}
                  onPress={() => setIsEditing(true)}
                />
              ) : null}
              <SummaryFieldRow
                label={t.review.billDate}
                value={
                  collectionDate.trim()
                    ? formatShortDate(collectionDate.trim(), t.monthsShort)
                    : ''
                }
                tier={getFieldTier('collectionDate', collectionDate)}
                badge={getAttentionBadge('collectionDate', collectionDate)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.session}
                value={`${getLocalizedShift(shift, t)} (${getLocalizedMilkType(milkType, t)})`}
                tier={getFieldTier('shift', shift)}
                badge={
                  isOcrMode &&
                  !manuallyEditedFields.has('shift') &&
                  confidenceMap.shift !== 'high'
                    ? 'uncertain'
                    : undefined
                }
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.billNo}
                value={billNumber}
                optionalField
                tier={getFieldTier('billNumber', billNumber)}
                badge={getAttentionBadge('billNumber', billNumber)}
                onPress={() => setIsEditing(true)}
              />
            </View>

            <View style={styles.sheetDivider} />

            <View style={styles.summaryGroup}>
              <SummaryFieldRow
                label={t.review.quantity}
                value={quantityLiters.trim() ? `${quantityLiters.trim()} L` : ''}
                highlightValue
                tier={getFieldTier('quantityLiters', quantityLiters)}
                badge={getAttentionBadge('quantityLiters', quantityLiters)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.fat}
                value={fatPercent.trim() ? `${fatPercent.trim()} %` : ''}
                tier={getFieldTier('fatPercent', fatPercent)}
                badge={getAttentionBadge('fatPercent', fatPercent)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.snf}
                value={snfPercent.trim() ? `${snfPercent.trim()} %` : ''}
                tier={getFieldTier('snfPercent', snfPercent)}
                badge={getAttentionBadge('snfPercent', snfPercent)}
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.protein}
                value={
                  proteinPercent.trim()
                    ? `${proteinPercent.trim()} %`
                    : ''
                }
                optionalField
                tier={getFieldTier('proteinPercent', proteinPercent)}
                badge={
                  !manuallyEditedFields.has('proteinPercent') &&
                  confidenceMap.proteinPercent === 'uncertain'
                    ? 'uncertain'
                    : undefined
                }
                onPress={() => setIsEditing(true)}
              />
              <SummaryFieldRow
                label={t.review.water}
                value={waterValue.trim()}
                optionalField
                tier={getFieldTier('waterStatus', waterValue)}
                onPress={() => setIsEditing(true)}
              />
            </View>

            <View style={styles.sheetDivider} />

            <View style={styles.summaryGroup}>
              <SummaryFieldRow
                label={t.review.rate}
                value={
                  ratePerLiter.trim()
                    ? `${profile.currencySymbol} ${ratePerLiter.trim()} / L`
                    : ''
                }
                optionalField
                tier={getFieldTier('ratePerLiter', ratePerLiter)}
                badge={
                  !manuallyEditedFields.has('ratePerLiter') &&
                  confidenceMap.ratePerLiter === 'uncertain'
                    ? 'uncertain'
                    : undefined
                }
                onPress={() => setIsEditing(true)}
              />
              {extraction?.grossAmount?.value !== null &&
              extraction?.grossAmount?.value !== undefined &&
              extraction.grossAmount.value > 0 ? (
                <SummaryFieldRow
                  label={t.review.grossAmount}
                  value={formatCurrency(
                    extraction.grossAmount.value,
                    profile.currencySymbol
                  )}
                  optionalField
                  tier={getFieldTier('grossAmount', String(extraction.grossAmount.value))}
                  onPress={() => setIsEditing(true)}
                />
              ) : null}
              {extraction?.deductionsAmount?.value !== null &&
              extraction?.deductionsAmount?.value !== undefined ? (
                <SummaryFieldRow
                  label={t.review.deductions}
                  value={formatCurrency(
                    extraction.deductionsAmount.value,
                    profile.currencySymbol
                  )}
                  optionalField
                  tier={getFieldTier(
                    'deductionsAmount',
                    String(extraction.deductionsAmount.value)
                  )}
                  onPress={() => setIsEditing(true)}
                />
              ) : null}
              <SummaryFieldRow
                label={t.review.amount}
                value={
                  displayTotal > 0
                    ? formatCurrency(displayTotal, profile.currencySymbol)
                    : ''
                }
                highlightValue
                highlightedRow
                tier={getFieldTier('totalAmount', totalAmount)}
                badge={getAttentionBadge('totalAmount', totalAmount)}
                onPress={() => setIsEditing(true)}
              />
            </View>
          </View>
        ) : (
          /* Editable Form Mode */
          <>
            <View style={[styles.sectionCard, CardShadow]}>
              <Text style={styles.sectionTitle}>{t.review.billFarmerSection}</Text>

              <View style={styles.rowFields}>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.farmerIdLabel}
                    value={farmerCode}
                    onChangeText={(t) => {
                      markFieldEdited('farmerCode');
                      setFarmerCode(t);
                    }}
                    placeholder={t.review.placeholders.farmerCode}
                    attentionBadge={getAttentionBadge('farmerCode', farmerCode)}
                  />
                </View>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.billDateLabel}
                    value={collectionDate}
                    onChangeText={(t) => {
                      markFieldEdited('collectionDate');
                      setCollectionDate(t);
                    }}
                    placeholder={t.review.placeholders.date}
                    error={errors.collectionDate}
                    attentionBadge={getAttentionBadge('collectionDate', collectionDate)}
                  />
                </View>
              </View>

              <FormField
                label={t.review.farmerNameOptLabel}
                value={farmerName}
                onChangeText={(t) => {
                  markFieldEdited('farmerName');
                  setFarmerName(t);
                }}
                placeholder={t.review.placeholders.farmerName}
                attentionBadge={getAttentionBadge('farmerName', farmerName)}
              />

              <View style={styles.rowFields}>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.billNoOptLabel}
                    value={billNumber}
                    onChangeText={(t) => {
                      markFieldEdited('billNumber');
                      setBillNumber(t);
                    }}
                    placeholder={t.review.placeholders.ifPrinted}
                    error={errors.billNumber}
                    attentionBadge={getAttentionBadge('billNumber', billNumber)}
                  />
                </View>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.societyLabel}
                    value={societyName}
                    onChangeText={(t) => {
                      markFieldEdited('societyName');
                      setSocietyName(t);
                    }}
                    placeholder={t.review.placeholders.societyName}
                    error={errors.societyName}
                    attentionBadge={getAttentionBadge('societyName', societyName)}
                  />
                </View>
              </View>

              <Text style={styles.selectorLabel}>{t.review.sessionLabel}</Text>
              <View style={styles.chipRow}>
                {(['Morning', 'Evening'] as const).map((option) => {
                  const selected = shift === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => {
                        markFieldEdited('shift');
                        setShift(option);
                      }}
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
                        {getLocalizedShift(option, t)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.selectorLabel}>{t.review.milkTypeLabel}</Text>
              <View style={styles.chipRow}>
                {(['Buffalo', 'Cow', 'Mixed'] as const).map((option) => {
                  const selected = milkType === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => {
                        markFieldEdited('milkType');
                        setMilkType(option);
                      }}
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
                        {getLocalizedMilkType(option, t)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.sectionCard, CardShadow]}>
              <Text style={styles.sectionTitle}>{t.review.qtyQualitySection}</Text>

              <View style={styles.rowFields}>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.milkQuantityLabel}
                    value={quantityLiters}
                    onChangeText={(t) => {
                      markFieldEdited('quantityLiters');
                      setQuantityLiters(t);
                    }}
                    placeholder="5.0"
                    unit="L"
                    keyboardType="decimal-pad"
                    error={errors.quantityLiters}
                    attentionBadge={getAttentionBadge('quantityLiters', quantityLiters)}
                  />
                </View>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.rateIfPrintedLabel}
                    value={ratePerLiter}
                    onChangeText={(t) => {
                      markFieldEdited('ratePerLiter');
                      setRatePerLiter(t);
                    }}
                    placeholder={t.review.placeholders.optional}
                    unit={`${profile.currencySymbol}/L`}
                    keyboardType="decimal-pad"
                    error={errors.ratePerLiter}
                    attentionBadge={getAttentionBadge('ratePerLiter', ratePerLiter)}
                  />
                </View>
              </View>

              <View style={styles.rowFields}>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.fatLabel}
                    value={fatPercent}
                    onChangeText={(t) => {
                      markFieldEdited('fatPercent');
                      setFatPercent(t);
                    }}
                    placeholder="4.5"
                    unit="%"
                    keyboardType="decimal-pad"
                    error={errors.fatPercent}
                    attentionBadge={getAttentionBadge('fatPercent', fatPercent)}
                  />
                </View>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.snfLabel}
                    value={snfPercent}
                    onChangeText={(t) => {
                      markFieldEdited('snfPercent');
                      setSnfPercent(t);
                    }}
                    placeholder="8.6"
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
                    label={t.review.proteinOptLabel}
                    value={proteinPercent}
                    onChangeText={(t) => {
                      markFieldEdited('proteinPercent');
                      setProteinPercent(t);
                    }}
                    placeholder={t.review.placeholders.ifPrinted}
                    unit="%"
                    keyboardType="decimal-pad"
                    error={errors.proteinPercent}
                    attentionBadge={
                      !manuallyEditedFields.has('proteinPercent') &&
                      confidenceMap.proteinPercent === 'uncertain'
                        ? 'uncertain'
                        : undefined
                    }
                  />
                </View>
                <View style={styles.halfField}>
                  <FormField
                    label={t.review.waterIfPrintedLabel}
                    value={waterValue}
                    onChangeText={(t) => {
                      markFieldEdited('waterStatus');
                      setWaterValue(t);
                    }}
                    placeholder={t.review.placeholders.nilOrPct}
                  />
                </View>
              </View>

              <FormField
                label={t.review.amountLabel}
                value={totalAmount}
                onChangeText={(t) => {
                  markFieldEdited('totalAmount');
                  setTotalAmount(t);
                }}
                placeholder="98.00"
                unit={profile.currencySymbol}
                keyboardType="decimal-pad"
                error={errors.totalAmount}
                attentionBadge={getAttentionBadge('totalAmount', totalAmount)}
              />

              <FormField
                label={t.review.notesOptLabel}
                value={notes}
                onChangeText={setNotes}
                placeholder={t.review.placeholders.notes}
                multiline
              />
            </View>
          </>
        )}

        {/* Scanned Receipt Image Card */}
        {hasAnyReceiptSource ? (
          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.imageHeaderRow}>
              <Text style={styles.sectionTitle}>{t.review.scannedBillPhoto}</Text>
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
                  <Text style={styles.zoomBtnText}>{t.review.enlarge}</Text>
                </Pressable>
              ) : null}
            </View>

            {displayImageUri ? (
              <Pressable
                onPress={() => setShowImageModal(true)}
                accessibilityRole="button"
                accessibilityLabel={t.review.enlargeA11y}>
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
                    ? t.review.loadingCloudPhoto
                    : remoteReceiptPath && !isSignedIn
                      ? t.review.signInToViewCloudPhoto
                      : t.review.unavailableOfflinePhoto}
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
                    {showRawText ? t.review.hideRawText : t.review.viewRawText}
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

        {/* Cloud Sync Notice Card */}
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
              {existingRecord?.syncStatus === 'synced'
                ? (existingRecord.receiptImagePath
                    ? t.review.cloudSyncedWithPhoto
                    : t.review.cloudSynced)
                : existingRecord?.syncStatus === 'failed'
                  ? format(t.review.cloudFailed, {
                      error: existingRecord.syncError ?? t.review.cloudRetryDefault,
                    })
                  : existingRecord?.syncStatus === 'syncing'
                    ? t.review.cloudUploading
                    : isSignedIn && user && supabaseConfig.isConfigured
                      ? format(t.review.cloudSignedInAuto, { email: user.email })
                      : t.review.cloudOfflineMode}
            </Text>
          </View>

          {existingRecord &&
          isSignedIn &&
          supabaseConfig.isConfigured &&
          existingRecord.syncStatus !== 'synced' ? (
            <AppButton
              label={retryingSync ? t.review.syncingBill : t.review.retryCloudSync}
              icon="cloud-sync-outline"
              variant={existingRecord.syncStatus === 'failed' ? 'primary' : 'secondary'}
              loading={retryingSync}
              onPress={async () => {
                setRetryingSync(true);
                try {
                  const res = await onRetrySync(existingRecord.id);
                  if (!res.ok && res.error) {
                    Alert.alert(t.review.cloudSyncNoticeTitle, res.error);
                  }
                } finally {
                  setRetryingSync(false);
                }
              }}
            />
          ) : null}
        </View>

        {/* Bottom Verification Prompt & Edit / Save Row matching reference */}
        <View style={styles.verifyPillBox}>
          <View style={styles.verifyIconBadge}>
            <MaterialCommunityIcons
              name="information"
              size={17}
              color={Palette.primary}
            />
          </View>
          <Text style={styles.verifyText}>
            {t.review.verifyPrompt}
          </Text>
        </View>

        <View style={styles.bottomButtonRow}>
          <AppButton
            label={isEditing ? t.review.summaryBtn : t.review.editBtn}
            icon={isEditing ? 'eye-outline' : 'pencil-outline'}
            variant="outline"
            disabled={saving}
            onPress={() => setIsEditing((prev) => !prev)}
            style={styles.editBtnFlex}
          />
          <AppButton
            label={saving ? t.review.savingBtn : t.review.saveRecordBtn}
            icon="check"
            variant="primary"
            loading={saving}
            onPress={() => void handleSavePress()}
            style={styles.saveBtnFlex}
          />
        </View>

        {existingRecord ? (
          <AppButton
            label={t.review.deleteRecordBtn}
            icon="trash-can-outline"
            variant="outline"
            onPress={handleDelete}
          />
        ) : null}
      </ScrollView>

      {displayImageUri ? (
        <Modal
          visible={showImageModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowImageModal(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t.review.scannedMilkBillModal}</Text>
              <Pressable
                onPress={() => setShowImageModal(false)}
                accessibilityRole="button"
                accessibilityLabel={t.review.closePreviewA11y}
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
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string;
    mode?: string;
    draftId?: string;
  }>();

  const recordId = typeof params.id === 'string' ? params.id : undefined;
  const draftId = typeof params.draftId === 'string' ? params.draftId : undefined;
  const scanDraft = draftId ? getPendingScanDraft(draftId) : null;
  const isNewManualMode = params.mode === 'new';

  const {
    records,
    profile,
    saveRecord,
    retryRecordSync,
    removeRecord,
    checkDuplicateRecord,
  } = useDairy();

  const [fetchedRecord, setFetchedRecord] = useState<MilkBillRecord | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(Boolean(recordId));
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!recordId) {
        setLoadingRecord(false);
        return;
      }

      const fromContext = records.find((r) => r.id === recordId);
      if (fromContext) {
        setFetchedRecord(fromContext);
        setLoadingRecord(false);
        return;
      }

      try {
        const fromDb = await getMilkRecordById(recordId);
        if (active) {
          setFetchedRecord(fromDb);
          if (!fromDb) {
            setLoadError(t.review.notFoundError);
          }
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : t.review.openError
          );
        }
      } finally {
        if (active) {
          setLoadingRecord(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [recordId, records, t.review.notFoundError, t.review.openError]);

  if (draftId && !scanDraft) {
    return (
      <ScreenContainer
        edges={['top', 'bottom']}
        header={<AppHeader title={t.review.headerTitle} showBack />}>
        <View style={styles.paddedWrap}>
          <ErrorState
            title={t.review.sessionExpiredTitle}
            message={t.review.sessionExpiredMsg}
            onRetry={() => router.replace('/scan-bill')}
          />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={<AppHeader title={t.review.headerTitle} showBack />}>
      {loadingRecord ? (
        <LoadingState message={t.review.loadingDetails} />
      ) : loadError ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={loadError} onRetry={() => router.back()} />
        </View>
      ) : (
        <ReviewBillForm
          key={
            fetchedRecord
              ? `${fetchedRecord.id}-${fetchedRecord.updatedAt}-${fetchedRecord.syncStatus}`
              : scanDraft
                ? scanDraft.id
                : 'new-bill'
          }
          existingRecord={fetchedRecord}
          scanDraft={scanDraft}
          profile={profile}
          isNewManualMode={isNewManualMode}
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
  paddedWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  successPillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.successTint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.successBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  pillIconCircleGreen: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Palette.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successPillText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.success,
  },
  warningPillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.warningTint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  warningPillText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.warning,
    lineHeight: 19,
  },
  infoPillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryTint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  infoPillText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.primaryDark,
    lineHeight: 19,
  },
  summarySheetCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  summaryGroup: {
    paddingVertical: Spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: Radii.sm,
  },
  summaryRowAttention: {
    backgroundColor: Palette.warningTint,
  },
  summaryRowPressed: {
    backgroundColor: Palette.surfaceMuted,
  },
  summaryLabel: {
    width: 118,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  summaryColon: {
    width: 16,
    fontSize: 15,
    fontWeight: '500',
    color: Palette.textMuted,
  },
  summaryValueWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  summaryValue: {
    fontSize: 15.5,
    fontWeight: '600',
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  summaryValueBold: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.primaryDark,
  },
  totalSummaryHighlightRow: {
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginTop: 4,
  },
  totalSummaryHighlightLabel: {
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  profileTagPill: {
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  profileTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.primary,
  },
  summaryValueEmpty: {
    color: Palette.warning,
    fontWeight: '700',
  },
  rowWarningPill: {
    backgroundColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  rowWarningText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.warning,
  },
  rowLowPill: {
    backgroundColor: Palette.dangerTint,
  },
  rowLowText: {
    color: Palette.danger,
  },
  formatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  formatPillWarn: {
    backgroundColor: Palette.dangerTint,
    borderColor: Palette.dangerBorder,
  },
  formatPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primaryDark,
  },
  sheetDivider: {
    height: 1,
    backgroundColor: Palette.border,
    marginVertical: Spacing.xs,
  },
  sectionCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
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
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
  },
  zoomBtnText: {
    ...Typography.caption,
    color: Palette.primary,
    fontWeight: '700',
  },
  receiptPreview: {
    width: '100%',
    height: 200,
    borderRadius: Radii.md,
    backgroundColor: '#0F172A',
  },
  missingImageBox: {
    height: 120,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    backgroundColor: Palette.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
    gap: Spacing.xs,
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
    gap: Spacing.xs,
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
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  halfField: {
    flex: 1,
  },
  selectorLabel: {
    ...Typography.label,
    color: Palette.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  choiceChip: {
    flex: 1,
    minHeight: TouchTargets.minHeight,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: Palette.surfaceMuted,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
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
  verifyPillBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  verifyIconBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  bottomButtonRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  editBtnFlex: {
    flex: 1,
  },
  saveBtnFlex: {
    flex: 1.4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    paddingTop: Spacing.xxxl,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    ...Typography.title,
    color: Palette.white,
  },
  modalCloseBtn: {
    width: TouchTargets.minHeight,
    height: TouchTargets.minHeight,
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
