import "@/styles/globals.css";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { drag, RoutineDayHarness } from "@/test/routine-day";

const hooks = vi.hoisted(() => ({
	reorderGroups: vi.fn(),
	reorderSets: vi.fn(),
	deleteGroup: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useLastPerformance: () => ({ data: undefined }),
	useReorderSetGroups: () => ({
		mutateAsync: hooks.reorderGroups,
		isPending: false,
	}),
	useReorderSets: () => ({ mutateAsync: hooks.reorderSets, isPending: false }),
	useDeleteSetGroup: () => ({ mutateAsync: hooks.deleteGroup }),
	useCreateSet: () => ({ mutateAsync: vi.fn() }),
	useUpdateSet: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
	useDeleteSet: () => ({ mutate: vi.fn() }),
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

// Pointer drags get their own file, so earlier dialog flows can't leak into them.
describe("Routine day dragging", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		await page.viewport(1280, 800);
	});

	it("drags a group, then a set, by its grip without opening the picker", async () => {
		const screen = await render(<RoutineDayHarness hooks={hooks} />);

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
