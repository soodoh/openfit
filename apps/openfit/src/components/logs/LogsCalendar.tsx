import dayjs from "dayjs";
import { ChevronLeft, ChevronRight, Play, Plus, Star } from "lucide-react";
import {
	type KeyboardEvent,
	type ReactNode,
	type Ref,
	useId,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/Button";
import type { WorkoutSessionSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
	calendarDays,
	DAY_KEY,
	formatWorkoutDuration,
	moveDayFocus,
	workoutsOnDay,
} from "@/lib/workout-logs";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function workoutCountLabel(count: number): string {
	return `${count} ${count === 1 ? "workout" : "workouts"}`;
}

function dayLabel(day: dayjs.Dayjs): string {
	return day.format("dddd, MMMM D");
}

/** One workout in the selected-day panel. */
function WorkoutSummaryRow({
	workout,
	isActive,
	onOpen,
}: {
	workout: WorkoutSessionSummary;
	isActive: boolean;
	onOpen: () => void;
}): ReactNode {
	const start = dayjs(workout.startTime);
	const duration = formatWorkoutDuration(workout.startTime, workout.endTime);
	return (
		<button
			type="button"
			onClick={onOpen}
			className="tempo-focus grid min-h-13 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-control border bg-card px-3 py-2 text-left hover:bg-accent hover:text-accent-foreground"
		>
			<span className="min-w-0">
				<strong className="block text-sm font-semibold wrap-anywhere">
					{workout.name}
				</strong>
				<small className="tempo-numeric block text-xs text-muted-foreground">
					{[start.format("h:mm A"), duration].filter(Boolean).join(" · ")}
					{" · "}
					{workout.impression ? (
						<span className="whitespace-nowrap">
							<Star
								aria-hidden="true"
								className="inline size-3 -translate-y-px fill-amber-400 text-amber-400"
							/>
							<span className="sr-only">Rated</span> {workout.impression}
							<span className="sr-only"> of 5</span>
						</span>
					) : (
						"Unrated"
					)}
					{isActive && (
						<span className="ms-1.5 inline-flex items-center gap-1 rounded-full bg-primary px-2 font-medium text-primary-foreground">
							<Play aria-hidden="true" className="size-2.5 fill-current" />
							In Progress
						</span>
					)}
				</small>
			</span>
			<ChevronRight
				aria-hidden="true"
				className="size-4 text-muted-foreground"
			/>
		</button>
	);
}

type LogsCalendarProps = {
	month: dayjs.Dayjs;
	today: dayjs.Dayjs;
	selectedDay: dayjs.Dayjs;
	/** Workouts that match the current filters. */
	workouts: WorkoutSessionSummary[];
	/** Every workout in the visible weeks, used to tell an unlogged day from a filtered one. */
	loggedWorkouts: WorkoutSessionSummary[];
	pending: boolean;
	/** The visible weeks could not be loaded, so nothing is known about them. */
	unavailable: boolean;
	hasActiveFilters: boolean;
	currentWorkoutId?: string;
	panelHeadingRef: Ref<HTMLHeadingElement>;
	onMonthStep: (step: -1 | 1) => void;
	onToday: () => void;
	onSelectDay: (day: dayjs.Dayjs) => void;
	onOpenWorkout: (id: string) => void;
	onAddWorkout: (day: dayjs.Dayjs) => void;
	onClearFilters: () => void;
};

export function LogsCalendar({
	month,
	today,
	selectedDay,
	workouts,
	loggedWorkouts,
	pending,
	unavailable,
	hasActiveFilters,
	currentWorkoutId,
	panelHeadingRef,
	onMonthStep,
	onToday,
	onSelectDay,
	onOpenWorkout,
	onAddWorkout,
	onClearFilters,
}: LogsCalendarProps): ReactNode {
	const headingId = useId();
	const panelId = useId();
	const grid = useRef<HTMLDivElement>(null);
	const days = calendarDays(month);
	const selectedKey = selectedDay.format(DAY_KEY);
	const [focus, setFocus] = useState({ key: selectedKey, selectedKey });
	// Selecting a day (or changing month) moves the keyboard entry point with it.
	if (focus.selectedKey !== selectedKey) {
		setFocus({ key: selectedKey, selectedKey });
	}
	const keys = days.map((day) => day.format(DAY_KEY));
	const tabStop =
		[focus.key, selectedKey].find((key) => keys.includes(key)) ??
		month.startOf("month").format(DAY_KEY);
	// Until the visible weeks have loaded, `workouts` may hold the month before them
	const countsUnknown = pending || unavailable;
	const knownWorkouts = countsUnknown ? [] : workouts;
	const countByDay = new Map<string, number>();
	for (const workout of knownWorkouts) {
		const key = dayjs(workout.startTime).format(DAY_KEY);
		countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
	}
	const monthCount = knownWorkouts.filter((workout) =>
		dayjs(workout.startTime).isSame(month, "month"),
	).length;
	const dayWorkouts = workoutsOnDay(knownWorkouts, selectedDay);
	const loggedOnDay = workoutsOnDay(loggedWorkouts, selectedDay).length;

	const handleKeyDown = (
		event: KeyboardEvent<HTMLButtonElement>,
		index: number,
	) => {
		const next = moveDayFocus(event.key, index, days.length);
		if (next === undefined) return;
		event.preventDefault();
		const key = keys[next];
		setFocus((current) => ({ ...current, key }));
		grid.current
			?.querySelector<HTMLButtonElement>(`[data-day="${key}"]`)
			?.focus();
	};

	let dayContent: ReactNode;
	if (unavailable) {
		// The page says why, above the calendar
		dayContent = null;
	} else if (pending) {
		dayContent = (
			<p className="rounded-inset bg-muted px-3 py-3 text-sm text-muted-foreground">
				Loading workouts…
			</p>
		);
	} else if (dayWorkouts.length > 0) {
		dayContent = (
			<ul className="grid gap-1.5">
				{dayWorkouts.map((workout) => (
					<li key={workout.id} data-workout-id={workout.id}>
						<WorkoutSummaryRow
							workout={workout}
							isActive={workout.id === currentWorkoutId}
							onOpen={() => onOpenWorkout(workout.id)}
						/>
					</li>
				))}
			</ul>
		);
	} else if (loggedOnDay > 0 && hasActiveFilters) {
		dayContent = (
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-inset bg-muted px-3 py-2 text-sm text-muted-foreground">
				<p>No workouts match your filters on this day.</p>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={onClearFilters}
				>
					Clear filters
				</Button>
			</div>
		);
	} else {
		dayContent = (
			<p className="rounded-inset bg-muted px-3 py-3 text-sm text-muted-foreground">
				No workouts logged on this day.
			</p>
		);
	}

	return (
		<div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.56fr)]">
			<section
				aria-labelledby={headingId}
				className="min-w-0 rounded-card border bg-card"
			>
				<header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 p-2 sm:px-4 sm:py-3">
					<div className="px-1">
						<h2 id={headingId} className="text-lg font-semibold sm:text-xl">
							{month.format("MMMM YYYY")}
						</h2>
						<p
							aria-live="polite"
							className="tempo-numeric min-h-5 text-sm text-muted-foreground"
						>
							{!countsUnknown &&
								`${workoutCountLabel(monthCount)} this month${hasActiveFilters ? " (filtered)" : ""}`}
						</p>
					</div>
					<div className="flex items-center gap-1">
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="size-11"
							aria-label="Previous month"
							onClick={() => onMonthStep(-1)}
						>
							<ChevronLeft />
						</Button>
						<Button
							type="button"
							variant="outline"
							className="h-11"
							onClick={onToday}
						>
							Today
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="size-11"
							aria-label="Next month"
							onClick={() => onMonthStep(1)}
						>
							<ChevronRight />
						</Button>
					</div>
				</header>
				<div ref={grid} className="grid grid-cols-7 pb-1.5 sm:px-2.5 sm:pb-2.5">
					{WEEKDAYS.map((weekday) => (
						<span
							key={weekday}
							aria-hidden="true"
							className="py-2 text-center text-xs font-semibold text-muted-foreground"
						>
							{weekday}
						</span>
					))}
					{days.map((day, index) => {
						const key = keys[index];
						const count = countByDay.get(key) ?? 0;
						const isToday = day.isSame(today, "day");
						const isSelected = key === selectedKey;
						const isOutside = !day.isSame(month, "month");
						return (
							<button
								key={key}
								type="button"
								data-day={key}
								tabIndex={key === tabStop ? 0 : -1}
								aria-label={
									countsUnknown
										? dayLabel(day)
										: `${dayLabel(day)}, ${workoutCountLabel(count)}`
								}
								aria-current={isToday ? "date" : undefined}
								aria-pressed={isSelected}
								aria-controls={panelId}
								onClick={() => onSelectDay(day)}
								onKeyDown={(event) => handleKeyDown(event, index)}
								className={cn(
									"tempo-focus tempo-numeric relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-px rounded-inset text-sm font-semibold [outline-offset:-2px]! lg:min-h-16",
									isOutside
										? "bg-muted/60 text-muted-foreground"
										: "text-foreground",
									isSelected
										? "bg-accent text-accent-foreground"
										: "hover:bg-muted",
								)}
							>
								<span
									className={cn(
										"grid min-h-6 min-w-6.5 place-items-center rounded-full border border-transparent px-1",
										isToday && "border-primary",
										isSelected && "bg-primary text-primary-foreground",
										isToday &&
											isSelected &&
											"outline outline-1 outline-offset-2 outline-primary",
									)}
								>
									{day.date()}
								</span>
								<span
									aria-hidden="true"
									className="min-h-3.5 text-[0.6875rem] leading-3.5"
								>
									{count > 0 ? count : ""}
								</span>
							</button>
						);
					})}
				</div>
			</section>
			<section
				id={panelId}
				aria-labelledby={`${panelId}-heading`}
				className="min-w-0 rounded-card border bg-card p-3 sm:p-4"
			>
				<header className="mb-3 flex items-center justify-between gap-2">
					<div className="min-w-0">
						<h2
							id={`${panelId}-heading`}
							ref={panelHeadingRef}
							tabIndex={-1}
							className="tempo-focus text-lg font-semibold"
						>
							{dayLabel(selectedDay)}
						</h2>
						<p
							aria-live="polite"
							className="tempo-numeric text-sm text-muted-foreground"
						>
							{!unavailable &&
								(pending ? "Loading…" : workoutCountLabel(dayWorkouts.length))}
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						className="h-11 shrink-0"
						aria-label={`Add workout on ${dayLabel(selectedDay)}`}
						onClick={() => onAddWorkout(selectedDay)}
					>
						<Plus aria-hidden="true" />
						Add workout
					</Button>
				</header>
				{dayContent}
			</section>
		</div>
	);
}
