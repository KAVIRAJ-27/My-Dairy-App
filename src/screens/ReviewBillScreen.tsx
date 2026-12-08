import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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
import type {
  FarmerProfile,
  MilkBillInput,
  MilkBillRecord,
  MilkShift,
  MilkType,
} from '@/types/dairy';

interface FormErrors {
  billNumber?: string;
  collectionDate?: string;
  societyName?: string;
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

interface ReviewBillFormProps {
  existingRecord: MilkBillRecord | null;
  profile: FarmerProfile;
  onSaveRecord: (input: MilkBillInput) => Promise<MilkBillRecord>;
  onRemoveRecord: (id: string) => Promise<void>;
}

function ReviewBillForm({
  existingRecord,
  profile,
  onSaveRecord,
  onRemoveRecord,
}: ReviewBillFormProps) {
  const router = useRouter();
  const { isSignedIn, user } = useAuth();
  const today = getTodayIso();

  const [billNumber, setBillNumber] = useState(
    existingRecord ? existingRecord.billNumber : `BILL-${today.replaceAll('-', '').slice(2)}`
  );
  const [collectionDate, setCollectionDate] = useState(
    existingRecord ? existingRecord.collectionDate : today
  );
  const [shift, setShift] = useState<MilkShift>(
    existingRecord ? existingRecord.shift : 'Morning'
  );
  const [milkType, setMilkType] = useState<MilkType>(
    existingRecord ? existingRecord.milkType : profile.preferredMilkType
  );
  const [societyName, setSocietyName] = useState(
    existingRecord ? existingRecord.societyName : profile.societyName
  );
  const [farmerCode, setFarmerCode] = useState(
    existingRecord ? existingRecord.farmerCode : profile.farmerCode
  );
  const [quantityLiters, setQuantityLiters] = useState(
    existingRecord ? String(existingRecord.quantityLiters) : ''
  );
  const [fatPercent, setFatPercent] = useState(
    existingRecord ? String(existingRecord.fatPercent) : ''
  );
  const [snfPercent, setSnfPercent] = useState(
    existingRecord ? String(existingRecord.snfPercent) : ''
  );
  const [proteinPercent, setProteinPercent] = useState(
    existingRecord && existingRecord.proteinPercent !== null
      ? String(existingRecord.proteinPercent)
      : ''
  );
  const [ratePerLiter, setRatePerLiter] = useState(
    existingRecord ? String(existingRecord.ratePerLiter) : ''
  );
  const [totalAmount, setTotalAmount] = useState(
    existingRecord ? String(existingRecord.totalAmount) : ''
  );
  const [notes, setNotes] = useState(existingRecord ? existingRecord.notes : '');

  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  const handleCalculateTotal = () => {
    const qty = Number(quantityLiters);
    const rate = Number(ratePerLiter);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(rate) && rate > 0) {
      setTotalAmount((qty * rate).toFixed(2));
      setErrors((prev) => ({ ...prev, totalAmount: undefined }));
    } else {
      Alert.alert(
        'Enter Quantity & Rate',
        'Please enter valid positive numbers for Quantity (Liters) and Rate per Liter first.'
      );
    }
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
    if (!quantityLiters.trim() || !Number.isFinite(qty) || qty <= 0) {
      nextErrors.quantityLiters = 'Enter milk quantity greater than 0.';
    }

    const fat = Number(fatPercent);
    if (!fatPercent.trim() || !Number.isFinite(fat) || fat <= 0 || fat > 15) {
      nextErrors.fatPercent = 'Enter Fat % between 0.1 and 15.';
    }

    const snf = Number(snfPercent);
    if (!snfPercent.trim() || !Number.isFinite(snf) || snf <= 0 || snf > 15) {
      nextErrors.snfPercent = 'Enter SNF % between 0.1 and 15.';
    }

    if (proteinPercent.trim()) {
      const protein = Number(proteinPercent);
      if (!Number.isFinite(protein) || protein <= 0 || protein > 10) {
        nextErrors.proteinPercent = 'Enter valid Protein % or leave blank.';
      }
    }

    const rate = Number(ratePerLiter);
    if (!ratePerLiter.trim() || !Number.isFinite(rate) || rate <= 0) {
      nextErrors.ratePerLiter = 'Enter rate per liter greater than 0.';
    }

    const total = Number(totalAmount);
    if (!totalAmount.trim() || !Number.isFinite(total) || total <= 0) {
      nextErrors.totalAmount = 'Enter payment amount greater than 0.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validateForm()) {
      return;
    }

    setSaving(true);
    try {
      const isEditingDemo = existingRecord?.isDemo ?? false;
      await onSaveRecord({
        id: existingRecord?.id,
        billNumber,
        collectionDate,
        shift,
        milkType,
        societyName,
        farmerCode: farmerCode.trim() || profile.farmerCode,
        quantityLiters: Number(quantityLiters),
        fatPercent: Number(fatPercent),
        snfPercent: Number(snfPercent),
        proteinPercent: proteinPercent.trim() ? Number(proteinPercent) : null,
        ratePerLiter: Number(ratePerLiter),
        totalAmount: Number(totalAmount),
        isDemo: isEditingDemo,
        entrySource: isEditingDemo ? 'demo' : 'manual_draft',
        syncStatus: isEditingDemo ? 'demo_sample' : 'local_only',
        notes,
      });

      Alert.alert('Saved Locally', 'Milk bill details have been saved in SQLite.', [
        {
          text: 'OK',
          onPress: () => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)/history');
            }
          },
        },
      ]);
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save milk bill.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!existingRecord) return;

    Alert.alert(
      'Delete Bill Record?',
      `Remove ${existingRecord.billNumber} from local storage?`,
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
        ) : (
            <DemoBanner
              title="Manual Entry Mode"
              message="Enter or verify bill numbers manually. Camera OCR scanning and Supabase receipt upload will arrive in Phase 3."
            />
        )}

        <View style={[styles.totalBanner, CardShadow]}>
          <View>
            <Text style={styles.totalLabel}>Total Payment Amount</Text>
            <Text style={styles.totalValue}>
              {formatCurrency(displayTotal, profile.currencySymbol)}
            </Text>
          </View>
          <Pressable
            onPress={handleCalculateTotal}
            accessibilityRole="button"
            style={({ pressed }) => [styles.calcPill, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name="calculator-variant-outline"
              size={16}
              color={Palette.primary}
            />
            <Text style={styles.calcPillText}>Qty × Rate</Text>
          </Pressable>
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
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Date (YYYY-MM-DD)"
                value={collectionDate}
                onChangeText={setCollectionDate}
                placeholder="2026-12-08"
                error={errors.collectionDate}
              />
            </View>
          </View>

          <Text style={styles.selectorLabel}>Shift</Text>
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

          <Text style={styles.selectorLabel}>Milk Type</Text>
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
          />

          <FormField
            label="Farmer Code"
            value={farmerCode}
            onChangeText={setFarmerCode}
            placeholder="FM-1042"
          />
        </View>

        <View style={[styles.sectionCard, CardShadow]}>
          <Text style={styles.sectionTitle}>Milk Quantity & Quality</Text>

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
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Rate per Liter"
                value={ratePerLiter}
                onChangeText={setRatePerLiter}
                placeholder="58.40"
                unit={`${profile.currencySymbol}/L`}
                keyboardType="decimal-pad"
                error={errors.ratePerLiter}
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
              />
            </View>
          </View>

          <View style={styles.rowFields}>
            <View style={styles.halfField}>
              <FormField
                label="Protein (Optional)"
                value={proteinPercent}
                onChangeText={setProteinPercent}
                placeholder="3.6"
                unit="%"
                keyboardType="decimal-pad"
                error={errors.proteinPercent}
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Payment Amount"
                value={totalAmount}
                onChangeText={setTotalAmount}
                placeholder="1080.40"
                unit={profile.currencySymbol}
                keyboardType="decimal-pad"
                error={errors.totalAmount}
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
          <MaterialCommunityIcons
            name={isSignedIn ? 'cloud-check-outline' : 'cloud-off-outline'}
            size={20}
            color={isSignedIn ? Palette.success : Palette.textSecondary}
          />
          <Text style={styles.cloudNoticeText}>
            {isSignedIn && user
              ? `Signed in as ${user.email}. Saving stores this bill locally in SQLite; cloud sync arrives in Phase 3.`
              : 'Not signed in to Supabase. Saving stores this bill locally in SQLite.'}
          </Text>
        </View>

        <View style={styles.actionsWrap}>
          <AppButton
            label="Save to Phone (SQLite)"
            icon="content-save-check-outline"
            variant="success"
            loading={saving}
            onPress={() => void handleSave()}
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
    </KeyboardAvoidingView>
  );
}

export default function ReviewBillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; mode?: string }>();
  const recordId = typeof params.id === 'string' ? params.id : undefined;
  const isNewMode = params.mode === 'new' || !recordId;

  const { profile, saveRecord, removeRecord } = useDairy();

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
        const found = await getMilkRecordById(id);
        if (cancelled) return;
        if (!found) {
          setLoadError('This milk bill record could not be found in local storage.');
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
  }, [isNewMode, recordId]);

  const activeRecord = isNewMode ? null : existingRecord;

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title={activeRecord ? 'Review Bill Details' : 'New Milk Bill'}
          subtitle={
            activeRecord?.isDemo
              ? 'Demo Sample Record'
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
          key={isNewMode ? 'new-bill' : (activeRecord?.updatedAt ?? recordId)}
          existingRecord={activeRecord}
          profile={profile}
          onSaveRecord={saveRecord}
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
  },
  totalLabel: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '700',
  },
  totalValue: {
    ...Typography.heroNumber,
    fontSize: 28,
    color: Palette.success,
    marginTop: 2,
  },
  calcPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    minHeight: 40,
  },
  calcPillText: {
    ...Typography.label,
    color: Palette.primary,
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
  selectorLabel: {
    ...Typography.label,
    color: Palette.textPrimary,
    marginTop: 2,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    padding: Spacing.md,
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
  pressed: {
    opacity: 0.75,
  },
});
