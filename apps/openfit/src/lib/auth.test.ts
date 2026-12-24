import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";
import { addUser } from "@/test/workout-seed";

const betterAuthMock = vi.fn();
const drizzleAdapterMock = vi.fn();
const genericOAuthMock = vi.fn();
const getAuthConfigMock = vi.fn();
const checkUserCreationMock = vi.fn();

type CapturedAuthConfig = {
	baseURL?: string;
	secret?: string;
	emailAndPassword: {
		enabled: boolean;
	};
	socialProviders: Record<string, unknown>;
	plugins: unknown[];
	callbacks: {
		session: (args: {
			session: { user: Record<string, unknown>; [key: string]: unknown };
			user: { id: string };
		}) => unknown;
	};
	databaseHooks: {
		user: {
			create: {
				before: (
					user: Record<string, unknown>,
					context: Record<string, unknown> | null,
				) => Promise<void>;
				after: (user: { id: string }) => Promise<void>;
			};
		};
	};
};

let capturedConfig: CapturedAuthConfig;

async function loadAuthModule(options?: {
	origin?: string;
	authConfig?: Record<string, unknown>;
}) {
	vi.resetModules();

	betterAuthMock.mockImplementation((config) => {
		capturedConfig = config as CapturedAuthConfig;
		return {
			api: {
				getSession: vi.fn(),
			},
		};
	});
	drizzleAdapterMock.mockReturnValue("drizzle-adapter");
	genericOAuthMock.mockImplementation((plugin) => ({
		type: "generic-oauth",
		plugin,
	}));
	checkUserCreationMock.mockResolvedValue(null);
	getAuthConfigMock.mockReturnValue(
		options?.authConfig ?? {
			registration: {
				disableAll: false,
				disableEmailPassword: false,
			},
			emailPassword: {
				enabled: true,
			},
			socialProviders: {
				google: {
					clientId: "google",
					disableImplicitSignUp: true,
				},
			},
			oidcProviders: [],
		},
	);
	vi.doMock("better-auth", () => ({
		APIError: class APIError extends Error {
			static fromStatus(_status: string, body?: { message?: string }) {
				return new APIError(body?.message ?? "API error");
			}
		},
		betterAuth: betterAuthMock,
	}));
	vi.doMock("better-auth/adapters/drizzle", () => ({
		drizzleAdapter: drizzleAdapterMock,
	}));
	vi.doMock("better-auth/plugins", () => ({
		genericOAuth: genericOAuthMock,
	}));
	// Not `import("@/test/db-mock")`: after `vi.resetModules` that builds another database.
	vi.doMock("@/db", () => ({ db: database.db }));
	vi.doMock("@/lib/auth-policy", () => ({
		authConfig: getAuthConfigMock(),
		registrationPolicy: { checkUserCreation: checkUserCreationMock },
	}));
	vi.doMock("@/lib/config", () => ({
		getInstanceConfig: () => ({
			origin: options?.origin ?? "http://localhost:3000",
			secrets: {
				getBetterAuthSecret: () => "better-auth-secret",
				getSocialClientSecret: (provider: string) => `${provider}-secret`,
				getOidcClientSecret: (index: number) => `oidc-secret-${index}`,
			},
		}),
	}));

	return import("./auth");
}

describe("auth", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		database.reset();
	});

	afterAll(() => database.close());

	it("passes the configured origin and secret explicitly and injects the user id into session callbacks", async () => {
		await loadAuthModule({ origin: "https://auth.example.com" });

		expect(betterAuthMock).toHaveBeenCalledTimes(1);
		expect(capturedConfig.baseURL).toBe("https://auth.example.com");
		expect(capturedConfig.secret).toBe("better-auth-secret");
		expect(capturedConfig.emailAndPassword.enabled).toBe(true);
		expect(capturedConfig.socialProviders).toEqual({
			google: {
				clientId: "google",
				clientSecret: "google-secret",
				disableImplicitSignUp: true,
			},
		});
		expect(capturedConfig.plugins).toEqual([]);
		expect(drizzleAdapterMock).toHaveBeenCalledWith(
			database.db,
			expect.objectContaining({
				provider: "sqlite",
			}),
		);
		expect(
			capturedConfig.callbacks.session({
				session: { token: "abc", user: { email: "athlete@example.com" } },
				user: { id: "user_123" },
			}),
		).toEqual({
			token: "abc",
			user: {
				email: "athlete@example.com",
				id: "user_123",
			},
		});
	});

	it("skips OIDC plugins when no providers are configured", async () => {
		await loadAuthModule({
			authConfig: {
				registration: {
					disableAll: false,
					disableEmailPassword: false,
				},
				emailPassword: {
					enabled: true,
				},
				socialProviders: {},
				oidcProviders: [],
			},
		});

		expect(capturedConfig.baseURL).toBe("http://localhost:3000");
		expect(capturedConfig.plugins).toEqual([]);
		expect(capturedConfig.socialProviders).toEqual({});
	});

	it("configures all indexed OIDC providers for generic OAuth", async () => {
		await loadAuthModule({
			authConfig: {
				registration: {
					disableAll: true,
					disableEmailPassword: false,
				},
				emailPassword: {
					enabled: true,
				},
				socialProviders: {},
				oidcProviders: [
					{
						providerId: "authentik",
						displayName: "Authentik",
						clientId: "oidc-client",
						issuer: "https://issuer.example.com",
						discoveryUrl:
							"https://issuer.example.com/.well-known/openid-configuration",
						scopes: ["openid", "email", "profile"],
						pkce: true,
						allowAccountCreation: false,
					},
					{
						providerId: "authelia",
						displayName: "Authelia",
						clientId: "authelia-client",
						issuer: "https://sso.example.com",
						discoveryUrl:
							"https://sso.example.com/.well-known/openid-configuration",
						scopes: ["openid", "email"],
						pkce: true,
						allowAccountCreation: true,
					},
				],
			},
		});

		expect(genericOAuthMock).toHaveBeenCalledWith({
			config: [
				expect.objectContaining({
					providerId: "authentik",
					clientId: "oidc-client",
					clientSecret: "oidc-secret-0",
					disableImplicitSignUp: true,
				}),
				expect.objectContaining({
					providerId: "authelia",
					clientId: "authelia-client",
					clientSecret: "oidc-secret-1",
					disableImplicitSignUp: false,
				}),
			],
		});
	});

	it("creates the first user profile as admin and later profiles as users", async () => {
		database.sqlite.exec(`
			insert into repetition_units (id, name, created_at) values ('rep_unit', 'Repetitions', 0);
			insert into weight_units (id, name, created_at) values ('weight_unit', 'kg', 0);
		`);
		await loadAuthModule();
		const signUp = async (id: string) => {
			await addUser(database.db, { id });
			await capturedConfig.databaseHooks.user.create.after({ id });
		};

		await signUp("first_user");
		await signUp("second_user");

		const profile = (userId: string, role: string) =>
			expect.objectContaining({
				userId,
				role,
				defaultRepetitionUnitId: "rep_unit",
				defaultWeightUnitId: "weight_unit",
				theme: "system",
			});
		await expect(database.db.query.userProfiles.findMany()).resolves.toEqual([
			profile("first_user", "ADMIN"),
			profile("second_user", "USER"),
		]);
	});

	it("passes creation context to the policy and translates a denial", async () => {
		await loadAuthModule();
		checkUserCreationMock.mockResolvedValueOnce({
			message: "Account creation origin is not recognized",
		});
		const context = { path: "/unknown" };
		await expect(
			capturedConfig.databaseHooks.user.create.before(
				{ id: "new-user" },
				context,
			),
		).rejects.toThrow("Account creation origin is not recognized");
		expect(checkUserCreationMock).toHaveBeenCalledWith(context);
	});

	it("allows creation when the policy returns no denial", async () => {
		await loadAuthModule();
		const context = { path: "/sign-up/email" };
		await expect(
			capturedConfig.databaseHooks.user.create.before(
				{ id: "new-user" },
				context,
			),
		).resolves.toBeUndefined();
		expect(checkUserCreationMock).toHaveBeenCalledWith(context);
	});
});
