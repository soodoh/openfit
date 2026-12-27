import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode, RefObject } from "react";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import type { WorkoutSession } from "@/lib/types";

/**
 * Says that the check for a workout in progress failed, and offers a retry. Only
 * a check that never succeeded counts, so a failed background refetch says
 * nothing. A caller must not start a workout while `hasFailedWithoutData` holds.
 */
export function ActiveWorkoutCheckFeedback({
	check,
	focusRef,
	id,
	needed = true,
}: {
	check: UseQueryResult<WorkoutSession | undefined>;
	/** Takes focus from the retry button once the check succeeds. */
	focusRef: RefObject<HTMLElement | null>;
	id?: string;
	/** False while nothing on screen waits for the check. */
	needed?: boolean;
}): ReactNode {
	const retry = useInlineRetry({
		failed: needed && hasFailedWithoutData(check),
		// Not `data`, which stays undefined when there is no workout in progress
		ready: check.dataUpdatedAt > 0,
		isFetching: check.isFetching,
		refetch: check.refetch,
		focusRef,
	});
	return (
		<RetryFeedback
			id={id}
			state={retry}
			errorText="Could not check for a workout in progress."
			loadingText="Checking for a workout in progress…"
			label="Retry workout check"
		/>
	);
}

export default ActiveWorkoutCheckFeedback;
