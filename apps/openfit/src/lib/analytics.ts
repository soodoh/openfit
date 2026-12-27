import type {
	DashboardAnalytics,
	MuscleGroupDistributionItem,
	PersonalRecordItem,
	PersonalRecordMetric,
	WeeklyVolumeBucket,
} from "@/lib/api-types";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	type RecordHolder,
	setVolumeInUnit,
	type WeightUnitName,
} from "@/lib/personal-records";

const WEEK_COUNT = 8;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_MUSCLE_GROUPS = 8;
const MAX_PERSONAL_RECORDS = 10;

const SHORT_MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
] as const;

export type AnalyticsExerciseMetadata = {
	name: string;
	primaryMuscles: Array<{
		id: string;
		name: string;
	}>;
};

export type DashboardAnalyticsOptions = {
	unit?: WeightUnitName;
	exercises?: ReadonlyMap<string, AnalyticsExerciseMetadata>;
	now?: Date;
};

function getMondayUtc(date: Date): Date {
	const utcDay = date.getUTCDay();
	const daysSinceMonday = (utcDay + 6) % 7;
	return new Date(
		Date.UTC(
			date.getUTCFullYear(),
			date.getUTCMonth(),
			date.getUTCDate() - daysSinceMonday,
		),
	);
}

function formatIsoDateUtc(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function formatShortMonthDayUtc(date: Date): string {
	return `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

function roundToTenth(value: number): number {
	return Math.round(value * 10) / 10;
}

function toMetric(holder: RecordHolder): PersonalRecordMetric {
	return {
		value: holder.value,
		date: holder.sessionStartTime.toISOString(),
		sessionId: holder.sessionId,
	};
}

function latestRecordTime(record: PersonalRecordItem): number {
	if (record.loadType === "assisted") {
		return Date.parse(record.leastAssistance.date);
	}
	return Math.max(
		Date.parse(record.heaviestWeight.date),
		Date.parse(record.estimated1RM.date),
		Date.parse(record.setVolume.date),
	);
}

/** Orders records of the same date. Assisted exercises have no estimate, so they come last. */
function estimateRank(record: PersonalRecordItem): number {
	return record.loadType === "assisted" ? 0 : record.estimated1RM.value;
}

export function computeDashboardAnalytics(
	rows: readonly PerformanceSetRow[],
	options: DashboardAnalyticsOptions = {},
): DashboardAnalytics {
	const unit: WeightUnitName = options.unit ?? "lb";
	const exercises = options.exercises;
	const now = options.now ?? new Date();

	const currentWeekMonday = getMondayUtc(now);
	const weeklyVolume: WeeklyVolumeBucket[] = [];
	const weekMap = new Map<string, WeeklyVolumeBucket>();
	const weekSessionIds = new Map<string, Set<string>>();

	for (let offset = WEEK_COUNT - 1; offset >= 0; offset -= 1) {
		const weekMonday = new Date(
			Date.UTC(
				currentWeekMonday.getUTCFullYear(),
				currentWeekMonday.getUTCMonth(),
				currentWeekMonday.getUTCDate() - offset * 7,
			),
		);
		const weekStart = formatIsoDateUtc(weekMonday);
		const bucket: WeeklyVolumeBucket = {
			weekStart,
			label: formatShortMonthDayUtc(weekMonday),
			sessions: 0,
			sets: 0,
			volume: 0,
		};
		weeklyVolume.push(bucket);
		weekMap.set(weekStart, bucket);
		weekSessionIds.set(weekStart, new Set());
	}

	const ledger = buildPersonalRecordLedger(rows, unit);
	const thirtyDaysCutoff = now.getTime() - THIRTY_DAYS_MS;
	let totalVolume30dRaw = 0;

	const exerciseIds = new Set<string>();
	const muscleCounts = new Map<
		string,
		{ muscleGroupId: string; name: string; sets: number }
	>();

	for (const row of rows) {
		exerciseIds.add(row.exerciseId);

		const sessionDate = row.sessionStartTime;
		const weekKey = formatIsoDateUtc(getMondayUtc(sessionDate));
		const weekBucket = weekMap.get(weekKey);
		const setVolume = setVolumeInUnit(row, unit);

		if (weekBucket) {
			const seenSessions = weekSessionIds.get(weekKey);
			if (seenSessions && !seenSessions.has(row.sessionId)) {
				seenSessions.add(row.sessionId);
				weekBucket.sessions += 1;
			}
			weekBucket.sets += 1;
			weekBucket.volume += setVolume;
		}

		if (sessionDate.getTime() >= thirtyDaysCutoff) {
			totalVolume30dRaw += setVolume;
			const seenMuscleIds = new Set<string>();
			for (const muscleGroup of exercises?.get(row.exerciseId)
				?.primaryMuscles ?? []) {
				if (seenMuscleIds.has(muscleGroup.id)) {
					continue;
				}
				seenMuscleIds.add(muscleGroup.id);
				const existing = muscleCounts.get(muscleGroup.id);
				if (existing) {
					existing.sets += 1;
				} else {
					muscleCounts.set(muscleGroup.id, {
						muscleGroupId: muscleGroup.id,
						name: muscleGroup.name,
						sets: 1,
					});
				}
			}
		}
	}

	for (const bucket of weeklyVolume) {
		bucket.volume = roundToTenth(bucket.volume);
	}

	const totalMuscleSets = Array.from(muscleCounts.values()).reduce(
		(sum, item) => sum + item.sets,
		0,
	);
	const muscleGroupDistribution: MuscleGroupDistributionItem[] = Array.from(
		muscleCounts.values(),
	)
		.sort((a, b) => {
			if (b.sets !== a.sets) {
				return b.sets - a.sets;
			}
			return a.name.localeCompare(b.name);
		})
		.slice(0, MAX_MUSCLE_GROUPS)
		.map((item) => ({
			muscleGroupId: item.muscleGroupId,
			name: item.name,
			sets: item.sets,
			percentage: Math.round((item.sets / totalMuscleSets) * 100),
		}));

	const personalRecords: PersonalRecordItem[] = [];
	for (const exerciseId of exerciseIds) {
		const records = ledger.records(exerciseId);
		const exercise = {
			exerciseId,
			exerciseName: exercises?.get(exerciseId)?.name ?? "Unknown Exercise",
			unit,
		};
		if (records.loadType === "assisted") {
			if (records.leastAssistance) {
				personalRecords.push({
					...exercise,
					loadType: records.loadType,
					leastAssistance: {
						...toMetric(records.leastAssistance),
						reps: records.leastAssistance.reps,
					},
				});
			}
			continue;
		}
		if (
			!records.heaviestWeight ||
			!records.estimated1RM ||
			!records.setVolume
		) {
			continue;
		}
		personalRecords.push({
			...exercise,
			loadType: records.loadType,
			heaviestWeight: toMetric(records.heaviestWeight),
			estimated1RM: toMetric(records.estimated1RM),
			setVolume: toMetric(records.setVolume),
		});
	}

	personalRecords.sort((a, b) => {
		const dateDiff = latestRecordTime(b) - latestRecordTime(a);
		if (dateDiff !== 0) {
			return dateDiff;
		}
		const estimateDiff = estimateRank(b) - estimateRank(a);
		if (estimateDiff !== 0) {
			return estimateDiff;
		}
		const nameDiff = a.exerciseName.localeCompare(b.exerciseName);
		if (nameDiff !== 0) {
			return nameDiff;
		}
		return a.exerciseId < b.exerciseId
			? -1
			: a.exerciseId > b.exerciseId
				? 1
				: 0;
	});

	return {
		weeklyVolume,
		muscleGroupDistribution,
		personalRecords: personalRecords.slice(0, MAX_PERSONAL_RECORDS),
		sessionPrCounts: ledger.personalRecordCounts,
		primaryWeightUnit: unit,
		totalVolume30d: roundToTenth(totalVolume30dRaw),
	};
}
