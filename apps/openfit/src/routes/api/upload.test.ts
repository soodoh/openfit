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

const dataDir = mkdtempSync(join(tmpdir(), "openfit-upload-route-"));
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

import UploadRoute from "@/routes/api/upload";

const handlers = UploadRoute.options.server?.handlers as {
	DELETE: ({ request }: { request: Request }) => Promise<Response>;
	POST: ({ request }: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

function createUploadRequest(file: File | null): Request {
	const formData = new FormData();
	if (file) {
		formData.set("file", file);
	}
	return {
		formData: vi.fn().mockResolvedValue(formData),
	} as unknown as Request;
}

function createDeleteRequest(search = "") {
	return new Request(`http://localhost/api/upload${search}`, {
		method: "DELETE",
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

describe("POST /api/upload", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		fixture.getSession.mockResolvedValueOnce(null);
		const unauth = await handlers.POST({
			request: createUploadRequest(null),
		});
		expect(unauth.status).toBe(401);

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		const forbidden = await handlers.POST({
			request: createUploadRequest(null),
		});
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({ error: "Forbidden" });
	});

	it("returns 400 when no file is provided or mime type is invalid, and 413 when oversized", async () => {
		const missing = await handlers.POST({
			request: createUploadRequest(null),
		});
		expect(missing.status).toBe(400);
		await expect(missing.json()).resolves.toEqual({
			error: "No file provided",
		});

		const invalidType = await handlers.POST({
			request: createUploadRequest(
				new File([Buffer.from("pdf")], "doc.pdf", { type: "application/pdf" }),
			),
		});
		expect(invalidType.status).toBe(400);

		const oversized = await handlers.POST({
			request: createUploadRequest(
				new File([Buffer.alloc(5 * 1024 * 1024 + 1)], "huge.png", {
					type: "image/png",
				}),
			),
		});
		expect(oversized.status).toBe(413);
	});

	it("writes the uploaded file to uploadsDir and returns its url and filename", async () => {
		const response = await handlers.POST({
			request: createUploadRequest(
				new File([Buffer.from("upload body")], "avatar.png", {
					type: "image/png",
				}),
			),
		});

		expect(response.status).toBe(200);
		const body = (await response.json()) as { path: string; filename: string };
		expect(body.filename).toMatch(/\.png$/);
		expect(body.path).toBe(`/api/uploads/${body.filename}`);
		expect(existsSync(join(uploadsDir, body.filename))).toBe(true);
	});
});

describe("DELETE /api/upload", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		fixture.getSession.mockResolvedValueOnce(null);
		expect(
			(
				await handlers.DELETE({
					request: createDeleteRequest("?filename=a.png"),
				})
			).status,
		).toBe(401);

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		expect(
			(
				await handlers.DELETE({
					request: createDeleteRequest("?filename=a.png"),
				})
			).status,
		).toBe(403);
	});

	it("validates filename, handles missing files with 404, deletes existing files, and returns 500 on unexpected fs errors", async () => {
		const missingParam = await handlers.DELETE({
			request: createDeleteRequest(),
		});
		expect(missingParam.status).toBe(400);

		const traversal = await handlers.DELETE({
			request: createDeleteRequest("?filename=../secret.txt"),
		});
		expect(traversal.status).toBe(400);
		await expect(traversal.json()).resolves.toEqual({
			error: "Invalid filename",
		});

		const notFound = await handlers.DELETE({
			request: createDeleteRequest("?filename=missing.png"),
		});
		expect(notFound.status).toBe(404);
		await expect(notFound.json()).resolves.toEqual({
			error: "File not found",
		});

		const nestedDir = join(uploadsDir, "avatars");
		mkdirSync(nestedDir, { recursive: true });
		const target = join(nestedDir, "avatar.png");
		writeFileSync(target, "bytes");

		const deleted = await handlers.DELETE({
			request: createDeleteRequest("?filename=avatars/avatar.png"),
		});
		expect(deleted.status).toBe(200);
		await expect(deleted.json()).resolves.toEqual({ success: true });
		expect(existsSync(target)).toBe(false);

		const unexpected = await handlers.DELETE({
			request: createDeleteRequest("?filename=avatars"),
		});
		expect(unexpected.status).toBe(500);
		await expect(unexpected.json()).resolves.toEqual({
			error: "Failed to delete file",
		});
	});
});
