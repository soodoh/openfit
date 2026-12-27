import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addPlan,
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

import RoutineDayRoute from "@/routes/api/routine-days.$id";
import SessionRoute from "@/routes/api/sessions.$id";
import SetGroupRoute from "@/routes/api/set-groups.$id";
import BulkEditRoute from "@/routes/api/set-groups.$id.bulk-edit";
import ReplaceExerciseRoute from "@/routes/api/set-groups.$id.replace-exercise";
import RestoreRoute from "@/routes/api/sets/restore";
import SetRoute from "@/routes/api/sets.$id";

type Method = "GET" | "POST" | "PATCH" | "DELETE";
type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

function handler(route: unknown, method: Method): Handler {
	const { options } = route as {
		options: { server: { handlers: Record<string, Handler> } };
	};
	return options.server.handlers[method];
}

async function send(
	route: unknown,
	method: Method,
	id: string,
	body?: unknown,
) {
	const response = await handler(
		route,
		method,
	)({
		request: new Request("http://localhost/", {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

const WORKOUTS = [
	{ owner: "session", id: "mine", route: SessionRoute },
	{ owner: "routine day", id: "day", route: RoutineDayRoute },
];

beforeEach(async () => {
	const { db, reset } = database;
	reset();
	await seedReferenceData(db);
	const sets = [
		{ exerciseId: "ex_1", order: 0, reps: 8, weight: 62.5, rpe: 8 },
		{ exerciseId: "ex_1", order: 1, reps: 6, weight: 70, rpe: 9 },
	];
	for (const [id, userId] of [
		["mine", "user_1"],
		["theirs", "user_2"],
	] as const) {
		await addSession(db, {
			id,
			userId,
			startTime: new Date(),
			groups: [sets],
		});
	}
	await addRoutineDay(db, { id: "day", userId: "user_1" });
	await addPlan(db, { userId: "user_1", routineDayId: "day" }, [
		{ order: 0, sets },
	]);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database.close());

describe.each([
	{
		name: "PATCH /api/sets/:id",
		route: SetRoute,
		method: "PATCH",
		target: (workout: string) => `${workout}_group_0_set_1`,
		body: { reps: 12, rpe: null },
		expected: [
			{
				sets: [
					{ reps: 8, rpe: 8 },
					{ reps: 12, weight: 70, rpe: null },
				],
			},
		],
		notFound: "Set not found",
		fallback: "Failed to update set",
	},
	{
		name: "PATCH /api/set-groups/:id",
		route: SetGroupRoute,
		method: "PATCH",
		target: (workout: string) => `${workout}_group_0`,
		body: { type: "SUPERSET", comment: "Slow" },
		expected: [{ type: "SUPERSET", comment: "Slow" }],
		notFound: "Set group not found",
		fallback: "Failed to update set group",
	},
	{
		name: "POST /api/set-groups/:id/bulk-edit",
		route: BulkEditRoute,
		method: "POST",
		target: (workout: string) => `${workout}_group_0`,
		body: { reps: 5 },
		expected: [
			{
				sets: [
					{ reps: 5, weight: 62.5 },
					{ reps: 5, weight: 70 },
				],
			},
		],
		notFound: "Set group not found",
		fallback: "Failed to bulk edit",
	},
	{
		name: "POST /api/set-groups/:id/replace-exercise",
		route: ReplaceExerciseRoute,
		method: "POST",
		target: (workout: string) => `${workout}_group_0`,
		body: { exerciseId: "ex_2" },
		expected: [
			{
				sets: [
					{ exercise: { id: "ex_2" }, reps: 8 },
					{ exercise: { id: "ex_2" }, reps: 6 },
				],
			},
		],
		notFound: "Set group not found",
		fallback: "Failed to replace exercise",
	},
	{
		name: "DELETE /api/sets/:id",
		route: SetRoute,
		method: "DELETE",
		target: (workout: string) => `${workout}_group_0_set_0`,
		body: undefined,
		expected: [{ sets: [{ reps: 6, order: 0 }] }],
		notFound: "Set not found",
		fallback: "Failed to delete set",
	},
	{
		name: "DELETE /api/set-groups/:id",
		route: SetGroupRoute,
		method: "DELETE",
		target: (workout: string) => `${workout}_group_0`,
		body: undefined,
		expected: [],
		notFound: "Set group not found",
		fallback: "Failed to delete set group",
	},
] as const)("$name", (edit) => {
	const run = (workout: string, body: unknown = edit.body) =>
		send(edit.route, edit.method, edit.target(workout), body);
	const takesBody = edit.body !== undefined;

	const storedSets = () =>
		database.sqlite.prepare("select * from workout_sets order by id").all();

	it.each(WORKOUTS)(
		"returns the full $owner as its GET does",
		async ({ id, route }) => {
			const { status, body } = await run(id);

			expect(status).toBe(200);
			expect(body).toMatchObject({ id, setGroups: edit.expected });
			await expect(send(route, "GET", id)).resolves.toEqual({
				status: 200,
				body,
			});
		},
	);

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(run("mine")).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	if (takesBody) {
		it("rejects an invalid body", async () => {
			await expect(run("mine", {})).resolves.toMatchObject({
				status: 400,
				body: { error: "Invalid request body" },
			});
		});
	}

	it.each([
		{ kind: "valid", body: undefined },
		...(takesBody ? [{ kind: "invalid", body: {} }] : []),
	])(
		"returns 404 for a missing target and 403 for another user's, given a $kind body",
		async ({ body }) => {
			const before = storedSets();

			await expect(run("missing", body)).resolves.toEqual({
				status: 404,
				body: { error: edit.notFound },
			});
			await expect(run("theirs", body)).resolves.toEqual({
				status: 403,
				body: { error: "Unauthorized" },
			});

			expect(storedSets()).toEqual(before);
		},
	);

	it("returns 500 when it can't be saved", async () => {
		const statement = edit.method === "DELETE" ? "delete" : "update";
		for (const table of ["workout_sets", "workout_set_groups"]) {
			database.sqlite.exec(
				`create temp trigger fail_${table} before ${statement} on ${table} begin select raise(abort, 'boom'); end`,
			);
		}
		try {
			await expect(run("mine")).resolves.toEqual({
				status: 500,
				body: { error: edit.fallback },
			});
		} finally {
			database.sqlite.exec("drop trigger fail_workout_sets");
			database.sqlite.exec("drop trigger fail_workout_set_groups");
		}
	});
});

describe("POST /api/set-groups/:id/replace-exercise with another load type", () => {
	beforeEach(async () => {
		await addExercise(database.db, {
			id: "assisted",
			name: "assisted",
			loadType: "assisted",
		});
		database.sqlite.exec(
			"update workout_sets set completed = 0 where id = 'mine_group_0_set_1'",
		);
	});

	const replace = (workout: string) =>
		send(ReplaceExerciseRoute, "POST", `${workout}_group_0`, {
			exerciseId: "assisted",
		});

	it.each([
		{ ...WORKOUTS[0], weights: [62.5, 0] },
		{ ...WORKOUTS[1], weights: [0, 0] },
	])("returns the $owner with its weights reset", async ({ id, weights }) => {
		const { status, body } = await replace(id as string);

		expect(status).toBe(200);
		expect(body).toMatchObject({
			setGroups: [{ sets: weights.map((weight) => ({ weight })) }],
		});
	});

	it.each(["weight", "exercise_id"])(
		"saves neither change when the %s can't be saved",
		async (column) => {
			const storedSets = () =>
				database.sqlite.prepare("select * from workout_sets order by id").all();
			const before = storedSets();
			database.sqlite.exec(
				`create temp trigger fail_replace before update of ${column} on workout_sets begin select raise(abort, 'boom'); end`,
			);
			try {
				await expect(replace("mine")).resolves.toMatchObject({ status: 500 });
			} finally {
				database.sqlite.exec("drop trigger fail_replace");
			}

			expect(storedSets()).toEqual(before);
		},
	);
});

describe("POST /api/sets/restore", () => {
	const ownerOf = (workout: string) => ({
		type: workout === "day" ? "routineDay" : "session",
		id: workout,
	});
	const deletedSet = (workout: string) => ({
		owner: ownerOf(workout),
		setGroup: {
			id: `${workout}_group_0`,
			type: "NORMAL",
			comment: null,
			position: 0,
		},
		set: {
			id: `${workout}_group_0_set_0`,
			exerciseId: "ex_1",
			type: "NORMAL",
			reps: 8,
			repetitionUnitId: "Repetitions",
			weight: 62.5,
			weightUnitId: "kg",
			restTime: 90,
			rpe: null as number | null | undefined,
			completed: true,
			position: 0,
		},
	});
	const restore = (body: unknown) => send(RestoreRoute, "POST", "", body);

	it.each(WORKOUTS)(
		"puts a deleted set back and returns the full $owner as its GET does",
		async ({ id, route }) => {
			await send(SetRoute, "DELETE", `${id}_group_0_set_0`);

			const { status, body } = await restore(deletedSet(id));

			expect(status).toBe(200);
			expect(body).toMatchObject({
				id,
				setGroups: [
					{
						sets: [
							{
								id: `${id}_group_0_set_0`,
								order: 0,
								reps: 8,
								restTime: 90,
								rpe: null,
								completed: true,
							},
							{ id: `${id}_group_0_set_1`, order: 1 },
						],
					},
				],
			});
			await expect(send(route, "GET", id)).resolves.toEqual({
				status: 200,
				body,
			});
		},
	);

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(restore(deletedSet("mine"))).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("rejects a body that leaves out one of the set's values", async () => {
		const body = deletedSet("mine");
		body.set.rpe = undefined;

		await expect(restore(body)).resolves.toMatchObject({
			status: 400,
			body: {
				error: "Invalid request body",
				issues: [{ path: ["set", "rpe"] }],
			},
		});
	});

	it.each([
		{ workout: "missing", status: 404, error: "Session not found" },
		{ workout: "theirs", status: 403, error: "Unauthorized" },
	])(
		"returns $status for the workout $workout",
		async ({ workout, status, error }) => {
			await expect(restore(deletedSet(workout))).resolves.toEqual({
				status,
				body: { error },
			});
		},
	);

	it("returns 400 for a set that is in another workout", async () => {
		const body = deletedSet("mine");
		body.set.id = "day_group_0_set_0";

		await expect(restore(body)).resolves.toEqual({
			status: 400,
			body: { error: "Belongs to another workout" },
		});
	});

	it("returns 500 when it can't be saved", async () => {
		await send(SetRoute, "DELETE", "mine_group_0_set_0");
		database.sqlite.exec(
			"create temp trigger fail_restore before insert on workout_sets begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(restore(deletedSet("mine"))).resolves.toEqual({
				status: 500,
				body: { error: "Failed to restore set" },
			});
		} finally {
			database.sqlite.exec("drop trigger fail_restore");
		}
	});
});
