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
import { DemoBanner } from '@/components/DemoBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ErrorState, LoadingState } from '@/components/StateView';
import { SupabaseAccountCard } from '@/components/SupabaseAccountCard';
import { CardShadow, Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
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
      Alert.alert(
        'Missing Details',
        'Please enter both Farmer Name and Milk Society Name.'
      );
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
      Alert.alert('Profile Saved', 'Your farmer profile was updated in SQLite.');
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to save profile.'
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
          <Text style={styles.profileName}>{profile.farmerName}</Text>
          <Text style={styles.profileMeta}>
            {profile.societyName} • {profile.farmerCode}
          </Text>
        </View>
      </View>

      <FormField
        label="Farmer Name"
        value={farmerName}
        onChangeText={setFarmerName}
        placeholder="Enter your name"
      />
      <View style={styles.rowFields}>
        <View style={styles.halfField}>
          <FormField
            label="Farmer Code"
            value={farmerCode}
            onChangeText={setFarmerCode}
            placeholder="FM-1042"
          />
        </View>
        <View style={styles.halfField}>
          <FormField
            label="Village"
            value={village}
            onChangeText={setVillage}
            placeholder="Village name"
          />
        </View>
      </View>

      <FormField
        label="Milk Society Name"
        value={societyName}
        onChangeText={setSocietyName}
        placeholder="Society name"
      />

      <FormField
        label="Phone Number"
        value={phone}
        onChangeText={setPhone}
        placeholder="+91 98765 43210"
        keyboardType="phone-pad"
      />

      <Text style={styles.selectorLabel}>Default Milk Type</Text>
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
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <AppButton
        label="Save Farmer Profile"
        icon="content-save-outline"
        loading={savingProfile}
        onPress={() => void handleSaveProfile()}
      />
    </View>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const {
    profile,
    dashboard,
    isLoading,
    error,
    refreshData,
    saveProfile,
    clearRecords,
    restoreDemoData,
  } = useDairy();

  const handleClearRecords = () => {
    Alert.alert(
      'Clear All Milk Records?',
      'This deletes all demo and local milk bills from SQLite on this device. You can restore demo bills anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            await clearRecords();
          },
        },
      ]
    );
  };

  const handleRestoreDemo = async () => {
    await restoreDemoData();
    Alert.alert('Demo Data Restored', 'Sample demo milk bills are ready in SQLite.');
  };

  return (
    <ScreenContainer
      header={
        <AppHeader
          title="Profile & Settings"
          subtitle="Farmer Details & Local Storage"
        />
      }>
      {isLoading ? (
        <LoadingState message="Loading profile..." />
      ) : error ? (
        <View style={styles.paddedWrap}>
          <ErrorState message={error} onRetry={() => void refreshData()} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {profile.isDemoProfile ? (
            <DemoBanner
              title="Demo Farmer Profile"
              message="These details are sample defaults. Edit and save below to store your real farmer and society information locally."
            />
          ) : null}

          <ProfileForm
            key={profile.updatedAt}
            profile={profile}
            onSaveProfile={saveProfile}
          />

          <SupabaseAccountCard />

          <View style={[styles.sectionCard, CardShadow]}>
            <View style={styles.statusHeader}>
              <MaterialCommunityIcons
                name="database-check-outline"
                size={22}
                color={Palette.success}
              />
              <Text style={styles.sectionTitle}>Local SQLite Storage</Text>
            </View>
            <Text style={styles.helperText}>
              Currently storing {dashboard.totalBills} bill record(s) locally (
              {dashboard.demoCount} demo sample, {dashboard.localSavedCount} custom).
            </Text>
            <View style={styles.storageButtons}>
              <AppButton
                label="Restore Sample Demo Bills"
                icon="restore"
                variant="secondary"
                onPress={() => void handleRestoreDemo()}
              />
              <AppButton
                label="Clear All Milk Records"
                icon="delete-sweep-outline"
                variant="outline"
                onPress={handleClearRecords}
              />
            </View>
          </View>

          <AppButton
            label="Back to Welcome Screen"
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
