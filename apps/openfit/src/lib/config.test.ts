import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
	getDevStorageProxyUrl,
	loadInstanceConfig,
	loadStorageConfig,
} from "./config";
import { type Env, InstanceConfigError } from "./config-source";

const dir = mkdtempSync(join(tmpdir(), "openfit-config-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let counter = 0;
function secretFile(value: string): string {
	counter += 1;
	const file = join(dir, `secret-${counter}`);
	writeFileSync(file, `${value}\n`);
	chmodSync(file, 0o400);
	return file;
}

const BETTER_AUTH_SECRET = "b".repeat(48);
const base: Env = {
	NODE_ENV: "production",
	OPENFIT_ORIGIN: "https://fit.example.com",
	OPENFIT_DATA_DIR: "/data",
	OPENFIT_BETTER_AUTH_SECRET_FILE: secretFile(BETTER_AUTH_SECRET),
};

function issuesOf(env: Env) {
	try {
		loadInstanceConfig(env);
	} catch (error) {
		if (error instanceof InstanceConfigError) return error.issues;
		throw error;
	}
	return [];
}

describe("loadInstanceConfig", () => {
	it("loads a minimal production configuration", () => {
		const { config, warnings } = loadInstanceConfig(base);
		expect(warnings).toEqual([]);
		expect(config).toMatchObject({
			origin: "https://fit.example.com",
			isProduction: true,
			dataDir: "/data",
			databasePath: "/data/openfit.db",
			uploadsDir: "/data/uploads",
			admin: null,
			skipExerciseImageDownloads: false,
		});
		expect(config.secrets.getBetterAuthSecret()).toBe(BETTER_AUTH_SECRET);
		expect(config.secrets.getAdminPassword()).toBeNull();
	});

	it("never exposes secrets through JSON or inspection", () => {
		const { config } = loadInstanceConfig(base);
		expect(JSON.stringify(config)).not.toContain(BETTER_AUTH_SECRET);
		expect(JSON.stringify(config.secrets)).toBe('"[REDACTED]"');
		expect(inspect(config, { depth: 5 })).not.toContain(BETTER_AUTH_SECRET);
		expect(inspect(config.secrets)).toBe("[REDACTED]");
	});

	it("collects every issue into one error", () => {
		expect(() =>
			loadInstanceConfig({
				NODE_ENV: "production",
				BETTER_AUTH_SECRET: "raw-secret-value",
			}),
		).toThrow(
			[
				"Invalid OpenFit configuration:",
				"- OPENFIT_ORIGIN: Required: the public origin people open OpenFit at, such as https://fit.example.com.",
				"- BETTER_AUTH_SECRET: Raw secrets in environment variables are forbidden; mount a read-only secret file and point OPENFIT_BETTER_AUTH_SECRET_FILE to it instead.",
				"- OPENFIT_BETTER_AUTH_SECRET_FILE: Required secret file path is missing.",
			].join("\n"),
		);
	});

	it("refuses a raw secret under the new name without printing it", () => {
		const issues = issuesOf({
			...base,
			OPENFIT_BETTER_AUTH_SECRET: "raw-secret-value",
		});
		expect(issues.map((issue) => issue.variable)).toEqual([
			"OPENFIT_BETTER_AUTH_SECRET",
		]);
		expect(JSON.stringify(issues)).not.toContain("raw-secret-value");
	});

	it("requires a Better Auth secret of at least 32 characters", () => {
		expect(
			issuesOf({
				...base,
				OPENFIT_BETTER_AUTH_SECRET_FILE: secretFile("too-short"),
			}),
		).toEqual([
			{
				variable: "OPENFIT_BETTER_AUTH_SECRET_FILE",
				message: "Secret value is too short (minimum 32 characters required).",
			},
		]);
	});

	describe("origin", () => {
		it("defaults to localhost outside production", () => {
			const { NODE_ENV: _, OPENFIT_ORIGIN: __, ...env } = base;
			expect(loadInstanceConfig(env).config.origin).toBe(
				"http://localhost:3000",
			);
		});

		it("accepts http and normalizes a trailing slash", () => {
			expect(
				loadInstanceConfig({ ...base, OPENFIT_ORIGIN: "http://fit.lan:8080/" })
					.config.origin,
			).toBe("http://fit.lan:8080");
		});

		it("accepts the deprecated BETTER_AUTH_BASE_URL with a warning", () => {
			const { OPENFIT_ORIGIN: _, ...env } = base;
			const { config, warnings } = loadInstanceConfig({
				...env,
				BETTER_AUTH_BASE_URL: "https://old.example.com",
			});
			expect(config.origin).toBe("https://old.example.com");
			expect(warnings).toEqual([
				"BETTER_AUTH_BASE_URL is deprecated and will stop working in a future release; rename it to OPENFIT_ORIGIN.",
			]);
		});

		it("accepts the deprecated VITE_APP_URL fallback with a warning", () => {
			const { OPENFIT_ORIGIN: _, ...env } = base;
			const { config, warnings } = loadInstanceConfig({
				...env,
				VITE_APP_URL: "https://older.example.com",
			});
			expect(config.origin).toBe("https://older.example.com");
			expect(warnings).toEqual([
				"VITE_APP_URL is deprecated and will stop working in a future release; rename it to OPENFIT_ORIGIN.",
			]);
		});

		it("prefers BETTER_AUTH_BASE_URL over VITE_APP_URL, as before", () => {
			const { OPENFIT_ORIGIN: _, ...env } = base;
			expect(
				loadInstanceConfig({
					...env,
					BETTER_AUTH_BASE_URL: "https://old.example.com",
					VITE_APP_URL: "https://older.example.com",
				}).config.origin,
			).toBe("https://old.example.com");
		});

		it.each([
			["not a url", "Must be an http:// or https:// origin URL."],
			["ftp://fit.example.com", "Must use the http:// or https:// scheme."],
			[
				"https://user:pass@fit.example.com",
				"Must not include a username or password.",
			],
			[
				"https://fit.example.com/app",
				"Must be served at the root path '/' without a subpath.",
			],
			[
				"https://fit.example.com/?a=1",
				"Must not include a query string or fragment.",
			],
			[
				"https://fit.example.com/#",
				"Must not include a query string or fragment.",
			],
		])("refuses %s", (origin, message) => {
			expect(issuesOf({ ...base, OPENFIT_ORIGIN: origin })).toEqual([
				{ variable: "OPENFIT_ORIGIN", message },
			]);
		});
	});

	describe("storage", () => {
		it("defaults the data directory to ./data", () => {
			const { OPENFIT_DATA_DIR: _, ...env } = base;
			expect(loadInstanceConfig(env).config.dataDir).toBe(
				join(process.cwd(), "data"),
			);
		});

		it("refuses a relative data directory", () => {
			expect(issuesOf({ ...base, OPENFIT_DATA_DIR: "data" })).toEqual([
				{
					variable: "OPENFIT_DATA_DIR",
					message: "Must be an absolute directory path.",
				},
			]);
		});

		it("accepts the deprecated DATABASE_URL alone with a warning", () => {
			const { config, warnings } = loadStorageConfig({
				DATABASE_URL: "file:/srv/openfit/openfit.db",
			});
			expect(config.databasePath).toBe("/srv/openfit/openfit.db");
			expect(warnings[0]).toContain("set OPENFIT_DATA_DIR instead");
		});

		it("accepts a DATABASE_URL that matches OPENFIT_DATA_DIR", () => {
			const { config, warnings } = loadStorageConfig({
				OPENFIT_DATA_DIR: "/data",
				DATABASE_URL: "file:/data/openfit.db",
			});
			expect(config.databasePath).toBe("/data/openfit.db");
			expect(warnings).toHaveLength(1);
		});

		it("refuses a DATABASE_URL that disagrees with OPENFIT_DATA_DIR", () => {
			expect(() =>
				loadStorageConfig({
					OPENFIT_DATA_DIR: "/data",
					DATABASE_URL: "file:/app/data/openfit.db",
				}),
			).toThrow(
				"- OPENFIT_DATA_DIR: Conflicts with the deprecated DATABASE_URL; remove DATABASE_URL (the database is /data/openfit.db).",
			);
		});
	});

	describe("seeded administrator", () => {
		it("reads the email and password file", () => {
			const { config, warnings } = loadInstanceConfig({
				...base,
				ADMIN_USER: "admin@example.com",
				OPENFIT_ADMIN_PASSWORD_FILE: secretFile("admin-password"),
			});
			expect(config.admin).toEqual({ email: "admin@example.com" });
			expect(config.secrets.getAdminPassword()).toBe("admin-password");
			expect(warnings[0]).toContain("rename it to OPENFIT_ADMIN_USER");
		});

		it("requires both halves and refuses a raw password", () => {
			expect(
				issuesOf({
					...base,
					OPENFIT_ADMIN_USER: "admin@example.com",
					ADMIN_PASSWORD: "raw-password",
				}).map((issue) => issue.variable),
			).toEqual(["ADMIN_PASSWORD", "OPENFIT_ADMIN_PASSWORD_FILE"]);
			expect(
				issuesOf({
					...base,
					OPENFIT_ADMIN_PASSWORD_FILE: secretFile("admin-password"),
				}),
			).toEqual([
				{
					variable: "OPENFIT_ADMIN_USER",
					message: "Required when OPENFIT_ADMIN_PASSWORD_FILE is set.",
				},
			]);
		});
	});

	it("reads the image download switch under either name", () => {
		expect(
			loadInstanceConfig({ ...base, SKIP_EXERCISE_IMAGE_DOWNLOADS: "true" })
				.config.skipExerciseImageDownloads,
		).toBe(true);
	});

	it("serves provider secrets from the store", () => {
		const { config } = loadInstanceConfig({
			...base,
			OPENFIT_AUTH_GOOGLE_ID: "google-id",
			OPENFIT_AUTH_GOOGLE_SECRET_FILE: secretFile("google-secret"),
			OPENFIT_OIDC_1_PROVIDER_ID: "company",
			OPENFIT_OIDC_1_CLIENT_ID: "client",
			OPENFIT_OIDC_1_ISSUER: "https://sso.example.com",
			OPENFIT_OIDC_1_CLIENT_SECRET_FILE: secretFile("oidc-secret"),
		});
		expect(config.secrets.getSocialClientSecret("google")).toBe(
			"google-secret",
		);
		expect(config.secrets.getOidcClientSecret(0)).toBe("oidc-secret");
		expect(() => config.secrets.getSocialClientSecret("github")).toThrow(
			"No github client secret is configured.",
		);
		expect(() => config.secrets.getOidcClientSecret(1)).toThrow(
			"No OIDC provider 1 client secret is configured.",
		);
		expect(JSON.stringify(config)).not.toContain("google-secret");
	});
});

describe("process configuration", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
		delete (globalThis as Record<symbol, unknown>)[
			Symbol.for("openfit.config.printedWarnings")
		];
	});

	async function freshModule() {
		vi.resetModules();
		return import("./config");
	}

	it("loads once and prints each deprecation warning once", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.stubEnv(
			"OPENFIT_BETTER_AUTH_SECRET_FILE",
			base.OPENFIT_BETTER_AUTH_SECRET_FILE,
		);
		vi.stubEnv("TRUSTED_PROXIES", "10.0.0.1");
		vi.stubEnv("OPENFIT_DATA_DIR", "/data");
		const { getInstanceConfig, getStorageConfig } = await freshModule();
		expect(getInstanceConfig()).toBe(getInstanceConfig());
		expect(getStorageConfig()).toBe(getStorageConfig());
		expect(getStorageConfig().dataDir).toBe("/data");
		expect((await freshModule()).getInstanceConfig().auth.clientIp).toEqual({
			trustedProxies: ["10.0.0.1"],
			clientIpHeader: null,
		});
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(
			"[openfit] TRUSTED_PROXIES is deprecated and will stop working in a future release; rename it to OPENFIT_TRUSTED_PROXIES.",
		);
	});

	it("prints deprecation warnings before refusing a configuration", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.stubEnv("OPENFIT_BETTER_AUTH_SECRET_FILE", "");
		vi.stubEnv("DISABLE_REGISTRATION", "yes");
		const { getInstanceConfig } = await freshModule();
		expect(() => getInstanceConfig()).toThrow(
			'- DISABLE_REGISTRATION: Must be "true" or "false".',
		);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("DISABLE_REGISTRATION is deprecated"),
		);
	});

	it("rethrows errors that are not configuration issues", async () => {
		vi.stubEnv("OPENFIT_DATA_DIR", "/data");
		const { getStorageConfig } = await freshModule();
		const resolveSpy = vi.spyOn(process, "cwd").mockImplementation(() => {
			throw new Error("cwd failed");
		});
		vi.stubEnv("OPENFIT_DATA_DIR", "");
		expect(() => getStorageConfig()).toThrow("cwd failed");
		resolveSpy.mockRestore();
	});
});

describe("getDevStorageProxyUrl", () => {
	it("proxies only in development", () => {
		expect(getDevStorageProxyUrl({ NODE_ENV: "production" })).toBeNull();
		expect(getDevStorageProxyUrl({ NODE_ENV: "development" })).toBe(
			"http://convex-backend:3210",
		);
		expect(
			getDevStorageProxyUrl({
				NODE_ENV: "development",
				CONVEX_SELF_HOSTED_URL: "http://convex.local",
			}),
		).toBe("http://convex.local");
	});
});
