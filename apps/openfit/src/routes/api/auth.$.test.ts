import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	authHandler: vi.fn(),
	checkRequest: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { handler: mocks.authHandler } }));
vi.mock("@/lib/auth-policy", () => ({
	authConfig: { clientIp: { trustedProxies: [], clientIpHeader: null } },
	registrationPolicy: { checkRequest: mocks.checkRequest },
}));

import AuthRoute from "@/routes/api/auth.$";

const handlers = AuthRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	POST: (args: { request: Request }) => Promise<Response>;
};

describe("auth request adapter", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.checkRequest.mockResolvedValue(null);
		mocks.authHandler.mockResolvedValue(
			new Response("auth ok", { status: 207 }),
		);
	});
	function dispatched(): Request {
		return mocks.authHandler.mock.calls[0]?.[0] as Request;
	}
	it("delegates GET without a signup preflight", async () => {
		const request = new Request("http://localhost/api/auth/get-session");
		expect((await handlers.GET({ request })).status).toBe(207);
		expect(mocks.checkRequest).not.toHaveBeenCalled();
		expect(dispatched().url).toBe(request.url);
	});
	it("passes the connection address to Better Auth, replacing a client-sent copy", async () => {
		const request = Object.assign(
			new Request("http://localhost/api/auth/get-session", {
				headers: {
					"x-openfit-client-ip": "203.0.113.99",
					"x-forwarded-for": "203.0.113.98",
				},
			}),
			{ ip: "::ffff:198.51.100.7" },
		);
		await handlers.GET({ request });
		expect(dispatched().headers.get("x-openfit-client-ip")).toBe(
			"::ffff:198.51.100.7",
		);
	});
	it("removes a client-sent client IP when the runtime gives no connection address", async () => {
		await handlers.GET({
			request: new Request("http://localhost/api/auth/get-session", {
				headers: { "x-openfit-client-ip": "203.0.113.99" },
			}),
		});
		expect(dispatched().headers.has("x-openfit-client-ip")).toBe(false);
	});
	it("checks and forwards the allowed request with its body and client IP", async () => {
		const request = Object.assign(
			new Request("http://localhost/api/auth/sign-in/social", {
				method: "POST",
				body: '{"provider":"github"}',
			}),
			{ ip: "198.51.100.7" },
		);
		expect((await handlers.POST({ request })).status).toBe(207);
		const checked = mocks.checkRequest.mock.calls[0]?.[0] as Request;
		expect(checked.headers.get("x-openfit-client-ip")).toBe("198.51.100.7");
		expect(dispatched()).toBe(checked);
		expect(await dispatched().json()).toEqual({ provider: "github" });
	});
	it("translates the policy denial without dispatching auth", async () => {
		mocks.checkRequest.mockResolvedValue({
			message: "Email/password registration is disabled",
		});
		const response = await handlers.POST({
			request: new Request("http://localhost/api/auth/sign-up/email", {
				method: "POST",
			}),
		});
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({
			error: "Email/password registration is disabled",
		});
		expect(mocks.authHandler).not.toHaveBeenCalled();
	});
});
