import type { UseQueryResult } from "@tanstack/react-query";
import { type ReactNode, useId, useRef } from "react";
import { type RetryableQuery, useQueryRetry } from "@/hooks/use-inline-retry";
import type { DashboardStats } from "@/lib/types";
import { SectionError } from "./SectionError";

const metrics = [
	["Sessions this week", "thisWeekSessions"],
	["Total sessions", "totalSessions"],
	["Day streak", "currentStreak"],
	["Routines", "totalRoutines"],
] as const satisfies ReadonlyArray<readonly [string, keyof DashboardStats]>;

/** The summary metrics; unknown values stay unknown rather than reading as zero. */
export function TrainingSummary({
	query,
}: {
	query: RetryableQuery &
		Pick<UseQueryResult<DashboardStats>, "data" | "isLoading">;
}): ReactNode {
	const headingId = useId();
	// The heading is for screen readers only, so focus lands on the visible card
	const sectionRef = useRef<HTMLElement>(null);
	const { shown, busy, retryRef, retry } = useQueryRetry(query, {
		focusRef: sectionRef,
	});
	const { data: stats, isLoading } = query;
	let content: ReactNode;
	if (isLoading && !shown) {
		content = (
			<div
				role="status"
				aria-label="Loading training summary"
				className="grid grid-cols-2 gap-3 sm:grid-cols-4"
			>
				{metrics.map(([label]) => (
					<div
						key={label}
						className="h-14 animate-pulse rounded-inset bg-muted"
					/>
				))}
			</div>
		);
	} else if (shown || !stats) {
		content = (
			<SectionError
				message="Couldn't load your training summary."
				retryRef={retryRef}
				busy={busy}
				onRetry={() => void retry()}
			/>
		);
	} else {
		content = (
			<dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
				{metrics.map(([label, key]) => (
					<div key={key} className="min-w-0">
						<dt className="text-tempo-caption text-muted-foreground">
							{label}
						</dt>
						<dd className="text-tempo-title tempo-numeric">{stats[key]}</dd>
					</div>
				))}
			</dl>
		);
	}
	return (
		<section
			ref={sectionRef}
			aria-labelledby={headingId}
			tabIndex={-1}
			className="tempo-focus rounded-card border bg-card p-4"
		>
			<h2 id={headingId} className="sr-only">
				Training summary
			</h2>
			{content}
		</section>
	);
}

export default TrainingSummary;
