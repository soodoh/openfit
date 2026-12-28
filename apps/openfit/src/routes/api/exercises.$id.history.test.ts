import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

// Only the SQLite adapter and Better Auth's session lookup are replaced; the
// route, sign-in check, read adapter and ledger run against the migrated schema.
vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import { schema } from "@/db/schema";
import type {
	DashboardAnalytics,
	ExerciseHistoryResponse,
} from "@/lib/api-types";
import type { BodyWeight } from "@/lib/body-weight";
import { updateExercise } from "@/lib/exercise-catalog";
import AnalyticsRoute from "@/routes/api/dashboard/analytics";
import ExerciseHistoryRoute from "@/routes/api/exercises.$id.history";
import {
	addExercise,
	addProfile,
	addSession,
	type SeedSet,
	seedReferenceData,
} from "@/test/workout-seed";

const handlers = ExerciseHistoryRoute.options.server?.handlers as {
	GET: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

function get(exerciseId = "ex_1") {
	return handlers.GET({
		request: new Request(
			`http://localhost/api/exercises/${exerciseId}/history`,
		),
		params: { id: exerciseId },
	});
}

async function getHistory(exerciseId = "ex_1") {
	const response = await get(exerciseId);
	expect(response.status).toBe(200);
	return (await response.json()) as ExerciseHistoryResponse;
}

async function getAnalytics(): Promise<DashboardAnalytics> {
	const analyticsHandlers = AnalyticsRoute.options.server?.handlers as {
		GET: (args: { request: Request }) => Promise<Response>;
	};
	const response = await analyticsHandlers.GET({
		request: new Request("http://localhost/"),
	});
	expect(response.status).toBe(200);
	return response.json();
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
		bodyWeight?: BodyWeight;
	} = {},
) {
	return addSession(database.db, {
		id,
		userId: overrides.userId ?? "user_1",
		startTime,
		endTime: overrides.endTime,
		...overrides.bodyWeight,
		groups: [
			sets.map((set, order) => ({
				exerciseId: "ex_1",
				order,
				weightUnit: "lb",
				...set,
			})),
		],
	});
}

function recordSessions(history: ExerciseHistoryResponse) {
	return history.sessions
		.filter((session) => session.holdsE1rmRecord)
		.map((session) => session.sessionId);
}

/** The personal bests of an exercise with an external load. */
function liftedBests({ personalBests }: ExerciseHistoryResponse) {
	if (personalBests.loadType !== "external") {
		throw new Error(`Unexpected ${personalBests.loadType} exercise`);
	}
	return personalBests;
}

describe("GET /api/exercises/$id/history", () => {
	beforeEach(async () => {
		database.reset();
		await seedReferenceData(database.db);
		fixture.getSession.mockReset();
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
	});
	afterAll(() => database.close());

	it("returns the 401 from the sign-in check", async () => {
		fixture.getSession.mockResolvedValue(null);

		const response = await get();

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 401 when the session lookup fails", async () => {
		fixture.getSession.mockRejectedValue(new Error("auth failed"));

		const response = await get();

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns empty history and no records without finished sessions of the exercise", async () => {
		await expect(getHistory()).resolves.toEqual({
			exerciseId: "ex_1",
			personalBests: {
				loadType: "external",
				maxWeight: null,
				bestE1rm: null,
				bestSetVolume: null,
				totalSessions: 0,
			},
			sessions: [],
		});
	});

	it("returns each record with its holder session and flags the estimated 1RM holder (150 × 4, then 160 × 1)", async () => {
		await addSession(database.db, {
			id: "sess_heavy_single",
			name: "Heavy Day",
			userId: "user_1",
			startTime: day("08"),
			groups: [
				[
					{
						exerciseId: "ex_1",
						order: 0,
						type: "WARMUP",
						reps: 5,
						weight: 95,
						weightUnit: "lb",
					},
					{
						exerciseId: "ex_1",
						order: 1,
						reps: 1,
						weight: 160,
						weightUnit: "lb",
					},
				],
			],
		});
		await addSession(database.db, {
			id: "sess_reps",
			name: "Volume Day",
			userId: "user_1",
			startTime: day("01"),
			groups: [
				[
					{
						exerciseId: "ex_1",
						order: 0,
						reps: 4,
						weight: 150,
						weightUnit: "lb",
					},
				],
			],
		});

		const history = await getHistory();

		expect(history).toEqual({
			exerciseId: "ex_1",
			personalBests: {
				loadType: "external",
				maxWeight: {
					value: 160,
					unit: "lb",
					date: "2026-04-08T10:00:00.000Z",
					sessionId: "sess_heavy_single",
				},
				bestE1rm: {
					value: 170,
					unit: "lb",
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_reps",
				},
				bestSetVolume: {
					value: 600,
					unit: "lb",
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_reps",
				},
				totalSessions: 2,
			},
			sessions: [
				{
					sessionId: "sess_heavy_single",
					sessionName: "Heavy Day",
					date: "2026-04-08T10:00:00.000Z",
					sets: [
						{
							id: "sess_heavy_single_group_0_set_0",
							type: "WARMUP",
							reps: 5,
							weight: 95,
							weightUnit: "lb",
							repetitionUnit: "Repetitions",
							completed: true,
						},
						{
							id: "sess_heavy_single_group_0_set_1",
							type: "NORMAL",
							reps: 1,
							weight: 160,
							weightUnit: "lb",
							repetitionUnit: "Repetitions",
							completed: true,
						},
					],
					bestWeight: 160,
					bestE1rm: 160,
					// The warmup counts toward volume: 95 × 5 + 160 × 1.
					totalVolume: 635,
					holdsE1rmRecord: false,
				},
				{
					sessionId: "sess_reps",
					sessionName: "Volume Day",
					date: "2026-04-01T10:00:00.000Z",
					sets: [
						{
							id: "sess_reps_group_0_set_0",
							type: "NORMAL",
							reps: 4,
							weight: 150,
							weightUnit: "lb",
							repetitionUnit: "Repetitions",
							completed: true,
						},
					],
					bestWeight: 150,
					bestE1rm: 170,
					totalVolume: 600,
					holdsE1rmRecord: true,
				},
			],
		});
	});

	describe("display unit", () => {
		it("converts records and volume to the profile's default weight unit, to one decimal place", async () => {
			await addProfile(database.db, "user_1", "kg");
			await addLbSession("sess_lb", day("01"), [
				{ reps: 3, weight: 225 },
				{ type: "WARMUP", reps: 10, weight: 45 },
			]);
			await addLbSession("sess_kg", day("02"), [
				{ reps: 1, weight: 100, weightUnit: "kg" },
			]);

			const history = await getHistory();

			// 225 lb = 102.06 kg (1RM 112.26, volume 306.18); 45 lb × 10 = 204.12 kg.
			expect(history.personalBests).toEqual({
				loadType: "external",
				maxWeight: {
					value: 102.1,
					unit: "kg",
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_lb",
				},
				bestE1rm: {
					value: 112.3,
					unit: "kg",
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_lb",
				},
				bestSetVolume: {
					value: 306.2,
					unit: "kg",
					date: "2026-04-01T10:00:00.000Z",
					sessionId: "sess_lb",
				},
				totalSessions: 2,
			});
			expect(
				history.sessions.map(({ sessionId, totalVolume }) => ({
					sessionId,
					totalVolume,
				})),
			).toEqual([
				{ sessionId: "sess_kg", totalVolume: 100 },
				{ sessionId: "sess_lb", totalVolume: 510.3 },
			]);
		});

		it.each([
			["no profile", undefined],
			["a profile without a default weight unit", null],
			["a Body Weight default", "Body Weight" as const],
		])("shows values in lb with %s", async (_label, defaultWeightUnit) => {
			if (defaultWeightUnit !== undefined) {
				await addProfile(database.db, "user_1", defaultWeightUnit);
			}
			await addLbSession("sess_kg", day("01"), [
				{ reps: 1, weight: 100, weightUnit: "kg" },
			]);

			const history = await getHistory();

			expect(liftedBests(history).maxWeight).toEqual(
				expect.objectContaining({ value: 220.5, unit: "lb" }),
			);
			expect(history.sessions[0]?.totalVolume).toBe(220.5);
		});

		it("compares kg and lb after converting: 100 kg beats 150 lb", async () => {
			await addLbSession("sess_lb", day("01"), [{ reps: 1, weight: 150 }]);
			await addLbSession("sess_kg", day("02"), [
				{ reps: 1, weight: 100, weightUnit: "kg" },
			]);

			const history = await getHistory();

			expect(liftedBests(history).maxWeight?.sessionId).toBe("sess_kg");
			expect(recordSessions(history)).toEqual(["sess_kg"]);
		});
	});

	it("is the same, like the dashboard's records and volume, before and after two exercises are linked", async () => {
		const { db } = database;
		await db
			.update(schema.exercises)
			.set({ loadType: "assisted" })
			.where(eq(schema.exercises.id, "ex_2"));
		await addSession(db, {
			id: "both",
			userId: "user_1",
			startTime: day("01"),
			bodyWeight: 80,
			bodyWeightUnit: "kg",
			groups: [
				[{ exerciseId: "ex_1", order: 0, weight: 60, reps: 5 }],
				[{ exerciseId: "ex_2", order: 0, weight: 20, reps: 8 }],
			],
		});
		const read = async () => ({
			histories: [await getHistory("ex_1"), await getHistory("ex_2")],
			analytics: await getAnalytics(),
		});
		const before = await read();
		expect(before.histories.map(({ sessions }) => sessions.length)).toEqual([
			1, 1,
		]);
		expect(before.analytics.personalRecords).toHaveLength(2);

		await updateExercise({ role: "admin" }, "ex_2", {
			unassistedVersionId: "ex_1",
		});

		await expect(read()).resolves.toEqual(before);
	});

	describe("assisted progress", () => {
		const setExercise = (
			id: string,
			values: Partial<typeof schema.exercises.$inferInsert>,
		) =>
			database.db
				.update(schema.exercises)
				.set(values)
				.where(eq(schema.exercises.id, id));

		/** A finished session of one lb set for each exercise given. */
		const addSets = (
			date: Date,
			sets: Record<string, Partial<SeedSet>>,
			userId = "user_1",
		) =>
			addSession(database.db, {
				id: `${userId}_${date.toISOString().slice(0, 10)}`,
				userId,
				startTime: date,
				groups: Object.entries(sets).map(([exerciseId, set]) => [
					{ exerciseId, order: 0, reps: 8, weightUnit: "lb", ...set },
				]),
			});

		/** What the chart of an exercise shows, with each point as `exercise weight × reps`. */
		const chartOf = async (exerciseId: string) => {
			const { assistedProgress } = await getHistory(exerciseId);
			return (
				assistedProgress && {
					...assistedProgress,
					exercises: assistedProgress.exercises.map(({ id }) => id),
					points: assistedProgress.points.map(
						({ exerciseId: id, weight, reps }) => `${id} ${weight} × ${reps}`,
					),
				}
			);
		};

		/** `ex_2` is the assisted version of `ex_1`. */
		beforeEach(async () => {
			await setExercise("ex_1", { loadType: "bodyweight" });
			await setExercise("ex_2", {
				loadType: "assisted",
				unassistedVersionId: "ex_1",
			});
		});

		it("is the same for both exercises, while the rest of each history stays its own", async () => {
			await addSets(day("01"), { ex_2: { weight: 60 } });
			await addSets(day("02"), { ex_2: { weight: 30 } });
			await addSets(day("03"), { ex_1: { weight: 0 } });
			await addSets(day("04"), { ex_1: { weight: 25, reps: 5 } });

			const unassisted = await getHistory("ex_1");
			const assisted = await getHistory("ex_2");

			await expect(chartOf("ex_1")).resolves.toEqual({
				unit: "lb",
				exercises: ["ex_1", "ex_2"],
				points: ["ex_2 60 × 8", "ex_2 30 × 8", "ex_1 0 × 8", "ex_1 25 × 5"],
			});
			expect(assisted.assistedProgress).toEqual(unassisted.assistedProgress);
			for (const [history, days] of [
				[unassisted, ["04", "03"]],
				[assisted, ["02", "01"]],
			] as const) {
				expect(history.sessions.map(({ sessionId }) => sessionId)).toEqual(
					days.map((date) => `user_1_2026-04-${date}`),
				);
				expect(history.personalBests.totalSessions).toBe(2);
			}
			expect(unassisted.personalBests).toMatchObject({
				heaviestAddedWeight: { value: 25 },
			});
			expect(assisted.personalBests).toMatchObject({
				leastAssistance: { value: 30 },
			});
		});

		it("shows on a linked exercise without any sessions of its own", async () => {
			await addSets(day("01"), { ex_2: { weight: 60 } });

			const history = await getHistory("ex_1");

			expect(history.sessions).toEqual([]);
			expect(history.assistedProgress?.points).toHaveLength(1);
		});

		it("covers more than the 20 sessions listed", async () => {
			for (let index = 1; index <= 25; index += 1) {
				await addSets(new Date(Date.UTC(2026, 1, index, 10)), {
					ex_1: { weight: index },
				});
			}

			const history = await getHistory("ex_1");

			expect(history.sessions).toHaveLength(20);
			expect(history.assistedProgress?.points).toHaveLength(25);
		});

		it("includes every assisted version, and labels an archived one", async () => {
			await addExercise(database.db, {
				id: "old_band",
				name: "Old band",
				loadType: "assisted",
				unassistedVersionId: "ex_1",
				archivedAt: day("01"),
			});
			await addSets(day("01"), {
				old_band: { weight: 80 },
				ex_2: { weight: 60 },
			});

			for (const id of ["ex_1", "ex_2", "old_band"]) {
				expect((await getHistory(id)).assistedProgress?.exercises).toEqual([
					{
						id: "old_band",
						name: "Old band",
						archived: true,
						loadType: "assisted",
					},
					{ id: "ex_2", name: "ex_2", archived: false, loadType: "assisted" },
				]);
			}
		});

		it("needs a bodyweight unassisted version, and then includes past sessions", async () => {
			await setExercise("ex_1", { loadType: "external" });
			await addSets(day("01"), { ex_2: { weight: 60 } });
			await addSets(day("02"), { ex_1: { weight: 25 } });
			await expect(chartOf("ex_1")).resolves.toBeUndefined();
			await expect(chartOf("ex_2")).resolves.toBeUndefined();

			await setExercise("ex_1", { loadType: "bodyweight" });
			await expect(chartOf("ex_2")).resolves.toMatchObject({
				points: ["ex_2 60 × 8", "ex_1 25 × 8"],
			});
		});

		it("is left out for exercises that aren't linked, or whose link is hidden", async () => {
			await addSets(day("01"), { ex_1: {}, ex_2: { weight: 60 } });
			await expect(chartOf("ex_1")).resolves.toBeDefined();

			await setExercise("ex_2", { loadType: "external" });
			await expect(chartOf("ex_1")).resolves.toBeUndefined();
			await expect(chartOf("ex_2")).resolves.toBeUndefined();

			await setExercise("ex_2", {
				loadType: "assisted",
				unassistedVersionId: null,
			});
			await expect(chartOf("ex_1")).resolves.toBeUndefined();
			await expect(chartOf("ex_2")).resolves.toBeUndefined();
		});

		it("plots only the viewer's finished sessions", async () => {
			await addSets(day("01"), { ex_2: { weight: 60 } });
			await addSets(day("02"), { ex_2: { weight: 10 } }, "user_2");
			await addLbSession("live", day("03"), [{ weight: 50 }], {
				endTime: null,
			});

			await expect(chartOf("ex_1")).resolves.toMatchObject({
				points: ["ex_2 60 × 8"],
			});
		});
	});

	it("ignores unfinished sessions", async () => {
		await addLbSession("sess_done", day("01"), [{ reps: 5, weight: 100 }]);
		await addLbSession("sess_live", day("02"), [{ reps: 5, weight: 300 }], {
			endTime: null,
		});

		const history = await getHistory();

		expect(history.sessions.map((session) => session.sessionId)).toEqual([
			"sess_done",
		]);
		expect(liftedBests(history).maxWeight?.sessionId).toBe("sess_done");
		expect(history.personalBests.totalSessions).toBe(1);
	});

	it("ignores other users' sessions", async () => {
		await addLbSession("sess_mine", day("01"), [{ reps: 5, weight: 100 }]);
		await addLbSession("sess_theirs", day("02"), [{ reps: 5, weight: 300 }], {
			userId: "user_2",
		});

		const history = await getHistory();

		expect(history.sessions.map((session) => session.sessionId)).toEqual([
			"sess_mine",
		]);
		expect(liftedBests(history).bestE1rm?.sessionId).toBe("sess_mine");
	});

	it("ignores other exercises", async () => {
		await addSession(database.db, {
			id: "sess",
			userId: "user_1",
			startTime: day("01"),
			groups: [
				[{ exerciseId: "ex_1", order: 0, weight: 100 }],
				[{ exerciseId: "ex_2", order: 0, weight: 300 }],
			],
		});

		const history = await getHistory();

		expect(liftedBests(history).maxWeight?.value).toBe(220.5);
		expect(history.sessions[0]?.sets).toHaveLength(1);
	});

	it("credits a same-start-time tie to the lower session id, in every record", async () => {
		await addLbSession("sess_b", day("05"), [{ reps: 5, weight: 200 }]);
		await addLbSession("sess_a", day("05"), [{ reps: 5, weight: 200 }]);

		const history = await getHistory();

		expect(liftedBests(history).maxWeight?.sessionId).toBe("sess_a");
		expect(liftedBests(history).bestE1rm?.sessionId).toBe("sess_a");
		expect(liftedBests(history).bestSetVolume?.sessionId).toBe("sess_a");
		expect(recordSessions(history)).toEqual(["sess_a"]);
	});

	it("keeps a record with the earlier session when a later one only ties it", async () => {
		await addLbSession("sess_first", day("01"), [{ reps: 5, weight: 200 }]);
		await addLbSession("sess_again", day("09"), [{ reps: 5, weight: 200 }]);

		const history = await getHistory();

		expect(recordSessions(history)).toEqual(["sess_first"]);
	});

	it("leaves warmup, zero, Body Weight and timed sets out of records and session bests", async () => {
		await addLbSession("sess", day("01"), [
			{ type: "WARMUP", reps: 1, weight: 400 },
			{ reps: 0, weight: 225 },
			{ reps: 60, weight: 20, repetitionUnit: "Seconds" },
			{ reps: 10, weight: 1, weightUnit: "Body Weight" },
		]);

		const history = await getHistory();

		expect(history.personalBests).toEqual({
			loadType: "external",
			maxWeight: null,
			bestE1rm: null,
			bestSetVolume: null,
			totalSessions: 1,
		});
		expect(history.sessions[0]).toEqual(
			expect.objectContaining({
				bestWeight: 0,
				bestE1rm: 0,
				totalVolume: 400,
				holdsE1rmRecord: false,
			}),
		);
		expect(history.sessions[0]?.sets).toHaveLength(4);
	});

	describe("an assisted exercise", () => {
		const setLoadType = (loadType: "external" | "assisted") =>
			database.db
				.update(schema.exercises)
				.set({ loadType })
				.where(eq(schema.exercises.id, "ex_1"));

		beforeEach(async () => {
			await addLbSession("sess_first", day("01"), [{ reps: 8, weight: 60 }]);
			await addLbSession("sess_harder", day("02"), [{ reps: 8, weight: 40 }]);
			await addLbSession("sess_easier", day("03"), [{ reps: 8, weight: 80 }]);
		});

		it("returns only the least assistance record, and no volume without a body weight", async () => {
			await setLoadType("assisted");

			const history = await getHistory();

			expect(history.personalBests).toEqual({
				loadType: "assisted",
				leastAssistance: {
					value: 40,
					reps: 8,
					unit: "lb",
					date: "2026-04-02T10:00:00.000Z",
					sessionId: "sess_harder",
				},
				totalSessions: 3,
			});
			expect(history.sessions).toHaveLength(3);
			for (const session of history.sessions) {
				expect(session).toMatchObject({
					bestWeight: 0,
					bestE1rm: 0,
					totalVolume: 0,
					holdsE1rmRecord: false,
				});
				expect(session.sets).toHaveLength(1);
			}
		});

		it("re-ranks its whole history when the load type changes", async () => {
			expect(liftedBests(await getHistory()).maxWeight?.sessionId).toBe(
				"sess_easier",
			);

			await setLoadType("assisted");
			expect((await getHistory()).personalBests).toMatchObject({
				leastAssistance: { sessionId: "sess_harder" },
			});
		});
	});

	it("returns only the added weight and reps records of a bodyweight exercise, and its volume with each session's body weight", async () => {
		await database.db
			.update(schema.exercises)
			.set({ loadType: "bodyweight" })
			.where(eq(schema.exercises.id, "ex_1"));
		await addLbSession("sess_plain", day("01"), [{ reps: 12, weight: 0 }], {
			bodyWeight: { bodyWeight: 180, bodyWeightUnit: "lb" },
		});

		expect((await getHistory()).personalBests).toEqual({
			loadType: "bodyweight",
			heaviestAddedWeight: null,
			mostReps: {
				reps: 12,
				addedWeight: 0,
				unit: "lb",
				date: "2026-04-01T10:00:00.000Z",
				sessionId: "sess_plain",
			},
			totalSessions: 1,
		});

		// Without a body weight, only the added weight counts.
		await addLbSession("sess_weighted", day("02"), [{ reps: 5, weight: 25 }]);
		const history = await getHistory();

		expect(history.personalBests).toMatchObject({
			heaviestAddedWeight: {
				value: 25,
				reps: 5,
				unit: "lb",
				date: "2026-04-02T10:00:00.000Z",
				sessionId: "sess_weighted",
			},
			mostReps: { sessionId: "sess_plain" },
		});
		expect(history.sessions).toMatchObject([
			{ sessionId: "sess_weighted", totalVolume: 125 },
			{ sessionId: "sess_plain", totalVolume: 2160 },
		]);
		for (const session of history.sessions) {
			expect(session).toMatchObject({
				bestWeight: 0,
				bestE1rm: 0,
				holdsE1rmRecord: false,
			});
		}
	});

	it("returns the newest 20 sessions but takes records and the session count from all of them", async () => {
		await addLbSession("sess_00", new Date("2026-01-01T10:00:00.000Z"), [
			{ reps: 5, weight: 400 },
		]);
		for (let index = 1; index <= 21; index += 1) {
			const id = `sess_${String(index).padStart(2, "0")}`;
			await addLbSession(id, new Date(Date.UTC(2026, 1, index, 10)), [
				{ reps: 5, weight: 100 + index },
			]);
		}

		const history = await getHistory();

		expect(history.sessions).toHaveLength(20);
		expect(history.sessions[0]?.sessionId).toBe("sess_21");
		expect(history.sessions[19]?.sessionId).toBe("sess_02");
		expect(history.personalBests.totalSessions).toBe(22);
		expect(liftedBests(history).maxWeight?.sessionId).toBe("sess_00");
		expect(recordSessions(history)).toEqual([]);
	});

	it("returns 500 when loading fails", async () => {
		database.sqlite.exec("drop table workout_sets");

		const response = await get();

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch exercise history",
		});
	});
});
