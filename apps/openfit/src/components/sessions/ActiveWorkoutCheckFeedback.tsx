import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode, RefObject } from "react";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import type { WorkoutSession } from "@/lib/types";

/**
 * Whether the check for a workout in progress has ever succeeded. Not
 * `isSuccess`, which a failed background refetch turns off, nor `data`, which
 * stays undefined when there is no workout in progress.
 */
export function hasCheckedForActiveWorkout({
	dataUpdatedAt,
}: Pick<UseQueryResult, "dataUpdatedAt">) {
	return dataUpdatedAt > 0;
}

/**
 * Says that the check for a workout in progress is under way, or that it failed,
 * and offers a retry. Only a check that never succeeded counts, so a background
 * refetch says nothing. A caller must not start a workout until
 * `hasCheckedForActiveWorkout` holds.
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
		ready: hasCheckedForActiveWorkout(check),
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
			// Loading, being retried, or paused offline
			pending={needed && !hasCheckedForActiveWorkout(check)}
		/>
	);
}

export default ActiveWorkoutCheckFeedback;
