import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import { REPETITION_UNIT, WEIGHT_UNIT, type WeightUnitName } from "@/lib/units";

export type { WeightUnitName };

/** The record metrics of an exercise with an external load, where more is better. */
export type LiftedRecordMetric =
	"heaviestWeight" | "estimated1RM" | "setVolume";

const LIFTED_RECORD_METRICS: readonly LiftedRecordMetric[] = [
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

export type AssistanceRecordHolder = RecordHolder & {
	/** The reps done with that assistance. */
	reps: number;
};

/** The holder of each record metric that the exercise's load type has. */
export type ExerciseRecords =
	| ({ loadType: "external" } & Record<LiftedRecordMetric, RecordHolder | null>)
	| { loadType: "assisted"; leastAssistance: AssistanceRecordHolder | null };

/**
 * One session's performance of one exercise, in the ledger's weight unit. An
 * assisted exercise has no lifted weight, so it has no bests and no volume.
 */
export type SessionBests = Record<LiftedRecordMetric, number | null> & {
	/** Volume of every lb or kg set counted in Repetitions, warmups included. */
	totalVolume: number;
};

export type PersonalRecordLedger = {
	/**
	 * The records of one exercise. Without any set of it, its load type is
	 * unknown and it reads as external, with no holders.
	 */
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

type TrackedAssistance = TrackedHolder & { reps: number };

type TrackedSessionBests = Record<LiftedRecordMetric, MeasuredValue | null> & {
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

/** The fields of a set that decide its load and volume. */
type LoadedSet = Pick<
	PerformanceSetRow,
	"reps" | "weight" | "weightUnitName" | "repetitionUnitName" | "loadType"
>;

/** The set's weight unit when it has a positive lb or kg load or assistance for positive repetitions. */
function loadedUnit(row: LoadedSet): WeightUnitName | null {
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

/**
 * Exact volume of one set in `unit` (warmups included), or 0 when not a
 * weighted repetition set. Assistance is not weight moved, so it adds none.
 */
export function setVolumeInUnit(row: LoadedSet, unit: WeightUnitName): number {
	const rowUnit = loadedUnit(row);
	if (rowUnit === null || row.loadType === "assisted") {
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

function toRecordHolder(holder: TrackedHolder): RecordHolder {
	return {
		value: roundToTenth(holder.display),
		sessionId: holder.sessionId,
		sessionStartTime: holder.sessionStartTime,
	};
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
 * Repetitions, and a positive number of reps and a positive load or assistance
 * in lb or kg.
 * An assisted exercise has one record metric, least assistance: the lowest
 * weight, then the most reps at that weight. Every other exercise has the
 * lifted record metrics, where the highest value is best.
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
		Partial<Record<LiftedRecordMetric, TrackedHolder>>
	>();
	/** Every assisted exercise with a set, and the holder of its record. */
	const trackedAssistance = new Map<string, TrackedAssistance | null>();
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

		const isAssisted = row.loadType === "assisted";
		if (isAssisted && !trackedAssistance.has(row.exerciseId)) {
			trackedAssistance.set(row.exerciseId, null);
		}

		const rowUnit = loadedUnit(row);
		if (rowUnit === null) {
			continue;
		}
		bests.totalVolume += setVolumeInUnit(row, unit);
		if (row.type === "WARMUP") {
			continue;
		}

		const session = {
			sessionId: row.sessionId,
			sessionStartTime: row.sessionStartTime,
		};
		let takesRecord = false;
		if (isAssisted) {
			const assistance = measure(row.weight, rowUnit, unit);
			const holder = trackedAssistance.get(row.exerciseId);
			if (
				!holder ||
				assistance.kg < holder.kg ||
				(assistance.kg === holder.kg && row.reps > holder.reps)
			) {
				trackedAssistance.set(row.exerciseId, {
					...assistance,
					...session,
					reps: row.reps,
				});
				takesRecord = true;
			}
		} else {
			const values: Record<LiftedRecordMetric, MeasuredValue> = {
				heaviestWeight: measure(row.weight, rowUnit, unit),
				estimated1RM: measure(
					exactEstimated1RM(row.weight, row.reps),
					rowUnit,
					unit,
				),
				setVolume: measure(
					calculateSetVolume(row.weight, row.reps),
					rowUnit,
					unit,
				),
			};
			const records = getOrCreate(
				trackedRecords,
				row.exerciseId,
				(): Partial<Record<LiftedRecordMetric, TrackedHolder>> => ({}),
			);
			for (const metric of LIFTED_RECORD_METRICS) {
				const value = values[metric];
				const best = bests[metric];
				if (best === null || value.kg > best.kg) {
					bests[metric] = value;
				}
				const holder = records[metric];
				if (!holder || value.kg > holder.kg) {
					records[metric] = { ...value, ...session };
					takesRecord = true;
				}
			}
		}
		if (takesRecord && baselineSessions.get(row.exerciseId) !== row.sessionId) {
			getOrCreate(recordTakers, row.sessionId, () => new Set<string>()).add(
				row.exerciseId,
			);
		}
	}

	return {
		records: (exerciseId) => {
			const assistance = trackedAssistance.get(exerciseId);
			if (assistance !== undefined) {
				return {
					loadType: "assisted",
					leastAssistance: assistance && {
						...toRecordHolder(assistance),
						reps: assistance.reps,
					},
				};
			}
			const holderOf = (metric: LiftedRecordMetric) => {
				const holder = trackedRecords.get(exerciseId)?.[metric];
				return holder ? toRecordHolder(holder) : null;
			};
			return {
				loadType: "external",
				heaviestWeight: holderOf("heaviestWeight"),
				estimated1RM: holderOf("estimated1RM"),
				setVolume: holderOf("setVolume"),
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
