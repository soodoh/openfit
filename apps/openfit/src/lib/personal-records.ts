import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import { REPETITION_UNIT, WEIGHT_UNIT, type WeightUnitName } from "@/lib/units";

export type { WeightUnitName };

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
	return profileUnitName === WEIGHT_UNIT.kg ? WEIGHT_UNIT.kg : WEIGHT_UNIT.lb;
}

type MeasuredValue = {
	/** Exact value in kg, so comparisons never depend on the display unit. */
	kg: number;
	/** Exact value in the ledger's display unit, rounded once for output. */
	display: number;
};

type TrackedHolder = MeasuredValue & {
	sessionId: string;
	sessionStartTime: Date;
};

type TrackedSessionBests = Record<RecordMetric, MeasuredValue | null> & {
	totalVolume: number;
};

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

function convertWeight(
	value: number,
	from: WeightUnitName,
	to: WeightUnitName,
): number {
	if (from === to) {
		return value;
	}
	return from === WEIGHT_UNIT.lb ? value * KG_PER_LB : value / KG_PER_LB;
}

function measure(
	nativeValue: number,
	from: WeightUnitName,
	displayUnit: WeightUnitName,
): MeasuredValue {
	return {
		kg: convertWeight(nativeValue, from, WEIGHT_UNIT.kg),
		display: convertWeight(nativeValue, from, displayUnit),
	};
}

/** The fields of a set that decide its lifted weight and volume. */
type LiftedSet = Pick<
	PerformanceSetRow,
	"reps" | "weight" | "weightUnitName" | "repetitionUnitName"
>;

/** The set's weight unit when it moves a positive lb or kg load for positive repetitions. */
function liftedUnit(row: LiftedSet): WeightUnitName | null {
	if (
		row.repetitionUnitName !== REPETITION_UNIT.repetitions ||
		!Number.isFinite(row.reps) ||
		row.reps <= 0 ||
		!Number.isFinite(row.weight) ||
		row.weight <= 0
	) {
		return null;
	}
	if (
		row.weightUnitName === WEIGHT_UNIT.lb ||
		row.weightUnitName === WEIGHT_UNIT.kg
	) {
		return row.weightUnitName;
	}
	return null;
}

/** Exact volume of one set in `unit` (warmups included), or 0 when not a weighted repetition set. */
export function setVolumeInUnit(row: LiftedSet, unit: WeightUnitName): number {
	const rowUnit = liftedUnit(row);
	if (rowUnit === null) {
		return 0;
	}
	return convertWeight(calculateSetVolume(row.weight, row.reps), rowUnit, unit);
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
	let value = map.get(key);
	if (value === undefined) {
		value = create();
		map.set(key, value);
	}
	return value;
}

function toRecordHolder(
	holder: TrackedHolder | undefined,
): RecordHolder | null {
	return holder
		? {
				value: roundToTenth(holder.display),
				sessionId: holder.sessionId,
				sessionStartTime: holder.sessionStartTime,
			}
		: null;
}

function toSessionBests(bests: TrackedSessionBests): SessionBests {
	return {
		heaviestWeight:
			bests.heaviestWeight && roundToTenth(bests.heaviestWeight.display),
		estimated1RM:
			bests.estimated1RM && roundToTenth(bests.estimated1RM.display),
		setVolume: bests.setVolume && roundToTenth(bests.setVolume.display),
		totalVolume: roundToTenth(bests.totalVolume),
	};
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
	const trackedRecords = new Map<
		string,
		Partial<Record<RecordMetric, TrackedHolder>>
	>();
	const trackedBests = new Map<string, Map<string, TrackedSessionBests>>();
	const baselineSessions = new Map<string, string>();
	const recordTakers = new Map<string, Set<string>>();

	for (const row of chronological(rows)) {
		if (!baselineSessions.has(row.exerciseId)) {
			baselineSessions.set(row.exerciseId, row.sessionId);
		}
		const bests = getOrCreate(
			getOrCreate(trackedBests, row.sessionId, () => new Map()),
			row.exerciseId,
			(): TrackedSessionBests => ({
				heaviestWeight: null,
				estimated1RM: null,
				setVolume: null,
				totalVolume: 0,
			}),
		);

		const rowUnit = liftedUnit(row);
		if (rowUnit === null) {
			continue;
		}
		const setVolume = measure(
			calculateSetVolume(row.weight, row.reps),
			rowUnit,
			unit,
		);
		bests.totalVolume += setVolume.display;
		if (row.type === "WARMUP") {
			continue;
		}

		const values: Record<RecordMetric, MeasuredValue> = {
			heaviestWeight: measure(row.weight, rowUnit, unit),
			estimated1RM: measure(
				exactEstimated1RM(row.weight, row.reps),
				rowUnit,
				unit,
			),
			setVolume,
		};
		const records = getOrCreate(
			trackedRecords,
			row.exerciseId,
			(): Partial<Record<RecordMetric, TrackedHolder>> => ({}),
		);
		const isBaseline = baselineSessions.get(row.exerciseId) === row.sessionId;
		for (const metric of RECORD_METRICS) {
			const value = values[metric];
			const best = bests[metric];
			if (best === null || value.kg > best.kg) {
				bests[metric] = value;
			}
			const holder = records[metric];
			if (holder && value.kg <= holder.kg) {
				continue;
			}
			records[metric] = {
				...value,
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

	return {
		records: (exerciseId) => {
			const records = trackedRecords.get(exerciseId);
			return {
				heaviestWeight: toRecordHolder(records?.heaviestWeight),
				estimated1RM: toRecordHolder(records?.estimated1RM),
				setVolume: toRecordHolder(records?.setVolume),
			};
		},
		sessionBests: (sessionId, exerciseId) => {
			const bests = trackedBests.get(sessionId)?.get(exerciseId);
			return bests ? toSessionBests(bests) : null;
		},
		personalRecordCounts: Object.fromEntries(
			Array.from(recordTakers, ([sessionId, exercises]) => [
				sessionId,
				exercises.size,
			]),
		),
	};
}
