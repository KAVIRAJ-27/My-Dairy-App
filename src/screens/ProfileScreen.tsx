import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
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
  type ThemeMode,
} from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { getLocalizedMilkType } from '@/i18n';
import type { FarmerProfile, MilkType } from '@/types/dairy';

const PASTURE_THUMB = require('../../assets/images/welcome-pasture.jpg');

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
      Alert.alert(
        t.profile.form.missingDetailsTitle,
        t.profile.form.missingDetailsMsg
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
    <View style={styles.formStack}>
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

type ActiveSheet = null | 'account' | 'about' | 'help' | 'language' | 'appearance';

export default function ProfileScreen() {
  const router = useRouter();
  const {
    language,
    languageOption,
    supportedLanguages,
    setLanguage,
    t,
    format,
  } = useLanguage();
  const { themeMode, setThemeMode, palette } = useTheme();
  const {
    isSignedIn,
    user,
    signOut,
    signInWithGoogle,
    authStatus,
    errorMessage: authErrorMessage,
    supabaseConfig,
  } = useAuth();
  const {
    profile,
    dashboard,
    cloudSync,
    isLoading,
    error,
    refreshData,
    saveProfile,
    clearRecords,
    syncNow,
  } = useDairy();

  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);

  const displayName =
    user?.fullName || profile.farmerName || t.home.defaultFarmerName;
  const displayEmail = user?.email || t.profile.notSignedIn;
  const farmerMetaText = [profile.societyName, profile.farmerCode]
    .filter((v) => v.trim().length > 0)
    .join(' • ');
  const pendingOrFailed = dashboard.pendingSyncCount + dashboard.failedSyncCount;

  const handleClearRecords = () => {
    Alert.alert(
      t.profile.alerts.clearTitle,
      t.profile.alerts.clearMsg,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.profile.alerts.clearAllAction,
          style: 'destructive',
          onPress: async () => {
            await clearRecords();
          },
        },
      ]
    );
  };

  const handleLogoutPress = () => {
    if (!isSignedIn) {
      Alert.alert(
        t.profile.alerts.returnWelcomeTitle,
        t.profile.alerts.returnWelcomeMsg,
        [
          { text: t.common.cancel, style: 'cancel' },
          {
            text: t.profile.alerts.goToWelcome,
            onPress: () => router.replace('/'),
          },
        ]
      );
      return;
    }

    Alert.alert(
      t.profile.alerts.logoutTitle,
      t.profile.alerts.logoutMsg,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.profile.logout,
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/');
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer
      header={
        <View
          style={[
            styles.whiteHeader,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}>
          <View style={styles.headerTitleGroup}>
            <MaterialCommunityIcons
              name="cog-outline"
              size={22}
              color={palette.primary}
            />
            <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
              {t.profile.headerTitle}
            </Text>
          </View>
        </View>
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
          showsVerticalScrollIndicator={false}>
          {/* Hero Farmer / Google Account Card matching reference */}
          <View
            style={[
              styles.profileHeroCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
              CardShadow,
            ]}>
            <View style={[styles.cardTopAccent, { backgroundColor: palette.primaryTint }]} />
            <View style={styles.profileRow}>
              <View style={[styles.avatarRing, { borderColor: palette.primaryTintBorder }]}>
                {user?.avatarUrl ? (
                  <Image
                    source={{ uri: user.avatarUrl }}
                    style={styles.avatarImage}
                    contentFit="cover"
                  />
                ) : (
                  <View style={[styles.avatarFallback, { backgroundColor: palette.primaryTint }]}>
                    <MaterialCommunityIcons
                      name="account"
                      size={34}
                      color={palette.primary}
                    />
                  </View>
                )}
              </View>

              <View style={styles.profileTextCol}>
                <Text style={[styles.farmerName, { color: palette.textPrimary }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <View style={styles.googleRow}>
                  <MaterialCommunityIcons
                    name={isSignedIn ? 'google' : 'account-outline'}
                    size={15}
                    color={isSignedIn ? '#DB4437' : palette.textMuted}
                  />
                  <Text style={[styles.farmerEmail, { color: palette.textSecondary }]} numberOfLines={1}>
                    {displayEmail}
                  </Text>
                </View>
                {farmerMetaText ? (
                  <Text style={[styles.farmerMeta, { color: palette.textMuted }]} numberOfLines={1}>
                    {farmerMetaText}
                  </Text>
                ) : null}
              </View>

              <Pressable
                onPress={() => setActiveSheet('account')}
                accessibilityRole="button"
                accessibilityLabel={t.profile.editProfileA11y}
                style={({ pressed }) => [styles.editChipBtn, pressed && styles.pressed]}>
                <MaterialCommunityIcons
                  name="pencil-outline"
                  size={16}
                  color={Palette.primary}
                />
              </Pressable>
            </View>

            {/* Quick Cloud / Sign-in bar inside hero card */}
            {isSignedIn ? (
              <View style={styles.cloudBar}>
                <View style={styles.cloudBarLeft}>
                  <MaterialCommunityIcons
                    name={
                      dashboard.failedSyncCount > 0
                        ? 'cloud-alert-outline'
                        : pendingOrFailed > 0
                          ? 'cloud-upload-outline'
                          : 'cloud-check-outline'
                    }
                    size={16}
                    color={
                      dashboard.failedSyncCount > 0
                        ? Palette.danger
                        : Palette.success
                    }
                  />
                  <Text style={styles.cloudBarText}>
                    {cloudSync.isSyncing
                      ? t.profile.syncingWithSupabase
                      : dashboard.failedSyncCount > 0
                        ? format(t.profile.billsNeedRetry, {
                            count: dashboard.failedSyncCount,
                          })
                        : pendingOrFailed > 0
                          ? format(t.profile.billsWaitingSync, {
                              count: pendingOrFailed,
                            })
                          : format(t.profile.billsSynced, {
                              count: dashboard.syncedCount,
                            })}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void syncNow()}
                  disabled={cloudSync.isSyncing}
                  accessibilityRole="button">
                  <Text style={styles.cloudBarAction}>
                    {cloudSync.isSyncing ? t.common.wait : t.common.syncNow}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Pressable
                  onPress={() => void signInWithGoogle()}
                  disabled={authStatus === 'loading' || !supabaseConfig.isConfigured}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.connectGoogleStrip, pressed && styles.pressed]}>
                  <MaterialCommunityIcons name="google" size={16} color="#DB4437" />
                  <Text style={styles.connectGoogleText}>
                    {authStatus === 'loading'
                      ? t.welcome.connectingGoogle
                      : t.profile.signInToBackup}
                  </Text>
                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={18}
                    color={Palette.primary}
                  />
                </Pressable>
                {authErrorMessage ? (
                  <View style={styles.authErrorStrip}>
                    <MaterialCommunityIcons
                      name="alert-circle-outline"
                      size={16}
                      color={Palette.danger}
                    />
                    <Text style={styles.authErrorText}>{authErrorMessage}</Text>
                  </View>
                ) : null}
              </>
            )}
          </View>

          {/* Settings Navigation Card matching reference */}
          <View
            style={[
              styles.menuCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
              CardShadow,
            ]}>
            <Pressable
              onPress={() => router.push('/(tabs)/history')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: palette.surfaceMuted }]}>
              <View style={[styles.menuIconWrap, { backgroundColor: palette.primaryTint }]}>
                <MaterialCommunityIcons
                  name="file-document-outline"
                  size={20}
                  color={palette.primary}
                />
              </View>
              <Text style={[styles.menuLabel, { color: palette.textPrimary }]}>{t.profile.myRecords}</Text>
              <Text style={[styles.menuBadge, { backgroundColor: palette.primaryTint, color: palette.primary }]}>{dashboard.totalBills}</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={palette.primary}
              />
            </Pressable>

            <View style={[styles.menuDivider, { backgroundColor: palette.border }]} />

            <Pressable
              onPress={() => router.push('/export-records')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: palette.surfaceMuted }]}>
              <View style={[styles.menuIconWrap, { backgroundColor: palette.successTint }]}>
                <MaterialCommunityIcons
                  name="tray-arrow-down"
                  size={20}
                  color={palette.success}
                />
              </View>
              <Text style={[styles.menuLabel, { color: palette.textPrimary }]}>{t.profile.exportData}</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={palette.primary}
              />
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={() => setActiveSheet('account')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}>
              <View style={[styles.menuIconWrap, { backgroundColor: Palette.primaryTint }]}>
                <MaterialCommunityIcons
                  name="cloud-sync-outline"
                  size={20}
                  color={Palette.primary}
                />
              </View>
              <Text style={styles.menuLabel}>{t.profile.farmerCloudStorage}</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={Palette.primary}
              />
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={() => setActiveSheet('language')}
              accessibilityRole="button"
              accessibilityLabel={t.profile.language}
              style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: palette.surfaceMuted }]}>
              <View style={[styles.menuIconWrap, { backgroundColor: palette.primaryTint }]}>
                <MaterialCommunityIcons
                  name="translate"
                  size={20}
                  color={palette.primary}
                />
              </View>
              <Text style={[styles.menuLabel, { color: palette.textPrimary }]}>
                {t.profile.language}
              </Text>
              <Text
                style={[
                  styles.languagePill,
                  { backgroundColor: palette.primaryTint, color: palette.primaryDark },
                ]}>
                {languageOption.nativeLabel}
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={palette.primary}
              />
            </Pressable>

            <View style={[styles.menuDivider, { backgroundColor: palette.border }]} />

            <Pressable
              onPress={() => setActiveSheet('appearance')}
              accessibilityRole="button"
              accessibilityLabel={t.profile.appearance}
              style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: palette.surfaceMuted }]}>
              <View style={[styles.menuIconWrap, { backgroundColor: palette.primaryTint }]}>
                <MaterialCommunityIcons
                  name={themeMode === 'dark' ? 'weather-night' : themeMode === 'light' ? 'white-balance-sunny' : 'theme-light-dark'}
                  size={20}
                  color={palette.primary}
                />
              </View>
              <Text style={[styles.menuLabel, { color: palette.textPrimary }]}>
                {t.profile.appearance}
              </Text>
              <Text
                style={[
                  styles.languagePill,
                  { backgroundColor: palette.primaryTint, color: palette.primaryDark },
                ]}>
                {t.profile.themeModes[themeMode]}
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={palette.primary}
              />
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={() => setActiveSheet('about')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}>
              <View style={[styles.menuIconWrap, { backgroundColor: Palette.surfaceMuted }]}>
                <MaterialCommunityIcons
                  name="information-outline"
                  size={20}
                  color={Palette.primary}
                />
              </View>
              <Text style={styles.menuLabel}>{t.profile.aboutApp}</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={Palette.primary}
              />
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={() => setActiveSheet('help')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}>
              <View style={[styles.menuIconWrap, { backgroundColor: Palette.surfaceMuted }]}>
                <MaterialCommunityIcons
                  name="help-circle-outline"
                  size={20}
                  color={Palette.primary}
                />
              </View>
              <Text style={styles.menuLabel}>{t.profile.helpSupport}</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={Palette.primary}
              />
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={handleLogoutPress}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}>
              <View style={[styles.menuIconWrap, { backgroundColor: Palette.dangerTint }]}>
                <MaterialCommunityIcons
                  name="logout"
                  size={20}
                  color={Palette.danger}
                />
              </View>
              <Text style={[styles.menuLabel, { color: Palette.danger }]}>
                {isSignedIn ? t.profile.logout : t.profile.backToWelcome}
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={Palette.danger}
              />
            </Pressable>
          </View>

          {/* Bottom Farm Banner matching reference */}
          <View style={[styles.farmBannerCard, CardShadow]}>
            <Image
              source={PASTURE_THUMB}
              style={styles.farmThumb}
              contentFit="cover"
              contentPosition="bottom"
            />
            <View style={styles.farmBannerTextWrap}>
              <Text style={styles.farmBannerLine}>{t.profile.bannerLine1}</Text>
              <View style={styles.farmBannerSecondLine}>
                <Text style={styles.farmBannerLine}>{t.profile.bannerLine2}</Text>
                <MaterialCommunityIcons
                  name="heart"
                  size={17}
                  color={Palette.success}
                />
              </View>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Account, Farmer Details, Sync & Local SQLite Storage Modal */}
      <Modal
        visible={activeSheet === 'account'}
        animationType="slide"
        onRequestClose={() => setActiveSheet(null)}>
        <ScreenContainer
          edges={['top', 'bottom']}
          header={
            <View style={styles.modalHeaderBar}>
              <Pressable
                onPress={() => setActiveSheet(null)}
                accessibilityRole="button"
                accessibilityLabel={t.profile.closeSheetA11y}
                style={styles.modalBackBtn}>
                <MaterialCommunityIcons
                  name="arrow-left"
                  size={22}
                  color={Palette.white}
                />
              </Pressable>
              <Text style={styles.modalHeaderTitle}>
                {t.profile.accountModalTitle}
              </Text>
            </View>
          }>
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled">
            <SupabaseAccountCard />

            <View style={[styles.sectionCard, CardShadow]}>
              <Text style={styles.sectionTitle}>{t.profile.farmerSocietyDetails}</Text>
              <ProfileForm
                key={profile.updatedAt}
                profile={profile}
                onSaveProfile={saveProfile}
              />
            </View>

            <View style={[styles.sectionCard, CardShadow]}>
              <View style={styles.storageTitleRow}>
                <MaterialCommunityIcons
                  name="database-outline"
                  size={20}
                  color={Palette.success}
                />
                <Text style={styles.sectionTitle}>{t.profile.localSqliteStorage}</Text>
              </View>
              <Text style={styles.helperText}>
                {format(t.profile.storageSummary, {
                  total: dashboard.totalBills,
                })}
              </Text>
              <View style={styles.storageButtons}>
                <AppButton
                  label={t.profile.clearLocalRecords}
                  icon="delete-sweep-outline"
                  variant="outline"
                  onPress={handleClearRecords}
                />
              </View>
            </View>
          </ScrollView>
        </ScreenContainer>
      </Modal>

      {/* Language Selection Modal */}
      <Modal
        visible={activeSheet === 'language'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveSheet(null)}>
        <Pressable
          style={styles.infoModalBackdrop}
          onPress={() => setActiveSheet(null)}>
          <Pressable style={[styles.infoModalCard, CardShadow]} onPress={() => {}}>
            <View style={styles.infoModalHeader}>
              <MaterialCommunityIcons
                name="translate"
                size={26}
                color={Palette.primary}
              />
              <Text style={styles.infoModalTitle}>{t.profile.languageModal.title}</Text>
            </View>
            <Text style={styles.infoModalBody}>
              {t.profile.languageModal.subtitle}
            </Text>

            <View style={styles.languageOptionsList}>
              {supportedLanguages.map((option) => {
                const active = language === option.code;
                return (
                  <Pressable
                    key={option.code}
                    onPress={() => {
                      void setLanguage(option.code);
                      setActiveSheet(null);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.languageOptionCard,
                      active && styles.languageOptionCardActive,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.languageOptionTextWrap}>
                      <Text
                        style={[
                          styles.languageOptionNative,
                          active && styles.languageOptionNativeActive,
                        ]}>
                        {option.nativeLabel}
                      </Text>
                      {option.englishName !== option.nativeLabel ? (
                        <Text style={styles.languageOptionSub}>
                          {option.englishName}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <View style={styles.languageActiveBadge}>
                        <MaterialCommunityIcons
                          name="check-circle"
                          size={18}
                          color={Palette.success}
                        />
                        <Text style={styles.languageActiveBadgeText}>
                          {t.profile.languageModal.activeLabel}
                        </Text>
                      </View>
                    ) : (
                      <MaterialCommunityIcons
                        name="circle-outline"
                        size={20}
                        color={Palette.borderStrong}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>

            <AppButton
              label={t.common.close}
              variant="outline"
              onPress={() => setActiveSheet(null)}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Appearance / Theme Selection Modal */}
      <Modal
        visible={activeSheet === 'appearance'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveSheet(null)}>
        <Pressable
          style={styles.infoModalBackdrop}
          onPress={() => setActiveSheet(null)}>
          <Pressable
            style={[
              styles.infoModalCard,
              { backgroundColor: palette.surface },
              CardShadow,
            ]}
            onPress={() => {}}>
            <View style={styles.infoModalHeader}>
              <MaterialCommunityIcons
                name="theme-light-dark"
                size={26}
                color={palette.primary}
              />
              <Text style={[styles.infoModalTitle, { color: palette.textPrimary }]}>
                {t.profile.appearance}
              </Text>
            </View>

            <View style={styles.languageOptionsList}>
              {(['system', 'light', 'dark'] as ThemeMode[]).map((modeOpt) => {
                const active = themeMode === modeOpt;
                return (
                  <Pressable
                    key={modeOpt}
                    onPress={() => {
                      void setThemeMode(modeOpt);
                      setActiveSheet(null);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.languageOptionCard,
                      {
                        backgroundColor: active ? palette.primaryTint : palette.surface,
                        borderColor: active ? palette.primary : palette.borderStrong,
                      },
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.languageOptionTextWrap}>
                      <Text
                        style={[
                          styles.languageOptionNative,
                          { color: active ? palette.primaryDark : palette.textPrimary },
                        ]}>
                        {t.profile.themeModes[modeOpt]}
                      </Text>
                    </View>
                    {active ? (
                      <MaterialCommunityIcons
                        name="check-circle"
                        size={20}
                        color={palette.success}
                      />
                    ) : (
                      <MaterialCommunityIcons
                        name="circle-outline"
                        size={20}
                        color={palette.borderStrong}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>

            <AppButton
              label={t.common.close}
              variant="outline"
              onPress={() => setActiveSheet(null)}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* About App Modal */}
      <Modal
        visible={activeSheet === 'about'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveSheet(null)}>
        <Pressable
          style={styles.infoModalBackdrop}
          onPress={() => setActiveSheet(null)}>
          <Pressable style={[styles.infoModalCard, CardShadow]} onPress={() => {}}>
            <View style={styles.infoModalHeader}>
              <MaterialCommunityIcons
                name="cow"
                size={26}
                color={Palette.primary}
              />
              <Text style={styles.infoModalTitle}>{t.profile.aboutModal.title}</Text>
            </View>
            <Text style={styles.infoModalBody}>
              {t.profile.aboutModal.body}
            </Text>
            <Text style={styles.infoModalMeta}>
              • {t.profile.aboutModal.bullet1}{'\n'}
              • {t.profile.aboutModal.bullet2}{'\n'}
              • {t.profile.aboutModal.bullet3}
            </Text>
            <AppButton
              label={t.common.close}
              onPress={() => setActiveSheet(null)}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Help & Support Modal */}
      <Modal
        visible={activeSheet === 'help'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveSheet(null)}>
        <Pressable
          style={styles.infoModalBackdrop}
          onPress={() => setActiveSheet(null)}>
          <Pressable style={[styles.infoModalCard, CardShadow]} onPress={() => {}}>
            <View style={styles.infoModalHeader}>
              <MaterialCommunityIcons
                name="help-circle-outline"
                size={26}
                color={Palette.primary}
              />
              <Text style={styles.infoModalTitle}>{t.profile.helpModal.title}</Text>
            </View>
            <Text style={styles.infoModalBody}>
              {t.profile.helpModal.step1}{'\n'}
              {t.profile.helpModal.step2}{'\n'}
              {t.profile.helpModal.step3}{'\n'}
              {t.profile.helpModal.step4}
            </Text>
            <AppButton
              label={t.common.gotIt}
              onPress={() => setActiveSheet(null)}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  whiteHeader: {
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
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
  profileHeroCard: {
    backgroundColor: Palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  cardTopAccent: {
    height: 18,
    backgroundColor: '#E1EEFD',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  avatarRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: Palette.white,
    backgroundColor: Palette.primaryTint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -12,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileTextCol: {
    flex: 1,
    gap: 2,
  },
  farmerName: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  googleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  farmerEmail: {
    fontSize: 13.5,
    fontWeight: '500',
    color: Palette.textSecondary,
    flexShrink: 1,
  },
  farmerMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  editChipBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cloudBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    backgroundColor: Palette.surfaceMuted,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
  },
  cloudBarLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cloudBarText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textSecondary,
    flexShrink: 1,
  },
  cloudBarAction: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primary,
  },
  connectGoogleStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 11,
    backgroundColor: Palette.primaryTint,
    borderTopWidth: 1,
    borderTopColor: Palette.primaryTintBorder,
  },
  connectGoogleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primaryDark,
  },
  authErrorStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 9,
    backgroundColor: '#FEE2E2',
    borderTopWidth: 1,
    borderTopColor: '#FECACA',
  },
  authErrorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.danger,
  },
  menuCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  menuRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  menuRowPressed: {
    backgroundColor: Palette.surfaceMuted,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  menuBadge: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primary,
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  languagePill: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primaryDark,
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  menuDivider: {
    height: 1,
    backgroundColor: Palette.border,
    marginLeft: 66,
  },
  farmBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F7ED',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C5EBD3',
    overflow: 'hidden',
    minHeight: 88,
  },
  farmThumb: {
    width: 118,
    minHeight: 88,
    alignSelf: 'stretch',
  },
  farmBannerTextWrap: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    justifyContent: 'center',
    gap: 2,
  },
  farmBannerLine: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#17663A',
    flexShrink: 1,
  },
  farmBannerSecondLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  modalHeaderBar: {
    backgroundColor: Palette.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  modalBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.white,
  },
  modalScroll: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  sectionCard: {
    backgroundColor: Palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  formStack: {
    gap: Spacing.md,
  },
  storageTitleRow: {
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
  infoModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  infoModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Palette.white,
    borderRadius: 20,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  infoModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  infoModalTitle: {
    ...Typography.title,
    fontSize: 20,
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  languageOptionsList: {
    gap: Spacing.sm,
  },
  languageOptionCard: {
    minHeight: TouchTargets.buttonHeight + 6,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.borderStrong,
    backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  languageOptionCardActive: {
    borderColor: Palette.primary,
    backgroundColor: Palette.primaryTint,
  },
  languageOptionTextWrap: {
    flex: 1,
    gap: 2,
  },
  languageOptionNative: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  languageOptionNativeActive: {
    color: Palette.primaryDark,
  },
  languageOptionSub: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  languageActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.successTint,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  languageActiveBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.success,
  },
  infoModalBody: {
    ...Typography.body,
    fontSize: 14.5,
    lineHeight: 22,
    color: Palette.textSecondary,
  },
  infoModalMeta: {
    ...Typography.caption,
    lineHeight: 20,
    color: Palette.primaryDark,
    backgroundColor: Palette.primaryTint,
    padding: Spacing.md,
    borderRadius: Radii.md,
  },
  pressed: {
    opacity: 0.78,
  },
});
