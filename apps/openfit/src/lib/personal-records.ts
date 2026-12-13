import type { PerformanceSetRow } from "@/lib/performance-set-rows";

export type WeightUnitName = "lb" | "kg";

export type RecordMetric = "heaviestWeight" | "estimated1RM" | "setVolume";

export const RECORD_METRICS: readonly RecordMetric[] = [
	"heaviestWeight",
	"estimated1RM",
	"setVolume",
];

export type RecordHolder = {
	/** In the ledger's weight unit, rounded to one decimal place. */
	value: number;
	sessionId: string;
	sessionStartTime: Date;
};

export type ExerciseRecords = Record<RecordMetric, RecordHolder | null>;

/** One session's performance of one exercise, in the ledger's weight unit. */
export type SessionBests = Record<RecordMetric, number | null> & {
	/** Volume of every lb or kg set counted in Repetitions, warmups included. */
	totalVolume: number;
};

export type PersonalRecordLedger = {
	/** The holder of each record metric for one exercise. */
	records: (exerciseId: string) => ExerciseRecords;
	/** A session's bests for one exercise, or null when it has no sets of it. */
	sessionBests: (sessionId: string, exerciseId: string) => SessionBests | null;
	/**
	 * Per session, the number of exercises in which it set a personal record.
	 * Sessions without one are left out.
	 */
	personalRecordCounts: Record<string, number>;
};

const KG_PER_LB = 0.45359237;

/** The unit records are shown in: the profile's default when it is lb or kg, else lb. */
export function displayWeightUnit(
	profileUnitName: string | null | undefined,
): WeightUnitName {
	return profileUnitName === "kg" ? "kg" : "lb";
}
const REPETITIONS = "Repetitions";

type ExactMetrics = Partial<Record<RecordMetric, number>>;

function roundToTenth(value: number): number {
	return Math.round(value * 10) / 10;
}

function exactEstimated1RM(weight: number, reps: number): number {
	if (
		!Number.isFinite(weight) ||
		!Number.isFinite(reps) ||
		weight <= 0 ||
		reps <= 0
	) {
		return 0;
	}
	return reps === 1 ? weight : (weight * (30 + reps)) / 30;
}

/** Epley estimated one-rep max, rounded to one decimal place; 0 without a positive weight and reps. */
export function calculateEstimated1RM(weight: number, reps: number): number {
	if (reps === 1) {
		return exactEstimated1RM(weight, reps);
	}
	return roundToTenth(exactEstimated1RM(weight, reps));
}

/** Weight × reps; 0 without a positive weight and reps. */
export function calculateSetVolume(weight: number, reps: number): number {
	if (
		!Number.isFinite(weight) ||
		!Number.isFinite(reps) ||
		weight <= 0 ||
		reps <= 0
	) {
		return 0;
	}
	return weight * reps;
}

/** The set's load in `unit`, or null when it is not a positive load in lb or kg. */
function loadInUnit(
	row: PerformanceSetRow,
	unit: WeightUnitName,
): number | null {
	if (!Number.isFinite(row.weight) || row.weight <= 0) {
		return null;
	}
	if (row.weightUnitName === unit) {
		return row.weight;
	}
	if (row.weightUnitName === "kg" && unit === "lb") {
		return row.weight / KG_PER_LB;
	}
	if (row.weightUnitName === "lb" && unit === "kg") {
		return row.weight * KG_PER_LB;
	}
	return null;
}

/** A positive load in lb or kg, converted to `unit`, moved for a positive number of repetitions. */
function liftedLoad(
	row: PerformanceSetRow,
	unit: WeightUnitName,
): number | null {
	if (
		row.repetitionUnitName !== REPETITIONS ||
		!Number.isFinite(row.reps) ||
		row.reps <= 0
	) {
		return null;
	}
	return loadInUnit(row, unit);
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
	let value = map.get(key);
	if (value === undefined) {
		value = create();
		map.set(key, value);
	}
	return value;
}

function emptyRecords(): ExerciseRecords {
	return { heaviestWeight: null, estimated1RM: null, setVolume: null };
}

/** Earliest start time first, then session id; a session's rows keep their order. */
function chronological(
	rows: readonly PerformanceSetRow[],
): PerformanceSetRow[] {
	return [...rows].sort((a, b) => {
		const timeDiff =
			a.sessionStartTime.getTime() - b.sessionStartTime.getTime();
		if (timeDiff !== 0) {
			return timeDiff;
		}
		return a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0;
	});
}

/**
 * Builds the personal record ledger for one user's performance set rows (as
 * the read adapter loads them), with every value in `unit`.
 *
 * Only qualifying sets count toward records: not warmups, reps counted in
 * Repetitions, and a positive number of reps and a positive load in lb or kg.
 * Each record metric is held by the earliest session to reach its best value:
 * earliest start time, then session id, then the first set within a session
 * (sets within a session are taken in the order the rows give them).
 * A session sets a personal record for an exercise when it takes any of that
 * exercise's record metrics, unless it is the baseline session: the first
 * session with any set of the exercise.
 */
export function buildPersonalRecordLedger(
	rows: readonly PerformanceSetRow[],
	unit: WeightUnitName,
): PersonalRecordLedger {
	const recordsByExercise = new Map<string, ExerciseRecords>();
	const exactRecordsByExercise = new Map<string, ExactMetrics>();
	const bestsBySession = new Map<string, Map<string, SessionBests>>();
	const exactBestsBySession = new Map<string, Map<string, ExactMetrics>>();
	const baselineSessions = new Map<string, string>();
	const recordTakers = new Map<string, Set<string>>();

	for (const row of chronological(rows)) {
		if (!baselineSessions.has(row.exerciseId)) {
			baselineSessions.set(row.exerciseId, row.sessionId);
		}
		const bests = getOrCreate(
			getOrCreate(bestsBySession, row.sessionId, () => new Map()),
			row.exerciseId,
			(): SessionBests => ({
				heaviestWeight: null,
				estimated1RM: null,
				setVolume: null,
				totalVolume: 0,
			}),
		);

		const load = liftedLoad(row, unit);
		if (load === null) {
			continue;
		}
		const setVolume = calculateSetVolume(load, row.reps);
		bests.totalVolume += setVolume;
		if (row.type === "WARMUP") {
			continue;
		}

		const values: Record<RecordMetric, number> = {
			heaviestWeight: load,
			estimated1RM: exactEstimated1RM(load, row.reps),
			setVolume,
		};
		const exactBests = getOrCreate(
			getOrCreate(exactBestsBySession, row.sessionId, () => new Map()),
			row.exerciseId,
			(): ExactMetrics => ({}),
		);
		const records = getOrCreate(
			recordsByExercise,
			row.exerciseId,
			emptyRecords,
		);
		const exactRecords = getOrCreate(
			exactRecordsByExercise,
			row.exerciseId,
			(): ExactMetrics => ({}),
		);
		const isBaseline = baselineSessions.get(row.exerciseId) === row.sessionId;
		for (const metric of RECORD_METRICS) {
			const value = values[metric];
			const best = exactBests[metric];
			if (best === undefined || value > best) {
				exactBests[metric] = value;
				bests[metric] = roundToTenth(value);
			}
			const holderValue = exactRecords[metric];
			if (holderValue !== undefined && value <= holderValue) {
				continue;
			}
			exactRecords[metric] = value;
			records[metric] = {
				value: roundToTenth(value),
				sessionId: row.sessionId,
				sessionStartTime: row.sessionStartTime,
			};
			if (!isBaseline) {
				getOrCreate(recordTakers, row.sessionId, () => new Set<string>()).add(
					row.exerciseId,
				);
			}
		}
	}

	for (const sessionExercises of bestsBySession.values()) {
		for (const bests of sessionExercises.values()) {
			bests.totalVolume = roundToTenth(bests.totalVolume);
		}
	}

	return {
		records: (exerciseId) =>
			recordsByExercise.get(exerciseId) ?? emptyRecords(),
		sessionBests: (sessionId, exerciseId) =>
			bestsBySession.get(sessionId)?.get(exerciseId) ?? null,
		personalRecordCounts: Object.fromEntries(
			Array.from(recordTakers, ([sessionId, exercises]) => [
				sessionId,
				exercises.size,
			]),
		),
	};
}
