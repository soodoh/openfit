import { describe, expect, it } from "vitest";
import type { SetGroupWithRelations, SetWithRelations } from "@/lib/types";
import { formatSetSummary, getGroupTitle } from "./group-title";

const set = (
	exercise: string | null,
	weight = 135,
	reps = 8,
	unit: string | null = "lb",
) =>
	({
		weight,
		reps,
		weightUnit: unit ? { id: unit, name: unit } : null,
		exercise: exercise
			? { id: exercise, name: exercise, imageUrl: null }
			: null,
	}) as SetWithRelations;

const group = (...sets: SetWithRelations[]) =>
	({ sets }) as SetGroupWithRelations;

describe("group titles", () => {
	it("names a group by its exercises in the order its sets use them", () => {
		expect(getGroupTitle(group())).toBe("Unknown exercise");
		expect(getGroupTitle(group(set("Squat"), set("Squat")))).toBe("Squat");
		expect(
			getGroupTitle(group(set("Lunge"), set("Calf raise"), set("Lunge"))),
		).toBe("Lunge + Calf raise");
		expect(
			getGroupTitle(
				group(set("Lunge"), set("Calf raise"), set("Leg curl"), set("Plank")),
			),
		).toBe("Lunge + Calf raise + 2 more");
	});

	it("summarizes a set's load for position choices", () => {
		expect(formatSetSummary(set("Squat", 185, 5))).toBe("185 lb × 5");
		expect(formatSetSummary(set("Lunge", 40, 10), "Lunge")).toBe(
			"Lunge · 40 lb × 10",
		);
		expect(formatSetSummary(set("Plank", 0, 30, null))).toBe("0 lbs × 30");
	});
});
