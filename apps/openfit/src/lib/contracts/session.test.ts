import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db/schema";
import { createTestDatabase, type TestDatabase } from "@/test/test-db";
import { addSession, seedReferenceData } from "@/test/workout-seed";
import {
	createSessionSchema,
	finishSessionSchema,
	serializeSessionSummary,
	sessionListQuerySchema,
	updateSessionSchema,
} from "./session";

describe("serializeSessionSummary", () => {
	const CREATED = new Date("2026-04-12T09:59:00.000Z");
	const START = new Date("2026-04-12T10:00:00.000Z");
	const END = new Date("2026-04-12T11:00:00.000Z");
	let database: TestDatabase;

	beforeAll(async () => {
		database = await createTestDatabase();
		await seedReferenceData(database.db);
	});
	afterAll(() => database.close());

	/** The summary of a session saved to, and read back from, the database. */
	async function summaryOf(session: {
		id: string;
		notes?: string;
		impression?: number | null;
		endTime: Date | null;
	}) {
		const { db } = database;
		await addSession(db, {
			...session,
			userId: "user_1",
			name: "Push",
			startTime: START,
			groups: [],
		});
		await db
			.update(schema.workoutSessions)
			.set({ createdAt: CREATED })
			.where(eq(schema.workoutSessions.id, session.id));
		const row = await db.query.workoutSessions.findFirst({
			where: eq(schema.workoutSessions.id, session.id),
		});
		if (!row) {
			throw new Error("session was not saved");
		}
		return serializeSessionSummary(row);
	}

	it("lists a finished session's summary fields with ISO timestamps", async () => {
		await expect(
			summaryOf({
				id: "finished",
				notes: "Felt strong",
				impression: 4,
				endTime: END,
			}),
		).resolves.toStrictEqual({
			id: "finished",
			createdAt: "2026-04-12T09:59:00.000Z",
			name: "Push",
			startTime: "2026-04-12T10:00:00.000Z",
			endTime: "2026-04-12T11:00:00.000Z",
			impression: 4,
			notes: "Felt strong",
		});
	});

	it("keeps the end time of an unfinished session null", async () => {
		await expect(
			summaryOf({ id: "unfinished", impression: 2, endTime: null }),
		).resolves.toMatchObject({ endTime: null, impression: 2, notes: "" });
	});

	it("keeps a missing rating null", async () => {
		await expect(
			summaryOf({ id: "unrated", endTime: END }),
		).resolves.toMatchObject({ impression: null });
	});
});

describe("sessionListQuerySchema", () => {
	it("allows empty session date filters", () => {
		expect(sessionListQuerySchema.parse({})).toEqual({});
	});

	it("requires session date filters to be provided together", () => {
		expect(
			sessionListQuerySchema.safeParse({
				startDate: "123",
			}).success,
		).toBe(false);
		expect(
			sessionListQuerySchema.parse({
				startDate: "123",
				endDate: "456",
			}),
		).toEqual({
			startDate: 123,
			endDate: 456,
		});
	});
});

describe("session schemas", () => {
	it("accepts valid session creation payloads", () => {
		expect(
			createSessionSchema.safeParse({
				name: "Morning Workout",
				notes: "Felt good",
				startTime: Date.now(),
				endTime: Date.now() + 1_000,
				impression: 4,
				templateId: "routine_day_123",
			}).success,
		).toBe(true);
	});

	it("rejects out-of-range session ratings", () => {
		expect(
			createSessionSchema.safeParse({
				name: "Morning Workout",
				impression: 6,
			}).success,
		).toBe(false);
	});

	it("accepts timestamp strings in session payloads", () => {
		expect(
			createSessionSchema.parse({
				startTime: "1700000000000",
				endTime: "1700000001000",
			}),
		).toEqual({
			startTime: "1700000000000",
			endTime: "1700000001000",
		});
	});

	it("accepts valid session updates", () => {
		expect(
			updateSessionSchema.safeParse({
				notes: "Updated note",
				impression: 3,
			}).success,
		).toBe(true);
	});

	it("rejects empty session updates", () => {
		expect(updateSessionSchema.safeParse({}).success).toBe(false);
	});

	it.each([
		{},
		{ impression: null },
		{ impression: 4, routine: { action: "update" } },
		{ routine: { action: "create" } },
		{ routine: { action: "create", name: "" } },
	])("accepts finishing a session with %o", (fields) => {
		const payload = { endTime: 1_775_991_600_000, notes: "", ...fields };
		expect(finishSessionSchema.parse(payload)).toEqual(payload);
	});

	it.each([
		{ endTime: undefined },
		{ endTime: 0 },
		{ endTime: Number.MAX_SAFE_INTEGER },
		{ notes: undefined },
		{ impression: 6 },
		{ routine: { action: "delete" } },
		{ routine: { action: "create", name: 42 } },
	])("rejects finishing a session with %o", (fields) => {
		const payload = { endTime: 1_775_991_600_000, notes: "", ...fields };
		expect(finishSessionSchema.safeParse(payload).success).toBe(false);
	});
});
