import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	addPlan,
	addRoutine,
	addRoutineDay,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	// Commit when a callback returns, as production does, so that rollback tests are real.
	fixture.database = await createTestDatabase({
		emulateAsyncTransactions: false,
	});
	return { db: fixture.database.db };
});

import { schema } from "@/db/schema";
import {
	createRoutine,
	createRoutineDay,
	deleteRoutine,
	deleteRoutineDay,
	getRoutine,
	getRoutineDay,
	updateRoutine,
	updateRoutineDay,
} from "./routines";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

/** Every row a routine operation can change. */
function savedRows() {
	const { db } = database();
	return {
		routines: db.select().from(schema.routines).all(),
		days: db.select().from(schema.routineDays).all(),
		weekdays: db.select().from(schema.routineDayWeekdays).all(),
		groups: db.select().from(schema.workoutSetGroups).all(),
		sets: db.select().from(schema.workoutSets).all(),
		sessions: db.select().from(schema.workoutSessions).all(),
	};
}

const savedSchedule = async (dayId: string) =>
	(await getRoutineDay("user_1", dayId)).weekdays;

/** Runs `check` while saving Friday (5) fails. */
async function whileFridayFails(check: () => Promise<void>) {
	const { sqlite } = database();
	sqlite.exec(
		"create temp trigger fail_friday before insert on routine_day_weekdays when new.weekday = 5 begin select raise(abort, 'boom'); end",
	);
	try {
		await check();
	} finally {
		sqlite.exec("drop trigger fail_friday");
	}
}

const SEEDED = new Date("2026-04-01T00:00:00.000Z");

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addRoutine(db, {
		id: "split",
		userId: "user_1",
		name: "Push Pull",
		description: "Weekly split",
	});
	await addRoutineDay(db, {
		id: "push",
		userId: "user_1",
		routineId: "split",
		description: "Push day",
		weekdays: [1, 4],
	});
	await addPlan(db, { userId: "user_1", routineDayId: "push" }, [
		{ order: 0, sets: [{ exerciseId: "ex_1", order: 0 }] },
	]);
	await addRoutineDay(db, {
		id: "theirs",
		userId: "user_2",
		weekdays: [3],
	});
	for (const table of [schema.routines, schema.routineDays]) {
		await db.update(table).set({ createdAt: SEEDED, updatedAt: SEEDED });
	}
});

afterAll(() => database().close());

describe("a routine", () => {
	it("is returned with its days and their schedules", async () => {
		await expect(getRoutine("user_1", "split")).resolves.toEqual({
			id: "split",
			userId: "user_1",
			name: "Push Pull",
			description: "Weekly split",
			createdAt: SEEDED.toISOString(),
			updatedAt: SEEDED.toISOString(),
			routineDays: [
				{
					id: "push",
					userId: "user_1",
					routineId: "split",
					description: "Push day",
					weekdays: [1, 4],
					createdAt: SEEDED.toISOString(),
					updatedAt: SEEDED.toISOString(),
				},
			],
		});
	});

	it.each([
		{ given: "  Three days  ", saved: "Three days" },
		{ given: "   ", saved: null },
		{ given: undefined, saved: null },
	])(
		"is created with description $saved for $given",
		async ({ given, saved }) => {
			const created = await createRoutine("user_1", {
				name: "Full body",
				description: given,
			});

			expect(created).toMatchObject({
				userId: "user_1",
				name: "Full body",
				description: saved,
				routineDays: [],
			});
			await expect(getRoutine("user_1", created.id)).resolves.toEqual(created);
		},
	);

	it.each([
		{
			input: { name: "Upper Lower" },
			saved: { name: "Upper Lower", description: "Weekly split" },
		},
		{
			input: { description: "  Two weeks  " },
			saved: { name: "Push Pull", description: "Two weeks" },
		},
		{
			input: { description: "   " },
			saved: { name: "Push Pull", description: null },
		},
	])("changes only the given fields: $input", async ({ input, saved }) => {
		const updated = await updateRoutine("user_1", "split", input);

		expect(updated).toMatchObject({
			...saved,
			createdAt: SEEDED.toISOString(),
			routineDays: [{ id: "push", weekdays: [1, 4] }],
		});
		expect(updated.updatedAt).not.toBe(SEEDED.toISOString());
		await expect(getRoutine("user_1", "split")).resolves.toEqual(updated);
	});
});

describe("a routine day", () => {
	it("is created with its schedule, in the given order and without repeats", async () => {
		const created = await createRoutineDay("user_1", {
			routineId: "split",
			description: "Pull day",
			weekdays: [5, 2, 5, 2],
		});

		expect(created).toMatchObject({
			routineId: "split",
			userId: "user_1",
			description: "Pull day",
			weekdays: [5, 2],
			routine: { id: "split", name: "Push Pull" },
		});
		await expect(savedSchedule(created.id)).resolves.toEqual([5, 2]);
	});

	it("is created without a schedule when none is given", async () => {
		await expect(
			createRoutineDay("user_1", {
				routineId: "split",
				description: "Pull day",
			}),
		).resolves.toMatchObject({ weekdays: [] });
	});

	it("is not created when saving its schedule fails", async () => {
		const before = savedRows();

		await whileFridayFails(async () => {
			await expect(
				createRoutineDay("user_1", {
					routineId: "split",
					description: "Pull day",
					weekdays: [2, 5],
				}),
			).rejects.toThrow("boom");
		});

		expect(savedRows()).toEqual(before);
	});

	it.each([
		{ change: "replaces", weekdays: [6, 1, 0], saved: [6, 1, 0] },
		{ change: "clears", weekdays: [], saved: [] },
		{ change: "drops repeats from", weekdays: [2, 2, 0, 2], saved: [2, 0] },
	])("$change the schedule", async ({ weekdays, saved }) => {
		const updated = await updateRoutineDay("user_1", "push", { weekdays });

		expect(updated).toMatchObject({
			description: "Push day",
			weekdays: saved,
			routine: { id: "split", updatedAt: SEEDED.toISOString() },
		});
		expect(updated.updatedAt).not.toBe(SEEDED.toISOString());
		await expect(savedSchedule("push")).resolves.toEqual(saved);
	});

	it("keeps the schedule when only the description is given", async () => {
		await expect(
			updateRoutineDay("user_1", "push", { description: "Chest day" }),
		).resolves.toMatchObject({ description: "Chest day", weekdays: [1, 4] });
	});

	it("loses repeats that were already saved when its schedule is saved", async () => {
		await database()
			.db.insert(schema.routineDayWeekdays)
			.values({ id: "repeat", routineDayId: "push", weekday: 1 });
		await expect(savedSchedule("push")).resolves.toEqual([1, 4, 1]);

		await updateRoutineDay("user_1", "push", { weekdays: [1, 4] });

		await expect(savedSchedule("push")).resolves.toEqual([1, 4]);
	});

	it("keeps its description, schedule and timestamp when saving fails partway", async () => {
		const before = savedRows();

		await whileFridayFails(async () => {
			await expect(
				updateRoutineDay("user_1", "push", {
					description: "Pull day",
					weekdays: [2, 5],
				}),
			).rejects.toThrow("boom");
		});

		expect(savedRows()).toEqual(before);
	});

	it("ends with one of two schedules saved at the same time, never a mix", async () => {
		await Promise.all([
			updateRoutineDay("user_1", "push", { weekdays: [1, 2, 3] }),
			updateRoutineDay("user_1", "push", { weekdays: [3, 4, 5] }),
		]);

		expect([
			[1, 2, 3],
			[3, 4, 5],
		]).toContainEqual(await savedSchedule("push"));
	});
});

describe("deleting", () => {
	beforeEach(async () => {
		const { db } = database();
		await addSession(db, {
			id: "workout",
			userId: "user_1",
			startTime: SEEDED,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		await db
			.update(schema.workoutSessions)
			.set({ templateId: "push" })
			.where(eq(schema.workoutSessions.id, "workout"));
	});

	it.each([
		{
			row: "a routine",
			remove: () => deleteRoutine("user_1", "split"),
			routines: ["theirs_routine"],
		},
		{
			row: "a routine day",
			remove: () => deleteRoutineDay("user_1", "push"),
			routines: ["split", "theirs_routine"],
		},
	])(
		"$row removes the day, its schedule and its plan but keeps its sessions",
		({ remove, routines }) => {
			remove();

			const saved = savedRows();
			expect(saved.routines.map(({ id }) => id)).toEqual(routines);
			expect(saved.days).toMatchObject([{ id: "theirs" }]);
			expect(saved.weekdays).toMatchObject([{ routineDayId: "theirs" }]);
			expect(saved.groups).toMatchObject([{ sessionId: "workout" }]);
			expect(saved.sets).toMatchObject([{ setGroupId: "workout_group_0" }]);
			expect(saved.sessions).toMatchObject([
				{ id: "workout", templateId: null },
			]);
		},
	);
});

describe("ownership", () => {
	const operations = [
		{ name: "getRoutine", of: "routine", run: getRoutine },
		{
			name: "updateRoutine",
			of: "routine",
			run: (userId: string, id: string) =>
				updateRoutine(userId, id, { name: "Changed" }),
		},
		{ name: "deleteRoutine", of: "routine", run: deleteRoutine },
		{
			name: "createRoutineDay",
			of: "routine",
			run: (userId: string, routineId: string) =>
				createRoutineDay(userId, {
					routineId,
					description: "Added",
					weekdays: [1],
				}),
		},
		{ name: "getRoutineDay", of: "routine day", run: getRoutineDay },
		{
			name: "updateRoutineDay",
			of: "routine day",
			run: (userId: string, id: string) =>
				updateRoutineDay(userId, id, { description: "Changed", weekdays: [1] }),
		},
		{ name: "deleteRoutineDay", of: "routine day", run: deleteRoutineDay },
	];
	const cases = operations.flatMap(({ name, of, run }) => {
		const isRoutine = of === "routine";
		return [
			{
				name,
				run,
				row: `a missing ${of}`,
				id: "missing",
				failure: {
					reason: "notFound",
					message: isRoutine ? "Routine not found" : "Routine day not found",
				},
			},
			{
				name,
				run,
				row: `another user's ${of}`,
				id: isRoutine ? "theirs_routine" : "theirs",
				failure: { reason: "notOwner", message: "Unauthorized" },
			},
		];
	});

	it.each(cases)(
		"$name rejects $row and changes nothing",
		async ({ run, id, failure }) => {
			const before = savedRows();

			await expect((async () => run("user_1", id))()).rejects.toMatchObject(
				failure,
			);

			expect(savedRows()).toEqual(before);
		},
	);
});

describe("a row deleted before the response is loaded", () => {
	it("is reported as a routine that isn't found", async () => {
		const update = updateRoutine("user_1", "split", { name: "Changed" });
		deleteRoutine("user_1", "split");

		await expect(update).rejects.toMatchObject({
			reason: "notFound",
			message: "Routine not found",
		});
	});

	it("is reported as a routine day that isn't found", async () => {
		const update = updateRoutineDay("user_1", "push", { weekdays: [2] });
		deleteRoutineDay("user_1", "push");

		await expect(update).rejects.toMatchObject({
			reason: "notFound",
			message: "Routine day not found",
		});
	});
});
