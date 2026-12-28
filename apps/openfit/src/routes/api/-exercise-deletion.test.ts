import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import {
	addExercise,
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
import AdminExerciseRoute from "@/routes/api/admin/exercises.$id";
import DashboardAnalyticsRoute from "@/routes/api/dashboard/analytics";
import ExercisesRoute from "@/routes/api/exercises";
import SearchRoute from "@/routes/api/exercises/search";
import SimilarRoute from "@/routes/api/exercises/similar";
import ExerciseRoute from "@/routes/api/exercises.$id";
import ExerciseHistoryRoute from "@/routes/api/exercises.$id.history";
import ExportRoute from "@/routes/api/export";
import ImportRoute from "@/routes/api/import";
import RoutineDayRoute from "@/routes/api/routine-days.$id";
import SessionRoute from "@/routes/api/sessions.$id";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

function handler(route: unknown, method: string): Handler {
	const { options } = route as {
		options: { server: { handlers: Record<string, Handler> } };
	};
	return options.server.handlers[method];
}

async function call(
	route: unknown,
	method: string,
	path: string,
	params: Record<string, string> = {},
	body?: unknown,
) {
	const response = await handler(
		route,
		method,
	)({
		request: new Request(`http://localhost${path}`, {
			method,
			...(body === undefined
				? {}
				: {
						body: JSON.stringify(body),
						headers: { "Content-Type": "application/json" },
					}),
		}),
		params,
	});
	return { status: response.status, body: await response.json() };
}

function signIn(userId: string) {
	fixture.getSession.mockResolvedValue({ user: { id: userId } });
}

const deleteAsAdmin = (id: string) => {
	signIn("admin");
	return call(AdminExerciseRoute, "DELETE", `/api/admin/exercises/${id}`, {
		id,
	});
};
const deleteAsUser = (id: string) => {
	signIn("user_1");
	return call(ExerciseRoute, "DELETE", `/api/exercises/${id}`, { id });
};

function setIds(exerciseId: string): string[] {
	const rows = database.sqlite
		.prepare("select id from workout_sets where exercise_id = ? order by id")
		.all(exerciseId) as Array<{ id: string }>;
	return rows.map((row) => row.id);
}

/** One routine day for `user_1` with a single set of `exerciseId`. */
async function addRoutineSet(exerciseId: string) {
	const { db } = database;
	await db
		.insert(schema.routines)
		.values({ id: "routine", userId: "user_1", name: "Push" });
	await db.insert(schema.routineDays).values({
		id: "day",
		routineId: "routine",
		userId: "user_1",
		description: "Push day",
	});
	await db.insert(schema.workoutSetGroups).values({
		id: "day_group",
		userId: "user_1",
		routineDayId: "day",
		order: 0,
	});
	await db.insert(schema.workoutSets).values({
		id: "day_set",
		userId: "user_1",
		setGroupId: "day_group",
		exerciseId,
		order: 0,
		repetitionUnitId: "Repetitions",
		weightUnitId: "kg",
	});
}

beforeEach(async () => {
	const { db, reset } = database;
	reset();
	await seedReferenceData(db);
	await db
		.insert(schema.users)
		.values({ id: "admin", name: "Admin", email: "admin@example.com" });
	await db
		.insert(schema.userProfiles)
		.values({ id: "admin_profile", userId: "admin", role: "ADMIN" });
	await db.insert(schema.exercises).values({
		id: "custom",
		name: "Landmine Press",
		categoryId: "strength",
		createdByUserId: "user_1",
	});
});

afterAll(() => {
	database.close();
});

const DELETIONS = [
	{ actor: "an admin", remove: deleteAsAdmin, exerciseId: "ex_1" },
	{ actor: "its owner", remove: deleteAsUser, exerciseId: "custom" },
];

describe("deleting an exercise", () => {
	it.each(DELETIONS)(
		"keeps every set that uses it when $actor deletes it",
		async ({ remove, exerciseId }) => {
			await addSession(database.db, {
				id: "logged",
				userId: "user_1",
				startTime: new Date("2026-01-01T10:00:00Z"),
				groups: [
					[
						{ exerciseId, order: 0 },
						{ exerciseId, order: 1 },
					],
				],
			});
			await addRoutineSet(exerciseId);

			await expect(remove(exerciseId)).resolves.toEqual({
				status: 200,
				body: { success: true },
			});

			expect(setIds(exerciseId)).toEqual([
				"day_set",
				"logged_group_0_set_0",
				"logged_group_0_set_1",
			]);
		},
	);

	it("hides an archived exercise from browsing, search, similar exercises, and labels it in the admin list", async () => {
		const { db } = database;
		await db.insert(schema.muscleGroups).values({ id: "chest", name: "Chest" });
		await db.insert(schema.exercisePrimaryMuscles).values(
			["ex_1", "ex_2", "custom"].map((exerciseId) => ({
				id: `${exerciseId}_chest`,
				exerciseId,
				muscleGroupId: "chest",
			})),
		);
		await addSession(db, {
			id: "logged",
			userId: "user_1",
			startTime: new Date("2026-01-01T10:00:00Z"),
			groups: [
				[
					{ exerciseId: "ex_1", order: 0 },
					{ exerciseId: "custom", order: 1 },
				],
			],
		});
		await deleteAsAdmin("ex_1");
		await deleteAsUser("custom");

		const ids = (items: Array<{ id: string }>) => items.map(({ id }) => id);
		const browse = await call(ExercisesRoute, "GET", "/api/exercises");
		expect(ids(browse.body.page)).toEqual(["ex_2"]);
		const search = await call(SearchRoute, "GET", "/api/exercises/search");
		expect(ids(search.body)).toEqual(["ex_2"]);
		const similar = await call(
			SimilarRoute,
			"GET",
			"/api/exercises/similar?primaryMuscleIds=chest",
		);
		expect(ids(similar.body)).toEqual(["ex_2"]);
		signIn("admin");
		const admin = await call(
			AdminExercisesRoute,
			"GET",
			"/api/admin/exercises?page=1&pageSize=10",
		);
		expect(admin.body.items).toEqual([
			expect.objectContaining({ id: "ex_1", removed: true, retired: false }),
			expect.objectContaining({ id: "ex_2", removed: false, retired: false }),
		]);
	});

	it("keeps names, routines, history and personal records of an archived exercise", async () => {
		const { db } = database;
		await addSession(db, {
			id: "logged",
			userId: "user_1",
			startTime: new Date("2026-01-01T10:00:00Z"),
			groups: [[{ exerciseId: "custom", order: 0, weight: 60, reps: 5 }]],
		});
		await addRoutineSet("custom");
		await deleteAsUser("custom");

		const session = await call(SessionRoute, "GET", "/api/sessions/logged", {
			id: "logged",
		});
		expect(session.body.setGroups[0].sets[0].exercise.name).toBe(
			"Landmine Press",
		);
		const day = await call(RoutineDayRoute, "GET", "/api/routine-days/day", {
			id: "day",
		});
		expect(day.body.setGroups[0].sets[0].exercise.name).toBe("Landmine Press");
		const detail = await call(ExerciseRoute, "GET", "/api/exercises/custom", {
			id: "custom",
		});
		expect(detail.body).toMatchObject({
			name: "Landmine Press",
			archivedAt: expect.any(String),
		});
		const history = await call(
			ExerciseHistoryRoute,
			"GET",
			"/api/exercises/custom/history",
			{ id: "custom" },
		);
		expect(history.body.sessions).toEqual([
			expect.objectContaining({ sessionId: "logged", holdsE1rmRecord: true }),
		]);
		const analytics = await call(
			DashboardAnalyticsRoute,
			"GET",
			"/api/dashboard/analytics",
		);
		expect(analytics.body.personalRecords).toEqual([
			expect.objectContaining({
				exerciseId: "custom",
				exerciseName: "Landmine Press",
			}),
		]);
	});

	it.each(DELETIONS)(
		"still removes an unused exercise when $actor deletes it",
		async ({ remove, exerciseId }) => {
			await expect(remove(exerciseId)).resolves.toEqual({
				status: 200,
				body: { success: true },
			});

			await expect(
				call(ExerciseRoute, "GET", `/api/exercises/${exerciseId}`, {
					id: exerciseId,
				}),
			).resolves.toMatchObject({ status: 404 });
			expect(
				database.sqlite
					.prepare("select id from exercises where id = ?")
					.get(exerciseId),
			).toBeUndefined();
		},
	);
});

describe("deleting a built-in exercise", () => {
	it("archives it even when nothing uses it, and keeps its images and details", async () => {
		const { db } = database;
		await addExercise(db, {
			id: "squat",
			name: "Squat",
			catalogKey: "squat",
			equipment: "Barbell",
			primaryMuscles: ["Quadriceps"],
			secondaryMuscles: ["Glutes"],
			instructions: ["Sit down", "Stand up"],
		});
		await db.insert(schema.exerciseImages).values({
			id: "squat_image",
			exerciseId: "squat",
			path: "/api/uploads/squat.jpg",
			order: 0,
		});
		const read = () =>
			call(ExerciseRoute, "GET", "/api/exercises/squat", { id: "squat" });
		const before = await read();

		await expect(deleteAsAdmin("squat")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});

		const after = await read();
		expect(after.body).toEqual({
			...before.body,
			archivedAt: expect.any(String),
		});
		expect(after.body.imageUrls).toEqual(["/api/uploads/squat.jpg"]);
	});
});

describe("an exercise the catalog has retired", () => {
	const retiredAt = new Date("2026-03-01T00:00:00.000Z");

	beforeEach(async () => {
		const { db } = database;
		await db.insert(schema.muscleGroups).values({ id: "chest", name: "Chest" });
		for (const exercise of [
			{ id: "retired", retiredAt },
			{ id: "removed", archivedAt: retiredAt },
			{ id: "both", archivedAt: retiredAt, retiredAt },
			{ id: "shown" },
		]) {
			await db.insert(schema.exercises).values({
				...exercise,
				name: exercise.id,
				catalogKey: exercise.id,
				categoryId: "strength",
			});
			await db.insert(schema.exercisePrimaryMuscles).values({
				id: `${exercise.id}_chest`,
				exerciseId: exercise.id,
				muscleGroupId: "chest",
			});
		}
		await db
			.delete(schema.exercises)
			.where(inArray(schema.exercises.id, ["ex_1", "ex_2", "custom"]));
		signIn("user_1");
	});

	const ids = (items: Array<{ id: string }>) => items.map(({ id }) => id);

	it("is left out of browsing, search and similar exercises, like a removed one", async () => {
		const browse = await call(ExercisesRoute, "GET", "/api/exercises");
		expect(ids(browse.body.page)).toEqual(["shown"]);
		const search = await call(SearchRoute, "GET", "/api/exercises/search");
		expect(ids(search.body)).toEqual(["shown"]);
		const similar = await call(
			SimilarRoute,
			"GET",
			"/api/exercises/similar?primaryMuscleIds=chest",
		);
		expect(ids(similar.body)).toEqual(["shown"]);
	});

	it("stays readable by id and in history and routines, as archived", async () => {
		await addSession(database.db, {
			id: "logged",
			userId: "user_1",
			startTime: new Date("2026-01-01T10:00:00Z"),
			groups: [[{ exerciseId: "retired", order: 0, weight: 60, reps: 5 }]],
		});
		await addRoutineSet("retired");
		const archived = { name: "retired", archivedAt: retiredAt.toISOString() };

		const detail = await call(ExerciseRoute, "GET", "/api/exercises/retired", {
			id: "retired",
		});
		expect(detail.body).toMatchObject(archived);
		const session = await call(SessionRoute, "GET", "/api/sessions/logged", {
			id: "logged",
		});
		expect(session.body.setGroups[0].sets[0].exercise).toMatchObject(archived);
		const day = await call(RoutineDayRoute, "GET", "/api/routine-days/day", {
			id: "day",
		});
		expect(day.body.setGroups[0].sets[0].exercise).toMatchObject(archived);
		const history = await call(
			ExerciseHistoryRoute,
			"GET",
			"/api/exercises/retired/history",
			{ id: "retired" },
		);
		expect(history.body.sessions).toHaveLength(1);
		const exported = await call(ExportRoute, "GET", "/api/export?format=json");
		expect(exported.body.sessions[0].setGroups[0].sets[0].exerciseName).toBe(
			"retired",
		);
	});

	const addAssisted = (unassistedVersionId: string) => {
		signIn("admin");
		return call(
			AdminExercisesRoute,
			"POST",
			"/api/admin/exercises",
			{},
			{
				name: "Band version",
				categoryId: "strength",
				loadType: "assisted",
				unassistedVersionId,
			},
		);
	};

	it("can't newly be linked as an unassisted version", async () => {
		await expect(addAssisted("retired")).resolves.toEqual({
			status: 400,
			body: { error: "The unassisted version can't be an archived exercise" },
		});
	});

	it("is labelled archived where it is already linked", async () => {
		await database.db.insert(schema.exercises).values({
			id: "assisted",
			name: "Assisted",
			categoryId: "strength",
			loadType: "assisted",
			unassistedVersionId: "retired",
		});

		const detail = await call(ExerciseRoute, "GET", "/api/exercises/assisted", {
			id: "assisted",
		});

		expect(detail.body.unassistedVersion).toEqual({
			id: "retired",
			name: "retired",
			archived: true,
		});
	});

	it("is told apart from a removed one in the admin list", async () => {
		signIn("admin");
		const admin = await call(
			AdminExercisesRoute,
			"GET",
			"/api/admin/exercises?page=1&pageSize=10",
		);

		expect(admin.body.items).toEqual(
			[
				{ id: "both", removed: true, retired: true },
				{ id: "removed", removed: true, retired: false },
				{ id: "retired", removed: false, retired: true },
				{ id: "shown", removed: false, retired: false },
			].map((item) => expect.objectContaining({ ...item, builtIn: true })),
		);
	});

	it("records an administrator's removal apart from the retirement", async () => {
		await expect(deleteAsAdmin("retired")).resolves.toMatchObject({
			status: 200,
		});

		const [row] = await database.db
			.select()
			.from(schema.exercises)
			.where(eq(schema.exercises.id, "retired"));
		expect(row).toMatchObject({
			retiredAt,
			archivedAt: expect.any(Date),
		});
	});
});

describe("importing workouts that name an archived exercise", () => {
	const importCustom = () => importNamed("Landmine Press");
	const importNamed = (name: string) => {
		signIn("user_1");
		return call(
			ImportRoute,
			"POST",
			"/api/import",
			{},
			{
				format: "csv",
				content: `Date,Workout Name,Exercise,Weight,Reps\n2026-04-01,Push,${name},40,10`,
			},
		);
	};

	beforeEach(async () => {
		await addSession(database.db, {
			id: "logged",
			userId: "user_1",
			startTime: new Date("2026-01-01T10:00:00Z"),
			groups: [[{ exerciseId: "custom", order: 0 }]],
		});
		await deleteAsUser("custom");
	});

	it("prefers an active exercise with the same name", async () => {
		await database.db.insert(schema.exercises).values({
			id: "replacement",
			name: "Landmine Press",
			categoryId: "strength",
			createdByUserId: "user_1",
		});

		await expect(importCustom()).resolves.toMatchObject({
			status: 200,
			body: { importedSessions: 1, createdExercises: 0 },
		});

		expect(setIds("replacement")).toHaveLength(1);
		expect(setIds("custom")).toEqual(["logged_group_0_set_0"]);
	});

	it("prefers an active exercise to one the catalog has retired", async () => {
		await database.db.insert(schema.exercises).values([
			{
				id: "retired",
				name: "Bench Press",
				catalogKey: "bench-press",
				categoryId: "strength",
				retiredAt: new Date(),
			},
			{
				id: "active",
				name: "Bench Press",
				categoryId: "strength",
				createdByUserId: "user_1",
			},
		]);

		await importNamed("Bench Press");

		expect(setIds("active")).toHaveLength(1);
		expect(setIds("retired")).toEqual([]);
	});

	it("continues the archived exercise's history when nothing active matches", async () => {
		await expect(importCustom()).resolves.toMatchObject({
			status: 200,
			body: { importedSessions: 1, createdExercises: 0 },
		});

		expect(setIds("custom")).toHaveLength(2);
	});
});

describe("workout_sets.exercise_id in SQLite", () => {
	beforeEach(() =>
		addSession(database.db, {
			id: "logged",
			userId: "user_1",
			startTime: new Date("2026-01-01T10:00:00Z"),
			groups: [[{ exerciseId: "custom", order: 0 }]],
		}),
	);

	it("rejects deleting an exercise that a set uses", () => {
		expect(() =>
			database.sqlite.exec("delete from exercises where id = 'custom'"),
		).toThrow(/FOREIGN KEY constraint failed/);
		expect(setIds("custom")).toEqual(["logged_group_0_set_0"]);
	});

	it("still lets a user be deleted with their custom exercises and sets", () => {
		database.sqlite.exec("delete from users where id = 'user_1'");
		expect(setIds("custom")).toEqual([]);
	});
});
