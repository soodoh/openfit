import { getInstanceConfig } from "@/lib/config";
import { InstanceConfigError } from "@/lib/config-source";
import { checkDataDir } from "@/lib/data-dir";

/**
 * Validates the configuration and the data directory, throwing one
 * InstanceConfigError that lists every problem.
 */
export function validateStartup(
	options: Parameters<typeof checkDataDir>[1] = {},
): void {
	const config = getInstanceConfig();
	const issues = checkDataDir(config.dataDir, options);
	if (issues.length > 0) {
		throw new InstanceConfigError(issues);
	}
}

/** Prints why startup was refused and exits with status 1. */
export function abortStartup(error: unknown): never {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`[openfit] Startup aborted (fail-closed):\n${message}`);
	process.exit(1);
}
