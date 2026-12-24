import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	addPlan,
	addRoutineDay,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
	getSession: vi.fn(),
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase({
		emulateAsyncTransactions: false,
	});
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import RoutineDayRoute from "@/routes/api/routine-days.$id";
import SessionRoute from "@/routes/api/sessions.$id";
import ReorderRoute from "@/routes/api/sets/reorder";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

function handler(route: unknown, method: "GET" | "POST"): Handler {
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

async function reorder(body: unknown) {
	const response = await handler(
		ReorderRoute,
		"POST",
	)({
		request: new Request("http://localhost/api/sets/reorder", {
			method: "POST",
			body: JSON.stringify(body),
		}),
		params: {},
	});
	return { status: response.status, body: await response.json() };
}

async function read(route: unknown, id: string) {
	const response = await handler(
		route,
		"GET",
	)({ request: new Request("http://localhost/"), params: { id } });
	return response.json();
}

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	const groups = [[0, 1].map((order) => ({ exerciseId: "ex_1", order }))];
	for (const [id, userId] of [
		["mine", "user_1"],
		["theirs", "user_2"],
	] as const) {
		await addSession(db, { id, userId, startTime: new Date(), groups });
	}
	await addRoutineDay(db, { id: "day", userId: "user_1" });
	await addPlan(db, { userId: "user_1", routineDayId: "day" }, [
		{ order: 0, sets: groups[0] },
	]);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("POST /api/sets/reorder", () => {
	const swapped = {
		setGroupId: "mine_group_0",
		setIds: ["mine_group_0_set_1", "mine_group_0_set_0"],
	};

	it.each([
		{ owner: "session", id: "mine", route: SessionRoute },
		{ owner: "routine day", id: "day", route: RoutineDayRoute },
	])(
		"returns the reordered $owner as a fresh GET does",
		async ({ id, route }) => {
			const setGroupId = `${id}_group_0`;

			const { status, body } = await reorder({
				setGroupId,
				setIds: [`${setGroupId}_set_1`, `${setGroupId}_set_0`],
			});

			expect(status).toBe(200);
			expect(body).toMatchObject({
				id,
				setGroups: [
					{
						sets: [
							{ id: `${setGroupId}_set_1`, order: 0 },
							{ id: `${setGroupId}_set_0`, order: 1 },
						],
					},
				],
			});
			await expect(read(route, id)).resolves.toEqual(body);
		},
	);

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(reorder(swapped)).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("rejects an invalid body", async () => {
		await expect(reorder({})).resolves.toMatchObject({
			status: 400,
			body: {
				error: "Invalid request body",
				issues: [{ path: ["setGroupId"] }, { path: ["setIds"] }],
			},
		});
	});

	it.each([
		{
			setGroupId: "mine_group_0",
			setIds: ["mine_group_0_set_1", "mine_group_0_set_1"],
			status: 400,
			error: "Ids must not repeat",
		},
		{
			setGroupId: "mine_group_0",
			setIds: ["mine_group_0_set_1", "day_group_0_set_0"],
			status: 403,
			error: "Unauthorized",
		},
		{
			setGroupId: "mine_group_0",
			setIds: ["mine_group_0_set_1", "theirs_group_0_set_0"],
			status: 403,
			error: "Unauthorized",
		},
		{
			setGroupId: "theirs_group_0",
			setIds: ["theirs_group_0_set_1"],
			status: 403,
			error: "Unauthorized",
		},
		{
			setGroupId: "missing",
			setIds: ["mine_group_0_set_1"],
			status: 403,
			error: "Unauthorized",
		},
	])(
		"returns $status for $setIds in $setGroupId",
		async ({ setGroupId, setIds, status, error }) => {
			const before = await read(SessionRoute, "mine");

			await expect(reorder({ setGroupId, setIds })).resolves.toEqual({
				status,
				body: { error },
			});

			await expect(read(SessionRoute, "mine")).resolves.toEqual(before);
		},
	);

	it("returns 500 and keeps the order when it can't be saved", async () => {
		const before = await read(SessionRoute, "mine");
		database().sqlite.exec(
			"create temp trigger fail_reorder before update on workout_sets when new.\"order\" = 1 begin select raise(abort, 'boom'); end",
		);

		try {
			await expect(reorder(swapped)).resolves.toEqual({
				status: 500,
				body: { error: "Failed to reorder sets" },
			});
		} finally {
			database().sqlite.exec("drop trigger fail_reorder");
		}

		await expect(read(SessionRoute, "mine")).resolves.toEqual(before);
	});
});
