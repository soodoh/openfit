import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import dayjs from "dayjs";
import { CalendarDays, ChevronRight, Dumbbell } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { PersonalRecordBadge } from "@/components/progress/PersonalRecordBadge";
import { Button } from "@/components/ui/Button";
import { type RetryableQuery, useQueryRetry } from "@/hooks/use-inline-retry";
import { focusOpener } from "@/lib/focus-opener";
import type { DashboardRecentSession } from "@/lib/types";
import { formatWorkoutDuration } from "@/lib/workout-logs";
import { SectionError } from "./SectionError";

function RecentWorkoutRow({
	session,
	prCount,
	onOpen,
}: {
	session: DashboardRecentSession;
	prCount: number | undefined;
	onOpen: () => void;
}): ReactNode {
	const sets = session.setGroups.reduce(
		(total, group) => total + group.sets.length,
		0,
	);
	const details = [
		dayjs(session.startTime).format("MMM D, YYYY"),
		formatWorkoutDuration(session.startTime, session.endTime),
		`${sets} ${sets === 1 ? "set" : "sets"}`,
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<li>
			<button
				type="button"
				onClick={(event) => {
					focusOpener(event);
					onOpen();
				}}
				className="tempo-focus flex min-h-11 w-full items-center gap-2.5 rounded-control border bg-card p-3 text-left hover:bg-muted"
			>
				<span className="hidden size-10 shrink-0 items-center justify-center rounded-control bg-accent text-accent-foreground min-[381px]:flex">
					<Dumbbell className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1 wrap-anywhere">
					<span className="block text-tempo-body font-bold">
						{session.name}
					</span>
					<span className="block text-tempo-caption text-muted-foreground tempo-numeric">
						{details}
					</span>
				</span>
				{prCount ? (
					<PersonalRecordBadge className="shrink-0">
						{prCount} {prCount === 1 ? "PR" : "PRs"}
					</PersonalRecordBadge>
				) : null}
				<ChevronRight
					className="size-4 shrink-0 text-muted-foreground"
					aria-hidden="true"
				/>
			</button>
		</li>
	);
}

/** A short list of finished workouts; each opens the shared workout detail. */
export function RecentWorkouts({
	query,
	prCounts,
	onOpen,
}: {
	query: RetryableQuery &
		Pick<UseQueryResult<DashboardRecentSession[]>, "data" | "isLoading">;
	prCounts: Record<string, number> | undefined;
	onOpen: (sessionId: string) => void;
}): ReactNode {
	const headingId = useId();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const { shown, busy, retryRef, retry } = useQueryRetry(query, {
		focusRef: headingRef,
	});
	const { data: sessions, isLoading } = query;
	const hasHistory = !isLoading && !shown && (sessions?.length ?? 0) > 0;

	let content: ReactNode;
	if (shown) {
		content = (
			<SectionError
				message="Couldn't load recent workouts."
				retryRef={retryRef}
				busy={busy}
				onRetry={() => void retry()}
			/>
		);
	} else if (isLoading) {
		content = (
			<div
				role="status"
				aria-label="Loading recent workouts"
				className="grid gap-2"
			>
				{["first", "second", "third"].map((key) => (
					<div
						key={key}
						className="h-16 animate-pulse rounded-control bg-muted"
					/>
				))}
			</div>
		);
	} else if (!sessions?.length) {
		content = (
			<div className="flex items-start gap-3 rounded-card border border-dashed p-4">
				<span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-muted text-muted-foreground">
					<CalendarDays className="size-5" aria-hidden="true" />
				</span>
				<div>
					<p className="text-tempo-body font-bold">No workouts yet</p>
					<p className="text-tempo-small text-muted-foreground">
						Finished workouts will appear here.
					</p>
				</div>
			</div>
		);
	} else {
		content = (
			<ol className="grid gap-2">
				{sessions.map((session) => (
					<RecentWorkoutRow
						key={session.id}
						session={session}
						prCount={prCounts?.[session.id]}
						onOpen={() => onOpen(session.id)}
					/>
				))}
			</ol>
		);
	}

	return (
		<section aria-labelledby={headingId}>
			<div className="mb-2 flex min-h-11 items-center justify-between gap-2">
				<h2
					ref={headingRef}
					id={headingId}
					tabIndex={-1}
					className="tempo-focus text-tempo-section"
				>
					Recent workouts
				</h2>
				{hasHistory && (
					<Button asChild variant="ghost">
						<Link to="/logs">
							View logs
							<ChevronRight aria-hidden="true" />
						</Link>
					</Button>
				)}
			</div>
			{content}
		</section>
	);
}

export default RecentWorkouts;
