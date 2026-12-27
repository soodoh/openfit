import { createFileRoute } from "@tanstack/react-router";
import dayjs from "dayjs";
import { CalendarDays, List, Loader2, Search, X } from "lucide-react";
import { type RefObject, useMemo, useRef, useState } from "react";
import {
	LogsCalendar,
	workoutCountLabel,
} from "@/components/logs/LogsCalendar";
import { CreateSessionButton } from "@/components/sessions/CreateSession";
import { EditSessionModal } from "@/components/sessions/EditSessionModal";
import { ResumeSessionButton } from "@/components/sessions/ResumeSessionButton";
import { SessionSummaryCard } from "@/components/sessions/SessionSummaryCard";
import { WorkoutDetailDialog } from "@/components/sessions/WorkoutDetailDialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import {
	useCurrentSession,
	useSessions,
	useSessionsByDateRange,
} from "@/hooks";
import { type RetryableQuery, useInlineRetry } from "@/hooks/use-inline-retry";
import {
	calendarDays,
	filterWorkouts,
	isRatingFilter,
	RATING_FILTER_OPTIONS,
	type RatingFilter,
	selectionForMonth,
} from "@/lib/workout-logs";

type LogsView = "calendar" | "list";

function EmptyState() {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-20 h-20 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mb-6">
				<CalendarDays className="w-10 h-10 text-primary/70 dark:text-foreground" />
			</div>
			<h3 className="text-xl font-semibold text-foreground mb-2">
				No workout logs yet
			</h3>
			<p className="text-muted-foreground text-center max-w-md mb-6">
				Start your first workout session to begin tracking your fitness journey.
				Log your exercises, track progress, and build consistent habits.
			</p>
		</div>
	);
}
function FilteredEmptyState({ onClear }: { onClear: () => void }) {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
				<Search className="w-8 h-8 text-muted-foreground/60" />
			</div>
			<h3 className="text-lg font-medium text-foreground mb-1">
				No sessions found
			</h3>
			<p className="text-muted-foreground text-center text-sm mb-4">
				No workout sessions match your search or rating filter.
			</p>
			<Button type="button" variant="outline" size="sm" onClick={onClear}>
				Clear filters
			</Button>
		</div>
	);
}

/** The error and Retry that stand in for workouts that never loaded. */
function useWorkoutsRetry(
	query: RetryableQuery,
	{
		focusRef,
		resetKey,
	}: { focusRef: RefObject<HTMLElement | null>; resetKey?: string },
) {
	const state = useInlineRetry({
		// Not `data`, which is the previous month while a failed one is refetched
		failed: query.dataUpdatedAt === 0 && query.errorUpdateCount > 0,
		ready: query.dataUpdatedAt > 0,
		isFetching: query.isFetching,
		refetch: query.refetch,
		focusRef,
		resetKey,
	});
	return { state, unavailable: state.failed || state.retrying };
}

const RETRY_TEXT = {
	errorText: "Could not load your workouts.",
	loadingText: "Loading workouts…",
	label: "Retry loading workouts",
};

function LogsPage() {
	const today = dayjs();
	const [view, setView] = useState<LogsView>("calendar");
	const [month, setMonth] = useState(() => today.startOf("month"));
	const [selectedDay, setSelectedDay] = useState(() => today.startOf("day"));
	const [searchQuery, setSearchQuery] = useState("");
	const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
	const [detailId, setDetailId] = useState<string | undefined>(undefined);
	const [addDay, setAddDay] = useState<dayjs.Dayjs | undefined>(undefined);
	const lastOpenedId = useRef<string | undefined>(undefined);
	const results = useRef<HTMLDivElement>(null);
	const dayHeading = useRef<HTMLHeadingElement>(null);
	const listHeading = useRef<HTMLHeadingElement>(null);

	const days = calendarDays(month);
	const rangeStart = days[0];
	const rangeEnd = days[days.length - 1].endOf("day");
	const calendarQuery = useSessionsByDateRange(
		rangeStart.valueOf(),
		rangeEnd.valueOf(),
		{ enabled: view === "calendar", keepPrevious: true },
	);
	const listQuery = useSessions({ enabled: view === "list" });
	// biome-ignore lint/plugin: no Resume button, and the workout in progress is not marked "In Progress" or offered to continue
	const { data: currentSession } = useCurrentSession();

	const calendarRetry = useWorkoutsRetry(calendarQuery, {
		focusRef: dayHeading,
		resetKey: month.format("YYYY-MM"),
	});
	const listRetry = useWorkoutsRetry(listQuery, { focusRef: listHeading });

	const hasActiveFilters =
		searchQuery.trim().length > 0 || ratingFilter !== "all";
	const clearFilters = () => {
		setSearchQuery("");
		setRatingFilter("all");
	};
	const calendarWorkouts = useMemo(
		() => filterWorkouts(calendarQuery.data ?? [], searchQuery, ratingFilter),
		[calendarQuery.data, searchQuery, ratingFilter],
	);
	const listWorkouts = useMemo(
		() => filterWorkouts(listQuery.data ?? [], searchQuery, ratingFilter),
		[listQuery.data, searchQuery, ratingFilter],
	);

	// A stable date keeps the create form from resetting while it is open.
	const addDayStart = useMemo(
		() => addDay?.hour(9).minute(0).second(0).toDate(),
		[addDay],
	);
	const changeMonth = (next: dayjs.Dayjs) => {
		setMonth(next.startOf("month"));
		setSelectedDay(selectionForMonth(next, dayjs()));
	};
	const openDetail = (id: string) => {
		lastOpenedId.current = id;
		setDetailId(id);
	};
	// Return to the summary that opened detail; if an edit moved or filtered it out, keep the
	// browsing context and land on the selected day (or the list) instead.
	const restoreFocus = (event: Event) => {
		event.preventDefault();
		const id = lastOpenedId.current;
		const summary = id
			? results.current?.querySelector<HTMLElement>(
					`[data-workout-id="${CSS.escape(id)}"] button`,
				)
			: null;
		const target =
			summary ??
			(view === "calendar" ? dayHeading.current : listHeading.current);
		target?.focus();
	};

	return (
		<div className="min-h-[calc(100vh-4rem)]">
			<div className="border-b border-border/50 bg-linear-to-b from-accent/5 to-transparent">
				<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-6 sm:py-8">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
								Workout Logs
							</h1>
							<p className="text-muted-foreground mt-1 hidden sm:block">
								Track your progress and review past sessions
							</p>
						</div>
						<CreateSessionButton workoutOrigin="/logs" />
					</div>

					<div className="mt-4 sm:mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
						<fieldset
							className="inline-flex items-center rounded-control border border-border bg-muted/40 p-1"
							aria-label="View mode"
						>
							<Button
								type="button"
								variant={view === "calendar" ? "default" : "ghost"}
								size="sm"
								onClick={() => setView("calendar")}
								aria-pressed={view === "calendar"}
								className="gap-1.5"
							>
								<CalendarDays aria-hidden="true" />
								Calendar
							</Button>
							<Button
								type="button"
								variant={view === "list" ? "default" : "ghost"}
								size="sm"
								onClick={() => setView("list")}
								aria-pressed={view === "list"}
								className="gap-1.5"
							>
								<List aria-hidden="true" />
								List
							</Button>
						</fieldset>
						<div className="flex flex-1 basis-full sm:basis-auto flex-wrap items-center gap-2 sm:gap-3">
							<div className="relative flex-1 min-w-44 max-w-md">
								<Search
									aria-hidden="true"
									className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
								/>
								<Input
									type="search"
									placeholder="Search sessions by name or notes..."
									aria-label="Search sessions"
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="pl-10"
								/>
							</div>
							<Select
								value={ratingFilter}
								onValueChange={(value) => {
									if (isRatingFilter(value)) {
										setRatingFilter(value);
									}
								}}
							>
								<SelectTrigger
									className="w-[160px]"
									aria-label="Filter by rating"
								>
									<SelectValue placeholder="All ratings" />
								</SelectTrigger>
								<SelectContent>
									{RATING_FILTER_OPTIONS.map((option) => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{hasActiveFilters && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={clearFilters}
									className="text-muted-foreground hover:text-foreground"
								>
									<X aria-hidden="true" />
									Clear filters
								</Button>
							)}
						</div>
					</div>
				</div>
			</div>

			<div
				ref={results}
				className="mx-auto w-full px-1 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-4 sm:py-8"
			>
				{currentSession && (
					<div className="mb-6 px-3 sm:px-0">
						<ResumeSessionButton
							session={currentSession}
							workoutOrigin="/logs"
						/>
					</div>
				)}

				{view === "calendar" && (
					<>
						<div className="px-3 has-[button]:mb-3 sm:px-0">
							<RetryFeedback state={calendarRetry.state} {...RETRY_TEXT} />
						</div>
						<LogsCalendar
							unavailable={calendarRetry.unavailable}
							month={month}
							today={today}
							selectedDay={selectedDay}
							workouts={calendarWorkouts}
							loggedWorkouts={calendarQuery.data ?? []}
							// Not `isLoading`, which is false while a first load is paused
							pending={
								calendarQuery.data === undefined ||
								calendarQuery.isPlaceholderData
							}
							hasActiveFilters={hasActiveFilters}
							currentWorkoutId={currentSession?.id}
							panelHeadingRef={dayHeading}
							onMonthStep={(step) => changeMonth(month.add(step, "month"))}
							onToday={() => changeMonth(dayjs())}
							onSelectDay={(day) => setSelectedDay(day.startOf("day"))}
							onOpenWorkout={openDetail}
							onAddWorkout={setAddDay}
							onClearFilters={clearFilters}
						/>
					</>
				)}

				{view === "list" && (
					<section aria-labelledby="logs-list-heading" className="px-3 sm:px-0">
						<h2
							id="logs-list-heading"
							ref={listHeading}
							tabIndex={-1}
							className="tempo-focus mb-4 text-sm font-normal text-muted-foreground"
						>
							{listQuery.data === undefined ? (
								"All workouts"
							) : (
								<>
									<span className="sr-only">All workouts: </span>
									{workoutCountLabel(listWorkouts.length)}{" "}
									{hasActiveFilters ? "found" : "total"}
								</>
							)}
						</h2>
						<div className="has-[button]:mb-4">
							<RetryFeedback state={listRetry.state} {...RETRY_TEXT} />
						</div>
						{listQuery.isLoading && !listRetry.unavailable && (
							<div className="flex flex-col items-center justify-center py-16">
								<Loader2 className="h-8 w-8 animate-spin text-muted-foreground mb-4" />
								<p className="text-muted-foreground">Loading sessions...</p>
							</div>
						)}
						{listQuery.data?.length === 0 && <EmptyState />}
						{Boolean(listQuery.data?.length) && listWorkouts.length === 0 && (
							<FilteredEmptyState onClear={clearFilters} />
						)}
						{listWorkouts.length > 0 && (
							<ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
								{listWorkouts.map((session) => (
									<li key={session.id} data-workout-id={session.id}>
										<SessionSummaryCard
											session={session}
											isActive={session.id === currentSession?.id}
											onClick={() => openDetail(session.id)}
											showEditMenu={false}
										/>
									</li>
								))}
							</ul>
						)}
					</section>
				)}
			</div>

			<WorkoutDetailDialog
				sessionId={detailId}
				open={Boolean(detailId)}
				onClose={() => setDetailId(undefined)}
				isActive={detailId !== undefined && detailId === currentSession?.id}
				onCloseAutoFocus={restoreFocus}
			/>

			<EditSessionModal
				workoutOrigin="/logs"
				open={Boolean(addDay)}
				onClose={() => setAddDay(undefined)}
				defaultStartDate={addDayStart}
			/>
		</div>
	);
}
export const Route = createFileRoute("/logs")({
	component: LogsPage,
});
export default Route;
