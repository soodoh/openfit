import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runTransaction } from "@/db/transaction";
import {
	addPlan,
	addRoutineDay,
	addSession,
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

import { schema } from "@/db/schema";
import {
	copyPlan,
	createSession,
	deleteSession,
	updateSession,
	type WorkoutOwner,
} from "./workout-plan";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

const DAY: WorkoutOwner = { type: "routineDay", id: "day_1" };
const START = new Date("2026-04-12T10:00:00.000Z");

/** A superset and a single exercise, with orders that have gaps and rows seeded out of order. */
const SOURCE_PLAN: SeedPlanGroup[] = [
	{
		order: 7,
		type: "NORMAL",
		comment: null,
		sets: [
			{
				exerciseId: "ex_2",
				order: 3,
				type: "FAILURE",
				reps: 45,
				repetitionUnit: "Seconds",
				weight: 0,
				restTime: 0,
				rpe: null,
				completed: true,
			},
		],
	},
	{
		order: 2,
		type: "SUPERSET",
		comment: "No rest between exercises",
		sets: [
			{
				exerciseId: "ex_2",
				order: 9,
				type: "DROPSET",
				reps: 12,
				weight: 22.5,
				weightUnit: "kg",
				restTime: 90,
				rpe: 8.5,
				completed: true,
			},
			{
				exerciseId: "ex_1",
				order: 4,
				type: "WARMUP",
				reps: 5,
				weight: 102.05820000000001,
				weightUnit: "lb",
				restTime: 30,
				rpe: null,
				completed: false,
			},
		],
	},
];

/** `SOURCE_PLAN` as a copy should read: sorted, numbered from 0, nothing completed. */
const COPIED_PLAN = [
	{
		order: 0,
		type: "SUPERSET",
		comment: "No rest between exercises",
		sets: [
			{
				exerciseId: "ex_1",
				order: 0,
				type: "WARMUP",
				reps: 5,
				repetitionUnitId: "Repetitions",
				weight: 102.05820000000001,
				weightUnitId: "lb",
				restTime: 30,
				rpe: null,
				completed: false,
			},
			{
				exerciseId: "ex_2",
				order: 1,
				type: "DROPSET",
				reps: 12,
				repetitionUnitId: "Repetitions",
				weight: 22.5,
				weightUnitId: "kg",
				restTime: 90,
				rpe: 8.5,
				completed: false,
			},
		],
	},
	{
		order: 1,
		type: "NORMAL",
		comment: null,
		sets: [
			{
				exerciseId: "ex_2",
				order: 0,
				type: "FAILURE",
				reps: 45,
				repetitionUnitId: "Seconds",
				weight: 0,
				weightUnitId: "kg",
				restTime: 0,
				rpe: null,
				completed: false,
			},
		],
	},
];

/** The stored set groups and sets of a workout, in order. */
function storedPlan(owner: WorkoutOwner) {
	const { workoutSetGroups, workoutSets } = schema;
	const column =
		owner.type === "session"
			? workoutSetGroups.sessionId
			: workoutSetGroups.routineDayId;
	return database()
		.db.select()
		.from(workoutSetGroups)
		.where(eq(column, owner.id))
		.orderBy(asc(workoutSetGroups.order))
		.all()
		.map((group) => ({
			...group,
			sets: database()
				.db.select()
				.from(workoutSets)
				.where(eq(workoutSets.setGroupId, group.id))
				.orderBy(asc(workoutSets.order))
				.all(),
		}));
}

/** Everything in the workout tables, to check that an operation changed nothing. */
function storedWorkouts() {
	const { db } = database();
	return {
		sessions: db.select().from(schema.workoutSessions).all(),
		days: db.select().from(schema.routineDays).all(),
		groups: db.select().from(schema.workoutSetGroups).all(),
		sets: db.select().from(schema.workoutSets).all(),
	};
}

async function addSourceDay(userId = "user_1") {
	await addRoutineDay(database().db, {
		id: DAY.id,
		userId,
		description: "Push day",
	});
	await addPlan(database().db, { userId, routineDayId: DAY.id }, SOURCE_PLAN);
}

beforeEach(async () => {
	database().reset();
	await seedReferenceData(database().db);
});

afterAll(() => database().close());

describe("createSession", () => {
	it("copies a routine day's plan in order, with nothing completed", async () => {
		await addSourceDay();

		const session = await createSession("user_1", { templateId: DAY.id });

		expect(session).toMatchObject({
			userId: "user_1",
			name: "Push day",
			templateId: DAY.id,
			endTime: null,
			setGroups: COPIED_PLAN,
		});
	});

	it("leaves the routine day unchanged", async () => {
		await addSourceDay();
		const before = storedWorkouts();
		const planBefore = storedPlan(DAY);

		await createSession("user_1", { templateId: DAY.id });

		expect(storedPlan(DAY)).toEqual(planBefore);
		expect(storedWorkouts().days).toEqual(before.days);
	});

	it("creates nothing when copying fails partway", async () => {
		await addSourceDay();
		const before = storedWorkouts();
		// The last set to be copied, after the superset is already in place.
		database().sqlite.exec(
			"create temp trigger fail_copy before insert on workout_sets when new.reps = 45 begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				createSession("user_1", { templateId: DAY.id }),
			).rejects.toThrow("boom");
		} finally {
			database().sqlite.exec("drop trigger fail_copy");
		}

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects a missing routine day and creates nothing", async () => {
		const before = storedWorkouts();

		await expect(
			createSession("user_1", { name: "Push", templateId: "missing" }),
		).rejects.toMatchObject({ reason: "notFound" });

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects another user's routine day and creates nothing", async () => {
		await addSourceDay("user_2");
		const before = storedWorkouts();

		await expect(
			createSession("user_1", { name: "Push", templateId: DAY.id }),
		).rejects.toMatchObject({ reason: "notOwner" });

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects a session with neither a name nor a routine day", async () => {
		await expect(
			createSession("user_1", { notes: "just notes" }),
		).rejects.toMatchObject({ reason: "invalid" });

		expect(storedWorkouts().sessions).toEqual([]);
	});

	it("creates an empty session from trimmed fields and explicit times", async () => {
		const session = await createSession("user_1", {
			name: "  Evening  ",
			notes: "  keep notes  ",
			impression: 5,
			startTime: START.getTime(),
			endTime: "2026-04-12T11:00:00.000Z",
		});

		expect(session).toMatchObject({
			name: "Evening",
			notes: "keep notes",
			impression: 5,
			startTime: START,
			endTime: new Date("2026-04-12T11:00:00.000Z"),
			templateId: null,
			setGroups: [],
		});
	});

	it("prefers a given name over the routine day's description", async () => {
		await addSourceDay();

		await expect(
			createSession("user_1", { name: "Evening push", templateId: DAY.id }),
		).resolves.toMatchObject({ name: "Evening push" });
	});
});

describe("copyPlan", () => {
	it("copies a session's plan to a routine day in order, with nothing completed", async () => {
		const { db } = database();
		await addSession(db, {
			id: "logged",
			userId: "user_1",
			startTime: START,
			groups: [],
		});
		await addPlan(db, { userId: "user_1", sessionId: "logged" }, SOURCE_PLAN);
		await addRoutineDay(db, { id: DAY.id, userId: "user_1" });
		const session: WorkoutOwner = { type: "session", id: "logged" };
		const before = storedPlan(session);

		runTransaction((tx) =>
			copyPlan(tx, { userId: "user_1", from: session, to: DAY }),
		);

		expect(storedPlan(DAY)).toMatchObject(COPIED_PLAN);
		expect(storedPlan(session)).toEqual(before);
	});
});

describe("updateSession", () => {
	beforeEach(() =>
		addSession(database().db, {
			id: "logged",
			userId: "user_1",
			name: "Push",
			startTime: START,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		}),
	);

	it("changes only the given fields and returns the full session", async () => {
		await expect(
			updateSession("user_1", "logged", { notes: "  Felt strong  " }),
		).resolves.toMatchObject({
			name: "Push",
			notes: "Felt strong",
			startTime: START,
			endTime: new Date("2026-04-12T11:00:00.000Z"),
			setGroups: [{ sets: [{ exerciseId: "ex_1" }] }],
		});
	});

	it("sets the name, rating and times", async () => {
		await expect(
			updateSession("user_1", "logged", {
				name: "  Evening  ",
				impression: 4,
				startTime: "2026-04-13T10:00:00.000Z",
				endTime: "2026-04-13T12:00:00.000Z",
			}),
		).resolves.toMatchObject({
			name: "Evening",
			impression: 4,
			startTime: new Date("2026-04-13T10:00:00.000Z"),
			endTime: new Date("2026-04-13T12:00:00.000Z"),
		});
	});

	it("clears the end time when it is zero", async () => {
		await expect(
			updateSession("user_1", "logged", { endTime: 0 }),
		).resolves.toMatchObject({ endTime: null });
	});

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: "logged", reason: "notOwner" },
	])("rejects $id for $userId as $reason", async ({ userId, id, reason }) => {
		const before = storedWorkouts();

		await expect(
			updateSession(userId, id, { name: "Changed" }),
		).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("deleteSession", () => {
	beforeEach(() =>
		addSession(database().db, {
			id: "logged",
			userId: "user_1",
			startTime: START,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		}),
	);

	it("removes the session with its set groups and sets", () => {
		deleteSession("user_1", "logged");

		expect(storedWorkouts()).toEqual({
			sessions: [],
			days: [],
			groups: [],
			sets: [],
		});
	});

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: "logged", reason: "notOwner" },
	])("rejects $id for $userId as $reason", ({ userId, id, reason }) => {
		const before = storedWorkouts();

		expect(() => deleteSession(userId, id)).toThrow(
			expect.objectContaining({ reason }),
		);

		expect(storedWorkouts()).toEqual(before);
	});
});
