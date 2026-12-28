import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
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

import AdminExercisesRoute from "@/routes/api/admin/exercises";
import AnalyticsRoute from "@/routes/api/dashboard/analytics";
import RecentSessionsRoute from "@/routes/api/dashboard/recent-sessions";
import ExercisesRoute from "@/routes/api/exercises";
import LastPerformanceRoute from "@/routes/api/exercises/last-performance";
import SearchRoute from "@/routes/api/exercises/search";
import SimilarRoute from "@/routes/api/exercises/similar";
import ExerciseRoute from "@/routes/api/exercises.$id";
import HistoryRoute from "@/routes/api/exercises.$id.history";
import ExportRoute from "@/routes/api/export";
import ImportRoute from "@/routes/api/import";
import RoutineDayRoute from "@/routes/api/routine-days.$id";
import RoutinesRoute from "@/routes/api/routines";
import SessionsRoute from "@/routes/api/sessions";
import CurrentSessionRoute from "@/routes/api/sessions/current";
import SessionRoute from "@/routes/api/sessions.$id";
import FinishRoute from "@/routes/api/sessions.$id.finish";
import SetGroupsRoute from "@/routes/api/set-groups";
import ReplaceExerciseRoute from "@/routes/api/set-groups.$id.replace-exercise";
import SetsRoute from "@/routes/api/sets";
import SetRoute from "@/routes/api/sets.$id";

type Method = "GET" | "POST" | "DELETE";
type PlanBody = {
	setGroups: Array<{
		order: number;
		sets: Array<{ order: number; exerciseId: string }>;
	}>;
};
type WorkoutBody = {
	setGroups: Array<{
		sets: Array<{ exercise: { name: string; imageUrl: string | null } | null }>;
	}>;
};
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
	{ id = "", body }: { id?: string; body?: unknown } = {},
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

const readSession = () => send(SessionRoute, "GET", { id: "mine" });

beforeEach(async () => {
	const { db, reset } = database;
	reset();
	await seedReferenceData(db);
	for (const userId of ["user_1", "user_2"]) {
		await addExercise(db, {
			id: `${userId}_custom`,
			name: `${userId} custom`,
			createdByUserId: userId,
		});
	}
	await addSession(db, {
		id: "mine",
		userId: "user_1",
		startTime: new Date(),
		groups: [[{ exerciseId: "ex_1", order: 0 }]],
	});
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database.close());

describe.each([
	{
		name: "POST /api/sets",
		submit: (exerciseId: string) =>
			send(SetsRoute, "POST", {
				body: { setGroupId: "mine_group_0", exerciseId },
			}),
		success: 201,
	},
	{
		name: "POST /api/set-groups",
		submit: (exerciseId: string) =>
			send(SetGroupsRoute, "POST", {
				body: { sessionId: "mine", exerciseId },
			}),
		success: 201,
	},
	{
		name: "POST /api/set-groups/:id/replace-exercise",
		submit: (exerciseId: string) =>
			send(ReplaceExerciseRoute, "POST", {
				id: "mine_group_0",
				body: { exerciseId },
			}),
		success: 200,
	},
])("$name", ({ submit, success }) => {
	it.each([
		{ kind: "another user's custom", exerciseId: "user_2_custom" },
		{ kind: "a nonexistent", exerciseId: "missing" },
	])("rejects $kind exercise and changes nothing", async ({ exerciseId }) => {
		const before = await readSession();

		await expect(submit(exerciseId)).resolves.toEqual({
			status: 404,
			body: { error: "Exercise not found" },
		});

		await expect(readSession()).resolves.toEqual(before);
	});

	it.each(["ex_2", "user_1_custom"])("accepts %s", async (exerciseId) => {
		await expect(submit(exerciseId)).resolves.toMatchObject({
			status: success,
		});
	});
});

/** A foreign set on its own, then one between sets of exercises user_1 may use. */
const LEGACY_GROUPS = [
	[{ exerciseId: "user_2_custom", order: 0 }],
	[
		{ exerciseId: "user_1_custom", order: 0 },
		{ exerciseId: "user_2_custom", order: 1 },
		{ exerciseId: "ex_2", order: 2 },
	],
];

/** Rows like these were written before the API rejected another user's custom exercise. */
describe("sets that already use another user's custom exercise", () => {
	beforeEach(async () => {
		const { db } = database;
		await db.insert(schema.exerciseImages).values({
			id: "foreign_image",
			exerciseId: "user_2_custom",
			path: "/api/uploads/foreign.png",
			order: 0,
		});
		await db
			.insert(schema.muscleGroups)
			.values({ id: "foreign_muscle", name: "Foreign muscle" });
		await db.insert(schema.exercisePrimaryMuscles).values({
			id: "foreign_primary",
			exerciseId: "user_2_custom",
			muscleGroupId: "foreign_muscle",
		});
		await addSession(db, {
			id: "legacy",
			userId: "user_1",
			startTime: new Date(),
			endTime: null,
			groups: LEGACY_GROUPS,
		});
		await addRoutineDay(db, { id: "legacy_day", userId: "user_1" });
		await addPlan(
			db,
			{ userId: "user_1", routineDayId: "legacy_day" },
			LEGACY_GROUPS.map((sets, order) => ({ order, sets })),
		);
	});

	it("GET /api/dashboard/recent-sessions returns no exercise for them", async () => {
		database.sqlite.exec(
			"update workout_sessions set end_time = start_time + 3600 where id = 'legacy'",
		);

		const { body } = await send(RecentSessionsRoute, "GET");

		const legacy = body.find(({ id }: { id: string }) => id === "legacy");
		expect(
			legacy.setGroups.map((group: WorkoutBody["setGroups"][number]) =>
				group.sets.map((set) => set.exercise?.name ?? null),
			),
		).toEqual([[null], ["user_1 custom", null, "ex_2"]]);
	});

	it("GET /api/dashboard/analytics returns neither their name nor muscles", async () => {
		database.sqlite.exec(
			"update workout_sessions set end_time = start_time + 3600 where id = 'legacy'",
		);

		const { body } = await send(AnalyticsRoute, "GET");

		expect(
			Object.fromEntries(
				body.personalRecords.map(
					(record: { exerciseId: string; exerciseName: string }) => [
						record.exerciseId,
						record.exerciseName,
					],
				),
			),
		).toEqual({
			ex_1: "ex_1",
			ex_2: "ex_2",
			user_1_custom: "user_1 custom",
			user_2_custom: "Unknown Exercise",
		});
		expect(body.muscleGroupDistribution).toEqual([]);
	});

	it.each(["json", "csv"])(
		"GET /api/export leaves them out of a %s file that still imports",
		async (format) => {
			const response = await handler(
				ExportRoute,
				"GET",
			)({
				request: new Request(`http://localhost/?format=${format}`),
				params: {},
			});
			const content = await response.text();

			expect(content).not.toContain("user_2 custom");
			await expect(
				send(ImportRoute, "POST", { body: { format, content } }),
			).resolves.toMatchObject({ status: 200 });
		},
	);

	it("GET /api/export drops a set group it leaves without sets", async () => {
		const response = await handler(
			ExportRoute,
			"GET",
		)({
			request: new Request("http://localhost/?format=json"),
			params: {},
		});
		const { sessions, routines } = await response.json();

		const names = (
			setGroups: Array<{ sets: Array<{ exerciseName: string }> }>,
		) => setGroups.map((group) => group.sets.map((set) => set.exerciseName));
		const expected = [["user_1 custom", "ex_2"]];
		expect(
			names(
				sessions.find(({ name }: { name: string }) => name === "legacy")
					.setGroups,
			),
		).toEqual(expected);
		expect(
			names(
				routines.find(
					({ name }: { name: string }) => name === "legacy_day_routine",
				).days[0].setGroups,
			),
		).toEqual(expected);
	});

	/** A plan's stored orders and exercises, which show what was copied into it. */
	const planOf = ({ setGroups }: PlanBody) =>
		setGroups.map((group) => ({
			order: group.order,
			sets: group.sets.map((set) => [set.order, set.exerciseId]),
		}));

	const COPIED = [
		{
			order: 0,
			sets: [
				[0, "user_1_custom"],
				[1, "ex_2"],
			],
		},
	];

	const readDay = async (id: string) =>
		(await send(RoutineDayRoute, "GET", { id })).body;

	const finishLegacy = (routine: { action: "create" | "update" }) =>
		send(FinishRoute, "POST", {
			id: "legacy",
			body: { endTime: Date.now(), notes: "", routine },
		});

	it("leaves them out of a session started from a routine day", async () => {
		// Only one workout can be in progress.
		database.sqlite.exec(
			"update workout_sessions set end_time = start_time + 3600 where id = 'legacy'",
		);

		const { status, body } = await send(SessionsRoute, "POST", {
			body: { templateId: "legacy_day", name: "Copy" },
		});

		expect(status).toBe(201);
		expect(planOf(body)).toEqual(COPIED);
	});

	it("leaves them out of a session saved as a routine", async () => {
		await expect(finishLegacy({ action: "create" })).resolves.toMatchObject({
			status: 200,
		});

		const { page } = (await send(RoutinesRoute, "GET")).body;
		const saved = page.find(({ name }: { name: string }) => name === "legacy");
		expect(planOf(await readDay(saved.routineDays[0].id))).toEqual(COPIED);
	});

	it("leaves them out of a routine day updated from a session", async () => {
		database.sqlite.exec(
			"update workout_sessions set template_id = 'legacy_day' where id = 'legacy'",
		);

		await expect(finishLegacy({ action: "update" })).resolves.toMatchObject({
			status: 200,
		});

		expect(planOf(await readDay("legacy_day"))).toEqual(COPIED);
	});

	it("still lets their owner delete them", async () => {
		await expect(
			send(SetRoute, "DELETE", { id: "legacy_group_0_set_0" }),
		).resolves.toMatchObject({ status: 200 });
	});

	/** Each set's exercise as a workout response holds it, by set group. */
	const exercisesOf = (workout: WorkoutBody) =>
		workout.setGroups.map((group) =>
			group.sets.map(
				(set) =>
					set.exercise && {
						name: set.exercise.name,
						imageUrl: set.exercise.imageUrl,
					},
			),
		);

	const HIDDEN = [
		[null],
		[
			{ name: "user_1 custom", imageUrl: null },
			null,
			{ name: "ex_2", imageUrl: null },
		],
	];

	it.each([
		{
			name: "GET /api/routine-days/:id",
			read: async () =>
				(await send(RoutineDayRoute, "GET", { id: "legacy_day" })).body,
		},
		{
			name: "GET /api/sessions/:id",
			read: async () =>
				(await send(SessionRoute, "GET", { id: "legacy" })).body,
		},
		{
			name: "GET /api/sessions/current",
			read: async () => (await send(CurrentSessionRoute, "GET")).body,
		},
		{
			name: "GET /api/sessions",
			read: async () =>
				(await send(SessionsRoute, "GET")).body.find(
					({ id }: { id: string }) => id === "legacy",
				),
		},
	])("$name returns no exercise or image for them", async ({ read }) => {
		expect(exercisesOf(await read())).toEqual(HIDDEN);
	});
});

/** Another user's assisted exercise is linked to `ex_1`, which `user_1` also trains. */
describe("a shared exercise that another user's custom exercise links to", () => {
	const get = async (route: unknown, query = "", id = "ex_1") => {
		const response = await handler(
			route,
			"GET",
		)({
			request: new Request(`http://localhost/?${query}`),
			params: { id },
		});
		expect(response.status).toBe(200);
		return response.text();
	};

	beforeEach(async () => {
		const { db } = database;
		await db
			.insert(schema.userProfiles)
			.values({ id: "admin_profile", userId: "user_1", role: "ADMIN" });
		await db.insert(schema.muscleGroups).values({ id: "back", name: "Back" });
		await addExercise(db, {
			id: "secret_band",
			name: "Secret band pull-up",
			loadType: "assisted",
			unassistedVersionId: "ex_1",
			createdByUserId: "user_2",
			primaryMuscles: ["back"],
		});
		await db.insert(schema.exercisePrimaryMuscles).values({
			id: "ex_1_back",
			exerciseId: "ex_1",
			muscleGroupId: "back",
		});
	});

	const RESPONSES = [
		{ name: "its detail", read: () => get(ExerciseRoute) },
		{ name: "its history", read: () => get(HistoryRoute) },
		{ name: "the exercise list", read: () => get(ExercisesRoute) },
		{ name: "a search", read: () => get(SearchRoute) },
		{
			name: "similar exercises",
			read: () => get(SimilarRoute, "primaryMuscleIds=back"),
		},
		{
			name: "its last performance",
			read: () => get(LastPerformanceRoute, "exerciseIds=ex_1"),
		},
		{ name: "a workout with it", read: () => get(SessionRoute, "", "mine") },
		{ name: "the admin list", read: () => get(AdminExercisesRoute) },
		{ name: "an export", read: () => get(ExportRoute, "format=json") },
	];

	it.each(RESPONSES)("never shows in $name", async ({ read }) => {
		const content = await read();

		expect(content).toContain("ex_1");
		expect(content.toLowerCase()).not.toContain("secret");
	});

	/** Both users train the bodyweight `ex_1`, and `user_1` has old sets of the secret one. */
	it("never shows on the assisted progress chart, except to the owner", async () => {
		const { db, sqlite } = database;
		sqlite.exec(
			"update exercises set load_type = 'bodyweight' where id = 'ex_1'",
		);
		await addExercise(db, {
			id: "own_band",
			name: "Own band pull-up",
			loadType: "assisted",
			unassistedVersionId: "ex_1",
			createdByUserId: "user_1",
		});
		for (const userId of ["user_1", "user_2"]) {
			await addSession(db, {
				id: `${userId}_chart`,
				userId,
				startTime: new Date(),
				groups: ["ex_1", "own_band", "secret_band"].map((exerciseId) => [
					{ exerciseId, order: 0 },
				]),
			});
		}
		const charted = async (id: string) =>
			JSON.parse(
				await get(HistoryRoute, "", id),
			).assistedProgress?.exercises.map(({ name }: { name: string }) => name);

		for (const id of ["ex_1", "own_band"]) {
			await expect(charted(id)).resolves.toEqual(["ex_1", "Own band pull-up"]);
			const content = await get(HistoryRoute, "", id);
			expect(content.toLowerCase()).not.toContain("secret");
		}
		await expect(charted("secret_band")).resolves.toBeUndefined();

		fixture.getSession.mockResolvedValue({ user: { id: "user_2" } });
		await expect(charted("ex_1")).resolves.toEqual([
			"ex_1",
			"Secret band pull-up",
		]);
	});

	it("shows in its detail to the owner", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "user_2" } });

		await expect(get(ExerciseRoute)).resolves.toContain("Secret band pull-up");
	});
});
