import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { Units } from "@/lib/types";
import { createWorkoutSession, createWorkoutSetGroup } from "@/test/fixtures";
import { EditSetCommentModal } from "./EditSetCommentModal";
import { RepUnitMenu } from "./RepUnitMenu";
import { WeightUnitMenu } from "./WeightUnitMenu";
import { WorkoutTimer } from "./WorkoutTimer";

const mockUpdateSetGroup = vi.fn();

vi.mock("@/hooks", () => ({
	useUpdateSetGroup: () => ({ mutateAsync: mockUpdateSetGroup }),
}));

vi.mock("@/components/ui/Dialog", () => ({
	Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
		open ? <div>{children}</div> : null,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogFooter: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

const units: Units = {
	repetitionUnits: [{ id: "reps", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lb" }],
};
const commentedGroup = createWorkoutSetGroup({
	id: "group-1",
	comment: "Tempo work",
});

describe("workout controls", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUpdateSetGroup.mockResolvedValue(createWorkoutSession());
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("clears a set comment when the textarea is emptied", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<EditSetCommentModal open onClose={onClose} setGroup={commentedGroup} />,
		);

		await screen.getByLabelText("Comment").fill("");
		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await vi.waitFor(() => {
			// An omitted comment leaves the stored one, so the empty string is sent.
			expect(mockUpdateSetGroup).toHaveBeenCalledWith({
				id: "group-1",
				comment: "",
			});
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("keeps timed-set start, pause and adjustment inline", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(
			<WorkoutTimer
				getDuration={() => 20}
				onTooLong={vi.fn()}
				disabled={false}
			/>,
		);
		await screen.getByRole("button", { name: "Start set timer" }).click();
		await vi.advanceTimersByTimeAsync(5000);
		await expect.element(screen.getByText("Set timer: 0:15")).toBeVisible();
		await screen.getByRole("button", { name: "Pause set timer" }).click();
		await vi.advanceTimersByTimeAsync(5000);
		await expect.element(screen.getByText("Set timer: 0:15")).toBeVisible();
		await screen
			.getByRole("button", { name: "Decrease set timer by 10 seconds" })
			.click();
		await expect.element(screen.getByText("Set timer: 0:05")).toBeVisible();
		await screen.getByRole("button", { name: "Resume set timer" }).click();
		await vi.advanceTimersByTimeAsync(5000);
		await expect.element(screen.getByText("Set timer: 0:00")).toBeVisible();
	});

	it.each([
		{
			name: "rep unit",
			menu: (disabled: boolean) => (
				<RepUnitMenu
					id="set-1"
					label="Unit"
					units={units}
					disabled={disabled}
					onChange={() => {}}
				/>
			),
		},
		{
			name: "weight unit",
			menu: (disabled: boolean) => (
				<WeightUnitMenu
					id="set-1"
					label="Unit"
					units={units}
					disabled={disabled}
					onChange={() => {}}
				/>
			),
		},
	])("closes an open $name menu once it is disabled", async ({ menu }) => {
		const screen = await render(menu(false));
		await screen.getByRole("button", { name: "Unit" }).click();
		await expect.element(page.getByRole("menu")).toBeVisible();

		await screen.rerender(menu(true));

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});
});
