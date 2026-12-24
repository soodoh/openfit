import { describe, expectTypeOf, it } from "vitest";
import type {
	ExerciseResult,
	GymDto,
	GymResult,
	LookupResult,
	MutationIdResult,
	MutationSuccessResult,
	SessionResult,
	UserProfileBaseResult,
	UserProfileResult,
	WorkoutResult,
	WorkoutSetGroupMutationResult,
	WorkoutSetMutationResult,
} from "@/lib/api-types";
import type { SetGroupType, SetType } from "@/lib/types";
import type {
	useAdminCreateExercise,
	useAdminDeleteExercise,
	useAdminUpdateExercise,
	useCreateLookup,
	useDeleteLookup,
	useUpdateLookup,
	useUpdateUserRole,
} from "./use-admin-mutations";
import type {
	useCreateGym,
	useDeleteGym,
	useUpdateGym,
} from "./use-gym-mutations";
import type {
	useCreateSession,
	useDeleteSession,
	useFinishSession,
	useUpdateSession,
} from "./use-session-mutations";
import type {
	useBulkEditSetGroup,
	useCreateSetGroup,
	useDeleteSetGroup,
	useReorderSetGroups,
	useReplaceExercise,
	useUpdateSetGroup,
} from "./use-set-group-mutations";
import type {
	useCreateSet,
	useDeleteSet,
	useReorderSets,
	useRestoreSet,
	useUpdateSet,
} from "./use-set-mutations";
import type {
	useSetDefaultGym,
	useUpdateUserProfile,
} from "./use-user-profile-mutations";

describe("mutation contracts", () => {
	it("uses honest shared result types for raw mutation payloads", () => {
		expectTypeOf<GymDto["equipmentIds"]>().toEqualTypeOf<string[]>();
		expectTypeOf<SessionResult["createdAt"]>().toEqualTypeOf<string>();
		expectTypeOf<
			SessionResult["setGroups"][number]["sets"][number]["exercise"]
		>().toEqualTypeOf<(ExerciseResult & { imageUrl: string | null }) | null>();
		expectTypeOf<
			SessionResult["setGroups"][number]["sets"][number]["repetitionUnit"]
		>().toEqualTypeOf<LookupResult | null>();
		expectTypeOf<
			WorkoutSetGroupMutationResult["createdAt"]
		>().toEqualTypeOf<string>();
		expectTypeOf<WorkoutSetGroupMutationResult["comment"]>().toEqualTypeOf<
			string | null
		>();
		expectTypeOf<
			WorkoutSetMutationResult["createdAt"]
		>().toEqualTypeOf<string>();
		expectTypeOf<
			WorkoutSetMutationResult["exercise"]
		>().toEqualTypeOf<ExerciseResult | null>();
		expectTypeOf<
			WorkoutSetMutationResult["weightUnit"]
		>().toEqualTypeOf<LookupResult | null>();
		expectTypeOf<
			UserProfileResult["defaultGym"]
		>().toEqualTypeOf<GymResult | null>();
		expectTypeOf<
			UserProfileResult["defaultRepetitionUnit"]
		>().toEqualTypeOf<LookupResult | null>();

		expectTypeOf<ReturnType<typeof useUpdateUserRole>["data"]>().toEqualTypeOf<
			UserProfileBaseResult | undefined
		>();
		expectTypeOf<
			ReturnType<typeof useAdminCreateExercise>["data"]
		>().toEqualTypeOf<MutationIdResult | undefined>();
		expectTypeOf<
			ReturnType<typeof useAdminUpdateExercise>["data"]
		>().toEqualTypeOf<MutationSuccessResult | undefined>();
		expectTypeOf<
			ReturnType<typeof useAdminDeleteExercise>["data"]
		>().toEqualTypeOf<MutationSuccessResult | undefined>();
		expectTypeOf<ReturnType<typeof useCreateLookup>["data"]>().toEqualTypeOf<
			MutationIdResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useUpdateLookup>["data"]>().toEqualTypeOf<
			MutationSuccessResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useDeleteLookup>["data"]>().toEqualTypeOf<
			MutationSuccessResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useCreateGym>["data"]>().toEqualTypeOf<
			GymDto | undefined
		>();
		expectTypeOf<ReturnType<typeof useUpdateGym>["data"]>().toEqualTypeOf<
			GymDto | undefined
		>();
		expectTypeOf<ReturnType<typeof useDeleteGym>["data"]>().toEqualTypeOf<
			MutationSuccessResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useCreateSession>["data"]>().toEqualTypeOf<
			SessionResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useUpdateSession>["data"]>().toEqualTypeOf<
			SessionResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useDeleteSession>["data"]>().toEqualTypeOf<
			MutationSuccessResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useFinishSession>["data"]>().toEqualTypeOf<
			SessionResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useCreateSetGroup>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useUpdateSetGroup>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useDeleteSetGroup>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<
			ReturnType<typeof useReorderSetGroups>["data"]
		>().toEqualTypeOf<WorkoutResult | undefined>();
		expectTypeOf<ReturnType<typeof useReplaceExercise>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<
			ReturnType<typeof useBulkEditSetGroup>["data"]
		>().toEqualTypeOf<WorkoutResult | undefined>();
		expectTypeOf<ReturnType<typeof useCreateSet>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useUpdateSet>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useDeleteSet>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useRestoreSet>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<ReturnType<typeof useReorderSets>["data"]>().toEqualTypeOf<
			WorkoutResult | undefined
		>();
		expectTypeOf<
			ReturnType<typeof useUpdateUserProfile>["data"]
		>().toEqualTypeOf<UserProfileResult | undefined>();
		expectTypeOf<ReturnType<typeof useSetDefaultGym>["data"]>().toEqualTypeOf<
			UserProfileResult | undefined
		>();
	});

	it("only accepts known set types and set group types", () => {
		type Input<Hook extends () => { mutate: (input: never) => void }> =
			Parameters<ReturnType<Hook>["mutate"]>[0];

		expectTypeOf<Input<typeof useCreateSet>["type"]>().toEqualTypeOf<
			SetType | undefined
		>();
		expectTypeOf<Input<typeof useUpdateSet>["type"]>().toEqualTypeOf<
			SetType | undefined
		>();
		expectTypeOf<
			Input<typeof useRestoreSet>["set"]["type"]
		>().toEqualTypeOf<SetType>();
		expectTypeOf<
			Input<typeof useRestoreSet>["setGroup"]["type"]
		>().toEqualTypeOf<SetGroupType>();
		expectTypeOf<Input<typeof useCreateSetGroup>["type"]>().toEqualTypeOf<
			SetGroupType | undefined
		>();
		expectTypeOf<Input<typeof useUpdateSetGroup>["type"]>().toEqualTypeOf<
			SetGroupType | undefined
		>();
	});
});
