import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";

vi.mock("@/db", () => import("@/test/db-mock"));

import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import {
	addExercise,
	addProfile,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const day = (date: string) => new Date(`2026-04-${date}T10:00:00.000Z`);

describe("loadPerformanceSetRows", () => {
	beforeEach(async () => {
		database.reset();
		await seedReferenceData(database.db);
	});
	afterAll(() => database.close());

	it("orders rows by start time, then session id, then position in the session", async () => {
		const { db } = database;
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
		const { db } = database;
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

	it("gives each row its exercise's load type", async () => {
		const { db } = database;
		await addExercise(db, {
			id: "ex_assisted",
			name: "Assisted Dip",
			loadType: "assisted",
		});
		await addSession(db, {
			id: "sess",
			userId: "user_1",
			startTime: day("01"),
			groups: [
				[
					{ exerciseId: "ex_1", order: 0 },
					{ exerciseId: "ex_assisted", order: 1 },
				],
			],
		});

		const rows = await loadPerformanceSetRows("user_1");

		expect(rows.map((row) => [row.exerciseId, row.loadType])).toEqual([
			["ex_1", "external"],
			["ex_assisted", "assisted"],
		]);
	});

	it("gives each row its own session's body weight, whatever the profile says", async () => {
		const { db } = database;
		await addProfile(db, "user_1", "lb", null, {
			bodyWeight: 200,
			bodyWeightUnit: "lb",
		});
		await addSession(db, {
			id: "sess_known",
			userId: "user_1",
			startTime: day("01"),
			bodyWeight: 80.5,
			bodyWeightUnit: "kg",
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await addSession(db, {
			id: "sess_unknown",
			userId: "user_1",
			startTime: day("02"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		const rows = await loadPerformanceSetRows("user_1");

		expect(rows).toMatchObject([
			{ sessionId: "sess_unknown", bodyWeight: null, bodyWeightUnit: null },
			{ sessionId: "sess_known", bodyWeight: 80.5, bodyWeightUnit: "kg" },
		]);
	});

	it("returns only the user's completed sets from finished sessions", async () => {
		const { db } = database;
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
				setId: "sess_mine_group_0_set_0",
				sessionId: "sess_mine",
				order: 0,
				sessionStartTime: day("01"),
				weightUnitName: "kg",
				repetitionUnitName: "Repetitions",
			}),
		]);
	});
});
