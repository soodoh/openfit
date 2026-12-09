import { describe, expect, it } from "vitest";
import type { ExerciseHistorySessionDto } from "./api-types";
import {
	estimateAxis,
	estimateSeries,
	formatCompactNumber,
	peakWeekIndex,
	volumeAxis,
} from "./signal-charts";

function session(
	sessionId: string,
	date: string,
	bestE1rm: number,
): ExerciseHistorySessionDto {
	return {
		sessionId,
		sessionName: `Session ${sessionId}`,
		date,
		sets: [],
		bestWeight: bestE1rm > 0 ? 100 : 0,
		bestE1rm,
		totalVolume: 0,
	};
}

describe("signal-charts", () => {
	describe("volumeAxis", () => {
		it("uses a zero-based scale with round ticks above the peak", () => {
			expect(volumeAxis(15_800)).toEqual({
				max: 20_000,
				ticks: [0, 10_000, 20_000],
			});
			expect(volumeAxis(1_850)).toEqual({
				max: 2_000,
				ticks: [0, 1_000, 2_000],
			});
		});

		it("keeps an outlier on the same linear scale without breaking it", () => {
			expect(volumeAxis(1_200_000)).toEqual({
				max: 1_500_000,
				ticks: [0, 500_000, 1_000_000, 1_500_000],
			});
		});

		it("returns a single zero tick when there is no volume", () => {
			expect(volumeAxis(0)).toEqual({ max: 0, ticks: [0] });
		});
	});

	describe("estimateAxis", () => {
		it("pads the estimate range to round weight ticks", () => {
			expect(estimateAxis([184, 198, 221.7, 212.5])).toEqual({
				min: 180,
				max: 240,
				ticks: [180, 200, 220, 240],
			});
		});

		it("gives a flat series a visible band around its value", () => {
			expect(estimateAxis([100, 100])).toEqual({
				min: 95,
				max: 105,
				ticks: [95, 100, 105],
			});
		});

		it("never extends the weight scale below zero", () => {
			expect(estimateAxis([2, 3]).min).toBe(0);
		});
	});

	describe("formatCompactNumber", () => {
		it("formats compact tick labels", () => {
			expect(formatCompactNumber(0)).toBe("0");
			expect(formatCompactNumber(850)).toBe("850");
			expect(formatCompactNumber(1_000)).toBe("1k");
			expect(formatCompactNumber(12_500)).toBe("12.5k");
			expect(formatCompactNumber(1_200_000)).toBe("1.2M");
		});
	});

	describe("peakWeekIndex", () => {
		it("returns the latest week holding the highest volume", () => {
			expect(peakWeekIndex([{ volume: 5 }, { volume: 9 }, { volume: 9 }])).toBe(
				2,
			);
			expect(peakWeekIndex([{ volume: 12 }, { volume: 0 }])).toBe(0);
		});

		it("returns -1 when no week has volume", () => {
			expect(peakWeekIndex([{ volume: 0 }, { volume: 0 }])).toBe(-1);
			expect(peakWeekIndex([])).toBe(-1);
		});
	});

	describe("estimateSeries", () => {
		const sessions = [
			session("c", "2026-04-08T12:00:00.000Z", 212.5),
			session("b", "2026-03-27T12:00:00.000Z", 221.7),
			session("gap", "2026-03-12T12:00:00.000Z", 0),
			session("a", "2026-02-17T12:00:00.000Z", 184),
		];

		it("orders sessions oldest first and keeps sessions without an estimate as gaps", () => {
			const series = estimateSeries(sessions, null);
			expect(series.map((point) => [point.sessionId, point.estimate])).toEqual([
				["a", 184],
				["gap", null],
				["b", 221.7],
				["c", 212.5],
			]);
		});

		it("marks the session that holds the record", () => {
			const series = estimateSeries(sessions, {
				value: 221.7,
				unit: "lbs",
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "b",
			});
			expect(
				series
					.filter((point) => point.isRecord)
					.map((point) => point.sessionId),
			).toEqual(["b"]);
		});

		it("marks only the record's session when two sessions tie on date and estimate", () => {
			const tied = [
				session("newer", "2026-03-27T12:00:00.000Z", 221.7),
				session("older", "2026-03-27T12:00:00.000Z", 221.7),
			];
			const series = estimateSeries(tied, {
				value: 221.7,
				unit: "lbs",
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "older",
			});
			expect(
				series
					.filter((point) => point.isRecord)
					.map((point) => point.sessionId),
			).toEqual(["older"]);
		});

		it("marks no point when the record's session is not returned, even if a visible session matches its date and value", () => {
			const series = estimateSeries(sessions, {
				value: 221.7,
				unit: "lbs",
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "not-returned",
			});
			expect(series.some((point) => point.isRecord)).toBe(false);
		});
	});
});
