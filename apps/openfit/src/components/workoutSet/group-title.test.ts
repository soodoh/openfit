import { describe, expect, it } from "vitest";
import {
	createWorkoutSet,
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { formatSetSummary, getGroupTitle } from "./group-title";

const set = (
	exercise: string,
	weight = 135,
	reps = 8,
): WorkoutSetOverrides => ({
	exercise: { id: exercise, name: exercise },
	weight,
	reps,
});

const titleOf = (...sets: WorkoutSetOverrides[]) =>
	getGroupTitle(createWorkoutSetGroup({ sets }));
const summaryOf = (overrides: WorkoutSetOverrides, exerciseName?: string) =>
	formatSetSummary(createWorkoutSet(overrides), exerciseName);

describe("group titles", () => {
	it("names a group by its exercises in the order its sets use them", () => {
		expect(titleOf()).toBe("Unknown exercise");
		expect(titleOf(set("Squat"), set("Squat"))).toBe("Squat");
		expect(titleOf(set("Lunge"), set("Calf raise"), set("Lunge"))).toBe(
			"Lunge + Calf raise",
		);
		expect(
			titleOf(set("Lunge"), set("Calf raise"), set("Leg curl"), set("Plank")),
		).toBe("Lunge + Calf raise + 2 more");
	});

	it("summarizes a set's load for position choices", () => {
		expect(summaryOf(set("Squat", 185, 5))).toBe("185 lb × 5");
		expect(summaryOf(set("Lunge", 40, 10), "Lunge")).toBe("Lunge · 40 lb × 10");
	});
});
