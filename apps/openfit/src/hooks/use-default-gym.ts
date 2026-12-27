import type { RefObject } from "react";
import { useUserProfile } from "@/hooks";
import { useInlineRetry } from "@/hooks/use-inline-retry";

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
	const { retryRef, retrying, retry } = useInlineRetry({
		// Choosing a gym or All Equipment leaves no profile to wait for
		ready: !awaitingDefaultGym,
		isFetching: profile.isFetching,
		refetch: profile.refetch,
		focusRef,
		resetKey: chosenGymId,
	});
	return {
		gymId: chosenGymId ?? profile.data?.defaultGymId ?? undefined,
		awaitingDefaultGym,
		failed: awaitingDefaultGym && profile.isError && !retrying,
		isFetching: profile.isFetching,
		retryRef,
		retrying,
		retry,
	};
}
