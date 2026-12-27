import type { RefObject } from "react";
import { useUserProfile } from "@/hooks";
import { useQueryRetry } from "@/hooks/use-inline-retry";

/**
 * The gym to filter exercises by: the chosen one, or else the user's default
 * gym. While `awaitingDefaultGym` is true that isn't known, so a list would be
 * unfiltered: show none.
 */
export function useDefaultGym(
	chosenGymId: string | undefined,
	focusRef: RefObject<HTMLElement | null>,
) {
	const profile = useUserProfile();
	const awaitingDefaultGym =
		chosenGymId === undefined && profile.data === undefined;
	const profileRetry = useQueryRetry(profile, {
		focusRef,
		// Choosing a gym or All Equipment leaves no profile to wait for
		needed: chosenGymId === undefined,
		resetKey: chosenGymId,
	});
	return {
		gymId: chosenGymId ?? profile.data?.defaultGymId ?? undefined,
		awaitingDefaultGym,
		...profileRetry,
	};
}
