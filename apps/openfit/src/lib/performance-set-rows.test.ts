import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import { addSession, seedReferenceData } from "@/test/workout-seed";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

const day = (date: string) => new Date(`2026-04-${date}T10:00:00.000Z`);

describe("loadPerformanceSetRows", () => {
	beforeEach(async () => {
		database().sqlite.exec(
			"delete from workout_sets; delete from workout_set_groups; delete from workout_sessions; delete from exercises; delete from categories; delete from weight_units; delete from repetition_units; delete from users",
		);
		await seedReferenceData(database().db);
	});
	afterAll(() => database().close());

	it("orders rows by start time, then session id, then position in the session", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_old",
			userId: "user_1",
			startTime: day("01"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_b",
			userId: "user_1",
			startTime: day("02"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_a",
			userId: "user_1",
			startTime: day("02"),
			groups: [
				[
					{ exerciseId: "ex_1", order: 1 },
					{ exerciseId: "ex_1", order: 0 },
				],
				[{ exerciseId: "ex_2", order: 0 }],
			],
		});

		const rows = await loadPerformanceSetRows("user_1");

		expect(
			rows.map((row) => [row.sessionId, row.exerciseId, row.order]),
		).toEqual([
			["sess_a", "ex_1", 0],
			["sess_a", "ex_1", 1],
			["sess_a", "ex_2", 0],
			["sess_b", "ex_1", 0],
			["sess_old", "ex_1", 0],
		]);
	});

	it("filters by exercises and excludes one session", async () => {
		const { db } = database();
		for (const id of ["sess_1", "sess_2"]) {
			await addSession(db, {
				id,
				userId: "user_1",
				startTime: id === "sess_1" ? day("01") : day("02"),
				groups: [
					[
						{ exerciseId: "ex_1", order: 0 },
						{ exerciseId: "ex_2", order: 1 },
					],
				],
			});
		}

		const onlyEx2 = await loadPerformanceSetRows("user_1", {
			exerciseIds: ["ex_2"],
			excludeSessionId: "sess_2",
		});

		expect(onlyEx2.map((row) => [row.sessionId, row.exerciseId])).toEqual([
			["sess_1", "ex_2"],
		]);
		expect(await loadPerformanceSetRows("user_1")).toHaveLength(4);
		expect(await loadPerformanceSetRows("user_1", { exerciseIds: [] })).toEqual(
			[],
		);
	});

	it("returns only the user's completed sets from finished sessions", async () => {
		const { db } = database();
		await addSession(db, {
			id: "sess_mine",
			userId: "user_1",
			startTime: day("01"),
			groups: [
				[
					{ exerciseId: "ex_1", order: 0 },
					{ exerciseId: "ex_1", order: 1, completed: false },
				],
			],
		});
		await addSession(db, {
			id: "sess_running",
			userId: "user_1",
			startTime: day("02"),
			endTime: null,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_theirs",
			userId: "user_2",
			startTime: day("03"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		const rows = await loadPerformanceSetRows("user_1");

		expect(rows).toEqual([
			expect.objectContaining({
				sessionId: "sess_mine",
				order: 0,
				sessionStartTime: day("01"),
				weightUnitName: "kg",
				repetitionUnitName: "Reps",
			}),
		]);
	});
});
