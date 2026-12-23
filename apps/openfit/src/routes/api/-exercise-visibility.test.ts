import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	addExercise,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
	getSession: vi.fn(),
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import SessionRoute from "@/routes/api/sessions.$id";
import SetGroupsRoute from "@/routes/api/set-groups";
import ReplaceExerciseRoute from "@/routes/api/set-groups.$id.replace-exercise";
import SetsRoute from "@/routes/api/sets";

type Method = "GET" | "POST";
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

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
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
	const { db, reset } = database();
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

afterAll(() => database().close());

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
