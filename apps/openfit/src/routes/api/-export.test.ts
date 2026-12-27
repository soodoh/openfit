import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { database } from "@/test/db-mock";
import { addSession, seedReferenceData } from "@/test/workout-seed";

const mocks = vi.hoisted(() => ({ requireAuth: vi.fn() }));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import ExportRoute from "@/routes/api/export";

const handlers = ExportRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

const getExport = (query = "") =>
	handlers.GET({
		request: new Request(`http://localhost/api/export${query}`),
	});

describe("GET /api/export", () => {
	beforeEach(async () => {
		vi.useFakeTimers({
			now: new Date("2026-05-01T12:00:00.000Z"),
			toFake: ["Date"],
		});
		database.reset();
		await seedReferenceData(database.db);
		for (const userId of ["user_1", "user_2"]) {
			await addSession(database.db, {
				id: `${userId}_session`,
				userId,
				startTime: new Date("2026-04-01T10:00:00.000Z"),
				groups: [[{ exerciseId: "ex_1", order: 0 }]],
			});
		}
		mocks.requireAuth.mockReset();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	afterAll(() => database.close());

	it("returns 401 when signed out", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		expect((await getExport()).status).toBe(401);
	});

	it("returns 400 for an unsupported format", async () => {
		expect((await getExport("?format=xml")).status).toBe(400);
	});

	it.each(["", "?format=json"])(
		"downloads the signed-in user's data as a dated JSON file for '%s'",
		async (query) => {
			const response = await getExport(query);

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(
				"application/json; charset=utf-8",
			);
			expect(response.headers.get("Content-Disposition")).toBe(
				'attachment; filename="openfit-export-2026-05-01.json"',
			);
			const body = await response.json();
			expect(body.version).toBe(1);
			expect(body.sessions).toMatchObject([{ name: "user_1_session" }]);
		},
	);

	it("downloads the signed-in user's sessions as a dated CSV file", async () => {
		const response = await getExport("?format=csv");

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/csv; charset=utf-8",
		);
		expect(response.headers.get("Content-Disposition")).toBe(
			'attachment; filename="openfit-export-2026-05-01.csv"',
		);
		await expect(response.text()).resolves.toBe(
			[
				"Date,Workout Name,Duration (min),Exercise,Set Order,Set Type,Weight,Weight Unit,Reps,Rep Unit,RPE,Rest (s),Notes,Body Weight,Body Weight Unit",
				"2026-04-01T10:00:00.000Z,user_1_session,60,ex_1,1,NORMAL,100,kg,5,Repetitions,,0,,,",
			].join("\n"),
		);
	});

	it("returns 500 without details when the data can't be read", async () => {
		database.sqlite.exec("alter table workout_sets rename to moved_sets");
		try {
			const response = await getExport();

			expect(response.status).toBe(500);
			await expect(response.json()).resolves.toEqual({
				error: "Failed to export data",
			});
		} finally {
			database.sqlite.exec("alter table moved_sets rename to workout_sets");
		}
	});
});
