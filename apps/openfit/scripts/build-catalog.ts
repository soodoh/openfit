// Checks the Exercise catalog and its illustrations, and builds two files in
// db/catalog/: catalog.generated.json, which seeding will use, and
// illustrations.generated.json, which the server finds illustrations in. They
// are not committed: the scripts in package.json that need them build them
// first, and so does Vitest's global setup. See docs/exercise-catalog.md.
//
//   bun scripts/build-catalog.ts            build the files
//   bun scripts/build-catalog.ts --tables   print tables to read and approve
import { renderTables } from "@/db/catalog/build";
import { generateCatalogFiles, readCatalog } from "@/db/catalog/generate";

const args = process.argv.slice(2);

if (args.length > 1 || (args.length === 1 && args[0] !== "--tables")) {
	console.error("Usage: bun scripts/build-catalog.ts [--tables]");
	process.exit(2);
}

try {
	if (args[0] === "--tables") {
		process.stdout.write(renderTables(readCatalog()));
	} else {
		const { catalog, illustrations } = generateCatalogFiles();
		console.log(
			`Built the Exercise catalog ${catalog.version} with ${catalog.exercises.length} exercises, ${Object.keys(illustrations).length} of them illustrated.`,
		);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
