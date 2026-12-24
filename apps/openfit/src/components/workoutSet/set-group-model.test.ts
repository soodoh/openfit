import { describe, expect, it } from "vitest";
import type { ExerciseLastPerformance } from "@/lib/types";
import {
	createWorkoutSet,
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { describeSetGroup, formatSetSummary } from "./set-group-model";

const set = (
	exercise: string,
	overrides: WorkoutSetOverrides = {},
): WorkoutSetOverrides => ({
	exercise: { id: exercise, name: exercise },
	...overrides,
});

const warmup = (exercise: string) => set(exercise, { type: "WARMUP" });

/** A set of another user's custom exercise: its id without its record. */
const hiddenSet = (exerciseId: string): WorkoutSetOverrides => ({
	exerciseId,
	exercise: null,
});

/** A performance whose sets each lifted one of the given weights. */
const performance = (...weights: number[]): ExerciseLastPerformance => ({
	sessionId: "previous",
	sessionName: "Previous",
	date: "2026-04-12T12:00:00.000Z",
	sets: weights.map((weight, order) => ({
		order,
		type: "NORMAL",
		reps: 8,
		weight,
		weightUnit: "lb",
		repetitionUnit: "Reps",
	})),
});

const describeSets = (
	sets: WorkoutSetOverrides[],
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>,
) =>
	describeSetGroup(createWorkoutSetGroup({ sets }), lastPerformanceByExercise);

const describeSuperset = (
	sets: WorkoutSetOverrides[],
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>,
) =>
	describeSetGroup(
		createWorkoutSetGroup({ type: "SUPERSET", sets }),
		lastPerformanceByExercise,
	);

const setNumbers = (sets: WorkoutSetOverrides[]) =>
	describeSets(sets).rows.map((row) => row.setNumber);
const roundNumbers = (sets: WorkoutSetOverrides[]) =>
	describeSets(sets).rows.map((row) => row.roundNumber);
const previousWeights = (
	sets: WorkoutSetOverrides[],
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>,
) =>
	describeSets(sets, lastPerformanceByExercise).rows.map(
		(row) => row.previousSet?.weight,
	);

describe("set group title", () => {
	it.each([
		{ exercises: [], title: "Unknown exercise" },
		{ exercises: ["Squat", "Squat"], title: "Squat" },
		{
			exercises: ["Lunge", "Calf raise", "Lunge"],
			title: "Lunge + Calf raise",
		},
		{
			exercises: ["Lunge", "Calf raise", "Leg curl", "Plank"],
			title: "Lunge + Calf raise + 2 more",
		},
	])("is $title for sets of $exercises", ({ exercises, title }) => {
		expect(describeSets(exercises.map((name) => set(name))).title).toBe(title);
	});

	it("names only the exercises the lifter can see", () => {
		expect(describeSets([hiddenSet("hidden"), set("Squat")]).title).toBe(
			"Squat",
		);
		expect(describeSets([hiddenSet("hidden")]).title).toBe("Unknown exercise");
	});
});

describe("set group numbering", () => {
	it("advances the set number only on normal sets", () => {
		expect(
			setNumbers([
				warmup("Squat"),
				set("Squat"),
				set("Squat", { type: "DROPSET" }),
				set("Squat"),
			]),
		).toEqual([0, 1, 1, 2]);
	});

	it("counts sets and rounds for each exercise, warmups only as rounds", () => {
		const sets = [
			warmup("Bench"),
			set("Bench"),
			set("Row"),
			set("Bench"),
			set("Row"),
		];

		expect(setNumbers(sets)).toEqual([0, 1, 1, 2, 2]);
		expect(roundNumbers(sets)).toEqual([1, 2, 1, 3, 2]);
		expect(describeSets(sets).rows.map((row) => row.exerciseSetIndex)).toEqual([
			0, 1, 0, 2, 1,
		]);
	});

	it("counts two hidden exercises apart", () => {
		expect(
			setNumbers([
				hiddenSet("hidden-1"),
				hiddenSet("hidden-2"),
				hiddenSet("hidden-1"),
			]),
		).toEqual([1, 1, 2]);
	});
});

describe("superset", () => {
	it("is not a normal group whose sets share an exercise", () => {
		const group = describeSets([set("Squat"), set("Squat")]);

		expect(group.isSuperset).toBe(false);
		expect(group.rows.map((row) => row.exerciseName)).toEqual([
			undefined,
			undefined,
		]);
	});

	it("is any group with more than one exercise, naming each row's", () => {
		const group = describeSets([set("Bench"), set("Row"), set("Bench")]);

		expect(group.isSuperset).toBe(true);
		expect(group.exercises.map(({ id }) => id)).toEqual(["Bench", "Row"]);
		expect(group.rows.map((row) => row.exerciseName)).toEqual([
			"Bench",
			"Row",
			"Bench",
		]);
		expect(group.replaceableExercise).toBeUndefined();
	});

	it("is a SUPERSET group with one exercise, which can still be replaced", () => {
		const group = describeSuperset([set("Bench"), set("Bench")]);

		expect(group.isSuperset).toBe(true);
		expect(group.rows.map((row) => row.exerciseName)).toEqual([
			"Bench",
			"Bench",
		]);
		expect(group.replaceableExercise?.id).toBe("Bench");
	});

	it("counts a hidden exercise without listing it", () => {
		const group = describeSets([hiddenSet("hidden"), set("Bench")]);

		expect(group.isSuperset).toBe(true);
		expect(group.exercises.map(({ id }) => id)).toEqual(["Bench"]);
		expect(group.rows.map((row) => row.exerciseName)).toEqual([
			"Unknown exercise",
			"Bench",
		]);
		expect(group.replaceableExercise).toBeUndefined();
	});
});

describe("replaceable exercise", () => {
	it("is the one exercise every set uses, when the lifter can see it", () => {
		expect(
			describeSets([set("Squat"), set("Squat")]).replaceableExercise?.id,
		).toBe("Squat");
		expect(
			describeSets([hiddenSet("hidden")]).replaceableExercise,
		).toBeUndefined();
		expect(describeSets([]).replaceableExercise).toBeUndefined();
	});
});

describe("Previous", () => {
	it("matches sets by their index within their exercise, warmups included", () => {
		expect(
			previousWeights([warmup("Bench"), set("Row"), set("Bench"), set("Row")], {
				Bench: performance(135, 180),
				Row: performance(65),
			}),
		).toEqual([135, 65, 180, undefined]);
	});

	it("is empty without a performance", () => {
		const group = describeSets([set("Bench")]);

		expect(group.rows[0].previousSet).toBeUndefined();
		expect(group.lastPerformances).toEqual([]);
	});

	it("never gives a hidden exercise's performance to a visible one", () => {
		const sets = [hiddenSet("hidden"), set("Bench")];
		const byExercise = { hidden: performance(99) };

		expect(previousWeights(sets, byExercise)).toEqual([99, undefined]);
		expect(describeSets(sets, byExercise).lastPerformances).toEqual([]);
	});

	it("lists the last performance of each exercise that has one", () => {
		const bench = performance(135, 180);
		const row = performance(65);

		expect(
			describeSets([set("Row"), set("Bench"), set("Curl"), set("Plank")], {
				Bench: bench,
				Row: row,
				Curl: performance(),
			}).lastPerformances,
		).toEqual([
			{ exerciseId: "Row", exerciseName: "Row", performance: row },
			{ exerciseId: "Bench", exerciseName: "Bench", performance: bench },
		]);
	});

	it("keeps the last performance of a group's only exercise when it is hidden", () => {
		const hidden = performance(99);

		expect(
			describeSets([hiddenSet("hidden")], { hidden }).lastPerformances,
		).toEqual([
			{
				exerciseId: "hidden",
				exerciseName: "Unknown exercise",
				performance: hidden,
			},
		]);
	});
});

describe("set summary", () => {
	it("gives a set's load for position choices", () => {
		const squat = createWorkoutSet({ weight: 185, reps: 5 });

		expect(formatSetSummary(squat)).toBe("185 lb × 5");
		expect(formatSetSummary(squat, "Squat")).toBe("Squat · 185 lb × 5");
	});
});
