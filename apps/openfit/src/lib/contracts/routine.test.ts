import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addRoutine,
	addRoutineDay,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import { getRoutineDaysWithWeekdays } from "@/lib/data-loaders";
import {
	createRoutineSchema,
	routinesListQuerySchema,
	serializeRoutine,
	updateRoutineSchema,
} from "./routine";

describe("serializeRoutine", () => {
	const CREATED = new Date("2026-04-12T09:59:00.000Z");
	const UPDATED = new Date("2026-04-12T11:01:00.000Z");
	const TIMESTAMPS = {
		createdAt: "2026-04-12T09:59:00.000Z",
		updatedAt: "2026-04-12T11:01:00.000Z",
	};

	beforeAll(() => seedReferenceData(database.db));
	afterAll(() => database.close());

	/** A routine saved to, and read back from, the database with its days. */
	async function savedRoutine({
		id,
		description,
		days = [],
	}: {
		id: string;
		description?: string;
		days?: { id: string; description: string; weekdays?: number[] }[];
	}) {
		const { db } = database;
		await addRoutine(db, {
			id,
			userId: "user_1",
			name: "Split",
			description,
		});
		for (const day of days) {
			await addRoutineDay(db, { ...day, userId: "user_1", routineId: id });
		}
		for (const table of [schema.routines, schema.routineDays]) {
			await db.update(table).set({ createdAt: CREATED, updatedAt: UPDATED });
		}
		const row = await db.query.routines.findFirst({
			where: eq(schema.routines.id, id),
		});
		if (!row) {
			throw new Error("routine was not saved");
		}
		return { ...row, routineDays: await getRoutineDaysWithWeekdays(id) };
	}

	it("returns every field of a routine and its days, as loaded, with ISO timestamps", async () => {
		const routine = await savedRoutine({
			id: "full",
			description: "Four days a week",
			days: [
				{ id: "push", description: "Push", weekdays: [1, 4] },
				{ id: "pull", description: "Pull" },
			],
		});

		expect(serializeRoutine(routine)).toStrictEqual({
			id: "full",
			userId: "user_1",
			name: "Split",
			description: "Four days a week",
			...TIMESTAMPS,
			routineDays: [
				{
					id: "push",
					routineId: "full",
					userId: "user_1",
					description: "Push",
					...TIMESTAMPS,
					weekdays: [1, 4],
				},
				{
					id: "pull",
					routineId: "full",
					userId: "user_1",
					description: "Pull",
					...TIMESTAMPS,
					weekdays: [],
				},
			],
		});
	});

	it("returns null and no days for a routine without a description or days", async () => {
		const routine = await savedRoutine({ id: "bare" });

		expect(serializeRoutine(routine)).toStrictEqual({
			id: "bare",
			userId: "user_1",
			name: "Split",
			description: null,
			...TIMESTAMPS,
			routineDays: [],
		});
	});

	it("leaves out columns the contract does not list", async () => {
		const routine = await savedRoutine({
			id: "extra",
			days: [{ id: "extra_day", description: "Push" }],
		});
		const withExtras = {
			...routine,
			secret: "routine",
			routineDays: routine.routineDays.map((day) => ({
				...day,
				secret: "day",
			})),
		};

		const serialized = serializeRoutine(withExtras);

		expect(serialized).not.toHaveProperty("secret");
		expect(serialized.routineDays).toHaveLength(1);
		expect(serialized.routineDays[0]).not.toHaveProperty("secret");
	});
});

describe("routinesListQuerySchema", () => {
	it("parses a cursor and search, and defaults the page size", () => {
		expect(
			routinesListQuerySchema.parse({ cursor: "10", search: " push " }),
		).toEqual({ cursor: 10, limit: 20, search: "push" });
	});
});

describe("routine schemas", () => {
	it("accepts valid routine payloads", () => {
		expect(
			createRoutineSchema.safeParse({
				name: "Push Day",
				description: "Chest, shoulders, triceps",
			}).success,
		).toBe(true);
	});

	it("rejects empty routine updates", () => {
		expect(updateRoutineSchema.safeParse({}).success).toBe(false);
	});
});
