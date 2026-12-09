import { readFileSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";

export type Env = Record<string, string | undefined>;

export interface ConfigIssue {
	readonly variable: string;
	readonly message: string;
}

export class InstanceConfigError extends Error {
	readonly issues: readonly ConfigIssue[];
	/** Deprecation warnings from the same load, printed before the error. */
	readonly warnings: readonly string[];

	constructor(
		issues: readonly ConfigIssue[],
		warnings: readonly string[] = [],
	) {
		const lines = issues.map(
			(issue) => `- ${issue.variable}: ${issue.message}`,
		);
		super(`Invalid OpenFit configuration:\n${lines.join("\n")}`);
		this.name = "InstanceConfigError";
		this.issues = issues;
		this.warnings = warnings;
	}
}

/** Better Auth's secret, and any other key the operator generates. */
export const MIN_CRYPTO_SECRET_LENGTH = 32;
const MAX_SECRET_FILE_BYTES = 64 * 1024;

function hasControlChars(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) {
			return true;
		}
	}
	return false;
}

/**
 * Reads a single-line secret from an absolute, regular, readable file. Pushes an
 * issue naming `variable` (never the value) and returns null when it can't.
 */
export function readSecretFromFile(
	variable: string,
	filePath: string,
	options: { minLength: number },
	issues: ConfigIssue[],
): string | null {
	const fail = (message: string) => {
		issues.push({ variable, message });
		return null;
	};

	if (!isAbsolute(filePath)) {
		return fail("Secret file path must be an absolute path.");
	}

	let stat: ReturnType<typeof statSync>;
	try {
		stat = statSync(filePath);
	} catch {
		return fail(
			"Secret file is missing or cannot be accessed by the runtime UID/GID.",
		);
	}
	if (!stat.isFile()) {
		return fail("Secret file path must point to a regular file.");
	}
	if ((stat.mode & 0o444) === 0) {
		return fail("Secret file is not readable (no read permission bits set).");
	}
	if (stat.size > MAX_SECRET_FILE_BYTES) {
		return fail(
			`Secret file exceeds maximum allowed size (${MAX_SECRET_FILE_BYTES} bytes).`,
		);
	}

	let rawContent: string;
	try {
		rawContent = readFileSync(filePath, "utf8");
	} catch {
		return fail("Secret file could not be read by the runtime UID/GID.");
	}

	// Strip only the trailing newlines that secret mounts and editors append.
	const value = rawContent.replace(/(?:\r?\n)+$/, "");
	if (value.trim().length === 0) {
		return fail("Secret file is empty or contains only whitespace.");
	}
	if (value !== value.trim()) {
		return fail("Secret file must not have leading or trailing whitespace.");
	}
	if (hasControlChars(value)) {
		return fail(
			"Secret file must contain a single-line value with no control characters.",
		);
	}
	if (value.length < options.minLength) {
		return fail(
			`Secret value is too short (minimum ${options.minLength} characters required).`,
		);
	}
	return value;
}

/**
 * Reads settings for one configuration load, collecting every problem as an
 * issue and every use of a deprecated name as a warning.
 */
export interface ConfigSource {
	readonly issues: ConfigIssue[];
	readonly warnings: string[];
	/** Every variable name set (non-empty) in the environment. */
	names(): string[];
	/**
	 * A trimmed non-secret setting, or undefined when unset or blank. Falls back to
	 * `legacyName` with a deprecation warning; both set and different is an issue.
	 */
	setting(name: string, legacyName?: string): string | undefined;
	/** The variable that supplied `name`'s value: `name`, or its deprecated name. */
	sourceOf(name: string): string;
	/** A boolean setting: true/1 or false/0 (any case); anything else is an issue. */
	flag(name: string, legacyName?: string): boolean;
	/** Whether `${name}_FILE` is set. */
	hasSecret(name: string): boolean;
	/**
	 * The secret in the file named by `${name}_FILE`, or null when that is unset
	 * (and not required) or invalid. A raw `name` or `legacyName` is an issue.
	 */
	secret(
		name: string,
		options: { legacyName?: string; minLength: number; required?: boolean },
	): string | null;
}

export function createConfigSource(env: Env): ConfigSource {
	const issues: ConfigIssue[] = [];
	const warnings: string[] = [];
	const suppliedBy = new Map<string, string>();
	const read = (name: string) => {
		const value = env[name]?.trim();
		return value ? value : undefined;
	};

	function setting(name: string, legacyName?: string): string | undefined {
		const value = read(name);
		const legacy = legacyName ? read(legacyName) : undefined;
		if (legacy === undefined) {
			return value;
		}
		if (value === undefined) {
			suppliedBy.set(name, legacyName as string);
			warnings.push(
				`${legacyName} is deprecated and will stop working in a future release; rename it to ${name}.`,
			);
			return legacy;
		}
		if (value !== legacy) {
			issues.push({
				variable: name,
				message: `Conflicts with the deprecated ${legacyName}; remove ${legacyName}.`,
			});
		}
		return value;
	}

	function flag(name: string, legacyName?: string): boolean {
		const raw = setting(name, legacyName);
		if (raw === undefined) {
			return false;
		}
		const normalized = raw.toLowerCase();
		if (normalized === "true" || normalized === "1") {
			return true;
		}
		if (normalized !== "false" && normalized !== "0") {
			issues.push({
				variable: suppliedBy.get(name) ?? name,
				message: 'Must be "true" or "false".',
			});
		}
		return false;
	}

	return {
		issues,
		warnings,
		names: () => Object.keys(env).filter((name) => read(name) !== undefined),
		setting,
		sourceOf: (name) => suppliedBy.get(name) ?? name,
		flag,
		hasSecret: (name) => read(`${name}_FILE`) !== undefined,
		secret(name, options) {
			const fileVariable = `${name}_FILE`;
			for (const raw of [name, options.legacyName]) {
				if (raw && env[raw]) {
					issues.push({
						variable: raw,
						message: `Raw secrets in environment variables are forbidden; mount a read-only secret file and point ${fileVariable} to it instead.`,
					});
				}
			}
			const filePath = read(fileVariable);
			if (filePath === undefined) {
				if (options.required) {
					issues.push({
						variable: fileVariable,
						message: "Required secret file path is missing.",
					});
				}
				return null;
			}
			return readSecretFromFile(
				fileVariable,
				filePath,
				{ minLength: options.minLength },
				issues,
			);
		},
	};
}
