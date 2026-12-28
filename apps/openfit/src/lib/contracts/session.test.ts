import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addPlan,
	addRoutineDay,
	addSession,
	type SeedPlanGroup,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import type { BodyWeight } from "@/lib/body-weight";
import { getSetGroupsWithSets } from "@/lib/data-loaders";
import {
	createSessionSchema,
	finishSessionSchema,
	serializeSession,
	serializeSessionSummary,
	sessionListQuerySchema,
	updateSessionSchema,
} from "./session";

describe("session serializers", () => {
	const CREATED = new Date("2026-04-12T09:59:00.000Z");
	const START = new Date("2026-04-12T10:00:00.000Z");
	const END = new Date("2026-04-12T11:00:00.000Z");
	const UPDATED = new Date("2026-04-12T11:01:00.000Z");

	beforeAll(async () => {
		const { db } = database;
		await seedReferenceData(db);
		await addRoutineDay(db, { id: "day", userId: "user_1" });
	});
	afterAll(() => database.close());

	/** A session saved to, and read back from, the database. */
	async function savedSession({
		groups = [],
		...session
	}: Partial<BodyWeight> & {
		id: string;
		notes?: string;
		impression?: number | null;
		templateId?: string;
		endTime: Date | null;
		/** Saved in the given sequence. */
		groups?: SeedPlanGroup[];
	}) {
		const { db } = database;
		await addSession(db, {
			...session,
			userId: "user_1",
			name: "Push",
			startTime: START,
			groups: [],
		});
		await addPlan(db, { userId: "user_1", sessionId: session.id }, groups);
		await db
			.update(schema.workoutSessions)
			.set({ createdAt: CREATED, updatedAt: UPDATED })
			.where(eq(schema.workoutSessions.id, session.id));
		const row = await db.query.workoutSessions.findFirst({
			where: eq(schema.workoutSessions.id, session.id),
		});
		if (!row) {
			throw new Error("session was not saved");
		}
		return {
			...row,
			setGroups: await getSetGroupsWithSets(
				eq(schema.workoutSetGroups.sessionId, session.id),
			),
		};
	}

	describe("serializeSession", () => {
		it("returns every field of a finished session with ISO timestamps", async () => {
			const session = await savedSession({
				id: "full",
				notes: "Felt strong",
				impression: 4,
				templateId: "day",
				bodyWeight: 80.5,
				bodyWeightUnit: "kg",
				endTime: END,
			});

			expect(serializeSession(session)).toStrictEqual({
				id: "full",
				userId: "user_1",
				name: "Push",
				notes: "Felt strong",
				impression: 4,
				startTime: "2026-04-12T10:00:00.000Z",
				endTime: "2026-04-12T11:00:00.000Z",
				templateId: "day",
				bodyWeight: 80.5,
				bodyWeightUnit: "kg",
				createdAt: "2026-04-12T09:59:00.000Z",
				updatedAt: "2026-04-12T11:01:00.000Z",
				setGroups: [],
			});
		});

		it("keeps a missing end time, rating, routine day and body weight null, and notes empty", async () => {
			const session = await savedSession({ id: "bare", endTime: null });

			expect(serializeSession(session)).toMatchObject({
				endTime: null,
				impression: null,
				templateId: null,
				bodyWeight: null,
				bodyWeightUnit: null,
				notes: "",
			});
		});

		it("lists set groups and their sets in order, serialized", async () => {
			const session = await savedSession({
				id: "ordered",
				endTime: null,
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

			expect(serializeSession(session).setGroups).toMatchObject([
				{
					id: "ordered_group_0",
					createdAt: expect.any(String),
					sets: [
						{
							id: "ordered_group_0_set_0",
							createdAt: expect.any(String),
							exercise: { id: "ex_1" },
						},
						{ id: "ordered_group_0_set_1", exercise: { id: "ex_2" } },
					],
				},
				{ id: "ordered_group_1", sets: [{ id: "ordered_group_1_set_0" }] },
			]);
		});
	});

	describe("serializeSessionSummary", () => {
		it("lists a finished session's summary fields with ISO timestamps", async () => {
			const session = await savedSession({
				id: "finished",
				notes: "Felt strong",
				impression: 4,
				endTime: END,
			});

			expect(serializeSessionSummary(session)).toStrictEqual({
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
			const session = await savedSession({
				id: "unfinished",
				impression: 2,
				endTime: null,
			});

			expect(serializeSessionSummary(session)).toMatchObject({
				endTime: null,
				impression: 2,
				notes: "",
			});
		});

		it("keeps a missing rating null", async () => {
			const session = await savedSession({ id: "unrated", endTime: END });

			expect(serializeSessionSummary(session)).toMatchObject({
				impression: null,
			});
		});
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

	it("accepts clearing a session's rating, but not its end time", () => {
		expect(updateSessionSchema.parse({ impression: null })).toEqual({
			impression: null,
		});
		expect(updateSessionSchema.safeParse({ endTime: null }).success).toBe(
			false,
		);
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
		{ bodyWeight: 80.5, bodyWeightUnit: "kg" },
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
		{ bodyWeight: 0, bodyWeightUnit: "kg" },
		{ bodyWeight: -80, bodyWeightUnit: "kg" },
		{ bodyWeight: "80", bodyWeightUnit: "kg" },
		{ bodyWeight: 80 },
		{ bodyWeightUnit: "kg" },
		{ bodyWeight: 80, bodyWeightUnit: null },
		{ bodyWeight: null, bodyWeightUnit: null },
		{ bodyWeight: 12, bodyWeightUnit: "stone" },
	])("rejects finishing a session with %o", (fields) => {
		const payload = { endTime: 1_775_991_600_000, notes: "", ...fields };
		expect(finishSessionSchema.safeParse(payload).success).toBe(false);
	});
});
