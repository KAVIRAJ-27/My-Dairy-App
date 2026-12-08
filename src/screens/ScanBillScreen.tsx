import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { DemoBanner } from '@/components/DemoBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { CardShadow, Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';

const SCAN_TIPS = [
  'Place the milk society printed slip on a flat, well-lit surface.',
  'Make sure Date, Shift, Liters, Fat %, SNF %, Rate, and Total are visible.',
  'Keep the slip steady inside the frame before capturing.',
];

export default function ScanBillScreen() {
  const router = useRouter();
  const { records } = useDairy();

  const firstDemoId = records.find((item) => item.isDemo)?.id ?? records[0]?.id;

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title="Scan Milk Bill"
          subtitle="Camera & OCR Preview"
          showBack
        />
      }>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <DemoBanner
          tone="warning"
          title="OCR Scanner Coming in Phase 3"
          message="This screen defines the camera scan layout. Real camera capture and OCR text extraction are not simulated here and will be integrated in Phase 3."
        />

        <View style={[styles.viewfinderCard, CardShadow]}>
          <View style={styles.viewfinderFrame}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />

            <View style={styles.viewfinderCenter}>
              <View style={styles.cameraIconCircle}>
                <MaterialCommunityIcons
                  name="camera-enhance-outline"
                  size={36}
                  color={Palette.primary}
                />
              </View>
              <Text style={styles.frameTitle}>Bill Receipt Frame</Text>
              <Text style={styles.frameSubtitle}>
                Phase 3 will capture the milk society bill photo, extract quantity, Fat, SNF,
                Protein, rate, and payment amount, and upload to Supabase Storage.
              </Text>
            </View>
          </View>

          <View style={styles.fieldsPreviewRow}>
            {['Liters', 'Fat %', 'SNF %', 'Protein %', 'Rate', 'Total ₹'].map((field) => (
              <View key={field} style={styles.fieldChip}>
                <Text style={styles.fieldChipText}>{field}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.actionsCard}>
          <Text style={styles.actionsTitle}>Available in Phase 1</Text>
          <AppButton
            label="Enter Bill Details Manually"
            icon="pencil-plus-outline"
            onPress={() =>
              router.push({ pathname: '/review-bill', params: { mode: 'new' } })
            }
          />
          {firstDemoId ? (
            <AppButton
              label="Preview Sample Bill in Review"
              icon="file-document-outline"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/review-bill', params: { id: firstDemoId } })
              }
            />
          ) : null}
        </View>

        <View style={[styles.tipsCard, CardShadow]}>
          <Text style={styles.tipsTitle}>Preparation Tips for Clear Bills</Text>
          {SCAN_TIPS.map((tip, index) => (
            <View key={tip} style={styles.tipRow}>
              <View style={styles.tipIndex}>
                <Text style={styles.tipIndexText}>{index + 1}</Text>
              </View>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const CORNER_SIZE = 22;
const CORNER_THICKNESS = 3;

const styles = StyleSheet.create({
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  viewfinderCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  viewfinderFrame: {
    minHeight: 240,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Palette.primaryTintBorder,
    padding: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: Palette.primary,
  },
  topLeft: {
    top: 12,
    left: 12,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 6,
  },
  topRight: {
    top: 12,
    right: 12,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 6,
  },
  bottomLeft: {
    bottom: 12,
    left: 12,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 6,
  },
  bottomRight: {
    bottom: 12,
    right: 12,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 6,
  },
  viewfinderCenter: {
    alignItems: 'center',
    gap: Spacing.sm,
    maxWidth: 300,
  },
  cameraIconCircle: {
    width: 68,
    height: 68,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  frameSubtitle: {
    ...Typography.caption,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  fieldsPreviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    justifyContent: 'center',
  },
  fieldChip: {
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  fieldChipText: {
    ...Typography.caption,
    color: Palette.primaryDark,
    fontWeight: '700',
  },
  actionsCard: {
    gap: Spacing.sm,
  },
  actionsTitle: {
    ...Typography.label,
    color: Palette.textSecondary,
    marginBottom: 2,
  },
  tipsCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  tipsTitle: {
    ...Typography.cardTitle,
    color: Palette.textPrimary,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  tipIndex: {
    width: 24,
    height: 24,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipIndexText: {
    ...Typography.caption,
    color: Palette.primary,
    fontWeight: '700',
  },
  tipText: {
    flex: 1,
    ...Typography.body,
    fontSize: 14,
    color: Palette.textSecondary,
  },
});
