import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	livenessResponse: vi.fn(() => new Response("live")),
	readinessResponse: vi.fn(async () => new Response("ready")),
}));
vi.mock("@/lib/health", () => mocks);

import { Route as ApiHealthRoute } from "@/routes/api/health";
import { Route as LiveRoute } from "@/routes/health/live";
import { Route as ReadyRoute } from "@/routes/health/ready";

type Handlers = { GET: () => Response | Promise<Response> };
const handlers = (route: { options: { server?: { handlers?: unknown } } }) =>
	route.options.server?.handlers as Handlers;

describe("health routes", () => {
	it("serves liveness at /health/live", async () => {
		expect(await (await handlers(LiveRoute).GET()).text()).toBe("live");
	});

	it("serves readiness at /health/ready and the /api/health alias", async () => {
		expect(await (await handlers(ReadyRoute).GET()).text()).toBe("ready");
		expect(await (await handlers(ApiHealthRoute).GET()).text()).toBe("ready");
		expect(mocks.readinessResponse).toHaveBeenCalledTimes(2);
	});
});
