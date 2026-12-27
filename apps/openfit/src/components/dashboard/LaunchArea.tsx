import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import dayjs from "dayjs";
import {
	ArrowRight,
	ChevronRight,
	ClipboardList,
	Loader2,
	Play,
} from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { ResumeWorkoutLink } from "@/components/layout/Header";
import { CreateSessionButton } from "@/components/sessions/CreateSession";
import { Button } from "@/components/ui/Button";
import { type RetryableQuery, useQueryRetry } from "@/hooks/use-inline-retry";
import type { TodayWorkout, WorkoutSession } from "@/lib/types";
import { SectionError } from "./SectionError";

type QueryState<T> = RetryableQuery &
	Pick<UseQueryResult<T>, "data" | "isLoading">;

function plural(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function ScheduledWorkout({
	day,
	emphasized,
	inProgress,
	startable,
	starting,
	onStart,
}: {
	day: TodayWorkout;
	emphasized: boolean;
	inProgress: boolean;
	startable: boolean;
	starting: boolean;
	onStart: () => void;
}): ReactNode {
	const details = [
		day.routineName,
		plural(day.exerciseCount, "exercise"),
		plural(day.setCount, "set"),
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<li className="flex min-w-0 items-center gap-2.5 rounded-control border bg-card p-3">
			<span className="hidden size-10 shrink-0 items-center justify-center rounded-control bg-accent text-accent-foreground min-[381px]:flex">
				<ClipboardList className="size-5" aria-hidden="true" />
			</span>
			<div className="min-w-0 flex-1 wrap-anywhere">
				<p className="text-tempo-body font-bold">{day.description}</p>
				<p className="text-tempo-caption text-muted-foreground">{details}</p>
			</div>
			{inProgress ? (
				<span className="shrink-0 rounded-full bg-progress-bg px-2.5 py-1 text-tempo-caption text-progress-fg">
					In progress
				</span>
			) : (
				<Button
					variant={emphasized ? "default" : "outline"}
					disabled={!startable}
					onClick={onStart}
					className="shrink-0"
				>
					{starting ? (
						<Loader2 className="animate-spin" aria-hidden="true" />
					) : null}
					Start<span className="sr-only"> {day.description}</span>
					{starting ? null : <ArrowRight aria-hidden="true" />}
				</Button>
			)}
		</li>
	);
}

/**
 * Today's scheduled workouts, the workout in progress, and the ways to start.
 * Only one workout runs at a time, so every start waits for the active check.
 */
export function LaunchArea({
	today,
	current,
	firstWorkout,
	startingDayId,
	onStart,
}: {
	today: QueryState<TodayWorkout[]>;
	current: QueryState<Pick<WorkoutSession, "name" | "templateId">>;
	firstWorkout: boolean;
	startingDayId: string | null;
	onStart: (day: TodayWorkout) => void;
}): ReactNode {
	const headingId = useId();
	const progressId = useId();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const todayRetry = useQueryRetry(today, { focusRef: headingRef });
	const currentRetry = useQueryRetry(current, { focusRef: headingRef });
	const activeSession = current.data;
	// Not `!isError`: a check that never succeeded is pending while refetched
	const activeResolved = current.isSuccess;
	const canStart = activeResolved && !activeSession && startingDayId === null;
	const scheduled = today.data ?? [];
	const hasOtherScheduled = scheduled.some(
		(day) => day.id !== activeSession?.templateId,
	);

	let schedule: ReactNode;
	if (todayRetry.shown) {
		schedule = (
			<SectionError
				message="Couldn't load today's workouts."
				retryRef={todayRetry.retryRef}
				busy={todayRetry.busy}
				onRetry={() => void todayRetry.retry()}
			/>
		);
	} else if (today.isLoading) {
		schedule = (
			<div
				role="status"
				aria-label="Loading today's workouts"
				className="mt-3 grid gap-2 md:grid-cols-2"
			>
				{["first", "second"].map((key) => (
					<div
						key={key}
						className="h-16 animate-pulse rounded-control bg-card"
					/>
				))}
			</div>
		);
	} else if (scheduled.length === 0) {
		schedule = activeSession ? null : firstWorkout ? (
			<div className="mt-2">
				<p className="text-tempo-body font-bold">Log your first workout</p>
				<p className="text-tempo-small text-muted-foreground">
					Start empty, or create a routine to reuse next time.
				</p>
			</div>
		) : (
			<p className="mt-2 text-tempo-small text-muted-foreground">
				No workouts scheduled for today.
			</p>
		);
	} else {
		schedule = (
			<ul className="mt-3 grid gap-2 md:grid-cols-2 md:gap-3">
				{scheduled.map((day, index) => (
					<ScheduledWorkout
						key={day.id}
						day={day}
						emphasized={index === 0}
						inProgress={activeSession?.templateId === day.id}
						startable={canStart}
						starting={startingDayId === day.id}
						onStart={() => onStart(day)}
					/>
				))}
			</ul>
		);
	}

	return (
		<section
			aria-labelledby={headingId}
			className="rounded-card border bg-accent p-4 text-foreground sm:p-5"
		>
			<p className="text-tempo-caption text-muted-foreground">
				{dayjs().format("dddd, MMMM D")}
			</p>
			<h2
				ref={headingRef}
				id={headingId}
				tabIndex={-1}
				className="tempo-focus text-tempo-section"
			>
				Today&apos;s workouts
			</h2>

			{activeSession && (
				<section
					aria-labelledby={progressId}
					className="mt-3 flex flex-wrap items-center gap-2.5 rounded-control bg-progress-bg p-3 text-progress-fg"
				>
					<span className="hidden size-10 shrink-0 items-center justify-center rounded-control border border-current min-[381px]:flex">
						<Play className="size-4" aria-hidden="true" />
					</span>
					<div className="min-w-0 flex-1 wrap-anywhere">
						<p id={progressId} className="text-tempo-caption">
							In progress
						</p>
						<p className="text-tempo-body font-bold">{activeSession.name}</p>
					</div>
					{/* Phones use the shell's Resume above the tabs instead. */}
					<ResumeWorkoutLink />
				</section>
			)}
			{currentRetry.shown && (
				<SectionError
					message="Couldn't check for a workout in progress."
					retryRef={currentRetry.retryRef}
					busy={currentRetry.busy}
					onRetry={() => void currentRetry.retry()}
				/>
			)}

			{schedule}

			{activeSession && hasOtherScheduled && (
				<p className="mt-2 text-tempo-small text-muted-foreground">
					Finish the active workout before starting another.
				</p>
			)}

			<div className="mt-3 flex flex-wrap gap-2">
				{activeResolved && !activeSession && (
					<CreateSessionButton
						label="New workout"
						variant={scheduled.length > 0 ? "outline" : "default"}
						disabled={startingDayId !== null}
					/>
				)}
				<Button asChild variant="ghost">
					<Link to="/routines">
						Browse routines
						<ChevronRight aria-hidden="true" />
					</Link>
				</Button>
			</div>
		</section>
	);
}

export default LaunchArea;
