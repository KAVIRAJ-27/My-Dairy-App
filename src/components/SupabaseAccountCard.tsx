import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { DemoBanner } from '@/components/DemoBanner';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';

interface SupabaseAccountCardProps {
  compact?: boolean;
  onSignedInAction?: () => void;
  signedInActionLabel?: string;
}

export function SupabaseAccountCard({
  compact = false,
  onSignedInAction,
  signedInActionLabel = 'Open My Dairy Dashboard',
}: SupabaseAccountCardProps) {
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

  const isAuthBusy = authStatus === 'loading';
  const isBusy = isRestoring || isAuthBusy;

  const handleLogoutPress = () => {
    Alert.alert(
      'Sign Out from My Dairy?',
      'Your local SQLite milk bills stay safe on this phone. Signing out removes your Supabase session from secure storage.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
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
      <View style={[styles.card, CardShadow]}>
        <View style={styles.restoringRow}>
          <ActivityIndicator size="small" color={Palette.primary} />
          <Text style={styles.restoringText}>Restoring Supabase session...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, CardShadow]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.cloudBadge}>
            <MaterialCommunityIcons
              name={isSignedIn ? 'cloud-check-outline' : 'cloud-outline'}
              size={22}
              color={isSignedIn ? Palette.success : Palette.primary}
            />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.cardTitle}>Supabase Cloud Account</Text>
            <Text style={styles.cardSubtitle}>
              {isSignedIn
                ? 'Signed in with Google via Supabase Auth'
                : 'Continue with your own Gmail account'}
            </Text>
          </View>
        </View>
      </View>

      {!supabaseConfig.isConfigured ? (
        <DemoBanner
          tone="warning"
          title="Supabase Setup Required"
          message={`${supabaseConfig.missingReason ?? 'Configure Supabase env vars.'} OAuth Callback URL: ${redirectUri}`}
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
          <View style={styles.profileBox}>
            {user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>
                  {user.fullName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.profileInfo}>
              <Text style={styles.userName} numberOfLines={1}>
                {user.fullName}
              </Text>
              <Text style={styles.userEmail} numberOfLines={1}>
                {user.email}
              </Text>
              <View style={styles.badgesWrap}>
                <View style={styles.verifiedPill}>
                  <MaterialCommunityIcons
                    name="shield-check-outline"
                    size={13}
                    color={Palette.success}
                  />
                  <Text style={styles.verifiedPillText}>Supabase Authenticated</Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.cloudStatusBox}>
            <Text style={styles.cloudStatusTitle}>Cloud Sync & Storage Status</Text>
            <View style={styles.cloudStatusPill}>
              <Text style={styles.cloudStatusPillText}>
                Account Linked • Cloud Sync Arrives in Phase 3
              </Text>
            </View>
            {!compact ? (
              <Text style={styles.uuidText} selectable>
                Farmer User ID: {user.id}
              </Text>
            ) : null}
            <Text style={styles.helperText}>
              Your milk records remain saved locally in SQLite. Phase 3 will sync records
              to PostgreSQL and upload scanned bill images to the private milk-bills bucket.
            </Text>
          </View>

          <View style={styles.actionsWrap}>
            {onSignedInAction ? (
              <AppButton
                label={signedInActionLabel}
                icon="view-dashboard-outline"
                onPress={onSignedInAction}
              />
            ) : null}

            <AppButton
              label="Sign Out"
              icon="logout"
              variant="outline"
              disabled={isBusy}
              onPress={handleLogoutPress}
            />
          </View>
        </>
      ) : (
        <View style={styles.actionsWrap}>
          {!compact ? (
            <Text style={styles.helperText}>
              Sign in with Google through Supabase Auth. New farmers get an account
              automatically, and your records stay isolated by your unique user ID.
            </Text>
          ) : null}
          <AppButton
            label={isAuthBusy ? 'Connecting to Google...' : 'Continue with Google'}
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
  cloudStatusPill: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.primaryTint,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  cloudStatusPillText: {
    ...Typography.caption,
    color: Palette.primaryDark,
    fontWeight: '700',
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
  actionsWrap: {
    gap: Spacing.sm,
  },
});
