import { describe, expect, it } from "vitest";
import type { ExerciseLoadType } from "@/db/schema/exercise-types";
import { buildAssistedProgress } from "./assisted-progress";
import type { PerformanceSetRow } from "./performance-set-rows";

const PULL_UP = { id: "pullup", name: "Pull-up", archived: false };
const BAND = { id: "band", name: "Band pull-up", archived: false };
const MACHINE = { id: "machine", name: "Machine pull-up", archived: true };
const EXERCISES = [PULL_UP, BAND, MACHINE];

const LOAD_TYPES: Record<string, ExerciseLoadType> = {
	pullup: "bodyweight",
	band: "assisted",
	machine: "assisted",
};

type SetInput = Partial<PerformanceSetRow> & { exerciseId: string };

/** Rows as the read adapter returns them: newest session first, sets in order. */
function rowsOf(sessions: Record<string, SetInput[]>): PerformanceSetRow[] {
	return Object.entries(sessions)
		.flatMap(([day, sets]) =>
			sets.map((set, order) => ({
				setId: `${day}-${order}`,
				order,
				type: "NORMAL" as const,
				loadType: LOAD_TYPES[set.exerciseId],
				reps: 8,
				weight: 0,
				weightUnitName: "lb",
				repetitionUnitName: "Repetitions",
				sessionId: day,
				sessionName: day,
				sessionStartTime: new Date(`${day}T10:00:00.000Z`),
				bodyWeight: null,
				bodyWeightUnit: null,
				...set,
			})),
		)
		.sort(
			(a, b) => b.sessionStartTime.getTime() - a.sessionStartTime.getTime(),
		);
}

const progressOf = (
	sessions: Record<string, SetInput[]>,
	unit: "lb" | "kg" = "lb",
) => buildAssistedProgress(EXERCISES, rowsOf(sessions), unit);

/** Each point as `exercise weight × reps`, oldest first. */
const pointsOf = (...args: Parameters<typeof progressOf>) =>
	progressOf(...args)?.points.map(
		({ exerciseId, weight, reps }) => `${exerciseId} ${weight} × ${reps}`,
	);

describe("buildAssistedProgress", () => {
	it("gives one point per session, oldest first, from assisted to weighted sets", () => {
		expect(
			progressOf({
				"2026-01-01": [{ exerciseId: "band", weight: 60 }],
				"2026-02-01": [{ exerciseId: "band", weight: 30 }],
				"2026-03-01": [{ exerciseId: "pullup" }],
				"2026-04-01": [{ exerciseId: "pullup", weight: 25, reps: 5 }],
			}),
		).toEqual({
			unit: "lb",
			exercises: [
				{ ...PULL_UP, loadType: "bodyweight" },
				{ ...BAND, loadType: "assisted" },
			],
			points: [
				["2026-01-01", "band", 60, 8],
				["2026-02-01", "band", 30, 8],
				["2026-03-01", "pullup", 0, 8],
				["2026-04-01", "pullup", 25, 5],
			].map(([day, exerciseId, weight, reps]) => ({
				sessionId: day,
				date: `${day}T10:00:00.000Z`,
				exerciseId,
				weight,
				reps,
			})),
		});
	});

	it("gives a session a point for each exercise, with the unassisted one last", () => {
		expect(
			pointsOf({
				"2026-01-01": [
					{ exerciseId: "pullup", reps: 3 },
					{ exerciseId: "band", weight: 40 },
					{ exerciseId: "machine", weight: 70 },
				],
			}),
		).toEqual(["machine 70 × 8", "band 40 × 8", "pullup 0 × 3"]);
	});

	it.each([
		{
			name: "the least assistance, comparing kg and lb as the same load",
			sets: [
				{ exerciseId: "band", weight: 20, weightUnitName: "kg" },
				{ exerciseId: "band", weight: 40 },
			],
			point: "band 40 × 8",
		},
		{
			name: "the most reps at the least assistance",
			sets: [
				{ exerciseId: "band", weight: 40, reps: 6 },
				{ exerciseId: "band", weight: 40, reps: 9 },
				{ exerciseId: "band", weight: 50, reps: 12 },
			],
			point: "band 40 × 9",
		},
		{
			name: "the most added weight, not the most reps",
			sets: [
				{ exerciseId: "pullup", reps: 15 },
				{ exerciseId: "pullup", weight: 10, reps: 6 },
				{ exerciseId: "pullup", weight: 10, reps: 7 },
			],
			point: "pullup 10 × 7",
		},
		{
			name: "the most reps of plain sets",
			sets: [
				{ exerciseId: "pullup", reps: 8 },
				{ exerciseId: "pullup", reps: 12 },
			],
			point: "pullup 0 × 12",
		},
		{
			name: "a set in the Body Weight unit as plain, whatever its number",
			sets: [
				{ exerciseId: "pullup", weight: 180, weightUnitName: "Body Weight" },
			],
			point: "pullup 0 × 8",
		},
	])("picks $name", ({ sets, point }) => {
		expect(pointsOf({ "2026-01-01": sets })).toEqual([point]);
	});

	it.each([
		{ name: "blank assistance", set: { exerciseId: "band", weight: 0 } },
		{
			name: "assistance in the Body Weight unit",
			set: { exerciseId: "band", weight: 1, weightUnitName: "Body Weight" },
		},
		{
			name: "a warmup",
			set: { exerciseId: "pullup", type: "WARMUP" as const },
		},
		{ name: "0 reps", set: { exerciseId: "pullup", reps: 0 } },
		{
			name: "a timed set",
			set: { exerciseId: "pullup", repetitionUnitName: "Seconds" },
		},
	])("never plots $name", ({ set }) => {
		expect(progressOf({ "2026-01-01": [set] })).toBeUndefined();
		expect(
			pointsOf({
				"2026-01-01": [set],
				"2026-01-02": [{ exerciseId: "machine", weight: 90 }],
			}),
		).toEqual(["machine 90 × 8"]);
	});

	it("converts to the display unit, to one decimal place", () => {
		expect(
			pointsOf({ "2026-01-01": [{ exerciseId: "band", weight: 60 }] }, "kg"),
		).toEqual(["band 27.2 × 8"]);
	});
});
