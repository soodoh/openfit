import { describe, expect, it, vi } from "vitest";
import {
	createClientIpForwarder,
	createTrustedProxies,
	resolveClientIp,
} from "@/lib/client-ip";

describe("resolveClientIp", () => {
	it("uses the connection address and ignores forwarding headers when no proxy is trusted", () => {
		expect(
			resolveClientIp({
				peerIp: "198.51.100.7",
				headers: new Headers({
					"x-forwarded-for": "203.0.113.1",
					"cf-connecting-ip": "203.0.113.2",
				}),
				trustedProxies: null,
				clientIpHeader: "cf-connecting-ip",
			}),
		).toBe("198.51.100.7");
	});

	it("ignores forwarding headers from a connection outside TRUSTED_PROXIES", () => {
		expect(
			resolveClientIp({
				peerIp: "198.51.100.7",
				headers: new Headers({
					"x-forwarded-for": "203.0.113.1, 172.18.0.3",
					"cf-connecting-ip": "203.0.113.2",
				}),
				trustedProxies: createTrustedProxies(["172.18.0.0/16"]),
				clientIpHeader: null,
			}),
		).toBe("198.51.100.7");
	});

	it("returns no client IP when the runtime gives no connection address", () => {
		expect(
			resolveClientIp({
				peerIp: null,
				headers: new Headers({ "x-forwarded-for": "203.0.113.1" }),
				trustedProxies: createTrustedProxies(["0.0.0.0/0"]),
				clientIpHeader: null,
			}),
		).toBeNull();
	});

	it("walks x-forwarded-for from the right past trusted proxies to the first untrusted hop", () => {
		const resolve = (xff: string) =>
			resolveClientIp({
				peerIp: "::ffff:10.0.0.5",
				headers: new Headers({ "x-forwarded-for": xff }),
				trustedProxies: createTrustedProxies(["10.0.0.0/8", "2001:db8::1"]),
				clientIpHeader: null,
			});
		expect(resolve("198.51.100.66, 203.0.113.1, 10.0.0.9")).toBe("203.0.113.1");
		expect(resolve("203.0.113.1, 2001:db8::1")).toBe("203.0.113.1");
		expect(resolve("2001:db8::abc")).toBe("2001:db8::abc");
	});

	it("reads CLIENT_IP_HEADER instead of x-forwarded-for, for trusted connections only", () => {
		const resolve = (peerIp: string, value: string) =>
			resolveClientIp({
				peerIp,
				headers: new Headers({
					"cf-connecting-ip": value,
					"x-forwarded-for": "198.51.100.66",
				}),
				trustedProxies: createTrustedProxies(["173.245.48.0/20"]),
				clientIpHeader: "cf-connecting-ip",
			});
		expect(resolve("173.245.48.10", " 203.0.113.9 ")).toBe("203.0.113.9");
		expect(resolve("198.51.100.7", "203.0.113.9")).toBe("198.51.100.7");
		expect(resolve("173.245.48.10", "203.0.113.9, 203.0.113.10")).toBe(
			"173.245.48.10",
		);
		expect(resolve("173.245.48.10", "")).toBe("173.245.48.10");
	});

	it("falls back to the trusted connection address when the chain yields no usable client", () => {
		const resolve = (headers: Headers) =>
			resolveClientIp({
				peerIp: "10.0.0.5",
				headers,
				trustedProxies: createTrustedProxies(["10.0.0.0/8"]),
				clientIpHeader: null,
			});
		expect(resolve(new Headers())).toBe("10.0.0.5");
		expect(
			resolve(new Headers({ "x-forwarded-for": "10.1.1.1, 10.2.2.2" })),
		).toBe("10.0.0.5");
		expect(
			resolve(new Headers({ "x-forwarded-for": "203.0.113.1, not-an-ip" })),
		).toBe("10.0.0.5");
		expect(
			resolve(new Headers({ "x-forwarded-for": "203.0.113.1:4431" })),
		).toBe("10.0.0.5");
	});
});

describe("createClientIpForwarder", () => {
	const from = (ip: string, headers: Record<string, string> = {}) =>
		Object.assign(
			new Request("http://localhost/api/auth/sign-in/email", { headers }),
			{
				ip,
			},
		);

	it("hints once that a proxy is probably in front when forwarding headers arrive untrusted", () => {
		const warn = vi.fn();
		const forward = createClientIpForwarder(
			{ trustedProxies: ["172.18.0.0/16"], clientIpHeader: null },
			warn,
		);
		forward(from("198.51.100.7"));
		forward(from("172.18.0.2", { "x-forwarded-for": "203.0.113.1" }));
		expect(warn).not.toHaveBeenCalled();
		forward(from("198.51.100.7", { "x-forwarded-for": "203.0.113.1" }));
		forward(from("198.51.100.8", { "x-forwarded-for": "203.0.113.2" }));
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0]?.[0]).toContain("TRUSTED_PROXIES");
	});

	it("warns at startup that CLIENT_IP_HEADER is ignored without TRUSTED_PROXIES", () => {
		const warn = vi.fn();
		createClientIpForwarder(
			{ trustedProxies: [], clientIpHeader: "cf-connecting-ip" },
			warn,
		);
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0]?.[0]).toMatch(
			/OPENFIT_CLIENT_IP_HEADER .* OPENFIT_TRUSTED_PROXIES/,
		);
	});
});
