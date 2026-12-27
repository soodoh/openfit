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

	it("gives its sessions no volume and no bests of lifted weight", () => {
		const ledger = buildPersonalRecordLedger(
			[
				assisted("sess", "01", 80, 10, { type: "WARMUP" }),
				assisted("sess", "01", 60, 8, { order: 1 }),
			],
			"lb",
		);

		expect(ledger.sessionBests("sess", "pull_up")).toEqual({
			heaviestWeight: null,
			estimated1RM: null,
			setVolume: null,
			totalVolume: 0,
		});
	});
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

	it("returns 0 for a set of an assisted exercise", () => {
		expect(
			setVolumeInUnit(
				row({
					sessionId: "s1",
					sessionStartTime: day("01"),
					loadType: "assisted",
				}),
				"lb",
			),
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
