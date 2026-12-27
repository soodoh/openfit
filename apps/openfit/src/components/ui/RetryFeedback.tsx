import type { KeyboardEvent, ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { InlineRetryState } from "@/hooks/use-inline-retry";

/**
 * For a retry inside a popover list that closes when its input blurs. Focus stays
 * on the input through a press, and the popover routes Tab by hand.
 */
export type RetryPopover = {
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

/**
 * Says why something isn't shown yet, and offers a retry after a failed load.
 * Keep it mounted while there is nothing to say, so that a later message can be
 * announced.
 */
export function RetryFeedback({
	id,
	state: { failed, retrying, isFetching, retryRef, retry },
	errorText,
	loadingText,
	label,
	pending = false,
	message,
	popover,
}: {
	/** Lets another control be described by the message. */
	id?: string;
	state: InlineRetryState;
	/** What could not be loaded. */
	errorText: string;
	/** What is being loaded. */
	loadingText: string;
	/** The retry button's text. */
	label: string;
	/** Also shows `loadingText`: a load under way that nobody retried. */
	pending?: boolean;
	/** What to say when nothing has failed or is loading. */
	message?: string;
	popover?: RetryPopover;
}): ReactNode {
	return (
		<InlineFeedback
			id={id}
			message={failed ? errorText : retrying || pending ? loadingText : message}
			error={failed}
			action={
				(failed || retrying) && (
					<Button
						ref={retryRef}
						type="button"
						variant="outline"
						size="sm"
						className="mt-2"
						aria-disabled={isFetching || retrying}
						onMouseDown={
							popover ? (event) => event.preventDefault() : undefined
						}
						onKeyDown={popover?.onKeyDown}
						onClick={() => void retry()}
					>
						{label}
					</Button>
				)
			}
		/>
	);
}
