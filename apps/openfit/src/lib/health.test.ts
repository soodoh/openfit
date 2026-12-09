import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ all: vi.fn() }));
vi.mock("@/db", () => ({ db: { all: mocks.all } }));

import journal from "@/db/migrations/meta/_journal.json";
import { isReady, livenessResponse, readinessResponse } from "./health";

describe("health probes", () => {
	it("answers liveness without caching", async () => {
		const response = livenessResponse();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(await response.json()).toEqual({ status: "ok" });
	});

	it("is ready once every shipped migration is applied", async () => {
		mocks.all.mockResolvedValueOnce([{ applied: journal.entries.length }]);
		expect(await isReady()).toBe(true);
		mocks.all.mockResolvedValueOnce([{ applied: journal.entries.length - 1 }]);
		expect(await isReady()).toBe(false);
		mocks.all.mockResolvedValueOnce([]);
		expect(await isReady()).toBe(false);
		mocks.all.mockRejectedValueOnce(new Error("no such table"));
		expect(await isReady()).toBe(false);
	});

	it("answers readiness with 200 or 503", async () => {
		const ready = await readinessResponse(async () => true);
		expect(ready.status).toBe(200);
		expect(await ready.json()).toEqual({ status: "ok" });
		const notReady = await readinessResponse(async () => false);
		expect(notReady.status).toBe(503);
		expect(notReady.headers.get("cache-control")).toBe("no-store");
		expect(await notReady.json()).toEqual({ status: "unavailable" });
	});

	it("checks the database by default", async () => {
		mocks.all.mockResolvedValueOnce([{ applied: journal.entries.length }]);
		expect((await readinessResponse()).status).toBe(200);
	});
});
