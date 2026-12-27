import { describe, expect, it } from "vitest";
import type { BodyWeight } from "@/lib/body-weight";
import {
	createWorkoutSession,
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { getSessionProgress, getSessionVolume } from "./session-progress";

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
		});
	});
});

describe("getSessionVolume", () => {
	const bodyweight = { loadType: "bodyweight" } as const;
	const assisted = { loadType: "assisted" } as const;
	const bodyWeightUnit = { name: "Body Weight" } as const;
	const at180lb = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
	const at80kg = { bodyWeight: 80, bodyWeightUnit: "kg" } as const;
	const unknown = { bodyWeight: null, bodyWeightUnit: null };

	/** The volume of a workout with these sets, completed unless they say otherwise. */
	function volume(bodyWeight: BodyWeight, ...sets: WorkoutSetOverrides[]) {
		return getSessionVolume(
			createWorkoutSession({
				...bodyWeight,
				setGroups: [{ sets: sets.map((set) => ({ completed: true, ...set })) }],
			}),
		);
	}

	it("keeps a separate subtotal for lb and for kg, across set groups", () => {
		const session = createWorkoutSession({
			setGroups: [
				{
					sets: [
						{ completed: true, reps: 8, weight: 135 },
						{ completed: true, reps: 8, weight: 65, weightUnit: kg },
					],
				},
				{ sets: [{ completed: true, reps: 5, weight: 62.5 }] },
			],
		});

		expect(getSessionVolume(session)).toEqual({ lb: 1392.5, kg: 520 });
	});

	it("counts completed warmup sets", () => {
		expect(volume(unknown, { type: "WARMUP", reps: 10, weight: 45 })).toEqual({
			lb: 450,
		});
	});

	it.each<{ kind: string; set: WorkoutSetOverrides; lb: number }>([
		{
			kind: "plain",
			set: { exercise: bodyweight, weight: 0, reps: 12 },
			lb: 2160,
		},
		{
			kind: "weighted",
			set: { exercise: bodyweight, weight: 25, reps: 5 },
			lb: 1025,
		},
		{
			kind: "assisted",
			set: { exercise: assisted, weight: 60, reps: 8 },
			lb: 960,
		},
		{
			kind: "unassisted",
			set: { exercise: assisted, weight: 0, reps: 8 },
			lb: 1440,
		},
	])("counts the body weight of a $kind set", ({ set, lb }) => {
		expect(volume(at180lb, set)).toEqual({ lb });
	});

	it("counts a set under its own unit when the body weight has another", () => {
		const { lb, ...others } = volume(at80kg, {
			exercise: bodyweight,
			weight: 25,
			reps: 8,
		});

		expect(lb).toBeCloseTo(1610.958, 3);
		expect(others).toEqual({});
	});

	it("counts a bodyweight set in the Body Weight unit under the body weight's unit, whatever number was entered", () => {
		const plain = {
			exercise: bodyweight,
			weight: 500,
			weightUnit: bodyWeightUnit,
			reps: 10,
		};

		expect(volume(at80kg, plain)).toEqual({ kg: 800 });
		expect(volume(at180lb, plain)).toEqual({ lb: 1800 });
		expect(volume(unknown, plain)).toEqual({});
	});

	it("counts only added weight without a body weight", () => {
		expect(
			volume(
				unknown,
				{ exercise: bodyweight, weight: 25, reps: 5 },
				{ exercise: bodyweight, weight: 0, reps: 12 },
				{ exercise: assisted, weight: 60, reps: 8 },
			),
		).toEqual({ lb: 125 });
	});

	it("counts the volume of a set whose exercise the user may not see", () => {
		expect(volume(unknown, { reps: 5, weight: 100, exercise: null })).toEqual({
			lb: 500,
		});
	});

	it.each<{ kind: string; set: WorkoutSetOverrides }>([
		{ kind: "unlogged", set: { completed: false } },
		{ kind: "zero-rep", set: { reps: 0 } },
		{ kind: "zero-weight", set: { weight: 0 } },
		{ kind: "timed", set: { repetitionUnit: { name: "Seconds" } } },
		{ kind: "distance", set: { repetitionUnit: { name: "Miles" } } },
		{ kind: "Body Weight", set: { weightUnit: bodyWeightUnit } },
		{
			kind: "assisted Body Weight",
			set: { exercise: assisted, weightUnit: bodyWeightUnit },
		},
		{ kind: "over-assisted", set: { exercise: assisted, weight: 200 } },
		{
			kind: "unlogged bodyweight",
			set: { exercise: bodyweight, completed: false },
		},
		{
			kind: "timed bodyweight",
			set: { exercise: bodyweight, repetitionUnit: { name: "Seconds" } },
		},
	])("adds nothing for a $kind set", ({ set }) => {
		expect(volume(at180lb, { reps: 8, weight: 135, ...set })).toEqual({});
	});
});
