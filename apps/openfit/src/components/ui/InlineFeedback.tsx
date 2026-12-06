import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Keep the live region mounted when empty so a later update can be announced. */
export function InlineFeedback({
	id,
	message,
	error = false,
	action,
}: {
	id?: string;
	message?: string;
	error?: boolean;
	/** Put recovery outside of the live region. */
	action?: ReactNode;
}) {
	return (
		<div
			className={cn(
				!message && !action
					? "sr-only"
					: error &&
							"rounded-inset bg-destructive-bg px-3 py-2 text-destructive-fg",
			)}
		>
			<p
				id={id}
				role="status"
				aria-atomic="true"
				className="flex items-start gap-2 text-sm"
			>
				{error && message && (
					<AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
				)}
				{message}
			</p>
			{action}
		</div>
	);
}
