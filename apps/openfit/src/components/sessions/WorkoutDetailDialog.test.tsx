import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { WorkoutSessionWithData } from "@/lib/types";
import { WorkoutDetailDialog } from "./WorkoutDetailDialog";

const hooks = vi.hoisted(() => ({
	useSession: vi.fn(),
	updateSession: vi.fn(),
	deleteSession: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useSession: (id: string | undefined) => hooks.useSession(id),
	useUpdateSession: () => ({ mutateAsync: hooks.updateSession }),
	useDeleteSession: () => ({ mutateAsync: hooks.deleteSession }),
}));

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({
		view,
		setGroups,
	}: {
		view: string;
		setGroups: unknown[];
	}) => (
		<p>
			{view}: {setGroups.length} exercises listed
		</p>
	),
}));

vi.mock("@/hooks/use-workout-rest", () => ({
	useWorkoutRest: () => ({ start: vi.fn() }),
}));

vi.mock("./RestTimer", () => ({
	RestTimer: () => <p>Rest timer</p>,
}));

const workout = (
	overrides: Partial<WorkoutSessionWithData> = {},
): WorkoutSessionWithData => ({
	id: "push",
	userId: "user-1",
	name: "Push day",
	notes: "",
	impression: 4,
	startTime: new Date("2026-05-19T07:00").toISOString(),
	endTime: new Date("2026-05-19T07:46").toISOString(),
	templateId: null,
	createdAt: new Date("2026-05-19T07:00"),
	updatedAt: new Date("2026-05-19T07:46"),
	setGroups: [
		{
			id: "group-1",
			sets: [{ id: "set-1" }, { id: "set-2" }],
		},
	] as unknown as WorkoutSessionWithData["setGroups"],
	...overrides,
});

const units = { repetitionUnits: [], weightUnits: [] };

function renderDetail(
	props: Partial<Parameters<typeof WorkoutDetailDialog>[0]> = {},
) {
	const onClose = vi.fn();
	return {
		onClose,
		screen: render(
			<WorkoutDetailDialog
				sessionId="push"
				units={units}
				open
				onClose={onClose}
				{...props}
			/>,
		),
	};
}

describe("WorkoutDetailDialog", () => {
	beforeEach(() => {
		hooks.useSession.mockReturnValue({ data: workout() });
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	it("shows the workout's metadata, sets and badges", async () => {
		const { screen } = renderDetail({ prCount: 2 });
		const detail = (await screen).getByRole("dialog", { name: "Push day" });

		await expect.element(detail.getByText("46 min")).toBeVisible();
		await expect.element(detail.getByText("4 / 5")).toBeVisible();
		await expect.element(detail.getByText("1 exercise")).toBeVisible();
		await expect.element(detail.getByText("No notes")).toBeVisible();
		await expect.element(detail.getByText("2 PRs")).toBeVisible();
		await expect
			.element(detail.getByText("ViewSession: 1 exercises listed"))
			.toBeVisible();
	});

	it("shows Continue Workout and live sets for the workout in progress", async () => {
		hooks.useSession.mockReturnValue({
			data: workout({ endTime: null, impression: null }),
		});
		const { screen } = renderDetail({ isActive: true });
		const detail = (await screen).getByRole("dialog", { name: "Push day" });

		await expect.element(detail.getByText("In Progress")).toBeVisible();
		await expect
			.element(detail.getByRole("link", { name: "Continue Workout" }))
			.toHaveAttribute("href", "/workout");
		await expect.element(detail.getByText("Rest timer")).toBeVisible();
		await expect.element(detail.getByText("Unrated")).toBeVisible();
	});

	it("shows a loading state until the workout arrives", async () => {
		hooks.useSession.mockReturnValue({ data: undefined });
		const { screen } = renderDetail();

		await expect
			.element((await screen).getByRole("dialog", { name: "Loading workout" }))
			.toBeVisible();
	});

	it("validates inline and focuses the first invalid field", async () => {
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		const name = form.getByRole("textbox", { name: "Workout name" });
		await name.fill("  ");
		await form.getByLabelText("End time").fill("06:30");
		await form.getByRole("button", { name: "Save workout" }).click();

		await expect.element(name).toHaveFocus();
		await expect
			.element(name)
			.toHaveAccessibleDescription("Enter a workout name.");
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription("End must be after the start.");

		await name.fill("Push day");
		await form.getByLabelText("End date").fill("");
		await form.getByRole("button", { name: "Save workout" }).click();
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription("Enter an end date and time.");
		expect(hooks.updateSession).not.toHaveBeenCalled();
	});

	it("asks for both end fields when an unfinished workout gets only one", async () => {
		hooks.useSession.mockReturnValue({ data: workout({ endTime: null }) });
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		await form.getByLabelText("End time").fill("08:00");
		await form.getByRole("button", { name: "Save workout" }).click();
		await expect
			.element(form.getByLabelText("End date"))
			.toHaveAccessibleDescription(
				"Enter both an end date and time, or clear both.",
			);

		await form.getByLabelText("End time").fill("");
		await form.getByRole("button", { name: "Save workout" }).click();
		expect(hooks.updateSession).toHaveBeenCalledWith(
			expect.objectContaining({ endTime: undefined }),
		);
	});

	it("offers Unrated only while the workout has no rating", async () => {
		hooks.useSession.mockReturnValue({ data: workout({ impression: null }) });
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });

		await expect
			.element(form.getByRole("radio", { name: "Unrated" }))
			.toBeChecked();
		await form.getByRole("radio", { name: "1 star", exact: true }).click();
		await form.getByRole("radio", { name: "Unrated" }).click();
		await form.getByRole("button", { name: "Save workout" }).click();
		expect(hooks.updateSession).toHaveBeenCalledWith(
			expect.objectContaining({ impression: undefined }),
		);
	});

	it("keeps a dirty draft through Escape until it is cancelled", async () => {
		const { screen, onClose } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });
		const notes = form.getByRole("textbox", { name: /Notes/ });
		await notes.fill("Bench felt steady");

		await userEvent.keyboard("{Escape}");
		await expect.element(notes).toHaveValue("Bench felt steady");
		await expect
			.element(form.getByRole("button", { name: "Cancel edits" }))
			.toBeVisible();

		await form.getByRole("button", { name: "Cancel edits" }).click();
		await expect
			.element(view.getByRole("dialog", { name: "Push day" }))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("returns to a clean draft's detail on Escape", async () => {
		const { screen, onClose } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		await expect
			.element(view.getByRole("dialog", { name: "Edit workout" }))
			.toBeVisible();

		await userEvent.keyboard("{Escape}");
		await expect
			.element(view.getByRole("button", { name: "Edit workout" }))
			.toHaveFocus();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("keeps the draft and explains a failed save", async () => {
		hooks.updateSession.mockRejectedValue(new Error("offline"));
		const { screen } = renderDetail();
		const view = await screen;
		await view.getByRole("button", { name: "Edit workout" }).click();
		const form = view.getByRole("dialog", { name: "Edit workout" });
		await form.getByRole("textbox", { name: "Workout name" }).fill("Push A");
		await form.getByRole("button", { name: "Save workout" }).click();

		await expect
			.element(
				form.getByText(
					"Couldn't save this workout. Check your connection and try again.",
				),
			)
			.toBeVisible();
		await expect
			.element(form.getByRole("textbox", { name: "Workout name" }))
			.toHaveValue("Push A");
	});

	it("confirms deletion in place, and Cancel returns to the detail", async () => {
		hooks.deleteSession.mockRejectedValueOnce(new Error("offline"));
		hooks.deleteSession.mockResolvedValueOnce({ success: true });
		const { screen, onClose } = renderDetail();
		const view = await screen;

		await view.getByRole("button", { name: "Delete workout" }).click();
		const confirm = view.getByRole("dialog", { name: "Delete workout?" });
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toHaveFocus();
		await confirm.getByRole("button", { name: "Cancel" }).click();
		await expect
			.element(view.getByRole("button", { name: "Delete workout" }))
			.toHaveFocus();
		expect(hooks.deleteSession).not.toHaveBeenCalled();

		await view.getByRole("button", { name: "Delete workout" }).click();
		await confirm.getByRole("button", { name: "Delete workout" }).click();
		await expect
			.element(confirm.getByText("Couldn't delete this workout. Try again."))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		await confirm.getByRole("button", { name: "Delete workout" }).click();
		expect(hooks.deleteSession).toHaveBeenLastCalledWith("push");
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
	});

	it("ignores Escape and Close while the deletion is pending", async () => {
		let finish: () => void = () => undefined;
		hooks.deleteSession.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
		);
		const { screen, onClose } = renderDetail();
		const view = await screen;

		await view.getByRole("button", { name: "Delete workout" }).click();
		const confirm = view.getByRole("dialog", { name: "Delete workout?" });
		await confirm.getByRole("button", { name: "Delete workout" }).click();
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.keyboard("{Escape}");
		await confirm
			.getByRole("button", { name: /^(Close|Cancel edits)$/ })
			.click();
		await expect
			.element(confirm.getByRole("button", { name: "Deleting…" }))
			.toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		finish();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
	});
});
