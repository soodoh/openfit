import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import { createWorkoutSessionSummary } from "@/test/fixtures";
import {
	calendarDays,
	filterWorkouts,
	formatWorkoutDuration,
	moveDayFocus,
	selectionForMonth,
	workoutsOnDay,
} from "./workout-logs";

const workout = (
	id: string,
	startTime: string,
	overrides: { name?: string; notes?: string; impression?: number | null } = {},
) =>
	createWorkoutSessionSummary({
		id,
		name: `Workout ${id}`,
		startTime: new Date(startTime),
		...overrides,
	});

describe("filterWorkouts", () => {
	const workouts = [
		workout("a", "2026-05-19T07:00:00", { name: "Push day", impression: 5 }),
		workout("b", "2026-05-19T12:15:00", {
			name: "Lunch mobility",
			notes: "Calves felt tight",
		}),
		workout("c", "2026-05-19T17:10:00", { name: "Lower body", impression: 3 }),
	];

	it("matches the search against names and notes, ignoring case", () => {
		expect(
			filterWorkouts(workouts, " CALVES ", "all").map((w) => w.id),
		).toEqual(["b"]);
		expect(filterWorkouts(workouts, "push", "all").map((w) => w.id)).toEqual([
			"a",
		]);
	});

	it("applies each rating filter", () => {
		const ids = (filter: Parameters<typeof filterWorkouts>[2]) =>
			filterWorkouts(workouts, "", filter).map((w) => w.id);
		expect(ids("5")).toEqual(["a"]);
		expect(ids("4+")).toEqual(["a"]);
		expect(ids("3+")).toEqual(["a", "c"]);
		expect(ids("unrated")).toEqual(["b"]);
		expect(ids("all")).toEqual(["a", "b", "c"]);
	});
});

describe("workoutsOnDay", () => {
	it("returns every workout on the date in start-time order", () => {
		const workouts = [
			workout("evening", "2026-05-19T19:30:00"),
			workout("other-day", "2026-05-20T07:00:00"),
			workout("morning", "2026-05-19T07:00:00"),
			workout("noon", "2026-05-19T12:15:00"),
			workout("late", "2026-05-19T23:59:00"),
		];
		expect(
			workoutsOnDay(workouts, dayjs("2026-05-19")).map((w) => w.id),
		).toEqual(["morning", "noon", "evening", "late"]);
	});
});

describe("selectionForMonth", () => {
	const today = dayjs("2026-05-19T10:00:00");

	it("selects the first day of another month", () => {
		expect(
			selectionForMonth(dayjs("2026-04-12"), today).format("YYYY-MM-DD"),
		).toBe("2026-04-01");
	});

	it("selects today when returning to the current month", () => {
		expect(
			selectionForMonth(dayjs("2026-05-03"), today).format("YYYY-MM-DD"),
		).toBe("2026-05-19");
	});
});

describe("calendarDays", () => {
	it("fills whole weeks around the month, Sunday first", () => {
		const days = calendarDays(dayjs("2026-05-19"));
		expect(days).toHaveLength(42);
		expect(days[0].format("YYYY-MM-DD")).toBe("2026-04-26");
		expect(days.at(-1)?.format("YYYY-MM-DD")).toBe("2026-06-06");
	});
});

describe("moveDayFocus", () => {
	it("moves by day, week and row edge within the grid", () => {
		expect(moveDayFocus("ArrowRight", 10, 35)).toBe(11);
		expect(moveDayFocus("ArrowLeft", 10, 35)).toBe(9);
		expect(moveDayFocus("ArrowDown", 10, 35)).toBe(17);
		expect(moveDayFocus("ArrowUp", 10, 35)).toBe(3);
		expect(moveDayFocus("Home", 10, 35)).toBe(7);
		expect(moveDayFocus("End", 10, 35)).toBe(13);
	});

	it("stays put at the grid boundary and ignores other keys", () => {
		expect(moveDayFocus("ArrowUp", 3, 35)).toBe(3);
		expect(moveDayFocus("ArrowDown", 30, 35)).toBe(30);
		expect(moveDayFocus("ArrowLeft", 0, 35)).toBe(0);
		expect(moveDayFocus("ArrowRight", 34, 35)).toBe(34);
		expect(moveDayFocus("Enter", 10, 35)).toBeUndefined();
	});
});

describe("formatWorkoutDuration", () => {
	it("formats minutes and hours, and omits unfinished workouts", () => {
		expect(
			formatWorkoutDuration("2026-05-19T07:00:00", "2026-05-19T07:46:00"),
		).toBe("46 min");
		expect(
			formatWorkoutDuration("2026-05-19T17:10:00", "2026-05-19T18:14:00"),
		).toBe("1h 4m");
		expect(formatWorkoutDuration("2026-05-19T17:10:00", null)).toBeUndefined();
	});
});
