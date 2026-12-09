import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DATABASE_FILENAME } from "@/lib/config";
import type { ConfigIssue } from "@/lib/config-source";

/** Where OpenFit images before 0.10.0 kept their data, as root. */
export const LEGACY_DATA_DIR = "/app/data";
const VARIABLE = "OPENFIT_DATA_DIR";

function ownershipFix(dataDir: string): string {
	return `docker run --rm -v <volume>:${dataDir} alpine chown -R 1000:1000 ${dataDir} (for a host bind mount: sudo chown -R 1000:1000 <host directory>)`;
}

function isWritable(dataDir: string): boolean {
	try {
		mkdirSync(dataDir, { recursive: true });
		rmSync(mkdtempSync(join(dataDir, ".write-check-")), { recursive: true });
		return true;
	} catch {
		return false;
	}
}

/**
 * Checks that the data directory is usable before anything opens the database.
 * Never moves or repairs data: each issue tells the operator the one-time fix.
 */
export function checkDataDir(
	dataDir: string,
	options: { legacyDataDir?: string; uid?: number } = {},
): ConfigIssue[] {
	const legacyDataDir = options.legacyDataDir ?? LEGACY_DATA_DIR;
	const uid = options.uid ?? process.getuid?.();
	const runtime = uid === undefined ? "the OpenFit process" : `UID ${uid}`;
	const issues: ConfigIssue[] = [];

	if (
		legacyDataDir !== dataDir &&
		existsSync(join(legacyDataDir, DATABASE_FILENAME)) &&
		!existsSync(join(dataDir, DATABASE_FILENAME))
	) {
		issues.push({
			variable: VARIABLE,
			message: `Found a database at ${join(legacyDataDir, DATABASE_FILENAME)}, where OpenFit images before 0.10.0 kept their data, but "${dataDir}" has none. OpenFit does not move data. Change the volume mount from ${legacyDataDir} to ${dataDir}, then fix its ownership once: ${ownershipFix(dataDir)}.`,
		});
		return issues;
	}

	if (!isWritable(dataDir)) {
		issues.push({
			variable: VARIABLE,
			message: `Data directory "${dataDir}" is not writable by ${runtime}. If it holds data from an OpenFit image before 0.10.0, which ran as root, fix its ownership once: ${ownershipFix(dataDir)}.`,
		});
	}
	return issues;
}
