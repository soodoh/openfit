import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";

const dataDir = mkdtempSync(join(tmpdir(), "openfit-admin-exercises-id-"));
const uploadsDir = join(dataDir, "uploads");
vi.stubEnv("OPENFIT_DATA_DIR", dataDir);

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

import AdminExercisesRoute from "@/routes/api/admin/exercises";
import AdminExerciseDetailRoute from "@/routes/api/admin/exercises.$id";
import UploadsRoute from "@/routes/api/uploads.$";

const listHandlers = AdminExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	POST: (args: { request: Request }) => Promise<Response>;
};

const handlers = AdminExerciseDetailRoute.options.server?.handlers as {
	PATCH: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
	DELETE: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

const uploadHandlers = UploadsRoute.options.server?.handlers as {
	GET: (args: { params: Record<string, string> }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

function writeUploadFile(relativePath: string, contents = "image-bytes") {
	const target = join(uploadsDir, relativePath);
	mkdirSync(join(target, ".."), { recursive: true });
	writeFileSync(target, contents);
	return target;
}

async function createExercise(body: {
	name: string;
	categoryId?: string;
	equipmentId?: string | null;
	level?: "beginner" | "intermediate" | "expert";
	force?: "push" | "pull" | "static" | null;
	mechanic?: "compound" | "isolation" | null;
	primaryMuscleIds?: string[];
	secondaryMuscleIds?: string[];
	instructions?: string[];
	imageUrls?: string[];
}): Promise<string> {
	const response = await listHandlers.POST({
		request: new Request("http://localhost/api/admin/exercises", {
			method: "POST",
			body: JSON.stringify({
				categoryId: "strength",
				...body,
			}),
			headers: { "Content-Type": "application/json" },
		}),
	});
	expect(response.status).toBe(200);
	const payload = (await response.json()) as { id: string };
	return payload.id;
}

type ListedExercise = {
	id: string;
	name: string;
	level: string;
	force: string | null;
	mechanic: string | null;
	equipmentId: string | null;
	categoryId: string;
	primaryMuscleIds: string[];
	secondaryMuscleIds: string[];
	instructions: string[];
	imageUrls: string[];
};

async function listExercises(): Promise<ListedExercise[]> {
	const response = await listHandlers.GET({
		request: new Request("http://localhost/api/admin/exercises?pageSize=100"),
	});
	expect(response.status).toBe(200);
	const payload = (await response.json()) as { items: ListedExercise[] };
	return payload.items;
}

function patchExercise(id: string, body: unknown) {
	return handlers.PATCH({
		request: new Request(`http://localhost/api/admin/exercises/${id}`, {
			method: "PATCH",
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
		}),
		params: { id },
	});
}

function deleteExercise(id: string) {
	return handlers.DELETE({
		request: new Request(`http://localhost/api/admin/exercises/${id}`, {
			method: "DELETE",
		}),
		params: { id },
	});
}

async function seedAdminFixture() {
	const { db } = database();
	await db.insert(schema.users).values([
		{ id: "admin_1", name: "Admin", email: "admin@example.com" },
		{ id: "user_1", name: "Member", email: "member@example.com" },
	]);
	await db.insert(schema.userProfiles).values([
		{ id: "profile_admin", userId: "admin_1", role: "ADMIN" },
		{ id: "profile_user", userId: "user_1", role: "USER" },
	]);
	await db.insert(schema.categories).values([
		{ id: "strength", name: "Strength" },
		{ id: "chest", name: "Chest" },
	]);
	await db.insert(schema.equipment).values([
		{ id: "barbell", name: "Barbell" },
		{ id: "dumbbell", name: "Dumbbell" },
	]);
	await db.insert(schema.muscleGroups).values([
		{ id: "chest", name: "Chest" },
		{ id: "triceps", name: "Triceps" },
		{ id: "shoulders", name: "Shoulders" },
	]);
}

beforeEach(async () => {
	database().reset();
	rmSync(dataDir, { recursive: true, force: true });
	mkdirSync(uploadsDir, { recursive: true });
	await seedAdminFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "admin_1" } });
});

afterAll(() => {
	database().close();
	rmSync(dataDir, { recursive: true, force: true });
	vi.unstubAllEnvs();
});

describe("PATCH /api/admin/exercises/:id", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		const id = await createExercise({ name: "Bench Press" });

		fixture.getSession.mockResolvedValueOnce(null);
		const unauthenticated = await patchExercise(id, { name: "Updated" });
		expect(unauthenticated.status).toBe(401);
		await expect(unauthenticated.json()).resolves.toEqual({
			error: "Unauthorized",
		});

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		const forbidden = await patchExercise(id, { name: "Updated" });
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({ error: "Forbidden" });

		const [exercise] = await listExercises();
		expect(exercise?.name).toBe("Bench Press");
	});

	it("returns 400 for an invalid update payload", async () => {
		const id = await createExercise({ name: "Bench Press" });

		const response = await patchExercise(id, {});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				error: "Invalid request body",
			}),
		);
	});

	it("returns 404 when the exercise does not exist", async () => {
		const response = await patchExercise("exercise_missing", {
			name: "Updated",
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("updates the exercise and its related records", async () => {
		const id = await createExercise({
			name: "Bench Press",
			level: "beginner",
			equipmentId: "dumbbell",
			primaryMuscleIds: ["shoulders"],
			secondaryMuscleIds: ["chest"],
			instructions: ["Old step"],
			imageUrls: ["/old.jpg"],
		});

		const response = await patchExercise(id, {
			name: "Updated Bench Press",
			level: "intermediate",
			force: "push",
			mechanic: "compound",
			equipmentId: "barbell",
			categoryId: "chest",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back", "Press up"],
			imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });

		const [updated] = await listExercises();
		expect(updated).toMatchObject({
			id,
			name: "Updated Bench Press",
			level: "intermediate",
			force: "push",
			mechanic: "compound",
			equipmentId: "barbell",
			categoryId: "chest",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back", "Press up"],
			imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
		});
	});

	it("leaves related records untouched when arrays are omitted from the patch", async () => {
		writeUploadFile("bench.png");
		const id = await createExercise({
			name: "Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back"],
			imageUrls: ["/api/uploads/bench.png"],
		});

		const response = await patchExercise(id, {
			name: "Renamed Bench Press",
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });

		const [updated] = await listExercises();
		expect(updated).toMatchObject({
			id,
			name: "Renamed Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back"],
			imageUrls: ["/api/uploads/bench.png"],
		});
		expect(existsSync(join(uploadsDir, "bench.png"))).toBe(true);
		const served = await uploadHandlers.GET({
			params: { _splat: "bench.png" },
		});
		expect(served.status).toBe(200);
	});

	it("clears related records when relation arrays are explicitly empty", async () => {
		const id = await createExercise({
			name: "Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back"],
			imageUrls: ["/bench-1.jpg"],
		});

		const response = await patchExercise(id, {
			name: "Cleared Bench Press",
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });

		const [updated] = await listExercises();
		expect(updated).toMatchObject({
			id,
			name: "Cleared Bench Press",
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
		});
	});

	it("unlinks removed upload files while keeping uploads retained on the exercise", async () => {
		writeUploadFile("replaced.png");
		writeUploadFile("retained.png");
		writeUploadFile("added.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/replaced.png", "/api/uploads/retained.png"],
		});

		const response = await patchExercise(id, {
			imageUrls: ["/api/uploads/retained.png", "/api/uploads/added.png"],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(join(uploadsDir, "replaced.png"))).toBe(false);
		expect(existsSync(join(uploadsDir, "retained.png"))).toBe(true);
		expect(existsSync(join(uploadsDir, "added.png"))).toBe(true);
		const removedUpload = await uploadHandlers.GET({
			params: { _splat: "replaced.png" },
		});
		expect(removedUpload.status).toBe(404);
	});

	it("preserves removed upload files still referenced by another exercise", async () => {
		writeUploadFile("shared.png");
		writeUploadFile("shared-normalized.png");
		writeUploadFile("orphan.png");
		const firstId = await createExercise({
			name: "Bench Press",
			imageUrls: [
				"/api/uploads/shared.png",
				"/api/uploads/./shared-normalized.png",
				"/api/uploads/orphan.png",
			],
		});
		await createExercise({
			name: "Incline Bench Press",
			imageUrls: [
				"/api/uploads/shared.png",
				"/api/uploads/shared-normalized.png",
			],
		});

		const response = await patchExercise(firstId, {
			imageUrls: [],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(join(uploadsDir, "orphan.png"))).toBe(false);
		expect(existsSync(join(uploadsDir, "shared.png"))).toBe(true);
		expect(existsSync(join(uploadsDir, "shared-normalized.png"))).toBe(true);
	});

	it("ignores missing upload files, non-upload URLs, and path traversal inputs", async () => {
		const outsideFile = join(dataDir, "outside.txt");
		writeFileSync(outsideFile, "do-not-delete");
		writeUploadFile("present-orphan.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: [
				"/api/uploads/missing-on-disk.png",
				"https://cdn.example.com/bench.png",
				"/images/static-bench.png",
				"/api/uploads/../outside.txt",
				"/api/uploads/present-orphan.png",
			],
		});

		const response = await patchExercise(id, {
			imageUrls: [],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(outsideFile)).toBe(true);
		expect(existsSync(join(uploadsDir, "present-orphan.png"))).toBe(false);
	});

	it("returns 500 when updating an exercise throws an unexpected error", async () => {
		writeUploadFile("keep-on-patch-error.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/keep-on-patch-error.png"],
		});
		const { sqlite } = database();
		sqlite.exec(
			"create temp trigger fail_exercise_update before update on exercises begin select raise(abort, 'boom'); end",
		);
		let response: Response;
		try {
			response = await patchExercise(id, {
				name: "Updated Bench Press",
				imageUrls: [],
			});
		} finally {
			sqlite.exec("drop trigger fail_exercise_update");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to update exercise",
		});
		expect(existsSync(join(uploadsDir, "keep-on-patch-error.png"))).toBe(true);
	});
});

describe("DELETE /api/admin/exercises/:id", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		const id = await createExercise({ name: "Bench Press" });

		fixture.getSession.mockResolvedValueOnce(null);
		const unauthenticated = await deleteExercise(id);
		expect(unauthenticated.status).toBe(401);
		await expect(unauthenticated.json()).resolves.toEqual({
			error: "Unauthorized",
		});

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		const forbidden = await deleteExercise(id);
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({ error: "Forbidden" });

		await expect(listExercises()).resolves.toHaveLength(1);
	});

	it("returns 404 when the exercise does not exist", async () => {
		const response = await deleteExercise("exercise_missing");

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("deletes the exercise and related records", async () => {
		const id = await createExercise({
			name: "Bench Press",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Lie back"],
			imageUrls: ["/bench-1.jpg"],
		});

		const response = await deleteExercise(id);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		await expect(listExercises()).resolves.toEqual([]);
	});

	it("unlinks orphaned upload files on delete while preserving files used by other exercises", async () => {
		writeUploadFile("delete-orphan.png");
		writeUploadFile("delete-shared.png");
		const deletedId = await createExercise({
			name: "Bench Press",
			imageUrls: [
				"/api/uploads/delete-orphan.png",
				"/api/uploads/delete-shared.png",
			],
		});
		const keptId = await createExercise({
			name: "Dumbbell Bench Press",
			imageUrls: ["/api/uploads/delete-shared.png"],
		});

		const response = await deleteExercise(deletedId);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(join(uploadsDir, "delete-orphan.png"))).toBe(false);
		expect(existsSync(join(uploadsDir, "delete-shared.png"))).toBe(true);
		const remaining = await listExercises();
		expect(remaining.map((exercise) => exercise.id)).toEqual([keptId]);
	});

	it("ignores missing upload files, non-upload URLs, and traversal paths on delete", async () => {
		const outsideFile = join(dataDir, "outside-delete.txt");
		writeFileSync(outsideFile, "do-not-delete");
		writeUploadFile("delete-present.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: [
				"/api/uploads/already-gone.png",
				"https://cdn.example.com/bench.png",
				"/api/uploads/../outside-delete.txt",
				"/api/uploads//etc/passwd",
				"/api/uploads/delete-present.png",
			],
		});

		const response = await deleteExercise(id);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(outsideFile)).toBe(true);
		expect(existsSync(join(uploadsDir, "delete-present.png"))).toBe(false);
	});

	it("returns 500 when unlinking an orphaned upload fails with a non-ENOENT error", async () => {
		mkdirSync(join(uploadsDir, "directory-entry"), { recursive: true });
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/directory-entry"],
		});

		const response = await deleteExercise(id);

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to delete exercise",
		});
	});

	it("returns 500 when deleting an exercise throws an unexpected error", async () => {
		writeUploadFile("keep-on-error.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/keep-on-error.png"],
		});
		const { sqlite } = database();
		sqlite.exec(
			"create temp trigger fail_exercise_delete before delete on exercises begin select raise(abort, 'boom'); end",
		);
		let response: Response;
		try {
			response = await deleteExercise(id);
		} finally {
			sqlite.exec("drop trigger fail_exercise_delete");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to delete exercise",
		});
		expect(existsSync(join(uploadsDir, "keep-on-error.png"))).toBe(true);
	});
});
