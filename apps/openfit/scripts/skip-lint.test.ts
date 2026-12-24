import { describe, expect, it } from "vitest";
import { createLintSandbox } from "./lint-sandbox";

const lintE2e = createLintSandbox("apps/openfit/e2e/tests/sample.spec.ts");
const lintSource = createLintSandbox("apps/openfit/src/sample.ts");

describe("bare skip lint rule", () => {
	it("reports a skip with no condition or reason", () => {
		const skips = ["e2eTest.skip();", "test.skip();", "testInfo.skip();"];

		expect(lintE2e(...skips)).toEqual(skips);
	});

	it("accepts a skip with a condition and a reason", () => {
		expect(
			lintE2e(
				'e2eTest.skip(browserName !== "chromium", "Needs the DevTools protocol.");',
			),
		).toEqual([]);
	});

	it("leaves a skip method outside the E2E tests alone", () => {
		expect(lintSource("timer.skip();")).toEqual([]);
	});
});
