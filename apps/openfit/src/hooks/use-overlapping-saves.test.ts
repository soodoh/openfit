import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useOverlappingSaves } from "./use-overlapping-saves";

type Name = "first" | "second" | "third";

/** Renders the hook over "original", leaving every save to the test. */
async function renderSaves() {
	const saves = {
		first: Promise.withResolvers<unknown>(),
		second: Promise.withResolvers<unknown>(),
		third: Promise.withResolvers<unknown>(),
	};
	const save = vi.fn((next: string) => saves[next as Name].promise);
	const onSaved = vi.fn();
	const onError = vi.fn();
	const { result, rerender } = await renderHook((props?: { source: string }) =>
		useOverlappingSaves({
			source: props?.source ?? "original",
			save,
			onSaved,
			onError,
		}),
	);
	return {
		result,
		save,
		onSaved,
		onError,
		submit: (name: Name) => act(() => result.current.submit(name)),
		succeed: (name: Name) => act(async () => saves[name].resolve({})),
		fail: (name: Name) =>
			act(async () => saves[name].reject(new Error(`${name} failed`))),
		refresh: (source: string) => rerender({ source }),
	};
}

describe("useOverlappingSaves", () => {
	it("shows the source value until a change is submitted, then the change", async () => {
		const { result, save, submit } = await renderSaves();
		expect(result.current).toMatchObject({
			latest: "original",
			isSaving: false,
		});

		await submit("first");

		expect(save).toHaveBeenCalledExactlyOnceWith("first");
		expect(result.current).toMatchObject({ latest: "first", isSaving: true });
	});

	it.each<{
		order: string;
		steps: [
			settle: "succeed" | "fail",
			name: Name,
			latest: string,
			isSaving: boolean,
		][];
		saved: number;
		failed: number;
	}>([
		{
			order: "first fails, second fails",
			steps: [
				["fail", "first", "second", true],
				["fail", "second", "original", false],
			],
			saved: 0,
			failed: 2,
		},
		{
			order: "second fails, first fails",
			steps: [
				["fail", "second", "first", true],
				["fail", "first", "original", false],
			],
			saved: 0,
			failed: 2,
		},
		{
			order: "first saves, second fails",
			steps: [
				["succeed", "first", "second", true],
				["fail", "second", "first", false],
			],
			saved: 1,
			failed: 1,
		},
		{
			order: "second fails, first saves",
			steps: [
				["fail", "second", "first", true],
				["succeed", "first", "first", false],
			],
			saved: 1,
			failed: 1,
		},
		{
			order: "second saves, first fails",
			steps: [
				["succeed", "second", "second", false],
				["fail", "first", "second", false],
			],
			saved: 1,
			failed: 1,
		},
		{
			order: "second saves, first is confirmed late",
			steps: [
				["succeed", "second", "second", false],
				["succeed", "first", "second", false],
			],
			saved: 2,
			failed: 0,
		},
		{
			order: "first fails, second saves",
			steps: [
				["fail", "first", "second", true],
				["succeed", "second", "second", false],
			],
			saved: 1,
			failed: 1,
		},
	])(
		"settles two overlapping saves when $order",
		async ({ steps, saved, failed }) => {
			const saves = await renderSaves();
			await saves.submit("first");
			await saves.submit("second");

			for (const [settle, name, latest, isSaving] of steps) {
				await saves[settle](name);
				expect(saves.result.current).toMatchObject({ latest, isSaving });
			}

			expect(saves.onSaved).toHaveBeenCalledTimes(saved);
			expect(saves.onError).toHaveBeenCalledTimes(failed);
		},
	);

	it("reports the rejection to onError", async () => {
		const { onError, submit, fail } = await renderSaves();
		await submit("first");

		await fail("first");

		expect(onError).toHaveBeenCalledExactlyOnceWith(new Error("first failed"));
	});

	it("keeps a change in flight when the source refreshes, then falls back to the refreshed source", async () => {
		const { result, submit, fail, refresh } = await renderSaves();
		await submit("first");

		await refresh("refreshed");
		expect(result.current).toMatchObject({ latest: "first", isSaving: true });

		await fail("first");
		expect(result.current).toMatchObject({
			latest: "refreshed",
			isSaving: false,
		});

		await refresh("refreshed again");
		expect(result.current).toMatchObject({
			latest: "refreshed again",
			isSaving: false,
		});
	});

	it("ignores a late confirmation while a newer change is in flight", async () => {
		const { result, submit, succeed, fail } = await renderSaves();
		await submit("first");
		await submit("second");
		await succeed("second");
		await submit("third");

		await succeed("first");
		expect(result.current).toMatchObject({ latest: "third", isSaving: true });

		await fail("third");
		expect(result.current).toMatchObject({ latest: "second", isSaving: false });
	});
});
