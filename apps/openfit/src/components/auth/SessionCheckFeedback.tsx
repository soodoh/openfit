import type { ReactNode, RefObject } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { useInlineRetry } from "@/hooks/use-inline-retry";

/**
 * For a view that stays usable while the session is unknown, in which it shows
 * what a guest sees. `SessionCheckError` replaces a page that can't.
 */
export function SessionCheckFeedback({
	focusRef,
	className,
}: {
	/** Takes focus once the check answers, if Retry has it. */
	focusRef: RefObject<HTMLElement | null>;
	className?: string;
}): ReactNode {
	const { sessionCheckFailed, sessionCheckRetrying, retrySessionCheck } =
		useAuth();
	const sessionUnknown = sessionCheckFailed || sessionCheckRetrying;
	const state = useInlineRetry({
		failed: sessionUnknown,
		ready: !sessionUnknown,
		isFetching: sessionCheckRetrying,
		refetch: async () => {
			await retrySessionCheck();
			// The auth state says how it went
			return { isSuccess: false };
		},
		focusRef,
	});

	return (
		<div className={className}>
			<RetryFeedback
				state={state}
				errorText="Could not check your session."
				loadingText="Checking your session…"
				label="Retry session check"
			/>
		</div>
	);
}
