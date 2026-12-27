import { describe, expect, it } from "vitest";
import { createLintSandbox, createPluginSandbox } from "./lint-sandbox";

const diagnose = createPluginSandbox("sample.tsx");
const reported = createLintSandbox("sample.tsx");
const reportedInTsTest = createLintSandbox("sample.test.ts");
const reportedInTsxTest = createLintSandbox("sample.test.tsx");

describe("query isLoading lint rule", () => {
	it("reports isLoading read from a query", () => {
		const reads = [
			"const loading = query.isLoading;",
			"const loading = query?.isLoading;",
			"const loading = props.query.isLoading && !props.query.data;",
			"const loading = useGyms().isLoading;",
		];

		expect(reported(...reads)).toEqual(reads);
	});

	it("reports isLoading destructured from a query", () => {
		const declarations = [
			"const { isLoading } = useGyms();",
			"const { data, isLoading, isError } = useGyms();",
			"const { isError, isLoading: gymsLoading } = useGyms();",
			"const { isLoading = true } = useGyms();",
			"const { isLoading } = gymsQuery;",
			"const { gyms: { isLoading } } = queries;",
		];

		expect(reported(...declarations)).toEqual(declarations);
	});

	it("reports isLoading beside data as well as the missing error state", () => {
		const messages = diagnose("const { data, isLoading } = useGyms();").map(
			({ message }) => message,
		);

		expect(messages).toHaveLength(2);
		expect(messages.join()).toContain("paused offline");
	});

	it("reports a declaration split across lines", () => {
		expect(
			reported(
				"const {",
				"	data: gyms = [],",
				"	isError,",
				"	// The spinner",
				"	isLoading: gymsLoading,",
				"} = useGyms({",
				"	enabled: open,",
				"});",
			),
		).toEqual(["const {"]);
	});

	it("says what to use instead, also for a query that can be disabled", () => {
		const [{ message }] = diagnose("const { isLoading } = useGyms();");

		expect(message).toContain("paused offline");
		expect(message).toContain("Use isPending");
		expect(message).toContain("isPending && fetchStatus !== 'idle'");
	});

	// A plugin that fails on a declaration reports that as a plugin diagnostic
	// too, so an empty result also means the rule ran cleanly.
	it("accepts isPending", () => {
		expect(
			reported(
				"const loading = query.isPending;",
				'const waiting = query.isPending && query.fetchStatus !== "idle";',
				"const { data, isPending, isError } = useGyms();",
				"const { isPending: isLoading } = useGyms();",
			),
		).toEqual([]);
	});

	it("accepts isLoading from useAuth", () => {
		expect(
			reported(
				"const { isLoading } = useAuth();",
				"const { isAuthenticated, isLoading: authLoading } = useAuth();",
				"const {",
				"	isAuthenticated,",
				"	isLoading,",
				"} = useAuth();",
				"const loading = useAuth().isLoading;",
			),
		).toEqual([]);
	});

	it("accepts a component's own isLoading prop", () => {
		expect(
			reported(
				"function List({ isLoading }: { isLoading: boolean }) {",
				"	return isLoading ? <Spinner /> : null;",
				"}",
				"const list = <List isLoading={query.isPending} />;",
			),
		).toEqual([]);
	});

	it("leaves test files alone", () => {
		const reads = [
			"const { isLoading } = useGyms();",
			"const loading = query.isLoading;",
		];

		expect(reportedInTsTest(...reads)).toEqual([]);
		expect(reportedInTsxTest(...reads)).toEqual([]);
	});
});
