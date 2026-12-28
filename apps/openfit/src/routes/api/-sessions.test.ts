import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addPlan,
	addProfile,
	addRoutineDay,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import SessionsRoute from "@/routes/api/sessions";
import SessionRoute from "@/routes/api/sessions.$id";
import FinishRoute from "@/routes/api/sessions.$id.finish";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

const listHandlers = SessionsRoute.options.server?.handlers as unknown as {
	GET: Handler;
	POST: Handler;
};
const idHandlers = SessionRoute.options.server?.handlers as unknown as {
	GET: Handler;
	PATCH: Handler;
	DELETE: Handler;
};
const finishHandlers = FinishRoute.options.server?.handlers as unknown as {
	POST: Handler;
};

async function call(
	handler: Handler,
	method: string,
	path: string,
	{ id = "", body }: { id?: string; body?: unknown } = {},
) {
	const response = await handler({
		request: new Request(`http://localhost${path}`, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

const list = (query = "") =>
	call(listHandlers.GET, "GET", `/api/sessions${query}`);
const create = (body: unknown) =>
	call(listHandlers.POST, "POST", "/api/sessions", { body });
const read = (id: string) =>
	call(idHandlers.GET, "GET", `/api/sessions/${id}`, { id });
const update = (id: string, body: unknown) =>
	call(idHandlers.PATCH, "PATCH", `/api/sessions/${id}`, { id, body });
const remove = (id: string) =>
	call(idHandlers.DELETE, "DELETE", `/api/sessions/${id}`, { id });
const finish = (
	id: string,
	body: unknown = { endTime: END.getTime(), notes: "" },
) =>
	call(finishHandlers.POST, "POST", `/api/sessions/${id}/finish`, { id, body });

const START = new Date("2026-04-12T10:00:00.000Z");
const END = new Date("2026-04-12T11:00:00.000Z");
const NOT_OWNER = { status: 403, body: { error: "Unauthorized" } };
const NOT_FOUND = { status: 404, body: { error: "Session not found" } };
const IN_PROGRESS = {
	status: 409,
	body: { error: "A workout is already in progress" },
};

const INVALID_BODY_WEIGHTS = [
	{ request: "zero", body: { bodyWeight: 0, bodyWeightUnit: "kg" } },
	{
		request: "a negative one",
		body: { bodyWeight: -80, bodyWeightUnit: "kg" },
	},
	{ request: "a value without a unit", body: { bodyWeight: 80 } },
	{
		request: "a cleared value with a unit",
		body: { bodyWeight: null, bodyWeightUnit: "kg" },
	},
	{
		request: "another unit",
		body: { bodyWeight: 12, bodyWeightUnit: "stone" },
	},
];

/** Gives `userId` a workout in progress. */
const addActiveSession = (id = "active", userId = "user_1") =>
	addSession(database.db, {
		id,
		userId,
		startTime: START,
		endTime: null,
		groups: [],
	});

function sessionIds(): string[] {
	return database.db
		.select({ id: schema.workoutSessions.id })
		.from(schema.workoutSessions)
		.all()
		.map(({ id }) => id);
}

/** Runs `action` while every write of `kind` to the sessions table fails. */
async function whileSessionWritesFail<T>(
	kind: "insert" | "update" | "delete",
	action: () => Promise<T>,
): Promise<T> {
	const { sqlite } = database;
	sqlite.exec(
		`create temp trigger fail_session before ${kind} on workout_sessions begin select raise(abort, 'boom'); end`,
	);
	try {
		return await action();
	} finally {
		sqlite.exec("drop trigger fail_session");
	}
}

beforeEach(async () => {
	const { db, reset } = database;
	reset();
	await seedReferenceData(db);
	await addSession(db, {
		id: "mine",
		userId: "user_1",
		name: "Push",
		startTime: START,
		groups: [[{ exerciseId: "ex_1", order: 0 }]],
	});
	await addSession(db, {
		id: "theirs",
		userId: "user_2",
		startTime: START,
		groups: [],
	});
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database.close());

describe("sign-in", () => {
	it.each([
		{ route: "GET /api/sessions", request: () => list() },
		{ route: "POST /api/sessions", request: () => create({ name: "New" }) },
		{ route: "GET /api/sessions/:id", request: () => read("mine") },
		{
			route: "PATCH /api/sessions/:id",
			request: () => update("mine", { name: "New" }),
		},
		{ route: "DELETE /api/sessions/:id", request: () => remove("mine") },
		{ route: "POST /api/sessions/:id/finish", request: () => finish("mine") },
	])("$route returns 401 when signed out", async ({ request }) => {
		fixture.getSession.mockResolvedValue(null);

		await expect(request()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});

		expect(sessionIds()).toEqual(["mine", "theirs"]);
	});
});

describe("GET /api/sessions", () => {
	it("returns the user's full sessions, newest first", async () => {
		await addSession(database.db, {
			id: "newer",
			userId: "user_1",
			startTime: END,
			groups: [],
		});

		const { status, body } = await list();

		expect(status).toBe(200);
		expect(body).toMatchObject([
			{ id: "newer", setGroups: [] },
			{
				id: "mine",
				setGroups: [{ sets: [{ exercise: { id: "ex_1", name: "ex_1" } }] }],
			},
		]);
		for (const session of body) {
			await expect(read(session.id)).resolves.toEqual({
				status: 200,
				body: session,
			});
		}
	});

	it("returns summaries of sessions that start within a date range, newest first and end excluded", async () => {
		const { db } = database;
		for (const session of [
			{ id: "before", startTime: new Date(START.getTime() - 1000) },
			{
				id: "later",
				name: "Pull",
				notes: "Felt strong",
				impression: 4,
				startTime: new Date(END.getTime() - 1000),
				endTime: null,
			},
			{ id: "at_end", startTime: END },
		]) {
			await addSession(db, { ...session, userId: "user_1", groups: [] });
		}
		await db.update(schema.workoutSessions).set({ createdAt: START });

		const { status, body } = await list(
			`?startDate=${START.getTime()}&endDate=${END.getTime()}`,
		);

		expect(status).toBe(200);
		expect(body).toStrictEqual([
			{
				id: "later",
				createdAt: "2026-04-12T10:00:00.000Z",
				name: "Pull",
				startTime: "2026-04-12T10:59:59.000Z",
				endTime: null,
				impression: 4,
				notes: "Felt strong",
			},
			{
				id: "mine",
				createdAt: "2026-04-12T10:00:00.000Z",
				name: "Push",
				startTime: "2026-04-12T10:00:00.000Z",
				endTime: "2026-04-12T11:00:00.000Z",
				impression: null,
				notes: "",
			},
		]);
	});

	it("rejects an incomplete date range", async () => {
		await expect(list("?startDate=1735689600000")).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid query parameters" },
		});
	});
});

describe("when sessions can't be loaded", () => {
	beforeEach(() => {
		database.sqlite.exec("alter table workout_sessions rename to hidden");
	});
	afterEach(() => {
		database.sqlite.exec("alter table hidden rename to workout_sessions");
	});

	it("returns 500 from the list and from a single session", async () => {
		await expect(list()).resolves.toEqual({
			status: 500,
			body: { error: "Failed to fetch sessions" },
		});
		await expect(read("mine")).resolves.toEqual({
			status: 500,
			body: { error: "Failed to fetch session" },
		});
	});
});

describe("POST /api/sessions", () => {
	it("starts a session from a routine day and returns it in full", async () => {
		const { db } = database;
		await addRoutineDay(db, {
			id: "day",
			userId: "user_1",
			description: "Leg day",
		});
		await addPlan(db, { userId: "user_1", routineDayId: "day" }, [
			{ order: 0, sets: [{ exerciseId: "ex_2", order: 0, reps: 8 }] },
		]);

		const { status, body } = await create({ templateId: "day" });

		expect(status).toBe(201);
		expect(body).toMatchObject({
			name: "Leg day",
			templateId: "day",
			setGroups: [
				{ sets: [{ exercise: { id: "ex_2" }, reps: 8, completed: false }] },
			],
		});
		await expect(read(body.id)).resolves.toEqual({ status: 200, body });
	});

	it("maps a missing routine day to 404 and another user's to 403", async () => {
		await addRoutineDay(database.db, { id: "their_day", userId: "user_2" });

		await expect(create({ templateId: "missing" })).resolves.toEqual({
			status: 404,
			body: { error: "Template not found" },
		});
		await expect(create({ templateId: "their_day" })).resolves.toEqual(
			NOT_OWNER,
		);

		expect(sessionIds()).toEqual(["mine", "theirs"]);
	});

	it("returns 400 without a name or routine day, and for an invalid body", async () => {
		await expect(create({ notes: "just notes" })).resolves.toEqual({
			status: 400,
			body: { error: "Name is required when no template is provided" },
		});
		await expect(create({ impression: 6 })).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
	});

	it.each([
		{ endTime: "omitted", body: {} },
		{ endTime: "0", body: { endTime: 0 } },
		{ endTime: "not a date", body: { endTime: "later" } },
	])(
		"rejects a second workout, with its end time $endTime, and inserts nothing",
		async ({ body }) => {
			await addActiveSession();
			await addRoutineDay(database.db, { id: "day", userId: "user_1" });
			await addPlan(database.db, { userId: "user_1", routineDayId: "day" }, [
				{ order: 0, sets: [{ exerciseId: "ex_2", order: 0 }] },
			]);
			const planRows = () => ({
				groups: database.db.select().from(schema.workoutSetGroups).all(),
				sets: database.db.select().from(schema.workoutSets).all(),
			});
			const before = planRows();

			await expect(create({ ...body, templateId: "day" })).resolves.toEqual(
				IN_PROGRESS,
			);

			expect(sessionIds().toSorted()).toEqual(["active", "mine", "theirs"]);
			expect(planRows()).toEqual(before);
		},
	);

	it("accepts only one of two workouts started at once", async () => {
		const responses = await Promise.all([
			create({ name: "First tab" }),
			create({ name: "Second tab" }),
		]);

		expect(responses.map(({ status }) => status).toSorted()).toEqual([
			201, 409,
		]);
		expect(sessionIds()).toHaveLength(3);
	});

	it("logs a finished session while a workout is in progress", async () => {
		await addActiveSession();

		await expect(
			create({ name: "Yesterday", endTime: END.getTime() }),
		).resolves.toMatchObject({ status: 201 });
	});

	it("starts a workout while only another user has one in progress", async () => {
		await addActiveSession("their_active", "user_2");

		await expect(create({ name: "New" })).resolves.toMatchObject({
			status: 201,
		});
	});

	it("returns 500 when saving fails", async () => {
		await expect(
			whileSessionWritesFail("insert", () => create({ name: "New" })),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to create session" },
		});
	});
});

describe("a new session's body weight", () => {
	beforeEach(async () => {
		await addProfile(database.db, "user_1", "lb", null, {
			bodyWeight: 80.5,
			bodyWeightUnit: "kg",
		});
	});

	const profile = () =>
		database.db.query.userProfiles.findFirst({
			columns: { bodyWeight: true, bodyWeightUnit: true },
		});

	it.each([
		{ session: "a workout started now", body: { name: "New" } },
		{ session: "a routine day", body: { templateId: "day" } },
		{
			session: "a past workout",
			body: { name: "Past", endTime: END.getTime() },
		},
	])("is copied from the profile for $session", async ({ body }) => {
		await addRoutineDay(database.db, { id: "day", userId: "user_1" });

		await expect(create(body)).resolves.toMatchObject({
			status: 201,
			body: { bodyWeight: 80.5, bodyWeightUnit: "kg" },
		});
	});

	it.each([
		{ request: "a value", given: { bodyWeight: 180, bodyWeightUnit: "lb" } },
		{ request: "none", given: { bodyWeight: null, bodyWeightUnit: null } },
	])(
		"is the requested one for $request, leaving the profile alone",
		async ({ given }) => {
			await expect(create({ name: "New", ...given })).resolves.toMatchObject({
				status: 201,
				body: given,
			});

			await expect(profile()).resolves.toEqual({
				bodyWeight: 80.5,
				bodyWeightUnit: "kg",
			});
		},
	);

	it("is blank when the profile has none, and never another user's", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "user_2" } });
		await expect(create({ name: "No profile" })).resolves.toMatchObject({
			body: { bodyWeight: null, bodyWeightUnit: null },
		});

		await addProfile(database.db, "user_2", "kg");
		await expect(
			create({ name: "Blank", endTime: END.getTime() }),
		).resolves.toMatchObject({
			body: { bodyWeight: null, bodyWeightUnit: null },
		});
	});

	it.each(INVALID_BODY_WEIGHTS)("is rejected for $request", async (invalid) => {
		await expect(
			create({ name: "New", ...invalid.body }),
		).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
		expect(sessionIds()).toEqual(["mine", "theirs"]);
	});
});

describe("GET /api/sessions/:id", () => {
	it("returns an owned session in full", async () => {
		await expect(read("mine")).resolves.toMatchObject({
			status: 200,
			body: {
				id: "mine",
				name: "Push",
				setGroups: [{ sets: [{ exercise: { id: "ex_1" } }] }],
			},
		});
	});

	it("returns every field of a session, its set groups and sets, hiding another user's exercise", async () => {
		const { db } = database;
		await addRoutineDay(db, { id: "day", userId: "user_1" });
		await addSession(db, {
			id: "full",
			userId: "user_1",
			name: "Chest",
			notes: "Felt strong",
			impression: 4,
			templateId: "day",
			bodyWeight: 80.5,
			bodyWeightUnit: "kg",
			startTime: START,
			endTime: END,
			groups: [],
		});
		await addExercise(db, {
			id: "custom",
			name: "Cable fly",
			createdByUserId: "user_1",
			force: "push",
			level: "expert",
			mechanic: "isolation",
			equipment: "Cable",
			archivedAt: END,
		});
		await addExercise(db, {
			id: "private",
			name: "Their fly",
			createdByUserId: "user_2",
		});
		await db.insert(schema.exerciseImages).values({
			id: "image",
			exerciseId: "custom",
			path: "fly.webp",
			order: 0,
		});
		await addPlan(db, { userId: "user_1", sessionId: "full" }, [
			{
				order: 0,
				type: "SUPERSET",
				comment: "No rest",
				sets: [
					{
						exerciseId: "custom",
						order: 0,
						type: "WARMUP",
						reps: 12,
						weight: 22.5,
						restTime: 90,
						rpe: 8.5,
					},
					{ exerciseId: "private", order: 1, completed: false },
				],
			},
		]);
		const timestamps = { createdAt: START, updatedAt: END };
		for (const table of [
			schema.workoutSessions,
			schema.workoutSetGroups,
			schema.workoutSets,
			schema.exercises,
		]) {
			await db.update(table).set(timestamps);
		}
		for (const table of [schema.repetitionUnits, schema.weightUnits]) {
			await db.update(table).set({ createdAt: START });
		}

		const { status, body } = await read("full");

		const serialized = {
			createdAt: "2026-04-12T10:00:00.000Z",
			updatedAt: "2026-04-12T11:00:00.000Z",
		};
		const units = {
			repetitionUnitId: "Repetitions",
			repetitionUnit: {
				id: "Repetitions",
				name: "Repetitions",
				createdAt: serialized.createdAt,
			},
			weightUnitId: "kg",
			weightUnit: { id: "kg", name: "kg", createdAt: serialized.createdAt },
		};
		expect(status).toBe(200);
		expect(body).toStrictEqual({
			id: "full",
			userId: "user_1",
			name: "Chest",
			notes: "Felt strong",
			impression: 4,
			startTime: "2026-04-12T10:00:00.000Z",
			endTime: "2026-04-12T11:00:00.000Z",
			templateId: "day",
			bodyWeight: 80.5,
			bodyWeightUnit: "kg",
			...serialized,
			setGroups: [
				{
					id: "full_group_0",
					userId: "user_1",
					routineDayId: null,
					sessionId: "full",
					type: "SUPERSET",
					order: 0,
					comment: "No rest",
					...serialized,
					sets: [
						{
							id: "full_group_0_set_0",
							userId: "user_1",
							setGroupId: "full_group_0",
							exerciseId: "custom",
							type: "WARMUP",
							order: 0,
							reps: 12,
							weight: 22.5,
							restTime: 90,
							rpe: 8.5,
							completed: true,
							...serialized,
							...units,
							exercise: {
								id: "custom",
								name: "Cable fly",
								equipmentId: "Cable",
								force: "push",
								level: "expert",
								mechanic: "isolation",
								loadType: "external",
								categoryId: "strength",
								createdByUserId: "user_1",
								builtIn: false,
								archivedAt: "2026-04-12T11:00:00.000Z",
								...serialized,
								imageUrl: "fly.webp",
							},
						},
						{
							id: "full_group_0_set_1",
							userId: "user_1",
							setGroupId: "full_group_0",
							exerciseId: "private",
							type: "NORMAL",
							order: 1,
							reps: 5,
							weight: 100,
							restTime: 0,
							rpe: null,
							completed: false,
							...serialized,
							...units,
							exercise: null,
						},
					],
				},
			],
		});
	});

	it("returns 404 for a missing session and 403 for another user's", async () => {
		await expect(read("missing")).resolves.toEqual(NOT_FOUND);
		await expect(read("theirs")).resolves.toEqual(NOT_OWNER);
	});
});

describe("PATCH /api/sessions/:id", () => {
	it("trims text, clears the end time and returns the full session", async () => {
		const { status, body } = await update("mine", {
			name: "  Evening push  ",
			notes: "  Felt strong  ",
			endTime: 0,
		});

		expect(status).toBe(200);
		expect(body).toMatchObject({
			name: "Evening push",
			notes: "Felt strong",
			startTime: START.toISOString(),
			endTime: null,
			setGroups: [{ sets: [{ exercise: { id: "ex_1" } }] }],
		});
		await expect(read("mine")).resolves.toEqual({ status: 200, body });
	});

	it("returns 404 for a missing session, 403 for another user's and 400 for an empty body", async () => {
		await expect(update("missing", { name: "New" })).resolves.toEqual(
			NOT_FOUND,
		);
		await expect(update("theirs", { name: "New" })).resolves.toEqual(NOT_OWNER);
		await expect(update("mine", {})).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
	});

	it.each([{ endTime: 0 }, { endTime: "later" }])(
		"rejects reopening a session with endTime $endTime while another is in progress",
		async ({ endTime }) => {
			await addActiveSession();
			const before = await read("mine");

			await expect(
				update("mine", { name: "Reopened", endTime }),
			).resolves.toEqual(IN_PROGRESS);

			await expect(read("mine")).resolves.toEqual(before);
		},
	);

	it("edits the workout in progress, including an end time of 0", async () => {
		await addActiveSession();

		await expect(
			update("active", { name: "Renamed", endTime: 0 }),
		).resolves.toMatchObject({
			status: 200,
			body: { name: "Renamed", endTime: null },
		});
	});

	it("edits a finished session while a workout is in progress", async () => {
		await addActiveSession();

		await expect(
			update("mine", { name: "Renamed", endTime: END.getTime() }),
		).resolves.toMatchObject({ status: 200, body: { name: "Renamed" } });
		await expect(update("mine", { notes: "Strong" })).resolves.toMatchObject({
			status: 200,
		});
	});

	// Sessions like these were stored before a second one was rejected.
	it("keeps each of two existing workouts in progress editable", async () => {
		await addActiveSession();
		await addActiveSession("duplicate");

		await expect(update("active", { endTime: 0 })).resolves.toMatchObject({
			status: 200,
		});
	});

	it("reopens a session while only another user has one in progress", async () => {
		await addActiveSession("their_active", "user_2");

		await expect(update("mine", { endTime: 0 })).resolves.toMatchObject({
			status: 200,
			body: { endTime: null },
		});
	});

	it.each([
		{ session: "a finished session", id: "mine" },
		{ session: "the workout in progress", id: "active" },
	])("sets, changes and clears the body weight of $session", async ({ id }) => {
		await addActiveSession();

		for (const bodyWeight of [
			{ bodyWeight: 80.5, bodyWeightUnit: "kg" },
			{ bodyWeight: 180, bodyWeightUnit: "lb" },
			{ bodyWeight: null, bodyWeightUnit: null },
		]) {
			await expect(update(id, bodyWeight)).resolves.toMatchObject({
				status: 200,
				body: bodyWeight,
			});
			await expect(read(id)).resolves.toMatchObject({ body: bodyWeight });
		}
	});

	it("keeps the body weight when the dates change, whatever the profile says", async () => {
		await addProfile(database.db, "user_1", "lb", null, {
			bodyWeight: 200,
			bodyWeightUnit: "lb",
		});
		await update("mine", { bodyWeight: 80.5, bodyWeightUnit: "kg" });

		await expect(
			update("mine", {
				startTime: START.getTime() - 86_400_000,
				endTime: END.getTime() - 86_400_000,
			}),
		).resolves.toMatchObject({
			status: 200,
			body: { bodyWeight: 80.5, bodyWeightUnit: "kg" },
		});
	});

	it.each(INVALID_BODY_WEIGHTS)(
		"rejects $request as a body weight and changes nothing",
		async ({ body }) => {
			const before = await read("mine");

			await expect(
				update("mine", { name: "Changed", ...body }),
			).resolves.toMatchObject({
				status: 400,
				body: { error: "Invalid request body" },
			});

			await expect(read("mine")).resolves.toEqual(before);
		},
	);

	it("returns 500 when saving fails", async () => {
		await expect(
			whileSessionWritesFail("update", () => update("mine", { name: "New" })),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to update session" },
		});
	});
});

describe("POST /api/sessions/:id/finish", () => {
	beforeEach(() =>
		addSession(database.db, {
			id: "active",
			userId: "user_1",
			name: "Pull",
			startTime: START,
			endTime: null,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		}),
	);

	it("finishes the session, saves its routine and returns the full session", async () => {
		const { status, body } = await finish("active", {
			endTime: END.getTime(),
			notes: "  Felt strong  ",
			impression: 4,
			routine: { action: "create", name: "Pull day" },
		});

		expect(status).toBe(200);
		expect(body).toMatchObject({
			id: "active",
			endTime: END.toISOString(),
			notes: "Felt strong",
			impression: 4,
			setGroups: [{ sets: [{ exercise: { id: "ex_1" } }] }],
		});
		await expect(read("active")).resolves.toEqual({ status: 200, body });
		expect(database.db.select().from(schema.routines).all()).toMatchObject([
			{ userId: "user_1", name: "Pull day" },
		]);
	});

	it("returns 404 for a missing session and 403 for another user's", async () => {
		await expect(finish("missing")).resolves.toEqual(NOT_FOUND);
		await expect(finish("theirs")).resolves.toEqual(NOT_OWNER);
	});

	it("returns 400 without a routine day to update, and for an invalid body", async () => {
		await expect(
			finish("active", {
				endTime: END.getTime(),
				notes: "",
				routine: { action: "update" },
			}),
		).resolves.toEqual({
			status: 400,
			body: { error: "Session is not linked to a routine template" },
		});
		await expect(finish("active", {})).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});

		await expect(read("active")).resolves.toMatchObject({
			body: { endTime: null },
		});
	});

	it("returns 500 when saving fails", async () => {
		await expect(
			whileSessionWritesFail("update", () => finish("active")),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to finish session" },
		});
	});
	describe("with a body weight", () => {
		const GIVEN = { bodyWeight: 80.5, bodyWeightUnit: "kg" };
		const BLANK = { bodyWeight: null, bodyWeightUnit: null };
		const BODY = { endTime: END.getTime(), notes: "" };

		const profile = (userId = "user_1") =>
			database.db.query.userProfiles.findFirst({
				columns: { bodyWeight: true, bodyWeightUnit: true },
				where: eq(schema.userProfiles.userId, userId),
			});

		it("saves it on the session and on a profile that has none", async () => {
			await addProfile(database.db, "user_1", "lb");
			await addProfile(database.db, "user_2", "lb");

			await expect(
				finish("active", { ...BODY, ...GIVEN }),
			).resolves.toMatchObject({ status: 200, body: GIVEN });

			await expect(read("active")).resolves.toMatchObject({ body: GIVEN });
			await expect(profile()).resolves.toEqual(GIVEN);
			await expect(profile("user_2")).resolves.toEqual(BLANK);
		});

		it("never overwrites the profile's", async () => {
			const saved = { bodyWeight: 180, bodyWeightUnit: "lb" } as const;
			await addProfile(database.db, "user_1", "lb", null, saved);

			await expect(
				finish("active", { ...BODY, ...GIVEN }),
			).resolves.toMatchObject({ status: 200, body: GIVEN });

			await expect(profile()).resolves.toEqual(saved);
		});

		it("saves none when left out", async () => {
			await addProfile(database.db, "user_1", "lb");

			await expect(finish("active", BODY)).resolves.toMatchObject({
				status: 200,
				body: BLANK,
			});

			await expect(profile()).resolves.toEqual(BLANK);
		});

		it("saves it once when the finish is repeated", async () => {
			await addProfile(database.db, "user_1", "lb");
			const first = await finish("active", { ...BODY, ...GIVEN });

			await expect(
				finish("active", { ...BODY, ...GIVEN }),
			).resolves.toMatchObject({ status: 200, body: GIVEN });

			expect(first.status).toBe(200);
			await expect(profile()).resolves.toEqual(GIVEN);
		});

		it("saves neither when the finish fails", async () => {
			await addProfile(database.db, "user_1", "lb");

			await expect(
				finish("active", {
					...BODY,
					...GIVEN,
					routine: { action: "update" },
				}),
			).resolves.toMatchObject({ status: 400 });

			await expect(read("active")).resolves.toMatchObject({
				body: { endTime: null, ...BLANK },
			});
			await expect(profile()).resolves.toEqual(BLANK);
		});

		it("doesn't finish when the profile can't be saved", async () => {
			await addProfile(database.db, "user_1", "lb");
			database.sqlite.exec(
				"create temp trigger fail_profile before update on user_profiles begin select raise(abort, 'boom'); end",
			);

			try {
				await expect(
					finish("active", { ...BODY, ...GIVEN }),
				).resolves.toMatchObject({ status: 500 });
			} finally {
				database.sqlite.exec("drop trigger fail_profile");
			}

			await expect(read("active")).resolves.toMatchObject({
				body: { endTime: null, ...BLANK },
			});
		});

		it.each(INVALID_BODY_WEIGHTS)(
			"is rejected for $request",
			async (invalid) => {
				await addProfile(database.db, "user_1", "lb");

				await expect(
					finish("active", { ...BODY, ...invalid.body }),
				).resolves.toMatchObject({
					status: 400,
					body: { error: "Invalid request body" },
				});

				await expect(read("active")).resolves.toMatchObject({
					body: { endTime: null, ...BLANK },
				});
				await expect(profile()).resolves.toEqual(BLANK);
			},
		);
	});
});

describe("DELETE /api/sessions/:id", () => {
	it("deletes an owned session", async () => {
		await expect(remove("mine")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});

		await expect(read("mine")).resolves.toEqual(NOT_FOUND);
	});

	it("returns 404 for a missing session and 403 for another user's", async () => {
		await expect(remove("missing")).resolves.toEqual(NOT_FOUND);
		await expect(remove("theirs")).resolves.toEqual(NOT_OWNER);

		expect(sessionIds()).toEqual(["mine", "theirs"]);
	});

	it("returns 500 when deleting fails", async () => {
		await expect(
			whileSessionWritesFail("delete", () => remove("mine")),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to delete session" },
		});
	});
});
