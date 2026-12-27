import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import { seedReferenceData } from "@/test/workout-seed";

const mocks = vi.hoisted(() => ({ requireAuth: vi.fn() }));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import ImportRoute from "@/routes/api/import";

const handlers = ImportRoute.options.server?.handlers as {
	POST: (args: { request: Request }) => Promise<Response>;
};

async function postImport(body: unknown) {
	const response = await handlers.POST({
		request: new Request("http://localhost/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	});
	return { status: response.status, body: await response.json() };
}

const savedSessions = () =>
	database.db.select().from(schema.workoutSessions).all();

const CSV_FILE = {
	format: "csv",
	content: "Workout Name,Exercise,Reps\nPush,ex_1,5\nPush,Landmine Press,8",
};

describe("POST /api/import", () => {
	beforeEach(async () => {
		database.reset();
		await seedReferenceData(database.db);
		mocks.requireAuth.mockReset();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterAll(() => database.close());

	it("imports a pretty-printed JSON export of 15,000 sets, over 5 MiB", async () => {
		// Exports were indented like this, so users have files of this shape.
		const set = {
			exerciseName: "Barbell Bench Press - Medium Grip",
			type: "NORMAL",
			reps: 10,
			repetitionUnit: "Repetitions",
			weight: 102.5,
			weightUnit: "lb",
			restTime: 120,
			rpe: 8.5,
			completed: true,
		};
		const content = JSON.stringify(
			{
				version: 1,
				sessions: Array.from({ length: 750 }, (_, index) => ({
					name: `Workout ${index}`,
					startTime: new Date(Date.UTC(2024, 0, 1, index)).toISOString(),
					setGroups: [{ sets: Array.from({ length: 20 }, () => set) }],
				})),
			},
			null,
			2,
		);
		expect(content.length).toBeGreaterThan(5 * 1024 * 1024);

		await expect(postImport({ format: "json", content })).resolves.toEqual({
			status: 200,
			body: { importedSessions: 750, importedRoutines: 0, createdExercises: 1 },
		});
		await expect(database.db.$count(schema.workoutSets)).resolves.toBe(15_000);
	});

	it("returns 400 naming the limit when the content is over it", async () => {
		const content = "a".repeat(50 * 1024 * 1024 + 1);

		await expect(postImport({ format: "csv", content })).resolves.toMatchObject(
			{
				status: 400,
				body: {
					issues: [
						{ message: "Import content exceeds maximum allowed size of 50MB" },
					],
				},
			},
		);
		expect(savedSessions()).toEqual([]);
	});

	it("returns 401 when signed out", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		await expect(postImport(CSV_FILE)).resolves.toMatchObject({ status: 401 });
		expect(savedSessions()).toEqual([]);
	});

	it("returns 400 for an unsupported format", async () => {
		await expect(
			postImport({ format: "xml", content: "hi" }),
		).resolves.toMatchObject({ status: 400 });
	});

	it("returns 400 with the reason when the file can't be imported", async () => {
		await expect(
			postImport({ format: "json", content: "{bad" }),
		).resolves.toEqual({ status: 400, body: { error: "Invalid JSON file" } });
	});

	it("returns 400 when reference data is missing", async () => {
		database.sqlite.exec("delete from weight_units");

		await expect(postImport(CSV_FILE)).resolves.toEqual({
			status: 400,
			body: {
				error:
					"Reference data (categories and units) must be seeded before importing",
			},
		});
	});

	it("saves the file's records for the signed-in user and counts them", async () => {
		await expect(postImport(CSV_FILE)).resolves.toEqual({
			status: 200,
			body: { importedSessions: 1, importedRoutines: 0, createdExercises: 1 },
		});
		expect(savedSessions()).toMatchObject([{ name: "Push", userId: "user_1" }]);
	});

	it("returns 500 without details when saving fails", async () => {
		database.sqlite.exec(
			"create temp trigger fail_import before insert on workout_sets begin select raise(abort, 'insert blocked'); end",
		);
		try {
			await expect(postImport(CSV_FILE)).resolves.toEqual({
				status: 500,
				body: { error: "Failed to import data" },
			});
		} finally {
			database.sqlite.exec("drop trigger fail_import");
		}
		expect(savedSessions()).toEqual([]);
	});
});
