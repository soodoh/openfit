import { describe, expect, it } from "vitest";
import { createRuleSandbox } from "./lint-sandbox";

const rule = "lint/style/noRestrictedImports";

const parentImports = [
	'import { a } from "../a";',
	'import type { B } from "../../b";',
	'import "../c";',
	'import { d } from "..";',
	'export { e } from "../e";',
	'export * from "..";',
	'export const f = () => import("../f");',
];

const sameFolderImports = [
	'import { a } from "./a";',
	'import type { B } from "./b/c";',
	'export { d } from "./d";',
	'export const e = () => import("./e");',
	'import { f } from "@/lib/f";',
];

const reactDefaultImport = 'import React from "react";';

describe.each([
	"apps/openfit/src/lib/sample.ts",
	"apps/openfit/db/catalog/sample.ts",
	"apps/openfit/e2e/tests/sample.spec.ts",
	"apps/openfit/visual/components/sample.visual.tsx",
])("import lint rule in %s", (file) => {
	const diagnose = createRuleSandbox(file, rule);
	const reported = (...lines: string[]) =>
		diagnose(...lines).map((d) => d.line);

	it("reports every import of a parent folder", () => {
		expect(reported(...parentImports)).toEqual(parentImports);
	});

	it("accepts imports from the same folder or an alias", () => {
		expect(reported(...sameFolderImports)).toEqual([]);
	});

	it("reports the default react import", () => {
		expect(reported(reactDefaultImport)).toEqual([reactDefaultImport]);
	});
});

describe("import lint rule in apps/openfit/scripts, which has no alias", () => {
	const diagnose = createRuleSandbox("apps/openfit/scripts/sample.ts", rule);
	const reported = (...lines: string[]) =>
		diagnose(...lines).map((d) => d.line);

	it("accepts an import of a parent folder", () => {
		expect(reported(...parentImports)).toEqual([]);
	});

	it("still reports the default react import", () => {
		expect(reported(reactDefaultImport)).toEqual([reactDefaultImport]);
	});
});
