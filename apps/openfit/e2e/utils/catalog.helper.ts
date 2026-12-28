/**
 * The exercises and equipment a spec needs, so that none relies on which ones
 * the Exercise catalog ships.
 */
import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import { test as base, expect } from "@/e2e/fixtures/base.fixture";
import type { CreateCustomExerciseInput } from "@/lib/contracts/exercise";

type Named = { id: string; name: string };

type ExerciseFields = Pick<
	CreateCustomExerciseInput,
	"name" | "equipmentId" | "loadType" | "instructions"
> & {
	/** The primary muscle's name. */
	muscle?: string;
};

const PREFIX = "E2E ";

/** A name that no other test, and no Exercise catalog, has. */
export function uniqueName(label: string): string {
	return `${PREFIX}${label} ${randomUUID().slice(0, 8)}`;
}

async function listLookups(
	request: APIRequestContext,
	type: "categories" | "equipment" | "muscle-groups",
): Promise<Named[]> {
	const response = await request.get(`/api/lookups/${type}`);
	await expect(response).toBeOK();
	return response.json();
}

/**
 * The first `count` pieces of equipment the instance has, leaving out what
 * tests add and remove again.
 */
export async function pickEquipment(
	request: APIRequestContext,
	count: number,
): Promise<Named[]> {
	const picked = (await listLookups(request, "equipment"))
		.filter(({ name }) => !name.startsWith(PREFIX))
		.slice(0, count);
	expect(picked).toHaveLength(count);
	return picked;
}

/** Creates a beginner compound Strength exercise, for the chest by default. */
async function createExercise(
	request: APIRequestContext,
	path: "/api/exercises" | "/api/admin/exercises",
	{ muscle = "Chest", ...fields }: ExerciseFields,
): Promise<Named> {
	const idOf = async (
		type: "categories" | "muscle-groups",
		name: string,
	): Promise<string> => {
		const found = (await listLookups(request, type)).find(
			(lookup) => lookup.name === name,
		);
		if (!found) throw new Error(`Missing ${type} lookup ${name}`);
		return found.id;
	};
	const data: CreateCustomExerciseInput = {
		level: "beginner",
		mechanic: "compound",
		categoryId: await idOf("categories", "Strength"),
		primaryMuscleIds: [await idOf("muscle-groups", muscle)],
		...fields,
	};
	const response = await request.post(path, { data });
	await expect(response).toBeOK();
	const { id } = (await response.json()) as { id: string };
	return { id, name: fields.name };
}

/** Creates a custom exercise for the signed-in user, seen by nobody else. */
export function createCustomExercise(
	request: APIRequestContext,
	fields: ExerciseFields,
): Promise<Named> {
	return createExercise(request, "/api/exercises", fields);
}

/** Creates a uniquely named custom exercise per label, returned in label order. */
export function createCustomExercises(
	request: APIRequestContext,
	...labels: string[]
): Promise<Named[]> {
	return Promise.all(
		labels.map((label) =>
			createCustomExercise(request, { name: uniqueName(label) }),
		),
	);
}

export const test = base.extend<{
	/**
	 * Adds an exercise to the shared library as the seeded administrator, and
	 * removes it after the test, passed or not.
	 */
	addSharedExercise: (fields: ExerciseFields) => Promise<Named>;
}>({
	addSharedExercise: async (
		{ playwright, baseURL },
		applyFixture,
		testInfo,
	) => {
		// The project's sign-in, which a test with no session of its own keeps out.
		const admin = await playwright.request.newContext({
			baseURL,
			storageState: testInfo.project.use.storageState,
		});
		const ids: string[] = [];
		await applyFixture(async (fields) => {
			const exercise = await createExercise(
				admin,
				"/api/admin/exercises",
				fields,
			);
			ids.push(exercise.id);
			return exercise;
		});
		for (const id of ids) {
			await expect
				.soft(await admin.delete(`/api/admin/exercises/${id}`))
				.toBeOK();
			// One that workout sets use is only archived, and stays readable.
			const left = await admin.get(`/api/exercises/${id}`);
			expect.soft(left.status(), "shared exercise left behind").toBe(404);
		}
		await admin.dispose();
	},
});
