import { describe, expect, it } from "vitest";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	type AnalyticsExerciseMetadata,
	computeDashboardAnalytics,
} from "./analytics";

type RowInput = Partial<PerformanceSetRow> & {
	sessionId: string;
	sessionStartTime: Date;
};

function makeRow(input: RowInput): PerformanceSetRow {
	return {
		setId: `${input.sessionId}_${input.exerciseId ?? "ex-bench"}_${input.order ?? 0}`,
		exerciseId: "ex-bench",
		order: 0,
		type: "NORMAL",
		reps: 5,
		weight: 135,
		weightUnitName: "lb",
		repetitionUnitName: "Repetitions",
		loadType: "external",
		bodyWeight: null,
		bodyWeightUnit: null,
		sessionName: input.sessionId,
		...input,
	};
}

function makeExercises(
	entries: Array<[string, AnalyticsExerciseMetadata]>,
): Map<string, AnalyticsExerciseMetadata> {
	return new Map(entries);
}

describe("computeDashboardAnalytics", () => {
	const now = new Date("2026-04-08T12:00:00.000Z"); // Wednesday, week Monday = 2026-04-06

	it("returns 8 empty Monday-start weekly buckets and defaults to lb when no rows exist", () => {
		const result = computeDashboardAnalytics([], { now });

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
		expect(result.primaryWeightUnit).toBe("lb");
		expect(result.totalVolume30d).toBe(0);
	});

	it("handles Sunday as the end of the Monday-start week and defaults options when omitted", () => {
		const sunday = new Date("2026-04-12T18:00:00.000Z");
		const result = computeDashboardAnalytics([], { now: sunday });

		expect(result.weeklyVolume[7].weekStart).toBe("2026-04-06");
		expect(result.weeklyVolume[7].label).toBe("Apr 6");

		const defaultResult = computeDashboardAnalytics([]);
		expect(defaultResult.weeklyVolume).toHaveLength(8);
		expect(defaultResult.primaryWeightUnit).toBe("lb");
	});

	it("reports separate per-metric record holders and excludes baseline from sessionPrCounts (150 × 4, then 160 × 1)", () => {
		const exercises = makeExercises([
			[
				"ex-bench",
				{
					name: "Bench Press",
					primaryMuscles: [{ id: "mg-1", name: "chest" }],
				},
			],
		]);
		const rows: PerformanceSetRow[] = [
			// Newest first, matching loadPerformanceSetRows
			makeRow({
				sessionId: "sess-heavy",
				sessionStartTime: new Date("2026-04-08T10:00:00.000Z"),
				weight: 160,
				reps: 1,
			}),
			makeRow({
				sessionId: "sess-reps",
				sessionStartTime: new Date("2026-04-01T10:00:00.000Z"),
				weight: 150,
				reps: 4,
			}),
		];

		const result = computeDashboardAnalytics(rows, {
			unit: "lb",
			exercises,
			now,
		});

		expect(result.personalRecords).toEqual([
			{
				exerciseId: "ex-bench",
				exerciseName: "Bench Press",
				unit: "lb",
				loadType: "external",
				heaviestWeight: {
					value: 160,
					date: "2026-04-08T10:00:00.000Z",
					sessionId: "sess-heavy",
				},
				estimated1RM: {
					value: 170,
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess-reps",
				},
				setVolume: {
					value: 600,
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess-reps",
				},
			},
		]);
		// sess-reps is baseline; only sess-heavy counts as setting a PR.
		expect(result.sessionPrCounts).toEqual({ "sess-heavy": 1 });
	});

	it("includes warmup sets in weekly and 30-day volume, converts kg and lb to the display unit, and rounds to one decimal place", () => {
		const exercises = makeExercises([
			[
				"ex-bench",
				{
					name: "Bench Press",
					primaryMuscles: [{ id: "mg-1", name: "chest" }],
				},
			],
			[
				"ex-deadlift",
				{
					name: "Deadlift",
					primaryMuscles: [{ id: "mg-2", name: "hamstrings" }],
				},
			],
		]);
		const rows: PerformanceSetRow[] = [
			// Current week (2026-04-06), within 30d:
			// 100 kg × 5 warmup -> 500 kg -> 1102.3113... lb
			makeRow({
				sessionId: "s-current",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				order: 0,
				type: "WARMUP",
				weight: 100,
				reps: 5,
				weightUnitName: "kg",
			}),
			// 200 lb × 5 normal -> 1000 lb
			makeRow({
				sessionId: "s-current",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				order: 1,
				weight: 200,
				reps: 5,
				weightUnitName: "lb",
			}),
			// Body Weight set: counts in sets & muscle balance, 0 volume, not a record
			makeRow({
				sessionId: "s-current",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				order: 2,
				weight: 10,
				reps: 10,
				weightUnitName: "Body Weight",
			}),
			// Timed set: counts in sets & muscle balance, 0 volume, not a record
			makeRow({
				sessionId: "s-current",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				order: 3,
				weight: 20,
				reps: 60,
				weightUnitName: "lb",
				repetitionUnitName: "Seconds",
			}),
			// 2 weeks ago (2026-03-23), within 30d: 102.5 lb × 5 = 512.5 lb
			makeRow({
				sessionId: "s-2w",
				sessionStartTime: new Date("2026-03-25T10:00:00.000Z"),
				weight: 102.5,
				reps: 5,
				weightUnitName: "lb",
			}),
			// Older than 30d, still inside 8w window (2026-02-23): 150 lb × 10 = 1500 lb
			makeRow({
				sessionId: "s-old",
				sessionStartTime: new Date("2026-02-24T10:00:00.000Z"),
				weight: 150,
				reps: 10,
				weightUnitName: "lb",
			}),
			// Older than 8w window: still appears in all-time personalRecords
			makeRow({
				sessionId: "s-ancient",
				sessionStartTime: new Date("2025-11-01T10:00:00.000Z"),
				exerciseId: "ex-deadlift",
				weight: 315,
				reps: 3,
				weightUnitName: "lb",
			}),
		];

		const result = computeDashboardAnalytics(rows, {
			unit: "lb",
			exercises,
			now,
		});

		// Current week: 1 session, 4 completed sets, volume = 1102.3113... + 1000 = 2102.3
		expect(result.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 1,
			sets: 4,
			volume: 2102.3,
		});
		expect(result.weeklyVolume[5]).toEqual({
			weekStart: "2026-03-23",
			label: "Mar 23",
			sessions: 1,
			sets: 1,
			volume: 512.5,
		});
		expect(result.weeklyVolume[1]).toEqual({
			weekStart: "2026-02-23",
			label: "Feb 23",
			sessions: 1,
			sets: 1,
			volume: 1500,
		});
		// 30d total = 2102.3113... + 512.5 = 2614.8113... -> 2614.8
		expect(result.totalVolume30d).toBe(2614.8);
		expect(result.primaryWeightUnit).toBe("lb");
		expect(
			result.personalRecords.find((pr) => pr.exerciseId === "ex-deadlift"),
		).toEqual({
			exerciseId: "ex-deadlift",
			exerciseName: "Deadlift",
			unit: "lb",
			loadType: "external",
			heaviestWeight: {
				value: 315,
				date: "2025-11-01T10:00:00.000Z",
				sessionId: "s-ancient",
			},
			estimated1RM: {
				value: 346.5,
				date: "2025-11-01T10:00:00.000Z",
				sessionId: "s-ancient",
			},
			setVolume: {
				value: 945,
				date: "2025-11-01T10:00:00.000Z",
				sessionId: "s-ancient",
			},
		});
	});

	it("uses the profile unit even when all sets are logged in another unit", () => {
		const rows: PerformanceSetRow[] = [
			makeRow({
				sessionId: "s-1",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				weight: 225,
				reps: 3,
				weightUnitName: "lb",
			}),
		];

		const result = computeDashboardAnalytics(rows, { unit: "kg", now });

		// 225 lb = 102.058... kg -> 102.1; E1RM = 247.5 lb = 112.264... kg -> 112.3; vol = 675 lb = 306.174... kg -> 306.2
		expect(result.primaryWeightUnit).toBe("kg");
		expect(result.totalVolume30d).toBe(306.2);
		expect(result.weeklyVolume[7].volume).toBe(306.2);
		expect(result.personalRecords[0]).toEqual({
			exerciseId: "ex-bench",
			exerciseName: "Unknown Exercise",
			unit: "kg",
			loadType: "external",
			heaviestWeight: {
				value: 102.1,
				date: "2026-04-07T10:00:00.000Z",
				sessionId: "s-1",
			},
			estimated1RM: {
				value: 112.3,
				date: "2026-04-07T10:00:00.000Z",
				sessionId: "s-1",
			},
			setVolume: {
				value: 306.2,
				date: "2026-04-07T10:00:00.000Z",
				sessionId: "s-1",
			},
		});
	});

	it("omits exercises without qualifying sets from personalRecords", () => {
		const rows: PerformanceSetRow[] = [
			makeRow({
				sessionId: "s-1",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				exerciseId: "ex-warmup-only",
				type: "WARMUP",
				weight: 200,
				reps: 5,
			}),
			makeRow({
				sessionId: "s-1",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				exerciseId: "ex-plank",
				weight: 20,
				reps: 60,
				repetitionUnitName: "Seconds",
			}),
		];

		const result = computeDashboardAnalytics(rows, { unit: "lb", now });

		expect(result.personalRecords).toEqual([]);
		expect(result.sessionPrCounts).toEqual({});
		expect(result.totalVolume30d).toBe(1000);
	});

	it("sorts personalRecords by latest record date, then estimated1RM, then exercise name, capped to top 10", () => {
		const exercises = new Map<string, AnalyticsExerciseMetadata>();
		const rows: PerformanceSetRow[] = [];

		for (let i = 1; i <= 12; i += 1) {
			const exerciseId = `ex-${String(i).padStart(2, "0")}`;
			exercises.set(exerciseId, {
				name: `Exercise ${String(i).padStart(2, "0")}`,
				primaryMuscles: [],
			});
			rows.push(
				makeRow({
					sessionId: "s-older",
					sessionStartTime: new Date("2026-04-01T10:00:00.000Z"),
					exerciseId,
					order: i,
					weight: 100,
					reps: 5,
				}),
			);
		}

		// Two exercises updated on 2026-04-07 with different E1RM
		exercises.set("ex-squat", { name: "Squat", primaryMuscles: [] });
		exercises.set("ex-bench", { name: "Bench Press", primaryMuscles: [] });
		rows.push(
			makeRow({
				sessionId: "s-newest",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				exerciseId: "ex-bench",
				weight: 200,
				reps: 5, // e1rm 233.3
			}),
			makeRow({
				sessionId: "s-newest",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				exerciseId: "ex-squat",
				weight: 250,
				reps: 5, // e1rm 291.7
			}),
		);

		const result = computeDashboardAnalytics(rows, {
			unit: "lb",
			exercises,
			now,
		});

		expect(result.personalRecords).toHaveLength(10);
		expect(result.personalRecords.map((pr) => pr.exerciseId)).toEqual([
			"ex-squat",
			"ex-bench",
			"ex-01",
			"ex-02",
			"ex-03",
			"ex-04",
			"ex-05",
			"ex-06",
			"ex-07",
			"ex-08",
		]);
	});

	it("gives an assisted exercise only a least assistance record, and no volume without a body weight, and still counts its sets", () => {
		const assisted = {
			exerciseId: "ex-pull-up",
			loadType: "assisted",
			reps: 8,
		} as const;
		const result = computeDashboardAnalytics(
			[
				makeRow({
					...assisted,
					sessionId: "s-harder",
					sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
					weight: 40,
				}),
				makeRow({
					...assisted,
					sessionId: "s-easier",
					sessionStartTime: new Date("2026-04-06T10:00:00.000Z"),
					weight: 80,
				}),
				makeRow({
					...assisted,
					sessionId: "s-first",
					sessionStartTime: new Date("2026-04-06T09:00:00.000Z"),
					weight: 60,
				}),
			],
			{
				unit: "lb",
				exercises: makeExercises([
					[
						"ex-pull-up",
						{
							name: "Assisted Pull-Up",
							primaryMuscles: [{ id: "mg-lats", name: "lats" }],
						},
					],
				]),
				now,
			},
		);

		expect(result.personalRecords).toEqual([
			{
				exerciseId: "ex-pull-up",
				exerciseName: "Assisted Pull-Up",
				unit: "lb",
				loadType: "assisted",
				leastAssistance: {
					value: 40,
					reps: 8,
					date: "2026-04-07T10:00:00.000Z",
					sessionId: "s-harder",
				},
			},
		]);
		expect(result.sessionPrCounts).toEqual({ "s-harder": 1 });
		expect(result.weeklyVolume[7]).toMatchObject({
			sessions: 3,
			sets: 3,
			volume: 0,
		});
		expect(result.totalVolume30d).toBe(0);
		expect(result.muscleGroupDistribution).toEqual([
			{ muscleGroupId: "mg-lats", name: "lats", sets: 3, percentage: 100 },
		]);
	});

	it("omits an assisted exercise without a qualifying set from personalRecords", () => {
		const result = computeDashboardAnalytics(
			[
				makeRow({
					sessionId: "s-1",
					sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
					loadType: "assisted",
					weight: 0,
				}),
			],
			{ unit: "lb", now },
		);

		expect(result.personalRecords).toEqual([]);
	});

	it("gives a bodyweight exercise the records it has, and without a body weight the volume of its added weight", () => {
		const on = (
			date: string,
			exerciseId: string,
			weight: number,
			reps: number,
			overrides: Partial<PerformanceSetRow> = {},
		) =>
			makeRow({
				sessionId: `s-${date}`,
				sessionStartTime: new Date(`2026-04-${date}T10:00:00.000Z`),
				exerciseId,
				loadType: "bodyweight",
				weight,
				reps,
				...overrides,
			});
		const result = computeDashboardAnalytics(
			[
				on("06", "ex-pull-up", 0, 12),
				on("07", "ex-pull-up", 25, 5),
				on("06", "ex-muscle-up", 0, 3),
				on("07", "ex-dip", 25, 8, { type: "WARMUP" }),
			],
			{
				unit: "lb",
				exercises: makeExercises(
					[
						["ex-pull-up", "Pull-Up"],
						["ex-muscle-up", "Muscle Up"],
						["ex-dip", "Dip"],
					].map(([id, name]) => [id, { name, primaryMuscles: [] }]),
				),
				now,
			},
		);

		expect(result.personalRecords).toEqual([
			{
				exerciseId: "ex-pull-up",
				exerciseName: "Pull-Up",
				unit: "lb",
				loadType: "bodyweight",
				heaviestAddedWeight: {
					value: 25,
					reps: 5,
					date: "2026-04-07T10:00:00.000Z",
					sessionId: "s-07",
				},
				mostReps: {
					reps: 12,
					addedWeight: 0,
					date: "2026-04-06T10:00:00.000Z",
					sessionId: "s-06",
				},
			},
			{
				exerciseId: "ex-muscle-up",
				exerciseName: "Muscle Up",
				unit: "lb",
				loadType: "bodyweight",
				heaviestAddedWeight: null,
				mostReps: {
					reps: 3,
					addedWeight: 0,
					date: "2026-04-06T10:00:00.000Z",
					sessionId: "s-06",
				},
			},
		]);
		expect(result.sessionPrCounts).toEqual({ "s-07": 1 });
		// Added weight only: 25 × 5, and the 25 × 8 warmup.
		expect(result.totalVolume30d).toBe(325);
	});

	it("adds each session's own body weight to weekly and 30-day volume, in the display unit", () => {
		const rows = [
			makeRow({
				sessionId: "s-lb",
				sessionStartTime: new Date("2026-03-31T10:00:00.000Z"),
				loadType: "bodyweight",
				weight: 0,
				reps: 12,
				bodyWeight: 180,
				bodyWeightUnit: "lb",
			}),
			makeRow({
				sessionId: "s-kg",
				sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
				loadType: "bodyweight",
				weight: 25,
				reps: 8,
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			}),
		];

		const inLb = computeDashboardAnalytics(rows, { unit: "lb", now });
		expect(inLb.weeklyVolume[6].volume).toBe(2160);
		expect(inLb.weeklyVolume[7].volume).toBe(1611);
		expect(inLb.totalVolume30d).toBe(3771);

		const inKg = computeDashboardAnalytics(rows, { unit: "kg", now });
		expect(inKg.weeklyVolume[6].volume).toBe(979.8);
		expect(inKg.weeklyVolume[7].volume).toBe(730.7);
	});

	it("lists assisted and bodyweight exercises by date with the rest, and on the same date after them by name", () => {
		const names = {
			"ex-dip": "Assisted Dip",
			"ex-pull-up": "Assisted Pull-Up",
			"ex-chin-up": "Assisted Chin-Up",
			"ex-bench": "Bench Press",
			"ex-squat": "Squat",
			"ex-ring-dip": "Ring Dips",
			"ex-muscle-up": "Bar Muscle Up",
		};
		const loadTypes: Record<string, PerformanceSetRow["loadType"]> = {
			"ex-bench": "external",
			"ex-squat": "external",
			"ex-ring-dip": "bodyweight",
			"ex-muscle-up": "bodyweight",
		};
		const on = (date: string, exerciseId: string, weight: number) =>
			makeRow({
				sessionId: `s-${date}`,
				sessionStartTime: new Date(`2026-04-${date}T10:00:00.000Z`),
				exerciseId,
				loadType: loadTypes[exerciseId] ?? "assisted",
				weight,
			});
		const rows = [
			on("07", "ex-pull-up", 500),
			on("07", "ex-bench", 100),
			on("07", "ex-chin-up", 20),
			on("07", "ex-squat", 200),
			on("07", "ex-ring-dip", 500),
			on("07", "ex-muscle-up", 0),
			on("08", "ex-dip", 60),
		];
		const exercises = makeExercises(
			Object.entries(names).map(([id, name]) => [
				id,
				{ name, primaryMuscles: [] },
			]),
		);

		for (const input of [rows, rows.toReversed()]) {
			expect(
				computeDashboardAnalytics(input, {
					unit: "lb",
					exercises,
					now,
				}).personalRecords.map((record) => record.exerciseId),
			).toEqual([
				"ex-dip",
				"ex-squat",
				"ex-bench",
				"ex-chin-up",
				"ex-pull-up",
				"ex-muscle-up",
				"ex-ring-dip",
			]);
		}
	});

	it("deduplicates primary muscles per set, sorts ties alphabetically, and caps muscle group distribution to top 8", () => {
		const exercises = new Map<string, AnalyticsExerciseMetadata>();
		const rows: PerformanceSetRow[] = [];

		for (let i = 1; i <= 10; i += 1) {
			const exerciseId = `ex-${i}`;
			const muscle = {
				id: `mg-${i}`,
				name: `muscle-${String(i).padStart(2, "0")}`,
			};
			exercises.set(exerciseId, {
				name: `Exercise ${i}`,
				// Duplicate primary muscle entry on the same exercise should count once per set
				primaryMuscles: [muscle, muscle],
			});
			const count = i <= 2 ? 4 : 11 - i; // mg-3 has 8, mg-1 & mg-2 & mg-7 tie at 4
			for (let j = 0; j < count; j += 1) {
				rows.push(
					makeRow({
						sessionId: "s-muscles",
						sessionStartTime: new Date("2026-04-07T10:00:00.000Z"),
						exerciseId,
						order: j,
					}),
				);
			}
		}

		const result = computeDashboardAnalytics(rows, {
			unit: "lb",
			exercises,
			now,
		});

		expect(result.muscleGroupDistribution).toHaveLength(8);
		expect(result.muscleGroupDistribution[0]).toMatchObject({
			muscleGroupId: "mg-3",
			sets: 8,
		});
		const tied = result.muscleGroupDistribution.filter((m) => m.sets === 4);
		expect(tied.map((m) => m.name)).toEqual([
			"muscle-01",
			"muscle-02",
			"muscle-07",
		]);
		expect(
			result.muscleGroupDistribution.every(
				(m) => m.percentage > 0 && m.percentage <= 100,
			),
		).toBe(true);
	});
});
