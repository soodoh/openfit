import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UserProfileResult } from "@/lib/api-types";
import type { BodyWeight } from "@/lib/body-weight";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import { saveProfileBodyWeight } from "@/lib/workout-cache";

/** The body weight's two fields are sent together: both `null` to clear. */
type UpdateUserProfileInput = Partial<BodyWeight> & {
	theme?: "light" | "dark" | "system";
	defaultRepetitionUnitId?: string;
	defaultWeightUnitId?: string;
	defaultGymId?: string | null;
};
// Update user profile
async function updateUserProfile(
	input: UpdateUserProfileInput,
): Promise<UserProfileResult> {
	const response = await fetch("/api/user-profile", {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<UserProfileResult>(response, "Failed to update profile");
}
export function useUpdateUserProfile(): UseMutationResult<
	UserProfileResult,
	Error,
	UpdateUserProfileInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateUserProfileInput) =>
			// Clearing it, or saving anything else, changes no workout.
			input.bodyWeight
				? saveProfileBodyWeight(queryClient, () => updateUserProfile(input))
				: updateUserProfile(input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: queryKeys.userProfile.all,
			});
		},
	});
}
// Set default gym
async function setDefaultGym(gymId: string | null): Promise<UserProfileResult> {
	return updateUserProfile({ defaultGymId: gymId });
}
export function useSetDefaultGym(): UseMutationResult<
	UserProfileResult,
	Error,
	string | null
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: setDefaultGym,
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: queryKeys.userProfile.all,
			});
		},
	});
}
