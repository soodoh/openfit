import type { DragEndEvent } from "@dnd-kit/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { useReorderableList } from "./use-reorderable-list";

type Lift = { id: string; reps: number };

const lifts = (...ids: string[]): Lift[] => ids.map((id) => ({ id, reps: 5 }));

/** Every save the current test has asked for, oldest first. */
const saves: PromiseWithResolvers<void>[] = [];

/** Lets React end a move, which takes it a few steps after the save settles. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** Renders the hook over the saved lifts a, b and c, leaving each save to the test. */
async function renderList() {
	const save = vi.fn((_ids: string[]) => {
		const answer = Promise.withResolvers<void>();
		saves.push(answer);
		return answer.promise;
	});
	const { result, rerender, act } = await renderHook(
		(props?: { items: Lift[] }) =>
			useReorderableList({
				items: props?.items ?? lifts("a", "b", "c"),
				save,
				describePosition: ({ id }, position, total) =>
					`${id} is ${position} of ${total}`,
				failureTitle: "Failed to reorder lifts",
				dragByGrip: false,
			}),
		{ initialProps: { items: lifts("a", "b", "c") } },
	);
	const dragEvent = (id: string, over: string | null) =>
		({ active: { id }, over: over && { id: over } }) as DragEndEvent;
	return {
		result,
		save,
		order: () => result.current.items.map(({ id }) => id),
		refresh: (items: Lift[]) => rerender({ items }),
		move: (id: string, to: number) => act(() => result.current.move(id, to)),
		pickUp: (id: string) =>
			act(() => result.current.dragProps.onDragStart(dragEvent(id, null))),
		cancel: () => act(() => result.current.dragProps.onDragCancel()),
		drop: (id: string, over: string | null) =>
			act(() => result.current.dragProps.onDragEnd(dragEvent(id, over))),
		succeed: (saved: Lift[]) =>
			act(async () => {
				await rerender({ items: saved });
				saves.at(-1)?.resolve();
				await settled();
			}),
		fail: (error: unknown) =>
			act(async () => {
				saves.at(-1)?.reject(error);
				await settled();
			}),
	};
}

describe("useReorderableList", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(async () => {
		// React holds the end of every move, in any list, until all of them have ended.
		for (const answer of saves.splice(0)) answer.resolve();
		await settled();
	});

	it("shows a move at once, and announces it once it is saved", async () => {
		const { result, save, order, move, succeed } = await renderList();

		await move("a", 2);

		expect(save).toHaveBeenCalledExactlyOnceWith(["b", "c", "a"]);
		expect(order()).toEqual(["b", "c", "a"]);
		expect(result.current.positionMessage).toBeUndefined();

		await succeed(lifts("b", "c", "a"));

		expect(order()).toEqual(["b", "c", "a"]);
		expect(result.current.positionMessage).toBe("a is 3 of 3");
		expect(getToastsSnapshot()).toEqual([]);
	});

	it("moves a dragged item to the place of the one it is dropped on", async () => {
		const { result, save, order, pickUp, drop } = await renderList();

		await pickUp("c");
		expect(result.current.draggingId).toBe("c");
		await drop("c", "a");

		expect(result.current.draggingId).toBeUndefined();
		expect(order()).toEqual(["c", "a", "b"]);
		expect(save).toHaveBeenCalledExactlyOnceWith(["c", "a", "b"]);
	});

	it("leaves the order alone when a drag is cancelled", async () => {
		const { result, save, order, pickUp, cancel } = await renderList();

		await pickUp("c");
		await cancel();

		expect(result.current.draggingId).toBeUndefined();
		expect(order()).toEqual(["a", "b", "c"]);
		expect(save).not.toHaveBeenCalled();
	});

	type List = Awaited<ReturnType<typeof renderList>>;
	it.each<{ what: string; attempt: (list: List) => unknown }>([
		{ what: "to the same place", attempt: ({ move }) => move("b", 1) },
		{ what: "above the first place", attempt: ({ move }) => move("a", -1) },
		{ what: "below the last place", attempt: ({ move }) => move("c", 3) },
		{ what: "of an unknown item", attempt: ({ move }) => move("gone", 0) },
		{ what: "dropped where it began", attempt: ({ drop }) => drop("a", "a") },
		{
			what: "dropped outside the list",
			attempt: ({ drop }) => drop("a", null),
		},
		{ what: "dropped on another list", attempt: ({ drop }) => drop("a", "z") },
	])("saves nothing for a move $what", async ({ attempt }) => {
		const list = await renderList();

		await attempt(list);

		expect(list.save).not.toHaveBeenCalled();
		expect(list.order()).toEqual(["a", "b", "c"]);
		expect(list.result.current.positionMessage).toBeUndefined();
	});

	it("ignores a second move until the first is saved", async () => {
		const { save, order, move, drop, succeed } = await renderList();

		await move("a", 1);
		await move("c", 0);
		await drop("c", "b");

		expect(save).toHaveBeenCalledExactlyOnceWith(["b", "a", "c"]);
		expect(order()).toEqual(["b", "a", "c"]);

		await succeed(lifts("b", "a", "c"));
		await move("c", 0);

		expect(save).toHaveBeenLastCalledWith(["c", "b", "a"]);
	});

	it("shows other changes to the items while a move is saving", async () => {
		const { result, move, refresh } = await renderList();
		await move("a", 2);

		await refresh([
			{ id: "a", reps: 12 },
			{ id: "b", reps: 5 },
			{ id: "c", reps: 5 },
		]);

		expect(result.current.items).toEqual([
			{ id: "b", reps: 5 },
			{ id: "c", reps: 5 },
			{ id: "a", reps: 12 },
		]);
	});

	it.each([
		{ error: new Error("No connection"), reason: "No connection" },
		{ error: "unexplained", reason: undefined },
	])(
		"returns to the saved order and shows the reason $reason when a move fails",
		async ({ error, reason }) => {
			const { result, save, order, move, fail } = await renderList();
			await move("a", 2);

			await fail(error);

			expect(order()).toEqual(["a", "b", "c"]);
			expect(result.current.positionMessage).toBeUndefined();
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to reorder lifts",
					description: reason,
					variant: "destructive",
				}),
			]);

			await move("b", 0);
			expect(save).toHaveBeenLastCalledWith(["b", "a", "c"]);
		},
	);

	it("withdraws the last position when another move starts", async () => {
		const { result, move, succeed, fail } = await renderList();
		await move("a", 2);
		await succeed(lifts("b", "c", "a"));

		await move("a", 0);
		expect(result.current.positionMessage).toBeUndefined();
		await fail(new Error("No connection"));

		expect(result.current.positionMessage).toBeUndefined();
	});
});
