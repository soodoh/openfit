import { beforeEach, describe, expect, it, vi } from "vitest";

const betterAuthMock = vi.fn();
const drizzleAdapterMock = vi.fn();
const genericOAuthMock = vi.fn();
const getAuthConfigMock = vi.fn();
const checkUserCreationMock = vi.fn();
const nanoidMock = vi.fn();
const selectMock = vi.fn();
const fromMock = vi.fn();
const limitMock = vi.fn();
const allMock = vi.fn();
const insertMock = vi.fn();
const insertValuesMock = vi.fn();
const insertRunMock = vi.fn();
const findFirstMock = vi.fn();
const neMock = vi.fn();

const schemaMock = {
	users: { id: "users.id", email: "users.email" },
	sessions: "sessions",
	accounts: "accounts",
	verifications: "verifications",
	repetitionUnits: { table: "repetition_units" },
	weightUnits: { table: "weight_units" },
	userProfiles: "user_profiles",
};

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
let repetitionUnitsResult: Array<{ id: string }>;
let weightUnitsResult: Array<{ id: string }>;

async function loadAuthModule(options?: {
	origin?: string;
	authConfig?: Record<string, unknown>;
	repetitionUnits?: Array<{ id: string }>;
	weightUnits?: Array<{ id: string }>;
}) {
	vi.resetModules();

	repetitionUnitsResult = options?.repetitionUnits ?? [{ id: "rep_unit" }];
	weightUnitsResult = options?.weightUnits ?? [{ id: "weight_unit" }];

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
	nanoidMock.mockReturnValue("profile_123");
	neMock.mockReturnValue("not-created-user-condition");

	selectMock.mockReturnValue({ from: fromMock });
	fromMock.mockImplementation((table) => {
		const result =
			table === schemaMock.repetitionUnits
				? repetitionUnitsResult
				: weightUnitsResult;
		return {
			limit: limitMock.mockImplementation(() => ({
				all: allMock.mockImplementation(() => result),
			})),
		};
	});
	insertMock.mockReturnValue({
		values: insertValuesMock.mockReturnValue({
			run: insertRunMock,
		}),
	});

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
	vi.doMock("drizzle-orm", () => ({
		ne: neMock,
	}));
	vi.doMock("nanoid", () => ({
		nanoid: nanoidMock,
	}));
	vi.doMock("@/db", () => ({
		db: {
			query: {
				users: {
					findFirst: findFirstMock,
				},
			},
			select: selectMock,
			insert: insertMock,
		},
	}));
	vi.doMock("@/db/schema", () => ({
		schema: schemaMock,
	}));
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
	});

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
			expect.objectContaining({
				select: selectMock,
				insert: insertMock,
			}),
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
		findFirstMock.mockResolvedValueOnce(undefined);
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

		await capturedConfig.databaseHooks.user.create.after({ id: "first_user" });

		expect(neMock).toHaveBeenCalledWith(schemaMock.users.id, "first_user");
		expect(insertValuesMock).toHaveBeenLastCalledWith(
			expect.objectContaining({
				userId: "first_user",
				role: "ADMIN",
			}),
		);

		findFirstMock.mockResolvedValueOnce({ id: "first_user" });
		await capturedConfig.databaseHooks.user.create.after({ id: "second_user" });

		expect(insertValuesMock).toHaveBeenLastCalledWith(
			expect.objectContaining({
				userId: "second_user",
				role: "USER",
			}),
		);
		expect(insertRunMock).toHaveBeenCalledTimes(2);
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
