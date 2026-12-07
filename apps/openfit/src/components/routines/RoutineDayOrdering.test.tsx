import "@/styles/globals.css";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import type { SetGroupWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";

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

const units: Units = {
	repetitionUnits: [{ id: "reps", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lb" }],
};

const group = (
	id: string,
	name: string,
	weights: number[],
): SetGroupWithRelations =>
	({
		id,
		userId: "user",
		routineDayId: "lower",
		sessionId: null,
		type: "NORMAL",
		order: 0,
		comment: null,
		sets: weights.map((weight, order) => ({
			id: `${id}-${order + 1}`,
			userId: "user",
			setGroupId: id,
			exerciseId: `${id}-exercise`,
			type: SetType.NORMAL,
			order,
			reps: 5,
			repetitionUnitId: "reps",
			weight,
			weightUnitId: "lb",
			restTime: 0,
			rpe: null,
			completed: false,
			exercise: { id: `${id}-exercise`, name, imageUrl: null },
			repetitionUnit: units.repetitionUnits[0],
			weightUnit: units.weightUnits[0],
		})),
	}) as SetGroupWithRelations;

/** Applies each reorder or deletion the way a refreshed routine day would. */
function Day() {
	const [groups, setGroups] = useState([
		group("squat", "Barbell back squat", [185, 205, 225]),
		group("rdl", "Romanian deadlift", [135, 155]),
		group("lunge", "Walking lunge", [40]),
	]);
	hooks.reorderGroups.mockImplementation(
		async ({ setGroupIds }: { setGroupIds: string[] }) => {
			setGroups((current) =>
				setGroupIds.flatMap((id) => current.filter((item) => item.id === id)),
			);
		},
	);
	hooks.reorderSets.mockImplementation(
		async ({
			setGroupId,
			setIds,
		}: {
			setGroupId: string;
			setIds: string[];
		}) => {
			setGroups((current) =>
				current.map((item) =>
					item.id === setGroupId
						? {
								...item,
								sets: setIds.flatMap((id) =>
									item.sets.filter((set) => set.id === id),
								),
							}
						: item,
				),
			);
		},
	);
	hooks.deleteGroup.mockImplementation(async (id: string) => {
		setGroups((current) => current.filter((item) => item.id !== id));
	});
	return (
		<WorkoutList
			view={ListView.EditTemplate}
			sessionOrDayId="lower"
			setGroups={groups}
			units={units}
		/>
	);
}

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
		const screen = await render(<Day />);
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

	it("opens the position picker from the keyboard and returns to the grip on Cancel", async () => {
		const screen = await render(<Day />);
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
		const screen = await render(<Day />);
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
	});

	it("confirms a named group deletion, then focuses a nearby group or Add exercise", async () => {
		const screen = await render(<Day />);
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

		expect(hooks.deleteGroup).toHaveBeenCalledWith("rdl");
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
});
