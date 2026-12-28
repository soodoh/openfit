// Checks the Exercise catalog and its illustrations, and builds two files in
// db/catalog/: catalog.generated.json, which seeding will use, and
// illustrations.generated.json, which the server finds illustrations in. They
// are not committed: the scripts in package.json that need them build them
// first. See docs/exercise-catalog.md.
//
//   bun scripts/build-catalog.ts            build the files
//   bun scripts/build-catalog.ts --tables   print tables to read and approve
import { fileURLToPath } from "node:url";
import {
	buildCatalog,
	readExerciseFiles,
	renderTables,
	writeGenerated,
} from "@/db/catalog/build";
import {
	buildIllustrationManifest,
	readIllustrationFiles,
} from "@/db/catalog/illustrations";
import { version } from "../package.json";

const pathOf = (path: string) =>
	fileURLToPath(new URL(path, new URL("../", import.meta.url)));
const args = process.argv.slice(2);

if (args.length > 1 || (args.length === 1 && args[0] !== "--tables")) {
	console.error("Usage: bun scripts/build-catalog.ts [--tables]");
	process.exit(2);
}

try {
	const catalog = buildCatalog(
		readExerciseFiles(pathOf("db/catalog/exercises/")),
		version,
	);
	if (args[0] === "--tables") {
		process.stdout.write(renderTables(catalog));
	} else {
		const illustrations = buildIllustrationManifest(
			readIllustrationFiles(pathOf("public/catalog-images/")),
			catalog.exercises,
		);
		writeGenerated(catalog, pathOf("db/catalog/catalog.generated.json"));
		writeGenerated(
			illustrations,
			pathOf("db/catalog/illustrations.generated.json"),
		);
		console.log(
			`Built the Exercise catalog ${version} with ${catalog.exercises.length} exercises, ${Object.keys(illustrations).length} of them illustrated.`,
		);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
