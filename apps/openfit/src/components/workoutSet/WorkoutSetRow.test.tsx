import "@/styles/globals.css";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toaster } from "@/components/ui/Toaster";
import type { SetOrigin } from "@/hooks/mutations/use-set-mutations";
import { toast } from "@/lib/toast";
import type { Units, WorkoutSession, WorkoutSet } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import {
	REPETITION_UNIT,
	REPETITION_UNITS,
	WEIGHT_UNIT,
	WEIGHT_UNITS,
} from "@/lib/units";
import {
	createWorkoutSession,
	createWorkoutSet,
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { WorkoutSetRow } from "./WorkoutSetRow";

const mockUpdateSet = vi.fn();
const mockDeleteSet = vi.fn();
const mockPositionsChanging = vi.fn();
/** Layout tests close the mocked menus, whose items would take up room. */
const menuMock = vi.hoisted(() => ({ inline: true }));

vi.mock("@dnd-kit/sortable", () => ({
	useSortable: () => ({
		attributes: {},
		listeners: {},
		setNodeRef: vi.fn(),
		setActivatorNodeRef: vi.fn(),
		transform: null,
		transition: undefined,
	}),
}));

vi.mock("@dnd-kit/utilities", () => ({
	CSS: {
		Transform: {
			toString: () => "",
		},
		Translate: {
			toString: () => "",
		},
	},
}));

vi.mock("@/hooks", () => ({
	useRestoreSet: () => ({
		mutateAsync: vi.fn(),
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
	DropdownMenuContent: ({ children }: { children: ReactNode }) =>
		menuMock.inline ? <div>{children}</div> : null,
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
	afterEach(async () => {
		vi.useRealTimers();
		await page.viewport(414, 896);
	});

	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockUpdateSet.mockReset();
		mockUpdateSet.mockResolvedValue(createWorkoutSession());
		mockDeleteSet.mockImplementation(async ({ onDeleted }) => onDeleted());
		mockPositionsChanging.mockReturnValue(false);
	});

	it("keeps an invalid logging draft editable and says what is wrong", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
	});

	it("updates reps, weight, type, units and rest time before deleting the set", async () => {
		// The mocked menus list their items in the row, which needs the room.
		await page.viewport(1024, 896);
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={2}
				units={mockUnits}
				origin={origin}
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

		await screen.getByRole("button", { name: "Rest time 1:15" }).click();
		await screen.getByRole("button", { name: "2:00", exact: true }).click();
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", restTime: 120 });

		await userEvent.click(screen.getByRole("button", { name: "Delete set" }));
		expect(mockDeleteSet).toHaveBeenCalledWith(
			expect.objectContaining({ id: "set-1" }),
		);
	});

	it("keeps timed completion explicit and recovers the same draft after a failed save", async () => {
		const firstSave = Promise.withResolvers<WorkoutSession>();
		mockUpdateSet.mockReturnValueOnce(firstSave.promise);
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ repetitionUnit: { id: "seconds", name: "Seconds" } })}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
		firstSave.reject(new Error("Try again"));
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Set wasn’t saved. Try logging it again.");
		await expect.element(weight).toHaveValue("62,5");
		await complete.click();
		await vi.waitFor(() => expect(mockUpdateSet).toHaveBeenCalledTimes(2));
		expect(mockUpdateSet).toHaveBeenLastCalledWith({
			id: "set-1",
			completed: true,
			weight: 62.5,
			reps: 0,
		});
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

	it("refuses a time too long for the set timer", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ repetitionUnit: { id: "minutes", name: "Minutes" } })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>,
		);
		const time = screen.getByRole("textbox", { name: "Time (minutes)" });
		await time.fill("1000000000000");
		await screen.getByRole("button", { name: "Start set timer" }).click();

		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent(
				"That time is too long for the set timer. Enter a shorter time.",
			);
		await expect.element(time).toHaveAttribute("aria-invalid", "true");
		await expect.element(screen.getByText(/NaN/)).not.toBeInTheDocument();
		await expect
			.element(screen.getByText(/^Set timer:/))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Start set timer" }))
			.toBeVisible();
	});

	it("still counts down a very long Seconds time", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ repetitionUnit: { id: "seconds", name: "Seconds" } })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>,
		);
		await screen
			.getByRole("textbox", { name: "Time (seconds)" })
			.fill("1000000000000");
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await expect
			.element(screen.getByText("Set timer: 16666666666:40"))
			.toBeVisible();
		await vi.advanceTimersByTimeAsync(5000);
		await expect
			.element(screen.getByText("Set timer: 16666666666:35"))
			.toBeVisible();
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

	it("keeps the set logged if unmarking fails", async () => {
		mockUpdateSet.mockRejectedValueOnce(new Error("Offline"));
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
	});

	it("uses mobile numeric and decimal inputMode attributes on reps and weight inputs", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
		mockUpdateSet.mockRejectedValueOnce(new Error("Offline"));
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 0 })}
				setNum={1}
				units={mockUnits}
				origin={origin}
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

	it("shows every field of a logged set as read-only until it is unlogged", async () => {
		const row = (completed: boolean) => (
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ restTime: 90, rpe: 9, completed })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>
		);
		const screen = await render(row(true));
		const weight = screen.getByRole("textbox", { name: "Weight (lbs)" });
		const reps = screen.getByRole("textbox", { name: "Reps" });
		const rest = screen.getByRole("textbox", { name: "Rest time" });
		const menus = ["1", "Reps", "lbs", "RPE 9"].map((name) =>
			screen
				.getByRole("dialog")
				.getByRole("button", { name, exact: true })
				// The menu mock also shows each menu's items as buttons.
				.first(),
		);
		await expect.element(weight).toHaveAttribute("readonly");
		await expect.element(reps).toHaveAttribute("readonly");
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		for (const menu of menus) await expect.element(menu).toBeDisabled();
		await expect
			.element(screen.getByText("Rest after set: 1:30"))
			.toBeVisible();
		await expect.element(rest).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Delete set" }))
			.toBeEnabled();

		await screen.rerender(row(false));

		for (const menu of menus) await expect.element(menu).toBeEnabled();
		await expect.element(rest).toBeVisible();
		await screen.getByRole("button", { name: "Close", exact: true }).click();
		await expect.element(weight).not.toHaveAttribute("readonly");
		await expect.element(reps).not.toHaveAttribute("readonly");
	});

	it("closes the open RPE choices when the set is logged elsewhere", async () => {
		const row = (completed: boolean) => (
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ completed })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>
		);
		const screen = await render(row(false));
		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		await screen.getByRole("button", { name: "Set RPE" }).click();
		await expect.element(screen.getByText("4 RIR")).toBeVisible();

		await screen.rerender(row(true));

		await expect.element(screen.getByText("4 RIR")).not.toBeInTheDocument();
	});

	it("keeps every field of a logged set editable in a finished session", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.ViewSession}
				set={buildSet({ rpe: 9, completed: true })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>,
		);
		for (const name of ["Reps", "Weight"]) {
			await expect.element(screen.getByRole("textbox", { name })).toBeEnabled();
		}
		for (const name of ["1", "Reps", "lbs", "Rest time 1:15", "RPE 9"]) {
			await expect
				.element(screen.getByRole("button", { name, exact: true }).first())
				.toBeEnabled();
		}
	});

	it("puts a field's saved value back when saving it fails", async () => {
		mockUpdateSet.mockRejectedValueOnce(new Error("Save failed"));
		const screen = await render(
			<>
				<WorkoutSetRow
					view={ListView.EditTemplate}
					set={buildSet()}
					setNum={1}
					units={mockUnits}
					origin={origin}
				/>
				<Toaster />
			</>,
		);
		const reps = screen.getByRole("textbox", { name: "Reps" });

		await reps.fill("12");
		await userEvent.tab();

		await expect.element(screen.getByText("Failed to save set")).toBeVisible();
		await expect.element(reps).toHaveValue("8");
	});

	it("names the current unit when a rejected time's unit changes", async () => {
		const row = (unit: string) => (
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({
					repetitionUnit: { id: unit.toLowerCase(), name: unit },
				})}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>
		);
		const screen = await render(row("Minutes"));
		await screen.getByRole("textbox", { name: "Time (minutes)" }).fill("1.5");
		await screen.getByRole("button", { name: /^Complete set 1/ }).click();

		await screen.rerender(row("Seconds"));

		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent(
				"Enter time in seconds as a whole number, including 0.",
			);
	});

	it("displays and updates per-set RPE/RIR via popover, and clears it", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet({ rpe: null, completed: false })}
				setNum={1}
				units={mockUnits}
				origin={origin}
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
			/>,
		);

		await screen.getByRole("button", { name: /^Details for set 1/ }).click();
		const rpePill = screen.getByRole("button", { name: "RPE 8" });
		await expect.element(rpePill).toHaveTextContent("RPE 8");

		await userEvent.click(rpePill);
		await userEvent.click(screen.getByRole("button", { name: "Clear RPE" }));
		expect(mockUpdateSet).toHaveBeenCalledWith({ id: "set-1", rpe: null });
	});

	it.each([
		{ loadType: "external", shown: "60", label: "Weight (lbs)" },
		{ loadType: "assisted", shown: "0", label: "Assistance (lbs)" },
	] as const)(
		"shows $shown in the weight field after a typed 60 moves to an $loadType exercise",
		async ({ loadType, shown, label }) => {
			const row = (exercise: WorkoutSetOverrides["exercise"]) => (
				<WorkoutSetRow
					view={ListView.CurrentSession}
					set={buildSet({ weight: 0, exercise })}
					setNum={1}
					units={mockUnits}
					origin={origin}
				/>
			);
			const screen = await render(row({ id: "old", loadType: "external" }));
			const weight = screen.getByRole("textbox", { name: "Weight (lbs)" });
			const reps = screen.getByRole("textbox", { name: "Reps" });
			await weight.fill("60");
			await reps.fill("12");

			await screen.rerender(row({ id: "new", loadType }));

			await expect
				.element(screen.getByRole("textbox", { name: label }))
				.toHaveValue(shown);
			await expect.element(reps).toHaveValue("12");
		},
	);

	const loadTypeLabels = [
		{ loadType: "external", label: "Weight" },
		{ loadType: "assisted", label: "Assistance" },
		{ loadType: "bodyweight", label: "Added weight" },
	] as const;

	it.each(loadTypeLabels)(
		"labels an $loadType exercise's weight $label in an active workout",
		async ({ loadType, label }) => {
			const screen = await render(
				<WorkoutSetRow
					view={ListView.CurrentSession}
					set={buildSet({ exercise: { loadType } })}
					setNum={1}
					units={mockUnits}
					origin={origin}
				/>,
			);

			await expect
				.element(screen.getByRole("textbox", { name: `${label} (lbs)` }))
				.toBeVisible();
			await expect.element(screen.getByText(`${label} (lbs)`)).toBeVisible();
		},
	);

	describe.each([
		{ place: "a finished workout", view: ListView.ViewSession },
		{ place: "a routine day", view: ListView.EditTemplate },
	])("in $place", ({ view }) => {
		const row = (exercise: WorkoutSetOverrides["exercise"], id = "set-1") => (
			<WorkoutSetRow
				view={view}
				set={buildSet({ id, exercise })}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>
		);

		it.each(loadTypeLabels.filter(({ loadType }) => loadType !== "external"))(
			"shows $label over an $loadType exercise's weight",
			async ({ loadType, label }) => {
				const screen = await render(row({ loadType }));

				await expect
					.element(screen.getByRole("textbox", { name: label }))
					.toBeVisible();
				await expect.element(screen.getByText(label)).toBeVisible();
			},
		);

		it.each([
			{ exercise: { loadType: "external" as const }, of: "an external" },
			{ exercise: null, of: "a hidden" },
		])(
			"names $of exercise's weight Weight, without a caption",
			async ({ exercise }) => {
				const screen = await render(row(exercise));

				await expect
					.element(screen.getByRole("textbox", { name: "Weight" }))
					.toBeVisible();
				expect(screen.getByText("Weight").query()).toBeNull();
			},
		);

		it("labels each superset row by its own exercise's load type", async () => {
			const screen = await render(
				<>
					{row({ id: "assisted", loadType: "assisted" }, "set-1")}
					{row({ id: "bodyweight", loadType: "bodyweight" }, "set-2")}
					{row({ id: "external", loadType: "external" }, "set-3")}
				</>,
			);

			const labels = screen
				.getByRole("textbox", { name: /Weight|weight|Assistance/ })
				.elements()
				.map(
					(input) =>
						input.getAttribute("aria-label") ??
						(input as HTMLInputElement).labels?.[0]?.textContent,
				);
			expect(labels).toEqual(["Assistance", "Added weight", "Weight"]);
		});
	});

	it.each([
		{ loadType: "bodyweight", hint: "Previous: +25 lbs × 8" },
		{ loadType: "assisted", hint: "Previous: 25 lbs assist × 8" },
	] as const)(
		"words the previous set of an $loadType exercise",
		async ({ loadType, hint }) => {
			const screen = await render(
				<WorkoutSetRow
					view={ListView.CurrentSession}
					set={buildSet({ exercise: { loadType } })}
					setNum={1}
					units={mockUnits}
					origin={origin}
					previousSet={{
						order: 0,
						type: "NORMAL",
						reps: 8,
						weight: 25,
						weightUnit: "lbs",
						repetitionUnit: "Reps",
					}}
				/>,
			);

			await expect.element(screen.getByText(hint)).toBeInTheDocument();
		},
	);

	it("saves an entry left by pressing Delete set before the delete, so Undo has it", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>,
		);

		await screen.getByRole("textbox", { name: "Reps" }).fill("10");
		await screen.getByRole("button", { name: "Delete set" }).click();

		expect(mockUpdateSet).toHaveBeenCalledExactlyOnceWith({
			id: "set-1",
			reps: 10,
		});
		expect(mockDeleteSet).toHaveBeenCalledOnce();
		expect(mockUpdateSet.mock.invocationCallOrder[0]).toBeLessThan(
			mockDeleteSet.mock.invocationCallOrder[0],
		);
	});

	it("shows Delete set as unavailable while another delete or Undo is still moving sets", async () => {
		mockPositionsChanging.mockReturnValue(true);
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
			/>,
		);
		const remove = screen.getByRole("button", { name: "Delete set" });

		await expect.element(remove).toHaveAttribute("aria-disabled", "true");
	});

	it("renders weighted previous set hint in CurrentSession", async () => {
		const screen = await render(
			<WorkoutSetRow
				view={ListView.CurrentSession}
				set={buildSet()}
				setNum={1}
				units={mockUnits}
				origin={origin}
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

	describe("on a narrow screen", () => {
		const controlName = (control: Element) =>
			control.getAttribute("aria-label") ?? control.textContent;

		beforeEach(() => {
			menuMock.inline = false;
		});

		afterEach(() => {
			menuMock.inline = true;
		});

		// Each with the padding and borders it puts around the row.
		const routineDay = {
			place: "a routine day",
			view: ListView.EditTemplate,
			gutter: 18,
		};
		const workoutDialog = {
			place: "a finished workout's dialog",
			view: ListView.ViewSession,
			gutter: 26,
		};

		/**
		 * The room beside a routine day's row once the builder shows the day list
		 * too: the dialog's margins and border, the list's share of it, the day's
		 * padding and the set list's border.
		 */
		const twoPaneGutter = (width: number) => {
			const dialog = Math.min(width - 32, 1024) - 2;
			const dayList = Math.max(208, dialog / 3.5);
			return (width - (dialog - dayList - 48 - 2)) / 2;
		};

		/** No two controls overlap, all of each unit shows and nothing scrolls. */
		const expectRoomForEveryControl = (
			screen: Awaited<ReturnType<typeof render>>,
			{ width, unitNames }: { width: number; unitNames: string[] },
		) => {
			const controls = screen
				.getByRole("button")
				.elements()
				.concat(screen.getByRole("textbox").elements());
			const overlaps = controls.flatMap((control, index) =>
				controls.slice(index + 1).flatMap((other) => {
					const a = control.getBoundingClientRect();
					const b = other.getBoundingClientRect();
					return a.left < b.right &&
						b.left < a.right &&
						a.top < b.bottom &&
						b.top < a.bottom
						? [[control, other].map(controlName).join(" / ")]
						: [];
				}),
			);

			expect(overlaps).toEqual([]);
			// A unit can spill out of its column above or below Delete set, which the
			// overlap check above misses.
			const deleteLeft = screen
				.getByRole("button", { name: "Delete set" })
				.element()
				.getBoundingClientRect().left;
			for (const name of unitNames) {
				const unit = screen
					.getByRole("button", { name, exact: true })
					.element();
				expect(unit.scrollWidth).toBeLessThanOrEqual(unit.clientWidth);
				// A unit can spill out of its column onto the next column's caption,
				// which isn't a control.
				expect(unit.getBoundingClientRect().right).toBeLessThanOrEqual(
					(unit.parentElement as Element).getBoundingClientRect().right,
				);
				expect(unit.getBoundingClientRect().right).toBeLessThanOrEqual(
					deleteLeft,
				);
			}
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
		};

		// The gutter is the room a page or dialog takes on each side of the row.
		it.each(
			[
				{ width: 320, gutter: 0 },
				{ width: 320, gutter: 16 },
				{ width: 320, gutter: workoutDialog.gutter },
				{ width: 375, gutter: 16 },
				{ width: 390, gutter: 16 },
				// A routine day beside the day list.
				{ width: 768, gutter: twoPaneGutter(768) },
			].flatMap((size) =>
				[
					{ loadType: "external" as const, restTime: 75, rpe: 8.5 },
					{ loadType: "external" as const, restTime: 0, rpe: null },
					{ loadType: "bodyweight" as const, restTime: 75, rpe: null },
					{ loadType: "assisted" as const, restTime: 0, rpe: 8.5 },
				].map((set) => ({ ...size, ...set })),
			),
		)(
			"shows all of Body Weight at $width px (gutter $gutter) for a set with load type $loadType resting $restTime s with RPE $rpe",
			async ({ width, gutter, loadType, restTime, rpe }) => {
				await page.viewport(width, 800);
				const screen = await render(
					<div style={{ paddingInline: gutter }}>
						<WorkoutSetRow
							view={ListView.ViewSession}
							set={buildSet({
								restTime,
								rpe,
								exercise: { loadType },
								weightUnit: { id: "bw", name: "Body Weight" },
							})}
							setNum={1}
							units={mockUnits}
							origin={origin}
						/>
					</div>,
				);
				expectRoomForEveryControl(screen, {
					width,
					unitNames: [WEIGHT_UNIT.bodyWeight],
				});
			},
		);

		it.each(
			[320, 375, 390].flatMap((width) =>
				[routineDay, workoutDialog].flatMap((place) =>
					REPETITION_UNITS.flatMap((repUnit) =>
						WEIGHT_UNITS.flatMap((weightUnit) =>
							[
								{ restTime: 75, rpe: 8.5 },
								{ restTime: 0, rpe: null },
							].map((set) => ({
								...place,
								...set,
								width,
								repUnit,
								weightUnit,
							})),
						),
					),
				),
			),
		)(
			"shows all of $repUnit with $weightUnit in $place at $width px resting $restTime s with RPE $rpe",
			async ({ view, width, gutter, repUnit, weightUnit, restTime, rpe }) => {
				await page.viewport(width, 800);
				const screen = await render(
					<div style={{ paddingInline: gutter }}>
						<WorkoutSetRow
							view={view}
							set={buildSet({
								restTime,
								rpe,
								repetitionUnit: { id: "reps-unit", name: repUnit },
								weightUnit: { id: "weight-unit", name: weightUnit },
							})}
							setNum={1}
							units={mockUnits}
							origin={origin}
						/>
					</div>,
				);

				expectRoomForEveryControl(screen, {
					width,
					unitNames: [repUnit, weightUnit],
				});
			},
		);

		// Wide enough for both columns side by side, unless the reps column also
		// asks for room.
		it.each(
			[
				{ ...routineDay, width: 440 },
				{ ...workoutDialog, width: 448 },
			].flatMap((size) =>
				["Seconds", "Repetitions"].map((repUnit) => ({ ...size, repUnit })),
			),
		)(
			"keeps the $repUnit unit clear of a Body Weight column in $place at $width px",
			async ({ view, width, gutter, repUnit }) => {
				await page.viewport(width, 800);
				const screen = await render(
					<div style={{ paddingInline: gutter }}>
						<WorkoutSetRow
							view={view}
							set={buildSet({
								rpe: null,
								repetitionUnit: { id: "unit", name: repUnit },
								weightUnit: { id: "bw", name: "Body Weight" },
							})}
							setNum={1}
							units={mockUnits}
							origin={origin}
						/>
					</div>,
				);

				expectRoomForEveryControl(screen, {
					width,
					unitNames: [WEIGHT_UNIT.bodyWeight, repUnit],
				});
			},
		);

		describe.each(["fine", "coarse"])("with a %s pointer", (pointer) => {
			const emulateTouch = (enabled: boolean) =>
				cdp().send("Emulation.setTouchEmulationEnabled", { enabled });

			beforeEach(async () => {
				await emulateTouch(pointer === "coarse");
			});

			afterEach(async () => {
				await emulateTouch(false);
			});

			it.each(
				[768, 780, 800, 840, 885, 930].flatMap((width) =>
					[REPETITION_UNIT.repetitions, REPETITION_UNIT.seconds].flatMap(
						(repUnit) =>
							WEIGHT_UNITS.flatMap((weightUnit) =>
								[
									{ restTime: 75, rpe: 8.5 },
									{ restTime: 0, rpe: null },
								].map((set) => ({ ...set, width, repUnit, weightUnit })),
							),
					),
				),
			)(
				"shows all of $repUnit with $weightUnit in a routine day beside the day list at $width px resting $restTime s with RPE $rpe",
				async ({ width, repUnit, weightUnit, restTime, rpe }) => {
					expect(matchMedia("(any-pointer: coarse)").matches).toBe(
						pointer === "coarse",
					);
					await page.viewport(width, 800);
					const screen = await render(
						<div style={{ paddingInline: twoPaneGutter(width) }}>
							<WorkoutSetRow
								view={ListView.EditTemplate}
								set={buildSet({
									restTime,
									rpe,
									// About the longest values a set commonly holds.
									reps: 120,
									weight: 102.5,
									// A captioned weight column lines up differently.
									exercise: {
										loadType:
											weightUnit === WEIGHT_UNIT.bodyWeight
												? "bodyweight"
												: "external",
									},
									repetitionUnit: { id: "reps-unit", name: repUnit },
									weightUnit: { id: "weight-unit", name: weightUnit },
								})}
								setNum={1}
								units={mockUnits}
								origin={origin}
								// A routine day's rows lead with the reorder grip.
								placement={{
									label: "set 2 in Bench Press",
									positions: [
										{ id: "set-0", label: "Set 1" },
										{ id: "set-1", label: "Set 2" },
									],
									index: 1,
									moveTo: vi.fn(),
								}}
							/>
						</div>,
					);
					await document.fonts.ready;

					expectRoomForEveryControl(screen, {
						width,
						unitNames: [repUnit, weightUnit],
					});
					// Rest time and RPE move to a second line together, or not at all.
					const top = (name: RegExp) =>
						screen
							.getByRole("button", { name })
							.element()
							.getBoundingClientRect().top;
					expect(top(/rest time/i)).toBe(top(/RPE/));
					// Neither value is cut off in a column squeezed to fit its unit.
					for (const input of screen.getByRole("textbox").elements()) {
						expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
					}
				},
			);
		});
	});

	it("names a retired unit that the set uses but offers no retired ones", async () => {
		// The mocked menus list their items in the row, which needs the room.
		await page.viewport(1024, 896);
		const screen = await render(
			<WorkoutSetRow
				view={ListView.EditTemplate}
				set={buildSet({
					repetitionUnit: { id: "laps", name: "Laps" },
					weightUnit: { id: "stone", name: "st" },
				})}
				setNum={1}
				units={{
					repetitionUnits: [
						...mockUnits.repetitionUnits,
						{ id: "laps", name: "Laps", retired: true },
					],
					weightUnits: [
						...mockUnits.weightUnits,
						{ id: "stone", name: "st", retired: true },
					],
				}}
				origin={origin}
			/>,
		);

		for (const [retired, offered] of [
			["Laps", "Reps"],
			["st", "kg"],
		]) {
			await expect
				.element(screen.getByRole("button", { name: offered, exact: true }))
				.toBeVisible();
			// Only the menu's trigger, which names the set's unit.
			expect(
				screen.getByRole("button", { name: retired, exact: true }).elements(),
			).toHaveLength(1);
		}
	});
});
