import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import {
	addPlan,
	addRoutine,
	addRoutineDay,
	type SeedPlanGroup,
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
	createRoutineDaySchema,
	routineDaysListQuerySchema,
	serializeNestedRoutineDay,
	serializeRoutineDay,
	serializeRoutineDayDetail,
	updateRoutineDaySchema,
} from "./routine-day";

describe("routine day serializers", () => {
	const CREATED = new Date("2026-04-12T09:59:00.000Z");
	const UPDATED = new Date("2026-04-12T11:01:00.000Z");
	const TIMESTAMPS = {
		createdAt: "2026-04-12T09:59:00.000Z",
		updatedAt: "2026-04-12T11:01:00.000Z",
	};

	function database() {
		if (!fixture.database) {
			throw new Error("test database was not created");
		}
		return fixture.database;
	}

	beforeAll(async () => {
		const { db } = database();
		await seedReferenceData(db);
		await addRoutine(db, { id: "split", userId: "user_1", name: "Split" });
	});
	afterAll(() => database().close());

	/** A routine day saved to, and read back from, the database. */
	async function savedDay({
		id,
		weekdays,
		groups = [],
	}: {
		id: string;
		weekdays?: number[];
		/** Saved in the given sequence. */
		groups?: SeedPlanGroup[];
	}) {
		const { db } = database();
		await addRoutineDay(db, {
			id,
			userId: "user_1",
			routineId: "split",
			description: "Push",
			weekdays,
		});
		await addPlan(db, { userId: "user_1", routineDayId: id }, groups);
		for (const table of [schema.routines, schema.routineDays]) {
			await db.update(table).set({ createdAt: CREATED, updatedAt: UPDATED });
		}
		const row = await db.query.routineDays.findFirst({
			where: eq(schema.routineDays.id, id),
			with: { routine: true, weekdays: true },
		});
		if (!row) {
			throw new Error("routine day was not saved");
		}
		return {
			...row,
			setGroups: await getSetGroupsWithSets(
				eq(schema.workoutSetGroups.routineDayId, id),
			),
		};
	}

	const SPLIT = {
		id: "split",
		userId: "user_1",
		name: "Split",
		description: null,
		...TIMESTAMPS,
	};

	it("returns every field of a day and its routine with ISO timestamps", async () => {
		const day = await savedDay({ id: "full", weekdays: [1, 3, 5] });

		expect(serializeRoutineDay(day)).toStrictEqual({
			id: "full",
			routineId: "split",
			userId: "user_1",
			description: "Push",
			...TIMESTAMPS,
			weekdays: [1, 3, 5],
			routine: SPLIT,
		});
	});

	it("returns no weekdays for an unscheduled day", async () => {
		const day = await savedDay({ id: "unscheduled" });

		expect(serializeRoutineDay(day).weekdays).toEqual([]);
	});

	it("leaves the routine out of a day nested in its routine", async () => {
		const day = await savedDay({ id: "nested", weekdays: [2] });

		expect(serializeNestedRoutineDay(day)).toStrictEqual({
			id: "nested",
			routineId: "split",
			userId: "user_1",
			description: "Push",
			...TIMESTAMPS,
			weekdays: [2],
		});
	});

	it("leaves out columns the contract does not list", async () => {
		const day = await savedDay({ id: "extra" });
		const withExtras = {
			...day,
			secret: "day",
			routine: { ...day.routine, secret: "routine" },
		};

		const serialized = serializeRoutineDay(withExtras);

		expect(serialized).not.toHaveProperty("secret");
		expect(serialized).not.toHaveProperty("setGroups");
		expect(serialized.routine).not.toHaveProperty("secret");
	});

	it("returns an empty plan for a day without sets", async () => {
		const day = await savedDay({ id: "empty", weekdays: [4] });

		expect(serializeRoutineDayDetail(day)).toStrictEqual({
			id: "empty",
			routineId: "split",
			userId: "user_1",
			description: "Push",
			...TIMESTAMPS,
			weekdays: [4],
			routine: SPLIT,
			setGroups: [],
		});
	});

	it("lists set groups and their sets in order, serialized", async () => {
		const day = await savedDay({
			id: "planned",
			groups: [
				{ order: 1, sets: [{ exerciseId: "ex_1", order: 0 }] },
				{
					order: 0,
					sets: [
						{ exerciseId: "ex_2", order: 1 },
						{ exerciseId: "ex_1", order: 0 },
					],
				},
			],
		});

		expect(serializeRoutineDayDetail(day).setGroups).toMatchObject([
			{
				id: "planned_group_0",
				routineDayId: "planned",
				createdAt: expect.any(String),
				sets: [
					{ id: "planned_group_0_set_0", createdAt: expect.any(String) },
					{ id: "planned_group_0_set_1" },
				],
			},
			{ id: "planned_group_1", sets: [{ id: "planned_group_1_set_0" }] },
		]);
	});
});

describe("routineDaysListQuerySchema", () => {
	it("parses a page size and defaults to no search", () => {
		expect(routineDaysListQuerySchema.parse({ limit: "12" })).toEqual({
			search: "",
			limit: 12,
		});
	});
});

describe("routine day schemas", () => {
	it("accepts valid routine day payloads", () => {
		expect(
			createRoutineDaySchema.safeParse({
				routineId: "routine_123",
				description: "Upper body focus",
				weekdays: [1, 3, 5],
			}).success,
		).toBe(true);
	});

	it("rejects invalid weekdays", () => {
		expect(
			createRoutineDaySchema.safeParse({
				routineId: "routine_123",
				description: "Upper body focus",
				weekdays: [7],
			}).success,
		).toBe(false);
	});

	it("rejects empty routine day updates", () => {
		expect(updateRoutineDaySchema.safeParse({}).success).toBe(false);
	});
});
