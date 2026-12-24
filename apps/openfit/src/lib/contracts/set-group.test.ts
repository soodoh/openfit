import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import {
	addPlan,
	addRoutineDay,
	addSession,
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

import { getSetGroupsWithSets } from "@/lib/data-loaders";
import {
	bulkEditSetGroupSchema,
	createSetGroupSchema,
	reorderSetGroupsSchema,
	replaceExerciseSchema,
	serializeSetGroup,
	updateSetGroupSchema,
} from "./set-group";

describe("serializeSetGroup", () => {
	const CREATED = new Date("2026-04-12T10:00:00.000Z");
	const UPDATED = new Date("2026-04-12T11:00:00.000Z");

	function database() {
		if (!fixture.database) {
			throw new Error("test database was not created");
		}
		return fixture.database;
	}

	beforeAll(async () => {
		const { db } = database();
		await seedReferenceData(db);
		await addSession(db, {
			id: "session",
			userId: "user_1",
			startTime: CREATED,
			groups: [],
		});
		await addRoutineDay(db, { id: "day", userId: "user_1" });
		// Saved out of order.
		await addPlan(db, { userId: "user_1", sessionId: "session" }, [
			{ order: 1, sets: [{ exerciseId: "ex_1", order: 0 }] },
			{
				order: 0,
				type: "SUPERSET",
				comment: "No rest",
				sets: [
					{ exerciseId: "ex_2", order: 1 },
					{ exerciseId: "ex_1", order: 0 },
				],
			},
		]);
		await addPlan(db, { userId: "user_1", routineDayId: "day" }, [
			{ order: 0, sets: [{ exerciseId: "ex_1", order: 0 }] },
		]);
		await db
			.update(schema.workoutSetGroups)
			.set({ createdAt: CREATED, updatedAt: UPDATED });
	});
	afterAll(() => database().close());

	it("lists a session's set groups and their sets in order, with ISO timestamps", async () => {
		const groups = await getSetGroupsWithSets(
			eq(schema.workoutSetGroups.sessionId, "session"),
		);

		expect(groups.map(serializeSetGroup)).toStrictEqual([
			{
				id: "session_group_0",
				userId: "user_1",
				routineDayId: null,
				sessionId: "session",
				type: "SUPERSET",
				order: 0,
				comment: "No rest",
				createdAt: "2026-04-12T10:00:00.000Z",
				updatedAt: "2026-04-12T11:00:00.000Z",
				sets: [
					expect.objectContaining({
						id: "session_group_0_set_0",
						exercise: expect.objectContaining({ id: "ex_1" }),
					}),
					expect.objectContaining({
						id: "session_group_0_set_1",
						exercise: expect.objectContaining({ id: "ex_2" }),
					}),
				],
			},
			expect.objectContaining({ id: "session_group_1", order: 1 }),
		]);
	});

	it("keeps a routine day's missing session and comment null", async () => {
		const groups = await getSetGroupsWithSets(
			eq(schema.workoutSetGroups.routineDayId, "day"),
		);

		expect(groups.map(serializeSetGroup)).toMatchObject([
			{ routineDayId: "day", sessionId: null, comment: null, type: "NORMAL" },
		]);
	});
});

describe("createSetGroupSchema", () => {
	it("requires either sessionId or routineDayId", () => {
		expect(
			createSetGroupSchema.safeParse({
				exerciseId: "exercise_123",
			}).success,
		).toBe(false);
	});

	it("rejects a set group for both a session and a routine day", () => {
		expect(
			createSetGroupSchema.safeParse({
				sessionId: "session_123",
				routineDayId: "routine_day_123",
				exerciseId: "exercise_123",
			}).success,
		).toBe(false);
	});

	it("accepts routine-day-backed set groups", () => {
		expect(
			createSetGroupSchema.parse({
				routineDayId: "routine_day_123",
				exerciseId: "exercise_123",
				type: " SUPERSET ",
			}),
		).toEqual({
			routineDayId: "routine_day_123",
			exerciseId: "exercise_123",
			type: "SUPERSET",
		});
	});

	it("rejects invalid set counts", () => {
		expect(
			createSetGroupSchema.safeParse({
				sessionId: "session_123",
				exerciseId: "exercise_123",
				numSets: 0,
			}).success,
		).toBe(false);
	});
});

describe("updateSetGroupSchema", () => {
	it("rejects unknown set group types", () => {
		expect(updateSetGroupSchema.safeParse({ type: "DROPSET" }).success).toBe(
			false,
		);
	});

	it("accepts valid group updates", () => {
		expect(
			updateSetGroupSchema.safeParse({
				type: "SUPERSET",
				comment: "Pair these exercises together",
			}).success,
		).toBe(true);
	});

	it("rejects empty payloads", () => {
		expect(updateSetGroupSchema.safeParse({}).success).toBe(false);
	});

	it("accepts normal group updates", () => {
		expect(
			updateSetGroupSchema.parse({
				type: " NORMAL ",
			}),
		).toEqual({
			type: "NORMAL",
		});
	});
});

describe("bulkEditSetGroupSchema", () => {
	it("accepts at least one numeric bulk-edit field", () => {
		expect(
			bulkEditSetGroupSchema.parse({
				reps: 8,
			}),
		).toEqual({
			reps: 8,
		});
	});

	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			bulkEditSetGroupSchema.parse({
				weight: 62.5,
			}),
		).toEqual({
			weight: 62.5,
		});
		expect(bulkEditSetGroupSchema.safeParse({ weight: -2.5 }).success).toBe(
			false,
		);
		expect(
			bulkEditSetGroupSchema.safeParse({ weight: Number.POSITIVE_INFINITY })
				.success,
		).toBe(false);
	});

	it("accepts valid nullable rpe values and rejects out-of-range rpe", () => {
		expect(bulkEditSetGroupSchema.parse({ rpe: 8.5 })).toEqual({ rpe: 8.5 });
		expect(bulkEditSetGroupSchema.parse({ rpe: null })).toEqual({ rpe: null });
		expect(bulkEditSetGroupSchema.safeParse({ rpe: 0.5 }).success).toBe(false);
		expect(bulkEditSetGroupSchema.safeParse({ rpe: 10.5 }).success).toBe(false);
	});
});

describe("replaceExerciseSchema", () => {
	it("requires an exercise id", () => {
		expect(replaceExerciseSchema.safeParse({}).success).toBe(false);
	});
});

describe("reorderSetGroupsSchema", () => {
	it("requires at least one set group id", () => {
		expect(reorderSetGroupsSchema.safeParse({ setGroupIds: [] }).success).toBe(
			false,
		);
	});

	it("accepts non-empty set group ordering", () => {
		expect(
			reorderSetGroupsSchema.parse({
				setGroupIds: ["group_1", "group_2"],
			}),
		).toEqual({
			setGroupIds: ["group_1", "group_2"],
		});
	});
});
