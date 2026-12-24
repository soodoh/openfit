import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addSession, seedReferenceData } from "@/test/workout-seed";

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

import CurrentSessionRoute from "@/routes/api/sessions/current";
import SessionRoute from "@/routes/api/sessions.$id";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

const currentHandlers = CurrentSessionRoute.options.server
	?.handlers as unknown as { GET: Handler };
const idHandlers = SessionRoute.options.server?.handlers as unknown as {
	GET: Handler;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function get({ GET }: { GET: Handler }, id = "") {
	const response = await GET({
		request: new Request("http://localhost/"),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

const readCurrent = () => get(currentHandlers);

const NONE = { status: 200, body: null };
const EARLIER = new Date("2026-04-12T10:00:00.000Z");
const LATER = new Date("2026-04-12T12:00:00.000Z");

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("GET /api/sessions/current", () => {
	it("returns null when signed out", async () => {
		await addSession(database().db, {
			id: "active",
			userId: "user_1",
			startTime: EARLIER,
			endTime: null,
			groups: [],
		});
		fixture.getSession.mockResolvedValue(null);

		await expect(readCurrent()).resolves.toEqual(NONE);
	});

	it("returns null when only another user has an unfinished session", async () => {
		const { db } = database();
		await addSession(db, {
			id: "finished",
			userId: "user_1",
			startTime: EARLIER,
			groups: [],
		});
		await addSession(db, {
			id: "theirs",
			userId: "user_2",
			startTime: EARLIER,
			endTime: null,
			groups: [],
		});

		await expect(readCurrent()).resolves.toEqual(NONE);
	});

	it("returns the latest unfinished session in full, as reading it does", async () => {
		const { db } = database();
		for (const session of [
			{ id: "latest", startTime: LATER },
			{ id: "forgotten", startTime: EARLIER },
		]) {
			await addSession(db, {
				...session,
				userId: "user_1",
				endTime: null,
				groups: [[{ exerciseId: "ex_1", order: 0 }]],
			});
		}

		const { status, body } = await readCurrent();

		expect(status).toBe(200);
		expect(body).toMatchObject({
			id: "latest",
			startTime: "2026-04-12T12:00:00.000Z",
			endTime: null,
			setGroups: [{ sets: [{ exercise: { id: "ex_1" } }] }],
		});
		await expect(get(idHandlers, "latest")).resolves.toEqual({
			status: 200,
			body,
		});
	});
});
