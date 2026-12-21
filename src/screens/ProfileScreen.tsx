import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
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
import { SupabaseAccountCard } from '@/components/SupabaseAccountCard';
import {
  CardShadow,
  Palette,
  Radii,
  Spacing,
  TouchTargets,
  Typography,
} from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { getLocalizedMilkType } from '@/i18n';
import type { FarmerProfile, MilkType } from '@/types/dairy';

interface ProfileFormProps {
  profile: FarmerProfile;
  onSaveProfile: (
    updates: Pick<
      FarmerProfile,
      'farmerName' | 'farmerCode' | 'societyName' | 'village' | 'phone' | 'preferredMilkType'
    >
  ) => Promise<FarmerProfile>;
}

function ProfileForm({ profile, onSaveProfile }: ProfileFormProps) {
  const { t } = useLanguage();
  const [farmerName, setFarmerName] = useState(profile.farmerName);
  const [farmerCode, setFarmerCode] = useState(profile.farmerCode);
  const [societyName, setSocietyName] = useState(profile.societyName);
  const [village, setVillage] = useState(profile.village);
  const [phone, setPhone] = useState(profile.phone);
  const [preferredMilkType, setPreferredMilkType] = useState<MilkType>(
    profile.preferredMilkType
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const handleSaveProfile = async () => {
    if (!farmerName.trim() || !societyName.trim()) {
      Alert.alert(t.profile.form.missingDetailsTitle, t.profile.form.missingDetailsMsg);
      return;
    }

    setSavingProfile(true);
    try {
      await onSaveProfile({
        farmerName,
        farmerCode,
        societyName,
        village,
        phone,
        preferredMilkType,
      });
      Alert.alert(t.profile.form.profileSavedTitle, t.profile.form.profileSavedMsg);
    } catch (err) {
      Alert.alert(
        t.profile.form.updateFailedTitle,
        err instanceof Error ? err.message : t.profile.form.updateFailedDefault
      );
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <View style={[styles.sectionCard, CardShadow]}>
      <View style={styles.profileHeaderRow}>
        <View style={styles.avatarCircle}>
          <MaterialCommunityIcons name="account" size={30} color={Palette.primary} />
        </View>
        <View style={styles.profileHeaderText}>
          <Text style={styles.profileName}>
            {profile.farmerName || t.home.defaultFarmerName}
          </Text>
          <Text style={styles.profileMeta}>
            {[profile.societyName, profile.farmerCode]
              .filter((p) => p.trim().length > 0)
              .join(' • ') || t.profile.farmerSocietyDetails}
          </Text>
        </View>
      </View>

      <FormField
        label={t.profile.form.farmerName}
        value={farmerName}
        onChangeText={setFarmerName}
        placeholder={t.profile.form.farmerNamePlaceholder}
      />
      <View style={styles.rowFields}>
        <View style={styles.halfField}>
          <FormField
            label={t.profile.form.farmerCode}
            value={farmerCode}
            onChangeText={setFarmerCode}
            placeholder={t.profile.form.farmerCodePlaceholder}
          />
        </View>
        <View style={styles.halfField}>
          <FormField
            label={t.profile.form.village}
            value={village}
            onChangeText={setVillage}
            placeholder={t.profile.form.villagePlaceholder}
          />
        </View>
      </View>

      <FormField
        label={t.profile.form.societyName}
        value={societyName}
        onChangeText={setSocietyName}
        placeholder={t.profile.form.societyPlaceholder}
      />

      <FormField
        label={t.profile.form.phone}
        value={phone}
        onChangeText={setPhone}
        placeholder={t.profile.form.phonePlaceholder}
        keyboardType="phone-pad"
      />

      <Text style={styles.selectorLabel}>{t.profile.form.defaultMilkType}</Text>
      <View style={styles.chipRow}>
        {(['Buffalo', 'Cow', 'Mixed'] as const).map((option) => {
          const selected = preferredMilkType === option;
          return (
            <Pressable
              key={option}
              onPress={() => setPreferredMilkType(option)}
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

      <AppButton
        label={t.profile.form.saveProfileBtn}
        icon="content-save-outline"
        loading={savingProfile}
        onPress={() => void handleSaveProfile()}
      />
    </View>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const { t, format, language, supportedLanguages, setLanguage } = useLanguage();
  const {
    profile,
    dashboard,
    isLoading,
    error,
    refreshData,
    saveProfile,
    clearRecords,
  } = useDairy();

  const handleClearRecords = () => {
    Alert.alert(t.profile.alerts.clearTitle, t.profile.alerts.clearMsg, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.profile.alerts.clearAllAction,
        style: 'destructive',
        onPress: async () => {
          await clearRecords();
        },
      },
    ]);
  };

  return (
    <ScreenContainer
      header={
        <AppHeader
          title={t.profile.headerTitle}
          subtitle={t.profile.farmerCloudStorage}
        />
      }>
      {isLoading ? (
        <LoadingState message={t.profile.loadingProfile} />
      ) : error ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={error} onRetry={() => void refreshData()} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <ProfileForm
            key={profile.updatedAt}
            profile={profile}
            onSaveProfile={saveProfile}
          />

          <SupabaseAccountCard />

          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.statusHeader}>
              <MaterialCommunityIcons
                name="translate"
                size={22}
                color={Palette.primary}
              />
              <Text style={styles.sectionTitle}>{t.profile.language}</Text>
            </View>
            <Text style={styles.helperText}>{t.profile.languageModal.subtitle}</Text>
            <View style={styles.chipRow}>
              {supportedLanguages.map((option) => {
                const selected = language === option.code;
                return (
                  <Pressable
                    key={option.code}
                    onPress={() => void setLanguage(option.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[
                      styles.choiceChip,
                      selected && styles.choiceChipSelected,
                    ]}>
                    <Text
                      style={[
                        styles.choiceChipText,
                        selected && styles.choiceChipTextSelected,
                      ]}>
                      {option.nativeLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.statusHeader}>
              <MaterialCommunityIcons
                name="database-check-outline"
                size={22}
                color={Palette.success}
              />
              <Text style={styles.sectionTitle}>{t.profile.localSqliteStorage}</Text>
            </View>
            <Text style={styles.helperText}>
              {format(t.profile.storageSummary, { total: dashboard.totalBills })}
            </Text>
            <View style={styles.storageButtons}>
              <AppButton
                label={t.profile.exportData}
                icon="download-outline"
                variant="secondary"
                onPress={() => router.push('/export-records')}
              />
              <AppButton
                label={t.profile.clearLocalRecords}
                icon="delete-sweep-outline"
                variant="outline"
                onPress={handleClearRecords}
              />
            </View>
          </View>

          <AppButton
            label={t.profile.backToWelcome}
            icon="logout-variant"
            variant="outline"
            onPress={() => router.replace('/')}
          />
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  paddedWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  sectionCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileHeaderText: {
    flex: 1,
    gap: 2,
  },
  profileName: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  profileMeta: {
    ...Typography.caption,
    color: Palette.textSecondary,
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
    paddingHorizontal: Spacing.sm,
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
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  helperText: {
    ...Typography.body,
    fontSize: 14,
    color: Palette.textSecondary,
  },
  storageButtons: {
    gap: Spacing.sm,
  },
});
