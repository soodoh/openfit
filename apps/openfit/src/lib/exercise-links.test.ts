import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";
import {
	addExercise,
	type SeedExercise,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import {
	createExercise,
	deleteExercise,
	type ExerciseActor,
	getExerciseDetail,
	listSharedExercisesPage,
	searchExercises,
	updateExercise,
} from "@/lib/exercise-catalog";

const USER_1: ExerciseActor = { role: "user", userId: "user_1" };
const USER_2: ExerciseActor = { role: "user", userId: "user_2" };
const ADMIN: ExerciseActor = { role: "admin" };
const ARCHIVED_AT = new Date("2026-04-01T10:00:00.000Z");

const EXERCISES: SeedExercise[] = [
	{ id: "pullup", name: "Pull-up", loadType: "bodyweight" },
	{ id: "band", name: "Band pull-up", loadType: "assisted" },
	{ id: "old_dip", name: "Old dip", archivedAt: ARCHIVED_AT },
	{
		id: "my_band",
		name: "My band pull-up",
		loadType: "assisted",
		createdByUserId: "user_1",
	},
	{ id: "my_dip", name: "My dip", createdByUserId: "user_1" },
	{
		id: "their_band",
		name: "Their band pull-up",
		loadType: "assisted",
		createdByUserId: "user_2",
	},
	{ id: "their_dip", name: "Their dip", createdByUserId: "user_2" },
];

beforeEach(async () => {
	database.reset();
	await seedReferenceData(database.db);
	for (const exercise of EXERCISES) {
		await addExercise(database.db, exercise);
	}
});

afterAll(() => database.close());

const link = (
	actor: ExerciseActor,
	id: string,
	unassistedVersionId: string | null,
) => updateExercise(actor, id, { unassistedVersionId });

/** The names of the exercises that an exercise shows links to. */
async function shownLinks(id: string, userId: string | null = "user_1") {
	const detail = await getExerciseDetail({ userId }, id);
	return {
		unassistedVersion: detail?.unassistedVersion?.name ?? null,
		assistedVersions: detail?.assistedVersions.map(({ name }) => name),
	};
}

const NO_LINKS = { unassistedVersion: null, assistedVersions: [] };

describe("linking an assisted exercise", () => {
	it("links a custom exercise to a shared one, then to a custom one, then to none", async () => {
		await link(USER_1, "my_band", "pullup");
		await expect(shownLinks("my_band")).resolves.toEqual({
			unassistedVersion: "Pull-up",
			assistedVersions: [],
		});
		await expect(shownLinks("pullup")).resolves.toEqual({
			unassistedVersion: null,
			assistedVersions: ["My band pull-up"],
		});

		await link(USER_1, "my_band", "my_dip");
		await expect(shownLinks("my_band")).resolves.toMatchObject({
			unassistedVersion: "My dip",
		});
		await expect(shownLinks("my_dip")).resolves.toMatchObject({
			assistedVersions: ["My band pull-up"],
		});
		await expect(shownLinks("pullup")).resolves.toEqual(NO_LINKS);

		await link(USER_1, "my_band", null);
		await expect(shownLinks("my_band")).resolves.toEqual(NO_LINKS);
	});

	it("links a new exercise as it is created", async () => {
		const { id } = await createExercise(USER_1, {
			name: "Machine pull-up",
			categoryId: "strength",
			loadType: "assisted",
			unassistedVersionId: "pullup",
		});

		await expect(shownLinks(id)).resolves.toMatchObject({
			unassistedVersion: "Pull-up",
		});
	});

	it("lists every assisted version of an exercise", async () => {
		await link(ADMIN, "band", "pullup");
		await link(USER_1, "my_band", "pullup");

		await expect(shownLinks("pullup")).resolves.toMatchObject({
			assistedVersions: ["Band pull-up", "My band pull-up"],
		});
	});

	it.each([
		{ actor: USER_1, id: "my_band", target: "band", reason: "assisted" },
		{ actor: USER_1, id: "my_band", target: "my_band", reason: "itself" },
		{ actor: USER_1, id: "my_band", target: "old_dip", reason: "archived" },
		{ actor: USER_1, id: "my_dip", target: "pullup", reason: "not assisted" },
	])(
		"rejects a link from $id to $target ($reason)",
		async ({ actor, id, target }) => {
			await expect(link(actor, id, target)).rejects.toMatchObject({
				code: "INVALID",
			});
			await expect(shownLinks(id)).resolves.toEqual(NO_LINKS);
		},
	);

	it.each([
		{ actor: USER_1, id: "my_band", hidden: "their_dip" },
		{ actor: ADMIN, id: "band", hidden: "my_dip" },
	])(
		"rejects $hidden for $id as if it did not exist",
		async ({ actor, id, hidden }) => {
			const failure = (target: string) =>
				link(actor, id, target).catch((error: unknown) => error);

			const missing = await failure("missing");
			expect(missing).toMatchObject({ code: "NOT_FOUND" });
			await expect(failure(hidden)).resolves.toEqual(missing);
			await expect(shownLinks(id)).resolves.toEqual(NO_LINKS);
		},
	);

	it("creates nothing when the link of a new exercise is rejected", async () => {
		await expect(
			createExercise(USER_1, {
				name: "Machine pull-up",
				categoryId: "strength",
				loadType: "assisted",
				unassistedVersionId: "their_dip",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });

		await expect(
			searchExercises({ userId: "user_1" }, { search: "Machine" }),
		).resolves.toEqual([]);
	});
});

describe("who sees a link", () => {
	it("shows another user's custom exercise to nobody else", async () => {
		await link(USER_1, "my_band", "pullup");
		await link(USER_2, "their_band", "pullup");

		await expect(shownLinks("pullup", "user_1")).resolves.toMatchObject({
			assistedVersions: ["My band pull-up"],
		});
		await expect(shownLinks("pullup", "user_2")).resolves.toMatchObject({
			assistedVersions: ["Their band pull-up"],
		});
		await expect(shownLinks("pullup", null)).resolves.toEqual(NO_LINKS);
	});

	it("gives the stored link only to the owner of a custom exercise, and in the admin list", async () => {
		await link(ADMIN, "band", "pullup");
		await link(USER_1, "my_band", "pullup");
		const stored = { id: "pullup", name: "Pull-up", archived: false };

		await expect(
			getExerciseDetail({ userId: "user_1" }, "my_band"),
		).resolves.toMatchObject({ storedUnassistedVersion: stored });
		await expect(
			getExerciseDetail({ userId: "user_1" }, "band"),
		).resolves.toMatchObject({
			unassistedVersion: stored,
			storedUnassistedVersion: null,
		});
		const { items } = await listSharedExercisesPage({ page: 1, pageSize: 20 });
		expect(items.find(({ id }) => id === "band")).toMatchObject({
			storedUnassistedVersion: stored,
		});
	});
});

describe("later changes to a linked exercise", () => {
	beforeEach(() => link(USER_1, "my_band", "my_dip"));

	const archive = (id: string) =>
		database.sqlite.exec(
			`update exercises set archived_at = 1 where id = '${id}'`,
		);

	it("keeps the link and labels whichever exercise is archived", async () => {
		archive("my_dip");
		await expect(
			getExerciseDetail({ userId: "user_1" }, "my_band"),
		).resolves.toMatchObject({
			unassistedVersion: { id: "my_dip", name: "My dip", archived: true },
		});

		archive("my_band");
		await expect(
			getExerciseDetail({ userId: "user_1" }, "my_dip"),
		).resolves.toMatchObject({
			assistedVersions: [
				{ id: "my_band", name: "My band pull-up", archived: true },
			],
		});
	});

	it("keeps an existing link to an archived exercise when other edits are saved", async () => {
		archive("my_dip");

		await updateExercise(USER_1, "my_band", {
			name: "Purple band pull-up",
			unassistedVersionId: "my_dip",
		});

		await expect(shownLinks("my_band")).resolves.toMatchObject({
			unassistedVersion: "My dip",
		});
		await expect(shownLinks("my_dip")).resolves.toMatchObject({
			assistedVersions: ["Purple band pull-up"],
		});
	});

	it.each([
		{ id: "my_band", unfit: "external", fit: "assisted" },
		{ id: "my_dip", unfit: "assisted", fit: "bodyweight" },
	] as const)(
		"hides the link while $id is $unfit and restores it after",
		async ({ id, unfit, fit }) => {
			await updateExercise(USER_1, id, { loadType: unfit });
			await expect(shownLinks("my_band")).resolves.toEqual(NO_LINKS);
			await expect(shownLinks("my_dip")).resolves.toEqual(NO_LINKS);

			await updateExercise(USER_1, id, { loadType: fit });
			await expect(shownLinks("my_band")).resolves.toMatchObject({
				unassistedVersion: "My dip",
			});
			await expect(shownLinks("my_dip")).resolves.toMatchObject({
				assistedVersions: ["My band pull-up"],
			});
		},
	);

	it("lets an administrator make an exercise assisted that a user links to", async () => {
		await link(USER_1, "my_band", "pullup");

		await expect(
			updateExercise(ADMIN, "pullup", { loadType: "assisted" }),
		).resolves.toBeUndefined();
		await expect(shownLinks("my_band")).resolves.toEqual(NO_LINKS);
	});

	it.each([
		{ deleted: "my_dip", kept: "my_band" },
		{ deleted: "my_band", kept: "my_dip" },
	])("deletes $deleted and only unlinks $kept", async ({ deleted, kept }) => {
		const before = await getExerciseDetail({ userId: "user_1" }, kept);

		await deleteExercise(USER_1, deleted);

		await expect(
			getExerciseDetail({ userId: "user_1" }, deleted),
		).resolves.toBeNull();
		await expect(
			getExerciseDetail({ userId: "user_1" }, kept),
		).resolves.toEqual({
			...before,
			...NO_LINKS,
			storedUnassistedVersion: null,
		});
	});

	it("lets an administrator delete a shared exercise that a user links to", async () => {
		await link(USER_1, "my_band", "pullup");

		await deleteExercise(ADMIN, "pullup");

		await expect(shownLinks("my_band")).resolves.toEqual(NO_LINKS);
	});
});
