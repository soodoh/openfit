import type { Role, Theme } from "@/db/schema/user-data";
import type { BodyWeight } from "@/lib/body-weight";
import type { ExerciseLink } from "@/lib/contracts/exercise";
import type { RoutineDayDetail } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/contracts/session";

export type MutationSuccessResult = { success: true };
export type MutationIdResult = { id: string };

export type LookupItemDto = {
	id: string;
	name: string;
};

export type GymDto = {
	id: string;
	userId: string;
	name: string;
	createdAt: string;
	updatedAt: string;
	equipmentIds: string[];
};

export type CursorPage<T> = {
	page: T[];
	isDone: boolean;
	continueCursor: string | null;
};

export type AdminPage<T> = {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
};

export type LookupResult = LookupItemDto & {
	createdAt: string;
};

export type GymResult = {
	id: string;
	userId: string;
	name: string;
	createdAt: string;
	updatedAt: string;
};

/**
 * What a change to a workout's sets or set groups returns: the full session or
 * routine day, as its own GET returns it.
 */
export type WorkoutResult = WorkoutSession | RoutineDayDetail;

export type UserProfileBaseResult = BodyWeight & {
	id: string;
	userId: string;
	role: Role;
	theme: Theme;
	defaultRepetitionUnitId: string | null;
	defaultWeightUnitId: string | null;
	defaultGymId: string | null;
	createdAt: string;
	updatedAt: string;
};

export type UserProfileResult = UserProfileBaseResult & {
	defaultRepetitionUnit: LookupResult | null;
	defaultWeightUnit: LookupResult | null;
	defaultGym: GymResult | null;
};

export type ExercisePersonalBestRecord = {
	value: number;
	unit: string;
	date: string;
	sessionId: string;
};

/** A record of one set's weight, with the reps done with it. */
export type ExerciseSetWeightRecord = ExercisePersonalBestRecord & {
	reps: number;
};

/** The most reps in one set. */
export type ExerciseRepsRecord = Omit<ExercisePersonalBestRecord, "value"> & {
	reps: number;
	/** In `unit`; 0 for a plain set. */
	addedWeight: number;
};

/** Which records an exercise has depends on its load type. */
export type ExercisePersonalBests = { totalSessions: number } & (
	| {
			loadType: "external";
			maxWeight: ExercisePersonalBestRecord | null;
			bestE1rm: ExercisePersonalBestRecord | null;
			bestSetVolume: ExercisePersonalBestRecord | null;
	  }
	| {
			loadType: "assisted";
			leastAssistance: ExerciseSetWeightRecord | null;
	  }
	| {
			loadType: "bodyweight";
			heaviestAddedWeight: ExerciseSetWeightRecord | null;
			mostReps: ExerciseRepsRecord | null;
	  }
);

export type ExerciseHistorySetDto = {
	id: string;
	type: string;
	reps: number;
	weight: number;
	weightUnit: string;
	repetitionUnit: string;
	completed: boolean;
};

export type ExerciseHistorySessionDto = {
	sessionId: string;
	sessionName: string;
	date: string;
	sets: ExerciseHistorySetDto[];
	bestWeight: number;
	bestE1rm: number;
	totalVolume: number;
	/** True only for the session that holds the all-time Est. 1RM record. */
	holdsE1rmRecord: boolean;
};

/** An exercise with points on the assisted progress chart. */
export type AssistedProgressExercise = ExerciseLink & {
	/** Says whether its points' weights are assistance or added weight. */
	loadType: "assisted" | "bodyweight";
};

/** The set that represents one exercise in one session. */
export type AssistedProgressPoint = {
	sessionId: string;
	date: string;
	exerciseId: string;
	/** Assistance or added weight, never negative; 0 for a plain set. */
	weight: number;
	reps: number;
};

/** Progress from the assisted versions of an exercise to the exercise itself. */
export type AssistedProgress = {
	/** The unit of every weight. */
	unit: string;
	/** The unassisted exercise first. Those without a point are left out. */
	exercises: AssistedProgressExercise[];
	/** Oldest first, and within a session the unassisted exercise last. */
	points: AssistedProgressPoint[];
};

export type ExerciseHistoryResponse = {
	exerciseId: string;
	personalBests: ExercisePersonalBests;
	/** The newest sessions only. */
	sessions: ExerciseHistorySessionDto[];
	/** Covers every session. Left out when there is nothing to chart. */
	assistedProgress?: AssistedProgress;
};

export type LastPerformanceSetDto = {
	order: number;
	type: string;
	reps: number;
	weight: number;
	weightUnit: string;
	repetitionUnit: string;
};

export type ExerciseLastPerformance = {
	sessionId: string;
	sessionName: string;
	date: string;
	sets: LastPerformanceSetDto[];
};

export type LastPerformanceResponse = Record<string, ExerciseLastPerformance>;

export type WeeklyVolumeBucket = {
	weekStart: string;
	label: string;
	sessions: number;
	sets: number;
	volume: number;
};

export type MuscleGroupDistributionItem = {
	muscleGroupId: string;
	name: string;
	sets: number;
	percentage: number;
};

export type PersonalRecordMetric = {
	value: number;
	date: string;
	sessionId: string;
};

/** A record of one set's weight, with the reps done with it. */
export type SetWeightRecordMetric = PersonalRecordMetric & { reps: number };

/** The most reps in one set. */
export type RepsRecordMetric = Omit<PersonalRecordMetric, "value"> & {
	reps: number;
	/** In the record's `unit`; 0 for a plain set. */
	addedWeight: number;
};

/**
 * Which record metrics an exercise has depends on its load type. A bodyweight
 * exercise has at least one of its two.
 */
export type PersonalRecordItem = {
	exerciseId: string;
	exerciseName: string;
	unit: string;
} & (
	| {
			loadType: "external";
			heaviestWeight: PersonalRecordMetric;
			estimated1RM: PersonalRecordMetric;
			setVolume: PersonalRecordMetric;
	  }
	| {
			loadType: "assisted";
			leastAssistance: SetWeightRecordMetric;
	  }
	| {
			loadType: "bodyweight";
			heaviestAddedWeight: SetWeightRecordMetric | null;
			mostReps: RepsRecordMetric | null;
	  }
);

export type DashboardAnalytics = {
	weeklyVolume: WeeklyVolumeBucket[];
	muscleGroupDistribution: MuscleGroupDistributionItem[];
	personalRecords: PersonalRecordItem[];
	sessionPrCounts: Record<string, number>;
	primaryWeightUnit: string;
	totalVolume30d: number;
};

export type ImportDataResult = {
	importedSessions: number;
	importedRoutines: number;
	createdExercises: number;
};
