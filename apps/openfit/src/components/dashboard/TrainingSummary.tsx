import { type ReactNode, useId } from "react";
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
	stats,
	isLoading,
	isError,
	onRetry,
}: {
	stats: DashboardStats | undefined;
	isLoading: boolean;
	isError: boolean;
	onRetry: () => void;
}): ReactNode {
	const headingId = useId();
	let content: ReactNode;
	if (isLoading) {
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
	} else if (isError || !stats) {
		content = (
			<SectionError
				message="Couldn't load your training summary."
				onRetry={onRetry}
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
			aria-labelledby={headingId}
			className="rounded-card border bg-card p-4"
		>
			<h2 id={headingId} className="sr-only">
				Training summary
			</h2>
			{content}
		</section>
	);
}

export default TrainingSummary;
