import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addExercise,
	type SeedExercise,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import {
	createCustomExerciseSchema,
	createSharedExerciseSchema,
	serializeAdminExercise,
	serializeExerciseDetail,
	serializeExerciseSummary,
	updateCustomExerciseSchema,
	updateSharedExerciseSchema,
} from "./exercise";

describe("exercise serializers", () => {
	const TIMESTAMPS = {
		createdAt: "2026-04-12T09:59:00.000Z",
		updatedAt: "2026-04-12T11:01:00.000Z",
	};
	const FULL_FIELDS = {
		id: "full",
		name: "Assisted Dip",
		equipmentId: "Machine",
		force: "push",
		level: "expert",
		mechanic: "compound",
		loadType: "assisted",
		categoryId: "strength",
	};
	const NO_LINKS = {
		unassistedVersion: null,
		assistedVersions: [],
		storedUnassistedVersion: null,
	};
	const BARE_FIELDS = {
		id: "bare",
		name: "Plank",
		equipmentId: null,
		force: null,
		level: "beginner",
		mechanic: null,
		loadType: "external",
		categoryId: "strength",
	};

	/** Exercises saved to, and read back from, the database with their relations. */
	let full: Awaited<ReturnType<typeof savedExercise>>;
	let bare: Awaited<ReturnType<typeof savedExercise>>;

	beforeAll(async () => {
		await seedReferenceData(database.db);
		full = await savedExercise(
			{
				id: "full",
				name: "Assisted Dip",
				createdByUserId: "user_1",
				level: "expert",
				force: "push",
				mechanic: "compound",
				loadType: "assisted",
				archivedAt: new Date("2026-04-13T08:00:00.000Z"),
				equipment: "Machine",
				primaryMuscles: ["Chest", "Triceps"],
				secondaryMuscles: ["Shoulders"],
				instructions: ["Kneel on the pad", "Press up"],
			},
			["/api/uploads/dip-1.png", "/api/uploads/dip-2.png"],
		);
		bare = await savedExercise({ id: "bare", name: "Plank" });
	});
	afterAll(() => database.close());

	async function savedExercise(
		exercise: SeedExercise,
		imagePaths: string[] = [],
	) {
		const { db } = database;
		await addExercise(db, exercise);
		await db
			.update(schema.exercises)
			.set({
				createdAt: new Date(TIMESTAMPS.createdAt),
				updatedAt: new Date(TIMESTAMPS.updatedAt),
			})
			.where(eq(schema.exercises.id, exercise.id));
		for (const [order, path] of imagePaths.entries()) {
			await db.insert(schema.exerciseImages).values({
				id: `${exercise.id}_image_${order}`,
				exerciseId: exercise.id,
				path,
				order,
			});
		}
		const row = await db.query.exercises.findFirst({
			where: eq(schema.exercises.id, exercise.id),
			with: {
				equipment: true,
				category: true,
				primaryMuscles: { with: { muscleGroup: true } },
				secondaryMuscles: { with: { muscleGroup: true } },
				instructions: { orderBy: asc(schema.exerciseInstructions.order) },
				images: { orderBy: asc(schema.exerciseImages.order) },
			},
		});
		if (!row) {
			throw new Error("exercise was not saved");
		}
		const imageUrls = row.images.map(({ path }) => path);
		return {
			...row,
			imageUrls,
			imageUrl: imageUrls[0],
			...NO_LINKS,
		};
	}

	it("returns a summary with the exercise's own fields, primary muscles and image", () => {
		expect(serializeExerciseSummary(full)).toStrictEqual({
			...FULL_FIELDS,
			createdByUserId: "user_1",
			archivedAt: "2026-04-13T08:00:00.000Z",
			...TIMESTAMPS,
			builtIn: false,
			primaryMuscleIds: ["Chest", "Triceps"],
			imageUrl: "/api/uploads/dip-1.png",
		});
		expect(serializeExerciseSummary(bare)).toStrictEqual({
			...BARE_FIELDS,
			createdByUserId: null,
			archivedAt: null,
			...TIMESTAMPS,
			builtIn: false,
			primaryMuscleIds: [],
			imageUrl: null,
		});
	});

	it("returns a detail with every muscle, instruction and image", () => {
		expect(serializeExerciseDetail(full)).toStrictEqual({
			...FULL_FIELDS,
			createdByUserId: "user_1",
			archivedAt: "2026-04-13T08:00:00.000Z",
			...TIMESTAMPS,
			builtIn: false,
			primaryMuscleIds: ["Chest", "Triceps"],
			secondaryMuscleIds: ["Shoulders"],
			instructions: ["Kneel on the pad", "Press up"],
			imageUrls: ["/api/uploads/dip-1.png", "/api/uploads/dip-2.png"],
			imageUrl: "/api/uploads/dip-1.png",
			...NO_LINKS,
		});
		expect(serializeExerciseDetail(bare)).toStrictEqual({
			...BARE_FIELDS,
			createdByUserId: null,
			archivedAt: null,
			...TIMESTAMPS,
			builtIn: false,
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
			imageUrl: null,
			...NO_LINKS,
		});
	});

	it("returns only the id, name and archived state of a linked exercise", () => {
		const link = { id: "full", name: "Assisted Dip", archived: true };

		const detail = serializeExerciseDetail({
			...bare,
			unassistedVersion: full,
			assistedVersions: [full],
			storedUnassistedVersion: full,
		});
		expect(detail).toMatchObject({
			unassistedVersion: link,
			assistedVersions: [link],
			storedUnassistedVersion: link,
		});
		expect(detail.unassistedVersion).toStrictEqual(link);
		expect(
			serializeAdminExercise({ ...bare, storedUnassistedVersion: full })
				.storedUnassistedVersion,
		).toStrictEqual(link);
	});

	it("leaves the id of the stored link out of every response's own fields", () => {
		for (const serialize of [
			serializeExerciseSummary,
			serializeExerciseDetail,
			serializeAdminExercise,
		]) {
			expect(serialize(full)).not.toHaveProperty("unassistedVersionId");
		}
	});

	it("returns an admin exercise with named relations and why it is hidden", () => {
		expect(serializeAdminExercise(full)).toStrictEqual({
			...FULL_FIELDS,
			primaryMuscleIds: ["Chest", "Triceps"],
			secondaryMuscleIds: ["Shoulders"],
			instructions: ["Kneel on the pad", "Press up"],
			imageUrls: ["/api/uploads/dip-1.png", "/api/uploads/dip-2.png"],
			builtIn: false,
			removed: true,
			retired: false,
			equipment: { id: "Machine", name: "Machine" },
			category: { id: "strength", name: "Strength" },
			primaryMuscles: [
				{ id: "Chest", name: "Chest" },
				{ id: "Triceps", name: "Triceps" },
			],
			secondaryMuscles: [{ id: "Shoulders", name: "Shoulders" }],
			storedUnassistedVersion: null,
		});
		expect(serializeAdminExercise(bare)).toStrictEqual({
			...BARE_FIELDS,
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
			builtIn: false,
			removed: false,
			retired: false,
			equipment: null,
			category: { id: "strength", name: "Strength" },
			primaryMuscles: [],
			secondaryMuscles: [],
			storedUnassistedVersion: null,
		});
	});

	it("counts a built-in exercise the catalog retired as archived", () => {
		const retired = {
			...bare,
			catalogKey: "plank",
			retiredAt: new Date("2026-04-14T08:00:00.000Z"),
		};

		expect(serializeAdminExercise(retired)).toMatchObject({
			builtIn: true,
			removed: false,
			retired: true,
		});
		expect(
			serializeExerciseSummary({ ...retired, imageUrl: null }),
		).toMatchObject({ builtIn: true, archivedAt: "2026-04-14T08:00:00.000Z" });
	});

	it("leaves out columns the contract does not list", () => {
		const withExtra = { ...full, secret: "exercise" };

		for (const serialize of [
			serializeExerciseSummary,
			serializeExerciseDetail,
			serializeAdminExercise,
		]) {
			expect(serialize(withExtra)).not.toHaveProperty("secret");
		}
	});
});

describe("exercise schemas", () => {
	const createSchemas = [
		["custom", createCustomExerciseSchema],
		["shared", createSharedExerciseSchema],
	] as const;
	const updateSchemas = [
		["custom", updateCustomExerciseSchema],
		["shared", updateSharedExerciseSchema],
	] as const;
	const required = {
		name: "Bench Press",
		level: "beginner",
		categoryId: "category_123",
		primaryMuscleIds: ["chest"],
	};
	const full = {
		...required,
		equipmentId: "barbell",
		force: "push",
		mechanic: "compound",
		loadType: "external",
		unassistedVersionId: "dip",
		secondaryMuscleIds: ["triceps"],
		instructions: ["Lie on the bench", "Press the barbell upward"],
	};
	const imageUrls = ["/api/uploads/bench.webp"];

	/** The path of each issue `body` is rejected for. */
	function issuePaths(
		schema: (typeof createSchemas | typeof updateSchemas)[number][1],
		body: unknown,
	) {
		return schema.safeParse(body).error?.issues.map(({ path }) => path);
	}

	it.each([...createSchemas, ...updateSchemas])(
		"accepts every field of a %s exercise",
		(_, schema) => {
			expect(schema.parse(full)).toEqual(full);
		},
	);

	it("accepts images for a shared exercise and drops them from a custom one", () => {
		const body = { ...full, imageUrls };

		expect(createSharedExerciseSchema.parse(body)).toEqual(body);
		expect(updateSharedExerciseSchema.parse({ imageUrls })).toEqual({
			imageUrls,
		});
		expect(createCustomExerciseSchema.parse(body)).toEqual(full);
		expect(
			updateCustomExerciseSchema.parse({ name: "Dip", imageUrls }),
		).toEqual({ name: "Dip" });
		expect(updateCustomExerciseSchema.safeParse({ imageUrls }).success).toBe(
			false,
		);
	});

	it("requires a level and primary muscles for a custom exercise only", () => {
		expect(issuePaths(createCustomExerciseSchema, {})).toEqual([
			["name"],
			["level"],
			["categoryId"],
			["primaryMuscleIds"],
		]);
		expect(issuePaths(createSharedExerciseSchema, {})).toEqual([
			["name"],
			["categoryId"],
		]);
		expect(createCustomExerciseSchema.parse(required)).toEqual(required);
		const { name, categoryId } = required;
		expect(createSharedExerciseSchema.parse({ name, categoryId })).toEqual({
			name,
			categoryId,
		});
	});

	it("allows an empty list of primary muscles for a shared exercise only", () => {
		const primaryMuscleIds: string[] = [];
		for (const schema of [
			createCustomExerciseSchema,
			updateCustomExerciseSchema,
		]) {
			expect(issuePaths(schema, { ...full, primaryMuscleIds })).toEqual([
				["primaryMuscleIds"],
			]);
		}
		for (const schema of [
			createSharedExerciseSchema,
			updateSharedExerciseSchema,
		]) {
			expect(schema.parse({ ...full, primaryMuscleIds })).toEqual({
				...full,
				primaryMuscleIds,
			});
		}
	});

	it.each([...createSchemas, ...updateSchemas])(
		"trims and accepts only the known enum values of a %s exercise",
		(_, schema) => {
			for (const [field, values] of Object.entries({
				force: ["push", "pull", "static"],
				level: ["beginner", "intermediate", "expert"],
				mechanic: ["compound", "isolation"],
				loadType: ["external", "assisted", "bodyweight"],
			})) {
				for (const value of values) {
					expect(schema.parse({ ...full, [field]: ` ${value} ` })).toEqual({
						...full,
						[field]: value,
					});
				}
				for (const value of ["elite", "", 1]) {
					expect(issuePaths(schema, { ...full, [field]: value })).toEqual([
						[field],
					]);
				}
			}
		},
	);

	it.each([...createSchemas, ...updateSchemas])(
		"clears only the equipment, force, mechanic and unassisted version of a %s exercise with null",
		(_, schema) => {
			const cleared = {
				equipmentId: null,
				force: null,
				mechanic: null,
				unassistedVersionId: null,
			};
			expect(schema.parse({ ...full, ...cleared })).toEqual({
				...full,
				...cleared,
			});
			const others = Object.keys(full).filter((field) => !(field in cleared));
			expect(
				issuePaths(
					schema,
					Object.fromEntries(others.map((field) => [field, null])),
				),
			).toHaveLength(others.length);
		},
	);

	it.each(updateSchemas)(
		"accepts any single field, but no empty update, of a %s exercise",
		(_, schema) => {
			for (const [field, value] of Object.entries(full)) {
				expect(schema.parse({ [field]: value })).toEqual({ [field]: value });
			}
			for (const body of [{}, { unknown: "field" }]) {
				expect(schema.safeParse(body).error?.issues).toEqual([
					expect.objectContaining({
						path: [],
						message: "At least one field must be provided",
					}),
				]);
			}
		},
	);
});
