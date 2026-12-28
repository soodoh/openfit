// Builds the two generated files in db/catalog/ from the exercise files and the
// illustrations, for scripts/build-catalog.ts and for Vitest's global setup.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog, readExerciseFiles, writeGenerated } from "./build";
import type { Catalog, IllustrationManifest } from "./format";
import {
	buildIllustrationManifest,
	readIllustrationFiles,
} from "./illustrations";

const APP_DIR = fileURLToPath(new URL("../../", import.meta.url));

/** The catalog of the exercise files. Throws on invalid content. */
export function readCatalog(appDir: string = APP_DIR): Catalog {
	const { version } = JSON.parse(
		readFileSync(join(appDir, "package.json"), "utf8"),
	);
	return buildCatalog(
		readExerciseFiles(join(appDir, "db/catalog/exercises/")),
		version,
	);
}

/**
 * Checks the catalog and its illustrations, then writes both generated files.
 * Throws on invalid content, with every problem in the message.
 */
export function generateCatalogFiles(appDir: string = APP_DIR): {
	catalog: Catalog;
	illustrations: IllustrationManifest;
} {
	const catalog = readCatalog(appDir);
	const illustrations = buildIllustrationManifest(
		readIllustrationFiles(join(appDir, "public/catalog-images/")),
		catalog.exercises,
	);
	writeGenerated(catalog, join(appDir, "db/catalog/catalog.generated.json"));
	writeGenerated(
		illustrations,
		join(appDir, "db/catalog/illustrations.generated.json"),
	);
	return { catalog, illustrations };
}
