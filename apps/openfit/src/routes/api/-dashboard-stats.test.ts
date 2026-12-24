import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { addRoutine, addSession, seedReferenceData } from "@/test/workout-seed";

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

import DashboardStatsRoute from "@/routes/api/dashboard/stats";

const handlers = DashboardStatsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function stats() {
	const response = await handlers.GET({
		request: new Request("http://localhost/api/dashboard/stats"),
	});
	return { status: response.status, body: await response.json() };
}

/** A local time in April 2026, whose Mondays include the 6th. */
const april = (day: number, hour = 9, minute = 0) =>
	new Date(2026, 3, day, hour, minute);

/** Finished sessions of `user_1` starting at the given times. */
async function addSessions(...startTimes: Date[]) {
	for (const startTime of startTimes) {
		await addSession(database().db, {
			id: `session_${startTime.getTime()}`,
			userId: "user_1",
			startTime,
			groups: [],
		});
	}
}

describe("GET /api/dashboard/stats", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		database().reset();
		await seedReferenceData(database().db);
		// Wednesday.
		vi.useFakeTimers();
		vi.setSystemTime(april(8, 12));
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	afterAll(() => database().close());

	it("returns dashboard counts and the current streak", async () => {
		const { db } = database();
		// Sunday 23:59 is last week; Monday 00:00 starts this one.
		await addSessions(april(1), april(5, 23, 59), april(6, 0, 0));
		await addSessions(april(7), april(8, 8), april(8, 10));
		// Counts in the total, but not this week or towards the streak.
		await addSession(db, {
			id: "in_progress",
			userId: "user_1",
			startTime: april(8, 11),
			endTime: null,
			groups: [],
		});
		// Today's would count this week; the 4th would extend the streak.
		for (const day of [8, 4]) {
			await addSession(db, {
				id: `someone_elses_${day}`,
				userId: "user_2",
				startTime: april(day),
				groups: [],
			});
		}
		for (const [id, userId] of [
			["push", "user_1"],
			["pull", "user_1"],
			["legs", "user_2"],
		]) {
			await addRoutine(db, { id, userId });
		}

		await expect(stats()).resolves.toEqual({
			status: 200,
			body: {
				totalSessions: 7,
				totalRoutines: 2,
				thisWeekSessions: 4,
				currentStreak: 4,
			},
		});
	});

	it.each([
		{
			streak: "starting yesterday when today has no workout",
			days: [7, 6],
			currentStreak: 2,
		},
		{ streak: "broken by a skipped day", days: [8, 6], currentStreak: 1 },
		{
			streak: "ended when the newest session is older than yesterday",
			days: [6],
			currentStreak: 0,
		},
	])("counts a streak $streak", async ({ days, currentStreak }) => {
		await addSessions(...days.map((day) => april(day)));

		await expect(stats()).resolves.toEqual({
			status: 200,
			body: {
				totalSessions: days.length,
				totalRoutines: 0,
				thisWeekSessions: days.length,
				currentStreak,
			},
		});
	});

	it("groups sessions into days by the server's local time", async () => {
		// Behind UTC, so a late local session falls on the next UTC day.
		vi.stubEnv("TZ", "America/Los_Angeles");
		vi.setSystemTime(april(8, 12));
		await addSessions(april(7, 23), april(8, 9));

		await expect(stats()).resolves.toMatchObject({
			body: { currentStreak: 2 },
		});
	});

	it("does not count an unfinished session towards the streak", async () => {
		await addSession(database().db, {
			id: "in_progress",
			userId: "user_1",
			startTime: april(8),
			endTime: null,
			groups: [],
		});

		await expect(stats()).resolves.toMatchObject({
			body: { currentStreak: 0, thisWeekSessions: 0 },
		});
	});

	it("returns zero counts for a user with nothing saved", async () => {
		await expect(stats()).resolves.toEqual({
			status: 200,
			body: {
				totalSessions: 0,
				totalRoutines: 0,
				thisWeekSessions: 0,
				currentStreak: 0,
			},
		});
	});

	it("starts Sunday's week on the Monday before it", async () => {
		vi.setSystemTime(april(12, 12));
		await addSessions(april(5, 23, 59), april(6, 0, 0));

		await expect(stats()).resolves.toMatchObject({
			body: { totalSessions: 2, thisWeekSessions: 1 },
		});
	});

	it("returns 401 when authentication throws a non-response error", async () => {
		fixture.getSession.mockRejectedValue(new Error("boom"));

		await expect(stats()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("returns the auth response when nobody is signed in", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(stats()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});
});
