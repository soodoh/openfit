import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	addExercise,
	addPlan,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
	getSession: vi.fn(),
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import DashboardRecentSessionsRoute from "@/routes/api/dashboard/recent-sessions";
import DashboardStatsRoute from "@/routes/api/dashboard/stats";

const statsHandlers = DashboardStatsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

const recentHandlers = DashboardRecentSessionsRoute.options.server
	?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function recentSessions() {
	const response = await recentHandlers.GET({
		request: new Request("http://localhost/api/dashboard/recent-sessions"),
	});
	return { status: response.status, body: await response.json() };
}

const startOfDay = (day: number) => new Date(Date.UTC(2025, 0, day));
const anHourLater = (date: Date) => new Date(date.getTime() + 3_600_000);

beforeEach(async () => {
	vi.clearAllMocks();
	database().reset();
	await seedReferenceData(database().db);
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("GET /api/dashboard/stats", () => {
	it("returns 401 when authentication throws a non-response error", async () => {
		fixture.getSession.mockRejectedValue(new Error("boom"));

		const response = await statsHandlers.GET({
			request: new Request("http://localhost/api/dashboard/stats"),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});
});

describe("GET /api/dashboard/recent-sessions", () => {
	it("returns the auth response when nobody is signed in", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(recentSessions()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("falls back to a generic 401 when authentication throws unexpectedly", async () => {
		fixture.getSession.mockRejectedValueOnce(new Error("boom"));

		await expect(recentSessions()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("returns the recent session response shape with compatibility ids", async () => {
		const startTime = startOfDay(1);
		await addSession(database().db, {
			id: "session_1",
			userId: "user_1",
			name: "Upper Day",
			startTime,
			impression: 5,
			groups: [],
		});
		// Inserted out of order.
		await addPlan(database().db, { userId: "user_1", sessionId: "session_1" }, [
			{
				order: 1,
				type: "SUPERSET",
				sets: [{ exerciseId: "ex_2", order: 0 }],
			},
			{
				order: 0,
				sets: [
					{ exerciseId: "ex_2", order: 1 },
					{ exerciseId: "ex_1", order: 0 },
				],
			},
		]);

		const set = (group: number, order: number, exerciseId: string) => {
			const id = `session_1_group_${group}_set_${order}`;
			return {
				id,
				_id: id,
				exerciseId,
				exercise: {
					id: exerciseId,
					_id: exerciseId,
					name: exerciseId,
					imageUrl: null,
				},
			};
		};
		await expect(recentSessions()).resolves.toEqual({
			status: 200,
			body: [
				{
					id: "session_1",
					_id: "session_1",
					name: "Upper Day",
					startTime: startTime.toISOString(),
					endTime: anHourLater(startTime).toISOString(),
					impression: 5,
					setGroups: [
						{
							id: "session_1_group_0",
							_id: "session_1_group_0",
							type: "NORMAL",
							order: 0,
							sets: [set(0, 0, "ex_1"), set(0, 1, "ex_2")],
						},
						{
							id: "session_1_group_1",
							_id: "session_1_group_1",
							type: "SUPERSET",
							order: 1,
							sets: [set(1, 0, "ex_2")],
						},
					],
				},
			],
		});
	});

	it("returns the user's six latest finished sessions, newest first", async () => {
		const { db } = database();
		for (const day of [3, 7, 1, 5, 2, 6, 4]) {
			await addSession(db, {
				id: `day_${day}`,
				userId: "user_1",
				startTime: startOfDay(day),
				groups: [],
			});
		}
		await addSession(db, {
			id: "in_progress",
			userId: "user_1",
			startTime: startOfDay(8),
			endTime: null,
			groups: [],
		});
		await addSession(db, {
			id: "someone_elses",
			userId: "user_2",
			startTime: startOfDay(9),
			groups: [],
		});

		const { body } = await recentSessions();

		expect(body.map((session: { id: string }) => session.id)).toEqual([
			"day_7",
			"day_6",
			"day_5",
			"day_4",
			"day_3",
			"day_2",
		]);
	});

	it("sends a null exercise for one the user may not see", async () => {
		await addExercise(database().db, {
			id: "private",
			name: "Private",
			createdByUserId: "user_2",
		});
		await addSession(database().db, {
			id: "session_2",
			userId: "user_1",
			startTime: startOfDay(1),
			groups: [[{ exerciseId: "private", order: 0 }]],
		});

		const { status, body } = await recentSessions();

		expect(status).toBe(200);
		expect(body).toEqual([
			expect.objectContaining({
				id: "session_2",
				impression: null,
				setGroups: [
					expect.objectContaining({
						sets: [
							expect.objectContaining({
								exerciseId: "private",
								exercise: null,
							}),
						],
					}),
				],
			}),
		]);
	});
});
