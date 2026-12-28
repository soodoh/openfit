import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addSession,
	type SeedSet,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));
vi.mock("@/db/catalog/illustrations.generated.json", () => ({
	default: {
		"bench-press": {
			slides: ["/catalog-images/bench-press/1.webp?v=aa"],
			thumbnail: "/catalog-images/bench-press/thumb.webp?v=bb",
		},
	},
}));

import {
	getSessionsWithData,
	getSessionWithData,
	withFirstExerciseImageUrls,
	withSessionsData,
} from "./data-loaders";

/** The result of `load`, and how many queries it ran. */
async function countQueries<T>(load: () => Promise<T>) {
	const prepare = vi.spyOn(database.sqlite, "prepare");
	try {
		const result = await load();
		return { result, queries: prepare.mock.calls.length };
	} finally {
		prepare.mockRestore();
	}
}

const saveSession = (id: string, ...groups: SeedSet[][]) =>
	addSession(database.db, {
		id,
		userId: "user_1",
		startTime: new Date("2026-04-12T10:00:00.000Z"),
		groups,
	});

beforeEach(async () => {
	const { db, reset } = database;
	reset();
	await seedReferenceData(db);
	await addExercise(db, { id: "no_image", name: "Plank" });
	await db.insert(schema.exerciseImages).values([
		{ id: "1", exerciseId: "ex_1", path: "ex_1_second.webp", order: 1 },
		{ id: "2", exerciseId: "ex_1", path: "ex_1_first.webp", order: 0 },
		{ id: "3", exerciseId: "ex_2", path: "ex_2_first.webp", order: 3 },
	]);
});

afterAll(() => database.close());

describe("withFirstExerciseImageUrls", () => {
	it("adds the first image of many exercises with one query", async () => {
		await expect(
			countQueries(() =>
				withFirstExerciseImageUrls([
					{ id: "ex_1", name: "Bench Press", catalogKey: null },
					{ id: "ex_2", name: "Squat", catalogKey: null },
					{ id: "no_image", name: "Plank", catalogKey: null },
				]),
			),
		).resolves.toEqual({
			result: [
				{
					id: "ex_1",
					name: "Bench Press",
					catalogKey: null,
					imageUrl: "ex_1_first.webp",
				},
				{
					id: "ex_2",
					name: "Squat",
					catalogKey: null,
					imageUrl: "ex_2_first.webp",
				},
				{
					id: "no_image",
					name: "Plank",
					catalogKey: null,
					imageUrl: undefined,
				},
			],
			queries: 1,
		});
	});

	it("runs no query without exercises", async () => {
		await expect(
			countQueries(() => withFirstExerciseImageUrls([])),
		).resolves.toEqual({ result: [], queries: 0 });
	});

	it("falls back to the catalog's thumbnail only without uploaded images", async () => {
		await expect(
			withFirstExerciseImageUrls([
				{ id: "no_image", catalogKey: "bench-press" },
				{ id: "ex_1", catalogKey: "bench-press" },
				{ id: "no_files", catalogKey: "plank" },
			]),
		).resolves.toMatchObject([
			{ imageUrl: "/catalog-images/bench-press/thumb.webp?v=bb" },
			{ imageUrl: "ex_1_first.webp" },
			{ imageUrl: undefined },
		]);
	});
});

describe("getSessionWithData", () => {
	it("returns null when the session does not exist", async () => {
		await expect(getSessionWithData("missing")).resolves.toBeNull();
	});

	it("finds each exercise's first image and hides another user's exercise", async () => {
		await addExercise(database.db, {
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

describe("the exercise of a set", () => {
	it("has the catalog's thumbnail without uploaded images, and not its key", async () => {
		await addExercise(database.db, {
			id: "built_in",
			name: "Barbell Bench Press",
			catalogKey: "bench-press",
		});
		await saveSession("session", [{ exerciseId: "built_in", order: 0 }]);

		const session = await getSessionWithData("session");
		const exercise = session?.setGroups[0]?.sets[0]?.exercise;
		expect(exercise).toMatchObject({
			imageUrl: "/catalog-images/bench-press/thumb.webp?v=bb",
		});
		expect(exercise).not.toHaveProperty("catalogKey");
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
		const rows = await database.db.query.workoutSessions.findMany();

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
