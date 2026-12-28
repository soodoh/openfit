// Type definitions for the application
// Re-exports Drizzle schema types and defines API response shapes
import type {
	Gym as DbGym,
	UserProfile as DbUserProfile,
	Role,
	Theme,
} from "@/db/schema/user-data";
import {
	type SetGroupType as DbSetGroupType,
	type SetType as DbSetType,
	SetGroupTypeEnum,
	SetTypeEnum,
} from "@/db/schema/workout-types";

export type {
	AdminPage as PaginatedResponse,
	DashboardAnalytics,
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
	ExerciseHistorySetDto,
	ExerciseLastPerformance,
	ExercisePersonalBestRecord,
	ExercisePersonalBests,
	ImportDataResult,
	LastPerformanceResponse,
	LastPerformanceSetDto,
	MuscleGroupDistributionItem,
	PersonalRecordItem,
	PersonalRecordMetric,
	WeeklyVolumeBucket,
} from "./api-types";

// Re-export base types from DB schema
export type { DbUserProfile as UserProfile };
// Re-export enum values with expected names
export const SetType = SetTypeEnum;
export type SetType = DbSetType;
export const SetGroupType = SetGroupTypeEnum;
export type SetGroupType = DbSetGroupType;
/** The most sets one request can add. */
export const MAX_SETS_PER_ADD = 20;
// Reference types — optional createdAt since API responses may omit it
export type LookupItem = {
	id: string;
	name: string;
};
export type ReferenceLookup = LookupItem & {
	createdAt?: Date;
	/** Retired by the Exercise catalog: offer it only where it is in use. */
	retired?: boolean;
};
export type RepetitionUnit = ReferenceLookup;
export type WeightUnit = ReferenceLookup;
export type Equipment = ReferenceLookup;
export type MuscleGroup = ReferenceLookup;
export type Category = ReferenceLookup;
export type AdminLookup = ReferenceLookup & {
	/** From the Exercise catalog, so it can't be renamed or deleted. */
	builtIn: boolean;
};
export type AdminPaginationParams = {
	page: number;
	pageSize: number;
	search?: string;
};
// Extended types for API response shapes (computed fields from junction tables)
export type Gym = {
	equipmentIds: string[];
} & DbGym;
// View mode constant (UI-only, not in DB)
export const ListView = {
	EditTemplate: "EditTemplate",
	CurrentSession: "CurrentSession",
	ViewSession: "ViewSession",
} as const;
export type ListView = (typeof ListView)[keyof typeof ListView];
// ID type aliases (just strings, preserves readability)
export type ExerciseId = string;
export type RoutineDayId = string;
export type EquipmentId = string;
export type MuscleGroupId = string;
export type CategoryId = string;
export type GymId = string;
// Complex types with relations
export type {
	AdminExercise,
	ExerciseDetail,
	ExerciseSummary,
} from "@/lib/contracts/exercise";
export type { Routine } from "@/lib/contracts/routine";
export type { RoutineDay } from "@/lib/contracts/routine-day";
export type {
	WorkoutSession,
	WorkoutSessionSummary,
} from "@/lib/contracts/session";
export type { WorkoutSet } from "@/lib/contracts/set";
export type { WorkoutSetGroup } from "@/lib/contracts/set-group";
export type Units = {
	repetitionUnits: RepetitionUnit[];
	weightUnits: WeightUnit[];
};
export type DashboardStats = {
	totalSessions: number;
	totalRoutines: number;
	thisWeekSessions: number;
	currentStreak: number;
};
export type TodayWorkout = {
	id: string;
	routineId: string;
	routineName: string;
	description: string;
	weekdays: number[];
	exerciseCount: number;
	setCount: number;
};
export type DashboardRecentSession = {
	id: string;
	name: string;
	startTime: Date | string;
	endTime: Date | string | null | undefined;
	impression: number | null | undefined;
	setGroups: Array<{
		id: string;
		type: string;
		order: number;
		sets: Array<{
			id: string;
			exerciseId: string;
			exercise:
				| {
						id: string;
						name: string;
						imageUrl: string | null | undefined;
				  }
				| null
				| undefined;
		}>;
	}>;
};
export type UserProfileWithDefaults = Omit<
	DbUserProfile,
	| "role"
	| "theme"
	| "defaultRepetitionUnitId"
	| "defaultWeightUnitId"
	| "defaultGymId"
> & {
	role: Role;
	theme: Theme;
	defaultRepetitionUnitId: string | null | undefined;
	defaultWeightUnitId: string | null | undefined;
	defaultGymId: string | null | undefined;
	defaultRepetitionUnit: LookupItem | null | undefined;
	defaultWeightUnit: LookupItem | null | undefined;
	defaultGym: LookupItem | null | undefined;
};
export type AdminUserWithProfile = {
	id: string;
	userId: string;
	email: string;
	role: Role;
};
// Backwards-compat aliases
export type GymWithEquipment = Gym;
