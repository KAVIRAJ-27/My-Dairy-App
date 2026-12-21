import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { DemoBanner } from '@/components/DemoBanner';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { buildLocalizedSyncMessage } from '@/services/syncService';

interface SupabaseAccountCardProps {
  compact?: boolean;
  onSignedInAction?: () => void;
  signedInActionLabel?: string;
}

export function SupabaseAccountCard({
  compact = false,
  onSignedInAction,
  signedInActionLabel,
}: SupabaseAccountCardProps) {
  const { t, format } = useLanguage();
  const { palette } = useTheme();
  const {
    isRestoring,
    supabaseConfig,
    redirectUri,
    isSignedIn,
    user,
    authStatus,
    statusMessage,
    errorMessage,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const {
    dashboard,
    cloudSync,
    unassignedOfflineCount,
    syncNow,
    claimOfflineRecordsAndSync,
  } = useDairy();

  const isAuthBusy = authStatus === 'loading';
  const isBusy = isRestoring || isAuthBusy;

  const handleLogoutPress = () => {
    Alert.alert(
      t.auth.signOutTitle,
      t.auth.signOutMessage,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.auth.signOutAction,
          style: 'destructive',
          onPress: () => {
            void signOut();
          },
        },
      ]
    );
  };

  if (isRestoring) {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
          CardShadow,
        ]}>
        <View style={styles.restoringRow}>
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[styles.restoringText, { color: palette.textSecondary }]}>
            {t.auth.restoringSession}
          </Text>
        </View>
      </View>
    );
  }

  const pendingOrFailed = dashboard.pendingSyncCount + dashboard.failedSyncCount;
  const localizedLastSyncMessage = cloudSync.lastOutcome
    ? buildLocalizedSyncMessage(cloudSync.lastOutcome, t.sync, format)
    : cloudSync.lastMessage;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
        CardShadow,
      ]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={[styles.cloudBadge, { backgroundColor: palette.primaryTint }]}>
            <MaterialCommunityIcons
              name={isSignedIn ? 'cloud-check-outline' : 'cloud-outline'}
              size={22}
              color={isSignedIn ? palette.success : palette.primary}
            />
          </View>
          <View style={styles.headerText}>
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t.auth.cloudAccountTitle}
            </Text>
            <Text style={[styles.cardSubtitle, { color: palette.textSecondary }]}>
              {isSignedIn
                ? t.auth.cloudSubtitleSignedIn
                : t.auth.cloudSubtitleSignedOut}
            </Text>
          </View>
        </View>
      </View>

      {!supabaseConfig.isConfigured ? (
        <DemoBanner
          tone="warning"
          title={t.auth.setupRequiredTitle}
          message={`${supabaseConfig.missingReason ?? t.auth.setupRequiredFallback} ${format(t.auth.oauthCallbackLabel, { uri: redirectUri })}`}
        />
      ) : null}

      {errorMessage ? (
        <View style={styles.errorBanner}>
          <MaterialCommunityIcons
            name="alert-circle-outline"
            size={18}
            color={Palette.danger}
            style={styles.bannerIcon}
          />
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {statusMessage && !errorMessage ? (
        <View
          style={[
            styles.feedbackBanner,
            authStatus === 'cancelled'
              ? styles.cancelledBanner
              : styles.successBanner,
          ]}>
          <MaterialCommunityIcons
            name={
              authStatus === 'cancelled'
                ? 'information-outline'
                : 'check-circle-outline'
            }
            size={18}
            color={
              authStatus === 'cancelled' ? Palette.warning : Palette.success
            }
            style={styles.bannerIcon}
          />
          <Text
            style={[
              styles.feedbackText,
              {
                color:
                  authStatus === 'cancelled' ? Palette.warning : Palette.success,
              },
            ]}>
            {statusMessage}
          </Text>
        </View>
      ) : null}

      {isSignedIn && user ? (
        <>
          <View
            style={[
              styles.profileBox,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}>
            {user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: palette.primaryTint }]}>
                <Text style={[styles.avatarInitial, { color: palette.primaryDark }]}>
                  {user.fullName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.profileInfo}>
              <Text style={[styles.userName, { color: palette.textPrimary }]} numberOfLines={1}>
                {user.fullName}
              </Text>
              <Text style={[styles.userEmail, { color: palette.textSecondary }]} numberOfLines={1}>
                {user.email}
              </Text>
              <View style={styles.badgesWrap}>
                <View style={[styles.verifiedPill, { backgroundColor: palette.successTint }]}>
                  <MaterialCommunityIcons
                    name="shield-check-outline"
                    size={13}
                    color={palette.success}
                  />
                  <Text style={[styles.verifiedPillText, { color: palette.success }]}>
                    {t.auth.supabaseAuthenticated}
                  </Text>
                </View>
                {cloudSync.isOnline !== null ? (
                  <View
                    style={
                      cloudSync.isOnline
                        ? [styles.onlinePill, { backgroundColor: palette.primaryTint }]
                        : [styles.offlinePill, { backgroundColor: palette.warningTint }]
                    }>
                    <Text
                      style={
                        cloudSync.isOnline
                          ? [styles.onlinePillText, { color: palette.primaryDark }]
                          : [styles.offlinePillText, { color: palette.warning }]
                      }>
                      {cloudSync.isOnline ? t.common.online : t.common.offline}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <View
            style={[
              styles.cloudStatusBox,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}>
            <Text style={[styles.cloudStatusTitle, { color: palette.textPrimary }]}>
              {t.auth.cloudSyncStorageTitle}
            </Text>

            <View style={styles.syncCountsRow}>
              <View style={[styles.countChip, { backgroundColor: palette.successTint }]}>
                <Text style={[styles.syncedChipText, { color: palette.success }]}>
                  {format(t.auth.countSynced, { count: dashboard.syncedCount })}
                </Text>
              </View>
              <View style={[styles.countChip, { backgroundColor: palette.warningTint }]}>
                <Text style={[styles.pendingChipText, { color: palette.warning }]}>
                  {format(t.auth.countPending, { count: dashboard.pendingSyncCount })}
                </Text>
              </View>
              {dashboard.failedSyncCount > 0 ? (
                <View style={[styles.countChip, { backgroundColor: palette.dangerTint }]}>
                  <Text style={[styles.failedChipText, { color: palette.danger }]}>
                    {format(t.auth.countFailed, { count: dashboard.failedSyncCount })}
                  </Text>
                </View>
              ) : null}
            </View>

            {cloudSync.lastError ? (
              <Text style={[styles.syncErrorText, { color: palette.danger }]}>
                {cloudSync.lastError}
              </Text>
            ) : localizedLastSyncMessage ? (
              <Text style={[styles.syncMessageText, { color: palette.textSecondary }]}>
                {localizedLastSyncMessage}
              </Text>
            ) : (
              <Text style={[styles.helperText, { color: palette.textSecondary }]}>
                {t.auth.cloudDefaultHelper}
              </Text>
            )}

            {!compact ? (
              <Text style={[styles.uuidText, { color: palette.textMuted }]} selectable>
                {format(t.auth.farmerUserId, { id: user.id })}
              </Text>
            ) : null}

            {!compact && unassignedOfflineCount > 0 ? (
              <View style={styles.unassignedBox}>
                <Text style={styles.unassignedText}>
                  {format(t.auth.unassignedBills, { count: unassignedOfflineCount })}
                </Text>
                <AppButton
                  label={format(t.auth.assignAndSync, { count: unassignedOfflineCount })}
                  icon="account-arrow-right-outline"
                  variant="secondary"
                  loading={cloudSync.isSyncing}
                  onPress={() => void claimOfflineRecordsAndSync()}
                />
              </View>
            ) : null}
          </View>

          <View style={styles.actionsWrap}>
            {!compact ? (
              <AppButton
                label={
                  cloudSync.isSyncing
                    ? t.auth.syncingSupabase
                    : dashboard.failedSyncCount > 0
                      ? t.auth.retryFailedSyncs
                      : pendingOrFailed > 0
                        ? format(t.auth.syncPendingBills, { count: pendingOrFailed })
                        : t.auth.syncNowCloud
                }
                icon="cloud-sync-outline"
                variant={dashboard.failedSyncCount > 0 ? 'primary' : 'success'}
                loading={cloudSync.isSyncing}
                disabled={isBusy}
                onPress={() => void syncNow()}
              />
            ) : null}

            {onSignedInAction ? (
              <AppButton
                label={signedInActionLabel ?? t.welcome.openDashboardA11y}
                icon="view-dashboard-outline"
                onPress={onSignedInAction}
              />
            ) : null}

            <AppButton
              label={t.auth.signOutAction}
              icon="logout"
              variant="outline"
              disabled={isBusy || cloudSync.isSyncing}
              onPress={handleLogoutPress}
            />
          </View>
        </>
      ) : (
        <View style={styles.actionsWrap}>
          {!compact ? (
            <Text style={styles.helperText}>
              {t.auth.helperSignedOut}
            </Text>
          ) : null}
          <AppButton
            label={isAuthBusy ? t.welcome.connectingGoogle : t.welcome.continueWithGoogle}
            icon="google"
            loading={isAuthBusy}
            disabled={isBusy || !supabaseConfig.isConfigured}
            onPress={() => void signInWithGoogle()}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  restoringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  restoringText: {
    ...Typography.body,
    color: Palette.textSecondary,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
  },
  cloudBadge: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  cardSubtitle: {
    ...Typography.caption,
    color: Palette.textSecondary,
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
  errorBannerText: {
    flex: 1,
    ...Typography.caption,
    color: Palette.danger,
    lineHeight: 18,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: Spacing.md,
  },
  successBanner: {
    backgroundColor: Palette.successTint,
    borderColor: Palette.successBorder,
  },
  cancelledBanner: {
    backgroundColor: Palette.warningTint,
    borderColor: Palette.warningBorder,
  },
  bannerIcon: {
    marginTop: 1,
  },
  feedbackText: {
    flex: 1,
    ...Typography.caption,
    fontWeight: '600',
    lineHeight: 18,
  },
  profileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.md,
    padding: Spacing.md,
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: Radii.pill,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    ...Typography.sectionTitle,
    color: Palette.white,
  },
  profileInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
  },
  userEmail: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },
  badgesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: 4,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.successTint,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  verifiedPillText: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.success,
    fontWeight: '700',
  },
  onlinePill: {
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  onlinePillText: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.primary,
    fontWeight: '700',
  },
  offlinePill: {
    backgroundColor: Palette.warningTint,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  offlinePillText: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.warning,
    fontWeight: '700',
  },
  cloudStatusBox: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Spacing.md,
    gap: Spacing.sm,
  },
  cloudStatusTitle: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
  },
  syncCountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  countChip: {
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  syncedChip: {
    backgroundColor: Palette.successTint,
    borderColor: Palette.successBorder,
  },
  syncedChipText: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '700',
  },
  pendingChip: {
    backgroundColor: Palette.primaryTint,
    borderColor: Palette.primaryTintBorder,
  },
  pendingChipText: {
    ...Typography.caption,
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  failedChip: {
    backgroundColor: Palette.dangerTint,
    borderColor: Palette.dangerBorder,
  },
  failedChipText: {
    ...Typography.caption,
    color: Palette.danger,
    fontWeight: '700',
  },
  syncMessageText: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '600',
    lineHeight: 18,
  },
  syncErrorText: {
    ...Typography.caption,
    color: Palette.danger,
    lineHeight: 18,
  },
  uuidText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600',
  },
  helperText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
  unassignedBox: {
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  unassignedText: {
    ...Typography.caption,
    color: Palette.warning,
    fontWeight: '600',
  },
  actionsWrap: {
    gap: Spacing.sm,
  },
});
