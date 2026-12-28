// Checks the Exercise catalog and builds the single file that seeding uses,
// db/catalog/catalog.generated.json. It is not committed: the scripts in
// package.json that need it build it first. See docs/exercise-catalog.md.
//
//   bun scripts/build-catalog.ts            build the file
//   bun scripts/build-catalog.ts --tables   print tables to read and approve
import { fileURLToPath } from "node:url";
import {
	buildCatalog,
	readExerciseFiles,
	renderTables,
	writeCatalog,
} from "@/db/catalog/build";
import { version } from "../package.json";

const catalogDir = new URL("../db/catalog/", import.meta.url);
const args = process.argv.slice(2);

if (args.length > 1 || (args.length === 1 && args[0] !== "--tables")) {
	console.error("Usage: bun scripts/build-catalog.ts [--tables]");
	process.exit(2);
}

try {
	const catalog = buildCatalog(
		readExerciseFiles(fileURLToPath(new URL("exercises/", catalogDir))),
		version,
	);
	if (args[0] === "--tables") {
		process.stdout.write(renderTables(catalog));
	} else {
		writeCatalog(
			catalog,
			fileURLToPath(new URL("catalog.generated.json", catalogDir)),
		);
		console.log(
			`Built the Exercise catalog ${version} with ${catalog.exercises.length} exercises.`,
		);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
