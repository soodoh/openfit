import "@/styles/globals.css";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryResult } from "@/test/query-result";
import { drag, RoutineDayHarness } from "@/test/routine-day";

const hooks = vi.hoisted(() => ({
	reorderGroups: vi.fn(),
	reorderSets: vi.fn(),
	deleteGroup: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useLastPerformance: () => queryResult.disabled(),
	useReorderSetGroups: () => ({
		mutateAsync: hooks.reorderGroups,
		isPending: false,
	}),
	useReorderSets: () => ({ mutateAsync: hooks.reorderSets, isPending: false }),
	useDeleteSetGroup: () => ({ mutateAsync: hooks.deleteGroup }),
	useCreateSet: () => ({ mutateAsync: vi.fn() }),
	useUpdateSet: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
	useDeleteSet: () => ({ mutateAsync: vi.fn() }),
	useSetPositionsChanging: () => false,
	useLatestSaved: () => vi.fn(),
	useRestoreSet: () => ({ mutateAsync: vi.fn() }),
	useCreateSetGroup: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/components/exercises/AutocompleteExercise", () => ({
	AutocompleteExercise: () => <input aria-label="Find an exercise" />,
}));
vi.mock("@/components/exercises/ExerciseDetailModal", () => ({
	ExerciseDetailModal: () => null,
}));
vi.mock("@/components/exercises/ReplaceExerciseModal", () => ({
	ReplaceExerciseModal: () => null,
}));
vi.mock("@/components/workoutSet/AddSupersetExerciseModal", () => ({
	AddSupersetExerciseModal: () => null,
}));
vi.mock("@/components/workoutSet/BulkEditSetModal", () => ({
	BulkEditSetModal: () => null,
}));
vi.mock("@/components/workoutSet/EditSetCommentModal", () => ({
	EditSetCommentModal: () => null,
}));

const groupTitles = () =>
	Array.from(
		document.querySelectorAll("[data-group-title]"),
		(node) => node.textContent,
	);

describe("Routine day ordering", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		await page.viewport(390, 844);
	});

	it("moves a group to a chosen position from its grip and keeps focus on that grip", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		await expect
			.element(screen.getByRole("switch", { name: "Reorder exercises" }))
			.not.toBeInTheDocument();
		const grip = screen.getByRole("button", { name: "Move Walking lunge" });

		await userEvent.click(grip);
		const picker = page.getByRole("dialog", { name: "Move Walking lunge" });
		const position = picker.getByRole("combobox", { name: "New position" });
		await expect.element(position).toHaveValue("2");
		await position.selectOptions("1 · Barbell back squat");
		await userEvent.click(picker.getByRole("button", { name: "Move" }));

		expect(hooks.reorderGroups).toHaveBeenCalledWith({
			setGroupIds: ["lunge", "squat", "rdl"],
		});
		await expect.element(picker).not.toBeInTheDocument();
		await vi.waitFor(() =>
			expect(groupTitles()).toEqual([
				"Walking lunge",
				"Barbell back squat",
				"Romanian deadlift",
			]),
		);
		await expect.element(grip).toHaveFocus();
		await expect
			.element(screen.getByRole("status").filter({ hasText: "moved" }))
			.toHaveTextContent("Walking lunge moved to position 1 of 3.");
	});

	// A flick the browser still reads as a scroll swallows the lifter's next tap, and iOS
	// sends no click for a tap whose movement was cancelled.
	it("claims a finger's movement on a grip only once it is past a tap's drift", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		const grip = screen
			.getByRole("button", { name: "Move Walking lunge" })
			.element();
		const touch = (type: string, clientX: number, clientY: number) => {
			const finger = new Touch({
				identifier: 1,
				target: grip,
				clientX,
				clientY,
			});
			const event = new TouchEvent(type, {
				bubbles: true,
				cancelable: true,
				touches: type === "touchend" ? [] : [finger],
				changedTouches: [finger],
			});
			grip.dispatchEvent(event);
			return event.defaultPrevented;
		};

		touch("touchstart", 100, 100);
		// 3px, 5.7px and exactly 6px from the press are a tap; 7px is a drag.
		const claimed = [
			touch("touchmove", 100, 103),
			touch("touchmove", 104, 104),
			touch("touchmove", 100, 106),
			touch("touchmove", 105, 105),
		];
		touch("touchend", 105, 105);
		// That was a drag to dnd-kit, which swallows clicks for 50ms afterwards. Let that
		// lapse so it can't eat the next test's first press.
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(claimed).toEqual([false, false, false, true]);
	});

	it("opens the position picker from the keyboard and returns to the grip on Cancel", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		const grip = screen.getByRole("button", { name: "Move Romanian deadlift" });
		grip.element().focus();

		await userEvent.keyboard("{Enter}");
		const picker = page.getByRole("dialog", { name: "Move Romanian deadlift" });
		await expect.element(picker).toBeVisible();
		await userEvent.click(picker.getByRole("button", { name: "Cancel" }));

		await expect.element(picker).not.toBeInTheDocument();
		await expect.element(grip).toHaveFocus();
		expect(hooks.reorderGroups).not.toHaveBeenCalled();
	});

	it("scopes a set's positions to its own group", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		await userEvent.click(
			screen.getByRole("button", { name: /^Barbell back squat/ }),
		);
		const grip = screen
			.getByRole("button", { name: "Move set 3 in Barbell back squat" })
			.element();

		await userEvent.click(grip);
		const picker = page.getByRole("dialog", {
			name: "Move set 3 in Barbell back squat",
		});
		const position = picker.getByRole("combobox", { name: "New position" });
		await expect
			.element(position)
			.toHaveTextContent(
				"1 · 185 lb × 52 · 205 lb × 53 · 225 lb × 5 (current)",
			);
		await position.selectOptions("1 · 185 lb × 5");
		await userEvent.click(picker.getByRole("button", { name: "Move" }));

		expect(hooks.reorderSets).toHaveBeenCalledWith({
			setGroupId: "squat",
			setIds: ["squat-3", "squat-1", "squat-2"],
		});
		// The same set moved, so its grip now names its new position.
		await expect
			.element(grip)
			.toHaveAccessibleName("Move set 1 in Barbell back squat");
		await expect.element(grip).toHaveFocus();
		await expect
			.element(screen.getByRole("status").filter({ hasText: "moved" }))
			.toHaveTextContent("Set moved to position 1 of 3 in Barbell back squat.");
	});

	it("confirms a named group deletion, then focuses a nearby group or Add exercise", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		const remove = screen.getByRole("button", {
			name: "Delete Romanian deadlift",
		});

		await userEvent.click(remove);
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Romanian deadlift?",
		});
		await userEvent.click(confirm.getByRole("button", { name: "Cancel" }));
		await expect.element(remove).toHaveFocus();
		expect(hooks.deleteGroup).not.toHaveBeenCalled();

		await userEvent.click(remove);
		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);

		expect(hooks.deleteGroup).toHaveBeenCalledWith({
			id: "rdl",
			owner: { type: "routineDay", id: "lower" },
		});
		await expect
			.element(screen.getByRole("button", { name: /^Walking lunge/ }))
			.toHaveFocus();

		for (const name of ["Walking lunge", "Barbell back squat"]) {
			await userEvent.click(
				screen.getByRole("button", { name: `Delete ${name}` }),
			);
			await userEvent.click(
				page
					.getByRole("alertdialog", { name: `Delete ${name}?` })
					.getByRole("button", { name: "Delete exercise" }),
			);
		}
		await expect
			.element(screen.getByRole("textbox", { name: "Find an exercise" }))
			.toHaveFocus();
	});

	it("drags a group, then a set, by its grip without opening the picker", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);
		// Its resize event fires a frame later, so this drag starts with one pending.
		await page.viewport(1280, 800);

		await drag(
			screen.getByRole("button", { name: "Move Barbell back squat" }).element(),
			screen.getByRole("button", { name: /^Walking lunge/ }).element(),
		);

		await vi.waitFor(() =>
			expect(hooks.reorderGroups).toHaveBeenCalledWith({
				setGroupIds: ["rdl", "lunge", "squat"],
			}),
		);
		await expect
			.element(page.getByRole("dialog", { name: "Move Barbell back squat" }))
			.not.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: /^Barbell back squat/ }),
		);
		await drag(
			screen
				.getByRole("button", { name: "Move set 1 in Barbell back squat" })
				.element(),
			screen
				.getByRole("button", { name: "Move set 3 in Barbell back squat" })
				.element(),
		);

		await vi.waitFor(() =>
			expect(hooks.reorderSets).toHaveBeenCalledWith({
				setGroupId: "squat",
				setIds: ["squat-2", "squat-3", "squat-1"],
			}),
		);
	});
});
