import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const fixture = vi.hoisted(() => ({
	sqlite: undefined as DatabaseSync | undefined,
}));

// Replace only the SQLite runtime adapter, not configuration, policy, routes, or Better Auth.
// The production migrations and schema run against a disposable native SQLite database.
vi.mock("@/db", async () => {
	const { DatabaseSync } = await import("node:sqlite");
	const { readFileSync, readdirSync } = await import("node:fs");
	const { drizzle } = await import("drizzle-orm/sqlite-proxy");
	const { schema } = await import("@/db/schema");
	const sqlite = new DatabaseSync(":memory:");
	fixture.sqlite = sqlite;
	const migrations = new URL("../../db/migrations/", import.meta.url);
	for (const name of readdirSync(migrations)
		.filter((name) => name.endsWith(".sql"))
		.sort()) {
		sqlite.exec(readFileSync(new URL(name, migrations), "utf8"));
	}
	sqlite.exec("PRAGMA foreign_keys=ON");
	const db = drizzle(
		async (sql, params, method) => {
			const statement = sqlite.prepare(sql);
			const values = params as SQLInputValue[];
			if (method === "run") {
				statement.run(...values);
				return { rows: [] };
			}
			statement.setReturnArrays(true);
			const rows =
				method === "get" ? statement.get(...values) : statement.all(...values);
			return { rows: rows as unknown as unknown[] };
		},
		{ schema },
	);
	return { db };
});

// Random, read-only secret files, as every harness passes them.
const secretsDir = mkdtempSync(join(tmpdir(), "openfit-auth-integration-"));
function secretFile(name: string, value: string): string {
	const file = join(secretsDir, name);
	writeFileSync(file, `${value}\n`);
	chmodSync(file, 0o400);
	return file;
}
const betterAuthSecretFile = secretFile(
	"better_auth_secret",
	"test-only-secret-that-is-at-least-thirty-two-characters",
);
const oidcClientSecretFile = secretFile(
	"oidc_client_secret",
	"test-client-secret",
);
function stubInstanceEnv() {
	vi.stubEnv("OPENFIT_ORIGIN", baseURL);
	vi.stubEnv("OPENFIT_BETTER_AUTH_SECRET_FILE", betterAuthSecretFile);
}

const baseURL = "http://localhost:3000";
const credentials = {
	email: "first@example.com",
	password: "Password1!",
	name: "First user",
};
function request(path: string, body: unknown) {
	return new Request(`${baseURL}/api/auth/${path}`, {
		method: "POST",
		headers: { "content-type": "application/json", origin: baseURL },
		body: JSON.stringify(body),
	});
}
async function load() {
	const { auth } = await import("@/lib/auth");
	const { registrationPolicy } = await import("@/lib/auth-policy");
	const { Route } = await import("@/routes/api/auth.$");
	const handlers = Route.options.server?.handlers as {
		POST: (args: { request: Request }) => Promise<Response>;
	};
	return { auth, registrationPolicy, handlers };
}
function identityProvider(allowAccountCreation: boolean) {
	vi.stubEnv("OPENFIT_OIDC_1_PROVIDER_ID", "company");
	vi.stubEnv("OPENFIT_OIDC_1_CLIENT_ID", "test-client");
	vi.stubEnv("OPENFIT_OIDC_1_CLIENT_SECRET_FILE", oidcClientSecretFile);
	vi.stubEnv("OPENFIT_OIDC_1_ISSUER", "https://identity.example");
	vi.stubEnv(
		"OPENFIT_OIDC_1_ALLOW_ACCOUNT_CREATION",
		String(allowAccountCreation),
	);
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: string | URL | Request) => {
			const url =
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url;
			if (url === "https://identity.example/.well-known/openid-configuration")
				return Response.json({
					issuer: "https://identity.example",
					authorization_endpoint: "https://identity.example/authorize",
					token_endpoint: "https://identity.example/token",
					userinfo_endpoint: "https://identity.example/userinfo",
				});
			if (url === "https://identity.example/token")
				return Response.json({
					access_token: "test-access",
					token_type: "Bearer",
				});
			if (url === "https://identity.example/userinfo")
				return Response.json({
					id: "oidc-user",
					sub: "oidc-user",
					name: "OIDC user",
					email: "oidc@example.com",
					email_verified: true,
				});
			throw new Error(`Unexpected external fetch: ${url}`);
		}),
	);
}
async function callback(
	auth: Awaited<ReturnType<typeof load>>["auth"],
	initiation: Response,
) {
	const payload = (await initiation.json()) as { url: string };
	const state = new URL(payload.url).searchParams.get("state");
	const cookie = initiation.headers
		.getSetCookie()
		.map((value) => value.split(";", 1)[0])
		.join("; ");
	return auth.handler(
		new Request(
			`${baseURL}/api/auth/callback/company?state=${encodeURIComponent(state ?? "")}&code=test-code`,
			{ headers: { cookie } },
		),
	);
}

afterAll(() => {
	fixture.sqlite?.close();
	rmSync(secretsDir, { recursive: true, force: true });
});

describe("registration through real Better Auth and SQLite", () => {
	beforeEach(() => {
		vi.resetModules();
		fixture.sqlite?.exec("delete from users; delete from verifications");
		for (const key of Object.keys(process.env).filter((key) =>
			/^(OPENFIT_)?(AUTH_|OIDC_\d+_)/.test(key),
		))
			vi.stubEnv(key, "");
		vi.stubEnv("OPENFIT_DISABLE_REGISTRATION", "true");
		vi.stubEnv("OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION", "true");
		stubInstanceEnv();
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("creates the bootstrap ADMIN, closes registration, and preserves existing-user sign-in", async () => {
		const { auth, registrationPolicy, handlers } = await load();
		expect(
			(await registrationPolicy.getProviderStatus()).bootstrapAvailable,
		).toBe(true);
		const first = await handlers.POST({
			request: request("sign-up/email", credentials),
		});
		expect(first.status).toBe(200);
		expect(
			fixture.sqlite?.prepare("select role from user_profiles").get(),
		).toMatchObject({ role: "ADMIN" });
		expect(
			(await registrationPolicy.getProviderStatus()).emailPassword
				.registrationEnabled,
		).toBe(false);
		const second = await handlers.POST({
			request: request("sign-up/email", {
				...credentials,
				email: "second@example.com",
			}),
		});
		expect(second.status).toBe(403);
		await expect(
			auth.api.signUpEmail({
				body: { ...credentials, email: "direct@example.com" },
			}),
		).rejects.toThrow("Email/password registration is disabled");
		const signIn = await handlers.POST({
			request: request("sign-in/email", credentials),
		});
		expect(signIn.status).toBe(200);
		expect(
			fixture.sqlite?.prepare("select count(*) as total from users").get(),
		).toMatchObject({ total: 1 });
	});

	it("allows the seed-style direct signup but rejects unclassified internal creation", async () => {
		const { auth } = await load();
		const context = await auth.$context;
		await expect(
			context.internalAdapter.createUser(
				{
					name: "Unknown",
					email: "unknown@example.com",
					emailVerified: false,
				},
				{ method: "admin" },
			),
		).rejects.toThrow("Account creation origin is not recognized");
		expect(
			fixture.sqlite?.prepare("select count(*) as total from users").get(),
		).toMatchObject({ total: 0 });
		const created = await auth.api.signUpEmail({ body: credentials });
		expect(created.user.email).toBe(credentials.email);
		expect(
			fixture.sqlite?.prepare("select role from user_profiles").get(),
		).toMatchObject({ role: "ADMIN" });
	});

	it("uses the startup configuration consistently even if the environment later changes", async () => {
		const { handlers, registrationPolicy } = await load();
		expect(
			(await handlers.POST({ request: request("sign-up/email", credentials) }))
				.status,
		).toBe(200);
		vi.stubEnv("OPENFIT_DISABLE_REGISTRATION", "false");
		vi.stubEnv("OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION", "false");
		expect(
			(await registrationPolicy.getProviderStatus()).emailPassword
				.registrationEnabled,
		).toBe(false);
		expect(
			(
				await handlers.POST({
					request: request("sign-up/email", {
						...credentials,
						email: "later@example.com",
					}),
				})
			).status,
		).toBe(403);
	});

	it("honors OIDC opt-in through the current social initiation and callback paths after bootstrap", async () => {
		identityProvider(true);
		const { auth, handlers } = await load();
		expect(
			(await handlers.POST({ request: request("sign-up/email", credentials) }))
				.status,
		).toBe(200);
		const initiation = await handlers.POST({
			request: request("sign-in/social", {
				provider: "company",
				callbackURL: "/",
				requestSignUp: true,
			}),
		});
		expect(initiation.status).toBe(200);
		const completed = await callback(auth, initiation);
		expect(completed.status).toBe(302);
		expect(
			fixture.sqlite
				?.prepare("select email from users where email = 'oidc@example.com'")
				.get(),
		).toMatchObject({ email: "oidc@example.com" });
		expect(
			fixture.sqlite
				?.prepare(
					"select role from user_profiles join users on users.id = user_profiles.user_id where email = 'oidc@example.com'",
				)
				.get(),
		).toMatchObject({ role: "USER" });
	});

	it("bootstraps an OIDC ADMIN and permits its later sign-in with registration closed", async () => {
		identityProvider(false);
		const { auth, handlers } = await load();
		const first = await handlers.POST({
			request: request("sign-in/social", {
				provider: "company",
				callbackURL: "/",
				requestSignUp: true,
			}),
		});
		expect(first.status).toBe(200);
		const created = await callback(auth, first);
		expect(created.status).toBe(302);
		expect(
			new URL(created.headers.get("location") ?? "", baseURL).pathname,
		).toBe("/");
		expect(
			fixture.sqlite?.prepare("select role from user_profiles").get(),
		).toMatchObject({ role: "ADMIN" });
		const returning = await handlers.POST({
			request: request("sign-in/social", {
				provider: "company",
				callbackURL: "/",
			}),
		});
		expect(returning.status).toBe(200);
		const signedIn = await callback(auth, returning);
		expect(signedIn.status).toBe(302);
		expect(
			new URL(signedIn.headers.get("location") ?? "", baseURL).pathname,
		).toBe("/");
		expect(
			fixture.sqlite?.prepare("select count(*) as total from users").get(),
		).toMatchObject({ total: 1 });
	});

	it("rechecks a closed OIDC provider when bootstrap disappears between initiation and callback", async () => {
		identityProvider(false);
		const { auth, handlers } = await load();
		const initiation = await handlers.POST({
			request: request("sign-in/social", {
				provider: "company",
				callbackURL: "/",
				requestSignUp: true,
			}),
		});
		expect(initiation.status).toBe(200);
		expect(
			(await handlers.POST({ request: request("sign-up/email", credentials) }))
				.status,
		).toBe(200);
		await callback(auth, initiation);
		expect(
			fixture.sqlite?.prepare("select count(*) as total from users").get(),
		).toMatchObject({ total: 1 });
		expect(
			fixture.sqlite
				?.prepare("select email from users where email = 'oidc@example.com'")
				.get(),
		).toBeUndefined();
	});
});

describe("rate limiting with the production limiter on", () => {
	// Better Auth's memory store is module state that outlives vi.resetModules,
	// so each test starts a minute later, after every earlier bucket has expired.
	let clock = Date.now();
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		clock += 60_000;
		vi.setSystemTime(clock);
		vi.resetModules();
		stubInstanceEnv();
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.useRealTimers();
	});

	async function limitedAuth() {
		const { betterAuth } = await import("better-auth");
		const { createClientIpForwarder } = await import("@/lib/client-ip");
		const { auth } = await load();
		const { authConfig } = await import("@/lib/auth-policy");
		const limited = betterAuth({
			...auth.options,
			rateLimit: { ...auth.options.rateLimit, enabled: true },
		});
		const withClientIp = createClientIpForwarder(authConfig.clientIp, () => {});
		return (request: Request) => limited.handler(withClientIp(request));
	}
	function signIn(peerIp: string | null, headers: Record<string, string> = {}) {
		const signInRequest = request("sign-in/email", {
			email: "nobody@example.com",
			password: "x",
		});
		for (const [name, value] of Object.entries(headers))
			signInRequest.headers.set(name, value);
		return peerIp === null
			? signInRequest
			: Object.assign(signInRequest, { ip: peerIp });
	}
	async function statuses(
		handle: (request: Request) => Promise<Response>,
		requests: Request[],
	) {
		const result: number[] = [];
		for (const next of requests) result.push((await handle(next)).status);
		return result;
	}

	// A 429 from get-session makes the client treat a signed-in user as a guest.
	it("never limits get-session, but still limits sign-in", async () => {
		const handle = await limitedAuth();
		const sessionStatuses = new Set<number>();
		for (let i = 0; i < 150; i++) {
			const response = await handle(
				Object.assign(new Request(`${baseURL}/api/auth/get-session`), {
					ip: "198.51.100.7",
				}),
			);
			sessionStatuses.add(response.status);
		}
		expect([...sessionStatuses]).toEqual([200]);
		expect(
			await statuses(
				handle,
				[1, 2, 3, 4].map(() => signIn("198.51.100.7")),
			),
		).toEqual([401, 401, 401, 429]);
	});

	it("gives each connection address its own sign-in bucket", async () => {
		const handle = await limitedAuth();
		expect(
			await statuses(handle, [
				signIn("127.0.0.1"),
				signIn("::ffff:127.0.0.1"),
				signIn("127.0.0.1"),
				signIn("127.0.0.1"),
				signIn("::1"),
			]),
		).toEqual([401, 401, 401, 429, 401]);
	});

	it("ignores client-chosen forwarding and client IP headers", async () => {
		const handle = await limitedAuth();
		expect(
			await statuses(
				handle,
				[1, 2, 3, 4].map((i) =>
					signIn("198.51.100.7", {
						"x-forwarded-for": `203.0.113.${i}`,
						"x-openfit-client-ip": `203.0.113.${i + 10}`,
					}),
				),
			),
		).toEqual([401, 401, 401, 429]);
	});

	it("separates clients behind a trusted proxy by their forwarded address", async () => {
		vi.stubEnv("OPENFIT_TRUSTED_PROXIES", "172.18.0.0/16");
		const handle = await limitedAuth();
		const viaProxy = (client: string) =>
			signIn("172.18.0.2", { "x-forwarded-for": `${client}, 172.18.0.3` });
		expect(
			await statuses(handle, [
				viaProxy("203.0.113.1"),
				viaProxy("203.0.113.1"),
				viaProxy("203.0.113.1"),
				viaProxy("203.0.113.1"),
				viaProxy("203.0.113.2"),
			]),
		).toEqual([401, 401, 401, 429, 401]);
	});

	it("keeps one shared, still-limited bucket when the runtime gives no connection address", async () => {
		const handle = await limitedAuth();
		expect(
			await statuses(
				handle,
				[1, 2, 3, 4].map((i) =>
					signIn(null, { "x-openfit-client-ip": `203.0.113.${i}` }),
				),
			),
		).toEqual([401, 401, 401, 429]);
	});
});
