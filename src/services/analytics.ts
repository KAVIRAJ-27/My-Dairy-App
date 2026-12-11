import type {
  AnalyticsSummary,
  DailyMetricPoint,
  DashboardSummary,
  MilkBillRecord,
  MilkShift,
  MilkType,
  MilkTypeBreakdown,
  ShiftBreakdown,
} from '@/types/dairy';

export function formatCurrency(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatLiters(liters: number): string {
  const safe = Number.isFinite(liters) ? liters : 0;
  return `${safe.toFixed(1)} L`;
}

export function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
}

export function formatShortDate(
  isoDate: string,
  monthNamesOverride?: readonly string[]
): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const monthNames = monthNamesOverride ?? [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthIdx = Number(month) - 1;
  const monthLabel = monthNames[monthIdx] ?? month;
  return `${Number(day)} ${monthLabel} ${year}`;
}

export function formatCompactDate(
  isoDate: string,
  monthNamesOverride?: readonly string[]
): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [, month, day] = parts;
  const monthNames = monthNamesOverride ?? [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthIdx = Number(month) - 1;
  const monthLabel = monthNames[monthIdx] ?? month;
  return `${Number(day)} ${monthLabel}`;
}

export function computeDashboardSummary(records: MilkBillRecord[]): DashboardSummary {
  if (records.length === 0) {
    return {
      totalLiters: 0,
      totalEarnings: 0,
      averageRate: 0,
      averageFat: 0,
      averageSnf: 0,
      totalBills: 0,
      localSavedCount: 0,
      demoCount: 0,
      pendingSyncCount: 0,
      failedSyncCount: 0,
      syncedCount: 0,
      latestRecord: null,
    };
  }

  let totalLiters = 0;
  let totalEarnings = 0;
  let fatWeighted = 0;
  let snfWeighted = 0;
  let localSavedCount = 0;
  let demoCount = 0;
  let pendingSyncCount = 0;
  let failedSyncCount = 0;
  let syncedCount = 0;

  for (const record of records) {
    totalLiters += record.quantityLiters;
    totalEarnings += record.totalAmount;
    fatWeighted += record.fatPercent * record.quantityLiters;
    snfWeighted += record.snfPercent * record.quantityLiters;

    if (record.isDemo) {
      demoCount += 1;
    } else {
      localSavedCount += 1;
      if (record.syncStatus === 'synced') {
        syncedCount += 1;
      } else if (record.syncStatus === 'failed') {
        failedSyncCount += 1;
      } else if (record.syncStatus === 'pending' || record.syncStatus === 'syncing') {
        pendingSyncCount += 1;
      }
    }
  }

  const safeLiters = totalLiters > 0 ? totalLiters : 1;

  return {
    totalLiters,
    totalEarnings,
    averageRate: totalLiters > 0 ? totalEarnings / totalLiters : 0,
    averageFat: totalLiters > 0 ? fatWeighted / safeLiters : 0,
    averageSnf: totalLiters > 0 ? snfWeighted / safeLiters : 0,
    totalBills: records.length,
    localSavedCount,
    demoCount,
    pendingSyncCount,
    failedSyncCount,
    syncedCount,
    latestRecord: records[0] ?? null,
  };
}

export function computeAnalyticsSummary(records: MilkBillRecord[]): AnalyticsSummary {
  if (records.length === 0) {
    return {
      totalLiters: 0,
      totalEarnings: 0,
      averageFat: 0,
      averageSnf: 0,
      averageProtein: null,
      averageRate: 0,
      highestPayment: 0,
      shiftBreakdown: [],
      milkTypeBreakdown: [],
      dailySeries: [],
    };
  }

  let totalLiters = 0;
  let totalEarnings = 0;
  let fatSum = 0;
  let snfSum = 0;
  let proteinSum = 0;
  let proteinCount = 0;
  let highestPayment = 0;

  const shiftMap = new Map<MilkShift, { count: number; liters: number; earnings: number; fatSum: number }>();
  const typeMap = new Map<MilkType, { count: number; liters: number; earnings: number }>();
  const dailyMap = new Map<string, { liters: number; earnings: number; fatSum: number; count: number }>();

  for (const r of records) {
    totalLiters += r.quantityLiters;
    totalEarnings += r.totalAmount;
    fatSum += r.fatPercent;
    snfSum += r.snfPercent;
    if (r.proteinPercent !== null) {
      proteinSum += r.proteinPercent;
      proteinCount += 1;
    }
    if (r.totalAmount > highestPayment) {
      highestPayment = r.totalAmount;
    }

    const shiftEntry = shiftMap.get(r.shift) ?? { count: 0, liters: 0, earnings: 0, fatSum: 0 };
    shiftEntry.count += 1;
    shiftEntry.liters += r.quantityLiters;
    shiftEntry.earnings += r.totalAmount;
    shiftEntry.fatSum += r.fatPercent;
    shiftMap.set(r.shift, shiftEntry);

    const typeEntry = typeMap.get(r.milkType) ?? { count: 0, liters: 0, earnings: 0 };
    typeEntry.count += 1;
    typeEntry.liters += r.quantityLiters;
    typeEntry.earnings += r.totalAmount;
    typeMap.set(r.milkType, typeEntry);

    const dayEntry = dailyMap.get(r.collectionDate) ?? { liters: 0, earnings: 0, fatSum: 0, count: 0 };
    dayEntry.liters += r.quantityLiters;
    dayEntry.earnings += r.totalAmount;
    dayEntry.fatSum += r.fatPercent;
    dayEntry.count += 1;
    dailyMap.set(r.collectionDate, dayEntry);
  }

  const shiftOrder: MilkShift[] = ['Morning', 'Evening'];
  const shiftBreakdown: ShiftBreakdown[] = shiftOrder
    .filter((shift) => shiftMap.has(shift))
    .map((shift) => {
      const entry = shiftMap.get(shift)!;
      return {
        shift,
        billCount: entry.count,
        totalLiters: entry.liters,
        totalEarnings: entry.earnings,
        averageFat: entry.fatSum / entry.count,
      };
    });

  const typeOrder: MilkType[] = ['Buffalo', 'Cow', 'Mixed'];
  const milkTypeBreakdown: MilkTypeBreakdown[] = typeOrder
    .filter((type) => typeMap.has(type))
    .map((milkType) => {
      const entry = typeMap.get(milkType)!;
      return {
        milkType,
        billCount: entry.count,
        totalLiters: entry.liters,
        totalEarnings: entry.earnings,
      };
    });

  const dailySeries: DailyMetricPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([date, entry]) => ({
      date,
      shortLabel: formatCompactDate(date),
      liters: entry.liters,
      earnings: entry.earnings,
      avgFat: entry.fatSum / entry.count,
    }));

  return {
    totalLiters,
    totalEarnings,
    averageFat: fatSum / records.length,
    averageSnf: snfSum / records.length,
    averageProtein: proteinCount > 0 ? proteinSum / proteinCount : null,
    averageRate: totalLiters > 0 ? totalEarnings / totalLiters : 0,
    highestPayment,
    shiftBreakdown,
    milkTypeBreakdown,
    dailySeries,
  };
}

export type AnalyticsPeriod = 'this_month' | 'last_3_months' | 'this_year';

export interface TodaySummaryMetrics {
  dateIso: string;
  totalLiters: number;
  totalEarnings: number;
  billCount: number;
}

export interface MonthlyHeroSummary {
  yearMonth: string;
  monthLabel: string;
  totalLiters: number;
  totalEarnings: number;
  billCount: number;
  growthPercent: number | null;
}

export interface AnalyticsChartSeries {
  labels: string[];
  earningsSeries: number[];
  fatSeries: number[];
  snfSeries: number[];
  litersSeries: number[];
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMonthYearLabel(
  yearMonth: string,
  monthNamesOverride?: readonly string[]
): string {
  const [year, month] = yearMonth.split('-');
  const idx = Number(month) - 1;
  const monthNames = monthNamesOverride ?? MONTH_SHORT_NAMES;
  const monthName = monthNames[idx] ?? month ?? '';
  return `${monthName} ${year ?? ''}`.trim();
}

export function formatCompactMonthLabel(
  yearMonth: string,
  monthNamesOverride?: readonly string[]
): string {
  const [, month] = yearMonth.split('-');
  const idx = Number(month) - 1;
  const monthNames = monthNamesOverride ?? MONTH_SHORT_NAMES;
  return monthNames[idx] ?? month ?? yearMonth;
}

export function computeTodayMetrics(
  records: MilkBillRecord[],
  targetDateIso?: string
): TodaySummaryMetrics {
  const dateIso = targetDateIso ?? getTodayIsoDate();
  const matching = records.filter((r) => r.collectionDate === dateIso);
  let totalLiters = 0;
  let totalEarnings = 0;
  for (const r of matching) {
    totalLiters += r.quantityLiters;
    totalEarnings += r.totalAmount;
  }
  return {
    dateIso,
    totalLiters,
    totalEarnings,
    billCount: matching.length,
  };
}

function getPreviousYearMonth(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return yearMonth;
  }
  if (month <= 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function computeMonthlyHeroSummary(
  records: MilkBillRecord[],
  referenceDateIso?: string,
  monthNamesOverride?: readonly string[]
): MonthlyHeroSummary {
  const todayIso = referenceDateIso ?? getTodayIsoDate();
  const activeMonth =
    records.some((r) => r.collectionDate.startsWith(todayIso.slice(0, 7)))
      ? todayIso.slice(0, 7)
      : (records[0]?.collectionDate.slice(0, 7) ?? todayIso.slice(0, 7));

  const monthRecords = records.filter((r) =>
    r.collectionDate.startsWith(activeMonth)
  );
  let totalLiters = 0;
  let totalEarnings = 0;
  for (const r of monthRecords) {
    totalLiters += r.quantityLiters;
    totalEarnings += r.totalAmount;
  }

  const prevMonth = getPreviousYearMonth(activeMonth);
  const prevMonthRecords = records.filter((r) =>
    r.collectionDate.startsWith(prevMonth)
  );
  const prevEarnings = prevMonthRecords.reduce(
    (sum, item) => sum + item.totalAmount,
    0
  );

  const growthPercent =
    prevEarnings > 0
      ? Math.round(((totalEarnings - prevEarnings) / prevEarnings) * 100)
      : null;

  return {
    yearMonth: activeMonth,
    monthLabel: formatMonthYearLabel(activeMonth, monthNamesOverride),
    totalLiters,
    totalEarnings,
    billCount: monthRecords.length,
    growthPercent,
  };
}

export function filterRecordsByPeriod(
  records: MilkBillRecord[],
  period: AnalyticsPeriod,
  referenceDateIso?: string
): MilkBillRecord[] {
  if (records.length === 0) {
    return [];
  }

  // Anchor to the current calendar month when records exist there,
  // or fall back cleanly to the latest recorded month so demo/historical data works seamlessly.
  const todayIso = referenceDateIso ?? getTodayIsoDate();
  const latestRecordDate = records
    .map((r) => r.collectionDate)
    .sort((a, b) => b.localeCompare(a))[0];

  const anchorIso =
    records.some((r) => r.collectionDate.slice(0, 7) === todayIso.slice(0, 7))
      ? todayIso
      : (latestRecordDate ?? todayIso);

  const [anchorYear, anchorMonth] = anchorIso.split('-').map(Number);

  if (period === 'this_month') {
    const ym = anchorIso.slice(0, 7);
    return records.filter((r) => r.collectionDate.startsWith(ym));
  }

  if (period === 'last_3_months') {
    const cutoffMonths = new Set<string>();
    let y = anchorYear;
    let m = anchorMonth;
    for (let i = 0; i < 3; i += 1) {
      cutoffMonths.add(`${y}-${String(m).padStart(2, '0')}`);
      m -= 1;
      if (m <= 0) {
        m = 12;
        y -= 1;
      }
    }
    return records.filter((r) => cutoffMonths.has(r.collectionDate.slice(0, 7)));
  }

  const targetYear = String(anchorYear);
  return records.filter((r) => r.collectionDate.startsWith(targetYear));
}

export function buildAnalyticsChartSeries(
  records: MilkBillRecord[],
  period: AnalyticsPeriod,
  monthNamesOverride?: readonly string[]
): AnalyticsChartSeries {
  if (records.length === 0) {
    return {
      labels: [],
      earningsSeries: [],
      fatSeries: [],
      snfSeries: [],
      litersSeries: [],
    };
  }

  if (period === 'this_month') {
    const byDate = new Map<
      string,
      { earnings: number; liters: number; fatSum: number; snfSum: number; count: number }
    >();
    for (const r of records) {
      const curr = byDate.get(r.collectionDate) ?? {
        earnings: 0,
        liters: 0,
        fatSum: 0,
        snfSum: 0,
        count: 0,
      };
      curr.earnings += r.totalAmount;
      curr.liters += r.quantityLiters;
      curr.fatSum += r.fatPercent;
      curr.snfSum += r.snfPercent;
      curr.count += 1;
      byDate.set(r.collectionDate, curr);
    }

    const sorted = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8);

    return {
      labels: sorted.map(([date]) => formatCompactDate(date, monthNamesOverride)),
      earningsSeries: sorted.map(([, v]) => v.earnings),
      litersSeries: sorted.map(([, v]) => v.liters),
      fatSeries: sorted.map(([, v]) => Number((v.fatSum / v.count).toFixed(2))),
      snfSeries: sorted.map(([, v]) => Number((v.snfSum / v.count).toFixed(2))),
    };
  }

  const byMonth = new Map<
    string,
    { earnings: number; liters: number; fatSum: number; snfSum: number; count: number }
  >();
  for (const r of records) {
    const ym = r.collectionDate.slice(0, 7);
    const curr = byMonth.get(ym) ?? {
      earnings: 0,
      liters: 0,
      fatSum: 0,
      snfSum: 0,
      count: 0,
    };
    curr.earnings += r.totalAmount;
    curr.liters += r.quantityLiters;
    curr.fatSum += r.fatPercent;
    curr.snfSum += r.snfPercent;
    curr.count += 1;
    byMonth.set(ym, curr);
  }

  const sorted = Array.from(byMonth.entries()).sort(([a], [b]) => a.localeCompare(b));
  return {
    labels: sorted.map(([ym]) => formatCompactMonthLabel(ym, monthNamesOverride)),
    earningsSeries: sorted.map(([, v]) => v.earnings),
    litersSeries: sorted.map(([, v]) => v.liters),
    fatSeries: sorted.map(([, v]) => Number((v.fatSum / v.count).toFixed(2))),
    snfSeries: sorted.map(([, v]) => Number((v.snfSum / v.count).toFixed(2))),
  };
}
