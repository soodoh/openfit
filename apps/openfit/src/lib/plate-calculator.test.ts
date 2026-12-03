import { describe, expect, it } from "vitest";
import {
	BAR_WEIGHT_PRESETS,
	calculateBarbellPlates,
	DEFAULT_BAR_WEIGHT,
	resolvePlateUnit,
	STANDARD_PLATES,
} from "./plate-calculator";

describe("plate-calculator", () => {
	it("exposes standard plates, bar presets, and default bar weights", () => {
		expect(STANDARD_PLATES.lbs).toEqual([45, 35, 25, 10, 5, 2.5]);
		expect(STANDARD_PLATES.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
		expect(BAR_WEIGHT_PRESETS.lbs).toEqual([45, 35, 15]);
		expect(BAR_WEIGHT_PRESETS.kg).toEqual([20, 15, 10]);
		expect(DEFAULT_BAR_WEIGHT).toEqual({ lbs: 45, kg: 20 });
	});

	it("normalizes weight unit names to kg or lbs", () => {
		expect(resolvePlateUnit("kg")).toBe("kg");
		expect(resolvePlateUnit("KG")).toBe("kg");
		expect(resolvePlateUnit(" kgs ")).toBe("kg");
		expect(resolvePlateUnit("kilogram")).toBe("kg");
		expect(resolvePlateUnit("Kilograms")).toBe("kg");
		expect(resolvePlateUnit("lbs")).toBe("lbs");
		expect(resolvePlateUnit("lb")).toBe("lbs");
		expect(resolvePlateUnit("Pounds")).toBe("lbs");
		expect(resolvePlateUnit(null)).toBe("lbs");
		expect(resolvePlateUnit(undefined)).toBe("lbs");
	});

	it("calculates exact plate breakdowns in lbs", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: 225,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [{ weight: 45, count: 2 }],
			perSideWeight: 90,
			achievableWeight: 225,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});

		expect(
			calculateBarbellPlates({
				targetWeight: 250,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [
				{ weight: 45, count: 2 },
				{ weight: 10, count: 1 },
				{ weight: 2.5, count: 1 },
			],
			perSideWeight: 102.5,
			achievableWeight: 250,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});
	});

	it("calculates exact fractional plate breakdowns in kg without floating-point drift", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: 22.5,
				barWeight: 20,
				unit: "kg",
			}),
		).toEqual({
			platesPerSide: [{ weight: 1.25, count: 1 }],
			perSideWeight: 1.25,
			achievableWeight: 22.5,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});

		expect(
			calculateBarbellPlates({
				targetWeight: 147.5,
				barWeight: 20,
				unit: "kg",
			}),
		).toEqual({
			platesPerSide: [
				{ weight: 25, count: 2 },
				{ weight: 10, count: 1 },
				{ weight: 2.5, count: 1 },
				{ weight: 1.25, count: 1 },
			],
			perSideWeight: 63.75,
			achievableWeight: 147.5,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});
	});

	it("handles target weight equal to the bar weight as an empty bar", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: 45,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [],
			perSideWeight: 0,
			achievableWeight: 45,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});
	});

	it("flags targets below the bar weight", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: 30,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [],
			perSideWeight: 0,
			achievableWeight: 45,
			remainder: 0,
			isExact: false,
			belowBarWeight: true,
		});
	});

	it("reports nearest loadable weight and remainder when target is not evenly loadable", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: 138,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [{ weight: 45, count: 1 }],
			perSideWeight: 45,
			achievableWeight: 135,
			remainder: 3,
			isExact: false,
			belowBarWeight: false,
		});

		expect(
			calculateBarbellPlates({
				targetWeight: 61.3,
				barWeight: 20,
				unit: "kg",
			}),
		).toEqual({
			platesPerSide: [{ weight: 20, count: 1 }],
			perSideWeight: 20,
			achievableWeight: 60,
			remainder: 1.3,
			isExact: false,
			belowBarWeight: false,
		});
	});

	it("handles non-finite or negative weights defensively", () => {
		expect(
			calculateBarbellPlates({
				targetWeight: Number.NaN,
				barWeight: 45,
				unit: "lbs",
			}),
		).toEqual({
			platesPerSide: [],
			perSideWeight: 0,
			achievableWeight: 45,
			remainder: 0,
			isExact: false,
			belowBarWeight: true,
		});

		expect(
			calculateBarbellPlates({
				targetWeight: 50,
				barWeight: Number.NaN,
				unit: "kg",
			}),
		).toEqual({
			platesPerSide: [{ weight: 25, count: 1 }],
			perSideWeight: 25,
			achievableWeight: 50,
			remainder: 0,
			isExact: true,
			belowBarWeight: false,
		});
	});
});
