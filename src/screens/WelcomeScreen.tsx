import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { DemoBanner } from '@/components/DemoBanner';
import { SupabaseAccountCard } from '@/components/SupabaseAccountCard';
import { CardShadow, MaxContentWidth, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDairy } from '@/context/DairyContext';

interface FeatureItem {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  description: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: 'receipt-text-check-outline',
    title: 'Clear Milk Bill Records',
    description: 'Track daily morning & evening liters, Fat, SNF, Protein, rate, and payment.',
  },
  {
    icon: 'database-lock-outline',
    title: 'Saved Offline on Your Phone',
    description: 'All verified records are stored locally in SQLite so they work without internet.',
  },
  {
    icon: 'cloud-lock-outline',
    title: 'Private Supabase Cloud Account',
    description: 'Sign in with Google to isolate your milk records and receipt photos by user ID.',
  },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const { dashboard } = useDairy();
  const { isSignedIn } = useAuth();

  const handleOpenDashboard = () => {
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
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
                {isSignedIn ? 'Supabase Account Connected' : 'Phase 2 • Supabase Google Sign-In'}
              </Text>
            </View>
            <Text style={styles.appName}>My Dairy</Text>
            <Text style={styles.tagline}>
              Simple milk society bill tracker & dairy ledger for individual farmers.
            </Text>
          </View>

          <SupabaseAccountCard
            compact
            onSignedInAction={handleOpenDashboard}
            signedInActionLabel="Open My Dairy Dashboard"
          />

          <View style={[styles.featuresCard, CardShadow]}>
            <Text style={styles.sectionHeading}>How My Dairy Protects Your Data</Text>
            {FEATURES.map((item) => (
              <View key={item.title} style={styles.featureRow}>
                <View style={styles.featureIconBox}>
                  <MaterialCommunityIcons name={item.icon} size={22} color={Palette.primary} />
                </View>
                <View style={styles.featureText}>
                  <Text style={styles.featureTitle}>{item.title}</Text>
                  <Text style={styles.featureDescription}>{item.description}</Text>
                </View>
              </View>
            ))}
          </View>

          <DemoBanner
            title="Offline Demo Mode Available"
            message={`${dashboard.totalBills} milk bill records are ready in local SQLite storage. You can always explore Demo Mode without signing in.`}
          />

          {!isSignedIn ? (
            <AppButton
              label="Continue in Demo Mode (Offline)"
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
