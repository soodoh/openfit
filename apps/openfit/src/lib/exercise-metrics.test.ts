import { describe, expect, it } from "vitest";
import {
	formatRepsRecord,
	formatSetText,
	weightLabel,
} from "./exercise-metrics";

describe("formatSetText of an external or hidden exercise", () => {
	it("formats weighted rep sets with weight unit", () => {
		expect(
			formatSetText(
				{
					weight: 185,
					reps: 8,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				},
				"external",
			),
		).toBe("185 lbs × 8");

		expect(
			formatSetText(
				{
					weight: 100,
					reps: 5,
					weightUnit: "kg",
					repetitionUnit: "Repetitions",
				},
				"external",
			),
		).toBe("100 kg × 5");
	});

	it("formats weighted sets without weight unit or with non-rep units", () => {
		expect(formatSetText({ weight: 185, reps: 8 }, "external")).toBe("185 × 8");
		expect(
			formatSetText(
				{
					weight: 25,
					reps: 45,
					weightUnit: "lbs",
					repetitionUnit: "Seconds",
				},
				"external",
			),
		).toBe("25 lbs × 45 Seconds");
	});

	it("formats bodyweight or zero-weight sets with rep or duration units", () => {
		expect(
			formatSetText(
				{
					weight: 0,
					reps: 12,
					weightUnit: "lbs",
					repetitionUnit: "Repetitions",
				},
				"external",
			),
		).toBe("12 reps");

		expect(
			formatSetText(
				{
					weight: 0,
					reps: 12,
					repetitionUnit: null,
				},
				"external",
			),
		).toBe("12 reps");

		expect(
			formatSetText(
				{
					weight: 0,
					reps: 45,
					repetitionUnit: "Seconds",
				},
				"external",
			),
		).toBe("45 Seconds");
	});
});

describe("formatRepsRecord", () => {
	it.each([
		[{ reps: 12, addedWeight: 0 }, "12 reps"],
		[{ reps: 12, addedWeight: 22.5 }, "12 reps (+22.5 kg)"],
		[{ reps: 1, addedWeight: 40 }, "1 rep (+40 kg)"],
	])("words %o as %s", (record, wording) => {
		expect(formatRepsRecord(record, "kg")).toBe(wording);
	});
});

describe("formatSetText by load type", () => {
	const set = {
		weight: 25,
		reps: 8,
		weightUnit: "lb",
		repetitionUnit: "Repetitions",
	};

	it.each([
		["bodyweight", {}, "+25 lb × 8"],
		["bodyweight", { weight: 0 }, "8 reps"],
		["bodyweight", { weight: 1, weightUnit: "Body Weight" }, "8 reps"],
		["bodyweight", { repetitionUnit: "Seconds" }, "+25 lb × 8 Seconds"],
		["bodyweight", { weight: 0, repetitionUnit: "Seconds" }, "8 Seconds"],
		["assisted", { weight: 60 }, "60 lb assist × 8"],
		["assisted", { weight: 0 }, "8 reps"],
		[
			"assisted",
			{ weight: 60, repetitionUnit: "Seconds" },
			"60 lb assist × 8 Seconds",
		],
		["assisted", { weight: 0, repetitionUnit: "Seconds" }, "8 Seconds"],
		["external", {}, "25 lb × 8"],
		[undefined, {}, "25 lb × 8"],
		["external", { weight: 1, weightUnit: "Body Weight" }, "1 Body Weight × 8"],
	] as const)(
		"words a %s set with %o as %s",
		(loadType, overrides, wording) => {
			expect(formatSetText({ ...set, ...overrides }, loadType)).toBe(wording);
		},
	);
});

describe("weightLabel", () => {
	it.each([
		["bodyweight", "Added weight"],
		["assisted", "Assistance"],
		["external", "Weight"],
		[undefined, "Weight"],
	] as const)("labels the weight of a %s exercise %s", (loadType, label) => {
		expect(weightLabel(loadType)).toBe(label);
	});
});
