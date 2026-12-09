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

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const monthNames = [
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

export function formatCompactDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const [, month, day] = parts;
  const monthNames = [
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
