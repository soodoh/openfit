import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import {
	addExercise,
	addSession,
	type SeedSet,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

import {
	getFirstExerciseImageUrls,
	getSessionsWithData,
	getSessionWithData,
	withFirstExerciseImageUrls,
	withSessionsData,
} from "./data-loaders";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

/** The result of `load`, and how many queries it ran. */
async function countQueries<T>(load: () => Promise<T>) {
	const prepare = vi.spyOn(database().sqlite, "prepare");
	try {
		const result = await load();
		return { result, queries: prepare.mock.calls.length };
	} finally {
		prepare.mockRestore();
	}
}

const saveSession = (id: string, ...groups: SeedSet[][]) =>
	addSession(database().db, {
		id,
		userId: "user_1",
		startTime: new Date("2026-04-12T10:00:00.000Z"),
		groups,
	});

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addExercise(db, { id: "no_image", name: "Plank" });
	await db.insert(schema.exerciseImages).values([
		{ id: "1", exerciseId: "ex_1", path: "ex_1_second.webp", order: 1 },
		{ id: "2", exerciseId: "ex_1", path: "ex_1_first.webp", order: 0 },
		{ id: "3", exerciseId: "ex_2", path: "ex_2_first.webp", order: 3 },
	]);
});

afterAll(() => database().close());

describe("getFirstExerciseImageUrls", () => {
	it("finds the first image of many exercises with one query", async () => {
		await expect(
			countQueries(() =>
				getFirstExerciseImageUrls(["ex_1", "ex_2", "no_image", "ex_1"]),
			),
		).resolves.toEqual({
			result: new Map([
				["ex_1", "ex_1_first.webp"],
				["ex_2", "ex_2_first.webp"],
			]),
			queries: 1,
		});
	});

	it("runs no query without exercises", async () => {
		await expect(
			countQueries(() => getFirstExerciseImageUrls([])),
		).resolves.toEqual({ result: new Map(), queries: 0 });
	});
});

describe("withFirstExerciseImageUrls", () => {
	it("adds first images to items and leaves missing ones undefined", async () => {
		await expect(
			withFirstExerciseImageUrls([
				{ id: "ex_1", name: "Bench Press" },
				{ id: "no_image", name: "Plank" },
			]),
		).resolves.toEqual([
			{ id: "ex_1", name: "Bench Press", imageUrl: "ex_1_first.webp" },
			{ id: "no_image", name: "Plank", imageUrl: undefined },
		]);
	});
});

describe("getSessionWithData", () => {
	it("returns null when the session does not exist", async () => {
		await expect(getSessionWithData("missing")).resolves.toBeNull();
	});

	it("finds each exercise's first image and hides another user's exercise", async () => {
		await addExercise(database().db, {
			id: "theirs",
			name: "Their fly",
			createdByUserId: "user_2",
		});
		await saveSession("session", [
			{ exerciseId: "ex_1", order: 0 },
			{ exerciseId: "no_image", order: 1 },
			{ exerciseId: "theirs", order: 2 },
		]);

		await expect(getSessionWithData("session")).resolves.toMatchObject({
			id: "session",
			setGroups: [
				{
					sets: [
						{ exercise: { id: "ex_1", imageUrl: "ex_1_first.webp" } },
						{ exercise: { id: "no_image", imageUrl: null } },
						{ exerciseId: "theirs", exercise: null },
					],
				},
			],
		});
	});
});

describe("withSessionsData", () => {
	it("runs no query without sessions", async () => {
		await expect(countQueries(() => withSessionsData([]))).resolves.toEqual({
			result: [],
			queries: 0,
		});
	});

	it("gives a session without set groups an empty list, without looking for sets", async () => {
		await saveSession("empty");
		const rows = await database().db.query.workoutSessions.findMany();

		await expect(
			countQueries(() => withSessionsData(rows)),
		).resolves.toMatchObject({
			result: [{ id: "empty", setGroups: [] }],
			queries: 1,
		});
	});
});

describe("getSessionsWithData", () => {
	it("runs no query without ids", async () => {
		await expect(countQueries(() => getSessionsWithData([]))).resolves.toEqual({
			result: [],
			queries: 0,
		});
	});

	it("loads many sessions with one session, set group, set and image query", async () => {
		await saveSession("first", [{ exerciseId: "ex_1", order: 0 }]);
		await saveSession(
			"second",
			[{ exerciseId: "ex_2", order: 0 }],
			[{ exerciseId: "ex_1", order: 0 }],
		);

		const { result, queries } = await countQueries(() =>
			getSessionsWithData(["second", "first"]),
		);

		expect(result).toMatchObject([
			{
				id: "second",
				setGroups: [
					{ sets: [{ exercise: { imageUrl: "ex_2_first.webp" } }] },
					{ sets: [{ exercise: { imageUrl: "ex_1_first.webp" } }] },
				],
			},
			{
				id: "first",
				setGroups: [{ sets: [{ exercise: { imageUrl: "ex_1_first.webp" } }] }],
			},
		]);
		expect(queries).toBe(4);
	});

	it("returns null in place of a missing session", async () => {
		await saveSession("first");
		await saveSession("second");

		await expect(
			getSessionsWithData(["second", "missing", "first"]),
		).resolves.toMatchObject([{ id: "second" }, null, { id: "first" }]);
	});
});
