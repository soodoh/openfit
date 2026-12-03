import { describe, expect, it } from "vitest";
import {
	type AnalyticsSessionInput,
	type AnalyticsSetInput,
	computeDashboardAnalytics,
} from "./analytics";

function makeSet(
	overrides: Partial<AnalyticsSetInput> & {
		exerciseId?: string;
		exerciseName?: string;
		muscles?: Array<{ id: string; name: string }>;
		unit?: string | null;
	} = {},
): AnalyticsSetInput {
	const exerciseId = overrides.exerciseId ?? "ex-bench";
	const exerciseName = overrides.exerciseName ?? "Bench Press";
	const muscles = overrides.muscles ?? [{ id: "mg-chest", name: "chest" }];
	const unit = overrides.unit === undefined ? "lbs" : overrides.unit;

	return {
		exerciseId,
		reps: overrides.reps ?? 5,
		weight: overrides.weight ?? 135,
		completed: overrides.completed ?? true,
		weightUnit: unit === null ? null : { name: unit },
		exercise:
			overrides.exercise !== undefined
				? overrides.exercise
				: {
						id: exerciseId,
						name: exerciseName,
						primaryMuscles: muscles.map((muscleGroup) => ({ muscleGroup })),
					},
	};
}

function makeSession(
	overrides: Partial<AnalyticsSessionInput> & {
		id: string;
		startTime: Date | string;
		sets?: AnalyticsSetInput[];
	},
): AnalyticsSessionInput {
	return {
		id: overrides.id,
		startTime: overrides.startTime,
		endTime:
			overrides.endTime !== undefined
				? overrides.endTime
				: new Date(
						(overrides.startTime instanceof Date
							? overrides.startTime
							: new Date(overrides.startTime)
						).getTime() + 3_600_000,
					),
		setGroups: overrides.setGroups ?? [{ sets: overrides.sets ?? [] }],
	};
}

describe("computeDashboardAnalytics", () => {
	const now = new Date("2026-04-08T12:00:00.000Z"); // Wednesday, week Monday = 2026-04-06

	it("returns 8 empty Monday-start weekly buckets and defaults when no sessions exist", () => {
		const result = computeDashboardAnalytics([], now);

		expect(result.weeklyVolume).toHaveLength(8);
		expect(result.weeklyVolume[0]).toEqual({
			weekStart: "2026-02-16",
			label: "Feb 16",
			sessions: 0,
			sets: 0,
			volume: 0,
		});
		expect(result.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 0,
			sets: 0,
			volume: 0,
		});
		expect(result.muscleGroupDistribution).toEqual([]);
		expect(result.personalRecords).toEqual([]);
		expect(result.sessionPrCounts).toEqual({});
		expect(result.primaryWeightUnit).toBe("lbs");
		expect(result.totalVolume30d).toBe(0);
	});

	it("handles Sunday as the end of the Monday-start week and defaults now when omitted", () => {
		const sunday = new Date("2026-04-12T18:00:00.000Z");
		const result = computeDashboardAnalytics([], sunday);

		expect(result.weeklyVolume[7].weekStart).toBe("2026-04-06");
		expect(result.weeklyVolume[7].label).toBe("Apr 6");

		const defaultNowResult = computeDashboardAnalytics([]);
		expect(defaultNowResult.weeklyVolume).toHaveLength(8);
	});

	it("ignores incomplete sessions and uncompleted sets, and aggregates weekly volume and 30d totals", () => {
		const sessions: AnalyticsSessionInput[] = [
			// Incomplete session (ignored)
			makeSession({
				id: "session-active",
				startTime: "2026-04-08T09:00:00.000Z",
				endTime: null,
				sets: [makeSet({ weight: 300, reps: 5 })],
			}),
			// Current week session (2026-04-06)
			makeSession({
				id: "session-current",
				startTime: "2026-04-07T10:00:00.000Z",
				sets: [
					makeSet({ weight: 200, reps: 5, completed: true }), // 1000
					makeSet({ weight: 200, reps: 5, completed: false }), // ignored
					makeSet({ weight: 0, reps: 10, completed: true }), // bodyweight: counts set, 0 volume
				],
			}),
			// Session 2 weeks ago (2026-03-23), within 30d
			makeSession({
				id: "session-2w",
				startTime: new Date("2026-03-25T10:00:00.000Z"),
				sets: [makeSet({ weight: 102.5, reps: 5 })], // 512.5
			}),
			// Session older than 30d (still inside 8w window: 2026-02-23)
			makeSession({
				id: "session-old",
				startTime: "2026-02-24T10:00:00.000Z",
				sets: [makeSet({ weight: 150, reps: 10 })], // 1500
			}),
			// Session older than 8w window (still counts toward PRs, not weeklyVolume)
			makeSession({
				id: "session-ancient",
				startTime: "2025-11-01T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-deadlift",
						exerciseName: "Deadlift",
						weight: 315,
						reps: 3,
					}),
				],
			}),
		];

		const result = computeDashboardAnalytics(sessions, now);

		// Current week bucket (index 7: 2026-04-06)
		expect(result.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 1,
			sets: 2,
			volume: 1000,
		});
		// 2 weeks ago bucket (index 5: 2026-03-23)
		expect(result.weeklyVolume[5]).toEqual({
			weekStart: "2026-03-23",
			label: "Mar 23",
			sessions: 1,
			sets: 1,
			volume: 512.5,
		});
		// 6 weeks ago bucket (index 1: 2026-02-23)
		expect(result.weeklyVolume[1]).toEqual({
			weekStart: "2026-02-23",
			label: "Feb 23",
			sessions: 1,
			sets: 1,
			volume: 1500,
		});
		// 30d total includes session-current (1000) + session-2w (512.5)
		expect(result.totalVolume30d).toBe(1512.5);
		// Ancient deadlift still appears in all-time personalRecords
		expect(
			result.personalRecords.find((pr) => pr.exerciseId === "ex-deadlift"),
		).toMatchObject({
			exerciseName: "Deadlift",
			maxWeight: 315,
			sessionId: "session-ancient",
		});
	});

	it("tracks chronological personal records and counts only genuine beaten PRs per exercise per session", () => {
		// Deliberately pass out of chronological order to verify sorting
		const sessions: AnalyticsSessionInput[] = [
			// Session 3 (newest): beats bench maxWeight (205 > 200) AND squat e1rm (225x8 > 250x1)
			makeSession({
				id: "s-3",
				startTime: "2026-04-06T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-bench",
						exerciseName: "Bench Press",
						weight: 205,
						reps: 5,
					}),
					// Second heavier bench set in same session still counts as 1 PR for bench
					makeSet({
						exerciseId: "ex-bench",
						exerciseName: "Bench Press",
						weight: 210,
						reps: 5,
					}),
					makeSet({
						exerciseId: "ex-squat",
						exerciseName: "Squat",
						weight: 225,
						reps: 8, // e1rm = 285 > 250
					}),
				],
			}),
			// Session 2 (middle): lighter bench (no PR), first squat (baseline, no PR)
			makeSession({
				id: "s-2",
				startTime: "2026-03-20T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-bench",
						exerciseName: "Bench Press",
						weight: 185,
						reps: 5,
					}),
					makeSet({
						exerciseId: "ex-squat",
						exerciseName: "Squat",
						weight: 250,
						reps: 1, // e1rm = 250
					}),
				],
			}),
			// Session 1 (oldest): first bench (baseline, no PR)
			makeSession({
				id: "s-1",
				startTime: "2026-03-01T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-bench",
						exerciseName: "Bench Press",
						weight: 200,
						reps: 5,
					}),
				],
			}),
		];

		const result = computeDashboardAnalytics(sessions, now);

		// s-1 and s-2 established baselines; only s-3 beat prior records (2 exercises)
		expect(result.sessionPrCounts).toEqual({
			"s-3": 2,
		});

		expect(result.personalRecords).toHaveLength(2);
		// Both achieved on s-3; sorted by bestE1rm desc on date tie (Squat 285 > Bench 245)
		expect(result.personalRecords[0]).toEqual({
			exerciseId: "ex-squat",
			exerciseName: "Squat",
			maxWeight: 250,
			bestE1rm: 285,
			unit: "lbs",
			date: "2026-04-06T10:00:00.000Z",
			sessionId: "s-3",
		});
		expect(result.personalRecords[1]).toEqual({
			exerciseId: "ex-bench",
			exerciseName: "Bench Press",
			maxWeight: 210,
			bestE1rm: 245,
			unit: "lbs",
			date: "2026-04-06T10:00:00.000Z",
			sessionId: "s-3",
		});
	});

	it("handles tie-breaking, missing exercise/unit metadata, and caps PRs to top 10", () => {
		const sets: AnalyticsSetInput[] = [];
		for (let i = 1; i <= 12; i += 1) {
			sets.push(
				makeSet({
					exerciseId: `ex-${i}`,
					exerciseName: `Exercise ${String(i).padStart(2, "0")}`,
					weight: 100,
					reps: 5,
					unit: i % 2 === 0 ? "kg" : "lbs",
				}),
			);
		}

		// Two sessions at identical timestamp to exercise session id tie-break,
		// plus missing exercise/unit fallback
		const sessions: AnalyticsSessionInput[] = [
			makeSession({
				id: "s-b",
				startTime: "2026-04-05T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-missing",
						exercise: null,
						weight: 120,
						reps: 5,
						unit: null,
					}),
					makeSet({
						exerciseId: "ex-missing",
						exercise: null,
						weight: 110,
						reps: 10, // lower weight, higher e1rm (146.7 > 140), no unit
						unit: null,
					}),
				],
			}),
			makeSession({
				id: "s-a",
				startTime: "2026-04-05T10:00:00.000Z",
				sets: [
					makeSet({
						exerciseId: "ex-missing",
						exercise: null,
						weight: 100,
						reps: 5,
						unit: "kg",
					}),
				],
			}),
			makeSession({
				id: "s-c",
				startTime: "2026-04-04T10:00:00.000Z",
				sets,
			}),
		];

		const result = computeDashboardAnalytics(sessions, now);

		expect(result.personalRecords).toHaveLength(10);
		// s-b beat s-a on ex-missing and preserved prior unit "kg" when s-b had null unit
		expect(result.personalRecords[0]).toEqual({
			exerciseId: "ex-missing",
			exerciseName: "Unknown Exercise",
			maxWeight: 120,
			bestE1rm: 146.7,
			unit: "kg",
			date: "2026-04-05T10:00:00.000Z",
			sessionId: "s-b",
		});
		expect(result.sessionPrCounts["s-b"]).toBe(1);
		// 7 kg sets (6 in s-c + 1 in s-a) vs 6 lbs sets -> primaryWeightUnit is "kg"
		expect(result.primaryWeightUnit).toBe("kg");
	});

	it("breaks primaryWeightUnit ties alphabetically and caps muscle group distribution to top 8", () => {
		const sets: AnalyticsSetInput[] = [];
		// 10 distinct muscle groups in last 30 days (with duplicates & null muscleGroup to test deduplication)
		for (let i = 1; i <= 10; i += 1) {
			const count = i <= 2 ? 4 : 11 - i; // mg-1 & mg-2 tie at 4 sets
			for (let j = 0; j < count; j += 1) {
				sets.push(
					makeSet({
						exerciseId: `ex-${i}`,
						exerciseName: `Exercise ${i}`,
						weight: 100,
						reps: 5,
						unit: i <= 5 ? "lbs" : "kg",
						exercise: {
							id: `ex-${i}`,
							name: `Exercise ${i}`,
							primaryMuscles: [
								{
									muscleGroup: {
										id: `mg-${i}`,
										name: `muscle-${String(i).padStart(2, "0")}`,
									},
								},
								{
									muscleGroup: {
										id: `mg-${i}`,
										name: `muscle-${String(i).padStart(2, "0")}`,
									},
								},
								{ muscleGroup: null },
							],
						},
					}),
				);
			}
		}

		// Equal kg and lbs counts to test alphabetical tie-break ("kg" < "lbs")
		const unitTieSessions: AnalyticsSessionInput[] = [
			makeSession({
				id: "s-tie",
				startTime: "2026-04-07T10:00:00.000Z",
				sets: [makeSet({ unit: "lbs" }), makeSet({ unit: "kg" })],
			}),
		];
		expect(
			computeDashboardAnalytics(unitTieSessions, now).primaryWeightUnit,
		).toBe("kg");

		const muscleResult = computeDashboardAnalytics(
			[
				makeSession({
					id: "s-muscles",
					startTime: "2026-04-07T10:00:00.000Z",
					sets,
				}),
			],
			now,
		);

		expect(muscleResult.muscleGroupDistribution).toHaveLength(8);
		// mg-3 has 8 sets (11 - 3 = 8), highest
		expect(muscleResult.muscleGroupDistribution[0].muscleGroupId).toBe("mg-3");
		expect(muscleResult.muscleGroupDistribution[0].sets).toBe(8);
		// mg-1 and mg-2 tie at 4 sets and are ordered alphabetically
		const tied = muscleResult.muscleGroupDistribution.filter(
			(m) => m.sets === 4,
		);
		expect(tied.map((m) => m.name)).toEqual([
			"muscle-01",
			"muscle-02",
			"muscle-07",
		]);
		expect(
			muscleResult.muscleGroupDistribution.every(
				(m) => m.percentage > 0 && m.percentage <= 100,
			),
		).toBe(true);
	});
});
