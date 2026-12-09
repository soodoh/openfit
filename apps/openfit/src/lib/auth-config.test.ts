import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseAuthConfig } from "./auth-config";
import { createConfigSource, type Env } from "./config-source";

const secretsDir = mkdtempSync(join(tmpdir(), "openfit-auth-config-"));
afterAll(() => rmSync(secretsDir, { recursive: true, force: true }));

let counter = 0;
function secretFile(value: string): string {
	counter += 1;
	const file = join(secretsDir, `secret-${counter}`);
	writeFileSync(file, `${value}\n`);
	chmodSync(file, 0o400);
	return file;
}

function parse(env: Env) {
	const source = createConfigSource(env);
	const result = parseAuthConfig(source);
	return { ...result, issues: source.issues, warnings: source.warnings };
}

describe("social providers", () => {
	it("reads each client ID and its secret file", () => {
		const { auth, secrets, issues } = parse({
			OPENFIT_AUTH_GOOGLE_ID: " google-id ",
			OPENFIT_AUTH_GOOGLE_SECRET_FILE: secretFile("google-secret"),
			OPENFIT_AUTH_DISCORD_ID: "discord-id",
			OPENFIT_AUTH_DISCORD_SECRET_FILE: secretFile("discord-secret"),
		});
		expect(issues).toEqual([]);
		expect(auth.socialProviders).toEqual({
			google: { clientId: "google-id" },
			discord: { clientId: "discord-id" },
		});
		expect(secrets.social).toEqual({
			google: "google-secret",
			discord: "discord-secret",
		});
	});

	it("accepts the deprecated client ID name with a warning", () => {
		const { auth, warnings } = parse({
			AUTH_GITHUB_ID: "github-id",
			OPENFIT_AUTH_GITHUB_SECRET_FILE: secretFile("github-secret"),
		});
		expect(auth.socialProviders.github).toEqual({ clientId: "github-id" });
		expect(warnings).toEqual([
			"AUTH_GITHUB_ID is deprecated and will stop working in a future release; rename it to OPENFIT_AUTH_GITHUB_ID.",
		]);
	});

	it("refuses raw secrets under the old and new names", () => {
		const { auth, issues } = parse({
			AUTH_GOOGLE_ID: "google-id",
			AUTH_GOOGLE_SECRET: "raw-old",
			OPENFIT_AUTH_GITHUB_SECRET: "raw-new",
		});
		expect(auth.socialProviders).toEqual({});
		expect(issues.map((issue) => issue.variable)).toEqual([
			"AUTH_GOOGLE_SECRET",
			"OPENFIT_AUTH_GOOGLE_SECRET_FILE",
			"OPENFIT_AUTH_GITHUB_SECRET",
		]);
		expect(JSON.stringify(issues)).not.toContain("raw-");
	});

	it("fails a half-configured provider closed", () => {
		const { auth, issues } = parse({
			OPENFIT_AUTH_GOOGLE_ID: "google-id",
			OPENFIT_AUTH_DISCORD_SECRET_FILE: secretFile("discord-secret"),
		});
		expect(auth.socialProviders).toEqual({});
		expect(issues).toEqual([
			{
				variable: "OPENFIT_AUTH_GOOGLE_SECRET_FILE",
				message: "Required when OPENFIT_AUTH_GOOGLE_ID is set.",
			},
			{
				variable: "OPENFIT_AUTH_DISCORD_ID",
				message: "Required when OPENFIT_AUTH_DISCORD_SECRET_FILE is set.",
			},
		]);
	});

	it("disables implicit social sign-up only when registration is disabled", () => {
		const env = {
			OPENFIT_AUTH_GOOGLE_ID: "id",
			OPENFIT_AUTH_GOOGLE_SECRET_FILE: secretFile("secret"),
		};
		expect(parse(env).auth.socialProviders.google).toEqual({ clientId: "id" });
		expect(
			parse({ ...env, OPENFIT_DISABLE_REGISTRATION: "true" }).auth
				.socialProviders.google,
		).toEqual({ clientId: "id", disableImplicitSignUp: true });
	});
});

describe("registration flags", () => {
	it("parses true/1 and false/0, case-insensitively", () => {
		expect(
			parse({
				OPENFIT_DISABLE_REGISTRATION: "TRUE",
				OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION: "1",
			}).auth.registration,
		).toEqual({ disableAll: true, disableEmailPassword: true });
		expect(
			parse({
				OPENFIT_DISABLE_REGISTRATION: "false",
				OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION: "0",
			}).auth.registration,
		).toEqual({ disableAll: false, disableEmailPassword: false });
	});

	it("names the deprecated variable that held an invalid value", () => {
		const { issues, warnings } = parse({ DISABLE_REGISTRATION: "yes" });
		expect(issues).toEqual([
			{
				variable: "DISABLE_REGISTRATION",
				message: 'Must be "true" or "false".',
			},
		]);
		expect(warnings[0]).toContain("rename it to OPENFIT_DISABLE_REGISTRATION");
	});

	it("refuses old and new names that disagree", () => {
		expect(
			parse({
				OPENFIT_DISABLE_REGISTRATION: "true",
				DISABLE_REGISTRATION: "false",
			}).issues,
		).toEqual([
			{
				variable: "OPENFIT_DISABLE_REGISTRATION",
				message:
					"Conflicts with the deprecated DISABLE_REGISTRATION; remove DISABLE_REGISTRATION.",
			},
		]);
	});
});

describe("OIDC providers", () => {
	it("parses indexed providers under new and deprecated names, in index order", () => {
		const { auth, secrets, issues } = parse({
			OPENFIT_OIDC_2_PROVIDER_ID: "authelia",
			OPENFIT_OIDC_2_CLIENT_ID: "client-two",
			OPENFIT_OIDC_2_CLIENT_SECRET_FILE: secretFile("secret-two"),
			OPENFIT_OIDC_2_ISSUER: "https://sso.example.com",
			OIDC_1_PROVIDER_ID: "authentik",
			OIDC_1_PROVIDER_NAME: "Authentik",
			OIDC_1_CLIENT_ID: " client-one ",
			OPENFIT_OIDC_1_CLIENT_SECRET_FILE: secretFile("secret-one"),
			OIDC_1_ISSUER: " https://auth.example.com/application/o/openfit/ ",
			OIDC_1_SCOPES: "openid, email,,groups",
			OIDC_1_ALLOW_ACCOUNT_CREATION: "true",
		});
		expect(issues).toEqual([]);
		expect(auth.oidcProviders).toEqual([
			{
				providerId: "authentik",
				displayName: "Authentik",
				clientId: "client-one",
				issuer: "https://auth.example.com/application/o/openfit",
				discoveryUrl:
					"https://auth.example.com/application/o/openfit/.well-known/openid-configuration",
				scopes: ["openid", "email", "groups"],
				pkce: true,
				allowAccountCreation: true,
			},
			{
				providerId: "authelia",
				displayName: "authelia",
				clientId: "client-two",
				issuer: "https://sso.example.com",
				discoveryUrl:
					"https://sso.example.com/.well-known/openid-configuration",
				scopes: ["openid", "email", "profile"],
				pkce: true,
				allowAccountCreation: false,
			},
		]);
		expect(secrets.oidc).toEqual(["secret-one", "secret-two"]);
	});

	it("fails a partial provider closed, naming every missing variable", () => {
		const { auth, issues } = parse({
			OIDC_1_PROVIDER_ID: "broken",
			OIDC_1_CLIENT_SECRET: "raw-secret",
		});
		expect(auth.oidcProviders).toEqual([]);
		expect(issues.map((issue) => issue.variable)).toEqual([
			"OIDC_1_CLIENT_SECRET",
			"OPENFIT_OIDC_1_CLIENT_ID",
			"OPENFIT_OIDC_1_ISSUER",
			"OPENFIT_OIDC_1_CLIENT_SECRET_FILE",
		]);
	});

	it("refuses an issuer that is not an http(s) URL", () => {
		const { auth, issues } = parse({
			OPENFIT_OIDC_1_PROVIDER_ID: "company",
			OPENFIT_OIDC_1_CLIENT_ID: "client",
			OPENFIT_OIDC_1_CLIENT_SECRET_FILE: secretFile("secret"),
			OIDC_1_ISSUER: "auth.example.com",
		});
		expect(auth.oidcProviders).toEqual([]);
		expect(issues).toEqual([
			{
				variable: "OIDC_1_ISSUER",
				message: "Must be an http:// or https:// issuer URL.",
			},
		]);
	});
});

describe("client IP settings", () => {
	it("reads no proxy settings by default", () => {
		expect(parse({}).auth.clientIp).toEqual({
			trustedProxies: [],
			clientIpHeader: null,
		});
	});

	it("parses trusted proxies and the client IP header", () => {
		expect(
			parse({
				OPENFIT_TRUSTED_PROXIES: " 172.18.0.0/16, ,2001:db8::1 ,10.0.0.1/32",
				CLIENT_IP_HEADER: " CF-Connecting-IP ",
			}).auth.clientIp,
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
	])("rejects the invalid trusted proxy entry %s by name", (entry) => {
		const { issues, auth } = parse({
			OPENFIT_TRUSTED_PROXIES: `127.0.0.1,${entry}`,
		});
		expect(issues).toEqual([
			{
				variable: "OPENFIT_TRUSTED_PROXIES",
				message: expect.stringContaining(`Invalid entry "${entry}"`),
			},
		]);
		expect(auth.clientIp.trustedProxies).toEqual(["127.0.0.1"]);
	});

	it("rejects a client IP header that is not a header name, naming the variable used", () => {
		const { issues, auth } = parse({ CLIENT_IP_HEADER: "cf connecting ip" });
		expect(issues).toEqual([
			{
				variable: "CLIENT_IP_HEADER",
				message: expect.stringContaining('"cf connecting ip"'),
			},
		]);
		expect(auth.clientIp.clientIpHeader).toBeNull();
	});
});
