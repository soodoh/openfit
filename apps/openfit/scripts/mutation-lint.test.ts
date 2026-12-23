import { describe, expect, it } from "vitest";
import { createLintSandbox } from "./lint-sandbox";

const reported = createLintSandbox("sample.tsx");
const reportedInTest = createLintSandbox("sample.test.tsx");

/** `body` as the lines of an async function, so its `await` parses. */
const inAsync = (...body: string[]) => [
	"async function save() {",
	...body,
	"}",
];

describe("unhandled mutateAsync lint rule", () => {
	it("reports an awaited mutateAsync that nothing catches", () => {
		expect(
			reported(
				...inAsync(
					"await updateSet.mutateAsync(input);",
					"const saved = await mutateAsync(input);",
					"await (isNew ? create.mutateAsync(a) : update.mutateAsync(b));",
					"await Promise.all(ids.map((id) => remove.mutateAsync(id)));",
					"await remove.mutateAsync(id).then(close);",
					"await maybe.mutateAsync?.(input);",
					"await typed.mutateAsync<Saved>(input);",
				),
			),
		).toEqual([
			"await updateSet.mutateAsync(input);",
			"const saved = await mutateAsync(input);",
			"await (isNew ? create.mutateAsync(a) : update.mutateAsync(b));",
			"await Promise.all(ids.map((id) => remove.mutateAsync(id)));",
			"await remove.mutateAsync(id).then(close);",
			"await maybe.mutateAsync?.(input);",
			"await typed.mutateAsync<Saved>(input);",
		]);
	});

	it("reports one inside a try that has no catch", () => {
		expect(
			reported(
				...inAsync(
					"try {",
					"	await updateSet.mutateAsync(input);",
					"} finally {",
					"	setPending(false);",
					"}",
				),
			),
		).toEqual(["await updateSet.mutateAsync(input);"]);
	});

	it("reports one in a catch or finally block", () => {
		expect(
			reported(
				...inAsync(
					"try {",
					"	close();",
					"} catch {",
					"	await restore.mutateAsync(input);",
					"} finally {",
					"	await release.mutateAsync(input);",
					"}",
				),
			),
		).toEqual([
			"await restore.mutateAsync(input);",
			"await release.mutateAsync(input);",
		]);
	});

	it("reports one in a callback, which the surrounding try does not cover", () => {
		expect(
			reported(
				"try {",
				"	later(async () => {",
				"		await first.mutateAsync(input);",
				"	});",
				"	later(async () => await second.mutateAsync(input));",
				"	later({",
				"		async save() {",
				"			await third.mutateAsync(input);",
				"		},",
				"	});",
				"} catch {}",
				"const menu = <Item onClick={async () => await fourth.mutateAsync(input)} />;",
			),
		).toEqual([
			"await first.mutateAsync(input);",
			"later(async () => await second.mutateAsync(input));",
			"await third.mutateAsync(input);",
			"const menu = <Item onClick={async () => await fourth.mutateAsync(input)} />;",
		]);
	});

	it("accepts one that a catch covers", () => {
		expect(
			reported(
				...inAsync(
					"try {",
					"	await a.mutateAsync(input);",
					"} catch {}",
					"try {",
					"	if (ready) await b.mutateAsync(input);",
					"} catch (error) {",
					"	show(error);",
					"} finally {",
					"	setPending(false);",
					"}",
					"try {",
					"	try {",
					"		await c.mutateAsync(input);",
					"	} finally {",
					"		setPending(false);",
					"	}",
					"} catch {}",
					"await d.mutateAsync(input).catch(show);",
				),
			),
		).toEqual([]);
	});

	it("accepts an onConfirm handler, whose rejection useDeletion catches", () => {
		expect(
			reported(
				"const dialog = <Confirm onConfirm={() => remove.mutateAsync(id)} />;",
				"const panel = <Confirm onConfirm={async () => { await remove.mutateAsync(id); }} />;",
			),
		).toEqual([]);
	});

	it("accepts a promise that is not awaited", () => {
		expect(
			reported(
				"const save = () => update.mutateAsync(input);",
				"update.mutateAsync(input).then(close, show);",
			),
		).toEqual([]);
	});

	it("leaves test files alone", () => {
		expect(
			reportedInTest(...inAsync("await update.mutateAsync(input);")),
		).toEqual([]);
	});
});
