import { afterEach, describe, expect, it, vi } from "vitest";
import checkAuthConfig from "@/lib/auth-startup";

type Plugin = (nitroApp: unknown) => void;

describe("auth startup plugin", () => {
	afterEach(() => vi.unstubAllEnvs());

	it("stops startup on an invalid TRUSTED_PROXIES entry", () => {
		vi.stubEnv("TRUSTED_PROXIES", "172.18.0.2,proxy.internal");
		expect(() => (checkAuthConfig as Plugin)({})).toThrow(
			'TRUSTED_PROXIES entry "proxy.internal"',
		);
	});

	it("lets a valid configuration start", () => {
		vi.stubEnv("TRUSTED_PROXIES", "172.18.0.0/16");
		expect(() => (checkAuthConfig as Plugin)({})).not.toThrow();
	});
});
