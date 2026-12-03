import { describe, expect, it } from "vitest";
import {
	calculateEstimated1RM,
	calculateSetVolume,
	formatLastSetHint,
} from "./exercise-metrics";

describe("exercise-metrics", () => {
	describe("calculateEstimated1RM", () => {
		it("returns 0 when weight or reps are non-positive or non-finite", () => {
			expect(calculateEstimated1RM(0, 8)).toBe(0);
			expect(calculateEstimated1RM(-100, 8)).toBe(0);
			expect(calculateEstimated1RM(185, 0)).toBe(0);
			expect(calculateEstimated1RM(185, -3)).toBe(0);
			expect(calculateEstimated1RM(Number.NaN, 5)).toBe(0);
			expect(calculateEstimated1RM(185, Number.POSITIVE_INFINITY)).toBe(0);
		});

		it("returns the exact weight for a 1-rep set", () => {
			expect(calculateEstimated1RM(225, 1)).toBe(225);
			expect(calculateEstimated1RM(102.5, 1)).toBe(102.5);
		});

		it("computes Epley estimated 1RM rounded to one decimal place", () => {
			// 185 * (1 + 8/30) = 234.333... -> 234.3
			expect(calculateEstimated1RM(185, 8)).toBe(234.3);
			// 100 * (1 + 10/30) = 133.333... -> 133.3
			expect(calculateEstimated1RM(100, 10)).toBe(133.3);
			// 200 * (1 + 6/30) = 240
			expect(calculateEstimated1RM(200, 6)).toBe(240);
		});
	});

	describe("calculateSetVolume", () => {
		it("returns 0 when weight or reps are non-positive or non-finite", () => {
			expect(calculateSetVolume(0, 10)).toBe(0);
			expect(calculateSetVolume(-50, 10)).toBe(0);
			expect(calculateSetVolume(135, 0)).toBe(0);
			expect(calculateSetVolume(135, -2)).toBe(0);
			expect(calculateSetVolume(Number.NaN, 10)).toBe(0);
			expect(calculateSetVolume(135, Number.POSITIVE_INFINITY)).toBe(0);
		});

		it("multiplies weight and reps for valid positive sets", () => {
			expect(calculateSetVolume(185, 8)).toBe(1480);
			expect(calculateSetVolume(62.5, 4)).toBe(250);
		});
	});

	describe("formatLastSetHint", () => {
		it("formats weighted rep sets with weight unit", () => {
			expect(
				formatLastSetHint({
					weight: 185,
					reps: 8,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				}),
			).toBe("185 lbs × 8");

			expect(
				formatLastSetHint({
					weight: 100,
					reps: 5,
					weightUnit: "kg",
					repetitionUnit: "Repetitions",
				}),
			).toBe("100 kg × 5");
		});

		it("formats weighted sets without weight unit or with non-rep units", () => {
			expect(formatLastSetHint({ weight: 185, reps: 8 })).toBe("185 × 8");
			expect(
				formatLastSetHint({
					weight: 25,
					reps: 45,
					weightUnit: "lbs",
					repetitionUnit: "Seconds",
				}),
			).toBe("25 lbs × 45 Seconds");
		});

		it("formats bodyweight or zero-weight sets with rep or duration units", () => {
			expect(
				formatLastSetHint({
					weight: 0,
					reps: 12,
					weightUnit: "lbs",
					repetitionUnit: "Repetitions",
				}),
			).toBe("12 reps");

			expect(
				formatLastSetHint({
					weight: 0,
					reps: 12,
					repetitionUnit: null,
				}),
			).toBe("12 reps");

			expect(
				formatLastSetHint({
					weight: 0,
					reps: 45,
					repetitionUnit: "Seconds",
				}),
			).toBe("45 Seconds");
		});
	});
});
