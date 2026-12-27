import { describe, expect, it } from "vitest";
import { formatLastSetHint, formatRepsRecord } from "./exercise-metrics";

describe("exercise-metrics", () => {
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

describe("formatRepsRecord", () => {
	it.each([
		[{ reps: 12, addedWeight: 0 }, "12 reps"],
		[{ reps: 12, addedWeight: 22.5 }, "12 reps (+22.5 kg)"],
		[{ reps: 1, addedWeight: 40 }, "1 rep (+40 kg)"],
	])("words %o as %s", (record, wording) => {
		expect(formatRepsRecord(record, "kg")).toBe(wording);
	});
});
