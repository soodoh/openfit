import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
	getSession: vi.fn(),
}));

// Only the SQLite adapter and Better Auth's session lookup are replaced; the
// route, sign-in check and read adapter run against the migrated schema.
vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import LastPerformanceRoute from "@/routes/api/exercises/last-performance";
import { addSession, seedReferenceData } from "@/test/workout-seed";

const handlers = LastPerformanceRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function get(query: string) {
	return handlers.GET({
		request: new Request(
			`http://localhost/api/exercises/last-performance${query}`,
		),
	});
}

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

const day = (date: string) => new Date(`2026-04-${date}T10:00:00.000Z`);

describe("GET /api/exercises/last-performance", () => {
	beforeEach(async () => {
		database().sqlite.exec(
			"delete from workout_sets; delete from workout_set_groups; delete from workout_sessions; delete from exercises; delete from categories; delete from weight_units; delete from repetition_units; delete from users",
		);
		await seedReferenceData(database().db);
		fixture.getSession.mockReset();
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
	});
	afterAll(() => database().close());

	it("returns the 401 from the sign-in check without reading data", async () => {
		fixture.getSession.mockResolvedValue(null);

		const response = await get("?exerciseIds=ex_1");

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 401 when the session lookup fails", async () => {
		fixture.getSession.mockRejectedValue(new Error("auth failed"));

		const response = await get("?exerciseIds=ex_1");

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns an empty object when exerciseIds is omitted or blank", async () => {
		await addSession(database().db, {
			id: "sess_1",
			userId: "user_1",
			startTime: day("12"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		for (const query of ["", "?exerciseIds="]) {
			const response = await get(query);
			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({});
		}
	});

	it("returns 400 when more than 50 unique exerciseIds are requested", async () => {
		const ids = Array.from({ length: 51 }, (_, index) => `ex_${index}`).join(
			",",
		);

		const response = await get(`?exerciseIds=${ids}`);

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
	});

	it("returns the most recent finished session per exercise in the response shape", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_older",
			name: "Older Push Day",
			userId: "user_1",
			startTime: day("05"),
			groups: [[{ exerciseId: "ex_1", order: 0, reps: 10, weight: 175 }]],
		});
		await addSession(db, {
			id: "sess_newest",
			name: "Push Day",
			userId: "user_1",
			startTime: day("12"),
			groups: [
				[
					{
						exerciseId: "ex_1",
						order: 0,
						type: "WARMUP",
						reps: 8,
						weight: 100,
						weightUnit: "lbs",
					},
					{ exerciseId: "ex_1", order: 1, reps: 7, weight: 185 },
				],
			],
		});
		await addSession(db, {
			id: "sess_core",
			name: "Core",
			userId: "user_1",
			startTime: day("09"),
			groups: [[{ exerciseId: "ex_2", order: 0, reps: 12, weight: 0 }]],
		});

		const response = await get("?exerciseIds=ex_1,ex_2,ex_1");

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			ex_1: {
				sessionId: "sess_newest",
				sessionName: "Push Day",
				date: "2026-04-12T10:00:00.000Z",
				sets: [
					{
						order: 0,
						type: "WARMUP",
						reps: 8,
						weight: 100,
						weightUnit: "lbs",
						repetitionUnit: "Reps",
					},
					{
						order: 1,
						type: "NORMAL",
						reps: 7,
						weight: 185,
						weightUnit: "kg",
						repetitionUnit: "Reps",
					},
				],
			},
			ex_2: {
				sessionId: "sess_core",
				sessionName: "Core",
				date: "2026-04-09T10:00:00.000Z",
				sets: [
					{
						order: 0,
						type: "NORMAL",
						reps: 12,
						weight: 0,
						weightUnit: "kg",
						repetitionUnit: "Reps",
					},
				],
			},
		});
	});

	it("skips the excluded session and falls back to the one before it", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_previous",
			userId: "user_1",
			startTime: day("05"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_current",
			userId: "user_1",
			startTime: day("12"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		const response = await get(
			"?exerciseIds=ex_1&excludeSessionId=sess_current",
		);

		await expect(response.json()).resolves.toMatchObject({
			ex_1: { sessionId: "sess_previous" },
		});
	});

	it("never returns another user's sessions", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_mine",
			userId: "user_1",
			startTime: day("05"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_theirs",
			userId: "user_2",
			startTime: day("12"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		await expect(
			(await get("?exerciseIds=ex_1")).json(),
		).resolves.toMatchObject({ ex_1: { sessionId: "sess_mine" } });

		fixture.getSession.mockResolvedValue({ user: { id: "user_2" } });
		await expect(
			(await get("?exerciseIds=ex_1")).json(),
		).resolves.toMatchObject({ ex_1: { sessionId: "sess_theirs" } });
	});

	it("ignores unfinished sessions and sets that were not completed", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_done",
			userId: "user_1",
			startTime: day("05"),
			groups: [
				[
					{ exerciseId: "ex_1", order: 0, reps: 5 },
					{ exerciseId: "ex_1", order: 1, reps: 99, completed: false },
				],
			],
		});
		await addSession(db, {
			id: "sess_running",
			userId: "user_1",
			startTime: day("12"),
			endTime: null,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		const body = (await (await get("?exerciseIds=ex_1")).json()) as {
			ex_1: { sessionId: string; sets: Array<{ reps: number }> };
		};

		expect(body.ex_1.sessionId).toBe("sess_done");
		expect(body.ex_1.sets.map((set) => set.reps)).toEqual([5]);
	});

	it("picks the same session every time when two sessions share a start time", async () => {
		const { db } = database();
		// Inserted out of id order so insertion order cannot decide the result.
		for (const id of ["sess_b", "sess_c", "sess_a"]) {
			await addSession(db, {
				id,
				userId: "user_1",
				startTime: day("12"),
				groups: [[{ exerciseId: "ex_1", order: 0, reps: id.charCodeAt(5) }]],
			});
		}

		for (let attempt = 0; attempt < 3; attempt++) {
			const body = (await (await get("?exerciseIds=ex_1")).json()) as {
				ex_1: { sessionId: string; sets: unknown[] };
			};
			expect(body.ex_1.sessionId).toBe("sess_a");
			expect(body.ex_1.sets).toHaveLength(1);
		}
	});

	it("returns 500 on unexpected errors", async () => {
		const { sqlite } = database();
		sqlite.exec("alter table workout_sets rename to workout_sets_away");
		let response: Response;
		try {
			response = await get("?exerciseIds=ex_1");
		} finally {
			sqlite.exec("alter table workout_sets_away rename to workout_sets");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch last performance",
		});
	});
});
