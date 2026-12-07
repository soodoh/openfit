import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";

/** A failed load with inline recovery, never shown as empty data. */
export function SectionError({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}): ReactNode {
	return (
		<div className="mt-3">
			<InlineFeedback
				error
				message={message}
				action={
					<Button variant="outline" className="mt-2" onClick={onRetry}>
						Try again
					</Button>
				}
			/>
		</div>
	);
}

export default SectionError;
