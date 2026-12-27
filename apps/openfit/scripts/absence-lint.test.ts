import { describe, expect, it } from "vitest";
import { createPluginSandbox } from "./lint-sandbox";

const diagnose = createPluginSandbox("sample.test.tsx");
const reported = (...lines: string[]) => diagnose(...lines).map((d) => d.line);

describe("non-retrying absence check lint rule", () => {
	it("reports a zero-length check on a locator's elements", () => {
		const line = 'expect(page.getByRole("dialog").elements()).toHaveLength(0);';

		expect(reported(line)).toEqual([line]);
	});

	it("reports the check when it is split across lines", () => {
		// The rule reports the locator, so that is the line Biome points at.
		expect(
			reported(
				"expect(",
				'	page.getByRole("dialog").elements(),',
				").toHaveLength(0);",
			),
		).toEqual(['page.getByRole("dialog").elements(),']);
		expect(
			reported(
				'expect(page.getByRole("dialog").elements())',
				"	.toHaveLength(0);",
			),
		).toEqual(['expect(page.getByRole("dialog").elements())']);
	});

	it("points to the retrying assertion and the browser-mode guide", () => {
		const [diagnostic] = diagnose(
			'expect(page.getByRole("dialog").elements()).toHaveLength(0);',
		);

		expect(diagnostic.message).toContain("not.toBeInTheDocument()");
		expect(diagnostic.message).toContain(
			"apps/openfit/docs/vitest-browser-mode.md",
		);
	});

	it("allows non-zero lengths and retrying assertions", () => {
		expect(
			reported(
				'expect(page.getByRole("listitem").elements()).toHaveLength(2);',
				'await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();',
			),
		).toEqual([]);
	});

	it("reports alongside the react act import rule in the same file", () => {
		const actImport = 'import { act } from "react";';
		const absenceCheck =
			'expect(page.getByRole("dialog").elements()).toHaveLength(0);';

		const lines = reported(actImport, absenceCheck);

		expect(lines).toHaveLength(2);
		expect(lines).toEqual(expect.arrayContaining([actImport, absenceCheck]));
	});
});
