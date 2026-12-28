import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { database } from "@/test/db-mock";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

// Only the SQLite adapter and Better Auth's session lookup are replaced; the
// route, sign-in check, read adapter, ledger and analytics run against the
// migrated schema.
vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import { schema } from "@/db/schema";
import type { DashboardAnalytics } from "@/lib/api-types";
import type { BodyWeight } from "@/lib/body-weight";
import DashboardAnalyticsRoute from "@/routes/api/dashboard/analytics";
import {
	addExercise,
	addProfile,
	addSession,
	type SeedSet,
	seedReferenceData,
} from "@/test/workout-seed";

const handlers = DashboardAnalyticsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function get() {
	return handlers.GET({
		request: new Request("http://localhost/api/dashboard/analytics"),
	});
}

async function getAnalytics() {
	const response = await get();
	expect(response.status).toBe(200);
	return (await response.json()) as DashboardAnalytics;
}

const day = (date: string) => new Date(`2026-04-${date}T10:00:00.000Z`);

/** A finished `user_1` session of `ex_1` sets, logged in lb unless a set says otherwise. */
function addLbSession(
	id: string,
	startTime: Date,
	sets: Omit<SeedSet, "exerciseId" | "order">[],
	overrides: {
		userId?: string;
		endTime?: Date | null;
		exerciseId?: string;
		bodyWeight?: BodyWeight;
	} = {},
) {
	const exerciseId = overrides.exerciseId ?? "ex_1";
	return addSession(database.db, {
		id,
		userId: overrides.userId ?? "user_1",
		startTime,
		endTime: overrides.endTime,
		...overrides.bodyWeight,
		groups: [
			sets.map((set, order) => ({
				exerciseId,
				order,
				weightUnit: "lb",
				...set,
			})),
		],
	});
}

/** The heaviest weight record of the first exercise listed. */
function heaviestWeight({ personalRecords: [record] }: DashboardAnalytics) {
	if (record?.loadType !== "external") {
		throw new Error("Expected an exercise with an external load");
	}
	return record.heaviestWeight;
}

describe("GET /api/dashboard/analytics", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-04-08T12:00:00.000Z"));
		database.reset();
		await seedReferenceData(database.db);
		fixture.getSession.mockReset();
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	afterAll(() => database.close());

	it("returns 401 from the shared sign-in check when signed out", async () => {
		fixture.getSession.mockResolvedValue(null);

		const response = await get();

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 401 when the session lookup throws", async () => {
		fixture.getSession.mockRejectedValue(new Error("auth failed"));

		const response = await get();

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns empty analytics with lb default when the user has no finished sessions", async () => {
		const analytics = await getAnalytics();

		expect(analytics.weeklyVolume).toHaveLength(8);
		expect(analytics.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 0,
			sets: 0,
			volume: 0,
		});
		expect(analytics.muscleGroupDistribution).toEqual([]);
		expect(analytics.personalRecords).toEqual([]);
		expect(analytics.sessionPrCounts).toEqual({});
		expect(analytics.primaryWeightUnit).toBe("lb");
		expect(analytics.totalVolume30d).toBe(0);
	});

	it("returns separate per-metric record holders, baseline-free PR counts, volume and muscle balance (150 × 4, then 160 × 1)", async () => {
		const { db } = database;
		await db
			.insert(schema.muscleGroups)
			.values({ id: "mg_chest", name: "chest" });
		await db.insert(schema.exercisePrimaryMuscles).values({
			id: "epm_1",
			exerciseId: "ex_1",
			muscleGroupId: "mg_chest",
		});

		await addLbSession("sess_reps", day("01"), [{ reps: 4, weight: 150 }]);
		await addLbSession("sess_heavy", day("08"), [
			{ type: "WARMUP", reps: 5, weight: 95 },
			{ reps: 1, weight: 160 },
		]);

		const analytics = await getAnalytics();

		expect(analytics.personalRecords).toEqual([
			{
				exerciseId: "ex_1",
				exerciseName: "ex_1",
				unit: "lb",
				loadType: "external",
				heaviestWeight: {
					value: 160,
					date: "2026-04-08T10:00:00.000Z",
					sessionId: "sess_heavy",
				},
				estimated1RM: {
					value: 170,
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_reps",
				},
				setVolume: {
					value: 600,
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_reps",
				},
			},
		]);
		// sess_reps is the baseline session; only sess_heavy counts as setting a PR.
		expect(analytics.sessionPrCounts).toEqual({ sess_heavy: 1 });
		expect(analytics.primaryWeightUnit).toBe("lb");
		// Warmups count toward volume: 150×4 (600) + 95×5 (475) + 160×1 (160) = 1235
		expect(analytics.totalVolume30d).toBe(1235);
		expect(analytics.weeklyVolume[6]).toEqual({
			weekStart: "2026-03-30",
			label: "Mar 30",
			sessions: 1,
			sets: 1,
			volume: 600,
		});
		expect(analytics.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 1,
			sets: 2,
			volume: 635,
		});
		expect(analytics.muscleGroupDistribution).toEqual([
			{
				muscleGroupId: "mg_chest",
				name: "chest",
				sets: 3,
				percentage: 100,
			},
		]);
	});

	describe("display unit", () => {
		it("converts records, weekly volume, and 30-day volume to the profile's default weight unit to one decimal place", async () => {
			await addProfile(database.db, "user_1", "kg");
			await addLbSession("sess_lb", day("01"), [
				{ reps: 3, weight: 225 },
				{ type: "WARMUP", reps: 10, weight: 45 },
			]);
			await addLbSession("sess_kg", day("07"), [
				{ reps: 1, weight: 100, weightUnit: "kg" },
			]);

			const analytics = await getAnalytics();

			// 225 lb = 102.058 kg -> 102.1; E1RM = 247.5 lb -> 112.3 kg; setVolume = 675 lb -> 306.2 kg
			// sess_lb volume = (675 + 450) lb = 1125 lb = 510.291... kg -> 510.3
			// sess_kg volume = 100 kg; total 30d = 610.291... kg -> 610.3
			expect(analytics.primaryWeightUnit).toBe("kg");
			expect(analytics.totalVolume30d).toBe(610.3);
			expect(analytics.weeklyVolume[6].volume).toBe(510.3);
			expect(analytics.weeklyVolume[7].volume).toBe(100);
			expect(analytics.personalRecords).toEqual([
				{
					exerciseId: "ex_1",
					exerciseName: "ex_1",
					unit: "kg",
					loadType: "external",
					heaviestWeight: {
						value: 102.1,
						date: "2026-04-01T10:00:00.000Z",
						sessionId: "sess_lb",
					},
					estimated1RM: {
						value: 112.3,
						date: "2026-04-01T10:00:00.000Z",
						sessionId: "sess_lb",
					},
					setVolume: {
						value: 306.2,
						date: "2026-04-01T10:00:00.000Z",
						sessionId: "sess_lb",
					},
				},
			]);
		});

		it.each([
			["no profile", undefined],
			["a profile without a default weight unit", null],
			["a Body Weight default", "Body Weight" as const],
		])(
			"falls back to lb with %s even when sets are logged in kg",
			async (_label, defaultWeightUnit) => {
				if (defaultWeightUnit !== undefined) {
					await addProfile(database.db, "user_1", defaultWeightUnit);
				}
				await addLbSession("sess_kg", day("07"), [
					{ reps: 1, weight: 100, weightUnit: "kg" },
				]);

				const analytics = await getAnalytics();

				expect(analytics.primaryWeightUnit).toBe("lb");
				expect(analytics.totalVolume30d).toBe(220.5);
				expect(analytics.weeklyVolume[7].volume).toBe(220.5);
				expect(heaviestWeight(analytics).value).toBe(220.5);
				expect(analytics.personalRecords[0]?.unit).toBe("lb");
			},
		);
	});

	it("returns only least assistance for an assisted exercise, and no volume without a body weight", async () => {
		await addExercise(database.db, {
			id: "ex_assisted",
			name: "Assisted Pull-Up",
			loadType: "assisted",
			primaryMuscles: ["lats"],
		});
		const assisted = { exerciseId: "ex_assisted" };
		await addLbSession(
			"sess_first",
			day("06"),
			[{ reps: 8, weight: 60 }],
			assisted,
		);
		await addLbSession(
			"sess_easier",
			day("07"),
			[{ reps: 8, weight: 80 }],
			assisted,
		);
		await addLbSession(
			"sess_harder",
			day("08"),
			[{ reps: 8, weight: 40 }],
			assisted,
		);

		const analytics = await getAnalytics();

		expect(analytics.personalRecords).toEqual([
			{
				exerciseId: "ex_assisted",
				exerciseName: "Assisted Pull-Up",
				unit: "lb",
				loadType: "assisted",
				leastAssistance: {
					value: 40,
					reps: 8,
					date: "2026-04-08T10:00:00.000Z",
					sessionId: "sess_harder",
				},
			},
		]);
		expect(analytics.sessionPrCounts).toEqual({ sess_harder: 1 });
		expect(analytics.totalVolume30d).toBe(0);
		expect(analytics.weeklyVolume[7]).toMatchObject({
			sessions: 3,
			sets: 3,
			volume: 0,
		});
		expect(analytics.muscleGroupDistribution).toMatchObject([
			{ name: "lats", sets: 3 },
		]);
	});

	it("returns only most reps for a bodyweight exercise with only plain sets", async () => {
		await addExercise(database.db, {
			id: "ex_pull_up",
			name: "Pull-Up",
			loadType: "bodyweight",
		});
		await addLbSession("sess_first", day("06"), [{ reps: 8, weight: 0 }], {
			exerciseId: "ex_pull_up",
		});
		await addLbSession(
			"sess_more",
			day("07"),
			[{ reps: 12, weight: 180, weightUnit: "Body Weight" }],
			{ exerciseId: "ex_pull_up" },
		);

		const analytics = await getAnalytics();

		expect(analytics.personalRecords).toEqual([
			{
				exerciseId: "ex_pull_up",
				exerciseName: "Pull-Up",
				unit: "lb",
				loadType: "bodyweight",
				heaviestAddedWeight: null,
				mostReps: {
					reps: 12,
					addedWeight: 0,
					date: "2026-04-07T10:00:00.000Z",
					sessionId: "sess_more",
				},
			},
		]);
		expect(analytics.sessionPrCounts).toEqual({ sess_more: 1 });
		expect(analytics.totalVolume30d).toBe(0);
	});

	it("counts the body weight saved on the session, never the profile's, and keeps records the same", async () => {
		await addExercise(database.db, {
			id: "ex_pull_up",
			name: "Pull-Up",
			loadType: "bodyweight",
		});
		await addExercise(database.db, {
			id: "ex_assisted",
			name: "Assisted Pull-Up",
			loadType: "assisted",
		});
		await addProfile(database.db, "user_1", "lb", null, {
			bodyWeight: 180,
			bodyWeightUnit: "lb",
		});
		const bodyWeight = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
		await addLbSession(
			"sess_pull_ups",
			day("06"),
			[
				{ reps: 12, weight: 0 },
				{ reps: 5, weight: 25 },
			],
			{ exerciseId: "ex_pull_up", bodyWeight },
		);
		await addLbSession("sess_assisted", day("07"), [{ reps: 8, weight: 60 }], {
			exerciseId: "ex_assisted",
			bodyWeight,
		});
		const saveBodyWeight = (saved: BodyWeight) =>
			database.db
				.update(schema.workoutSessions)
				.set(saved)
				.where(eq(schema.workoutSessions.id, "sess_pull_ups"));

		const before = await getAnalytics();
		// 180 × 12, 205 × 5 and 120 × 8.
		expect(before.totalVolume30d).toBe(4145);
		expect(before.weeklyVolume[7].volume).toBe(4145);
		expect(before.personalRecords).toHaveLength(2);

		await database.db
			.update(schema.userProfiles)
			.set({ bodyWeight: 250, bodyWeightUnit: "kg" });
		expect(await getAnalytics()).toEqual(before);

		// 200 × 12, 225 × 5 and 120 × 8.
		await saveBodyWeight({ bodyWeight: 200, bodyWeightUnit: "lb" });
		const edited = await getAnalytics();
		expect(edited.totalVolume30d).toBe(4485);

		// Only 25 × 5, and 120 × 8.
		await saveBodyWeight({ bodyWeight: null, bodyWeightUnit: null });
		const cleared = await getAnalytics();
		expect(cleared.totalVolume30d).toBe(1085);

		for (const analytics of [edited, cleared]) {
			expect(analytics.personalRecords).toEqual(before.personalRecords);
			expect(analytics.sessionPrCounts).toEqual(before.sessionPrCounts);
		}
	});

	it("isolates users so other users' sessions never affect records, counts, volume, or muscles", async () => {
		await addLbSession("sess_mine", day("07"), [{ reps: 5, weight: 100 }]);
		await addLbSession("sess_theirs", day("08"), [{ reps: 5, weight: 500 }], {
			userId: "user_2",
		});

		const analytics = await getAnalytics();

		expect(analytics.personalRecords).toHaveLength(1);
		expect(heaviestWeight(analytics).sessionId).toBe("sess_mine");
		expect(analytics.sessionPrCounts).toEqual({});
		expect(analytics.totalVolume30d).toBe(500);
		expect(analytics.weeklyVolume[7].sessions).toBe(1);
	});

	it("ignores unfinished sessions and uncompleted sets", async () => {
		await addLbSession("sess_done", day("06"), [
			{ reps: 5, weight: 100 },
			{ reps: 5, weight: 400, completed: false },
		]);
		await addLbSession("sess_live", day("07"), [{ reps: 5, weight: 300 }], {
			endTime: null,
		});

		const analytics = await getAnalytics();

		expect(analytics.personalRecords).toHaveLength(1);
		expect(heaviestWeight(analytics).sessionId).toBe("sess_done");
		expect(heaviestWeight(analytics).value).toBe(100);
		expect(analytics.sessionPrCounts).toEqual({});
		expect(analytics.totalVolume30d).toBe(500);
		expect(analytics.weeklyVolume[7].sessions).toBe(1);
		expect(analytics.weeklyVolume[7].sets).toBe(1);
	});

	it("credits a same-start-time tie to the lower session id without counting a duplicate PR", async () => {
		await addLbSession("sess_b", day("06"), [{ reps: 5, weight: 200 }]);
		await addLbSession("sess_a", day("06"), [{ reps: 5, weight: 200 }]);

		const analytics = await getAnalytics();

		expect(analytics.personalRecords[0]).toEqual(
			expect.objectContaining({
				heaviestWeight: expect.objectContaining({ sessionId: "sess_a" }),
				estimated1RM: expect.objectContaining({ sessionId: "sess_a" }),
				setVolume: expect.objectContaining({ sessionId: "sess_a" }),
			}),
		);
		expect(analytics.sessionPrCounts).toEqual({});
	});

	it("returns 500 when loading fails", async () => {
		database.sqlite.exec("drop table workout_sets");

		const response = await get();

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch dashboard analytics",
		});
	});
});
