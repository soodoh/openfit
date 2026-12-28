// Vitest's global setup (vitest.config.ts). Code under test imports the
// generated catalog files, which are not committed, so they are built before
// any test runs, also when Vitest is called directly.
import { generateCatalogFiles } from "./generate";

export default function setup(): void {
	generateCatalogFiles();
}
