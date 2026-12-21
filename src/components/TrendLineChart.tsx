import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

export interface ChartSeries {
  label: string;
  color: string;
  data: number[];
  fillArea?: boolean;
}

interface TrendLineChartProps {
  labels: string[];
  series: ChartSeries[];
  height?: number;
  yAxisFormatter?: (value: number) => string;
  valueFormatter?: (value: number) => string;
  fixedRange?: { min: number; max: number };
}

export function TrendLineChart({
  labels,
  series,
  height = 148,
  yAxisFormatter = (val) => String(Math.round(val)),
  valueFormatter = (val) => val.toFixed(1),
  fixedRange,
}: TrendLineChartProps) {
  const [plotWidth, setPlotWidth] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const { palette } = useTheme();

  const count = labels.length;
  const horizontalPad = 14;
  const verticalPad = 14;
  const plotHeight = height;

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (fixedRange) {
      const span = Math.max(fixedRange.max - fixedRange.min, 1);
      return {
        minVal: fixedRange.min,
        maxVal: fixedRange.max,
        yTicks: [
          fixedRange.max,
          fixedRange.min + span * 0.66,
          fixedRange.min + span * 0.33,
          fixedRange.min,
        ],
      };
    }

    const allValues = series.flatMap((s) => s.data).filter((v) => Number.isFinite(v));
    if (allValues.length === 0) {
      return { minVal: 0, maxVal: 100, yTicks: [100, 66, 33, 0] };
    }
    const rawMin = Math.min(...allValues);
    const rawMax = Math.max(...allValues);
    const pad = rawMax === rawMin ? Math.max(rawMax * 0.2, 5) : (rawMax - rawMin) * 0.18;
    const minOut = Math.max(0, rawMin - pad);
    const maxOut = rawMax + pad;
    const span = Math.max(maxOut - minOut, 1);

    return {
      minVal: minOut,
      maxVal: maxOut,
      yTicks: [maxOut, minOut + span * 0.66, minOut + span * 0.33, minOut],
    };
  }, [series, fixedRange]);

  const computeCoords = (data: number[]) => {
    if (plotWidth <= 0 || count === 0) {
      return [];
    }
    const usableW = Math.max(plotWidth - horizontalPad * 2, 1);
    const usableH = Math.max(plotHeight - verticalPad * 2, 1);
    const range = Math.max(maxVal - minVal, 0.0001);

    return data.slice(0, count).map((val, idx) => {
      const x =
        count === 1
          ? horizontalPad + usableW / 2
          : horizontalPad + (idx / (count - 1)) * usableW;
      const clampedRatio = Math.min(1, Math.max(0, (val - minVal) / range));
      const y = verticalPad + (1 - clampedRatio) * usableH;
      return { x, y, val, idx };
    });
  };

  if (count === 0) {
    return null;
  }

  return (
    <View style={styles.wrapper}>
      {selectedIdx !== null && selectedIdx < count ? (
        <View
          style={[
            styles.tooltipPill,
            {
              backgroundColor: palette.primaryTint,
              borderColor: palette.primaryTintBorder,
            },
          ]}>
          <Text style={[styles.tooltipLabel, { color: palette.primaryDark }]}>
            {labels[selectedIdx]}:
          </Text>
          {series.map((s) => (
            <View key={s.label} style={styles.tooltipMetric}>
              <View style={[styles.tooltipDot, { backgroundColor: s.color }]} />
              <Text style={[styles.tooltipText, { color: palette.textPrimary }]}>
                {s.label} {valueFormatter(s.data[selectedIdx] ?? 0)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.chartBody}>
        <View style={[styles.yAxisCol, { height: plotHeight }]}>
          {yTicks.map((tick, idx) => (
            <Text key={idx} style={[styles.axisText, { color: palette.textMuted }]}>
              {yAxisFormatter(tick)}
            </Text>
          ))}
        </View>

        <View
          style={[styles.plotArea, { height: plotHeight }]}
          onLayout={(event) => {
            const nextW = event.nativeEvent.layout.width;
            if (Math.abs(nextW - plotWidth) > 1) {
              setPlotWidth(nextW);
            }
          }}>
          {/* Horizontal grid lines */}
          {[0, 0.33, 0.66, 1].map((ratio, idx) => (
            <View
              key={idx}
              style={[
                styles.gridLine,
                {
                  top: verticalPad + ratio * (plotHeight - verticalPad * 2),
                  backgroundColor: palette.border,
                },
              ]}
            />
          ))}

          {/* Series area fill pillars + connecting line segments + dots */}
          {series.map((s) => {
            const coords = computeCoords(s.data);
            return (
              <React.Fragment key={s.label}>
                {s.fillArea
                  ? coords.map((pt, i) => {
                      if (i === coords.length - 1) return null;
                      const next = coords[i + 1];
                      const steps = 6;
                      return Array.from({ length: steps }).map((_, stepIdx) => {
                        const t = (stepIdx + 0.5) / steps;
                        const ix = pt.x + (next.x - pt.x) * t;
                        const iy = pt.y + (next.y - pt.y) * t;
                        const sliceW = Math.max((next.x - pt.x) / steps + 1, 2);
                        const sliceH = Math.max(plotHeight - verticalPad - iy, 0);
                        return (
                          <View
                            key={`${s.label}-fill-${i}-${stepIdx}`}
                            pointerEvents="none"
                            style={{
                              position: 'absolute',
                              left: ix - sliceW / 2,
                              top: iy,
                              width: sliceW,
                              height: sliceH,
                              backgroundColor: 'rgba(23, 105, 196, 0.11)',
                            }}
                          />
                        );
                      });
                    })
                  : null}

                {coords.map((pt, i) => {
                  if (i === coords.length - 1) return null;
                  const next = coords[i + 1];
                  const dx = next.x - pt.x;
                  const dy = next.y - pt.y;
                  const length = Math.hypot(dx, dy);
                  const angle = Math.atan2(dy, dx);
                  const mx = (pt.x + next.x) / 2;
                  const my = (pt.y + next.y) / 2;
                  const thickness = 2.5;

                  return (
                    <View
                      key={`${s.label}-seg-${i}`}
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        left: mx - length / 2,
                        top: my - thickness / 2,
                        width: length,
                        height: thickness,
                        backgroundColor: s.color,
                        borderRadius: 2,
                        transform: [{ rotate: `${angle}rad` }],
                      }}
                    />
                  );
                })}

                {coords.map((pt) => {
                  const isActive = selectedIdx === pt.idx;
                  const size = isActive ? 11 : 8;
                  return (
                    <Pressable
                      key={`${s.label}-dot-${pt.idx}`}
                      onPress={() =>
                        setSelectedIdx((prev) => (prev === pt.idx ? null : pt.idx))
                      }
                      hitSlop={10}
                      style={{
                        position: 'absolute',
                        left: pt.x - size / 2,
                        top: pt.y - size / 2,
                        width: size,
                        height: size,
                        borderRadius: size / 2,
                        backgroundColor: isActive ? s.color : palette.surface,
                        borderWidth: 2.2,
                        borderColor: s.color,
                      }}
                    />
                  );
                })}
              </React.Fragment>
            );
          })}
        </View>
      </View>

      <View style={styles.xAxisRow}>
        <View style={styles.yAxisSpacer} />
        <View style={styles.xLabelsWrap}>
          {labels.map((label, idx) => (
            <Text
              key={`${label}-${idx}`}
              style={[
                styles.xAxisLabel,
                { color: palette.textMuted },
                selectedIdx === idx && { color: palette.primaryDark, fontWeight: '700' },
              ]}
              numberOfLines={1}>
              {label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  tooltipPill: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    alignSelf: 'flex-start',
  },
  tooltipLabel: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  tooltipMetric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tooltipDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  tooltipText: {
    ...Typography.caption,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  chartBody: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  yAxisCol: {
    width: 44,
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingRight: 6,
    alignItems: 'flex-end',
  },
  yAxisSpacer: {
    width: 44,
  },
  axisText: {
    fontSize: 11,
    color: Palette.textMuted,
    fontWeight: '500',
  },
  plotArea: {
    flex: 1,
    position: 'relative',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#EDF2F9',
  },
  xAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  xLabelsWrap: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  xAxisLabel: {
    fontSize: 11,
    color: Palette.textMuted,
    fontWeight: '500',
    textAlign: 'center',
  },
  xAxisLabelActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
});
