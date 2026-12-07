import type { ReactNode } from "react";

/** Section-level message used instead of an empty chart. */
export function ChartEmptyState({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}): ReactNode {
	return (
		<div className="rounded-inset bg-muted px-3 py-4 text-tempo-small text-muted-foreground">
			<p className="font-semibold text-foreground">{title}</p>
			<p>{children}</p>
		</div>
	);
}
