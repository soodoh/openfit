import type {
	DashboardAnalytics,
	MuscleGroupDistributionItem,
	PersonalRecordItem,
	WeeklyVolumeBucket,
} from "@/lib/api-types";
import {
	calculateEstimated1RM,
	calculateSetVolume,
} from "@/lib/personal-records";

const WEEK_COUNT = 8;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_MUSCLE_GROUPS = 8;
const MAX_PERSONAL_RECORDS = 10;
const DEFAULT_WEIGHT_UNIT = "lbs";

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

export type AnalyticsMuscleGroupInput = {
	muscleGroup: {
		id: string;
		name: string;
	} | null;
};

export type AnalyticsSetInput = {
	exerciseId: string;
	reps: number;
	weight: number;
	completed: boolean;
	weightUnit: {
		name: string;
	} | null;
	exercise: {
		id: string;
		name: string;
		primaryMuscles: AnalyticsMuscleGroupInput[];
	} | null;
};

export type AnalyticsSetGroupInput = {
	sets: AnalyticsSetInput[];
};

export type AnalyticsSessionInput = {
	id: string;
	startTime: Date | string;
	endTime: Date | string | null;
	setGroups: AnalyticsSetGroupInput[];
};

function toDate(value: Date | string): Date {
	return value instanceof Date ? value : new Date(value);
}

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

function resolvePrimaryWeightUnit(unitCounts: Map<string, number>): string {
	let primaryUnit = DEFAULT_WEIGHT_UNIT;
	let highestCount = 0;

	for (const [unit, count] of unitCounts.entries()) {
		if (
			count > highestCount ||
			(count === highestCount && unit.localeCompare(primaryUnit) < 0)
		) {
			primaryUnit = unit;
			highestCount = count;
		}
	}

	return primaryUnit;
}

export function computeDashboardAnalytics(
	sessions: AnalyticsSessionInput[],
	now: Date = new Date(),
): DashboardAnalytics {
	const currentWeekMonday = getMondayUtc(now);
	const weeklyVolume: WeeklyVolumeBucket[] = [];
	const weekMap = new Map<string, WeeklyVolumeBucket>();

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
	}

	const completedSessions = sessions
		.filter((session) => session.endTime !== null)
		.sort((a, b) => {
			const diff =
				toDate(a.startTime).getTime() - toDate(b.startTime).getTime();
			if (diff !== 0) {
				return diff;
			}
			return a.id.localeCompare(b.id);
		});

	const thirtyDaysCutoff = now.getTime() - THIRTY_DAYS_MS;
	let totalVolume30dRaw = 0;

	const muscleCounts = new Map<
		string,
		{ muscleGroupId: string; name: string; sets: number }
	>();
	const unitCounts = new Map<string, number>();
	const exerciseRecords = new Map<string, PersonalRecordItem>();
	const sessionPrCounts: Record<string, number> = {};

	for (const session of completedSessions) {
		const sessionDate = toDate(session.startTime);
		const sessionDateIso = sessionDate.toISOString();
		const weekKey = formatIsoDateUtc(getMondayUtc(sessionDate));
		const weekBucket = weekMap.get(weekKey);
		const isInLast30Days = sessionDate.getTime() >= thirtyDaysCutoff;

		if (weekBucket) {
			weekBucket.sessions += 1;
		}

		const sessionExerciseBests = new Map<
			string,
			{
				exerciseId: string;
				exerciseName: string;
				maxWeight: number;
				bestE1rm: number;
				unit: string;
			}
		>();

		for (const setGroup of session.setGroups) {
			for (const set of setGroup.sets) {
				if (!set.completed) {
					continue;
				}

				const setVolume = calculateSetVolume(set.weight, set.reps);

				if (weekBucket) {
					weekBucket.sets += 1;
					weekBucket.volume += setVolume;
				}

				if (isInLast30Days) {
					totalVolume30dRaw += setVolume;
					const seenMuscleIds = new Set<string>();
					for (const primaryMuscle of set.exercise?.primaryMuscles ?? []) {
						const muscleGroup = primaryMuscle.muscleGroup;
						if (!muscleGroup || seenMuscleIds.has(muscleGroup.id)) {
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

				if (set.weight > 0 && set.reps > 0) {
					const unitName = set.weightUnit?.name.trim() ?? "";
					if (unitName) {
						unitCounts.set(unitName, (unitCounts.get(unitName) ?? 0) + 1);
					}

					const e1rm = calculateEstimated1RM(set.weight, set.reps);
					const exerciseName = set.exercise?.name ?? "Unknown Exercise";
					const existingBest = sessionExerciseBests.get(set.exerciseId);

					if (!existingBest) {
						sessionExerciseBests.set(set.exerciseId, {
							exerciseId: set.exerciseId,
							exerciseName,
							maxWeight: set.weight,
							bestE1rm: e1rm,
							unit: unitName,
						});
					} else {
						if (set.weight > existingBest.maxWeight) {
							existingBest.maxWeight = set.weight;
							if (unitName) {
								existingBest.unit = unitName;
							}
						}
						if (e1rm > existingBest.bestE1rm) {
							existingBest.bestE1rm = e1rm;
							if (unitName) {
								existingBest.unit = unitName;
							}
						}
					}
				}
			}
		}

		for (const best of sessionExerciseBests.values()) {
			const prior = exerciseRecords.get(best.exerciseId);
			if (!prior) {
				exerciseRecords.set(best.exerciseId, {
					exerciseId: best.exerciseId,
					exerciseName: best.exerciseName,
					maxWeight: best.maxWeight,
					bestE1rm: best.bestE1rm,
					unit: best.unit,
					date: sessionDateIso,
					sessionId: session.id,
				});
				continue;
			}

			if (best.maxWeight > prior.maxWeight || best.bestE1rm > prior.bestE1rm) {
				sessionPrCounts[session.id] = (sessionPrCounts[session.id] ?? 0) + 1;
				exerciseRecords.set(best.exerciseId, {
					exerciseId: best.exerciseId,
					exerciseName: best.exerciseName,
					maxWeight: Math.max(prior.maxWeight, best.maxWeight),
					bestE1rm: Math.max(prior.bestE1rm, best.bestE1rm),
					unit: best.unit || prior.unit,
					date: sessionDateIso,
					sessionId: session.id,
				});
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

	const personalRecords = Array.from(exerciseRecords.values())
		.sort((a, b) => {
			const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
			if (dateDiff !== 0) {
				return dateDiff;
			}
			if (b.bestE1rm !== a.bestE1rm) {
				return b.bestE1rm - a.bestE1rm;
			}
			return a.exerciseName.localeCompare(b.exerciseName);
		})
		.slice(0, MAX_PERSONAL_RECORDS);

	return {
		weeklyVolume,
		muscleGroupDistribution,
		personalRecords,
		sessionPrCounts,
		primaryWeightUnit: resolvePrimaryWeightUnit(unitCounts),
		totalVolume30d: roundToTenth(totalVolume30dRaw),
	};
}
