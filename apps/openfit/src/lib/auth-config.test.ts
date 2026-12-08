import { describe, expect, it } from "vitest";
import { getAuthConfig, getSocialProviderConfigs } from "./auth-config";

describe("getSocialProviderConfigs", () => {
	it("returns only providers with complete credentials", () => {
		const providers = getSocialProviderConfigs({
			AUTH_GOOGLE_ID: "google-id",
			AUTH_GOOGLE_SECRET: "google-secret",
			AUTH_GITHUB_ID: "github-id",
			AUTH_GITHUB_SECRET: "",
			AUTH_DISCORD_ID: "discord-id",
			AUTH_DISCORD_SECRET: "discord-secret",
		});

		expect(providers).toEqual({
			google: {
				clientId: "google-id",
				clientSecret: "google-secret",
			},
			discord: {
				clientId: "discord-id",
				clientSecret: "discord-secret",
			},
		});
	});

	it("ignores blank credential values", () => {
		const providers = getSocialProviderConfigs({
			AUTH_GOOGLE_ID: "   ",
			AUTH_GOOGLE_SECRET: "secret",
		});

		expect(providers).toEqual({});
	});

	it("trims provider credentials before returning them", () => {
		const providers = getSocialProviderConfigs({
			AUTH_GOOGLE_ID: " google-id ",
			AUTH_GOOGLE_SECRET: " google-secret ",
			AUTH_GITHUB_ID: " github-id ",
			AUTH_GITHUB_SECRET: " github-secret ",
		});

		expect(providers).toEqual({
			google: {
				clientId: "google-id",
				clientSecret: "google-secret",
			},
			github: {
				clientId: "github-id",
				clientSecret: "github-secret",
			},
		});
	});
});

describe("getAuthConfig", () => {
	it("parses registration flags from explicit truthy values only", () => {
		expect(
			getAuthConfig({
				DISABLE_REGISTRATION: "true",
				DISABLE_EMAIL_PASSWORD_REGISTRATION: "1",
			}).registration,
		).toEqual({
			disableAll: true,
			disableEmailPassword: true,
		});

		expect(
			getAuthConfig({
				DISABLE_REGISTRATION: "yes",
				DISABLE_EMAIL_PASSWORD_REGISTRATION: "false",
			}).registration,
		).toEqual({
			disableAll: false,
			disableEmailPassword: false,
		});
	});

	it("disables implicit social sign-up when global registration is disabled", () => {
		const config = getAuthConfig({
			DISABLE_REGISTRATION: "true",
			AUTH_GOOGLE_ID: "id",
			AUTH_GOOGLE_SECRET: "secret",
		});

		expect(config.socialProviders.google).toEqual({
			clientId: "id",
			clientSecret: "secret",
			disableImplicitSignUp: true,
		});
	});

	it("does not add implicit social sign-up flags when global registration is open", () => {
		const config = getAuthConfig({
			AUTH_GOOGLE_ID: "id",
			AUTH_GOOGLE_SECRET: "secret",
		});

		expect(config.socialProviders.google).toEqual({
			clientId: "id",
			clientSecret: "secret",
		});
		expect(config.socialProviders.google).not.toHaveProperty(
			"disableImplicitSignUp",
		);
	});

	it("parses multiple indexed OIDC providers", () => {
		const config = getAuthConfig({
			OIDC_1_PROVIDER_ID: "authentik",
			OIDC_1_PROVIDER_NAME: "Authentik",
			OIDC_1_CLIENT_ID: " client-one ",
			OIDC_1_CLIENT_SECRET: " secret-one ",
			OIDC_1_ISSUER: " https://auth.example.com ",
			OIDC_1_SCOPES: "openid,email,profile,groups",
			OIDC_1_ALLOW_ACCOUNT_CREATION: "true",
			OIDC_2_PROVIDER_ID: "authelia",
			OIDC_2_CLIENT_ID: "client-two",
			OIDC_2_CLIENT_SECRET: "secret-two",
			OIDC_2_ISSUER: "https://sso.example.com",
		});

		expect(config.oidcProviders).toEqual([
			{
				providerId: "authentik",
				displayName: "Authentik",
				clientId: "client-one",
				clientSecret: "secret-one",
				issuer: "https://auth.example.com",
				discoveryUrl:
					"https://auth.example.com/.well-known/openid-configuration",
				scopes: ["openid", "email", "profile", "groups"],
				pkce: true,
				allowAccountCreation: true,
			},
			{
				providerId: "authelia",
				displayName: "authelia",
				clientId: "client-two",
				clientSecret: "secret-two",
				issuer: "https://sso.example.com",
				discoveryUrl:
					"https://sso.example.com/.well-known/openid-configuration",
				scopes: ["openid", "email", "profile"],
				pkce: true,
				allowAccountCreation: false,
			},
		]);
	});

	it("normalizes trailing slashes from OIDC issuer URLs", () => {
		const config = getAuthConfig({
			OIDC_1_PROVIDER_ID: "authentik",
			OIDC_1_CLIENT_ID: "client",
			OIDC_1_CLIENT_SECRET: "secret",
			OIDC_1_ISSUER: " https://auth.example.com/application/o/openfit/ ",
		});

		expect(config.oidcProviders[0]).toEqual(
			expect.objectContaining({
				issuer: "https://auth.example.com/application/o/openfit",
				discoveryUrl:
					"https://auth.example.com/application/o/openfit/.well-known/openid-configuration",
			}),
		);
		expect(config.oidcProviders[0]?.discoveryUrl).not.toContain(
			"//.well-known",
		);
	});

	it("fails partial OIDC providers closed", () => {
		const config = getAuthConfig({
			OIDC_1_PROVIDER_ID: "broken",
			OIDC_1_CLIENT_ID: "client",
			OIDC_1_CLIENT_SECRET: "secret",
			OIDC_2_PROVIDER_ID: "valid-after-partial",
			OIDC_2_CLIENT_ID: "client-two",
			OIDC_2_CLIENT_SECRET: "secret-two",
			OIDC_2_ISSUER: "https://sso.example.com",
		});

		expect(config.oidcProviders).toEqual([
			expect.objectContaining({
				providerId: "valid-after-partial",
				clientId: "client-two",
			}),
		]);
	});

	it("reads no proxy settings by default", () => {
		expect(getAuthConfig({}).clientIp).toEqual({
			trustedProxies: [],
			clientIpHeader: null,
		});
	});

	it("parses trusted proxies and the client IP header", () => {
		expect(
			getAuthConfig({
				TRUSTED_PROXIES: " 172.18.0.0/16, ,2001:db8::1 ,10.0.0.1/32",
				CLIENT_IP_HEADER: " CF-Connecting-IP ",
			}).clientIp,
		).toEqual({
			trustedProxies: ["172.18.0.0/16", "2001:db8::1", "10.0.0.1/32"],
			clientIpHeader: "cf-connecting-ip",
		});
	});

	it.each([
		"proxy.internal",
		"10.0.0.0/33",
		"2001:db8::/129",
		"10.0.0.0/",
		"10.0.0.0/8/8",
		"10.0.0.0/-1",
		"10.0.0.0/1e1",
	])("rejects the invalid TRUSTED_PROXIES entry %s by name", (entry) => {
		expect(() =>
			getAuthConfig({ TRUSTED_PROXIES: `127.0.0.1,${entry}` }),
		).toThrow(`TRUSTED_PROXIES entry "${entry}"`);
	});

	it("rejects a CLIENT_IP_HEADER that is not a header name", () => {
		expect(() =>
			getAuthConfig({ CLIENT_IP_HEADER: "cf connecting ip" }),
		).toThrow('CLIENT_IP_HEADER "cf connecting ip"');
	});
});
