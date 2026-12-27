import type {
	DashboardAnalytics,
	MuscleGroupDistributionItem,
	PersonalRecordItem,
	PersonalRecordMetric,
	SetWeightRecordMetric,
	WeeklyVolumeBucket,
} from "@/lib/api-types";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	type ExerciseRecords,
	type RecordHolder,
	type SetWeightRecordHolder,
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

function toSetWeightMetric(
	holder: SetWeightRecordHolder,
): SetWeightRecordMetric {
	return { ...toMetric(holder), reps: holder.reps };
}

/** Lists an exercise's records, or null when it has none. */
function toPersonalRecordItem(
	exercise: Pick<PersonalRecordItem, "exerciseId" | "exerciseName" | "unit">,
	records: ExerciseRecords,
): PersonalRecordItem | null {
	const { loadType } = records;
	switch (loadType) {
		case "external": {
			const { heaviestWeight, estimated1RM, setVolume } = records;
			// One qualifying set gives all three.
			if (!heaviestWeight || !estimated1RM || !setVolume) {
				return null;
			}
			return {
				...exercise,
				loadType,
				heaviestWeight: toMetric(heaviestWeight),
				estimated1RM: toMetric(estimated1RM),
				setVolume: toMetric(setVolume),
			};
		}
		case "assisted": {
			const { leastAssistance } = records;
			return (
				leastAssistance && {
					...exercise,
					loadType,
					leastAssistance: toSetWeightMetric(leastAssistance),
				}
			);
		}
		case "bodyweight": {
			const { heaviestAddedWeight, mostReps } = records;
			if (!heaviestAddedWeight && !mostReps) {
				return null;
			}
			return {
				...exercise,
				loadType,
				heaviestAddedWeight:
					heaviestAddedWeight && toSetWeightMetric(heaviestAddedWeight),
				mostReps: mostReps && {
					reps: mostReps.reps,
					addedWeight: mostReps.addedWeight,
					date: mostReps.sessionStartTime.toISOString(),
					sessionId: mostReps.sessionId,
				},
			};
		}
	}
}

function recordDates(record: PersonalRecordItem): string[] {
	switch (record.loadType) {
		case "external":
			return [
				record.heaviestWeight.date,
				record.estimated1RM.date,
				record.setVolume.date,
			];
		case "assisted":
			return [record.leastAssistance.date];
		case "bodyweight":
			return [record.heaviestAddedWeight, record.mostReps].flatMap((metric) =>
				metric ? [metric.date] : [],
			);
	}
}

function latestRecordTime(record: PersonalRecordItem): number {
	return Math.max(...recordDates(record).map((date) => Date.parse(date)));
}

/**
 * Orders records of the same date. Assisted and bodyweight exercises have no
 * estimate, so they come last.
 */
function estimateRank(record: PersonalRecordItem): number {
	switch (record.loadType) {
		case "external":
			return record.estimated1RM.value;
		case "assisted":
		case "bodyweight":
			return 0;
	}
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
		const item = toPersonalRecordItem(
			{
				exerciseId,
				exerciseName: exercises?.get(exerciseId)?.name ?? "Unknown Exercise",
				unit,
			},
			ledger.records(exerciseId),
		);
		if (item) {
			personalRecords.push(item);
		}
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
