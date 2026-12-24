import { describe, expect, expectTypeOf, it } from "vitest";
import type { WeightUnitName as LedgerWeightUnitName } from "@/lib/personal-records";
import {
	isTimeRepetitionUnit,
	REPETITION_UNIT,
	REPETITION_UNITS,
	type SeededRepetitionUnitName,
	type SeededWeightUnitName,
	WEIGHT_UNIT,
	WEIGHT_UNITS,
	type WeightUnitName,
} from "@/lib/units";
import type { SeedSet } from "@/test/workout-seed";

describe("seeded unit names", () => {
	it("exposes the canonical weight units with lb first for fallback defaults", () => {
		expect(WEIGHT_UNIT).toEqual({
			lb: "lb",
			kg: "kg",
			bodyWeight: "Body Weight",
		});
		expect(WEIGHT_UNITS).toEqual(["lb", "kg", "Body Weight"]);
	});

	it("exposes the canonical repetition units with Repetitions first for fallback defaults", () => {
		expect(REPETITION_UNIT).toEqual({
			repetitions: "Repetitions",
			seconds: "Seconds",
			minutes: "Minutes",
			miles: "Miles",
			kilometers: "Kilometers",
		});
		expect(REPETITION_UNITS).toEqual([
			"Repetitions",
			"Seconds",
			"Minutes",
			"Miles",
			"Kilometers",
		]);
	});

	it("narrows literal unit types and rejects unseeded names on SeedSet", () => {
		expectTypeOf<WeightUnitName>().toEqualTypeOf<"lb" | "kg">();
		expectTypeOf<WeightUnitName>().toEqualTypeOf<LedgerWeightUnitName>();
		expectTypeOf<SeededWeightUnitName>().toEqualTypeOf<
			"lb" | "kg" | "Body Weight"
		>();
		expectTypeOf<SeededRepetitionUnitName>().toEqualTypeOf<
			"Repetitions" | "Seconds" | "Minutes" | "Miles" | "Kilometers"
		>();
		expectTypeOf<SeedSet["weightUnit"]>().toEqualTypeOf<
			SeededWeightUnitName | undefined
		>();
		expectTypeOf<SeedSet["repetitionUnit"]>().toEqualTypeOf<
			SeededRepetitionUnitName | undefined
		>();

		const validSet: SeedSet = {
			exerciseId: "ex_1",
			order: 0,
			weightUnit: "Body Weight",
			repetitionUnit: "Seconds",
		};
		expect(validSet.weightUnit).toBe("Body Weight");

		const invalidWeightSet: SeedSet = {
			exerciseId: "ex_1",
			order: 0,
			// @ts-expect-error "lbs" is not a seeded weight unit name
			weightUnit: "lbs",
		};
		expect(invalidWeightSet.exerciseId).toBe("ex_1");

		const invalidRepSet: SeedSet = {
			exerciseId: "ex_1",
			order: 0,
			// @ts-expect-error "Reps" is not a seeded repetition unit name
			repetitionUnit: "Reps",
		};
		expect(invalidRepSet.exerciseId).toBe("ex_1");
	});
});

describe("isTimeRepetitionUnit", () => {
	it.each([
		["Seconds", true],
		["Minutes", true],
		["Repetitions", false],
		["Miles", false],
		["Kilometers", false],
	])("treats %s as time-based: %s", (unit, expected) => {
		expect(isTimeRepetitionUnit(unit)).toBe(expected);
	});
});
