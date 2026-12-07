import { Trophy } from "lucide-react";
import type { ReactNode } from "react";

/** Blue trophy-plus-text cue for an actual personal record. */
export function PersonalRecordBadge({
	children = "PR",
	className,
}: {
	children?: ReactNode;
	className?: string;
}): ReactNode {
	return (
		<span
			// Not merged with `cn`: tailwind-merge treats the Tempo type size as a
			// text color and would drop it.
			className={`inline-flex items-center gap-1 rounded-full bg-progress-bg px-2 py-0.5 text-tempo-caption font-bold text-progress-fg ${className ?? ""}`}
		>
			<Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
			<span>{children}</span>
		</span>
	);
}
