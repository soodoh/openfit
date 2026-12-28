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
import type { ExerciseForce, ExerciseMechanic } from "@/db/schema/exercises";
import { database } from "@/test/db-mock";

const dataDir = mkdtempSync(join(tmpdir(), "openfit-admin-exercises-id-"));
const uploadsDir = join(dataDir, "uploads");
vi.stubEnv("OPENFIT_DATA_DIR", dataDir);

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import AdminExercisesRoute from "@/routes/api/admin/exercises";
import AdminExerciseDetailRoute from "@/routes/api/admin/exercises.$id";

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
	force?: ExerciseForce | null;
	mechanic?: ExerciseMechanic | null;
	primaryMuscleIds?: string[];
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
	const { db } = database;
	await db.insert(schema.users).values([
		{ id: "admin_1", name: "Admin", email: "admin@example.com" },
		{ id: "user_1", name: "Member", email: "member@example.com" },
	]);
	await db.insert(schema.userProfiles).values([
		{ id: "profile_admin", userId: "admin_1", role: "ADMIN" },
		{ id: "profile_user", userId: "user_1", role: "USER" },
	]);
	await db.insert(schema.categories).values({
		id: "strength",
		name: "Strength",
	});
	await db.insert(schema.equipment).values({
		id: "barbell",
		name: "Barbell",
	});
	await db.insert(schema.muscleGroups).values({
		id: "chest",
		name: "Chest",
	});
}

beforeEach(async () => {
	database.reset();
	rmSync(dataDir, { recursive: true, force: true });
	mkdirSync(uploadsDir, { recursive: true });
	await seedAdminFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "admin_1" } });
});

afterAll(() => {
	database.close();
	rmSync(dataDir, { recursive: true, force: true });
	vi.unstubAllEnvs();
});

describe("PATCH /api/admin/exercises/:id", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		const id = await createExercise({ name: "Bench Press" });

		fixture.getSession.mockResolvedValueOnce(null);
		expect((await patchExercise(id, { name: "Updated" })).status).toBe(401);

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		expect((await patchExercise(id, { name: "Updated" })).status).toBe(403);
	});

	it("returns 400 for an invalid payload and 404 for missing or private custom exercises", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values({
			id: "custom_user_ex",
			name: "Private Custom",
			categoryId: "strength",
			createdByUserId: "user_1",
		});

		const badPayload = await patchExercise("custom_user_ex", {});
		expect(badPayload.status).toBe(400);

		const missing = await patchExercise("missing", { name: "Updated" });
		expect(missing.status).toBe(404);
		await expect(missing.json()).resolves.toEqual({
			error: "Exercise not found",
		});

		const privateCustom = await patchExercise("custom_user_ex", {
			name: "Should Not Edit",
		});
		expect(privateCustom.status).toBe(404);
		await expect(privateCustom.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("returns 400 for a catalog illustration's address as an image", async () => {
		const id = await createExercise({ name: "Bench Press" });

		const response = await patchExercise(id, {
			imageUrls: ["/catalog-images/bench-press/1.webp?v=aa"],
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual({
			error: "Catalog illustrations can't be saved as an exercise's images",
		});
	});

	it("updates a shared exercise and prunes replaced uploads", async () => {
		writeUploadFile("old.png");
		writeUploadFile("keep.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/old.png", "/api/uploads/keep.png"],
		});

		const response = await patchExercise(id, {
			name: "Updated Bench Press",
			imageUrls: ["/api/uploads/keep.png"],
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(join(uploadsDir, "old.png"))).toBe(false);
		expect(existsSync(join(uploadsDir, "keep.png"))).toBe(true);
	});

	it("clears equipmentId, force, and mechanic when patched with null", async () => {
		const id = await createExercise({
			name: "Bench Press",
			equipmentId: "barbell",
			force: "push",
			mechanic: "compound",
		});

		const response = await patchExercise(id, {
			equipmentId: null,
			force: null,
			mechanic: null,
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		const stored = await database.db.query.exercises
			.findFirst({
				where: (exercises, { eq }) => eq(exercises.id, id),
			})
			.execute();
		expect(stored).toMatchObject({
			id,
			equipmentId: null,
			force: null,
			mechanic: null,
		});
	});

	it("changes the load type of a shared exercise", async () => {
		const id = await createExercise({ name: "Assisted Dip" });

		const response = await patchExercise(id, { loadType: "assisted" });

		expect(response.status).toBe(200);
		const stored = await database.db.query.exercises
			.findFirst({ where: (exercises, { eq }) => eq(exercises.id, id) })
			.execute();
		expect(stored).toMatchObject({
			name: "Assisted Dip",
			loadType: "assisted",
		});
	});

	it("links a shared exercise to a shared one, never to a custom one", async () => {
		const band = await createExercise({ name: "Band Dip" });
		const dip = await createExercise({ name: "Dip" });
		await database.db.insert(schema.exercises).values({
			id: "admins_custom",
			name: "Admin's Own Dip",
			categoryId: "strength",
			createdByUserId: "admin_1",
		});
		const storedLink = async () => {
			const response = await listHandlers.GET({
				request: new Request("http://localhost/api/admin/exercises"),
			});
			const { items } = (await response.json()) as {
				items: Array<{ id: string; storedUnassistedVersion: unknown }>;
			};
			return items.find(({ id }) => id === band)?.storedUnassistedVersion;
		};

		const linked = await patchExercise(band, {
			loadType: "assisted",
			unassistedVersionId: dip,
		});
		expect(linked.status).toBe(200);
		await expect(storedLink()).resolves.toEqual({
			id: dip,
			name: "Dip",
			archived: false,
		});

		const custom = await patchExercise(band, {
			unassistedVersionId: "admins_custom",
		});
		expect(custom.status).toBe(404);
		await expect(custom.json()).resolves.toEqual({
			error: "Unassisted version not found",
		});
		const itself = await patchExercise(band, { unassistedVersionId: band });
		expect(itself.status).toBe(400);
		await expect(storedLink()).resolves.toMatchObject({ id: dip });
	});

	it("returns 500 on unexpected errors and preserves uploads", async () => {
		writeUploadFile("keep-on-error.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/keep-on-error.png"],
		});
		const { sqlite } = database;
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
		expect(existsSync(join(uploadsDir, "keep-on-error.png"))).toBe(true);
	});
});

describe("DELETE /api/admin/exercises/:id", () => {
	it("returns 401 when unauthenticated, 403 for non-admin, and 404 for missing or private custom exercises", async () => {
		const { db } = database;
		const id = await createExercise({ name: "Bench Press" });
		await db.insert(schema.exercises).values({
			id: "custom_user_ex",
			name: "Private Custom",
			categoryId: "strength",
			createdByUserId: "user_1",
		});

		fixture.getSession.mockResolvedValueOnce(null);
		expect((await deleteExercise(id)).status).toBe(401);

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		expect((await deleteExercise(id)).status).toBe(403);

		const missing = await deleteExercise("missing");
		expect(missing.status).toBe(404);

		const privateCustom = await deleteExercise("custom_user_ex");
		expect(privateCustom.status).toBe(404);
		await expect(privateCustom.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("deletes a shared exercise and prunes its orphaned upload", async () => {
		writeUploadFile("delete-orphan.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/delete-orphan.png"],
		});

		const response = await deleteExercise(id);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(existsSync(join(uploadsDir, "delete-orphan.png"))).toBe(false);
	});

	it("returns 500 when deleting fails unexpectedly", async () => {
		writeUploadFile("keep-on-delete-error.png");
		const id = await createExercise({
			name: "Bench Press",
			imageUrls: ["/api/uploads/keep-on-delete-error.png"],
		});
		const { sqlite } = database;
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
		expect(existsSync(join(uploadsDir, "keep-on-delete-error.png"))).toBe(true);
	});
});
