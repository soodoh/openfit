import { describe, expect, it } from "vitest";
import { createPluginSandbox } from "./lint-sandbox";

const diagnose = createPluginSandbox("sample.tsx");
const reported = (...lines: string[]) => diagnose(...lines).map((d) => d.line);
const diagnoseTsTest = createPluginSandbox("sample.test.ts");
const diagnoseTsxTest = createPluginSandbox("sample.test.tsx");

describe("silent query lint rule", () => {
	it("reports data taken without the error state", () => {
		const declarations = [
			"const { data } = useGyms();",
			"const { data: gyms = [] } = useGyms();",
			"const { data, isPending } = useGym(id);",
			"const { data: list } = useQuery<Gym[], Error>(gymsOptions);",
			"const { data: status } = useGym(id);",
		];

		expect(reported(...declarations)).toEqual(declarations);
	});

	it("reports a declaration split across lines", () => {
		expect(
			reported(
				"const {",
				"	data: gyms = [],",
				"	isPending: gymsPending,",
				"} = useGyms({",
				"	enabled: open,",
				"});",
			),
		).toEqual(["const {"]);
	});

	it("says to handle the failure or say what the user sees", () => {
		const [diagnostic] = diagnose("const { data } = useGyms();");

		expect(diagnostic.message).toContain("Handle the failed load");
		expect(diagnostic.message).toContain("what the user sees");
	});

	// A plugin that fails on a declaration reports that as a plugin diagnostic
	// too, so an empty result also means the rule ran cleanly.
	it("accepts a declaration that also takes the error state", () => {
		expect(
			reported(
				"const { data, isError } = useGyms();",
				"const { data: gym, error } = useGym(id);",
				"const { data: session, status } = useCurrentSession();",
				"const { data: units = [], isError: unitsFailed } = useUnits();",
				"const {",
				"	data: routines = [],",
				"	error: routinesError,",
				"} = useRoutines();",
			),
		).toEqual([]);
	});

	it("accepts what is not data destructured from a hook", () => {
		expect(
			reported(
				"const gyms = useGyms();",
				"const { isPending } = useGyms();",
				"const { metadata } = useGyms();",
				"const { data } = props;",
				"const { data } = user();",
			),
		).toEqual([]);
	});

	it("leaves test files alone", () => {
		expect(diagnoseTsTest("const { data } = useGyms();")).toEqual([]);
		expect(diagnoseTsxTest("const { data } = useGyms();")).toEqual([]);
	});
});
