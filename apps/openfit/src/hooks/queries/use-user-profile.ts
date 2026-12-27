import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type { UserProfileWithDefaults } from "@/lib/types";

// Fetch user profile, which is null without a session or a profile
async function fetchUserProfile(): Promise<UserProfileWithDefaults | null> {
	const response = await fetch("/api/user-profile");
	return fetchJson<UserProfileWithDefaults | null>(
		response,
		"Failed to fetch user profile",
	);
}
// Hook for user profile
export function useUserProfile(options?: {
	enabled?: boolean;
}): UseQueryResult<UserProfileWithDefaults | null> {
	return useQuery({
		queryKey: queryKeys.userProfile.current(),
		queryFn: fetchUserProfile,
		enabled: options?.enabled ?? true,
	});
}

export default useUserProfile;
