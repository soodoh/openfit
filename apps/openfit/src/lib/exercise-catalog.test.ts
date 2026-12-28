import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeName } from "@/db/catalog/normalize-name";
import { schema } from "@/db/schema";
import { runTransaction } from "@/db/transaction";
import { database } from "@/test/db-mock";

vi.mock("@/db", () => import("@/test/db-mock"));
vi.mock("@/db/catalog/illustrations.generated.json", () => ({
	default: {
		"pull-up": {
			slides: [
				"/catalog-images/pull-up/1.webp?v=aa",
				"/catalog-images/pull-up/2.webp?v=bb",
			],
			thumbnail: "/catalog-images/pull-up/thumb.webp?v=cc",
		},
	},
}));

import {
	browseExercises,
	createExercise,
	deleteExercise,
	ExerciseCatalogError,
	getExerciseDetail,
	listSharedExercisesPage,
	listVisibleExerciseNames,
	searchExercises,
	updateExercise,
} from "@/lib/exercise-catalog";

const uploadsRoot = mkdtempSync(
	path.join(tmpdir(), "openfit-exercise-catalog-"),
);
const uploadsDir = path.join(uploadsRoot, "uploads");

function writeUpload(relativePath: string, contents = "image-bytes") {
	const target = path.join(uploadsDir, relativePath);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, contents);
	return target;
}

async function seedReferenceData() {
	const { db } = database;
	await db.insert(schema.users).values([
		{ id: "user_1", name: "User One", email: "one@example.com" },
		{ id: "user_2", name: "User Two", email: "two@example.com" },
	]);
	await db.insert(schema.categories).values([
		{ id: "strength", name: "Strength" },
		{ id: "cardio", name: "Cardio" },
	]);
	await db.insert(schema.equipment).values([
		{ id: "barbell", name: "Barbell" },
		{ id: "dumbbell", name: "Dumbbell" },
		{ id: "cable", name: "Cable" },
	]);
	await db.insert(schema.muscleGroups).values([
		{ id: "chest", name: "Chest" },
		{ id: "triceps", name: "Triceps" },
		{ id: "shoulders", name: "Shoulders" },
		{ id: "quads", name: "Quads" },
	]);
}

type SeedExerciseOptions = {
	id: string;
	name: string;
	catalogKey?: string;
	categoryId?: string;
	equipmentId?: string | null;
	level?: "beginner" | "intermediate" | "expert";
	force?: "push" | "pull" | "static" | null;
	mechanic?: "compound" | "isolation" | null;
	createdByUserId?: string | null;
	primaryMuscleIds?: string[];
	secondaryMuscleIds?: string[];
	instructions?: string[];
	imageUrls?: string[];
	updatedAt?: Date;
};

async function seedExercise(options: SeedExerciseOptions) {
	const { db } = database;
	await db.insert(schema.exercises).values({
		id: options.id,
		name: options.name,
		catalogKey: options.catalogKey ?? null,
		categoryId: options.categoryId ?? "strength",
		equipmentId: options.equipmentId ?? null,
		level: options.level ?? "beginner",
		force: options.force ?? null,
		mechanic: options.mechanic ?? null,
		createdByUserId: options.createdByUserId ?? null,
		...(options.updatedAt ? { updatedAt: options.updatedAt } : {}),
	});
	if (options.primaryMuscleIds?.length) {
		await db.insert(schema.exercisePrimaryMuscles).values(
			options.primaryMuscleIds.map((muscleGroupId, index) => ({
				id: `${options.id}_pm_${index}`,
				exerciseId: options.id,
				muscleGroupId,
			})),
		);
	}
	if (options.secondaryMuscleIds?.length) {
		await db.insert(schema.exerciseSecondaryMuscles).values(
			options.secondaryMuscleIds.map((muscleGroupId, index) => ({
				id: `${options.id}_sm_${index}`,
				exerciseId: options.id,
				muscleGroupId,
			})),
		);
	}
	if (options.instructions?.length) {
		await db.insert(schema.exerciseInstructions).values(
			options.instructions.map((instruction, order) => ({
				id: `${options.id}_inst_${order}`,
				exerciseId: options.id,
				instruction,
				order,
			})),
		);
	}
	if (options.imageUrls?.length) {
		await db.insert(schema.exerciseImages).values(
			options.imageUrls.map((imagePath, order) => ({
				id: `${options.id}_img_${order}`,
				exerciseId: options.id,
				path: imagePath,
				order,
			})),
		);
	}
}

beforeEach(async () => {
	database.reset();
	rmSync(uploadsDir, { recursive: true, force: true });
	mkdirSync(uploadsDir, { recursive: true });
	await seedReferenceData();
});

afterAll(() => {
	database.close();
	rmSync(uploadsRoot, { recursive: true, force: true });
});

describe("exercise catalog visibility and reads", () => {
	it("isolates private custom exercises by viewer across browse, search, detail, and admin listing", async () => {
		await seedExercise({
			id: "shared_bench",
			name: "Bench Press",
			equipmentId: "barbell",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back", "Press up"],
			imageUrls: ["/api/uploads/bench-0.png", "/api/uploads/bench-1.png"],
		});
		await seedExercise({
			id: "user1_custom",
			name: "User 1 Custom Press",
			createdByUserId: "user_1",
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "user2_custom",
			name: "User 2 Custom Press",
			createdByUserId: "user_2",
			primaryMuscleIds: ["chest"],
		});

		const anonBrowse = await browseExercises({ userId: null });
		expect(anonBrowse.page.map((e) => e.id)).toEqual(["shared_bench"]);
		expect(anonBrowse.page[0]).toMatchObject({
			id: "shared_bench",
			imageUrl: "/api/uploads/bench-0.png",
			primaryMuscleIds: ["chest"],
		});

		const user1Browse = await browseExercises({ userId: "user_1" });
		expect(user1Browse.page.map((e) => e.id)).toEqual([
			"shared_bench",
			"user1_custom",
		]);

		const user1Search = await searchExercises(
			{ userId: "user_1" },
			{ search: "Press" },
		);
		expect(user1Search.map((e) => e.id)).toEqual([
			"shared_bench",
			"user1_custom",
		]);

		expect(
			await getExerciseDetail({ userId: null }, "user1_custom"),
		).toBeNull();
		expect(
			await getExerciseDetail({ userId: "user_2" }, "user1_custom"),
		).toBeNull();
		expect(
			await getExerciseDetail({ userId: "user_1" }, "user1_custom"),
		).toMatchObject({
			id: "user1_custom",
			primaryMuscleIds: ["chest"],
		});
		expect(
			await getExerciseDetail({ userId: null }, "shared_bench"),
		).toMatchObject({
			id: "shared_bench",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back", "Press up"],
			imageUrls: ["/api/uploads/bench-0.png", "/api/uploads/bench-1.png"],
		});

		const adminPage = await listSharedExercisesPage({
			page: 1,
			pageSize: 10,
		});
		expect(adminPage.total).toBe(1);
		expect(adminPage.items.map((e) => e.id)).toEqual(["shared_bench"]);
	});

	it("lists the names of shared and own exercises, active before archived", async () => {
		await seedExercise({ id: "shared_archived", name: "Bench Press" });
		await seedExercise({
			id: "own_archived",
			name: "Landmine Press",
			createdByUserId: "user_1",
		});
		await database.db
			.update(schema.exercises)
			.set({ archivedAt: new Date("2026-04-01T10:00:00.000Z") });
		await seedExercise({ id: "shared", name: "Bench Press" });
		await seedExercise({
			id: "own",
			name: "Landmine Press",
			createdByUserId: "user_1",
		});
		await seedExercise({
			id: "theirs",
			name: "Secret Press",
			createdByUserId: "user_2",
		});

		const listAs = (userId: string | null) =>
			runTransaction((tx) => listVisibleExerciseNames(tx, { userId }));

		const names = listAs("user_1");
		expect(names).toHaveLength(4);
		expect(names.slice(0, 2)).toEqual(
			expect.arrayContaining([
				{ id: "shared", name: "Bench Press" },
				{ id: "own", name: "Landmine Press" },
			]),
		);
		expect(names.slice(2)).toEqual(
			expect.arrayContaining([
				{ id: "shared_archived", name: "Bench Press" },
				{ id: "own_archived", name: "Landmine Press" },
			]),
		);
		expect(listAs(null).map(({ id }) => id)).toEqual([
			"shared",
			"shared_archived",
		]);
	});

	it.each(["shared then custom", "custom then shared"] as const)(
		"lists an active shared exercise before an active custom one of the same name (%s)",
		async (order) => {
			await seedExercise({ id: "shared_archived", name: "Bench Press" });
			await database.db
				.update(schema.exercises)
				.set({ archivedAt: new Date("2026-04-01T10:00:00.000Z") })
				.where(eq(schema.exercises.id, "shared_archived"));
			const shared = { id: "shared", name: "Bench Press" };
			const custom = {
				id: "own",
				name: "Bench Press",
				createdByUserId: "user_1",
			};
			const active =
				order === "shared then custom" ? [shared, custom] : [custom, shared];
			for (const exercise of active) {
				await seedExercise(exercise);
			}
			// Without ANALYZE, SQLite's multi-index OR happens to read NULL owners first.
			database.sqlite.exec("analyze exercises");

			let names: Array<{ id: string; name: string }>;
			try {
				names = runTransaction((tx) =>
					listVisibleExerciseNames(tx, { userId: "user_1" }),
				);
			} finally {
				database.sqlite.exec("drop table if exists sqlite_stat1");
			}

			expect(names.map(({ id }) => id)).toEqual([
				"shared",
				"own",
				"shared_archived",
			]);
		},
	);

	it("pushes search equipment filter into SQL past the old 50-row cutoff and includes bodyweight", async () => {
		for (let i = 0; i < 60; i += 1) {
			const suffix = String(i).padStart(2, "0");
			await seedExercise({
				id: `cable_${suffix}`,
				name: `A Cable Move ${suffix}`,
				equipmentId: "cable",
				primaryMuscleIds: ["chest"],
			});
		}
		await seedExercise({
			id: "z_barbell",
			name: "Z Barbell Move",
			equipmentId: "barbell",
			primaryMuscleIds: ["chest"],
			imageUrls: ["/api/uploads/z-barbell.png"],
		});
		await seedExercise({
			id: "z_bodyweight",
			name: "Z Bodyweight Move",
			equipmentId: null,
			primaryMuscleIds: ["chest"],
		});

		const results = await searchExercises(
			{ userId: null },
			{ search: "Move", equipmentIds: ["barbell"], limit: 10 },
		);

		expect(results.map((e) => e.id)).toEqual(["z_barbell", "z_bodyweight"]);
		expect(results[0]).toMatchObject({
			imageUrl: "/api/uploads/z-barbell.png",
			primaryMuscleIds: ["chest"],
		});
	});

	it("pushes similar filters into SQL past the old 100-row cutoff and short-circuits empty primaryMuscleIds", async () => {
		for (let i = 0; i < 110; i += 1) {
			const suffix = String(i).padStart(3, "0");
			await seedExercise({
				id: `quad_${suffix}`,
				name: `A Quad Exercise ${suffix}`,
				equipmentId: "barbell",
				primaryMuscleIds: ["quads"],
			});
		}
		await seedExercise({
			id: "z_excluded",
			name: "Z Chest Exercise 1",
			equipmentId: "barbell",
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "z_barbell_match",
			name: "Z Chest Exercise 2",
			equipmentId: "barbell",
			primaryMuscleIds: ["chest", "triceps"],
		});
		await seedExercise({
			id: "z_bodyweight_match",
			name: "Z Chest Exercise 3",
			equipmentId: null,
			primaryMuscleIds: ["triceps"],
		});
		await seedExercise({
			id: "z_wrong_equipment",
			name: "Z Chest Exercise 4",
			equipmentId: "cable",
			primaryMuscleIds: ["chest"],
		});

		const similar = await searchExercises(
			{ userId: null },
			{
				equipmentIds: ["barbell"],
				primaryMuscleIds: ["chest", "triceps"],
				excludeExerciseId: "z_excluded",
				limit: 10,
			},
		);
		expect(similar.map((e) => e.id)).toEqual([
			"z_barbell_match",
			"z_bodyweight_match",
		]);

		const emptyMuscles = await searchExercises(
			{ userId: null },
			{ primaryMuscleIds: [] },
		);
		expect(emptyMuscles).toEqual([]);
	});

	it("supports browse filters, cursor pagination, and deterministic name+id ordering", async () => {
		// Insert out of ID order with identical names across built-in and custom exercises
		await seedExercise({
			id: "ex_c",
			name: "Press",
			equipmentId: "barbell",
			level: "intermediate",
			categoryId: "strength",
			createdByUserId: "user_1",
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "ex_a",
			name: "Press",
			equipmentId: "barbell",
			level: "intermediate",
			categoryId: "strength",
			createdByUserId: null,
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "ex_b",
			name: "Press",
			equipmentId: "barbell",
			level: "intermediate",
			categoryId: "strength",
			createdByUserId: null,
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "ex_filtered_out",
			name: "Press",
			equipmentId: "cable",
			level: "beginner",
			categoryId: "cardio",
			primaryMuscleIds: ["quads"],
		});

		const page1 = await browseExercises(
			{ userId: "user_1" },
			{
				equipmentId: "barbell",
				level: "intermediate",
				categoryId: "strength",
				primaryMuscleId: "chest",
				search: "Press",
				limit: 2,
			},
		);
		expect(page1.page.map((e) => e.id)).toEqual(["ex_a", "ex_b"]);
		expect(page1.isDone).toBe(false);
		expect(page1.continueCursor).toBe("2");

		const page2 = await browseExercises(
			{ userId: "user_1" },
			{
				equipmentId: "barbell",
				level: "intermediate",
				categoryId: "strength",
				primaryMuscleId: "chest",
				search: "Press",
				cursor: 2,
				limit: 2,
			},
		);
		expect(page2.page.map((e) => e.id)).toEqual(["ex_c"]);
		expect(page2.isDone).toBe(true);
		expect(page2.continueCursor).toBeNull();

		const byEquipmentIds = await browseExercises(
			{ userId: null },
			{ equipmentIds: ["cable"] },
		);
		expect(byEquipmentIds.page.map((e) => e.id)).toEqual(["ex_filtered_out"]);
		await seedExercise({
			id: "ex_bodyweight",
			name: "Air Squat",
			equipmentId: null,
		});
		const withBodyweight = await browseExercises(
			{ userId: null },
			{ equipmentIds: ["cable"] },
		);
		expect(withBodyweight.page.map((e) => e.id)).toEqual([
			"ex_bodyweight",
			"ex_filtered_out",
		]);
	});

	it("paginates and searches shared exercises for admin while excluding private custom exercises", async () => {
		await seedExercise({
			id: "shared_a",
			name: "Alpha Press",
			equipmentId: "barbell",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Step A"],
			imageUrls: ["/api/uploads/a.png"],
		});
		await seedExercise({
			id: "shared_b",
			name: "Beta Press",
			equipmentId: null,
		});
		await seedExercise({
			id: "custom_press",
			name: "Custom Press",
			createdByUserId: "user_1",
		});

		const page1 = await listSharedExercisesPage({
			page: 1,
			pageSize: 1,
			search: "Press",
		});
		expect(page1).toEqual({
			items: [
				{
					id: "shared_a",
					name: "Alpha Press",
					level: "beginner",
					force: null,
					mechanic: null,
					loadType: "external",
					equipmentId: "barbell",
					categoryId: "strength",
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Step A"],
					imageUrls: ["/api/uploads/a.png"],
					builtIn: false,
					removed: false,
					retired: false,
					equipment: { id: "barbell", name: "Barbell" },
					category: { id: "strength", name: "Strength" },
					primaryMuscles: [{ id: "chest", name: "Chest" }],
					secondaryMuscles: [{ id: "triceps", name: "Triceps" }],
					storedUnassistedVersion: null,
				},
			],
			total: 2,
			page: 1,
			pageSize: 1,
		});

		const page2 = await listSharedExercisesPage({
			page: 2,
			pageSize: 1,
			search: "Press",
		});
		expect(page2.total).toBe(2);
		expect(page2.items).toEqual([
			expect.objectContaining({
				id: "shared_b",
				equipment: null,
				primaryMuscleIds: [],
				secondaryMuscleIds: [],
			}),
		]);
	});
});

describe("built-in exercise search", () => {
	async function seedAlias(exerciseId: string, alias: string) {
		await database.db.insert(schema.exerciseAliases).values({
			id: `${exerciseId}_${alias}`,
			exerciseId,
			alias,
			normalizedAlias: normalizeName(alias),
		});
	}

	async function seedDeadlifts() {
		for (const [id, name] of [
			["barbell", "Barbell Romanian Deadlift"],
			["dumbbell", "Dumbbell Romanian Deadlift"],
			["single-leg", "Single-Leg Romanian Deadlift"],
		] as const) {
			await seedExercise({ id, name, catalogKey: id, equipmentId: "barbell" });
			await seedAlias(id, "RDL");
		}
		await seedExercise({
			id: "cable",
			name: "Cable Romanian Deadlift",
			catalogKey: "cable",
			equipmentId: "cable",
		});
		await seedAlias("cable", "RDL");
	}

	it("pages the library's alias matches within the other filters", async () => {
		await seedDeadlifts();
		const filters = { search: "rdl", equipmentId: "barbell", limit: 2 };

		const page1 = await browseExercises({ userId: null }, filters);
		expect(page1.page.map((e) => e.id)).toEqual(["barbell", "dumbbell"]);
		expect(page1.continueCursor).toBe("2");

		const page2 = await browseExercises(
			{ userId: null },
			{ ...filters, cursor: 2 },
		);
		expect(page2.page.map((e) => e.id)).toEqual(["single-leg"]);
		expect(page2.isDone).toBe(true);

		const unbroken = await browseExercises(
			{ userId: null },
			{ search: "singleleg" },
		);
		expect(unbroken.page.map((e) => e.id)).toEqual(["single-leg"]);
	});

	it("counts and pages alias matches in the admin list, without the aliases", async () => {
		await seedDeadlifts();

		const page = await listSharedExercisesPage({
			page: 2,
			pageSize: 3,
			search: "RDL",
		});

		expect(page.total).toBe(4);
		expect(page.items.map((e) => e.id)).toEqual(["single-leg"]);
		expect(JSON.stringify(page)).not.toContain("RDL");

		const unbroken = await listSharedExercisesPage({
			page: 1,
			pageSize: 10,
			search: "single leg romanian",
		});
		expect(unbroken.items.map((e) => e.id)).toEqual(["single-leg"]);
	});

	it("leaves the library and admin list unchanged for exercises without a key", async () => {
		await seedExercise({ id: "unkeyed", name: "Wide Pull-Up" });
		await seedAlias("unkeyed", "Lat Builder");

		for (const [search, ids] of [
			["wide pull-up", ["unkeyed"]],
			["widepullup", []],
			["lat builder", []],
		] as const) {
			const library = await browseExercises({ userId: null }, { search });
			const admin = await listSharedExercisesPage({
				page: 1,
				pageSize: 10,
				search,
			});
			expect(library.page.map((e) => e.id)).toEqual(ids);
			expect(admin.items.map((e) => e.id)).toEqual(ids);
		}
	});
});

describe("catalog illustrations", () => {
	const VIEWER = { userId: "user_1" };
	const UPLOAD = "/api/uploads/pull-up.webp";

	async function readImages(id: string) {
		const [browsed, searched, detail, admin] = await Promise.all([
			browseExercises(VIEWER),
			searchExercises(VIEWER),
			getExerciseDetail(VIEWER, id),
			listSharedExercisesPage({ page: 1, pageSize: 10 }),
		]);
		const byId = (exercise: { id: string }) => exercise.id === id;
		return {
			browsed: browsed.page.find(byId)?.imageUrl,
			searched: searched.find(byId)?.imageUrl,
			detail: detail?.imageUrls,
			admin: admin.items.find(byId)?.imageUrls,
		};
	}

	it("shows the thumbnail in lists and the slides in details, and no uploads to admins", async () => {
		await seedExercise({
			id: "built_in",
			name: "Pull-Up",
			catalogKey: "pull-up",
		});
		await expect(readImages("built_in")).resolves.toEqual({
			browsed: "/catalog-images/pull-up/thumb.webp?v=cc",
			searched: "/catalog-images/pull-up/thumb.webp?v=cc",
			detail: [
				"/catalog-images/pull-up/1.webp?v=aa",
				"/catalog-images/pull-up/2.webp?v=bb",
			],
			admin: [],
		});
	});

	it("shows uploaded images instead of the whole set, until they are removed", async () => {
		await seedExercise({
			id: "built_in",
			name: "Pull-Up",
			catalogKey: "pull-up",
			imageUrls: [UPLOAD],
		});
		await expect(readImages("built_in")).resolves.toEqual({
			browsed: UPLOAD,
			searched: UPLOAD,
			detail: [UPLOAD],
			admin: [UPLOAD],
		});

		await updateExercise(
			{ role: "admin" },
			"built_in",
			{ imageUrls: [] },
			{ uploadsDir },
		);
		await expect(readImages("built_in")).resolves.toMatchObject({
			browsed: "/catalog-images/pull-up/thumb.webp?v=cc",
			admin: [],
		});
	});

	it("gives details the thumbnail, and says which exercises are built in", async () => {
		await seedExercise({
			id: "built_in",
			name: "Pull-Up",
			catalogKey: "pull-up",
		});
		await seedExercise({
			id: "uploaded",
			name: "Chin-Up",
			catalogKey: "chin-up",
			imageUrls: [UPLOAD],
		});
		await seedExercise({ id: "no_key", name: "Dip" });
		const read = async (id: string) => {
			const detail = await getExerciseDetail(VIEWER, id);
			return { builtIn: detail?.builtIn, imageUrl: detail?.imageUrl };
		};

		await expect(read("built_in")).resolves.toEqual({
			builtIn: true,
			imageUrl: "/catalog-images/pull-up/thumb.webp?v=cc",
		});
		await expect(read("uploaded")).resolves.toEqual({
			builtIn: true,
			imageUrl: UPLOAD,
		});
		await expect(read("no_key")).resolves.toEqual({
			builtIn: false,
			imageUrl: null,
		});
	});

	it("shows no image for an exercise without files or without a key", async () => {
		await seedExercise({ id: "no_files", name: "Dip", catalogKey: "dip" });
		await seedExercise({ id: "no_key", name: "Pull-Up" });
		const none = { browsed: null, searched: null, detail: [], admin: [] };
		await expect(readImages("no_files")).resolves.toEqual(none);
		await expect(readImages("no_key")).resolves.toEqual(none);
	});

	it("refuses to store a catalog address, and then saves nothing", async () => {
		await seedExercise({
			id: "built_in",
			name: "Pull-Up",
			catalogKey: "pull-up",
			imageUrls: [UPLOAD],
		});
		const imageUrls = [UPLOAD, "/catalog-images/pull-up/1.webp?v=aa"];
		const refusal = {
			code: "INVALID",
			message: "Catalog illustrations can't be saved as an exercise's images",
		};
		await expect(
			updateExercise({ role: "admin" }, "built_in", {
				name: "Chin-Up",
				imageUrls,
			}),
		).rejects.toMatchObject(refusal);
		await expect(
			createExercise(
				{ role: "admin" },
				{ name: "Chin-Up", categoryId: "strength", imageUrls },
			),
		).rejects.toMatchObject(refusal);

		const { db } = database;
		await expect(
			db.select({ name: schema.exercises.name }).from(schema.exercises),
		).resolves.toEqual([{ name: "Pull-Up" }]);
		await expect(
			db
				.select({ path: schema.exerciseImages.path })
				.from(schema.exerciseImages),
		).resolves.toEqual([{ path: UPLOAD }]);
	});
});

describe("exercise catalog transactional writes and upload cleanup", () => {
	it("creates shared exercises for admins and custom exercises (without images) for users", async () => {
		const adminCreated = await createExercise(
			{ role: "admin" },
			{
				name: "Instance Press",
				categoryId: "strength",
				equipmentId: "barbell",
				force: "push",
				mechanic: "compound",
				primaryMuscleIds: ["chest"],
				secondaryMuscleIds: ["triceps"],
				instructions: ["Step 1", "Step 2"],
				imageUrls: ["/api/uploads/instance.png"],
			},
		);
		expect(adminCreated.createdByUserId).toBeNull();
		const adminDetail = await getExerciseDetail(
			{ userId: null },
			adminCreated.id,
		);
		expect(adminDetail).toMatchObject({
			name: "Instance Press",
			level: "beginner",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Step 1", "Step 2"],
			imageUrls: ["/api/uploads/instance.png"],
		});

		const userCreated = await createExercise(
			{ role: "user", userId: "user_1" },
			{
				name: "Custom Press",
				categoryId: "strength",
				level: "expert",
				primaryMuscleIds: ["shoulders"],
				imageUrls: ["/api/uploads/ignored.png"],
			},
		);
		expect(userCreated.createdByUserId).toBe("user_1");
		const userDetail = await getExerciseDetail(
			{ userId: "user_1" },
			userCreated.id,
		);
		expect(userDetail).toMatchObject({
			name: "Custom Press",
			level: "expert",
			createdByUserId: "user_1",
			primaryMuscleIds: ["shoulders"],
			imageUrls: [],
		});
	});

	it.each([
		{ actor: { role: "admin" } as const, viewer: { userId: null } },
		{
			actor: { role: "user", userId: "user_1" } as const,
			viewer: { userId: "user_1" },
		},
	])(
		"sets and changes the load type for a $actor.role, external by default",
		async ({ actor, viewer }) => {
			const loadTypeOf = async (id: string) =>
				(await getExerciseDetail(viewer, id))?.loadType;
			const input = { name: "Assisted Dip", categoryId: "strength" };

			const plain = await createExercise(actor, input);
			expect(await loadTypeOf(plain.id)).toBe("external");

			const { id } = await createExercise(actor, {
				...input,
				loadType: "assisted",
			});
			expect(await loadTypeOf(id)).toBe("assisted");
			await updateExercise(actor, id, { name: "Machine Dip" });
			expect(await loadTypeOf(id)).toBe("assisted");
			await updateExercise(actor, id, { loadType: "external" });
			expect(await loadTypeOf(id)).toBe("external");
		},
	);

	it("enforces admin shared-scope and user ownership on update and delete", async () => {
		await seedExercise({
			id: "shared_1",
			name: "Shared Exercise",
			primaryMuscleIds: ["chest"],
		});
		await seedExercise({
			id: "custom_u1",
			name: "User 1 Custom",
			createdByUserId: "user_1",
			primaryMuscleIds: ["chest"],
		});

		await expect(
			updateExercise({ role: "admin" }, "custom_u1", { name: "Hacked" }),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "NOT_FOUND",
			message: "Exercise not found",
		});
		await expect(
			deleteExercise({ role: "admin" }, "custom_u1"),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "NOT_FOUND",
			message: "Exercise not found",
		});

		await expect(
			updateExercise({ role: "user", userId: "user_1" }, "shared_1", {
				name: "Hacked",
			}),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "FORBIDDEN",
			message: "You can only edit your own custom exercises",
		});
		await expect(
			updateExercise({ role: "user", userId: "user_2" }, "custom_u1", {
				name: "Hacked",
			}),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "FORBIDDEN",
			message: "You can only edit your own custom exercises",
		});
		await expect(
			deleteExercise({ role: "user", userId: "user_1" }, "shared_1"),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "FORBIDDEN",
			message: "You can only delete your own custom exercises",
		});
		await expect(
			deleteExercise({ role: "user", userId: "user_2" }, "custom_u1"),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "FORBIDDEN",
			message: "You can only delete your own custom exercises",
		});
		await expect(
			updateExercise({ role: "user", userId: "user_1" }, "missing", {
				name: "X",
			}),
		).rejects.toBeInstanceOf(ExerciseCatalogError);
		await expect(
			deleteExercise({ role: "user", userId: "user_1" }, "missing"),
		).rejects.toMatchObject({
			name: "ExerciseCatalogError",
			code: "NOT_FOUND",
		});

		await updateExercise(
			{ role: "user", userId: "user_1" },
			"custom_u1",
			{
				name: "User 1 Updated",
				level: "expert",
				force: "push",
				mechanic: "isolation",
				equipmentId: "dumbbell",
				categoryId: "cardio",
				primaryMuscleIds: ["shoulders"],
				secondaryMuscleIds: ["triceps"],
				instructions: ["Updated step"],
				imageUrls: ["/api/uploads/ignored.png"],
			},
			{ uploadsDir },
		);
		expect(
			await getExerciseDetail({ userId: "user_1" }, "custom_u1"),
		).toMatchObject({
			name: "User 1 Updated",
			level: "expert",
			force: "push",
			mechanic: "isolation",
			equipmentId: "dumbbell",
			categoryId: "cardio",
			primaryMuscleIds: ["shoulders"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Updated step"],
			imageUrls: [],
		});
	});

	it("bumps updatedAt even on relation-only updates, preserves omitted relations, and clears empty relation arrays", async () => {
		const oldDate = new Date("2025-01-01T00:00:00.000Z");
		await seedExercise({
			id: "shared_1",
			name: "Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Step 1"],
			imageUrls: ["/api/uploads/keep.png"],
			updatedAt: oldDate,
		});
		writeUpload("keep.png");

		await updateExercise(
			{ role: "admin" },
			"shared_1",
			{ instructions: ["New Step"] },
			{ uploadsDir },
		);

		const afterRelationOnly = await getExerciseDetail(
			{ userId: null },
			"shared_1",
		);
		assert(afterRelationOnly);
		// ISO timestamps sort in time order.
		expect(afterRelationOnly.updatedAt > oldDate.toISOString()).toBe(true);
		expect(afterRelationOnly).toMatchObject({
			name: "Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["New Step"],
			imageUrls: ["/api/uploads/keep.png"],
		});
		expect(existsSync(path.join(uploadsDir, "keep.png"))).toBe(true);

		await updateExercise(
			{ role: "admin" },
			"shared_1",
			{
				primaryMuscleIds: [],
				secondaryMuscleIds: [],
				instructions: [],
				imageUrls: [],
			},
			{ uploadsDir },
		);

		const afterClear = await getExerciseDetail({ userId: null }, "shared_1");
		expect(afterClear).toMatchObject({
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
		});
		expect(existsSync(path.join(uploadsDir, "keep.png"))).toBe(false);
	});

	it("saves no part of an exercise whose create fails partway", async () => {
		const { db } = database;

		await expect(
			createExercise(
				{ role: "admin" },
				{
					name: "Half saved",
					categoryId: "strength",
					primaryMuscleIds: ["nonexistent_muscle"],
				},
			),
		).rejects.toThrow("FOREIGN KEY constraint failed");

		expect(await db.select().from(schema.exercises)).toEqual([]);
	});

	it("keeps the exercise and its uploads unchanged when an update fails partway", async () => {
		writeUpload("safe-on-update-fail.png");
		await seedExercise({
			id: "ex_tx",
			name: "Original",
			primaryMuscleIds: ["chest"],
			imageUrls: ["/api/uploads/safe-on-update-fail.png"],
		});

		await expect(
			updateExercise(
				{ role: "admin" },
				"ex_tx",
				{
					name: "Should Roll Back",
					primaryMuscleIds: ["nonexistent_muscle"],
					imageUrls: [],
				},
				{ uploadsDir },
			),
		).rejects.toThrow("FOREIGN KEY constraint failed");

		expect(await getExerciseDetail({ userId: null }, "ex_tx")).toMatchObject({
			name: "Original",
			primaryMuscleIds: ["chest"],
			imageUrls: ["/api/uploads/safe-on-update-fail.png"],
		});
		expect(existsSync(path.join(uploadsDir, "safe-on-update-fail.png"))).toBe(
			true,
		);
	});

	it("keeps the exercise, its relations and uploads when a delete fails partway", async () => {
		const { sqlite } = database;
		writeUpload("safe-on-delete-fail.png");
		await seedExercise({
			id: "ex_tx",
			name: "Original",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Step 1"],
			imageUrls: ["/api/uploads/safe-on-delete-fail.png"],
		});
		// The exercise row is deleted last, after its relations.
		sqlite.exec(
			"create temp trigger fail_ex_delete before delete on exercises begin select raise(abort, 'delete blocked'); end",
		);

		try {
			await expect(
				deleteExercise({ role: "admin" }, "ex_tx", { uploadsDir }),
			).rejects.toThrow("delete blocked");
		} finally {
			sqlite.exec("drop trigger fail_ex_delete");
		}

		expect(await getExerciseDetail({ userId: null }, "ex_tx")).toMatchObject({
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Step 1"],
			imageUrls: ["/api/uploads/safe-on-delete-fail.png"],
		});
		expect(existsSync(path.join(uploadsDir, "safe-on-delete-fail.png"))).toBe(
			true,
		);
	});

	it("prunes newly orphaned uploads on both admin and custom exercise deletes while keeping shared files", async () => {
		const { db } = database;
		writeUpload("shared-file.png");
		writeUpload("admin-orphan.png");
		writeUpload("custom-orphan.png");

		await seedExercise({
			id: "shared_keeper",
			name: "Keeper",
			imageUrls: ["/api/uploads/shared-file.png"],
		});
		await seedExercise({
			id: "shared_victim",
			name: "Admin Victim",
			imageUrls: [
				"/api/uploads/admin-orphan.png",
				"/api/uploads/shared-file.png",
			],
		});
		await seedExercise({
			id: "custom_victim",
			name: "Custom Victim",
			createdByUserId: "user_1",
			imageUrls: [
				"/api/uploads/custom-orphan.png",
				"/api/uploads/shared-file.png",
			],
		});

		await deleteExercise({ role: "admin" }, "shared_victim", { uploadsDir });
		expect(existsSync(path.join(uploadsDir, "admin-orphan.png"))).toBe(false);
		expect(existsSync(path.join(uploadsDir, "shared-file.png"))).toBe(true);

		await deleteExercise({ role: "user", userId: "user_1" }, "custom_victim", {
			uploadsDir,
		});
		expect(existsSync(path.join(uploadsDir, "custom-orphan.png"))).toBe(false);
		expect(existsSync(path.join(uploadsDir, "shared-file.png"))).toBe(true);
		expect(
			await db
				.select({ id: schema.exercises.id })
				.from(schema.exercises)
				.where(eq(schema.exercises.id, "shared_keeper")),
		).toEqual([{ id: "shared_keeper" }]);
	});
});
