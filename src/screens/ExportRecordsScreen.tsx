import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState } from '@/components/StateView';
import { CardShadow, Palette, Radii, Spacing } from '@/constants/theme';
import { useDairy } from '@/context/DairyContext';
import { useLanguage } from '@/context/LanguageContext';
import { exportMilkRecordsCsv, type CsvExportResult } from '@/services/csvExport';
import { useRouter } from 'expo-router';

export default function ExportRecordsScreen() {
  const router = useRouter();
  const { t, format } = useLanguage();
  const { records, dashboard } = useDairy();

  const exportFields = [
    t.exportScreen.fields.farmerIdDate,
    t.exportScreen.fields.milkQuantity,
    t.exportScreen.fields.fatSnfProtein,
    t.exportScreen.fields.amount,
  ];

  const [includeDemo, setIncludeDemo] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const exportTargetRecords = useMemo(() => {
    if (includeDemo) {
      return records;
    }
    return records.filter((r) => !r.isDemo);
  }, [records, includeDemo]);

  const localizeCsvResult = (result: CsvExportResult): string => {
    const vars = { fileName: result.fileName, count: result.recordCount };
    switch (result.resultKey) {
      case 'web_downloaded':
        return format(t.exportScreen.results.webDownloaded, vars);
      case 'saved_folder':
        return format(t.exportScreen.results.savedFolder, vars);
      case 'saved_docs':
        return format(t.exportScreen.results.savedDocs, vars);
      case 'shared':
        return format(t.exportScreen.results.shared, vars);
      case 'cancelled':
        return t.exportScreen.results.cancelled;
      default:
        return result.message;
    }
  };

  const handleDownloadCsv = async (mode: 'save_folder' | 'share_csv' = 'save_folder') => {
    setFeedback(null);
    setExporting(true);
    try {
      const result = await exportMilkRecordsCsv(exportTargetRecords, mode);
      const localizedText = localizeCsvResult(result);
      if (result.cancelled) {
        setFeedback({ tone: 'info', text: localizedText });
      } else {
        setFeedback({ tone: 'success', text: localizedText });
      }
    } catch (err) {
      const fallbackErr =
        exportTargetRecords.length === 0
          ? t.exportScreen.results.emptyError
          : t.exportScreen.results.defaultError;
      setFeedback({
        tone: 'error',
        text: err instanceof Error && err.message !== 'There are no milk records to export yet.'
          ? err.message
          : fallbackErr,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      header={
        <AppHeader
          title={t.exportScreen.headerTitle}
          variant="white"
          showBack
        />
      }>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {records.length === 0 ? (
          <EmptyState
            icon="file-delimited-outline"
            title={t.exportScreen.emptyTitle}
            message={t.exportScreen.emptyMessage}
            actionLabel={t.home.scanMilkBill}
            onAction={() => router.replace('/scan-bill')}
          />
        ) : (
          <View style={[styles.card, CardShadow]}>
            {/* Clean CSV Document Illustration matching reference */}
            <View style={styles.illustrationWrap}>
              <View style={styles.docSheet}>
                <View style={styles.docLinesWrap}>
                  <View style={styles.docLineShort} />
                  <View style={styles.docLineLong} />
                  <View style={styles.docLineLong} />
                </View>
                <View style={styles.csvPill}>
                  <Text style={styles.csvPillText}>CSV</Text>
                </View>
              </View>
            </View>

            <Text style={styles.title}>{t.exportScreen.title}</Text>

            <Text style={styles.countBadgeText}>
              {format(t.exportScreen.selectedCount, {
                count: exportTargetRecords.length,
              })}
            </Text>

            {/* Export Field Checklist */}
            <View style={styles.checklistWrap}>
              {exportFields.map((item) => (
                <View key={item} style={styles.checkRow}>
                  <View style={styles.checkCircle}>
                    <MaterialCommunityIcons
                      name="check"
                      size={14}
                      color={Palette.white}
                    />
                  </View>
                  <Text style={styles.checkLabel}>{item}</Text>
                </View>
              ))}
            </View>

            {/* Optional filter when demo bills coexist with real farmer bills */}
            {dashboard.demoCount > 0 && dashboard.localSavedCount > 0 ? (
              <Pressable
                onPress={() => setIncludeDemo((prev) => !prev)}
                accessibilityRole="button"
                style={styles.demoToggleRow}>
                <MaterialCommunityIcons
                  name={
                    includeDemo
                      ? 'checkbox-marked'
                      : 'checkbox-blank-outline'
                  }
                  size={20}
                  color={Palette.primary}
                />
                <Text style={styles.demoToggleText}>
                  {format(t.exportScreen.includeDemoBills, {
                    count: dashboard.demoCount,
                  })}
                </Text>
              </Pressable>
            ) : null}

            {/* Feedback Banner */}
            {feedback ? (
              <View
                style={[
                  styles.feedbackBanner,
                  feedback.tone === 'success' && styles.feedbackSuccess,
                  feedback.tone === 'error' && styles.feedbackError,
                ]}>
                <MaterialCommunityIcons
                  name={
                    feedback.tone === 'success'
                      ? 'check-circle-outline'
                      : feedback.tone === 'error'
                        ? 'alert-circle-outline'
                        : 'information-outline'
                  }
                  size={18}
                  color={
                    feedback.tone === 'success'
                      ? Palette.success
                      : feedback.tone === 'error'
                        ? Palette.danger
                        : Palette.primary
                  }
                />
                <Text
                  style={[
                    styles.feedbackText,
                    {
                      color:
                        feedback.tone === 'success'
                          ? Palette.success
                          : feedback.tone === 'error'
                            ? Palette.danger
                            : Palette.primaryDark,
                    },
                  ]}>
                  {feedback.text}
                </Text>
              </View>
            ) : null}

            {/* Primary Green Download CSV Button */}
            <View style={styles.actionsWrap}>
              <AppButton
                label={exporting ? t.exportScreen.preparingCsv : t.exportScreen.downloadCsv}
                icon="tray-arrow-down"
                variant="success"
                loading={exporting}
                disabled={exportTargetRecords.length === 0}
                onPress={() => void handleDownloadCsv('save_folder')}
              />

              <Pressable
                onPress={() => void handleDownloadCsv('share_csv')}
                disabled={exporting || exportTargetRecords.length === 0}
                accessibilityRole="button"
                style={({ pressed }) => [styles.shareLink, pressed && styles.pressed]}>
                <MaterialCommunityIcons
                  name="share-variant-outline"
                  size={16}
                  color={Palette.primary}
                />
                <Text style={styles.shareLinkText}>{t.exportScreen.shareCsvLink}</Text>
              </Pressable>
            </View>

            <View style={styles.privacyFooter}>
              <MaterialCommunityIcons
                name="lock"
                size={13}
                color={Palette.textMuted}
              />
              <Text style={styles.privacyText}>{t.exportScreen.privacyNote}</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.lg,
  },
  illustrationWrap: {
    width: 112,
    height: 112,
    borderRadius: 28,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docSheet: {
    width: 68,
    height: 80,
    borderRadius: 12,
    backgroundColor: '#DCE8F7',
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  docLinesWrap: {
    width: 44,
    gap: 6,
    marginTop: 14,
  },
  docLineShort: {
    height: 4,
    width: 24,
    borderRadius: 2,
    backgroundColor: '#8FB2DF',
  },
  docLineLong: {
    height: 4,
    width: '100%',
    borderRadius: 2,
    backgroundColor: '#A6C4EA',
  },
  csvPill: {
    position: 'absolute',
    top: 12,
    left: -10,
    backgroundColor: Palette.success,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.sm,
  },
  csvPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.white,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
  },
  countBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
    backgroundColor: Palette.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  checklistWrap: {
    width: '100%',
    maxWidth: 260,
    gap: Spacing.md,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Palette.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: {
    fontSize: 15.5,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  demoToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 4,
  },
  demoToggleText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  feedbackBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryTint,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.primaryTintBorder,
    padding: Spacing.md,
  },
  feedbackSuccess: {
    backgroundColor: Palette.successTint,
    borderColor: Palette.successBorder,
  },
  feedbackError: {
    backgroundColor: Palette.dangerTint,
    borderColor: Palette.dangerBorder,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  actionsWrap: {
    width: '100%',
    gap: Spacing.sm,
    alignItems: 'stretch',
  },
  shareLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  shareLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  privacyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  privacyText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.textMuted,
  },
  pressed: {
    opacity: 0.78,
  },
});
