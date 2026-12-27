import type { ExerciseLoadType } from "@/db/schema/exercise-types";
import type { BodyWeight } from "@/lib/body-weight";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	isMassUnit,
	REPETITION_UNIT,
	WEIGHT_UNIT,
	type WeightUnitName,
} from "@/lib/units";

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

/** The holder of a record for one set's logged weight. */
export type SetWeightRecordHolder = RecordHolder & {
	/** The reps done with that weight. */
	reps: number;
};

export type RepsRecordHolder = Omit<RecordHolder, "value"> & {
	reps: number;
	/** In the ledger's weight unit, rounded to one decimal place; 0 for a plain set. */
	addedWeight: number;
};

/** The holder of each record metric that the exercise's load type has. */
export type ExerciseRecords =
	| ({ loadType: "external" } & Record<LiftedRecordMetric, RecordHolder | null>)
	| { loadType: "assisted"; leastAssistance: SetWeightRecordHolder | null }
	| {
			loadType: "bodyweight";
			heaviestAddedWeight: SetWeightRecordHolder | null;
			mostReps: RepsRecordHolder | null;
	  };

/**
 * One session's performance of one exercise, in the ledger's weight unit. Only
 * an exercise with an external load has bests.
 */
export type SessionBests = Record<LiftedRecordMetric, number | null> & {
	/** Volume of every set, warmups included, as `setVolumeInUnit` counts it. */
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

/** Measures the set's logged weight: assistance or added weight. */
type TrackedSetHolder = TrackedHolder & { reps: number };

type TrackedLiftedRecords = Partial<Record<LiftedRecordMetric, TrackedHolder>>;

/** The holders found so far for one exercise. */
type TrackedRecords =
	| { loadType: "external"; holders: TrackedLiftedRecords }
	| { loadType: "assisted"; leastAssistance: TrackedSetHolder | null }
	| {
			loadType: "bodyweight";
			heaviestAddedWeight: TrackedSetHolder | null;
			mostReps: TrackedSetHolder | null;
	  };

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

/** The fields of a set that decide its load. */
type LoadedSet = Pick<
	PerformanceSetRow,
	"reps" | "weight" | "weightUnitName" | "repetitionUnitName" | "loadType"
>;

/** The fields of a set that decide its volume, with its session's body weight. */
type VolumeSet = LoadedSet & BodyWeight;

/** Whether the set has a positive number of reps, counted in Repetitions. */
function hasRepetitions(row: LoadedSet): boolean {
	return (
		row.repetitionUnitName === REPETITION_UNIT.repetitions &&
		Number.isFinite(row.reps) &&
		row.reps > 0
	);
}

/** The set's weight unit when it has a positive lb or kg weight for positive repetitions. */
function loadedUnit(row: LoadedSet): WeightUnitName | null {
	if (!hasRepetitions(row) || !Number.isFinite(row.weight) || row.weight <= 0) {
		return null;
	}
	return isMassUnit(row.weightUnitName) ? row.weightUnitName : null;
}

/**
 * Exact volume of one set in `unit`, warmups included: the weight moved × reps,
 * or 0 when its reps aren't counted in Repetitions. The weight moved depends on
 * the exercise's load type:
 * - external: the logged weight.
 * - assisted: the session's body weight less the assistance, never below 0; 0
 *   without a body weight.
 * - bodyweight: the session's body weight, if known, plus the added weight.
 * A weight in the "Body Weight" unit adds no weight to a bodyweight exercise,
 * and makes a set of any other exercise count for 0.
 */
export function setVolumeInUnit(row: VolumeSet, unit: WeightUnitName): number {
	if (!hasRepetitions(row)) {
		return 0;
	}
	const { bodyWeight, bodyWeightUnit, weightUnitName } = row;
	const weight = isMassUnit(weightUnitName)
		? convertWeight(row.weight, weightUnitName, unit)
		: null;
	const lifter =
		bodyWeight === null || bodyWeightUnit === null
			? null
			: convertWeight(bodyWeight, bodyWeightUnit, unit);
	switch (row.loadType) {
		case "external":
			return calculateSetVolume(weight ?? 0, row.reps);
		case "assisted":
			return weight === null || lifter === null
				? 0
				: calculateSetVolume(lifter - weight, row.reps);
		case "bodyweight":
			return calculateSetVolume((lifter ?? 0) + (weight ?? 0), row.reps);
	}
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

function toSetWeightRecordHolder(
	holder: TrackedSetHolder,
): SetWeightRecordHolder {
	return { ...toRecordHolder(holder), reps: holder.reps };
}

function toRepsRecordHolder(holder: TrackedSetHolder): RepsRecordHolder {
	const { value: addedWeight, ...session } = toRecordHolder(holder);
	return { ...session, reps: holder.reps, addedWeight };
}

function toExerciseRecords(tracked: TrackedRecords): ExerciseRecords {
	switch (tracked.loadType) {
		case "external": {
			const holderOf = (metric: LiftedRecordMetric) => {
				const holder = tracked.holders[metric];
				return holder ? toRecordHolder(holder) : null;
			};
			return {
				loadType: tracked.loadType,
				heaviestWeight: holderOf("heaviestWeight"),
				estimated1RM: holderOf("estimated1RM"),
				setVolume: holderOf("setVolume"),
			};
		}
		case "assisted":
			return {
				loadType: tracked.loadType,
				leastAssistance:
					tracked.leastAssistance &&
					toSetWeightRecordHolder(tracked.leastAssistance),
			};
		case "bodyweight":
			return {
				loadType: tracked.loadType,
				heaviestAddedWeight:
					tracked.heaviestAddedWeight &&
					toSetWeightRecordHolder(tracked.heaviestAddedWeight),
				mostReps: tracked.mostReps && toRepsRecordHolder(tracked.mostReps),
			};
	}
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

function noRecords(loadType: ExerciseLoadType): TrackedRecords {
	switch (loadType) {
		case "external":
			return { loadType, holders: {} };
		case "assisted":
			return { loadType, leastAssistance: null };
		case "bodyweight":
			return { loadType, heaviestAddedWeight: null, mostReps: null };
	}
}

/**
 * Gives a lifted set each record it beats and raises its session's bests.
 * Returns whether it took any record.
 */
function takeLiftedRecords(
	holders: TrackedLiftedRecords,
	bests: TrackedSessionBests,
	row: PerformanceSetRow,
	unit: WeightUnitName,
): boolean {
	const rowUnit = loadedUnit(row);
	if (rowUnit === null) {
		return false;
	}
	const values: Record<LiftedRecordMetric, MeasuredValue> = {
		heaviestWeight: measure(row.weight, rowUnit, unit),
		estimated1RM: measure(
			exactEstimated1RM(row.weight, row.reps),
			rowUnit,
			unit,
		),
		setVolume: measure(calculateSetVolume(row.weight, row.reps), rowUnit, unit),
	};
	let takesRecord = false;
	for (const metric of LIFTED_RECORD_METRICS) {
		const value = values[metric];
		const best = bests[metric];
		if (best === null || value.kg > best.kg) {
			bests[metric] = value;
		}
		const holder = holders[metric];
		if (!holder || value.kg > holder.kg) {
			holders[metric] = {
				...value,
				sessionId: row.sessionId,
				sessionStartTime: row.sessionStartTime,
			};
			takesRecord = true;
		}
	}
	return takesRecord;
}

/** The set as a holder, with a weight of 0 when it has no lb or kg load. */
function asSetHolder(
	row: PerformanceSetRow,
	unit: WeightUnitName,
): TrackedSetHolder {
	const rowUnit = loadedUnit(row);
	return {
		...(rowUnit === null
			? { kg: 0, display: 0 }
			: measure(row.weight, rowUnit, unit)),
		reps: row.reps,
		sessionId: row.sessionId,
		sessionStartTime: row.sessionStartTime,
	};
}

/**
 * Gives a set that isn't a warmup each record of its exercise that it beats.
 * Returns whether it took any. Lifted sets also raise their session's bests.
 */
function takeRecords(
	tracked: TrackedRecords,
	bests: TrackedSessionBests,
	row: PerformanceSetRow,
	unit: WeightUnitName,
): boolean {
	switch (tracked.loadType) {
		case "external":
			return takeLiftedRecords(tracked.holders, bests, row, unit);
		case "assisted": {
			if (loadedUnit(row) === null) {
				return false;
			}
			const set = asSetHolder(row, unit);
			const holder = tracked.leastAssistance;
			if (
				holder &&
				(set.kg > holder.kg ||
					(set.kg === holder.kg && set.reps <= holder.reps))
			) {
				return false;
			}
			tracked.leastAssistance = set;
			return true;
		}
		case "bodyweight": {
			if (!hasRepetitions(row)) {
				return false;
			}
			const set = asSetHolder(row, unit);
			const { heaviestAddedWeight: heaviest, mostReps: most } = tracked;
			const isHeaviest =
				set.kg > 0 &&
				(!heaviest ||
					set.kg > heaviest.kg ||
					(set.kg === heaviest.kg && set.reps > heaviest.reps));
			const hasMostReps =
				!most ||
				set.reps > most.reps ||
				(set.reps === most.reps && set.kg > most.kg);
			if (isHeaviest) {
				tracked.heaviestAddedWeight = set;
			}
			if (hasMostReps) {
				tracked.mostReps = set;
			}
			return isHeaviest || hasMostReps;
		}
	}
}

/**
 * Builds the personal record ledger for one user's performance set rows (as
 * the read adapter loads them), with every value in `unit`.
 *
 * Only qualifying sets count toward records: not warmups, reps counted in
 * Repetitions, and a positive number of reps and a positive load or assistance
 * in lb or kg. A bodyweight exercise's set needs no added weight, except for
 * the heaviest added weight record.
 * The record metrics depend on the exercise's load type:
 * - external: the lifted record metrics, where the highest value is best.
 * - assisted: least assistance, then the most reps at that assistance.
 * - bodyweight: heaviest added weight, then the most reps at that weight; and
 *   most reps, then the most added weight at those reps.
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
	/** Every exercise with a set, even when none qualifies. */
	const trackedRecords = new Map<string, TrackedRecords>();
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
		bests.totalVolume += setVolumeInUnit(row, unit);

		const tracked = getOrCreate(trackedRecords, row.exerciseId, () =>
			noRecords(row.loadType),
		);
		if (
			row.type !== "WARMUP" &&
			takeRecords(tracked, bests, row, unit) &&
			baselineSessions.get(row.exerciseId) !== row.sessionId
		) {
			getOrCreate(recordTakers, row.sessionId, () => new Set<string>()).add(
				row.exerciseId,
			);
		}
	}

	return {
		records: (exerciseId) =>
			toExerciseRecords(
				trackedRecords.get(exerciseId) ?? noRecords("external"),
			),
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
