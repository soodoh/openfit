import dayjs from "dayjs";
import type { WorkoutSessionSummary } from "@/lib/contracts/session";

/** The date format that identifies a calendar day. */
export const DAY_KEY = "YYYY-MM-DD";

export type RatingFilter = "all" | "5" | "4+" | "3+" | "unrated";

export const RATING_FILTER_OPTIONS: Array<{
	value: RatingFilter;
	label: string;
}> = [
	{ value: "all", label: "All ratings" },
	{ value: "5", label: "5 stars" },
	{ value: "4+", label: "4+ stars" },
	{ value: "3+", label: "3+ stars" },
	{ value: "unrated", label: "Unrated" },
];

export function isRatingFilter(value: string): value is RatingFilter {
	return RATING_FILTER_OPTIONS.some((option) => option.value === value);
}

/**
 * A session summary, or a full session, whose type also allows missing notes and
 * rating. Every field is required, so dropping one from the summary won't compile.
 */
type FilterableWorkout = {
	name: WorkoutSessionSummary["name"];
	notes: WorkoutSessionSummary["notes"] | null | undefined;
	impression: WorkoutSessionSummary["impression"] | undefined;
};

function matchesRating(
	impression: number | null | undefined,
	filter: RatingFilter,
): boolean {
	switch (filter) {
		case "5":
			return impression === 5;
		case "4+":
			return (impression ?? 0) >= 4;
		case "3+":
			return (impression ?? 0) >= 3;
		case "unrated":
			return impression === null || impression === undefined;
		case "all":
			return true;
	}
}

/** Search matches name or notes. */
export function filterWorkouts<T extends FilterableWorkout>(
	workouts: T[],
	search: string,
	rating: RatingFilter,
): T[] {
	const needle = search.trim().toLowerCase();
	return workouts.filter(
		(workout) =>
			(needle.length === 0 ||
				workout.name.toLowerCase().includes(needle) ||
				(workout.notes ?? "").toLowerCase().includes(needle)) &&
			matchesRating(workout.impression, rating),
	);
}

type DatedWorkout = { startTime: Date | string };

/** Every workout that starts on `day`, earliest first. */
export function workoutsOnDay<T extends DatedWorkout>(
	workouts: T[],
	day: dayjs.Dayjs,
): T[] {
	return workouts
		.filter((workout) => dayjs(workout.startTime).isSame(day, "day"))
		.sort(
			(a, b) => dayjs(a.startTime).valueOf() - dayjs(b.startTime).valueOf(),
		);
}

/** Changing month selects its first day, or today when returning to the current month. */
export function selectionForMonth(
	month: dayjs.Dayjs,
	today: dayjs.Dayjs,
): dayjs.Dayjs {
	return month.isSame(today, "month")
		? today.startOf("day")
		: month.startOf("month");
}

/** The whole weeks (Sunday first) that contain `month`. */
export function calendarDays(month: dayjs.Dayjs): dayjs.Dayjs[] {
	const first = month.startOf("month").startOf("week");
	const last = month.endOf("month").endOf("week");
	const length = last.diff(first, "day") + 1;
	return Array.from({ length }, (_, index) => first.add(index, "day"));
}

const WEEK = 7;

/** The grid index a navigation key moves to, or undefined for other keys. */
export function moveDayFocus(
	key: string,
	index: number,
	length: number,
): number | undefined {
	const rowStart = index - (index % WEEK);
	const next: Record<string, number> = {
		ArrowLeft: index - 1,
		ArrowRight: index + 1,
		ArrowUp: index - WEEK,
		ArrowDown: index + WEEK,
		Home: rowStart,
		End: rowStart + WEEK - 1,
	};
	if (!(key in next)) return undefined;
	const target = next[key];
	return target >= 0 && target < length ? target : index;
}

export function formatWorkoutDuration(
	startTime: Date | string,
	endTime: Date | string | null | undefined,
): string | undefined {
	if (!endTime) return undefined;
	const minutes = Math.max(
		0,
		Math.floor(dayjs(endTime).diff(dayjs(startTime), "minute")),
	);
	const hours = Math.floor(minutes / 60);
	return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes} min`;
}
