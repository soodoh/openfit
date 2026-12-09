import { type ClientIpSettings, parseClientIpSettings } from "@/lib/client-ip";
import type { ConfigSource } from "@/lib/config-source";

export const SOCIAL_PROVIDERS = ["google", "github", "discord"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

/** Public provider settings; the client secret stays in the instance secret store. */
export type SocialProviderConfig = {
	clientId: string;
	disableImplicitSignUp?: boolean;
};

export type OidcProviderConfig = {
	providerId: string;
	displayName: string;
	clientId: string;
	issuer: string;
	discoveryUrl: string;
	scopes: string[];
	pkce: true;
	allowAccountCreation: boolean;
};

export type AuthConfig = {
	registration: {
		disableAll: boolean;
		disableEmailPassword: boolean;
	};
	emailPassword: {
		enabled: true;
	};
	socialProviders: Partial<Record<SocialProvider, SocialProviderConfig>>;
	oidcProviders: OidcProviderConfig[];
	clientIp: ClientIpSettings;
};

export type AuthSecrets = {
	social: Partial<Record<SocialProvider, string>>;
	/** In the same order as `AuthConfig.oidcProviders`. */
	oidc: string[];
};

const DEFAULT_OIDC_SCOPES = ["openid", "email", "profile"];
const PROVIDER_SECRET_MIN_LENGTH = 1;

function parseSocialProviders(source: ConfigSource) {
	const providers: AuthConfig["socialProviders"] = {};
	const secrets: AuthSecrets["social"] = {};
	for (const provider of SOCIAL_PROVIDERS) {
		const name = `AUTH_${provider.toUpperCase()}`;
		const idVariable = `OPENFIT_${name}_ID`;
		const secretName = `OPENFIT_${name}_SECRET`;
		const clientId = source.setting(idVariable, `${name}_ID`);
		const hasSecret = source.hasSecret(secretName);
		const clientSecret = source.secret(secretName, {
			legacyName: `${name}_SECRET`,
			minLength: PROVIDER_SECRET_MIN_LENGTH,
		});
		if (clientId && !hasSecret) {
			source.issues.push({
				variable: `${secretName}_FILE`,
				message: `Required when ${idVariable} is set.`,
			});
		}
		if (!clientId && hasSecret) {
			source.issues.push({
				variable: idVariable,
				message: `Required when ${secretName}_FILE is set.`,
			});
		}
		if (clientId && clientSecret) {
			providers[provider] = { clientId };
			secrets[provider] = clientSecret;
		}
	}
	return { providers, secrets };
}

function getOidcProviderIndexes(source: ConfigSource): number[] {
	const indexes = new Set<number>();
	for (const name of source.names()) {
		const match = /^(?:OPENFIT_)?OIDC_(\d+)_/.exec(name);
		if (match) {
			indexes.add(Number(match[1]));
		}
	}
	return [...indexes].sort((first, second) => first - second);
}

function parseIssuer(variable: string, raw: string, source: ConfigSource) {
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		parsed = new URL("invalid:");
	}
	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		source.issues.push({
			variable,
			message: "Must be an http:// or https:// issuer URL.",
		});
		return null;
	}
	return raw.replace(/\/+$/, "");
}

function parseOidcProvider(source: ConfigSource, index: number) {
	const prefix = `OIDC_${index}`;
	const variable = (suffix: string) => `OPENFIT_${prefix}_${suffix}`;
	const setting = (suffix: string) =>
		source.setting(variable(suffix), `${prefix}_${suffix}`);

	const providerId = setting("PROVIDER_ID");
	const clientId = setting("CLIENT_ID");
	const rawIssuer = setting("ISSUER");
	const hasSecret = source.hasSecret(variable("CLIENT_SECRET"));
	const clientSecret = source.secret(variable("CLIENT_SECRET"), {
		legacyName: `${prefix}_CLIENT_SECRET`,
		minLength: PROVIDER_SECRET_MIN_LENGTH,
	});
	const displayName = setting("PROVIDER_NAME");
	const rawScopes = setting("SCOPES");
	const allowAccountCreation = source.flag(
		variable("ALLOW_ACCOUNT_CREATION"),
		`${prefix}_ALLOW_ACCOUNT_CREATION`,
	);

	for (const [suffix, present] of [
		["PROVIDER_ID", providerId],
		["CLIENT_ID", clientId],
		["ISSUER", rawIssuer],
		["CLIENT_SECRET_FILE", hasSecret],
	] as const) {
		if (!present) {
			source.issues.push({
				variable: variable(suffix),
				message: `Required to configure OIDC provider ${index}.`,
			});
		}
	}
	const issuer = rawIssuer
		? parseIssuer(source.sourceOf(variable("ISSUER")), rawIssuer, source)
		: null;
	if (!providerId || !clientId || !issuer || !clientSecret) {
		return null;
	}

	const scopes = rawScopes
		?.split(",")
		.map((scope) => scope.trim())
		.filter(Boolean);
	return {
		secret: clientSecret,
		provider: {
			providerId,
			displayName: displayName ?? providerId,
			clientId,
			issuer,
			discoveryUrl: `${issuer}/.well-known/openid-configuration`,
			scopes: scopes?.length ? scopes : [...DEFAULT_OIDC_SCOPES],
			pkce: true,
			allowAccountCreation,
		} satisfies OidcProviderConfig,
	};
}

/** Reads the auth settings, recording problems as issues on `source`. */
export function parseAuthConfig(source: ConfigSource): {
	auth: AuthConfig;
	secrets: AuthSecrets;
} {
	const disableAll = source.flag(
		"OPENFIT_DISABLE_REGISTRATION",
		"DISABLE_REGISTRATION",
	);
	const disableEmailPassword = source.flag(
		"OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION",
		"DISABLE_EMAIL_PASSWORD_REGISTRATION",
	);
	const social = parseSocialProviders(source);

	const oidcProviders: OidcProviderConfig[] = [];
	const oidcSecrets: AuthSecrets["oidc"] = [];
	for (const index of getOidcProviderIndexes(source)) {
		const parsed = parseOidcProvider(source, index);
		if (parsed) {
			oidcProviders.push(parsed.provider);
			oidcSecrets.push(parsed.secret);
		}
	}

	return {
		auth: {
			registration: { disableAll, disableEmailPassword },
			emailPassword: { enabled: true },
			socialProviders: disableAll
				? Object.fromEntries(
						Object.entries(social.providers).map(([provider, config]) => [
							provider,
							{ ...config, disableImplicitSignUp: true },
						]),
					)
				: social.providers,
			oidcProviders,
			clientIp: parseClientIpSettings(
				source.setting("OPENFIT_TRUSTED_PROXIES", "TRUSTED_PROXIES"),
				source.setting("OPENFIT_CLIENT_IP_HEADER", "CLIENT_IP_HEADER"),
				source.issues,
				{
					trustedProxies: source.sourceOf("OPENFIT_TRUSTED_PROXIES"),
					clientIpHeader: source.sourceOf("OPENFIT_CLIENT_IP_HEADER"),
				},
			),
		},
		secrets: { social: social.secrets, oidc: oidcSecrets },
	};
}
