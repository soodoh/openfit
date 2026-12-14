import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const dataDir = mkdtempSync(join(tmpdir(), "openfit-uploads-splat-"));
const uploadsDir = join(dataDir, "uploads");
vi.stubEnv("OPENFIT_DATA_DIR", dataDir);

import UploadsRoute from "@/routes/api/uploads.$";

const handlers = UploadsRoute.options.server?.handlers as {
	GET: ({ params }: { params: Record<string, string> }) => Promise<Response>;
};

beforeEach(() => {
	rmSync(dataDir, { recursive: true, force: true });
	mkdirSync(uploadsDir, { recursive: true });
});

afterAll(() => {
	rmSync(dataDir, { recursive: true, force: true });
	vi.unstubAllEnvs();
});

describe("GET /api/uploads/$", () => {
	it("returns 404 for traversal paths and missing files", async () => {
		writeFileSync(join(dataDir, "secret.txt"), "secret");

		const traversal = await handlers.GET({
			params: { _splat: "../secret.txt" },
		});
		expect(traversal.status).toBe(404);
		expect(await traversal.text()).toBe("Not found");

		const missing = await handlers.GET({
			params: { _splat: "avatars/missing.png" },
		});
		expect(missing.status).toBe(404);
		expect(await missing.text()).toBe("Not found");
	});

	it("serves an existing file with content-type and immutable cache headers", async () => {
		const nested = join(uploadsDir, "avatars");
		mkdirSync(nested, { recursive: true });
		writeFileSync(join(nested, "avatar.webp"), Buffer.from([10, 20, 30]));

		const response = await handlers.GET({
			params: { _splat: "avatars/avatar.webp" },
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/webp");
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=31536000, immutable",
		);
		expect(Buffer.from(await response.arrayBuffer())).toEqual(
			Buffer.from([10, 20, 30]),
		);
	});

	it("returns 404 when attempting to read a directory", async () => {
		mkdirSync(join(uploadsDir, "folder"), { recursive: true });

		const response = await handlers.GET({
			params: { _splat: "folder" },
		});

		expect(response.status).toBe(404);
	});
});
