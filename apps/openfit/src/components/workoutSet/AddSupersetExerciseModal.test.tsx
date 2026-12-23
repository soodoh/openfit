import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { Exercise, SetGroupWithRelations } from "@/lib/types";
import { SetGroupType, SetType } from "@/lib/types";
import { AddSupersetExerciseModal } from "./AddSupersetExerciseModal";

const mockCreateSet = vi.fn();
const mockUseCreateSet = vi.fn();

const mockRowExercise = {
	id: "exercise-row",
	name: "Dumbbell Row",
	level: "beginner",
	categoryId: "strength",
	imageUrl: null,
} as Exercise;

vi.mock("@/hooks", () => ({
	useCreateSet: (options?: { retry: false }) => {
		mockUseCreateSet(options);
		return { mutateAsync: mockCreateSet };
	},
}));

vi.mock("@/components/exercises/AutocompleteExercise", () => ({
	AutocompleteExercise: ({
		value,
		onChange,
	}: {
		value: Exercise | undefined;
		onChange: (exercise: Exercise | undefined) => void;
	}) => (
		<div>
			<span data-testid="selected-exercise">{value?.name ?? "None"}</span>
			<button type="button" onClick={() => onChange(mockRowExercise)}>
				Select Dumbbell Row
			</button>
			<button type="button" onClick={() => onChange(undefined)}>
				Clear exercise
			</button>
		</div>
	),
}));

const buildSetGroup = ({
	type = SetGroupType.NORMAL,
	exerciseCounts = [{ id: "exercise-bench", name: "Bench Press", count: 3 }],
}: {
	type?: string;
	exerciseCounts?: Array<{ id: string; name: string; count: number }>;
} = {}): SetGroupWithRelations => {
	const sets: SetGroupWithRelations["sets"] = [];
	let order = 0;
	for (const entry of exerciseCounts) {
		for (let i = 0; i < entry.count; i += 1) {
			sets.push({
				id: `set-${order}`,
				userId: "user-1",
				setGroupId: "group-1",
				exerciseId: entry.id,
				type: SetType.NORMAL,
				order,
				reps: 8,
				repetitionUnitId: "rep",
				weight: 135,
				weightUnitId: "lb",
				restTime: 90,
				completed: false,
				exercise: { id: entry.id, name: entry.name, imageUrl: null },
				repetitionUnit: { id: "rep", name: "Reps" },
				weightUnit: { id: "lb", name: "lbs" },
			});
			order += 1;
		}
	}
	return {
		id: "group-1",
		userId: "user-1",
		routineDayId: null,
		sessionId: "session-1",
		type,
		order: 0,
		comment: null,
		sets,
	};
};

describe("AddSupersetExerciseModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSet.mockResolvedValue({});
	});

	it("defaults sets to the first exercise count and adds them all in one request that isn't retried", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.NORMAL,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 3 },
						{ id: "exercise-other", name: "Fly", count: 1 },
					],
				})}
			/>,
		);

		const setsInput = screen.getByLabelText("Number of sets");
		await expect.element(setsInput).toHaveValue(3);

		const submitButton = screen.getByRole("button", {
			name: "Add to Superset",
		});
		await expect.element(submitButton).toBeDisabled();

		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await expect.element(submitButton).toBeEnabled();

		await userEvent.click(submitButton);

		await vi.waitFor(() => {
			expect(onClose).toHaveBeenCalledTimes(1);
		});
		expect(mockUseCreateSet).toHaveBeenCalledWith({ retry: false });
		expect(mockCreateSet).toHaveBeenCalledExactlyOnceWith({
			setGroupId: "group-1",
			exerciseIds: ["exercise-row", "exercise-row", "exercise-row"],
		});
		expect(getToastsSnapshot()).toEqual([
			expect.objectContaining({
				title: "Exercise added to superset",
				description: "Added 3 sets of Dumbbell Row",
				variant: "success",
			}),
		]);
	});

	it("uses singular toast copy for 1 set", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.SUPERSET,
					exerciseCounts: [],
				})}
			/>,
		);

		const setsInput = screen.getByLabelText("Number of sets");
		await expect.element(setsInput).toHaveValue(1);

		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Add to Superset" }),
		);

		await vi.waitFor(() => {
			expect(onClose).toHaveBeenCalledTimes(1);
		});
		expect(mockCreateSet).toHaveBeenCalledExactlyOnceWith({
			setGroupId: "group-1",
			exerciseIds: ["exercise-row"],
		});
		expect(getToastsSnapshot()).toEqual([
			expect.objectContaining({
				title: "Exercise added to superset",
				description: "Added 1 set of Dumbbell Row",
				variant: "success",
			}),
		]);
	});

	it("respects user-entered set count, closes on Escape, and ignores submit without an exercise", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.SUPERSET,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 2 },
					],
				})}
			/>,
		);

		const setsInput = screen.getByLabelText("Number of sets");
		// Submitting via Enter without selecting an exercise is a no-op
		await userEvent.click(setsInput);
		await userEvent.keyboard("{Enter}");
		expect(mockCreateSet).not.toHaveBeenCalled();

		// Closing via Dialog Escape triggers handleOpenChange
		await userEvent.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledTimes(1);

		onClose.mockClear();
		await setsInput.fill("4");
		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Add to Superset" }),
		);

		await vi.waitFor(() => {
			expect(onClose).toHaveBeenCalledTimes(1);
		});
		expect(mockCreateSet).toHaveBeenCalledExactlyOnceWith({
			setGroupId: "group-1",
			exerciseIds: Array(4).fill("exercise-row"),
		});
	});

	it("falls back to default set count when input is cleared", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.SUPERSET,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 2 },
					],
				})}
			/>,
		);

		const setsInput = screen.getByLabelText("Number of sets");
		await setsInput.fill("");
		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Add to Superset" }),
		);

		await vi.waitFor(() => {
			expect(onClose).toHaveBeenCalledTimes(1);
		});
		expect(mockCreateSet).toHaveBeenCalledExactlyOnceWith({
			setGroupId: "group-1",
			exerciseIds: Array(2).fill("exercise-row"),
		});
	});

	it("stays open with the chosen exercise and set count when the request fails", async () => {
		mockCreateSet.mockRejectedValueOnce(new Error("Network error"));
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.SUPERSET,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 2 },
					],
				})}
			/>,
		);

		await screen.getByLabelText("Number of sets").fill("5");
		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Add to Superset" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to add exercise to superset",
					description: "Network error",
					variant: "destructive",
				}),
			]);
		});
		expect(onClose).not.toHaveBeenCalled();
		expect(mockCreateSet).toHaveBeenCalledTimes(1);
		await expect
			.element(screen.getByTestId("selected-exercise"))
			.toHaveTextContent("Dumbbell Row");
		await expect
			.element(screen.getByLabelText("Number of sets"))
			.toHaveValue(5);
		await expect
			.element(screen.getByRole("button", { name: "Add to Superset" }))
			.toBeEnabled();

		// Also verify Cancel closes without calling mutations
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("keeps the chosen exercise and set count when the group changes while open", async () => {
		const groupWithSets = (count: number) =>
			buildSetGroup({
				exerciseCounts: [{ id: "exercise-bench", name: "Bench Press", count }],
			});
		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={vi.fn()}
				setGroup={groupWithSets(2)}
			/>,
		);
		await screen.getByLabelText("Number of sets").fill("5");
		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);

		await screen.rerender(
			<AddSupersetExerciseModal
				open
				onClose={vi.fn()}
				setGroup={groupWithSets(3)}
			/>,
		);

		await expect
			.element(screen.getByTestId("selected-exercise"))
			.toHaveTextContent("Dumbbell Row");
		await expect
			.element(screen.getByLabelText("Number of sets"))
			.toHaveValue(5);
	});

	it("handles non-Error rejections and resets state when reopened", async () => {
		mockCreateSet.mockRejectedValueOnce("unexpected");
		const onClose = vi.fn();

		const screen = await render(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.NORMAL,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 2 },
					],
				})}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Select Dumbbell Row" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Add to Superset" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to add exercise to superset",
					description: undefined,
					variant: "destructive",
				}),
			]);
		});

		await screen.rerender(
			<AddSupersetExerciseModal
				open={false}
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.NORMAL,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 4 },
					],
				})}
			/>,
		);
		await screen.rerender(
			<AddSupersetExerciseModal
				open
				onClose={onClose}
				setGroup={buildSetGroup({
					type: SetGroupType.NORMAL,
					exerciseCounts: [
						{ id: "exercise-bench", name: "Bench Press", count: 4 },
					],
				})}
			/>,
		);

		await expect
			.element(screen.getByTestId("selected-exercise"))
			.toHaveTextContent("None");
		await expect
			.element(screen.getByLabelText("Number of sets"))
			.toHaveValue(4);
	});
});
