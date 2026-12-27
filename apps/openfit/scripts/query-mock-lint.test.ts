import { describe, expect, it } from "vitest";
import { createPluginSandbox } from "./lint-sandbox";

const diagnose = createPluginSandbox("sample.test.tsx");
const diagnoseTs = createPluginSandbox("sample.test.ts");
const diagnoseSource = createPluginSandbox("sample.ts");
const reported = (...lines: string[]) => diagnose(...lines).map((d) => d.line);

describe("untyped hook mock lint rule", () => {
	it("reports a bare vi.fn() named after a hook", () => {
		const property = "useGym: vi.fn(),";
		const variable = "const mockUseGym = vi.fn();";

		expect(
			reported("const hooks = vi.hoisted(() => ({", property, "}));", variable),
		).toEqual([property, variable]);
		expect(diagnoseTs(variable)).toHaveLength(1);
	});

	it("shows how to type the mock and build its result", () => {
		const [diagnostic] = diagnose("const mockUseGym = vi.fn();");

		expect(diagnostic.message).toContain(
			"vi.fn<typeof import('@/hooks').useGym>()",
		);
		expect(diagnostic.message).toContain("@/test/query-result");
	});

	it("reports the other untyped ways to write one", () => {
		const mocks = [
			"const useGym = vi.fn();",
			"const mockUseGyms = vi.hoisted(() => vi.fn());",
			"const mockUseUnits = vi.fn(() => ({ data: undefined }));",
			"const mockUseSession: Mock = vi.fn();",
			"const mockUseRoutines = vi.fn().mockReturnValue({ data: [] });",
			'vi.mock("@/hooks", () => ({ useGym: vi.fn() }));',
			'vi.mock("@/hooks", () => ({ "useGym": vi.fn() }));',
		];

		expect(reported(...mocks)).toEqual(mocks);
	});

	it("accepts a mock typed as its hook", () => {
		expect(
			reported(
				"const hooks = vi.hoisted(() => ({",
				'	useGym: vi.fn<typeof import("@/hooks").useGym>(),',
				'	useGyms: vi.fn<Hooks["useGyms"]>(),',
				"}));",
				"const mockUseGym = vi.fn<typeof useGym>();",
				"const mockUseGyms = vi.hoisted(() => vi.fn<typeof useGyms>());",
				"const mockUseUnits: Mock<typeof useUnits> = vi.fn();",
			),
		).toEqual([]);
	});

	it("accepts mocks that are not named after a hook", () => {
		expect(
			reported(
				"const hooks = {",
				"	updateGym: vi.fn(),",
				"	used: vi.fn(),",
				"	useGym: () => vi.fn(),",
				"};",
				"const mockUpdateGym = vi.fn();",
				"const mockUser = vi.fn();",
				"const useGym = fn();",
			),
		).toEqual([]);
	});

	it("leaves source files alone", () => {
		expect(diagnoseSource("const useGym = vi.fn();")).toEqual([]);
	});
});
