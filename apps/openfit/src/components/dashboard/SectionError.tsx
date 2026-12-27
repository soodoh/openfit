import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";

/**
 * A failed load with inline recovery, never shown as empty data. The button
 * stays enabled for focus while its request is repeated.
 */
export function SectionError({
	message,
	retryRef,
	busy,
	onRetry,
}: {
	message: string;
	retryRef: RefObject<HTMLButtonElement | null>;
	busy: boolean;
	onRetry: () => void;
}): ReactNode {
	return (
		<div className="mt-3">
			<InlineFeedback
				error
				message={message}
				action={
					<Button
						ref={retryRef}
						variant="outline"
						className="mt-2"
						aria-disabled={busy}
						onClick={onRetry}
					>
						Try again
					</Button>
				}
			/>
		</div>
	);
}

export default SectionError;
