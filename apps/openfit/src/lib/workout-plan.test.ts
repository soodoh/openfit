import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runTransaction } from "@/db/transaction";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addPlan,
	addProfile,
	addRoutineDay,
	addSession,
	type SeedPlanGroup,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import { schema } from "@/db/schema";
import type { RestoreSetInput } from "@/lib/contracts/set";
import {
	addSets,
	bulkEditSets,
	copyPlan,
	createSession,
	deleteSession,
	deleteSet,
	deleteSetGroup,
	finishSession,
	reorderSetGroups,
	reorderSets,
	replaceExercise,
	restoreSet,
	updateSession,
	updateSet,
	updateSetGroup,
	type WorkoutOwner,
} from "./workout-plan";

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
	return database.db
		.select()
		.from(workoutSetGroups)
		.where(eq(column, owner.id))
		.orderBy(asc(workoutSetGroups.order))
		.all()
		.map((group) => ({
			...group,
			sets: database.db
				.select()
				.from(workoutSets)
				.where(eq(workoutSets.setGroupId, group.id))
				.orderBy(asc(workoutSets.order))
				.all(),
		}));
}

/** Everything in the workout tables, to check that an operation changed nothing. */
function storedWorkouts() {
	const { db } = database;
	return {
		routines: db.select().from(schema.routines).all(),
		sessions: db.select().from(schema.workoutSessions).all(),
		days: db.select().from(schema.routineDays).all(),
		groups: db.select().from(schema.workoutSetGroups).all(),
		sets: db.select().from(schema.workoutSets).all(),
	};
}

async function addSourceDay(userId = "user_1") {
	await addRoutineDay(database.db, {
		id: DAY.id,
		userId,
		description: "Push day",
	});
	await addPlan(database.db, { userId, routineDayId: DAY.id }, SOURCE_PLAN);
}

beforeEach(async () => {
	database.reset();
	await seedReferenceData(database.db);
});

afterAll(() => database.close());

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
		database.sqlite.exec(
			"create temp trigger fail_copy before insert on workout_sets when new.reps = 45 begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				createSession("user_1", { templateId: DAY.id }),
			).rejects.toThrow("boom");
		} finally {
			database.sqlite.exec("drop trigger fail_copy");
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
			startTime: START.toISOString(),
			endTime: "2026-04-12T11:00:00.000Z",
			templateId: null,
			setGroups: [],
		});
	});

	it("rejects a second workout in progress as a conflict and changes nothing", async () => {
		await addSourceDay();
		await createSession("user_1", { templateId: DAY.id });
		const before = storedWorkouts();

		await expect(
			createSession("user_1", { templateId: DAY.id }),
		).rejects.toMatchObject({ reason: "conflict" });

		expect(storedWorkouts()).toEqual(before);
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
		const { db } = database;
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
		addSession(database.db, {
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
			startTime: START.toISOString(),
			endTime: "2026-04-12T11:00:00.000Z",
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
			startTime: "2026-04-13T10:00:00.000Z",
			endTime: "2026-04-13T12:00:00.000Z",
		});
	});

	it("clears the rating when it is null, and keeps it when left out", async () => {
		await updateSession("user_1", "logged", { impression: 4 });

		await expect(
			updateSession("user_1", "logged", { name: "Renamed" }),
		).resolves.toMatchObject({ impression: 4 });
		await expect(
			updateSession("user_1", "logged", { impression: null }),
		).resolves.toMatchObject({ impression: null });
	});

	it("clears the end time when it is zero", async () => {
		await expect(
			updateSession("user_1", "logged", { endTime: 0 }),
		).resolves.toMatchObject({ endTime: null });
	});

	it("rejects reopening while another workout is in progress and changes nothing", async () => {
		await createSession("user_1", { name: "Pull" });
		const before = storedWorkouts();

		await expect(
			updateSession("user_1", "logged", { endTime: 0 }),
		).rejects.toMatchObject({ reason: "conflict" });

		expect(storedWorkouts()).toEqual(before);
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

describe("finishSession", () => {
	const SESSION: WorkoutOwner = { type: "session", id: "active" };
	const END = "2026-04-12T11:00:00.000Z";
	const FINISH = {
		endTime: Date.parse(END),
		notes: "  Strong  ",
		impression: 4,
	};

	/** An unfinished session holding `SOURCE_PLAN`, with notes and a rating. */
	async function addActiveSession({
		name = "Push",
		templateId,
	}: {
		name?: string;
		templateId?: string;
	} = {}) {
		const { db } = database;
		await addSession(db, {
			id: SESSION.id,
			userId: "user_1",
			name,
			startTime: START,
			endTime: null,
			groups: [],
		});
		await addPlan(db, { userId: "user_1", sessionId: SESSION.id }, SOURCE_PLAN);
		await db
			.update(schema.workoutSessions)
			.set({ notes: "Old notes", impression: 2, templateId })
			.where(eq(schema.workoutSessions.id, SESSION.id));
	}

	/** A routine day whose plan differs from the session's. */
	async function addStaleDay(userId = "user_1") {
		const { db } = database;
		await addRoutineDay(db, { id: DAY.id, userId, description: "Push day" });
		await addPlan(db, { userId, routineDayId: DAY.id }, [
			{ order: 0, sets: [{ exerciseId: "ex_1", order: 0, reps: 3 }] },
			{ order: 1, sets: [{ exerciseId: "ex_2", order: 0, reps: 4 }] },
			{ order: 2, sets: [{ exerciseId: "ex_1", order: 0, reps: 6 }] },
		]);
	}

	it("saves the end time, notes and rating, and returns the full session", async () => {
		await addActiveSession();

		await expect(
			finishSession("user_1", SESSION.id, FINISH),
		).resolves.toMatchObject({
			id: SESSION.id,
			name: "Push",
			startTime: START.toISOString(),
			endTime: END,
			notes: "Strong",
			impression: 4,
			setGroups: [
				{ type: "SUPERSET", sets: [{ reps: 5 }, { reps: 12 }] },
				{ type: "NORMAL", sets: [{ reps: 45, completed: true }] },
			],
		});
		expect(storedWorkouts().routines).toEqual([]);
	});

	it.each([
		{ given: "no rating", impression: undefined, saved: 2 },
		{ given: "a null rating", impression: null, saved: null },
	])("saves rating $saved when given $given", async ({ impression, saved }) => {
		await addActiveSession();

		await expect(
			finishSession("user_1", SESSION.id, { ...FINISH, impression }),
		).resolves.toMatchObject({ impression: saved });
	});

	it("replaces the routine day's plan with the session's", async () => {
		await addStaleDay();
		await addActiveSession({ templateId: DAY.id });
		const sessionPlan = storedPlan(SESSION);

		await expect(
			finishSession("user_1", SESSION.id, {
				...FINISH,
				routine: { action: "update" },
			}),
		).resolves.toMatchObject({ endTime: END, templateId: DAY.id });

		const dayPlan = storedPlan(DAY);
		expect(dayPlan).toMatchObject(COPIED_PLAN);
		expect(dayPlan).toHaveLength(COPIED_PLAN.length);
		expect(storedPlan(SESSION)).toEqual(sessionPlan);
		// Nothing is left behind from the plan that was replaced.
		expect(storedWorkouts().sets).toHaveLength(6);
		expect(storedWorkouts().routines).toHaveLength(1);
	});

	it.each([
		{
			given: "a name",
			name: "  Heavy push  ",
			sessionName: "Push",
			routine: "Heavy push",
			day: "Push",
		},
		{
			given: "a blank name",
			name: "  ",
			sessionName: "Push",
			routine: "Push",
			day: "Push",
		},
		{
			given: "no name for an unnamed session",
			name: undefined,
			sessionName: "",
			routine: "Custom Routine",
			day: "Day 1",
		},
	])(
		"saves a new one-day routine given $given",
		async ({ name, sessionName, routine, day }) => {
			await addActiveSession({ name: sessionName });

			await expect(
				finishSession("user_1", SESSION.id, {
					...FINISH,
					routine: { action: "create", name },
				}),
			).resolves.toMatchObject({ endTime: END });

			const { routines, days } = storedWorkouts();
			expect(routines).toMatchObject([{ userId: "user_1", name: routine }]);
			expect(days).toMatchObject([
				{ userId: "user_1", routineId: routines[0].id, description: day },
			]);
			expect(storedPlan({ type: "routineDay", id: days[0].id })).toMatchObject(
				COPIED_PLAN,
			);
		},
	);

	it.each([
		{ action: "update", templateId: DAY.id },
		{ action: "create", templateId: undefined },
	] as const)(
		"changes nothing when the $action routine step fails partway",
		async ({ action, templateId }) => {
			await addStaleDay();
			await addActiveSession({ templateId });
			const before = storedWorkouts();
			// The last set to be copied, after the superset is already in place.
			database.sqlite.exec(
				"create temp trigger fail_copy before insert on workout_sets when new.reps = 45 begin select raise(abort, 'boom'); end",
			);
			try {
				await expect(
					finishSession("user_1", SESSION.id, {
						...FINISH,
						routine: { action },
					}),
				).rejects.toThrow("boom");
			} finally {
				database.sqlite.exec("drop trigger fail_copy");
			}

			expect(storedWorkouts()).toEqual(before);
		},
	);

	const BODY_WEIGHT = { bodyWeight: 80.5, bodyWeightUnit: "kg" } as const;
	const NO_BODY_WEIGHT = { bodyWeight: null, bodyWeightUnit: null };

	const profileBodyWeight = () =>
		database.db.query.userProfiles.findFirst({
			columns: { bodyWeight: true, bodyWeightUnit: true },
			where: eq(schema.userProfiles.userId, "user_1"),
		});

	it("saves a body weight on the session and on a profile that has none", async () => {
		await addProfile(database.db, "user_1", "lb");
		await addActiveSession();

		await expect(
			finishSession("user_1", SESSION.id, { ...FINISH, ...BODY_WEIGHT }),
		).resolves.toMatchObject(BODY_WEIGHT);

		await expect(profileBodyWeight()).resolves.toEqual(BODY_WEIGHT);
	});

	it("leaves the profile's body weight when the session was given another", async () => {
		const saved = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
		await addProfile(database.db, "user_1", "lb", null, saved);
		await addActiveSession();

		await expect(
			finishSession("user_1", SESSION.id, { ...FINISH, ...BODY_WEIGHT }),
		).resolves.toMatchObject(BODY_WEIGHT);

		await expect(profileBodyWeight()).resolves.toEqual(saved);
	});

	it("saves a body weight given only on the retry, without changing the profile again", async () => {
		await addProfile(database.db, "user_1", "lb");
		await addActiveSession();
		await finishSession("user_1", SESSION.id, FINISH);

		await finishSession("user_1", SESSION.id, { ...FINISH, ...BODY_WEIGHT });
		await expect(
			finishSession("user_1", SESSION.id, {
				...FINISH,
				bodyWeight: 90,
				bodyWeightUnit: "kg",
			}),
		).resolves.toMatchObject({ bodyWeight: 90, endTime: END });

		await expect(profileBodyWeight()).resolves.toEqual(BODY_WEIGHT);
	});

	it("saves no body weight when the routine step fails partway", async () => {
		await addProfile(database.db, "user_1", "lb");
		await addActiveSession();
		database.sqlite.exec(
			"create temp trigger fail_copy before insert on workout_sets when new.reps = 45 begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				finishSession("user_1", SESSION.id, {
					...FINISH,
					...BODY_WEIGHT,
					routine: { action: "create" },
				}),
			).rejects.toThrow("boom");
		} finally {
			database.sqlite.exec("drop trigger fail_copy");
		}

		await expect(profileBodyWeight()).resolves.toEqual(NO_BODY_WEIGHT);
		await expect(
			database.db.query.workoutSessions.findFirst({
				columns: { endTime: true, bodyWeight: true, bodyWeightUnit: true },
				where: eq(schema.workoutSessions.id, SESSION.id),
			}),
		).resolves.toEqual({ endTime: null, ...NO_BODY_WEIGHT });
	});

	it("rejects updating the routine of a session without a routine day", async () => {
		await addActiveSession();
		const before = storedWorkouts();

		await expect(
			finishSession("user_1", SESSION.id, {
				...FINISH,
				routine: { action: "update" },
			}),
		).rejects.toMatchObject({ reason: "invalid" });

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects updating another user's routine day", async () => {
		await addStaleDay("user_2");
		await addActiveSession({ templateId: DAY.id });
		const before = storedWorkouts();

		await expect(
			finishSession("user_1", SESSION.id, {
				...FINISH,
				routine: { action: "update" },
			}),
		).rejects.toMatchObject({ reason: "notOwner" });

		expect(storedWorkouts()).toEqual(before);
	});

	it("saves notes and rating again on a retry, without a second routine or a new end time", async () => {
		await addActiveSession();
		const routine = { action: "create", name: "Heavy push" } as const;
		await finishSession("user_1", SESSION.id, { ...FINISH, routine });
		const { routines, days, groups, sets } = storedWorkouts();

		await expect(
			finishSession("user_1", SESSION.id, {
				endTime: Date.parse(END) + 60_000,
				notes: "Second try",
				impression: 5,
				routine,
			}),
		).resolves.toMatchObject({
			endTime: END,
			notes: "Second try",
			impression: 5,
		});

		expect(storedWorkouts()).toMatchObject({ routines, days, groups, sets });
	});

	it("keeps later routine edits when an update is retried", async () => {
		await addStaleDay();
		await addActiveSession({ templateId: DAY.id });
		const input = { ...FINISH, routine: { action: "update" } } as const;
		await finishSession("user_1", SESSION.id, input);
		database.db.update(schema.workoutSets).set({ reps: 99 }).run();
		const edited = storedPlan(DAY);

		await finishSession("user_1", SESSION.id, input);

		expect(storedPlan(DAY)).toEqual(edited);
	});

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: SESSION.id, reason: "notOwner" },
	])("rejects $id for $userId as $reason", async ({ userId, id, reason }) => {
		await addActiveSession();
		const before = storedWorkouts();

		await expect(
			finishSession(userId, id, { ...FINISH, routine: { action: "create" } }),
		).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("deleteSession", () => {
	beforeEach(() =>
		addSession(database.db, {
			id: "logged",
			userId: "user_1",
			startTime: START,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		}),
	);

	it("removes the session with its set groups and sets", () => {
		deleteSession("user_1", "logged");

		expect(storedWorkouts()).toEqual({
			routines: [],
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

const EXERCISE_NOT_FOUND = {
	reason: "notFound",
	message: "Exercise not found",
};

/** Exercises `user_1` may put in a workout, besides the seeded shared ones. */
const VISIBLE_EXERCISES = [
	{
		name: "their own custom exercise",
		exercise: { createdByUserId: "user_1" },
	},
	{ name: "an archived shared exercise", exercise: { archivedAt: START } },
	{
		name: "their own archived custom exercise",
		exercise: { createdByUserId: "user_1", archivedAt: START },
	},
];

/** A custom exercise with the id `custom`. */
const addCustomExercise = (createdByUserId: string) =>
	addExercise(database.db, {
		id: "custom",
		name: "custom",
		createdByUserId,
	});

describe("addSets", () => {
	/**
	 * `ex_1` in groups 2 and 5 and `ex_2` in group 2, seeded out of order. The
	 * last set of `ex_1` is the one with 3 reps.
	 */
	const PLAN: SeedPlanGroup[] = [
		{
			order: 5,
			sets: [
				{
					exerciseId: "ex_1",
					order: 4,
					type: "FAILURE",
					reps: 3,
					repetitionUnit: "Minutes",
					weight: 102.05820000000001,
					weightUnit: "lb",
					restTime: 240,
					rpe: 9.5,
				},
				{ exerciseId: "ex_1", order: 1, reps: 4, weight: 90 },
			],
		},
		{
			order: 2,
			type: "SUPERSET",
			sets: [
				{
					exerciseId: "ex_1",
					order: 6,
					type: "DROPSET",
					reps: 12,
					weight: 60,
					restTime: 75,
					rpe: 7,
				},
				{ exerciseId: "ex_2", order: 7, reps: 15, weight: 20, restTime: 30 },
				{ exerciseId: "ex_1", order: 3, type: "WARMUP", reps: 20, weight: 40 },
			],
		},
	];
	const FROM_LAST_SET = {
		reps: 3,
		repetitionUnitId: "Minutes",
		weight: 102.05820000000001,
		weightUnitId: "lb",
	};
	const FIRST_SET = {
		type: "NORMAL",
		reps: 10,
		repetitionUnitId: "Repetitions",
		weight: 0,
		weightUnitId: "lb",
		restTime: 0,
		rpe: null,
	};
	const SESSION: WorkoutOwner = { type: "session", id: "logged" };

	const addLogged = (endTime: Date | null = null, userId = "user_1") =>
		addSession(database.db, {
			id: SESSION.id,
			userId,
			startTime: START,
			endTime,
			groups: [],
		});

	/** An unfinished session, and a routine day, with the same plan. */
	async function addWorkouts() {
		const { db } = database;
		await addLogged();
		await addPlan(db, { userId: "user_1", sessionId: SESSION.id }, PLAN);
		await addRoutineDay(db, { id: DAY.id, userId: "user_1" });
		await addPlan(db, { userId: "user_1", routineDayId: DAY.id }, PLAN);
	}

	describe.each([SESSION, DAY])("in a $type", (owner) => {
		beforeEach(addWorkouts);

		it("copies the last set of the exercise in the workout, but only its own group's type, rest and RPE", async () => {
			const workout = await addSets(
				"user_1",
				{ setGroupId: `${owner.id}_group_2` },
				[{ exerciseId: "ex_1" }],
			);

			expect(workout?.id).toBe(owner.id);
			expect(workout?.setGroups[0]?.sets).toHaveLength(4);
			expect(workout?.setGroups[0]?.sets[3]).toMatchObject({
				...FROM_LAST_SET,
				exerciseId: "ex_1",
				order: 8,
				type: "DROPSET",
				restTime: 75,
				rpe: 7,
				completed: false,
			});
		});

		it("adds a round to a superset, each set from its own exercise's last set", async () => {
			const workout = await addSets(
				"user_1",
				{ setGroupId: `${owner.id}_group_2` },
				[{ exerciseId: "ex_1" }, { exerciseId: "ex_2" }],
			);

			expect(workout?.setGroups[0]?.sets.slice(3)).toMatchObject([
				{ exerciseId: "ex_1", order: 8, ...FROM_LAST_SET, restTime: 75 },
				{ exerciseId: "ex_2", order: 9, reps: 15, weight: 20, restTime: 30 },
			]);
		});

		it("marks a normal group a superset when the added sets give it a second exercise", async () => {
			const workout = await addSets(
				"user_1",
				{ setGroupId: `${owner.id}_group_5` },
				[{ exerciseId: "ex_2" }, { exerciseId: "ex_2" }],
			);

			expect(workout?.setGroups[1]).toMatchObject({
				type: "SUPERSET",
				sets: [
					{ exerciseId: "ex_1" },
					{ exerciseId: "ex_1" },
					{ exerciseId: "ex_2", order: 5, reps: 15, weight: 20 },
					{ exerciseId: "ex_2", order: 6, reps: 15, weight: 20 },
				],
			});
		});

		it("leaves a normal group normal when it gains more sets of its only exercise", async () => {
			const workout = await addSets(
				"user_1",
				{ setGroupId: `${owner.id}_group_5` },
				[{ exerciseId: "ex_1" }, { exerciseId: "ex_1" }],
			);

			expect(workout?.setGroups[1]).toMatchObject({ type: "NORMAL" });
			expect(workout?.setGroups[1]?.sets).toHaveLength(4);
		});

		it("starts a new group's sets from the last set, with a normal type, no rest and no RPE", async () => {
			const workout = await addSets("user_1", { owner, type: "SUPERSET" }, [
				{ exerciseId: "ex_1" },
				{ exerciseId: "ex_1" },
			]);

			expect(workout?.setGroups.map(({ order }) => order)).toEqual([2, 5, 6]);
			expect(workout?.setGroups[2]).toMatchObject({
				type: "SUPERSET",
				comment: null,
				sets: [0, 1].map((order) => ({
					...FROM_LAST_SET,
					exerciseId: "ex_1",
					order,
					type: "NORMAL",
					restTime: 0,
					rpe: null,
					completed: false,
				})),
			});
		});
	});

	it.each([SESSION, DAY])(
		"adds none of a round to a $type's group when one set can't be added",
		async (owner) => {
			await addWorkouts();
			const before = storedWorkouts();

			await expect(
				addSets("user_1", { setGroupId: `${owner.id}_group_2` }, [
					{ exerciseId: "ex_1" },
					{ exerciseId: "no_such_exercise" },
				]),
			).rejects.toThrow();

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it.each([SESSION, DAY])(
		"keeps a $type's normal group normal, with no new sets, when a second exercise can't be added in full",
		async (owner) => {
			await addWorkouts();
			const before = storedWorkouts();
			database.sqlite.exec(
				"create temp trigger fail_add before insert on workout_sets when new.\"order\" = 6 begin select raise(abort, 'boom'); end",
			);
			try {
				await expect(
					addSets("user_1", { setGroupId: `${owner.id}_group_5` }, [
						{ exerciseId: "ex_2" },
						{ exerciseId: "ex_2" },
					]),
				).rejects.toThrow("boom");
			} finally {
				database.sqlite.exec("drop trigger fail_add");
			}

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it("adds no sets when the group can't be marked a superset", async () => {
		await addWorkouts();
		const before = storedWorkouts();
		database.sqlite.exec(
			"create temp trigger fail_type before update of type on workout_set_groups begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				addSets("user_1", { setGroupId: "logged_group_5" }, [
					{ exerciseId: "ex_2" },
				]),
			).rejects.toThrow("boom");
		} finally {
			database.sqlite.exec("drop trigger fail_type");
		}

		expect(storedWorkouts()).toEqual(before);
	});

	it("keeps values that are given, including zero and no RPE", async () => {
		await addWorkouts();
		const given = {
			type: "NORMAL",
			reps: 0,
			repetitionUnitId: "Seconds",
			weight: 0,
			weightUnitId: "kg",
			restTime: 0,
			rpe: null,
		} as const;

		const workout = await addSets("user_1", { setGroupId: "logged_group_2" }, [
			{ exerciseId: "ex_1", ...given },
		]);

		expect(workout?.setGroups[0]?.sets[3]).toMatchObject(given);
	});

	it("starts an exercise's first set at 10 × 0 in the profile's default units", async () => {
		await addLogged();
		await addProfile(database.db, "user_1", "kg", "Seconds");

		const workout = await addSets("user_1", { owner: SESSION }, [
			{ exerciseId: "ex_1" },
		]);

		expect(workout?.setGroups).toMatchObject([
			{
				order: 0,
				type: "NORMAL",
				sets: [
					{
						...FIRST_SET,
						order: 0,
						repetitionUnitId: "Seconds",
						weightUnitId: "kg",
					},
				],
			},
		]);
	});

	it.each([
		{ name: "without a profile", addDefaults: async () => {} },
		{
			name: "when the profile has no default units",
			addDefaults: () => addProfile(database.db, "user_1", null),
		},
	])("uses the first available units $name", async ({ addDefaults }) => {
		await addLogged();
		await addDefaults();

		const workout = await addSets("user_1", { owner: SESSION }, [
			{ exerciseId: "ex_1" },
		]);

		expect(workout?.setGroups[0]?.sets).toMatchObject([FIRST_SET]);
	});

	it("doesn't copy from the user's other workouts", async () => {
		await addWorkouts();
		await addSession(database.db, {
			id: "other",
			userId: "user_1",
			startTime: START,
			groups: [],
		});

		const workout = await addSets(
			"user_1",
			{ owner: { type: "session", id: "other" } },
			[{ exerciseId: "ex_1" }],
		);

		expect(workout?.setGroups[0]?.sets).toMatchObject([FIRST_SET]);
	});

	it("completes sets added to a finished session, in a new or existing group", async () => {
		await addLogged(new Date("2026-04-12T11:00:00.000Z"));
		await addPlan(
			database.db,
			{ userId: "user_1", sessionId: SESSION.id },
			PLAN,
		);

		await addSets("user_1", { owner: SESSION }, [{ exerciseId: "ex_1" }]);
		const workout = await addSets("user_1", { setGroupId: "logged_group_2" }, [
			{ exerciseId: "ex_1" },
			{ exerciseId: "ex_2" },
		]);

		expect(workout?.setGroups[2]?.sets[0]).toMatchObject({ completed: true });
		expect(workout?.setGroups[0]?.sets.slice(3)).toMatchObject([
			{ exerciseId: "ex_1", completed: true },
			{ exerciseId: "ex_2", completed: true },
		]);
	});

	it.each([
		{ name: "a new group in a session", target: { owner: SESSION } },
		{ name: "a new group in a routine day", target: { owner: DAY } },
		{
			name: "a session's set group",
			target: { setGroupId: "logged_group_5" },
		},
		{
			name: "a routine day's set group",
			target: { setGroupId: "day_1_group_5" },
		},
	])(
		"changes nothing when one exercise added to $name is another user's",
		async ({ target }) => {
			await addWorkouts();
			await addCustomExercise("user_2");
			const before = storedWorkouts();

			await expect(
				addSets("user_1", target, [
					{ exerciseId: "ex_2" },
					{ exerciseId: "custom" },
				]),
			).rejects.toMatchObject(EXERCISE_NOT_FOUND);

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it("rejects an exercise that doesn't exist the same way", async () => {
		await addLogged();

		await expect(
			addSets("user_1", { owner: SESSION }, [{ exerciseId: "missing" }]),
		).rejects.toMatchObject(EXERCISE_NOT_FOUND);

		expect(storedWorkouts().groups).toEqual([]);
	});

	it.each(
		[SESSION, DAY].flatMap((owner) =>
			VISIBLE_EXERCISES.map((visible) => ({ ...owner, ...visible })),
		),
	)("adds $name to a $type", async ({ type, id, exercise }) => {
		await addWorkouts();
		await addExercise(database.db, {
			id: "picked",
			name: "picked",
			...exercise,
		});

		await addSets("user_1", { owner: { type, id } }, [
			{ exerciseId: "picked" },
		]);

		expect(storedPlan({ type, id }).at(-1)?.sets).toMatchObject([
			{ exerciseId: "picked" },
		]);
	});

	it("leaves no group or sets behind when it fails partway", async () => {
		await addWorkouts();
		const before = storedWorkouts();
		database.sqlite.exec(
			"create temp trigger fail_add before insert on workout_sets when new.\"order\" = 2 begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				addSets(
					"user_1",
					{ owner: SESSION },
					Array.from({ length: 3 }, () => ({ exerciseId: "ex_1" })),
				),
			).rejects.toThrow("boom");
		} finally {
			database.sqlite.exec("drop trigger fail_add");
		}

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects when there are no units to fall back to", async () => {
		await addLogged();
		database.sqlite.exec("delete from weight_units");
		const before = storedWorkouts();

		await expect(
			addSets("user_1", { owner: SESSION }, [{ exerciseId: "ex_1" }]),
		).rejects.toMatchObject({ reason: "noUnits" });

		expect(storedWorkouts()).toEqual(before);
	});

	it.each([
		{ name: "a session", target: { owner: SESSION } },
		{ name: "a routine day", target: { owner: DAY } },
		{ name: "a session's set group", target: { setGroupId: "logged_group_2" } },
		{
			name: "a routine day's set group",
			target: { setGroupId: "day_1_group_2" },
		},
	])(
		"rejects adding to another user's workout through $name",
		async ({ target }) => {
			await addWorkouts();
			const before = storedWorkouts();

			await expect(
				addSets("user_2", target, [{ exerciseId: "ex_1" }]),
			).rejects.toMatchObject({ reason: "notOwner" });

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it.each([
		{ name: "a session", target: { owner: SESSION } },
		{ name: "a routine day", target: { owner: DAY } },
		{ name: "a session's set group", target: { setGroupId: "logged_group_2" } },
	])("rejects adding to $name that doesn't exist", async ({ target }) => {
		await expect(
			addSets("user_1", target, [{ exerciseId: "ex_1" }]),
		).rejects.toMatchObject({ reason: "notFound" });

		expect(storedWorkouts().groups).toEqual([]);
	});
});

/** A session and a routine day of `user_1`, each with `SOURCE_PLAN`. */
async function addEditableWorkouts() {
	const { db } = database;
	await addSession(db, {
		id: "logged",
		userId: "user_1",
		startTime: START,
		endTime: null,
		groups: [],
	});
	await addPlan(db, { userId: "user_1", sessionId: "logged" }, SOURCE_PLAN);
	await addSourceDay();
}

const LOGGED: WorkoutOwner = { type: "session", id: "logged" };
const EDITABLE = [LOGGED, DAY];

describe("updateSet", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"changes only the given fields and returns the full $type",
		async (owner) => {
			const [superset, single] = storedPlan(owner);

			const workout = await updateSet("user_1", `${owner.id}_group_2_set_9`, {
				reps: 6,
				completed: false,
			});

			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [
					{ sets: [{ reps: 5 }, { reps: 6, completed: false }] },
					{ sets: [{ reps: 45 }] },
				],
			});
			expect(storedPlan(owner)).toEqual([
				{
					...superset,
					sets: [
						superset?.sets[0],
						{
							...superset?.sets[1],
							reps: 6,
							completed: false,
							updatedAt: expect.any(Date),
						},
					],
				},
				single,
			]);
		},
	);

	it("changes every field that is given", async () => {
		const changes = {
			type: "FAILURE",
			reps: 0,
			repetitionUnitId: "Seconds",
			weight: 0,
			weightUnitId: "lb",
			restTime: 0,
			rpe: 10,
			completed: true,
		} as const;

		await updateSet("user_1", "logged_group_2_set_4", changes);

		expect(storedPlan(LOGGED)[0]?.sets[0]).toMatchObject(changes);
	});

	it("clears the RPE when it is null", async () => {
		await updateSet("user_1", "logged_group_2_set_9", { rpe: null });

		expect(storedPlan(LOGGED)[0]?.sets[1]).toMatchObject({
			rpe: null,
			reps: 12,
		});
	});

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: "logged_group_2_set_9", reason: "notOwner" },
		{ userId: "user_2", id: "day_1_group_2_set_9", reason: "notOwner" },
	])("rejects $id for $userId as $reason", async ({ userId, id, reason }) => {
		const before = storedWorkouts();

		await expect(updateSet(userId, id, { reps: 1 })).rejects.toMatchObject({
			reason,
		});

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("updateSetGroup", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"changes only the given fields and returns the full $type",
		async (owner) => {
			const [superset, single] = storedPlan(owner);

			const workout = await updateSetGroup("user_1", `${owner.id}_group_2`, {
				type: "NORMAL",
			});

			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [
					{ type: "NORMAL", comment: "No rest between exercises" },
					{ type: "NORMAL" },
				],
			});
			expect(storedPlan(owner)).toEqual([
				{ ...superset, type: "NORMAL", updatedAt: expect.any(Date) },
				single,
			]);
		},
	);

	it("changes the comment without changing the type", async () => {
		await updateSetGroup("user_1", "logged_group_2", { comment: "Slow" });

		expect(storedPlan(LOGGED)[0]).toMatchObject({
			type: "SUPERSET",
			comment: "Slow",
		});
	});
});

describe("bulkEditSets", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"changes the given fields of every set in the group and returns the full $type",
		async (owner) => {
			const [superset, single] = storedPlan(owner);

			const workout = await bulkEditSets("user_1", `${owner.id}_group_2`, {
				reps: 8,
				weight: 0,
				rpe: null,
			});

			const changed = { reps: 8, weight: 0, rpe: null };
			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [{ sets: [changed, changed] }, { sets: [{ reps: 45 }] }],
			});
			expect(storedPlan(owner)).toEqual([
				{
					...superset,
					sets: superset?.sets.map((set) => ({
						...set,
						...changed,
						updatedAt: expect.any(Date),
					})),
				},
				single,
			]);
		},
	);

	it("changes units and rest time", async () => {
		const changes = {
			repetitionUnitId: "Seconds",
			weightUnitId: "lb",
			restTime: 45,
		};

		await bulkEditSets("user_1", "logged_group_2", changes);

		expect(storedPlan(LOGGED)[0]?.sets).toMatchObject([changes, changes]);
	});
});

describe("replaceExercise", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"keeps each set's order, values and completed state and returns the full $type",
		async (owner) => {
			const [superset, single] = storedPlan(owner);

			const workout = await replaceExercise(
				"user_1",
				`${owner.id}_group_2`,
				"ex_2",
			);

			const replaced = { exercise: { id: "ex_2" } };
			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [{ sets: [replaced, replaced] }, {}],
			});
			expect(storedPlan(owner)).toEqual([
				{
					...superset,
					sets: superset?.sets.map((set) => ({
						...set,
						exerciseId: "ex_2",
						updatedAt: expect.any(Date),
					})),
				},
				single,
			]);
		},
	);

	it.each(
		EDITABLE.flatMap((owner) =>
			["custom", "missing"].map((exerciseId) => ({ ...owner, exerciseId })),
		),
	)(
		"changes nothing in a $type given $exerciseId, another user's or nonexistent exercise",
		async ({ id, exerciseId }) => {
			await addCustomExercise("user_2");
			const before = storedWorkouts();

			await expect(
				replaceExercise("user_1", `${id}_group_2`, exerciseId),
			).rejects.toMatchObject(EXERCISE_NOT_FOUND);

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it.each(
		EDITABLE.flatMap((owner) =>
			VISIBLE_EXERCISES.map((visible) => ({ ...owner, ...visible })),
		),
	)("accepts $name in a $type", async ({ type, id, exercise }) => {
		await addExercise(database.db, {
			id: "picked",
			name: "picked",
			...exercise,
		});

		await replaceExercise("user_1", `${id}_group_2`, "picked");

		expect(storedPlan({ type, id })[0]?.sets).toMatchObject([
			{ exerciseId: "picked" },
			{ exerciseId: "picked" },
		]);
	});

	const addAssistedExercise = () =>
		addExercise(database.db, {
			id: "assisted",
			name: "assisted",
			loadType: "assisted",
		});

	it("resets only the weights of sets not yet completed in a session given another load type", async () => {
		await addAssistedExercise();
		const [superset, single] = storedPlan(LOGGED);
		const [open, completed] = superset?.sets ?? [];
		const replaced = {
			exerciseId: "assisted",
			updatedAt: expect.any(Date),
		};

		const workout = await replaceExercise(
			"user_1",
			"logged_group_2",
			"assisted",
		);

		expect(workout).toMatchObject({
			setGroups: [{ sets: [{ weight: 0 }, { weight: 22.5 }] }, {}],
		});
		expect(storedPlan(LOGGED)).toEqual([
			{
				...superset,
				sets: [
					{ ...open, ...replaced, weight: 0 },
					{ ...completed, ...replaced },
				],
			},
			single,
		]);
	});

	it("resets every set's weight in a routine day given another load type", async () => {
		await addAssistedExercise();
		const [superset, single] = storedPlan(DAY);

		await replaceExercise("user_1", "day_1_group_2", "assisted");

		expect(storedPlan(DAY)).toEqual([
			{
				...superset,
				sets: superset?.sets.map((set) => ({
					...set,
					exerciseId: "assisted",
					weight: 0,
					updatedAt: expect.any(Date),
				})),
			},
			single,
		]);
	});

	it("resets only the sets of a superset whose load type differs from the new one", async () => {
		await addAssistedExercise();
		// One of the two now holds assistance, the other a lifted load.
		database.db
			.update(schema.workoutSets)
			.set({ exerciseId: "assisted" })
			.where(eq(schema.workoutSets.id, "day_1_group_2_set_4"))
			.run();

		await replaceExercise("user_1", "day_1_group_2", "ex_1");

		expect(storedPlan(DAY)[0]?.sets).toMatchObject([
			{ exerciseId: "ex_1", weight: 0 },
			{ exerciseId: "ex_1", weight: 22.5 },
		]);
	});
});

describe.each([
	{
		operation: "updateSetGroup",
		edit: (userId: string, id: string) =>
			updateSetGroup(userId, id, { comment: "Changed" }),
	},
	{
		operation: "bulkEditSets",
		edit: (userId: string, id: string) => bulkEditSets(userId, id, { reps: 1 }),
	},
	{
		operation: "replaceExercise",
		edit: (userId: string, id: string) => replaceExercise(userId, id, "ex_1"),
	},
	{
		operation: "deleteSetGroup",
		edit: (userId: string, id: string) => deleteSetGroup(userId, id),
	},
])("$operation on a set group it may not change", ({ edit }) => {
	beforeEach(addEditableWorkouts);

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: "logged_group_2", reason: "notOwner" },
		{ userId: "user_2", id: "day_1_group_2", reason: "notOwner" },
	])("rejects $id for $userId as $reason", async ({ userId, id, reason }) => {
		const before = storedWorkouts();

		await expect(edit(userId, id)).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});
});

it("reports a set group it may not change ahead of an exercise it can't use", async () => {
	await addEditableWorkouts();

	await expect(
		replaceExercise("user_2", "logged_group_2", "missing"),
	).rejects.toMatchObject({ reason: "notOwner" });
	await expect(
		addSets("user_2", { setGroupId: "logged_group_2" }, [
			{ exerciseId: "missing" },
		]),
	).rejects.toMatchObject({ reason: "notOwner" });
});

describe.each([
	{
		operation: "bulkEditSets",
		edit: () => bulkEditSets("user_1", "logged_group_2", { reps: 1 }),
	},
	{
		operation: "replaceExercise",
		edit: () => replaceExercise("user_1", "logged_group_2", "ex_1"),
	},
])("$operation when one set can't be updated", ({ edit }) => {
	beforeEach(addEditableWorkouts);

	it("changes no set in the group", async () => {
		const before = storedWorkouts();
		database.sqlite.exec(
			"create temp trigger fail_edit before update on workout_sets when old.id = 'logged_group_2_set_9' begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(edit()).rejects.toThrow("boom");
		} finally {
			database.sqlite.exec("drop trigger fail_edit");
		}

		expect(storedWorkouts()).toEqual(before);
	});
});

/** What a stored plan looks like to a lifter: groups and sets by id, with their order. */
function outline(owner: WorkoutOwner) {
	return storedPlan(owner).map(({ id, order, sets }) => ({
		id,
		order,
		sets: sets.map((set) => [set.id, set.order]),
	}));
}

/** Runs `write` with an SQLite trigger that fails one statement partway through it. */
async function failingOn(when: string, write: () => Promise<unknown>) {
	database.sqlite.exec(
		`create temp trigger fail_write before ${when} begin select raise(abort, 'boom'); end`,
	);
	try {
		await expect(write()).rejects.toThrow("boom");
	} finally {
		database.sqlite.exec("drop trigger fail_write");
	}
}

describe("deleteSet", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"renumbers the sets left in the group and returns the full $type",
		async (owner) => {
			const superset = `${owner.id}_group_2`;

			const workout = await deleteSet("user_1", `${superset}_set_4`);

			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [
					{ id: superset, sets: [{ id: `${superset}_set_9`, order: 0 }] },
					{ id: `${owner.id}_group_7`, sets: [{ reps: 45 }] },
				],
			});
			expect(outline(owner)[0]?.sets).toEqual([[`${superset}_set_9`, 0]]);
		},
	);

	it.each(EDITABLE)(
		"removes a group with its last set and renumbers the groups left in the $type",
		async (owner) => {
			const superset = `${owner.id}_group_2`;
			await deleteSet("user_1", `${superset}_set_4`);

			const workout = await deleteSet("user_1", `${superset}_set_9`);

			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [{ id: `${owner.id}_group_7`, order: 0 }],
			});
			expect(outline(owner)).toMatchObject([
				{ id: `${owner.id}_group_7`, order: 0 },
			]);
		},
	);

	it.each([
		{
			when: "the sets left can't be renumbered",
			id: "logged_group_2_set_4",
			trigger: "update on workout_sets",
		},
		{
			when: "its empty group can't be removed",
			id: "logged_group_7_set_3",
			trigger: "delete on workout_set_groups",
		},
	])("deletes nothing when $when", async ({ id, trigger }) => {
		const before = storedWorkouts();

		await failingOn(trigger, () => deleteSet("user_1", id));

		expect(storedWorkouts()).toEqual(before);
	});

	it.each([
		{ userId: "user_1", id: "missing", reason: "notFound" },
		{ userId: "user_2", id: "logged_group_2_set_9", reason: "notOwner" },
		{ userId: "user_2", id: "day_1_group_2_set_9", reason: "notOwner" },
	])("rejects $id for $userId as $reason", async ({ userId, id, reason }) => {
		const before = storedWorkouts();

		await expect(deleteSet(userId, id)).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("deleteSetGroup", () => {
	beforeEach(addEditableWorkouts);

	it.each(EDITABLE)(
		"removes the group with its sets, renumbers the rest and returns the full $type",
		async (owner) => {
			const workout = await deleteSetGroup("user_1", `${owner.id}_group_2`);

			expect(workout).toMatchObject({
				id: owner.id,
				setGroups: [{ id: `${owner.id}_group_7`, order: 0 }],
			});
			expect(outline(owner)).toMatchObject([
				{ id: `${owner.id}_group_7`, order: 0 },
			]);
			expect(
				storedWorkouts().sets.filter(
					({ setGroupId }) => setGroupId === `${owner.id}_group_2`,
				),
			).toEqual([]);
		},
	);

	it("deletes nothing when the groups left can't be renumbered", async () => {
		const before = storedWorkouts();

		await failingOn("update on workout_set_groups", () =>
			deleteSetGroup("user_1", "logged_group_2"),
		);

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("restoreSet", () => {
	/** Three groups, the middle one holding a single set. */
	const PLAN: SeedPlanGroup[] = [
		{
			order: 0,
			sets: [
				{
					exerciseId: "ex_1",
					order: 0,
					type: "WARMUP",
					reps: 12,
					weight: 45,
					weightUnit: "lb",
					restTime: 60,
					rpe: 6.5,
					completed: true,
				},
				{
					exerciseId: "ex_1",
					order: 1,
					reps: 30,
					repetitionUnit: "Seconds",
					weight: 0,
					restTime: 0,
					rpe: null,
					completed: false,
				},
				{ exerciseId: "ex_1", order: 2, reps: 3, rpe: 10, completed: true },
			],
		},
		{
			order: 1,
			type: "SUPERSET",
			comment: "Slow",
			sets: [{ exerciseId: "ex_2", order: 0, reps: 8, completed: false }],
		},
		{ order: 2, sets: [{ exerciseId: "ex_2", order: 0, reps: 20 }] },
	];

	beforeEach(async () => {
		const { db } = database;
		for (const [id, userId, endTime] of [
			["logged", "user_1", null],
			["finished", "user_1", START],
			["theirs", "user_2", null],
		] as const) {
			await addSession(db, {
				id,
				userId,
				startTime: START,
				endTime,
				groups: [],
			});
			await addPlan(db, { userId, sessionId: id }, PLAN);
		}
		await addRoutineDay(db, { id: DAY.id, userId: "user_1" });
		await addPlan(db, { userId: "user_1", routineDayId: DAY.id }, PLAN);
	});

	/** A workout's plan without the times its rows were saved. */
	function plan(owner: WorkoutOwner) {
		return storedPlan(owner).map(
			({ createdAt: _created, updatedAt: _updated, sets, ...group }) => ({
				...group,
				sets: sets.map(
					({ createdAt: _setCreated, updatedAt: _setUpdated, ...set }) => set,
				),
			}),
		);
	}

	/** What a client captures before it deletes a set, from where the set is now. */
	function capture(owner: WorkoutOwner, setId: string): RestoreSetInput {
		for (const [groupPosition, { sets, ...group }] of plan(owner).entries()) {
			const position = sets.findIndex(({ id }) => id === setId);
			const found = sets[position];
			if (found) {
				const {
					userId: _user,
					setGroupId: _group,
					order: _order,
					...set
				} = found;
				return {
					owner,
					setGroup: {
						id: group.id,
						type: group.type,
						comment: group.comment,
						position: groupPosition,
					},
					set: { ...set, position },
				};
			}
		}
		throw new Error(`no set ${setId}`);
	}

	const inGroup = (owner: WorkoutOwner, group: number, set: number) =>
		`${owner.id}_group_${group}_set_${set}`;
	const FINISHED: WorkoutOwner = { type: "session", id: "finished" };

	describe.each([LOGGED, FINISHED, DAY])("in the $type $id", (owner) => {
		it.each([
			{ name: "first set", group: 0, set: 0 },
			{ name: "middle set", group: 0, set: 1 },
			{ name: "last set", group: 0, set: 2 },
			{ name: "group's only set, with its group", group: 1, set: 0 },
		])(
			"puts the $name back with every value and returns the full workout",
			async ({ group, set }) => {
				const before = plan(owner);
				const id = inGroup(owner, group, set);
				const input = capture(owner, id);
				await deleteSet("user_1", id);
				expect(plan(owner)).not.toEqual(before);

				const workout = await restoreSet("user_1", input);

				expect(plan(owner)).toEqual(before);
				expect(workout).toMatchObject({ id: owner.id, setGroups: before });
			},
		);

		it("changes nothing when the set is already back", async () => {
			const id = inGroup(owner, 0, 1);
			const input = capture(owner, id);
			await deleteSet("user_1", id);
			await restoreSet("user_1", input);
			await updateSet("user_1", id, { reps: 31 });
			const before = storedWorkouts();

			const workout = await restoreSet("user_1", input);

			expect(storedWorkouts()).toEqual(before);
			expect(workout).toMatchObject({ id: owner.id, setGroups: plan(owner) });
		});
	});

	it.each([
		{ name: "last deleted first", undo: [1, 0], ids: [0, 1, 2] },
		{ name: "first deleted first", undo: [0, 1], ids: [1, 0, 2] },
	])(
		"numbers two restored sets without gaps, undoing the $name",
		async ({ undo, ids }) => {
			const inputs: RestoreSetInput[] = [];
			for (const set of [0, 1]) {
				inputs.push(capture(LOGGED, inGroup(LOGGED, 0, set)));
				await deleteSet("user_1", inGroup(LOGGED, 0, set));
			}

			for (const index of undo) {
				await restoreSet("user_1", inputs[index] as RestoreSetInput);
			}

			expect(outline(LOGGED)[0]?.sets).toEqual(
				ids.map((set, order) => [inGroup(LOGGED, 0, set), order]),
			);
		},
	);

	it("puts both sets back in one group when the first restore recreated it", async () => {
		const ids = [0, 1, 2].map((set) => inGroup(LOGGED, 0, set));
		const before = plan(LOGGED);
		const inputs: RestoreSetInput[] = [];
		for (const id of ids) {
			inputs.push(capture(LOGGED, id));
			await deleteSet("user_1", id);
		}
		expect(outline(LOGGED)).toHaveLength(2);

		for (const input of inputs.reverse()) {
			await restoreSet("user_1", input);
		}

		expect(plan(LOGGED)).toEqual(before);
	});

	it("puts the set and its group at the end when their positions are past it", async () => {
		const id = inGroup(LOGGED, 0, 2);
		const input = capture(LOGGED, id);
		await deleteSetGroup("user_1", "logged_group_0");
		await deleteSetGroup("user_1", "logged_group_1");

		await restoreSet("user_1", {
			...input,
			setGroup: { ...input.setGroup, position: 5 },
		});

		expect(outline(LOGGED)).toEqual([
			{
				id: "logged_group_2",
				order: 0,
				sets: [["logged_group_2_set_0", 0]],
			},
			{ id: "logged_group_0", order: 1, sets: [[id, 0]] },
		]);
	});

	it("leaves a group that still exists as it is now", async () => {
		const input = capture(LOGGED, inGroup(LOGGED, 0, 0));
		await deleteSet("user_1", inGroup(LOGGED, 0, 0));
		await updateSetGroup("user_1", "logged_group_0", { comment: "Changed" });

		await restoreSet("user_1", input);

		expect(storedPlan(LOGGED)[0]).toMatchObject({
			order: 0,
			comment: "Changed",
		});
	});

	const theirs: WorkoutOwner = { type: "session", id: "theirs" };
	it.each([
		{
			name: "another user's workout",
			change: { owner: theirs },
			reason: "notOwner",
		},
		{
			name: "a missing workout",
			change: { owner: { type: "session", id: "missing" } },
			reason: "notFound",
		},
		{
			name: "a session's id given as a routine day's",
			change: { owner: { type: "routineDay", id: "logged" } },
			reason: "notFound",
		},
		{
			name: "a set id in another user's workout",
			change: { set: { id: inGroup(theirs, 0, 0) } },
			reason: "notOwner",
		},
		{
			name: "a set id in another workout",
			change: { set: { id: inGroup(DAY, 0, 0) } },
			reason: "invalid",
		},
		{
			name: "a group id in another user's workout",
			change: { setGroup: { id: "theirs_group_0" } },
			reason: "notOwner",
		},
		{
			name: "a group id in another workout",
			change: { setGroup: { id: "finished_group_0" } },
			reason: "invalid",
		},
	] as const)("rejects $name as $reason", async ({ change, reason }) => {
		const id = inGroup(LOGGED, 0, 0);
		const input = capture(LOGGED, id);
		await deleteSet("user_1", id);
		const before = storedWorkouts();

		await expect(
			restoreSet("user_1", {
				...input,
				...("owner" in change ? { owner: change.owner } : {}),
				set: { ...input.set, ...("set" in change ? change.set : {}) },
				setGroup: {
					...input.setGroup,
					...("setGroup" in change ? change.setGroup : {}),
				},
			}),
		).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects another user's custom exercise, but not an archived one", async () => {
		const { db } = database;
		await addExercise(db, {
			id: "their_exercise",
			name: "Theirs",
			createdByUserId: "user_2",
		});
		await addExercise(db, {
			id: "archived",
			name: "Archived",
			archivedAt: START,
		});
		const id = inGroup(LOGGED, 0, 0);
		const input = capture(LOGGED, id);
		await deleteSet("user_1", id);
		const before = storedWorkouts();

		await expect(
			restoreSet("user_1", {
				...input,
				set: { ...input.set, exerciseId: "their_exercise" },
			}),
		).rejects.toMatchObject({ reason: "notFound" });
		expect(storedWorkouts()).toEqual(before);

		await restoreSet("user_1", {
			...input,
			set: { ...input.set, exerciseId: "archived" },
		});
		expect(storedPlan(LOGGED)[0]?.sets[0]).toMatchObject({
			id,
			exerciseId: "archived",
		});
	});

	it.each([
		{ step: "the set", trigger: "insert on workout_sets" },
		{ step: "the later groups", trigger: "update on workout_set_groups" },
	])("restores nothing when $step can't be saved", async ({ trigger }) => {
		const id = inGroup(LOGGED, 1, 0);
		const input = capture(LOGGED, id);
		await deleteSet("user_1", id);
		const before = storedWorkouts();

		await failingOn(trigger, () => restoreSet("user_1", input));

		expect(storedWorkouts()).toEqual(before);
	});
});

/** Three set groups and, in the first, three sets, with gaps in both orders. */
const REORDER_PLAN: SeedPlanGroup[] = [
	{ order: 8, sets: [{ exerciseId: "ex_1", order: 0 }] },
	{
		order: 1,
		sets: [
			{ exerciseId: "ex_1", order: 5 },
			{ exerciseId: "ex_1", order: 2 },
			{ exerciseId: "ex_1", order: 9 },
		],
	},
	{ order: 4, sets: [{ exerciseId: "ex_2", order: 0 }] },
];

/** A session and a routine day of `user_1`, and a session of `user_2`, with the same plan. */
async function addReorderWorkouts() {
	const { db } = database;
	for (const [id, userId] of [
		["logged", "user_1"],
		["other", "user_1"],
		["theirs", "user_2"],
	] as const) {
		await addSession(db, { id, userId, startTime: START, groups: [] });
		await addPlan(db, { userId, sessionId: id }, REORDER_PLAN);
	}
	await addRoutineDay(db, { id: DAY.id, userId: "user_1" });
	await addPlan(db, { userId: "user_1", routineDayId: DAY.id }, REORDER_PLAN);
}

/** Runs `operation` with a trigger that fails the update giving a row order 2. */
async function failingPartway(
	table: "workout_set_groups" | "workout_sets",
	operation: () => Promise<unknown>,
) {
	database.sqlite.exec(
		`create temp trigger fail_reorder before update on ${table} when new."order" = 2 begin select raise(abort, 'boom'); end`,
	);
	try {
		await expect(operation()).rejects.toThrow("boom");
	} finally {
		database.sqlite.exec("drop trigger fail_reorder");
	}
}

const WORKOUTS: WorkoutOwner[] = [{ type: "session", id: "logged" }, DAY];

/** The id and order of each set group or set. */
const idsAndOrders = (rows: Array<{ id: string; order: number }> = []) =>
	rows.map(({ id, order }) => [id, order]);

describe("reorderSetGroups", () => {
	beforeEach(addReorderWorkouts);

	describe.each(WORKOUTS)("in a $type", (owner) => {
		const group = (order: number) => `${owner.id}_group_${order}`;

		it("returns the full workout in the new order, numbered from 0", async () => {
			const workout = await reorderSetGroups("user_1", [
				group(4),
				group(8),
				group(1),
			]);

			expect(workout?.id).toBe(owner.id);
			expect(idsAndOrders(workout?.setGroups)).toEqual([
				[group(4), 0],
				[group(8), 1],
				[group(1), 2],
			]);
			expect(workout?.setGroups[2]?.sets).toHaveLength(3);
			expect(idsAndOrders(storedPlan(owner))).toEqual(
				idsAndOrders(workout?.setGroups),
			);
		});

		it("skips ids that don't exist and keeps unlisted groups in order after the listed ones", async () => {
			const workout = await reorderSetGroups("user_1", ["gone", group(8)]);

			expect(idsAndOrders(workout?.setGroups)).toEqual([
				[group(8), 0],
				[group(1), 1],
				[group(4), 2],
			]);
		});
	});

	it.each([
		{ name: "a repeated id", ids: ["logged_group_1"], reason: "invalid" },
		{
			name: "another workout's group",
			ids: ["other_group_4"],
			reason: "invalid",
		},
		{
			name: "a routine day's group",
			ids: ["day_1_group_4"],
			reason: "invalid",
		},
		{
			name: "another user's group",
			ids: ["theirs_group_4"],
			reason: "notOwner",
		},
	])("rejects $name and changes nothing", async ({ ids, reason }) => {
		const before = storedWorkouts();

		await expect(
			reorderSetGroups("user_1", ["logged_group_4", "logged_group_1", ...ids]),
		).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});

	it("rejects when none of the groups exist", async () => {
		await expect(
			reorderSetGroups("user_1", ["gone", "also_gone"]),
		).rejects.toMatchObject({ reason: "notFound" });
	});

	it("keeps the original order when it fails partway", async () => {
		const before = storedWorkouts();

		await failingPartway("workout_set_groups", () =>
			reorderSetGroups("user_1", [
				"logged_group_8",
				"logged_group_4",
				"logged_group_1",
			]),
		);

		expect(storedWorkouts()).toEqual(before);
	});
});

describe("reorderSets", () => {
	beforeEach(addReorderWorkouts);

	describe.each(WORKOUTS)("in a $type", (owner) => {
		const groupId = `${owner.id}_group_1`;
		const set = (order: number) => `${groupId}_set_${order}`;

		it("returns the full workout in the new order, numbered from 0", async () => {
			const workout = await reorderSets("user_1", groupId, [
				set(9),
				set(2),
				set(5),
			]);

			expect(workout?.id).toBe(owner.id);
			expect(workout?.setGroups).toHaveLength(3);
			expect(idsAndOrders(workout?.setGroups[0]?.sets)).toEqual([
				[set(9), 0],
				[set(2), 1],
				[set(5), 2],
			]);
			expect(idsAndOrders(storedPlan(owner)[0]?.sets)).toEqual(
				idsAndOrders(workout?.setGroups[0]?.sets),
			);
		});

		it("skips ids that don't exist and keeps unlisted sets in order after the listed ones", async () => {
			const workout = await reorderSets("user_1", groupId, ["gone", set(9)]);

			expect(idsAndOrders(workout?.setGroups[0]?.sets)).toEqual([
				[set(9), 0],
				[set(2), 1],
				[set(5), 2],
			]);
		});
	});

	it.each([
		{ name: "a repeated id", id: "logged_group_1_set_9", reason: "invalid" },
		{
			name: "another group's set",
			id: "logged_group_4_set_0",
			reason: "notOwner",
		},
		{
			name: "another workout's set",
			id: "other_group_1_set_2",
			reason: "notOwner",
		},
		{
			name: "another user's set",
			id: "theirs_group_1_set_2",
			reason: "notOwner",
		},
	])("rejects $name and changes nothing", async ({ id, reason }) => {
		const before = storedWorkouts();

		await expect(
			reorderSets("user_1", "logged_group_1", ["logged_group_1_set_9", id]),
		).rejects.toMatchObject({ reason });

		expect(storedWorkouts()).toEqual(before);
	});

	it.each(["theirs_group_1", "gone"])(
		"rejects the set group %s as not the user's",
		async (setGroupId) => {
			const before = storedWorkouts();

			await expect(
				reorderSets("user_1", setGroupId, ["logged_group_1_set_9"]),
			).rejects.toMatchObject({ reason: "notOwner" });

			expect(storedWorkouts()).toEqual(before);
		},
	);

	it("keeps the original order when it fails partway", async () => {
		const before = storedWorkouts();

		await failingPartway("workout_sets", () =>
			reorderSets("user_1", "logged_group_1", [
				"logged_group_1_set_2",
				"logged_group_1_set_5",
				"logged_group_1_set_9",
			]),
		);

		expect(storedWorkouts()).toEqual(before);
	});
});
