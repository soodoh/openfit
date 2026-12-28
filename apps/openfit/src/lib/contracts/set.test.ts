import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addPlan,
	addSession,
	type SeedSet,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import { getSetGroupsWithSets } from "@/lib/data-loaders";
import {
	createSetSchema,
	reorderSetsSchema,
	restoreSetSchema,
	serializeSet,
	updateSetSchema,
} from "./set";

describe("serializeSet", () => {
	const CREATED = new Date("2026-04-12T10:00:00.000Z");
	const UPDATED = new Date("2026-04-12T11:00:00.000Z");

	beforeAll(async () => {
		const { db } = database;
		await seedReferenceData(db);
		await addExercise(db, {
			id: "archived",
			name: "Cable fly",
			createdByUserId: "user_1",
			force: "push",
			level: "expert",
			mechanic: "isolation",
			loadType: "assisted",
			equipment: "Cable",
			archivedAt: UPDATED,
		});
		await addExercise(db, {
			id: "theirs",
			name: "Their fly",
			createdByUserId: "user_2",
		});
		await db.insert(schema.exerciseImages).values([
			{ id: "2", exerciseId: "archived", path: "second.webp", order: 1 },
			{ id: "1", exerciseId: "archived", path: "first.webp", order: 0 },
		]);
		await db
			.update(schema.exercises)
			.set({ createdAt: CREATED, updatedAt: UPDATED });
		await db.update(schema.repetitionUnits).set({ createdAt: CREATED });
		await db.update(schema.weightUnits).set({ createdAt: CREATED });
		// No response may send these.
		await db
			.update(schema.exercises)
			.set({ catalogKey: "cable-fly", retiredAt: UPDATED })
			.where(eq(schema.exercises.id, "archived"));
		await db
			.update(schema.repetitionUnits)
			.set({ catalogKey: "repetitions" })
			.where(eq(schema.repetitionUnits.id, "Repetitions"));
		await db
			.update(schema.weightUnits)
			.set({ catalogKey: "kg" })
			.where(eq(schema.weightUnits.id, "kg"));
	});
	afterAll(() => database.close());

	/** A set of `user_1` saved to, and loaded back from, the database. */
	async function serialized(sessionId: string, set: Omit<SeedSet, "order">) {
		const { db } = database;
		await addSession(db, {
			id: sessionId,
			userId: "user_1",
			startTime: CREATED,
			groups: [],
		});
		await addPlan(db, { userId: "user_1", sessionId }, [
			{ order: 0, sets: [{ ...set, order: 0 }] },
		]);
		await db
			.update(schema.workoutSets)
			.set({ createdAt: CREATED, updatedAt: UPDATED });
		const [group] = await getSetGroupsWithSets(
			eq(schema.workoutSetGroups.sessionId, sessionId),
		);
		return group.sets.map(serializeSet)[0];
	}

	it("lists a set's fields with its exercise and units, and ISO timestamps", async () => {
		await expect(
			serialized("full", {
				exerciseId: "archived",
				type: "DROPSET",
				reps: 12,
				weight: 22.5,
				restTime: 90,
				rpe: 8.5,
			}),
		).resolves.toStrictEqual({
			id: "full_group_0_set_0",
			userId: "user_1",
			setGroupId: "full_group_0",
			exerciseId: "archived",
			type: "DROPSET",
			order: 0,
			reps: 12,
			repetitionUnitId: "Repetitions",
			weight: 22.5,
			weightUnitId: "kg",
			restTime: 90,
			rpe: 8.5,
			completed: true,
			createdAt: "2026-04-12T10:00:00.000Z",
			updatedAt: "2026-04-12T11:00:00.000Z",
			exercise: {
				id: "archived",
				name: "Cable fly",
				equipmentId: "Cable",
				force: "push",
				level: "expert",
				mechanic: "isolation",
				loadType: "assisted",
				categoryId: "strength",
				createdByUserId: "user_1",
				archivedAt: "2026-04-12T11:00:00.000Z",
				createdAt: "2026-04-12T10:00:00.000Z",
				updatedAt: "2026-04-12T11:00:00.000Z",
				builtIn: true,
				imageUrl: "first.webp",
			},
			repetitionUnit: {
				id: "Repetitions",
				name: "Repetitions",
				createdAt: "2026-04-12T10:00:00.000Z",
			},
			weightUnit: {
				id: "kg",
				name: "kg",
				createdAt: "2026-04-12T10:00:00.000Z",
			},
		});
	});

	it("keeps a missing RPE, image and archive time null", async () => {
		await expect(
			serialized("plain", { exerciseId: "ex_1" }),
		).resolves.toMatchObject({
			rpe: null,
			exercise: { id: "ex_1", archivedAt: null, imageUrl: null },
		});
	});

	it("keeps a hidden exercise null", async () => {
		await expect(
			serialized("hidden", { exerciseId: "theirs" }),
		).resolves.toMatchObject({ exerciseId: "theirs", exercise: null });
	});
});

describe("createSetSchema", () => {
	it("accepts valid set payloads", () => {
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: "WARMUP",
				reps: 10,
				weight: 135,
				restTime: 90,
			}).success,
		).toBe(true);
	});

	it("rejects negative reps", () => {
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				reps: -1,
			}).success,
		).toBe(false);
	});

	it("trims set types before validation", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: " WARMUP ",
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			type: "WARMUP",
		});
	});

	it("accepts alternate set types", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: " FAILURE ",
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			type: "FAILURE",
		});
	});

	it.each(["SUPERSET", "warmup", "", null, 1])(
		"rejects the unknown set type %o",
		(type) => {
			expect(
				createSetSchema.safeParse({
					setGroupId: "set_group_123",
					exerciseId: "exercise_123",
					type,
				}).success,
			).toBe(false);
		},
	);

	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: 12.5,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			weight: 12.5,
		});
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: -1.5,
			}).success,
		).toBe(false);
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: Number.POSITIVE_INFINITY,
			}).success,
		).toBe(false);
	});

	it("accepts valid nullable rpe values and rejects out-of-range rpe", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 9,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			rpe: 9,
		});
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: null,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			rpe: null,
		});
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 0,
			}).success,
		).toBe(false);
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 11,
			}).success,
		).toBe(false);
	});
});

describe("updateSetSchema", () => {
	it("accepts valid set updates", () => {
		expect(
			updateSetSchema.safeParse({
				type: "DROPSET",
				completed: true,
			}).success,
		).toBe(true);
	});

	it("accepts valid nullable rpe updates and rejects out-of-range rpe", () => {
		expect(updateSetSchema.parse({ rpe: 7.5 })).toEqual({ rpe: 7.5 });
		expect(updateSetSchema.parse({ rpe: null })).toEqual({ rpe: null });
		expect(updateSetSchema.safeParse({ rpe: 0.5 }).success).toBe(false);
		expect(updateSetSchema.safeParse({ rpe: 10.5 }).success).toBe(false);
	});

	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			updateSetSchema.parse({
				weight: 62.5,
			}),
		).toEqual({
			weight: 62.5,
		});
		expect(updateSetSchema.safeParse({ weight: -0.5 }).success).toBe(false);
		expect(
			updateSetSchema.safeParse({ weight: Number.POSITIVE_INFINITY }).success,
		).toBe(false);
	});

	it("rejects empty set updates", () => {
		expect(updateSetSchema.safeParse({}).success).toBe(false);
	});

	it("accepts false completion flags", () => {
		expect(
			updateSetSchema.parse({
				completed: false,
			}),
		).toEqual({
			completed: false,
		});
	});
});

describe("restoreSetSchema", () => {
	const payload = {
		owner: { type: "session", id: "session_123" },
		setGroup: {
			id: "set_group_123",
			type: "SUPERSET",
			comment: null,
			position: 0,
		},
		set: {
			id: "set_123",
			exerciseId: "exercise_123",
			type: "WARMUP",
			reps: 10,
			repetitionUnitId: "reps",
			weight: 135,
			weightUnitId: "lb",
			restTime: 90,
			rpe: null,
			completed: true,
			position: 1,
		},
	};

	it("accepts a set as it was before the delete", () => {
		expect(restoreSetSchema.parse(payload)).toEqual(payload);
	});

	it.each(Object.keys(payload.set))("requires the set's %s", (field) => {
		expect(
			restoreSetSchema.safeParse({
				...payload,
				set: { ...payload.set, [field]: undefined },
			}).success,
		).toBe(false);
	});
});

describe("reorderSetsSchema", () => {
	it("requires a parent set group id when reordering sets", () => {
		expect(reorderSetsSchema.safeParse({ setIds: ["set_123"] }).success).toBe(
			false,
		);
	});

	it("accepts set reordering with a parent set group", () => {
		expect(
			reorderSetsSchema.parse({
				setGroupId: "group_1",
				setIds: ["set_1", "set_2"],
			}),
		).toEqual({
			setGroupId: "group_1",
			setIds: ["set_1", "set_2"],
		});
	});
});
