import { describe, expect, it } from "vitest";
import {
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { getSessionProgress } from "./session-progress";

const kg = { name: "kg" } as const;

function group(id: string, ...sets: WorkoutSetOverrides[]) {
	return createWorkoutSetGroup({ id, sets });
}

describe("getSessionProgress", () => {
	it("counts completed and total sets across set groups", () => {
		const progress = getSessionProgress([
			group("a", { completed: true }, {}),
			group("b", { completed: true }, { completed: true }, {}),
		]);

		expect(progress).toMatchObject({ completedSets: 3, totalSets: 5 });
	});

	it("picks the first unlogged set in workout order as the next set", () => {
		const first = group("a", { completed: true }, { completed: true });
		const second = group("b", { completed: true }, {}, {});
		const third = group("c", {});

		expect(getSessionProgress([first, second, third]).nextSetId).toBe(
			"b-set-2",
		);
		expect(getSessionProgress([third, first, second]).nextSetId).toBe(
			"c-set-1",
		);
	});

	it("has no next set when every set is logged or the workout is empty", () => {
		expect(
			getSessionProgress([group("a", { completed: true })]).nextSetId,
		).toBeUndefined();
		expect(getSessionProgress([])).toEqual({
			completedSets: 0,
			totalSets: 0,
			nextSetId: undefined,
			volumeByUnit: {},
		});
	});

	it("keeps a separate volume subtotal for lb and for kg", () => {
		const progress = getSessionProgress([
			group(
				"a",
				{ completed: true, reps: 8, weight: 135 },
				{ completed: true, reps: 8, weight: 65, weightUnit: kg },
			),
			group("b", { completed: true, reps: 5, weight: 62.5 }),
		]);

		expect(progress.volumeByUnit).toEqual({ lb: 1392.5, kg: 520 });
	});

	it("counts completed warmup sets toward volume", () => {
		const progress = getSessionProgress([
			group("a", { completed: true, type: "WARMUP", reps: 10, weight: 45 }),
		]);

		expect(progress.volumeByUnit).toEqual({ lb: 450 });
	});

	it("counts sets of an assisted exercise without adding their volume", () => {
		const assisted = { loadType: "assisted" } as const;
		const progress = getSessionProgress([
			group(
				"a",
				{ completed: true, reps: 8, weight: 60, exercise: assisted },
				{
					completed: true,
					reps: 8,
					weight: 20,
					weightUnit: kg,
					exercise: assisted,
				},
			),
			group("b", { completed: true, reps: 5, weight: 100 }),
		]);

		expect(progress).toMatchObject({
			completedSets: 3,
			volumeByUnit: { lb: 500 },
		});
	});

	it("counts the volume of a set whose exercise the user may not see", () => {
		const progress = getSessionProgress([
			group("a", { completed: true, reps: 5, weight: 100, exercise: null }),
		]);

		expect(progress.volumeByUnit).toEqual({ lb: 500 });
	});

	it.each<{ kind: string; set: WorkoutSetOverrides }>([
		{ kind: "unlogged", set: { completed: false } },
		{ kind: "zero-rep", set: { reps: 0 } },
		{ kind: "zero-weight", set: { weight: 0 } },
		{ kind: "timed", set: { repetitionUnit: { name: "Seconds" } } },
		{ kind: "distance", set: { repetitionUnit: { name: "Miles" } } },
		{ kind: "Body Weight", set: { weightUnit: { name: "Body Weight" } } },
	])("adds no volume for a $kind set", ({ set }) => {
		const progress = getSessionProgress([
			group("a", { completed: true, reps: 8, weight: 135, ...set }),
		]);

		expect(progress.volumeByUnit).toEqual({});
	});
});
