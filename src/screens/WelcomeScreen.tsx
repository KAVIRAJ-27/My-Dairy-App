import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardShadow, MaxContentWidth, Palette, Radii, Spacing, TouchTargets, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';

const PASTURE_IMAGE = require('../../assets/images/welcome-pasture.jpg');
const DROP_LOGO_IMAGE = require('../../assets/images/dairy-drop-logo.jpg');

export default function WelcomeScreen() {
  const router = useRouter();
  const { t, format } = useLanguage();
  const { palette, isDark } = useTheme();
  const {
    isRestoring,
    supabaseConfig,
    isSignedIn,
    user,
    authStatus,
    statusMessage,
    errorMessage,
    signInWithGoogle,
  } = useAuth();

  const isAuthBusy = authStatus === 'loading';
  const isBusy = isRestoring || isAuthBusy;

  const handleOpenDashboard = () => {
    router.replace('/(tabs)');
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Image
        source={PASTURE_IMAGE}
        style={styles.backgroundImage}
        contentFit="cover"
        contentPosition="bottom"
      />
      <View
        pointerEvents="none"
        style={[
          styles.topSkyWash,
          {
            backgroundColor: isDark
              ? 'rgba(11, 18, 32, 0.72)'
              : 'rgba(240, 247, 255, 0.55)',
          },
        ]}
      />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.innerContainer}>
            {/* Top Brand & Hero Section */}
            <View style={styles.brandSection}>
              <View style={[styles.logoShell, CardShadow]}>
                <Image
                  source={DROP_LOGO_IMAGE}
                  style={styles.logoImage}
                  contentFit="cover"
                />
              </View>

              <Text style={[styles.appName, { color: isDark ? palette.white : '#0D2B5B' }]}>
                {t.welcome.appName}
              </Text>
              <Text style={[styles.subtitle, { color: isDark ? '#E2E8F0' : '#1E3A5F' }]}>
                {t.welcome.subtitle}
              </Text>
            </View>

            {/* Auth Feedback / Alerts (shown only when needed) */}
            <View style={styles.middleSpacer}>
              {!supabaseConfig.isConfigured ? (
                <View style={styles.alertCard}>
                  <MaterialCommunityIcons
                    name="alert-outline"
                    size={18}
                    color={Palette.warning}
                  />
                  <Text style={styles.alertText}>
                    {supabaseConfig.missingReason ?? t.welcome.missingSupabaseConfig}
                  </Text>
                </View>
              ) : null}

              {errorMessage ? (
                <View style={[styles.alertCard, styles.errorAlertCard]}>
                  <MaterialCommunityIcons
                    name="alert-circle-outline"
                    size={18}
                    color={Palette.danger}
                  />
                  <Text style={[styles.alertText, { color: Palette.danger }]}>
                    {errorMessage}
                  </Text>
                </View>
              ) : statusMessage ? (
                <View style={styles.alertCard}>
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
                  />
                  <Text
                    style={[
                      styles.alertText,
                      {
                        color:
                          authStatus === 'cancelled'
                            ? Palette.warning
                            : Palette.success,
                      },
                    ]}>
                    {statusMessage}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Bottom Call-to-Action Section anchored cleanly over pasture */}
            <View style={styles.bottomSection}>
              {isRestoring ? (
                <View style={[styles.googleButton, CardShadow]}>
                  <ActivityIndicator size="small" color={Palette.primary} />
                  <Text style={styles.googleButtonText}>{t.welcome.restoringSession}</Text>
                </View>
              ) : isSignedIn && user ? (
                <View style={styles.signedInStack}>
                  <View style={[styles.signedInPill, CardShadow]}>
                    <MaterialCommunityIcons
                      name="check-circle"
                      size={18}
                      color={Palette.success}
                    />
                    <Text style={styles.signedInText} numberOfLines={1}>
                      {format(t.welcome.signedInAs, {
                        name: user.fullName,
                        email: user.email,
                      })}
                    </Text>
                  </View>
                  <Pressable
                    onPress={handleOpenDashboard}
                    accessibilityRole="button"
                    accessibilityLabel={t.welcome.openDashboardA11y}
                    style={({ pressed }) => [
                      styles.primaryCta,
                      CardShadow,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.primaryCtaText}>{t.welcome.openDashboard}</Text>
                    <MaterialCommunityIcons
                      name="arrow-right"
                      size={20}
                      color={Palette.white}
                    />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => void signInWithGoogle()}
                  disabled={isBusy || !supabaseConfig.isConfigured}
                  accessibilityRole="button"
                  accessibilityLabel={t.welcome.continueWithGoogle}
                  style={({ pressed }) => [
                    styles.googleButton,
                    CardShadow,
                    (isBusy || !supabaseConfig.isConfigured) && styles.disabledBtn,
                    pressed && styles.pressed,
                  ]}>
                  {isAuthBusy ? (
                    <ActivityIndicator size="small" color={Palette.primary} />
                  ) : (
                    <View style={styles.googleBadge}>
                      <MaterialCommunityIcons
                        name="google"
                        size={19}
                        color="#DB4437"
                      />
                    </View>
                  )}
                  <Text
                    style={styles.googleButtonText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}>
                    {isAuthBusy ? t.welcome.connectingGoogle : t.welcome.continueWithGoogle}
                  </Text>
                </Pressable>
              )}

              <View style={styles.securityRow}>
                <MaterialCommunityIcons
                  name="lock"
                  size={14}
                  color={Palette.white}
                />
                <Text style={styles.securityText}>{t.welcome.secureAndPrivate}</Text>
              </View>

              {!isSignedIn ? (
                <Pressable
                  onPress={handleOpenDashboard}
                  accessibilityRole="button"
                  accessibilityLabel={t.welcome.continueOfflineA11y}
                  style={({ pressed }) => [styles.demoPill, pressed && styles.pressed]}>
                  <Text style={styles.demoPillText}>
                    {t.welcome.continueOffline}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#DCEBFA',
  },
  backgroundImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  topSkyWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
    backgroundColor: 'rgba(240, 247, 255, 0.55)',
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxxl,
    paddingBottom: Spacing.xl,
    alignItems: 'center',
  },
  innerContainer: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    justifyContent: 'space-between',
    gap: Spacing.lg,
  },
  brandSection: {
    alignItems: 'center',
    paddingTop: Spacing.md,
    gap: Spacing.sm,
  },
  logoShell: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Palette.white,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 4,
  },
  logoImage: {
    width: 92,
    height: 92,
  },
  appName: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    color: '#0D2B5B',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '600',
    color: '#1E3A5F',
    textAlign: 'center',
  },
  middleSpacer: {
    minHeight: 16,
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.warningBorder,
    padding: Spacing.md,
  },
  errorAlertCard: {
    borderColor: Palette.dangerBorder,
  },
  alertText: {
    flex: 1,
    ...Typography.caption,
    color: Palette.warning,
    fontWeight: '600',
    lineHeight: 18,
  },
  bottomSection: {
    alignItems: 'center',
    gap: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  googleButton: {
    width: '100%',
    minHeight: 54,
    backgroundColor: Palette.white,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  googleBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  signedInStack: {
    width: '100%',
    gap: Spacing.sm,
    alignItems: 'center',
  },
  signedInPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    maxWidth: '100%',
  },
  signedInText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600',
    flexShrink: 1,
  },
  primaryCta: {
    width: '100%',
    minHeight: 54,
    backgroundColor: Palette.primary,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  primaryCtaText: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.white,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  securityText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.white,
  },
  demoPill: {
    minHeight: TouchTargets.minHeight - 8,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  demoPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primaryDark,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.86,
  },
});
