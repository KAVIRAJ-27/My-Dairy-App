import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { DemoBanner } from '@/components/DemoBanner';
import { SupabaseAccountCard } from '@/components/SupabaseAccountCard';
import {
  CardShadow,
  MaxContentWidth,
  Palette,
  Radii,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';

export default function WelcomeScreen() {
  const router = useRouter();
  const { dashboard } = useDairy();
  const { isSignedIn } = useAuth();
  const { t, format } = useLanguage();

  const handleOpenDashboard = () => {
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.innerContainer}>
          <View style={styles.heroCard}>
            <View style={styles.logoCircle}>
              <MaterialCommunityIcons name="cow" size={44} color={Palette.primary} />
            </View>
            <View style={styles.phasePill}>
              <Text style={styles.phasePillText}>
                {isSignedIn ? t.auth.supabaseAuthenticated : t.welcome.secureAndPrivate}
              </Text>
            </View>
            <Text style={styles.appName}>{t.welcome.appName}</Text>
            <Text style={styles.tagline}>{t.welcome.subtitle.replace('\n', ' ')}</Text>
          </View>

          <SupabaseAccountCard
            compact
            onSignedInAction={handleOpenDashboard}
            signedInActionLabel={t.welcome.openDashboard}
          />

          <View style={[styles.featuresCard, CardShadow]}>
            <Text style={styles.sectionHeading}>{t.profile.aboutModal.title}</Text>
            <View style={styles.featureRow}>
              <View style={styles.featureIconBox}>
                <MaterialCommunityIcons
                  name="receipt-text-check-outline"
                  size={22}
                  color={Palette.primary}
                />
              </View>
              <View style={styles.featureText}>
                <Text style={styles.featureTitle}>{t.home.scanMilkBill}</Text>
                <Text style={styles.featureDescription}>
                  {t.profile.aboutModal.bullet3}
                </Text>
              </View>
            </View>
            <View style={styles.featureRow}>
              <View style={styles.featureIconBox}>
                <MaterialCommunityIcons
                  name="database-lock-outline"
                  size={22}
                  color={Palette.primary}
                />
              </View>
              <View style={styles.featureText}>
                <Text style={styles.featureTitle}>{t.profile.localSqliteStorage}</Text>
                <Text style={styles.featureDescription}>
                  {format(t.profile.storageSummary, { total: dashboard.totalBills })}
                </Text>
              </View>
            </View>
            <View style={styles.featureRow}>
              <View style={styles.featureIconBox}>
                <MaterialCommunityIcons
                  name="cloud-lock-outline"
                  size={22}
                  color={Palette.primary}
                />
              </View>
              <View style={styles.featureText}>
                <Text style={styles.featureTitle}>{t.auth.cloudAccountTitle}</Text>
                <Text style={styles.featureDescription}>
                  {t.profile.aboutModal.bullet2}
                </Text>
              </View>
            </View>
          </View>

          <DemoBanner
            title={t.welcome.secureAndPrivate}
            message={t.review.cloudOfflineMode}
          />

          {!isSignedIn ? (
            <AppButton
              label={t.welcome.continueOffline}
              icon="view-dashboard-outline"
              variant="secondary"
              onPress={handleOpenDashboard}
            />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  scrollContent: {
    flexGrow: 1,
    padding: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerContainer: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: Spacing.lg,
  },
  heroCard: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.xl,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  logoCircle: {
    width: 80,
    height: 80,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  phasePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  phasePillText: {
    ...Typography.caption,
    color: Palette.white,
    fontWeight: '700',
  },
  appName: {
    ...Typography.heroNumber,
    fontSize: 32,
    lineHeight: 38,
    color: Palette.white,
  },
  tagline: {
    ...Typography.body,
    color: 'rgba(255, 255, 255, 0.92)',
    textAlign: 'center',
  },
  featuresCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  sectionHeading: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  featureIconBox: {
    width: 42,
    height: 42,
    borderRadius: Radii.md,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
  },
  featureDescription: {
    ...Typography.caption,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
});
