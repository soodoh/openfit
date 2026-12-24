import type { Role, Theme } from "@/db/schema/user-data";
import type { WorkoutSetGroup } from "@/lib/contracts/set-group";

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

export type RoutineDto = {
	id: string;
	userId: string;
	name: string;
	description: string | null;
	createdAt: string;
	updatedAt: string;
	routineDays: RoutineDayDto[];
};

export type RoutineQueryDto = Omit<
	RoutineDto,
	"createdAt" | "updatedAt" | "routineDays"
> & {
	createdAt: string;
	updatedAt: string;
	routineDays: Array<
		Omit<RoutineDayDto, "createdAt" | "updatedAt"> & {
			createdAt: string;
			updatedAt: string;
		}
	>;
};

export type RoutineRelationDto = {
	id: string;
	userId: string;
	name: string;
	description: string | null;
	createdAt: string;
	updatedAt: string;
};

export type RoutineRelationResult = Omit<
	RoutineRelationDto,
	"createdAt" | "updatedAt"
> & {
	createdAt: Date;
	updatedAt: Date;
};

export type RoutineDayDto = {
	id: string;
	routineId: string;
	userId: string;
	description: string;
	createdAt: string;
	updatedAt: string;
	weekdays: number[];
	routine?: RoutineRelationDto | null;
	setGroups?: WorkoutSetGroup[];
};

export type RoutineDayResult = Omit<
	RoutineDayDto,
	"createdAt" | "updatedAt" | "routine"
> & {
	createdAt: Date;
	updatedAt: Date;
	routine?: RoutineRelationResult | null;
};

export type RoutineDaySearchDto = Omit<
	RoutineDayDto,
	"createdAt" | "updatedAt" | "routine"
> & {
	createdAt: string;
	updatedAt: string;
	routine: RoutineRelationDto | null | undefined;
};

export type RoutineDaySearchResult = Omit<
	RoutineDaySearchDto,
	"createdAt" | "updatedAt" | "routine"
> & {
	createdAt: Date;
	updatedAt: Date;
	routine: RoutineRelationResult | null | undefined;
};

export type RoutineDayDetailDto = Omit<RoutineDaySearchDto, "setGroups"> & {
	setGroups: WorkoutSetGroup[];
};

export type RoutineDayDetailResult = Omit<
	RoutineDayDetailDto,
	"createdAt" | "updatedAt" | "routine"
> & {
	createdAt: Date;
	updatedAt: Date;
	routine: RoutineRelationResult | null | undefined;
};

export type RoutineResult = Omit<
	RoutineDto,
	"createdAt" | "updatedAt" | "routineDays"
> & {
	createdAt: Date;
	updatedAt: Date;
	routineDays: RoutineDayResult[];
};

export type RoutineQueryResult = Omit<
	RoutineQueryDto,
	"createdAt" | "updatedAt" | "routineDays"
> & {
	createdAt: Date;
	updatedAt: Date;
	routineDays: RoutineDayResult[];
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

export type SessionResult = {
	id: string;
	userId: string;
	name: string;
	createdAt: string;
	updatedAt: string;
	startTime: string;
	endTime: string | null;
	impression: number | null;
	notes: string;
	templateId: string | null;
	setGroups: WorkoutSetGroup[];
};

/**
 * What a change to a workout's sets or set groups returns: the full session or
 * routine day, as its own GET returns it.
 */
export type WorkoutResult = SessionResult | RoutineDayDetailDto;

export type UserProfileBaseResult = {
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

export type ExercisePersonalBests = {
	maxWeight: ExercisePersonalBestRecord | null;
	bestE1rm: ExercisePersonalBestRecord | null;
	bestSetVolume: ExercisePersonalBestRecord | null;
	totalSessions: number;
};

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

export type ExerciseHistoryResponse = {
	exerciseId: string;
	personalBests: ExercisePersonalBests;
	sessions: ExerciseHistorySessionDto[];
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

export type PersonalRecordItem = {
	exerciseId: string;
	exerciseName: string;
	unit: string;
	heaviestWeight: PersonalRecordMetric;
	estimated1RM: PersonalRecordMetric;
	setVolume: PersonalRecordMetric;
};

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
