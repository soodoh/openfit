import { describe, expect, it } from "vitest";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	calculateEstimated1RM,
	calculateSetVolume,
	displayWeightUnit,
	type LiftedRecordMetric,
	type PersonalRecordLedger,
	type RecordHolder,
	setVolumeInUnit,
} from "@/lib/personal-records";

const day = (date: string) => new Date(`2026-04-${date}T10:00:00.000Z`);

type RowInput = Partial<PerformanceSetRow> & {
	sessionId: string;
	sessionStartTime: Date;
};

function row(input: RowInput): PerformanceSetRow {
	return {
		setId: `${input.sessionId}_${input.order ?? 0}`,
		exerciseId: "bench",
		order: 0,
		type: "NORMAL",
		reps: 5,
		weight: 100,
		weightUnitName: "lb",
		repetitionUnitName: "Repetitions",
		loadType: "external",
		bodyWeight: null,
		bodyWeightUnit: null,
		sessionName: input.sessionId,
		...input,
	};
}

/** The record holders of an exercise with an external load. */
function liftedRecords(ledger: PersonalRecordLedger, exerciseId: string) {
	const { loadType, ...holders } = ledger.records(exerciseId);
	expect(loadType).toBe("external");
	return holders as Record<LiftedRecordMetric, RecordHolder | null>;
}

describe("buildPersonalRecordLedger", () => {
	it("credits heaviest weight and estimated 1RM to the sessions that reached them (150 × 4, then 160 × 1)", () => {
		const ledger = buildPersonalRecordLedger(
			[
				row({
					sessionId: "later",
					sessionStartTime: day("08"),
					weight: 160,
					reps: 1,
				}),
				row({
					sessionId: "earlier",
					sessionStartTime: day("01"),
					weight: 150,
					reps: 4,
				}),
			],
			"lb",
		);

		const records = liftedRecords(ledger, "bench");
		expect(records.heaviestWeight).toEqual({
			value: 160,
			sessionId: "later",
			sessionStartTime: day("08"),
		});
		expect(records.estimated1RM).toEqual({
			value: 170,
			sessionId: "earlier",
			sessionStartTime: day("01"),
		});
		expect(records.setVolume).toEqual({
			value: 600,
			sessionId: "earlier",
			sessionStartTime: day("01"),
		});
	});

	describe("ties go to the earliest session", () => {
		it("keeps the record with the earlier session when a later one only matches it", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({ sessionId: "a_later", sessionStartTime: day("09") }),
					row({ sessionId: "z_earlier", sessionStartTime: day("02") }),
				],
				"lb",
			);

			for (const holder of Object.values(liftedRecords(ledger, "bench"))) {
				expect(holder?.sessionId).toBe("z_earlier");
			}
		});

		it("breaks a same-start-time tie by session id", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({ sessionId: "sess_b", sessionStartTime: day("05") }),
					row({ sessionId: "sess_a", sessionStartTime: day("05") }),
				],
				"lb",
			);

			for (const holder of Object.values(liftedRecords(ledger, "bench"))) {
				expect(holder?.sessionId).toBe("sess_a");
			}
		});

		it("credits the first of two equal sets in one session", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({ sessionId: "sess", sessionStartTime: day("05"), order: 0 }),
					row({ sessionId: "sess", sessionStartTime: day("05"), order: 1 }),
				],
				"lb",
			);

			expect(liftedRecords(ledger, "bench").heaviestWeight).toEqual({
				value: 100,
				sessionId: "sess",
				sessionStartTime: day("05"),
			});
		});

		it("treats an exact Epley tie (110 × 1, then 100 × 3) as a tie without floating-point drift", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({
						sessionId: "single",
						sessionStartTime: day("01"),
						weight: 110,
						reps: 1,
					}),
					row({
						sessionId: "triple",
						sessionStartTime: day("08"),
						weight: 100,
						reps: 3,
					}),
				],
				"lb",
			);

			expect(liftedRecords(ledger, "bench").estimated1RM).toEqual({
				value: 110,
				sessionId: "single",
				sessionStartTime: day("01"),
			});
		});

		it("preserves exact same-unit Epley ties under the opposite display unit (150 lb × 4, then 170 lb × 1 in kg; 50 lb × 2, then 40 lb × 10 in kg)", () => {
			const singleTie = buildPersonalRecordLedger(
				[
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						weight: 150,
						reps: 4,
					}),
					row({
						sessionId: "later",
						sessionStartTime: day("08"),
						weight: 170,
						reps: 1,
					}),
				],
				"kg",
			);

			expect(liftedRecords(singleTie, "bench").estimated1RM).toEqual({
				value: 77.1,
				sessionId: "earlier",
				sessionStartTime: day("01"),
			});

			// 50 × 2 and 40 × 10 both have exact 1RM 160/3 lb; the second set in
			// earlier covers setVolume (500 > 400) so later wins no metric at all.
			const zeroPrTie = buildPersonalRecordLedger(
				[
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						order: 0,
						weight: 50,
						reps: 2,
					}),
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						order: 1,
						weight: 20,
						reps: 25,
					}),
					row({
						sessionId: "later",
						sessionStartTime: day("08"),
						weight: 40,
						reps: 10,
					}),
				],
				"kg",
			);

			expect(liftedRecords(zeroPrTie, "bench").estimated1RM).toEqual({
				value: 24.2,
				sessionId: "earlier",
				sessionStartTime: day("01"),
			});
			expect(zeroPrTie.personalRecordCounts).toEqual({});
		});

		it("preserves exact same-unit setVolume ties under the opposite display unit (135 lb × 4 vs 180 lb × 3 in kg; 225 kg × 2 vs 150 kg × 3 in lb)", () => {
			// 135 × 4 and 180 × 3 both move 540 lb; 200 × 1 in earlier covers weight and 1RM.
			const lbInKg = buildPersonalRecordLedger(
				[
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						order: 0,
						weight: 200,
						reps: 1,
					}),
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						order: 1,
						weight: 135,
						reps: 4,
					}),
					row({
						sessionId: "later",
						sessionStartTime: day("08"),
						weight: 180,
						reps: 3,
					}),
				],
				"kg",
			);

			expect(liftedRecords(lbInKg, "bench").setVolume).toEqual({
				value: 244.9,
				sessionId: "earlier",
				sessionStartTime: day("01"),
			});
			expect(lbInKg.personalRecordCounts).toEqual({});

			// 225 × 2 and 150 × 3 both move 450 kg, and 225 × 2 already beats 150 × 3 on weight and 1RM.
			const kgInLb = buildPersonalRecordLedger(
				[
					row({
						sessionId: "earlier",
						sessionStartTime: day("01"),
						weight: 225,
						reps: 2,
						weightUnitName: "kg",
					}),
					row({
						sessionId: "later",
						sessionStartTime: day("08"),
						weight: 150,
						reps: 3,
						weightUnitName: "kg",
					}),
				],
				"lb",
			);

			expect(liftedRecords(kgInLb, "bench").setVolume).toEqual({
				value: 992.1,
				sessionId: "earlier",
				sessionStartTime: day("01"),
			});
			expect(kgInLb.personalRecordCounts).toEqual({});
		});
	});

	describe("only qualifying sets count", () => {
		const baseline = row({
			sessionId: "baseline",
			sessionStartTime: day("01"),
			weight: 100,
			reps: 5,
		});

		it.each<[string, Partial<PerformanceSetRow>]>([
			["a warmup set", { type: "WARMUP" }],
			["a set with zero reps", { reps: 0 }],
			["a set with negative reps", { reps: -3 }],
			["a set with non-finite reps", { reps: Number.POSITIVE_INFINITY }],
			["a set with NaN reps", { reps: Number.NaN }],
			["a set with zero load", { weight: 0 }],
			["a set with non-finite load", { weight: Number.POSITIVE_INFINITY }],
			["a Body Weight set", { weightUnitName: "Body Weight" }],
			["a set without a weight unit", { weightUnitName: null }],
			["a timed set in Seconds", { repetitionUnitName: "Seconds" }],
			["a timed set in Minutes", { repetitionUnitName: "Minutes" }],
			["a distance set in Miles", { repetitionUnitName: "Miles" }],
			["a distance set in Kilometers", { repetitionUnitName: "Kilometers" }],
		])("ignores %s", (_label, overrides) => {
			const ledger = buildPersonalRecordLedger(
				[
					baseline,
					row({
						sessionId: "later",
						sessionStartTime: day("08"),
						weight: overrides.weight ?? 500,
						reps: overrides.reps ?? 60,
						...overrides,
					}),
				],
				"lb",
			);

			for (const holder of Object.values(liftedRecords(ledger, "bench"))) {
				expect(holder?.sessionId).toBe("baseline");
			}
			expect(ledger.personalRecordCounts).toEqual({});
		});

		it("sets no records from an exercise without qualifying sets", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({
						sessionId: "plank",
						sessionStartTime: day("01"),
						weight: 20,
						reps: 60,
						repetitionUnitName: "Seconds",
					}),
				],
				"lb",
			);

			expect(liftedRecords(ledger, "bench")).toEqual({
				heaviestWeight: null,
				estimated1RM: null,
				setVolume: null,
			});
		});
	});

	it("compares kg and lb after converting: 100 kg beats 150 lb", () => {
		const ledger = buildPersonalRecordLedger(
			[
				row({
					sessionId: "pounds",
					sessionStartTime: day("01"),
					weight: 150,
					reps: 1,
				}),
				row({
					sessionId: "kilos",
					sessionStartTime: day("08"),
					weight: 100,
					reps: 1,
					weightUnitName: "kg",
				}),
			],
			"lb",
		);

		expect(liftedRecords(ledger, "bench").heaviestWeight).toEqual({
			value: 220.5,
			sessionId: "kilos",
			sessionStartTime: day("08"),
		});
	});

	it("compares exact converted values before rounding for display: 100.1 lb beats 100 lb in kg even though both display as 45.4", () => {
		const ledger = buildPersonalRecordLedger(
			[
				row({
					sessionId: "earlier",
					sessionStartTime: day("01"),
					weight: 100,
					reps: 1,
				}),
				row({
					sessionId: "later",
					sessionStartTime: day("08"),
					weight: 100.1,
					reps: 1,
				}),
			],
			"kg",
		);

		expect(ledger.sessionBests("earlier", "bench")?.heaviestWeight).toBe(45.4);
		expect(ledger.sessionBests("later", "bench")?.heaviestWeight).toBe(45.4);
		expect(liftedRecords(ledger, "bench").heaviestWeight).toEqual({
			value: 45.4,
			sessionId: "later",
			sessionStartTime: day("08"),
		});
		expect(ledger.personalRecordCounts).toEqual({ later: 1 });
	});

	it("compares exact Epley 1RM before rounding for display", () => {
		// 100 × 10 -> exact 1RM 133.333... (displays 133.3), weight 100, volume 1000.
		// 125.01 × 2 -> exact 1RM 133.344 (displays 133.3), weight 125.01 (below 130), volume 250.02.
		const ledger = buildPersonalRecordLedger(
			[
				row({
					sessionId: "earlier",
					sessionStartTime: day("01"),
					order: 0,
					weight: 130,
					reps: 1,
				}),
				row({
					sessionId: "earlier",
					sessionStartTime: day("01"),
					order: 1,
					weight: 100,
					reps: 10,
				}),
				row({
					sessionId: "later",
					sessionStartTime: day("08"),
					weight: 125.01,
					reps: 2,
				}),
			],
			"lb",
		);

		expect(ledger.sessionBests("earlier", "bench")?.estimated1RM).toBe(133.3);
		expect(ledger.sessionBests("later", "bench")?.estimated1RM).toBe(133.3);
		expect(liftedRecords(ledger, "bench").estimated1RM).toEqual({
			value: 133.3,
			sessionId: "later",
			sessionStartTime: day("08"),
		});
		expect(ledger.personalRecordCounts).toEqual({ later: 1 });
	});

	it("reports values in the ledger's unit, rounded to one decimal place", () => {
		const ledger = buildPersonalRecordLedger(
			[
				row({
					sessionId: "pounds",
					sessionStartTime: day("01"),
					weight: 225,
					reps: 3,
				}),
			],
			"kg",
		);

		// 225 lb = 102.058 kg; 1RM 102.058 × 1.1 = 112.264; volume 306.175.
		expect(liftedRecords(ledger, "bench")).toEqual({
			heaviestWeight: {
				value: 102.1,
				sessionId: "pounds",
				sessionStartTime: day("01"),
			},
			estimated1RM: {
				value: 112.3,
				sessionId: "pounds",
				sessionStartTime: day("01"),
			},
			setVolume: {
				value: 306.2,
				sessionId: "pounds",
				sessionStartTime: day("01"),
			},
		});
	});

	describe("per-session bests", () => {
		it("reports a session's best of each metric from its qualifying sets and its volume including warmups", () => {
			const at = { sessionId: "sess", sessionStartTime: day("05") };
			const ledger = buildPersonalRecordLedger(
				[
					row({ ...at, order: 0, type: "WARMUP", weight: 300, reps: 2 }),
					row({ ...at, order: 1, weight: 200, reps: 1 }),
					row({ ...at, order: 2, weight: 150, reps: 4 }),
					row({ ...at, order: 3, weight: 20, weightUnitName: "kg", reps: 10 }),
					row({ ...at, order: 4, weight: 50, reps: 0 }),
					row({
						...at,
						order: 5,
						weight: 20,
						reps: 60,
						repetitionUnitName: "Seconds",
					}),
					row({ ...at, order: 6, weight: 1, weightUnitName: "Body Weight" }),
				],
				"lb",
			);

			// Volume: 600 (warmup) + 200 + 600 + 440.92 (20 kg × 10) = 1840.9 lb.
			expect(ledger.sessionBests("sess", "bench")).toEqual({
				heaviestWeight: 200,
				estimated1RM: 200,
				setVolume: 600,
				totalVolume: 1840.9,
			});
		});

		it("reports null bests for a session with only warmups, and its volume", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({
						sessionId: "warmups",
						sessionStartTime: day("05"),
						type: "WARMUP",
						weight: 45,
						reps: 10,
					}),
				],
				"lb",
			);

			expect(ledger.sessionBests("warmups", "bench")).toEqual({
				heaviestWeight: null,
				estimated1RM: null,
				setVolume: null,
				totalVolume: 450,
			});
		});

		it("reports nothing for a session without the exercise", () => {
			const ledger = buildPersonalRecordLedger(
				[row({ sessionId: "sess", sessionStartTime: day("05") })],
				"lb",
			);

			expect(ledger.sessionBests("sess", "squat")).toBeNull();
			expect(ledger.sessionBests("other", "bench")).toBeNull();
		});
	});

	describe("per-session personal record counts", () => {
		it("does not count the baseline session, then counts each exercise in which a session takes any record", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({
						sessionId: "s1",
						sessionStartTime: day("01"),
						weight: 150,
						reps: 4,
					}),
					row({
						sessionId: "s1",
						sessionStartTime: day("01"),
						exerciseId: "curl",
						weight: 30,
					}),
					// Heaviest weight only: one personal record for bench.
					row({
						sessionId: "s2",
						sessionStartTime: day("08"),
						weight: 160,
						reps: 1,
					}),
					// Ties both exercises' records: no personal record.
					row({
						sessionId: "s3",
						sessionStartTime: day("09"),
						weight: 160,
						reps: 1,
					}),
					row({
						sessionId: "s3",
						sessionStartTime: day("09"),
						exerciseId: "curl",
						weight: 30,
					}),
					// Beats every bench record and the curl record: two exercises.
					row({
						sessionId: "s4",
						sessionStartTime: day("10"),
						weight: 170,
						reps: 5,
					}),
					row({
						sessionId: "s4",
						sessionStartTime: day("10"),
						exerciseId: "curl",
						weight: 35,
					}),
				],
				"lb",
			);

			expect(ledger.personalRecordCounts).toEqual({ s2: 1, s4: 2 });
		});

		it("still counts a session that took a record which a later session beat", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({ sessionId: "s1", sessionStartTime: day("01"), weight: 100 }),
					row({ sessionId: "s2", sessionStartTime: day("02"), weight: 110 }),
					row({ sessionId: "s3", sessionStartTime: day("03"), weight: 120 }),
				],
				"lb",
			);

			expect(ledger.personalRecordCounts).toEqual({ s2: 1, s3: 1 });
			expect(liftedRecords(ledger, "bench").heaviestWeight?.sessionId).toBe(
				"s3",
			);
		});

		it("makes the first session with the exercise the baseline, even when it has only warmups", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({
						sessionId: "warmups",
						sessionStartTime: day("01"),
						type: "WARMUP",
					}),
					row({ sessionId: "first_working", sessionStartTime: day("02") }),
				],
				"lb",
			);

			expect(ledger.personalRecordCounts).toEqual({ first_working: 1 });
			expect(liftedRecords(ledger, "bench").heaviestWeight?.sessionId).toBe(
				"first_working",
			);
		});

		it("has a baseline session per exercise", () => {
			const ledger = buildPersonalRecordLedger(
				[
					row({ sessionId: "s1", sessionStartTime: day("01") }),
					row({ sessionId: "s2", sessionStartTime: day("02"), weight: 110 }),
					row({
						sessionId: "s2",
						sessionStartTime: day("02"),
						exerciseId: "curl",
					}),
				],
				"lb",
			);

			expect(ledger.personalRecordCounts).toEqual({ s2: 1 });
		});
	});

	it("keeps each exercise's records apart", () => {
		const ledger = buildPersonalRecordLedger(
			[
				row({ sessionId: "s1", sessionStartTime: day("01"), weight: 300 }),
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					exerciseId: "curl",
					weight: 30,
				}),
			],
			"lb",
		);

		expect(liftedRecords(ledger, "bench").heaviestWeight?.value).toBe(300);
		expect(liftedRecords(ledger, "curl").heaviestWeight?.value).toBe(30);
		expect(liftedRecords(ledger, "squat")).toEqual({
			heaviestWeight: null,
			estimated1RM: null,
			setVolume: null,
		});
	});
});

describe("buildPersonalRecordLedger for an assisted exercise", () => {
	const assisted = (
		sessionId: string,
		date: string,
		weight: number,
		reps: number,
		overrides: Partial<PerformanceSetRow> = {},
	) =>
		row({
			exerciseId: "pull_up",
			loadType: "assisted",
			sessionId,
			sessionStartTime: day(date),
			weight,
			reps,
			...overrides,
		});

	it("holds only least assistance, which more assistance never takes and less does (60 × 8, 80 × 8, 40 × 8)", () => {
		const ledger = buildPersonalRecordLedger(
			[
				assisted("first", "01", 60, 8),
				assisted("easier", "02", 80, 8),
				assisted("harder", "03", 40, 8),
			],
			"lb",
		);

		expect(ledger.records("pull_up")).toEqual({
			loadType: "assisted",
			leastAssistance: {
				value: 40,
				reps: 8,
				sessionId: "harder",
				sessionStartTime: day("03"),
			},
		});
		expect(ledger.personalRecordCounts).toEqual({ harder: 1 });
	});

	it.each<[string, PerformanceSetRow[], string, Record<string, number>]>([
		[
			"less assistance beats more reps (50 × 10, then 40 × 1)",
			[assisted("s1", "01", 50, 10), assisted("s2", "02", 40, 1)],
			"s2",
			{ s2: 1 },
		],
		[
			"more reps never beat less assistance (40 × 1, then 50 × 10)",
			[assisted("s1", "01", 40, 1), assisted("s2", "02", 50, 10)],
			"s1",
			{},
		],
		[
			"more reps win at equal assistance (40 × 6, then 40 × 8)",
			[assisted("s1", "01", 40, 6), assisted("s2", "02", 40, 8)],
			"s2",
			{ s2: 1 },
		],
		[
			"fewer reps lose at equal assistance (40 × 8, then 40 × 6)",
			[assisted("s1", "01", 40, 8), assisted("s2", "02", 40, 6)],
			"s1",
			{},
		],
		[
			"an exact tie stays with the earlier session",
			[assisted("a_later", "02", 40, 8), assisted("z_earlier", "01", 40, 8)],
			"z_earlier",
			{},
		],
		[
			"20 kg is less assistance than 50 lb",
			[
				assisted("s1", "01", 50, 8),
				assisted("s2", "02", 20, 8, { weightUnitName: "kg" }),
			],
			"s2",
			{ s2: 1 },
		],
		[
			"25 kg is more assistance than 50 lb",
			[
				assisted("s1", "01", 50, 8),
				assisted("s2", "02", 25, 8, { weightUnitName: "kg" }),
			],
			"s1",
			{},
		],
	])("ranks sets: %s", (_label, rows, holder, counts) => {
		const ledger = buildPersonalRecordLedger(rows, "lb");

		expect(ledger.records("pull_up")).toMatchObject({
			leastAssistance: { sessionId: holder },
		});
		expect(ledger.personalRecordCounts).toEqual(counts);
	});

	it.each<[string, Partial<PerformanceSetRow>]>([
		["a zero-assistance set", { weight: 0 }],
		["a warmup set", { type: "WARMUP" }],
		["a set with zero reps", { reps: 0 }],
		["a timed set", { repetitionUnitName: "Seconds" }],
		["a Body Weight set", { weightUnitName: "Body Weight" }],
	])("never gives the record to %s", (_label, overrides) => {
		const rows = [assisted("later", "02", 10, 20, overrides)];
		expect(buildPersonalRecordLedger(rows, "lb").records("pull_up")).toEqual({
			loadType: "assisted",
			leastAssistance: null,
		});

		const ledger = buildPersonalRecordLedger(
			[assisted("first", "01", 60, 8), ...rows],
			"lb",
		);
		expect(ledger.records("pull_up")).toMatchObject({
			leastAssistance: { sessionId: "first" },
		});
		expect(ledger.personalRecordCounts).toEqual({});
	});

	it("reports the assistance in the ledger's unit", () => {
		const ledger = buildPersonalRecordLedger(
			[assisted("sess", "01", 60, 8)],
			"kg",
		);

		expect(ledger.records("pull_up")).toMatchObject({
			leastAssistance: { value: 27.2, reps: 8 },
		});
	});

	it("gives its sessions the volume of the body weight left to lift, and no bests of lifted weight", () => {
		const at180 = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
		const ledger = buildPersonalRecordLedger(
			[
				assisted("sess", "01", 80, 10, { ...at180, type: "WARMUP" }),
				assisted("sess", "01", 60, 8, { ...at180, order: 1 }),
			],
			"lb",
		);

		expect(ledger.sessionBests("sess", "pull_up")).toEqual({
			heaviestWeight: null,
			estimated1RM: null,
			setVolume: null,
			// (180 − 80) × 10 and (180 − 60) × 8.
			totalVolume: 1960,
		});
	});
});

describe("buildPersonalRecordLedger for a bodyweight exercise", () => {
	const pullUp = (
		sessionId: string,
		date: string,
		weight: number,
		reps: number,
		overrides: Partial<PerformanceSetRow> = {},
	) =>
		row({
			exerciseId: "pull_up",
			loadType: "bodyweight",
			sessionId,
			sessionStartTime: day(date),
			weight,
			reps,
			...overrides,
		});

	it("sets a record for more plain reps, a first added weight and more reps at that weight, then both at once", () => {
		const rows = [
			pullUp("baseline", "01", 0, 8),
			pullUp("more_reps", "02", 0, 12),
			pullUp("weighted", "03", 25, 5),
			pullUp("weighted_more_reps", "04", 25, 8),
		];
		const ledger = buildPersonalRecordLedger(rows, "lb");

		expect(ledger.records("pull_up")).toEqual({
			loadType: "bodyweight",
			heaviestAddedWeight: {
				value: 25,
				reps: 8,
				sessionId: "weighted_more_reps",
				sessionStartTime: day("04"),
			},
			mostReps: {
				reps: 12,
				addedWeight: 0,
				sessionId: "more_reps",
				sessionStartTime: day("02"),
			},
		});
		expect(ledger.personalRecordCounts).toEqual({
			more_reps: 1,
			weighted: 1,
			weighted_more_reps: 1,
		});

		const withBoth = buildPersonalRecordLedger(
			[...rows, pullUp("both", "05", 25, 12)],
			"lb",
		);
		expect(withBoth.records("pull_up")).toMatchObject({
			heaviestAddedWeight: { value: 25, reps: 12, sessionId: "both" },
			mostReps: { reps: 12, addedWeight: 25, sessionId: "both" },
		});
		expect(withBoth.personalRecordCounts).toMatchObject({ both: 1 });
	});

	it.each<
		[string, PerformanceSetRow[], string | null, string, Record<string, number>]
	>([
		[
			"more added weight beats more reps for heaviest added weight only (25 × 8, then 30 × 1)",
			[pullUp("s1", "01", 25, 8), pullUp("s2", "02", 30, 1)],
			"s2",
			"s1",
			{ s2: 1 },
		],
		[
			"more reps beat more added weight for most reps only (25 × 8, then 10 × 9)",
			[pullUp("s1", "01", 25, 8), pullUp("s2", "02", 10, 9)],
			"s1",
			"s2",
			{ s2: 1 },
		],
		[
			"more reps win at equal added weight (25 × 5, then 25 × 6)",
			[
				pullUp("s1", "01", 0, 20),
				pullUp("s1", "01", 25, 5, { order: 1 }),
				pullUp("s2", "02", 25, 6),
			],
			"s2",
			"s1",
			{ s2: 1 },
		],
		[
			"more added weight wins at equal reps (0 × 8, then 10 × 8)",
			[
				pullUp("s1", "01", 50, 1),
				pullUp("s1", "01", 0, 8, { order: 1 }),
				pullUp("s2", "02", 10, 8),
			],
			"s1",
			"s2",
			{ s2: 1 },
		],
		[
			"less added weight loses at equal reps (10 × 8, then 0 × 8)",
			[pullUp("s1", "01", 10, 8), pullUp("s2", "02", 0, 8)],
			"s1",
			"s1",
			{},
		],
		[
			"an exact weighted tie stays with the earlier session",
			[pullUp("a_later", "02", 25, 8), pullUp("z_earlier", "01", 25, 8)],
			"z_earlier",
			"z_earlier",
			{},
		],
		[
			"an exact plain tie stays with the earlier session",
			[pullUp("a_later", "02", 0, 8), pullUp("z_earlier", "01", 0, 8)],
			null,
			"z_earlier",
			{},
		],
		[
			"20 kg is less added weight than 50 lb",
			[
				pullUp("s1", "01", 50, 8),
				pullUp("s2", "02", 20, 8, { weightUnitName: "kg" }),
			],
			"s1",
			"s1",
			{},
		],
		[
			"25 kg is more added weight than 50 lb, also between equal reps",
			[
				pullUp("s1", "01", 50, 8),
				pullUp("s2", "02", 25, 8, { weightUnitName: "kg" }),
			],
			"s2",
			"s2",
			{ s2: 1 },
		],
		[
			"a Body Weight set has no added weight, whatever its number",
			[
				pullUp("s1", "01", 5, 8),
				pullUp("s2", "02", 180, 8, { weightUnitName: "Body Weight" }),
				pullUp("s3", "03", 180, 9, { weightUnitName: "Body Weight" }),
				pullUp("s4", "04", 0, 9),
			],
			"s1",
			"s3",
			{ s3: 1 },
		],
		[
			"a set without a weight unit is plain",
			[
				pullUp("s1", "01", 5, 8),
				pullUp("s2", "02", 0, 9, { weightUnitName: null }),
			],
			"s1",
			"s2",
			{ s2: 1 },
		],
	])("ranks sets: %s", (_label, rows, heaviest, most, counts) => {
		const ledger = buildPersonalRecordLedger(rows, "lb");
		const records = ledger.records("pull_up");
		if (records.loadType !== "bodyweight") {
			throw new Error(`Unexpected ${records.loadType} records`);
		}

		expect(records.heaviestAddedWeight?.sessionId ?? null).toBe(heaviest);
		expect(records.mostReps?.sessionId).toBe(most);
		expect(ledger.personalRecordCounts).toEqual(counts);
	});

	it.each<[string, Partial<PerformanceSetRow>]>([
		["a warmup set", { type: "WARMUP" }],
		["a timed set", { repetitionUnitName: "Seconds" }],
		["a set with zero reps", { reps: 0 }],
		["a set with non-finite reps", { reps: Number.POSITIVE_INFINITY }],
	])("never gives either record to %s", (_label, overrides) => {
		const rows = [pullUp("later", "02", 90, 60, overrides)];
		expect(buildPersonalRecordLedger(rows, "lb").records("pull_up")).toEqual({
			loadType: "bodyweight",
			heaviestAddedWeight: null,
			mostReps: null,
		});

		const ledger = buildPersonalRecordLedger(
			[pullUp("first", "01", 25, 8), ...rows],
			"lb",
		);
		expect(ledger.records("pull_up")).toMatchObject({
			heaviestAddedWeight: { sessionId: "first" },
			mostReps: { sessionId: "first" },
		});
		expect(ledger.personalRecordCounts).toEqual({});
	});

	it("reports added weight in the ledger's unit", () => {
		const ledger = buildPersonalRecordLedger(
			[pullUp("sess", "01", 25, 8)],
			"kg",
		);

		expect(ledger.records("pull_up")).toMatchObject({
			heaviestAddedWeight: { value: 11.3, reps: 8 },
			mostReps: { reps: 8, addedWeight: 11.3 },
		});
	});

	it.each([
		{
			known: "with a session body weight",
			bodyWeight: { bodyWeight: 180, bodyWeightUnit: "lb" } as const,
			// 190 × 5, 205 × 8, and 180 × 12 twice.
			totalVolume: 6910,
		},
		{
			known: "without one, from added weight only",
			bodyWeight: {},
			// 10 × 5 and 25 × 8.
			totalVolume: 250,
		},
	])(
		"gives its sessions volume and no bests of lifted weight, $known",
		({ bodyWeight, totalVolume }) => {
			const ledger = buildPersonalRecordLedger(
				[
					pullUp("sess", "01", 10, 5, { ...bodyWeight, type: "WARMUP" }),
					pullUp("sess", "01", 25, 8, { ...bodyWeight, order: 1 }),
					pullUp("sess", "01", 0, 12, { ...bodyWeight, order: 2 }),
					pullUp("sess", "01", 500, 12, {
						...bodyWeight,
						order: 3,
						weightUnitName: "Body Weight",
					}),
				],
				"lb",
			);

			expect(ledger.sessionBests("sess", "pull_up")).toEqual({
				heaviestWeight: null,
				estimated1RM: null,
				setVolume: null,
				totalVolume,
			});
		},
	);
});

describe("buildPersonalRecordLedger with session body weights", () => {
	it.each(["external", "assisted", "bodyweight"] as const)(
		"keeps every record of an exercise with the %s load type when body weights change",
		(loadType) => {
			const recordsAt = (bodyWeights: Array<number | null>) => {
				const ledger = buildPersonalRecordLedger(
					[
						{ weight: 0, reps: 12 },
						{ weight: 25, reps: 8 },
						{ weight: 20, reps: 10 },
						{ weight: 25, reps: 9 },
					].map((set, index) =>
						row({
							...set,
							loadType,
							sessionId: `s${index}`,
							sessionStartTime: day(`0${index + 1}`),
							bodyWeight: bodyWeights[index],
							bodyWeightUnit: bodyWeights[index] === null ? null : "kg",
						}),
					),
					"lb",
				);
				return [ledger.records("bench"), ledger.personalRecordCounts];
			};

			const unknown = recordsAt([null, null, null, null]);
			expect(recordsAt([80, 70, 120, 60])).toEqual(unknown);
			expect(recordsAt([10, 5, null, 200])).toEqual(unknown);
		},
	);
});

describe("calculateEstimated1RM", () => {
	it("returns 0 when weight or reps are non-positive or non-finite", () => {
		expect(calculateEstimated1RM(0, 8)).toBe(0);
		expect(calculateEstimated1RM(0, 1)).toBe(0);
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

describe("displayWeightUnit", () => {
	it("uses a profile default of lb or kg", () => {
		expect(displayWeightUnit("kg")).toBe("kg");
		expect(displayWeightUnit("lb")).toBe("lb");
	});

	it("falls back to lb without a lb or kg default", () => {
		expect(displayWeightUnit(null)).toBe("lb");
		expect(displayWeightUnit(undefined)).toBe("lb");
		expect(displayWeightUnit("Body Weight")).toBe("lb");
	});
});

describe("setVolumeInUnit", () => {
	it("converts weighted repetition sets into the display unit, warmups included", () => {
		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					type: "WARMUP",
					weight: 100,
					reps: 5,
					weightUnitName: "kg",
				}),
				"lb",
			),
		).toBeCloseTo(500 / 0.45359237, 6);

		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					weight: 100,
					reps: 5,
					weightUnitName: "lb",
				}),
				"kg",
			),
		).toBeCloseTo(500 * 0.45359237, 6);

		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					weight: 150,
					reps: 4,
					weightUnitName: "lb",
				}),
				"lb",
			),
		).toBe(600);
	});

	type VolumeSet = Parameters<typeof setVolumeInUnit>[0];
	const at180lb = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
	const at80kg = { bodyWeight: 80, bodyWeightUnit: "kg" } as const;
	const volumeInLb = (
		loadType: VolumeSet["loadType"],
		set: Partial<VolumeSet>,
	) =>
		setVolumeInUnit(
			row({ sessionId: "s1", sessionStartTime: day("01"), loadType, ...set }),
			"lb",
		);

	it.each<[string, Partial<VolumeSet>, number]>([
		["a plain set", { ...at180lb, weight: 0, reps: 12 }, 2160],
		["added weight", { ...at180lb, weight: 25, reps: 5 }, 1025],
		[
			"a number entered in Body Weight",
			{ ...at180lb, weight: 500, weightUnitName: "Body Weight", reps: 12 },
			2160,
		],
		["lb added to kg", { ...at80kg, weight: 25, reps: 8 }, 1610.958],
		[
			"kg added to lb",
			{ ...at180lb, weight: 10, weightUnitName: "kg", reps: 5 },
			1010.231,
		],
		["added weight without a body weight", { weight: 25, reps: 5 }, 125],
		["a plain set without a body weight", { weight: 0, reps: 12 }, 0],
		[
			"a Body Weight set without a body weight",
			{ weight: 180, weightUnitName: "Body Weight" },
			0,
		],
		["no reps", { ...at180lb, weight: 25, reps: 0 }, 0],
		[
			"a timed set",
			{ ...at180lb, weight: 25, repetitionUnitName: "Seconds" },
			0,
		],
	])(
		"counts a bodyweight exercise's body weight and added weight: %s",
		(_, set, volume) => {
			expect(volumeInLb("bodyweight", set)).toBeCloseTo(volume, 3);
		},
	);

	it.each<[string, Partial<VolumeSet>, number]>([
		["60 lb assistance", { ...at180lb, weight: 60, reps: 8 }, 960],
		["zero assistance", { ...at180lb, weight: 0, reps: 8 }, 1440],
		[
			"lb assistance at a kg weight",
			{ ...at80kg, weight: 60, reps: 8 },
			930.958,
		],
		["all of the body weight", { ...at180lb, weight: 180 }, 0],
		["more than the body weight", { ...at180lb, weight: 200 }, 0],
		["the Body Weight unit", { ...at180lb, weightUnitName: "Body Weight" }, 0],
		["no body weight", { weight: 60, reps: 8 }, 0],
		["neither body weight nor assistance", { weight: 0, reps: 8 }, 0],
		["no reps", { ...at180lb, weight: 60, reps: 0 }, 0],
		[
			"a timed set",
			{ ...at180lb, weight: 60, repetitionUnitName: "Seconds" },
			0,
		],
	])(
		"counts an assisted exercise's body weight less its assistance: %s",
		(_, set, volume) => {
			expect(volumeInLb("assisted", set)).toBeCloseTo(volume, 3);
		},
	);

	it("ignores the body weight for an external load", () => {
		expect(volumeInLb("external", { ...at180lb, weight: 100 })).toBe(500);
		expect(volumeInLb("external", { ...at180lb, weight: 0 })).toBe(0);
		expect(
			volumeInLb("external", { ...at180lb, weightUnitName: "Body Weight" }),
		).toBe(0);
	});

	it("returns 0 for Body Weight, non-repetition, or non-positive sets", () => {
		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					weightUnitName: "Body Weight",
				}),
				"lb",
			),
		).toBe(0);
		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					repetitionUnitName: "Seconds",
					reps: 60,
					weight: 20,
				}),
				"lb",
			),
		).toBe(0);
		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					reps: 0,
					weight: 225,
				}),
				"lb",
			),
		).toBe(0);
	});
});
