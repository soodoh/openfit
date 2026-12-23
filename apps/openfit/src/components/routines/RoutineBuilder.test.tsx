import "@/styles/globals.css";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { RoutineWithDays } from "@/lib/types";
import { RoutineBuilder } from "./RoutineBuilder";

const hooks = vi.hoisted(() => ({
	updateRoutine: vi.fn(),
	deleteRoutine: vi.fn(),
	createDay: vi.fn(),
	updateDay: vi.fn(),
	deleteDay: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useRoutineDay: (id: string) => ({
		data: { id, setGroups: [] },
	}),
	useUnits: () => ({ data: { repetitionUnits: [], weightUnits: [] } }),
	useUpdateRoutine: () => ({ mutateAsync: hooks.updateRoutine }),
	useDeleteRoutine: () => ({ mutateAsync: hooks.deleteRoutine }),
	useCreateRoutineDay: () => ({ mutateAsync: hooks.createDay }),
	useUpdateRoutineDay: () => ({ mutateAsync: hooks.updateDay }),
	useDeleteRoutineDay: () => ({ mutateAsync: hooks.deleteDay }),
}));

/** Stands in for the day's exercise groups, with one expandable group. */
vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({ sessionOrDayId }: { sessionOrDayId: string }) => {
		const [expanded, setExpanded] = useState(false);
		return (
			<div style={{ height: 2000 }}>
				<button
					type="button"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					{`Group in ${sessionOrDayId}`}
				</button>
			</div>
		);
	},
}));

const day = (id: string, description: string, weekdays: number[]) =>
	({ id, description, weekdays, routineId: "strength" }) as never;

const strength = {
	id: "strength",
	name: "Strength foundations",
	description: "Simple, repeatable strength work.",
	updatedAt: new Date("2026-04-08T12:00:00Z"),
	routineDays: [
		day("upper", "Upper body · Push + pull", [1, 4]),
		day("lower", "Lower body · Squat focus", []),
	],
} as unknown as RoutineWithDays;

async function openBuilder(onClose = vi.fn()) {
	const screen = await render(
		<RoutineBuilder open onClose={onClose} routine={strength} />,
	);
	const builder = screen.getByRole("dialog", {
		name: "Build routine: Strength foundations",
	});
	await expect.element(builder).toBeVisible();
	return { screen, builder, onClose };
}

/** Taps Monday then Tuesday on an unscheduled day, leaving both saves to the test. */
async function makeTwoOverlappingScheduleChanges() {
	const first = Promise.withResolvers<unknown>();
	const second = Promise.withResolvers<unknown>();
	hooks.updateDay
		.mockReturnValueOnce(first.promise)
		.mockReturnValueOnce(second.promise);
	const { builder } = await openBuilder();
	await userEvent.click(
		builder
			.getByRole("navigation", { name: "Workout days" })
			.getByRole("button", { name: /Lower body/ }),
	);
	const monday = builder.getByRole("button", { name: "Monday" });
	const tuesday = builder.getByRole("button", { name: "Tuesday" });
	await userEvent.click(monday);
	await userEvent.click(tuesday);
	return { builder, monday, tuesday, first, second };
}

async function fail(
	save: PromiseWithResolvers<unknown>,
	message: string,
): Promise<void> {
	save.reject(new Error(message));
	await vi.waitFor(() =>
		expect(getToastsSnapshot()).toContainEqual(
			expect.objectContaining({ description: message }),
		),
	);
}

/** Renames the routine to First then Second, leaving both saves to the test. */
async function makeTwoOverlappingRenames() {
	const first = Promise.withResolvers<unknown>();
	const second = Promise.withResolvers<unknown>();
	hooks.updateRoutine
		.mockReturnValueOnce(first.promise)
		.mockReturnValueOnce(second.promise);
	const { screen, builder } = await openBuilder();
	const name = builder.getByRole("textbox", { name: "Routine name" });
	await name.fill("First");
	await userEvent.keyboard("{Enter}");
	await name.fill("Second");
	await userEvent.keyboard("{Enter}");
	return { screen, builder, name, first, second };
}

describe("RoutineBuilder", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		toast.clear();
		hooks.updateRoutine.mockResolvedValue({});
		hooks.updateDay.mockResolvedValue({});
		hooks.deleteDay.mockResolvedValue({ success: true });
		hooks.deleteRoutine.mockResolvedValue({ success: true });
		await page.viewport(1280, 800);
	});

	it("edits one day at a time from the desktop day rail without offering Start", async () => {
		const { builder } = await openBuilder();
		const days = builder.getByRole("navigation", { name: "Workout days" });

		await expect
			.element(builder.getByRole("textbox", { name: "Routine name" }))
			.toHaveValue("Strength foundations");
		await expect
			.element(builder.getByRole("textbox", { name: "Routine description" }))
			.toHaveValue("Simple, repeatable strength work.");
		await expect
			.element(days.getByRole("button", { name: /Upper body.*Mon · Thu/ }))
			.toBeVisible();
		await expect
			.element(builder.getByText("Choose a day to edit."))
			.toBeVisible();
		await expect
			.element(builder.getByRole("button", { name: /^Start/ }))
			.not.toBeInTheDocument();

		const lower = days.getByRole("button", { name: /Lower body.*Unscheduled/ });
		await userEvent.click(lower);

		await expect.element(lower).toHaveAttribute("aria-current", "true");
		await expect
			.element(builder.getByRole("textbox", { name: "Day name" }))
			.toHaveValue("Lower body · Squat focus");
		await expect
			.element(builder.getByRole("button", { name: "Wednesday" }))
			.toHaveAttribute("aria-pressed", "false");
		await expect.element(days).toBeVisible();
		await expect
			.element(builder.getByRole("button", { name: "All days" }))
			.not.toBeInTheDocument();
		await expect
			.element(builder.getByRole("button", { name: /^Start/ }))
			.not.toBeInTheDocument();
	});

	it("keeps each day's scroll position and expanded groups across day switches", async () => {
		const { builder } = await openBuilder();
		const days = builder.getByRole("navigation", { name: "Workout days" });
		await userEvent.click(days.getByRole("button", { name: /Lower body/ }));
		const group = builder.getByRole("button", { name: "Group in lower" });
		await userEvent.click(group);
		const workspace = builder.getByRole("region", {
			name: "Lower body · Squat focus",
		});
		workspace.element().scrollTop = 160;
		console.log(
			"DBG",
			workspace.element().scrollTop,
			workspace.element().scrollHeight,
			workspace.element().clientHeight,
		);

		await userEvent.click(days.getByRole("button", { name: /Upper body/ }));
		await expect
			.element(builder.getByRole("button", { name: "Group in upper" }))
			.toHaveAttribute("aria-expanded", "false");
		await userEvent.click(days.getByRole("button", { name: /Lower body/ }));

		await expect.element(group).toHaveAttribute("aria-expanded", "true");
		expect(workspace.element().scrollTop).toBe(160);
	});

	it("switches a phone between the day list and one day with a persistent All days return", async () => {
		await page.viewport(390, 844);
		const { builder } = await openBuilder();
		const days = builder.getByRole("navigation", { name: "Workout days" });
		const lower = days.getByRole("button", { name: /Lower body/ });

		await userEvent.click(lower);

		const allDays = builder.getByRole("button", { name: "All days" });
		await expect.element(allDays).toHaveFocus();
		await expect.element(days).not.toBeInTheDocument();
		await expect
			.element(builder.getByRole("textbox", { name: "Day name" }))
			.toBeVisible();

		await userEvent.click(allDays);

		await expect.element(days).toBeVisible();
		await expect.element(lower).toHaveFocus();
		await expect
			.element(builder.getByRole("textbox", { name: "Day name" }))
			.not.toBeInTheDocument();
	});

	it("applies names on Enter and blur, the description on Ctrl+Enter, and reverts on Escape without closing", async () => {
		const { builder, onClose } = await openBuilder();
		const name = builder.getByRole("textbox", { name: "Routine name" });

		await name.fill("Strength block");
		await userEvent.keyboard("{Enter}");
		expect(hooks.updateRoutine).toHaveBeenCalledWith({
			id: "strength",
			name: "Strength block",
		});

		await name.fill("Oops");
		await userEvent.keyboard("{Escape}");
		await expect.element(name).toHaveValue("Strength block");
		await expect.element(builder).toBeVisible();
		expect(onClose).not.toHaveBeenCalled();
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(1);

		await name.fill("   ");
		await userEvent.keyboard("{Tab}");
		await expect.element(name).toHaveValue("Strength block");
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(1);

		const description = builder.getByRole("textbox", {
			name: "Routine description",
		});
		await description.fill("Heavy");
		await userEvent.keyboard("{Enter}lifts");
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(1);
		await userEvent.keyboard("{Control>}{Enter}{/Control}");
		expect(hooks.updateRoutine).toHaveBeenLastCalledWith({
			id: "strength",
			description: "Heavy\nlifts",
		});

		await userEvent.click(
			builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ }),
		);
		const dayName = builder.getByRole("textbox", { name: "Day name" });
		await dayName.fill("Leg day");
		await userEvent.keyboard("{Tab}");
		expect(hooks.updateDay).toHaveBeenCalledWith({
			id: "lower",
			description: "Leg day",
		});

		await userEvent.click(builder.getByRole("button", { name: "Wednesday" }));
		expect(hooks.updateDay).toHaveBeenLastCalledWith({
			id: "lower",
			weekdays: [3],
		});
		await expect.element(builder).toBeVisible();
	});

	it("confirms a named day deletion and returns to the day list", async () => {
		const { builder } = await openBuilder();
		await userEvent.click(
			builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ }),
		);
		const remove = builder.getByRole("button", {
			name: "Delete day: Lower body · Squat focus",
		});

		await userEvent.click(remove);
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Lower body · Squat focus?",
		});
		await userEvent.click(confirm.getByRole("button", { name: "Cancel" }));
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(remove).toHaveFocus();
		expect(hooks.deleteDay).not.toHaveBeenCalled();

		await userEvent.click(remove);
		await userEvent.click(confirm.getByRole("button", { name: "Delete day" }));

		expect(hooks.deleteDay).toHaveBeenCalledWith("lower");
		await expect
			.element(builder.getByRole("textbox", { name: "Day name" }))
			.not.toBeInTheDocument();
		await expect
			.element(builder.getByRole("button", { name: "Add day" }))
			.toHaveFocus();
	});

	it("confirms a named routine deletion and closes the builder", async () => {
		const { builder, onClose } = await openBuilder();

		await userEvent.click(
			builder.getByRole("button", {
				name: "Delete routine: Strength foundations",
			}),
		);
		const confirm = page.getByRole("alertdialog", {
			name: "Delete Strength foundations?",
		});
		await expect
			.element(confirm)
			.toHaveAccessibleDescription(
				"This removes 2 workout days and their exercises. Logged workouts stay in Logs.",
			);
		await userEvent.click(
			confirm.getByRole("button", { name: "Delete routine" }),
		);

		expect(hooks.deleteRoutine).toHaveBeenCalledWith("strength");
		await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
	});

	it("adds a day from the day list and opens it once the routine lists it", async () => {
		hooks.createDay.mockResolvedValue({ id: "conditioning" });
		const { screen, builder } = await openBuilder();

		await userEvent.click(builder.getByRole("button", { name: "Add day" }));
		const form = page.getByRole("dialog", { name: "Add Workout Day" });
		await form.getByRole("textbox", { name: "Day Name" }).fill("Conditioning");
		await userEvent.click(form.getByRole("button", { name: "Add Day" }));
		expect(hooks.createDay).toHaveBeenCalledWith({
			routineId: "strength",
			description: "Conditioning",
			weekdays: [],
		});
		await expect.element(form).not.toBeInTheDocument();

		await screen.rerender(
			<RoutineBuilder
				open
				onClose={vi.fn()}
				routine={{
					...strength,
					routineDays: [
						...strength.routineDays,
						day("conditioning", "Conditioning", []),
					],
				}}
			/>,
		);

		const added = builder
			.getByRole("navigation", { name: "Workout days" })
			.getByRole("button", { name: /Conditioning/ });
		await expect.element(added).toHaveAttribute("aria-current", "true");
		await expect.element(added).toHaveFocus();
		await expect
			.element(builder.getByRole("textbox", { name: "Day name" }))
			.toHaveValue("Conditioning");
	});

	it("shows refreshed names unless the field has an uncommitted edit", async () => {
		const { screen, builder } = await openBuilder();
		// The builder is renamed with the routine, so hold on to the fields themselves.
		const name = builder
			.getByRole("textbox", { name: "Routine name" })
			.element();
		const description = builder
			.getByRole("textbox", { name: "Routine description" })
			.element();
		await userEvent.fill(description, "Still typing");

		await screen.rerender(
			<RoutineBuilder
				open
				onClose={vi.fn()}
				routine={{
					...strength,
					name: "Strength block",
					description: "Renamed elsewhere",
				}}
			/>,
		);

		await expect.element(name).toHaveValue("Strength block");
		await expect.element(description).toHaveValue("Still typing");
	});

	it("keeps a rejected rename in the field and reports the failure", async () => {
		hooks.updateRoutine.mockRejectedValue(new Error("Server unavailable"));
		hooks.updateDay.mockRejectedValue(new Error("Server unavailable"));
		const { builder } = await openBuilder();
		const name = builder.getByRole("textbox", { name: "Routine name" });

		await name.fill("Strength block");
		await userEvent.keyboard("{Enter}");

		await vi.waitFor(() =>
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Couldn't update routine name",
					description: "Server unavailable",
				}),
			]),
		);
		await expect.element(name).toHaveValue("Strength block");

		await userEvent.click(
			builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Upper body/ }),
		);
		const monday = builder.getByRole("button", { name: "Monday" });
		await userEvent.click(monday);
		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
		await vi.waitFor(() =>
			expect(getToastsSnapshot()).toContainEqual(
				expect.objectContaining({ title: "Couldn't update the schedule" }),
			),
		);
	});

	it("shows the saved schedule after two overlapping changes both fail", async () => {
		const { monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		await fail(first, "First failed");
		await fail(second, "Second failed");

		await expect.element(monday).toHaveAttribute("aria-pressed", "false");
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "false");
	});

	it("restores an earlier saved change when a later one fails before the routine refreshes", async () => {
		const { monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		first.resolve({});
		await fail(second, "Second failed");

		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "false");
	});

	it("restores an earlier change that saves after a later one has failed", async () => {
		const { builder, monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		await fail(second, "Second failed");

		// The failed Tuesday must not be resent by the next tap.
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "false");
		await expect.element(monday).toHaveAttribute("aria-pressed", "true");

		first.resolve({});

		await expect
			.element(builder.getByText("Schedule updated."))
			.toBeInTheDocument();
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "false");
		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps a later saved change while an earlier one is still pending and then fails", async () => {
		const { builder, monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		second.resolve({});
		await expect
			.element(builder.getByText("Schedule updated."))
			.toBeInTheDocument();
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "true");

		await fail(first, "First failed");

		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps a later saved change when an earlier one fails", async () => {
		const { builder, monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		await fail(first, "First failed");
		second.resolve({});

		await expect
			.element(builder.getByText("Schedule updated."))
			.toBeInTheDocument();
		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps a later saved change when an earlier one is confirmed after it", async () => {
		const { builder, monday, tuesday, first, second } =
			await makeTwoOverlappingScheduleChanges();

		second.resolve({});
		await expect
			.element(builder.getByText("Schedule updated."))
			.toBeInTheDocument();
		first.resolve({});
		// The next change builds on what is shown, so it must not drop Tuesday.
		await userEvent.click(builder.getByRole("button", { name: "Wednesday" }));

		expect(hooks.updateDay).toHaveBeenLastCalledWith({
			id: "lower",
			weekdays: [1, 2, 3],
		});
		await expect.element(monday).toHaveAttribute("aria-pressed", "true");
		await expect.element(tuesday).toHaveAttribute("aria-pressed", "true");
	});

	it("reverts to the saved name after two overlapping renames both fail", async () => {
		const { name, first, second } = await makeTwoOverlappingRenames();

		await fail(first, "First failed");
		await fail(second, "Second failed");

		await expect.element(name).toHaveValue("Second");
		await userEvent.keyboard("{Escape}");
		await expect.element(name).toHaveValue("Strength foundations");
		await userEvent.keyboard("{Tab}");
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(2);
	});

	it("reverts to an earlier saved name when a later rename fails before the routine refreshes", async () => {
		const { builder, name, first, second } = await makeTwoOverlappingRenames();

		first.resolve({});
		await expect
			.element(builder.getByText("Routine name updated."))
			.toBeInTheDocument();
		await fail(second, "Second failed");

		await userEvent.keyboard("{Escape}");
		await expect.element(name).toHaveValue("First");
	});

	it("keeps a later saved name when an earlier rename is confirmed after it", async () => {
		const { builder, name, first, second } = await makeTwoOverlappingRenames();

		second.resolve({});
		await expect
			.element(builder.getByText("Routine name updated."))
			.toBeInTheDocument();
		first.resolve({});
		await name.fill("Third");
		await userEvent.keyboard("{Escape}");

		await expect.element(name).toHaveValue("Second");
	});

	it("keeps a later saved name while an earlier rename is still pending and then fails", async () => {
		const { builder, name, first, second } = await makeTwoOverlappingRenames();

		second.resolve({});
		await expect
			.element(builder.getByText("Routine name updated."))
			.toBeInTheDocument();
		// Nothing older can still replace the saved name, so an edit reverts to it.
		await name.fill("Third");
		await userEvent.keyboard("{Escape}");
		await expect.element(name).toHaveValue("Second");

		await fail(first, "First failed");
		await userEvent.keyboard("{Tab}");

		await expect.element(name).toHaveValue("Second");
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(2);
	});

	it("keeps the typed name when the routine refreshes while it is still being saved", async () => {
		const { screen, builder, first, second } =
			await makeTwoOverlappingRenames();
		// The builder is renamed with the routine, so hold on to the field itself.
		const name = builder
			.getByRole("textbox", { name: "Routine name" })
			.element();

		// The first rename saves and the routine refreshes before the second settles.
		first.resolve({});
		await expect
			.element(builder.getByText("Routine name updated."))
			.toBeInTheDocument();
		await screen.rerender(
			<RoutineBuilder
				open
				onClose={vi.fn()}
				routine={{ ...strength, name: "First" }}
			/>,
		);
		await expect.element(name).toHaveValue("Second");
		await fail(second, "Second failed");

		await expect.element(name).toHaveValue("Second");
		await userEvent.keyboard("{Escape}");
		await expect.element(name).toHaveValue("First");
	});

	it("keeps a rename back to the saved name when the routine refreshes mid-save", async () => {
		const first = Promise.withResolvers<unknown>();
		const second = Promise.withResolvers<unknown>();
		hooks.updateRoutine
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(second.promise);
		const { screen, builder } = await openBuilder();
		const name = builder
			.getByRole("textbox", { name: "Routine name" })
			.element() as HTMLInputElement;
		await userEvent.fill(name, "First");
		await userEvent.keyboard("{Enter}");
		await userEvent.fill(name, strength.name);
		await userEvent.keyboard("{Enter}");

		// The routine refreshes with the first rename before either response arrives.
		await screen.rerender(
			<RoutineBuilder
				open
				onClose={vi.fn()}
				routine={{ ...strength, name: "First" }}
			/>,
		);
		first.resolve({});
		second.resolve({});
		// The dialog is renamed by now, so look the announcement up on the page.
		await expect
			.element(page.getByText("Routine name updated."))
			.toBeInTheDocument();
		await screen.rerender(
			<RoutineBuilder open onClose={vi.fn()} routine={strength} />,
		);

		await expect.element(name).toHaveValue(strength.name);
		await userEvent.keyboard("{Tab}");
		expect(hooks.updateRoutine).toHaveBeenCalledTimes(2);
	});

	it("closes on Escape when no field has an uncommitted edit", async () => {
		const { builder, onClose } = await openBuilder();
		await userEvent.click(
			builder.getByRole("textbox", { name: "Routine name" }),
		);

		await userEvent.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
