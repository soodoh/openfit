import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/Toaster";
import type { SetOrigin } from "@/hooks/mutations/use-set-mutations";
import { toast } from "@/lib/toast";
import type { Units, WorkoutSet } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import {
	createWorkoutSession,
	createWorkoutSet,
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { WorkoutSetRow } from "./WorkoutSetRow";

const mockRestoreSet = vi.fn();
const mockUpdateSet = vi.fn();
const mockDeleteSet = vi.fn();
const mockPositionsChanging = vi.fn();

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
	useRestoreSet: () => ({
		mutateAsync: mockRestoreSet,
	}),
	useUpdateSet: () => ({
		mutate: mockUpdateSet,
		mutateAsync: mockUpdateSet,
	}),
	useSetPositionsChanging: () => mockPositionsChanging(),
	useLatestSaved:
		() =>
		(set: WorkoutSet, { setGroup }: SetOrigin) => ({
			set,
			setGroup,
		}),
	useDeleteSet: () => ({
		mutateAsync: mockDeleteSet,
	}),
}));

vi.mock("@/components/ui/DropdownMenu", () => ({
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

const buildSet = (overrides: WorkoutSetOverrides = {}): WorkoutSet =>
	createWorkoutSet({
		restTime: 75,
		repetitionUnit: { id: "rep", name: "Reps" },
		weightUnit: { id: "lb", name: "lbs" },
		...overrides,
	});

/** The workout a save returns: another set, then the saved `set-1`. */
const savedWorkout = (restTime: number) =>
	createWorkoutSession({
		setGroups: [
			{ sets: [{ id: "set-0", restTime: 30 }] },
			{ sets: [{ id: "set-1", restTime }] },
		],
	});

/** The second set of the third group in a session. */
const origin: SetOrigin = {
	owner: { type: "session", id: "session-1" },
	setGroup: createWorkoutSetGroup({
		id: "group-1",
		type: "SUPERSET",
		order: 2,
		comment: "Slow",
	}),
	groupPosition: 2,
	position: 1,
};

describe("WorkoutSetRow", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockRestoreSet.mockResolvedValue(createWorkoutSession());
		mockUpdateSet.mockReset();
		mockUpdateSet.mockResolvedValue(createWorkoutSession());
		mockDeleteSet.mockImplementation(async ({ onDeleted }) => onDeleted());
		mockPositionsChanging.mockReturnValue(false);
	});

	it("keeps an invalid logging draft editable and does not start rest", async () => {
		const startRestTimer = vi.fn();
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={startRestTimer}
			/>,
		);
		const weight = screen.getByRole("textbox", { name: "Weight (lbs)" });
		await weight.fill("12x");
		await screen.getByRole("button", { name: /log set 1/i }).click();
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Enter a valid weight, including 0.");
		await expect.element(weight).toHaveValue("12x");
		await expect.element(weight).not.toHaveAttribute("readonly");
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("updates reps, weights, and unit selectors before deleting the set", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={2}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("textbox", { name: "Reps" }).fill("10");
		await userEvent.tab();

		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", reps: 10 });

		await screen.getByRole("textbox", { name: "Weight" }).fill("155.5");
		await userEvent.tab();

		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", weight: 155.5 });

		await userEvent.click(screen.getByText("Dropset"));
		expect(mockUpdateSet).toHaveBeenCalledWith({
			id: "set-1",
			type: SetType.DROPSET,
		});

		await userEvent.click(screen.getByText("Seconds"));
		expect(mockUpdateSet).toHaveBeenCalledWith({
			id: "set-1",
			repetitionUnitId: "seconds",
		});

		await userEvent.click(screen.getByText("kg"));
		expect(mockUpdateSet).toHaveBeenCalledWith({
			id: "set-1",
			weightUnitId: "kg",
		});

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		expect(mockDeleteSet).toHaveBeenCalledWith(
			expect.objectContaining({ id: "set-1" }),
		);
	});

	it("logs explicit zero without starting unconfigured rest", async () => {
		const startRestTimer = vi.fn();
		mockUpdateSet.mockResolvedValueOnce(savedWorkout(0));
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 0 })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={startRestTimer}
			/>,
		);
		await screen.getByRole("textbox", { name: "Weight (lbs)" }).fill("0");
		await screen.getByRole("textbox", { name: "Reps" }).fill("0");
		await screen.getByRole("button", { name: /^Log set 1/ }).click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenCalledWith({
				id: "set-1",
				reps: 0,
				weight: 0,
				completed: true,
			}),
		);
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("keeps timed completion explicit and recovers the same draft after a failed save", async () => {
		const firstSave = Promise.withResolvers<ReturnType<typeof savedWorkout>>();
		mockUpdateSet
			.mockReturnValueOnce(firstSave.promise)
			.mockResolvedValueOnce(savedWorkout(75));
		const startRestTimer = vi.fn();
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ repetitionUnit: { id: "seconds", name: "Seconds" } })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={startRestTimer}
			/>,
		);
		const time = screen.getByRole("textbox", { name: "Time (seconds)" });
		const weight = screen.getByRole("textbox", { name: "Weight (lbs)" });
		const complete = screen.getByRole("button", { name: /^Complete set 1/ });
		await time.fill("1.5");
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect.element(time).toHaveAttribute("aria-invalid", "true");
		await complete.click();
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent(
				"Enter time in seconds as a whole number, including 0.",
			);
		expect(mockUpdateSet).not.toHaveBeenCalled();

		await time.fill("0");
		await weight.fill("62,5");
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect.element(screen.getByText("Set timer: 0:00")).toBeVisible();
		expect(mockUpdateSet).not.toHaveBeenCalled();
		await complete.click();
		await expect
			.element(screen.getByRole("button", { name: /^Saving… set 1/ }))
			.toHaveFocus();
		await userEvent.keyboard("{Enter}");
		expect(mockUpdateSet).toHaveBeenCalledTimes(1);
		expect(startRestTimer).not.toHaveBeenCalled();
		firstSave.reject(new Error("Try again"));
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Set wasn’t saved. Try logging it again.");
		await expect.element(weight).toHaveValue("62,5");
		await complete.click();
		await vi.waitFor(() => expect(startRestTimer).toHaveBeenCalledWith(75));
		expect(mockUpdateSet).toHaveBeenLastCalledWith({
			id: "set-1",
			completed: true,
			weight: 62.5,
			reps: 0,
		});
	});

	it.each<["Reps" | "Weight", string]>([
		["Reps", ""],
		["Reps", "-5"],
		["Reps", "12x"],
		["Reps", "1.5"],
		["Weight", ""],
		["Weight", "-5"],
		["Weight", "abc"],
	])(
		"puts the saved %s back and saves nothing when left holding %j",
		async (name, entry) => {
			const screen = await render(
				<WorkoutSetRow
					view={ListView.EditTemplate}
					set={buildSet({ reps: 8, weight: 135 })}
					setNum={1}
					units={mockUnits}
					origin={origin}
					startRestTimer={vi.fn()}
				/>,
			);
			const field = screen.getByRole("textbox", { name });

			await field.fill(entry);
			await userEvent.tab();

			await expect.element(field).toHaveValue(name === "Reps" ? "8" : "135");
			expect(mockUpdateSet).not.toHaveBeenCalled();
		},
	);

	it("saves a weight typed with a decimal comma, and a zero", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("textbox", { name: "Weight" }).fill("62,5");
		await userEvent.tab();
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", weight: 62.5 });

		await screen.getByRole("textbox", { name: "Reps" }).fill("0");
		await userEvent.tab();
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", reps: 0 });
	});

	it.each([
		["Repetitions", "Reps"],
		["repetitions", "Reps"],
		["Reps", "Reps"],
		["Seconds", "Time (seconds)"],
		["Minutes", "Time (minutes)"],
		["Miles", "Reps (Miles)"],
		["Kilometers", "Reps (Kilometers)"],
	])("labels the target of a %s set %s", async (unit, label) => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ repetitionUnit: { id: "unit", name: unit } })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		await expect
			.element(screen.getByRole("textbox", { name: label, exact: true }))
			.toBeVisible();
	});

	it("times a Minutes set in seconds and saves it in minutes", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					reps: 2,
					repetitionUnit: { id: "minutes", name: "Minutes" },
				})}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		const time = screen.getByRole("textbox", { name: "Time (minutes)" });
		const complete = screen.getByRole("button", { name: /^Complete set 1/ });
		await time.fill("1.5");
		await complete.click();
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent(
				"Enter time in minutes as a whole number, including 0.",
			);
		expect(mockUpdateSet).not.toHaveBeenCalled();

		await time.fill("2");
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect.element(screen.getByText("Set timer: 2:00")).toBeVisible();
		await complete.click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenCalledExactlyOnceWith({
				id: "set-1",
				completed: true,
				weight: 135,
				reps: 2,
			}),
		);
	});

	it("resets the set timer when a timed set changes unit", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const row = (unit: string) => (
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					reps: 30,
					repetitionUnit: { id: unit.toLowerCase(), name: unit },
				})}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>
		);
		const screen = await render(row("Seconds"));
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect.element(screen.getByText(/^Set timer:/)).toBeVisible();

		await screen.rerender(row("Minutes"));

		await expect
			.element(screen.getByText(/^Set timer:/))
			.not.toBeInTheDocument();
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect.element(screen.getByText("Set timer: 30:00")).toBeVisible();
	});

	it("shows logged values as read-only and allows unmarking without starting rest", async () => {
		const startRestTimer = vi.fn();
		mockUpdateSet.mockResolvedValueOnce(savedWorkout(75));
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={startRestTimer}
			/>,
		);
		await expect
			.element(screen.getByRole("textbox", { name: "Weight (lbs)" }))
			.toHaveAttribute("readonly");
		await expect
			.element(screen.getByRole("textbox", { name: "Reps" }))
			.toHaveAttribute("readonly");
		const logged = screen.getByRole("button", {
			name: /^Logged: unmark set 1/,
			pressed: true,
		});
		await logged.click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenCalledWith({
				id: "set-1",
				completed: false,
			}),
		);
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("keeps the set logged if unmarking fails", async () => {
		mockUpdateSet.mockRejectedValueOnce(new Error("Offline"));
		const startRestTimer = vi.fn();
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={startRestTimer}
			/>,
		);
		const logged = screen.getByRole("button", {
			name: /^Logged: unmark set 1/,
			pressed: true,
		});
		await logged.click();
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Couldn’t unmark this set. Try again.");
		await expect.element(logged).toHaveFocus();
		await expect
			.element(screen.getByRole("textbox", { name: "Reps" }))
			.toHaveAttribute("readonly");
		expect(startRestTimer).not.toHaveBeenCalled();
	});

	it("uses mobile numeric and decimal inputMode attributes on reps and weight inputs", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("textbox", { name: "Reps" }))
			.toHaveAttribute("inputmode", "numeric");
		await expect
			.element(screen.getByRole("textbox", { name: "Weight (lbs)" }))
			.toHaveAttribute("inputmode", "decimal");
	});

	it("keeps a custom rest draft on Escape and saves only on explicit action", async () => {
		mockUpdateSet.mockResolvedValue(createWorkoutSession());
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 75 })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		const details = screen.getByRole("button", { name: /^Details for set 1/ });
		await details.click();
		const rest = screen.getByRole("textbox", { name: "Rest time" });
		await expect.element(rest).toHaveValue("1:15");
		await rest.fill("2:15");
		await userEvent.keyboard("{Escape}");
		await expect.element(rest).toHaveValue("2:15");
		expect(mockUpdateSet).not.toHaveBeenCalled();
		await screen.getByRole("button", { name: "Cancel edits" }).click();
		await details.click();
		await expect.element(rest).toHaveValue("1:15");
		await screen.getByRole("button", { name: "1:30", exact: true }).click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenLastCalledWith({
				id: "set-1",
				restTime: 90,
			}),
		);
		await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
		await details.click();
		await rest.fill("2:15");
		await screen.getByRole("button", { name: "Save rest" }).click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenLastCalledWith({
				id: "set-1",
				restTime: 135,
			}),
		);
		await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
		await details.click();
		await screen
			.getByRole("button", { name: "Clear rest", exact: true })
			.click();
		await vi.waitFor(() =>
			expect(mockUpdateSet).toHaveBeenLastCalledWith({
				id: "set-1",
				restTime: 0,
			}),
		);
	});

	it("rejects an incomplete rest duration and lets the lifter retry a failed rest update", async () => {
		mockUpdateSet
			.mockRejectedValueOnce(new Error("Offline"))
			.mockResolvedValueOnce(savedWorkout(30));
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 0 })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		const rest = screen.getByRole("textbox", { name: "Rest time" });
		const save = screen.getByRole("button", { name: "Save rest" });
		const dialog = screen.getByRole("dialog", { name: "Set details" });
		await rest.fill(":");
		await save.click();
		await expect
			.element(
				dialog
					.getByRole("status")
					.filter({ hasText: "Enter a rest duration." }),
			)
			.toBeInTheDocument();
		expect(mockUpdateSet).not.toHaveBeenCalled();
		await rest.fill("0:30");
		await save.click();
		await expect
			.element(
				dialog
					.getByRole("status")
					.filter({ hasText: "Couldn’t save the rest duration. Try again." }),
			)
			.toBeInTheDocument();
		await expect.element(rest).toHaveValue("0:30");
		await save.click();
		await expect.element(dialog).not.toBeInTheDocument();
		expect(mockUpdateSet).toHaveBeenLastCalledWith({
			id: "set-1",
			restTime: 30,
		});
	});

	it("shows the saved rest setting without an editor after logging", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 90, completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		await expect
			.element(screen.getByText("Rest after set: 1:30"))
			.toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Rest time" }))
			.not.toBeInTheDocument();
	});

	it("displays and updates per-set RPE/RIR via popover, clears it, and disables it when completed", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: null, completed: false })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		const setRpeButton = screen.getByRole("button", { name: "Set RPE" });
		await expect.element(setRpeButton).toBeInTheDocument();
		await expect.element(setRpeButton).toHaveTextContent("RPE");

		await userEvent.click(setRpeButton);
		await expect.element(screen.getByText("4 RIR")).toBeInTheDocument();
		await expect.element(screen.getByText("0 RIR")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: /8\.5/ }));
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", rpe: 8.5 });

		await screen.getByRole("button", { name: "Close", exact: true }).click();
		await screen.rerender(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: 8, completed: false })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		const rpePill = screen.getByRole("button", { name: "RPE 8" });
		await expect.element(rpePill).toHaveTextContent("RPE 8");

		await userEvent.click(rpePill);
		await userEvent.click(screen.getByRole("button", { name: "Clear RPE" }));
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", rpe: null });

		await screen.getByRole("button", { name: "Close", exact: true }).click();
		await screen.rerender(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: 9, completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		await expect
			.element(screen.getByRole("button", { name: "RPE 9" }))
			.toBeDisabled();
	});

	it("restores a deleted set where it was, even once its row is gone", async () => {
		const deletion = Promise.withResolvers<unknown>();
		mockDeleteSet.mockImplementation(({ onDeleted }) =>
			deletion.promise.then(onDeleted),
		);
		const screen = await render(
			<>
				<WorkoutSetRow
					view={ListView.CurrentSession}
					set={buildSet({ type: SetType.WARMUP, rpe: 7.5, completed: true })}
					setNum={1}
					units={mockUnits}
					origin={origin}
					startRestTimer={vi.fn()}
				/>
				<Toaster />
			</>,
		);
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		await screen.getByRole("button", { name: "Delete set" }).click();
		await screen.rerender(<Toaster />);
		deletion.resolve(createWorkoutSession());

		const notifications = screen.getByRole("region", { name: "Notifications" });
		await expect
			.element(notifications.getByText("Set deleted"))
			.toBeInTheDocument();
		await notifications.getByRole("button", { name: "Undo" }).click();

		expect(mockRestoreSet).toHaveBeenCalledExactlyOnceWith({
			owner: { type: "session", id: "session-1" },
			setGroup: {
				id: "group-1",
				type: "SUPERSET",
				comment: "Slow",
				position: 2,
			},
			set: {
				id: "set-1",
				exerciseId: "exercise-1",
				type: SetType.WARMUP,
				reps: 8,
				repetitionUnitId: "rep",
				weight: 135,
				weightUnitId: "lb",
				restTime: 75,
				rpe: 7.5,
				completed: true,
				position: 1,
			},
		});
	});

	it("doesn't delete while another delete or Undo is still moving sets", async () => {
		mockPositionsChanging.mockReturnValue(true);
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		const remove = screen.getByRole("button", { name: "Delete set" });

		await expect.element(remove).toHaveAttribute("aria-disabled", "true");
		await remove.click({ force: true });

		expect(mockDeleteSet).not.toHaveBeenCalled();
	});

	it("shows error toasts when updating, deleting, or restoring a set fails", async () => {
		mockUpdateSet.mockRejectedValue(new Error("Save failed"));
		mockDeleteSet.mockRejectedValueOnce(new Error("Delete failed"));
		mockRestoreSet.mockRejectedValueOnce(new Error("Restore failed"));

		const screen = await render(
			<>
				<WorkoutSetRow
					view={ListView.EditTemplate}
					set={buildSet()}
					setNum={1}
					units={mockUnits}
					origin={origin}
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
				origin={origin}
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
			.element(screen.getByText("Previous: 185 lbs × 8"))
			.toBeInTheDocument();
	});

	it("renders bodyweight/timed previous set hint in CurrentSession", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ weight: 0 })}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
			.element(screen.getByText("Previous: 45 Seconds"))
			.toBeInTheDocument();
	});

	it("hides previous set hint in EditTemplate", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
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

	it("shows the full exercise name and makes exercise info available under set Details", async () => {
		const onExerciseInfoClick = vi.fn();
		const name = "Incline Bench Press";
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ exercise: { id: "exercise-1", name, imageUrl: null } })}
				round={1}
				exerciseName={name}
				onExerciseInfoClick={onExerciseInfoClick}
				setNum={1}
				units={mockUnits}
				origin={origin}
				startRestTimer={vi.fn()}
			/>,
		);
		await expect
			.element(screen.getByText("Round 1 · Incline Bench Press"))
			.toBeVisible();
		await screen
			.getByRole("button", {
				name: "Details for Round 1 · Incline Bench Press",
			})
			.click();
		await screen
			.getByRole("button", { name: "View Incline Bench Press" })
			.click();
		expect(onExerciseInfoClick).toHaveBeenCalledOnce();
	});
});
