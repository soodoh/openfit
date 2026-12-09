import { isAbsolute, join, resolve } from "node:path";
import {
	type AuthConfig,
	type AuthSecrets,
	parseAuthConfig,
	type SocialProvider,
} from "@/lib/auth-config";
import {
	type ConfigSource,
	createConfigSource,
	type Env,
	InstanceConfigError,
	MIN_CRYPTO_SECRET_LENGTH,
} from "@/lib/config-source";

// The only module that reads process.env (Biome's noProcessEnv enforces it).
// Everything else takes the parsed, validated InstanceConfig.

export const DATABASE_FILENAME = "openfit.db";
const DEV_ORIGIN = "http://localhost:3000";

export interface StorageConfig {
	/** Holds the SQLite database and uploads. */
	readonly dataDir: string;
	readonly databasePath: string;
	readonly uploadsDir: string;
}

export interface SecretStore {
	getBetterAuthSecret(): string;
	getSocialClientSecret(provider: SocialProvider): string;
	/** The client secret of the OIDC provider at `index` in `auth.oidcProviders`. */
	getOidcClientSecret(index: number): string;
	getAdminPassword(): string | null;
	toJSON(): string;
}

export interface InstanceConfig extends StorageConfig {
	readonly origin: string;
	readonly isProduction: boolean;
	readonly auth: AuthConfig;
	/** The administrator account the seed creates, if configured. */
	readonly admin: { readonly email: string } | null;
	readonly skipExerciseImageDownloads: boolean;
	readonly secrets: SecretStore;
}

const INSPECT_CUSTOM = Symbol.for("nodejs.util.inspect.custom");

function createRedactedSecretStore(values: {
	betterAuthSecret: string;
	auth: AuthSecrets;
	adminPassword: string | null;
}): SecretStore {
	const missing = (name: string): never => {
		throw new Error(`No ${name} client secret is configured.`);
	};
	const store: SecretStore & { [INSPECT_CUSTOM](): string } = {
		getBetterAuthSecret: () => values.betterAuthSecret,
		getSocialClientSecret: (provider) =>
			values.auth.social[provider] ?? missing(provider),
		getOidcClientSecret: (index) =>
			values.auth.oidc[index] ?? missing(`OIDC provider ${index}`),
		getAdminPassword: () => values.adminPassword,
		toJSON: () => "[REDACTED]",
		[INSPECT_CUSTOM]: () => "[REDACTED]",
	};
	return Object.freeze(store);
}

function parseOrigin(source: ConfigSource, isProduction: boolean) {
	const variable = "OPENFIT_ORIGIN";
	// Older releases also fell back to the client's VITE_APP_URL on the server.
	const raw =
		source.setting(variable, "BETTER_AUTH_BASE_URL") ??
		source.setting(variable, "VITE_APP_URL");
	if (!raw) {
		if (!isProduction) {
			return DEV_ORIGIN;
		}
		source.issues.push({
			variable,
			message:
				"Required: the public origin people open OpenFit at, such as https://fit.example.com.",
		});
		return null;
	}
	const fail = (message: string) => {
		source.issues.push({ variable: source.sourceOf(variable), message });
		return null;
	};
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		return fail("Must be an http:// or https:// origin URL.");
	}
	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		return fail("Must use the http:// or https:// scheme.");
	}
	if (parsed.username || parsed.password) {
		return fail("Must not include a username or password.");
	}
	if (parsed.pathname !== "/") {
		return fail("Must be served at the root path '/' without a subpath.");
	}
	if (parsed.search || parsed.hash || /[?#]/.test(raw)) {
		return fail("Must not include a query string or fragment.");
	}
	return parsed.origin;
}

function parseStorage(source: ConfigSource, env: Env): StorageConfig {
	const variable = "OPENFIT_DATA_DIR";
	const rawDataDir = source.setting(variable);
	let dataDir = join(process.cwd(), "data");
	if (rawDataDir !== undefined) {
		if (isAbsolute(rawDataDir)) {
			dataDir = resolve(rawDataDir);
		} else {
			source.issues.push({
				variable,
				message: "Must be an absolute directory path.",
			});
		}
	}
	const derivedDatabasePath = join(dataDir, DATABASE_FILENAME);

	let databasePath = derivedDatabasePath;
	const databaseUrl = env.DATABASE_URL?.trim();
	if (databaseUrl) {
		const legacyPath = resolve(databaseUrl.replace(/^file:/, ""));
		source.warnings.push(
			`DATABASE_URL is deprecated and will stop working in a future release; set ${variable} instead (the database is <${variable}>/${DATABASE_FILENAME}).`,
		);
		if (rawDataDir === undefined) {
			databasePath = legacyPath;
		} else if (legacyPath !== derivedDatabasePath) {
			source.issues.push({
				variable,
				message: `Conflicts with the deprecated DATABASE_URL; remove DATABASE_URL (the database is ${derivedDatabasePath}).`,
			});
		}
	}

	return { dataDir, databasePath, uploadsDir: join(dataDir, "uploads") };
}

function throwIfIssues(source: ConfigSource): void {
	if (source.issues.length > 0) {
		throw new InstanceConfigError(source.issues, source.warnings);
	}
}

/**
 * Where the database and uploads live. Database scripts that need nothing else,
 * such as migrations, read only this part of the configuration.
 */
export function loadStorageConfig(env: Env): {
	config: StorageConfig;
	warnings: string[];
} {
	const source = createConfigSource(env);
	const config = parseStorage(source, env);
	throwIfIssues(source);
	return { config: Object.freeze(config), warnings: source.warnings };
}

/**
 * Validates the whole instance configuration. Collects every problem, then
 * throws one InstanceConfigError listing them. Never includes a secret value.
 */
export function loadInstanceConfig(env: Env): {
	config: InstanceConfig;
	warnings: string[];
} {
	const source = createConfigSource(env);
	const isProduction = env.NODE_ENV === "production";
	const origin = parseOrigin(source, isProduction);
	const storage = parseStorage(source, env);
	const { auth, secrets: authSecrets } = parseAuthConfig(source);

	const betterAuthSecret = source.secret("OPENFIT_BETTER_AUTH_SECRET", {
		legacyName: "BETTER_AUTH_SECRET",
		minLength: MIN_CRYPTO_SECRET_LENGTH,
		required: true,
	});

	const adminEmail = source.setting("OPENFIT_ADMIN_USER", "ADMIN_USER");
	const hasAdminPassword = source.hasSecret("OPENFIT_ADMIN_PASSWORD");
	const adminPassword = source.secret("OPENFIT_ADMIN_PASSWORD", {
		legacyName: "ADMIN_PASSWORD",
		minLength: 1,
	});
	if (adminEmail && !hasAdminPassword) {
		source.issues.push({
			variable: "OPENFIT_ADMIN_PASSWORD_FILE",
			message: "Required when OPENFIT_ADMIN_USER is set.",
		});
	}
	if (!adminEmail && hasAdminPassword) {
		source.issues.push({
			variable: "OPENFIT_ADMIN_USER",
			message: "Required when OPENFIT_ADMIN_PASSWORD_FILE is set.",
		});
	}

	const skipExerciseImageDownloads = source.flag(
		"OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS",
		"SKIP_EXERCISE_IMAGE_DOWNLOADS",
	);

	throwIfIssues(source);
	if (!origin || !betterAuthSecret) {
		throw new InstanceConfigError(source.issues, source.warnings);
	}

	return {
		config: Object.freeze({
			...storage,
			origin,
			isProduction,
			auth,
			admin: adminEmail && adminPassword ? { email: adminEmail } : null,
			skipExerciseImageDownloads,
			secrets: createRedactedSecretStore({
				betterAuthSecret,
				auth: authSecrets,
				adminPassword: adminEmail ? adminPassword : null,
			}),
		}),
		warnings: source.warnings,
	};
}

// Deprecation warnings print once per process, even when the startup script and
// the server bundle each load their own copy of this module.
const PRINTED_WARNINGS = Symbol.for("openfit.config.printedWarnings");

function printWarnings(warnings: string[]): void {
	const registry = globalThis as { [PRINTED_WARNINGS]?: Set<string> };
	registry[PRINTED_WARNINGS] ??= new Set();
	for (const warning of warnings) {
		if (!registry[PRINTED_WARNINGS].has(warning)) {
			registry[PRINTED_WARNINGS].add(warning);
			console.warn(`[openfit] ${warning}`);
		}
	}
}

let instanceConfig: InstanceConfig | undefined;
let storageConfig: StorageConfig | undefined;

/** The process's instance configuration, loaded from the environment once. */
export function getInstanceConfig(): InstanceConfig {
	instanceConfig ??= withPrintedWarnings(() => loadInstanceConfig(process.env));
	return instanceConfig;
}

/** The process's storage configuration, loaded from the environment once. */
export function getStorageConfig(): StorageConfig {
	storageConfig ??= withPrintedWarnings(() => loadStorageConfig(process.env));
	return storageConfig;
}

function withPrintedWarnings<T>(
	load: () => { config: T; warnings: string[] },
): T {
	try {
		const { config, warnings } = load();
		printWarnings(warnings);
		return config;
	} catch (error) {
		if (error instanceof InstanceConfigError) {
			printWarnings([...error.warnings]);
		}
		throw error;
	}
}

/** Development only: where /api/storage proxies Convex storage requests, or null. */
export function getDevStorageProxyUrl(env: Env = process.env): string | null {
	if (env.NODE_ENV !== "development") {
		return null;
	}
	return env.CONVEX_SELF_HOSTED_URL ?? "http://convex-backend:3210";
}
