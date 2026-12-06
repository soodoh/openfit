import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/lib/toast";
import type { SetWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { WorkoutSetRow } from "./workout-set-row";

const mockCreateSet = vi.fn();
const mockUpdateSet = vi.fn();
const mockDeleteSet = vi.fn();

vi.mock("@dnd-kit/sortable", () => ({
	useSortable: () => ({
		attributes: {},
		listeners: {},
		setNodeRef: vi.fn(),
		transform: null,
		transition: undefined,
	}),
}));

vi.mock("@dnd-kit/utilities", () => ({
	CSS: {
		Transform: {
			toString: () => "",
		},
	},
}));

vi.mock("@/hooks", () => ({
	useCreateSet: () => ({
		mutateAsync: mockCreateSet,
	}),
	useUpdateSet: () => ({
		mutate: mockUpdateSet,
		mutateAsync: mockUpdateSet,
	}),
	useDeleteSet: () => ({
		mutate: mockDeleteSet,
	}),
}));

vi.mock("./workout-timer", () => ({
	WorkoutTimer: ({ onComplete }: { onComplete: () => Promise<void> }) => (
		<button type="button" onClick={() => void onComplete()}>
			Complete timer
		</button>
	),
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => <>{children}</>,
	DropdownMenuContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DropdownMenuItem: ({
		children,
		onClick,
	}: {
		children: ReactNode;
		onClick?: () => void;
	}) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => (
		<>{children}</>
	),
}));

const mockUnits: Units = {
	repetitionUnits: [
		{ id: "rep", name: "Reps" },
		{ id: "seconds", name: "Seconds" },
	],
	weightUnits: [
		{ id: "lb", name: "lbs" },
		{ id: "kg", name: "kg" },
	],
};

const buildSet = (
	overrides: Partial<SetWithRelations> = {},
): SetWithRelations =>
	({
		id: "set-1",
		userId: "user-1",
		setGroupId: "group-1",
		exerciseId: "exercise-1",
		type: SetType.NORMAL,
		order: 0,
		reps: 8,
		repetitionUnitId: "rep",
		weight: 135,
		weightUnitId: "lb",
		restTime: 75,
		completed: false,
		exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
		repetitionUnit: { id: "rep", name: "Reps" },
		weightUnit: { id: "lb", name: "lbs" },
		...overrides,
	}) as SetWithRelations;

describe("WorkoutSetRow", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSet.mockResolvedValue({});
		mockUpdateSet.mockClear();
		mockDeleteSet.mockClear();
	});

	it("updates reps, weights, and unit selectors before deleting the set", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={2}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("textbox", { name: "Reps" }).fill("10");
		await userEvent.tab();

		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", reps: 10 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		await screen.getByRole("textbox", { name: "Weight" }).fill("155.5");
		await userEvent.tab();

		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", weight: 155.5 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		await userEvent.click(screen.getByText("Dropset"));
		expect(mockUpdateSet).toHaveBeenCalledWith({
			id: "set-1",
			type: SetType.DROPSET,
		});

		await userEvent.click(screen.getByText("Seconds"));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{
				id: "set-1",
				repetitionUnitId: "seconds",
			},
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		await userEvent.click(screen.getByText("kg"));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{
				id: "set-1",
				weightUnitId: "kg",
			},
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		expect(mockDeleteSet).toHaveBeenCalledWith(
			"set-1",
			expect.objectContaining({
				onSuccess: expect.any(Function),
				onError: expect.any(Function),
			}),
		);
	});

	it("marks timed sets complete and starts rest timer in current session", async () => {
		const startRestTimer = vi.fn();

		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					repetitionUnit: { id: "seconds", name: "Seconds" },
					repetitionUnitId: "seconds",
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={startRestTimer}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Complete timer" }),
		);

		await vi.waitFor(() => {
			expect(mockUpdateSet).toHaveBeenCalledWith(
				{
					id: "set-1",
					completed: true,
				},
				expect.objectContaining({ onError: expect.any(Function) }),
			);
		});
		expect(startRestTimer).toHaveBeenCalledWith(75);
	});

	it("marks non-timed sets complete with the checkbox branch", async () => {
		const startRestTimer = vi.fn();

		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					repetitionUnit: { id: "rep", name: "Reps" },
					repetitionUnitId: "rep",
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={startRestTimer}
			/>,
		);

		await userEvent.click(
			screen.getByRole("checkbox", { name: "Mark as Completed" }),
		);

		expect(mockUpdateSet).toHaveBeenCalledWith(
			{
				id: "set-1",
				completed: true,
			},
			expect.objectContaining({ onError: expect.any(Function) }),
		);
		expect(startRestTimer).toHaveBeenCalledWith(75);
	});

	it("disables completed rows in current session view", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					completed: true,
					repetitionUnit: { id: "seconds", name: "Seconds" },
					repetitionUnitId: "seconds",
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("textbox", { name: "Reps" }))
			.toBeDisabled();
		await expect
			.element(screen.getByRole("textbox", { name: "Weight" }))
			.toBeDisabled();
		await expect
			.element(screen.getByRole("checkbox", { name: "Mark as Completed" }))
			.toBeChecked();
	});

	it("treats non-numeric inputs as zero and skips the rest timer when there is no rest", async () => {
		const startRestTimer = vi.fn();

		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					restTime: 0,
					repetitionUnit: { id: "rep", name: "Reps" },
					repetitionUnitId: "rep",
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={startRestTimer}
			/>,
		);

		await screen.getByRole("textbox", { name: "Reps" }).fill("abc");
		await userEvent.tab();
		await screen.getByRole("textbox", { name: "Weight" }).fill("abc");
		await userEvent.tab();
		await screen.getByRole("textbox", { name: "Weight" }).fill("-12.5");
		await userEvent.tab();
		await userEvent.click(
			screen.getByRole("checkbox", { name: "Mark as Completed" }),
		);

		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", reps: 0 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", weight: 0 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("can uncheck a completed current-session set without starting rest", async () => {
		const startRestTimer = vi.fn();

		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					completed: true,
					restTime: 75,
					repetitionUnit: { id: "rep", name: "Reps" },
					repetitionUnitId: "rep",
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={startRestTimer}
			/>,
		);

		await userEvent.click(
			screen.getByRole("checkbox", { name: "Mark as Completed" }),
		);

		expect(mockUpdateSet).toHaveBeenCalledWith(
			{
				id: "set-1",
				completed: false,
			},
			expect.objectContaining({ onError: expect.any(Function) }),
		);
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("falls back to default unit labels when set units are missing", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet({
					repetitionUnit: undefined,
					repetitionUnitId: undefined,
					weightUnit: undefined,
					weightUnitId: undefined,
				})}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect.element(screen.getByText("reps").nth(0)).toBeInTheDocument();
		await expect.element(screen.getByText("lbs").nth(0)).toBeInTheDocument();
	});

	it("uses mobile numeric and decimal inputMode attributes on reps and weight inputs", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("textbox", { name: "Reps" }))
			.toHaveAttribute("inputmode", "numeric");
		await expect
			.element(screen.getByRole("textbox", { name: "Weight" }))
			.toHaveAttribute("inputmode", "decimal");
	});

	it("displays per-set rest time and supports editing via presets, custom input, and clear", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 75 })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		const restButton = screen.getByRole("button", { name: "Rest time 1:15" });
		await expect.element(restButton).toBeInTheDocument();
		await expect.element(restButton).toHaveTextContent("1:15");

		// Select preset 1:30
		await userEvent.click(restButton);
		await userEvent.click(screen.getByRole("button", { name: "1:30" }));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", restTime: 90 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		// Enter custom duration 2:15 and save
		await userEvent.click(restButton);
		const durationInput = screen.getByRole("textbox", { name: "Rest time" });
		await durationInput.fill("2:15");
		await userEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", restTime: 135 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		// Clear rest time
		await userEvent.click(restButton);
		await userEvent.click(screen.getByRole("button", { name: "Clear" }));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", restTime: 0 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		// Cancel without saving
		mockUpdateSet.mockClear();
		await userEvent.click(restButton);
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(mockUpdateSet).not.toHaveBeenCalled();
	});

	it("shows a subtle rest timer trigger when restTime is 0 and disables it when completed", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 0, completed: false })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		const setRestButton = screen.getByRole("button", { name: "Set rest time" });
		await expect.element(setRestButton).toBeInTheDocument();
		await userEvent.click(setRestButton);
		await userEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", restTime: 0 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		const completedScreen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 90, completed: true })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);
		await expect
			.element(completedScreen.getByRole("button", { name: "Rest time 1:30" }))
			.toBeDisabled();
	});

	it("displays and updates per-set RPE/RIR via popover, clears it, and disables it when completed", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: null, completed: false })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		const setRpeButton = screen.getByRole("button", { name: "Set RPE" });
		await expect.element(setRpeButton).toBeInTheDocument();
		await expect.element(setRpeButton).toHaveTextContent("RPE");

		await userEvent.click(setRpeButton);
		await expect.element(screen.getByText("4 RIR")).toBeInTheDocument();
		await expect.element(screen.getByText("0 RIR")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: /8\.5/ }));
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", rpe: 8.5 },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		const populatedScreen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: 8, completed: false })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		const rpePill = populatedScreen.getByRole("button", { name: "RPE 8" });
		await expect.element(rpePill).toHaveTextContent("RPE 8");

		await userEvent.click(rpePill);
		await userEvent.click(
			populatedScreen.getByRole("button", { name: "Clear" }),
		);
		expect(mockUpdateSet).toHaveBeenCalledWith(
			{ id: "set-1", rpe: null },
			expect.objectContaining({ onError: expect.any(Function) }),
		);

		const completedScreen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: 9, completed: true })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);
		await expect
			.element(completedScreen.getByRole("button", { name: "RPE 9" }))
			.toBeDisabled();
	});

	it("shows an undo toast after deleting a set and restores it when Undo is clicked", async () => {
		mockDeleteSet.mockImplementation(
			(_id: string, options?: { onSuccess?: () => void }) => {
				options?.onSuccess?.();
			},
		);

		const screen = await render(
			<>
				<WorkoutSetRow
					view={ListView.CurrentSession}
					set={buildSet({ type: SetType.WARMUP, rpe: 7.5 })}
					setNum={1}
					units={mockUnits}
					startRestTimer={vi.fn()}
				/>
				<Toaster />
			</>,
		);

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		const notifications = screen.getByRole("region", { name: "Notifications" });
		await expect
			.element(notifications.getByText("Set deleted"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Undo" }));

		await vi.waitFor(() => {
			expect(mockCreateSet).toHaveBeenCalledWith({
				setGroupId: "group-1",
				exerciseId: "exercise-1",
				type: SetType.WARMUP,
				reps: 8,
				repetitionUnitId: "rep",
				weight: 135,
				weightUnitId: "lb",
				restTime: 75,
				rpe: 7.5,
			});
		});
	});

	it("shows error toasts when updating, deleting, or restoring a set fails", async () => {
		mockUpdateSet.mockImplementation(
			(_input: unknown, options?: { onError?: (err: Error) => void }) => {
				options?.onError?.(new Error("Save failed"));
			},
		);
		mockDeleteSet
			.mockImplementationOnce(
				(_id: string, options?: { onError?: (err: Error) => void }) => {
					options?.onError?.(new Error("Delete failed"));
				},
			)
			.mockImplementationOnce(
				(_id: string, options?: { onSuccess?: () => void }) => {
					options?.onSuccess?.();
				},
			);
		mockCreateSet.mockRejectedValueOnce(new Error("Restore failed"));

		const screen = await render(
			<>
				<WorkoutSetRow
					view={ListView.EditTemplate}
					set={buildSet({ type: "UNKNOWN_TYPE" })}
					setNum={1}
					units={mockUnits}
					startRestTimer={vi.fn()}
				/>
				<Toaster />
			</>,
		);

		await screen.getByRole("textbox", { name: "Reps" }).fill("12");
		await userEvent.tab();
		await expect
			.element(screen.getByText("Failed to save set"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Save failed")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		await expect
			.element(screen.getByText("Failed to delete set"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Delete failed")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		await userEvent.click(screen.getByRole("button", { name: "Undo" }));
		await expect
			.element(screen.getByText("Failed to restore set"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Restore failed"))
			.toBeInTheDocument();
	});

	it("renders weighted previous set hint in CurrentSession", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
				previousSet={{
					order: 0,
					type: "NORMAL",
					reps: 8,
					weight: 185,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				}}
			/>,
		);
		await expect
			.element(screen.getByText("Prev: 185 lbs × 8"))
			.toBeInTheDocument();
	});

	it("renders bodyweight/timed previous set hint in CurrentSession", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ weight: 0 })}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
				previousSet={{
					order: 0,
					type: "NORMAL",
					reps: 45,
					weight: 0,
					weightUnit: "lbs",
					repetitionUnit: "Seconds",
				}}
			/>,
		);
		await expect
			.element(screen.getByText("Prev: 45 Seconds"))
			.toBeInTheDocument();
	});

	it("hides previous set hint in EditTemplate", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
				previousSet={{
					order: 0,
					type: "NORMAL",
					reps: 8,
					weight: 185,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				}}
			/>,
		);
		await expect.element(screen.getByText(/Prev:/)).not.toBeInTheDocument();
	});

	it("renders a clickable exercise label badge when exerciseName and onExerciseInfoClick are provided", async () => {
		const onExerciseInfoClick = vi.fn();

		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
				exerciseName="Incline Bench Press"
				onExerciseInfoClick={onExerciseInfoClick}
			/>,
		);

		const badgeButton = screen.getByRole("button", {
			name: "Incline Bench Press",
		});
		await expect.element(badgeButton).toBeInTheDocument();

		await userEvent.click(badgeButton);
		expect(onExerciseInfoClick).toHaveBeenCalledTimes(1);
	});

	it("renders a static exercise label badge when exerciseName is provided without onExerciseInfoClick", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				startRestTimer={vi.fn()}
				exerciseName="Dumbbell Row"
			/>,
		);

		await expect.element(screen.getByText("Dumbbell Row")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Dumbbell Row" }))
			.not.toBeInTheDocument();
	});
});
