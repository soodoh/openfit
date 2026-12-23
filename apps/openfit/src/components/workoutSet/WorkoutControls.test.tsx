import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { SetGroupWithRelations, SetWithRelations } from "@/lib/types";
import { SetType } from "@/lib/types";
import { EditSetCommentModal } from "./EditSetCommentModal";
import { SetTypeMenu } from "./SetTypeMenu";
import { WorkoutTimer } from "./WorkoutTimer";

const mockUpdateSetGroup = vi.fn();
const mockUpdateSet = vi.fn();

vi.mock("@/hooks", () => ({
	useUpdateSetGroup: () => ({ mutateAsync: mockUpdateSetGroup }),
	useUpdateSet: () => ({ mutate: mockUpdateSet, mutateAsync: mockUpdateSet }),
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

const set: SetWithRelations = {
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
	exercise: { id: "exercise-1", name: "Bench", imageUrl: null },
	repetitionUnit: { id: "rep", name: "Reps" },
	weightUnit: { id: "lb", name: "lbs" },
} as SetWithRelations;

const setGroup: SetGroupWithRelations = {
	id: "group-1",
	userId: "user-1",
	routineDayId: null,
	sessionId: "session-1",
	type: "NORMAL",
	order: 0,
	comment: null,
	sets: [set],
} satisfies SetGroupWithRelations;

describe("workout controls", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUpdateSetGroup.mockResolvedValue({});
		mockUpdateSet.mockClear();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("clears a set comment when the textarea is emptied", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<EditSetCommentModal
				open
				onClose={onClose}
				setGroup={{ ...setGroup, comment: "Tempo work" }}
			/>,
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
			<WorkoutTimer getDuration={() => 20} disabled={false} />,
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

	it("falls back to the set number for an unknown set type and updates the type selection", async () => {
		const screen = await render(
			<SetTypeMenu
				set={{
					...set,
					type: "SUPERSET" as SetWithRelations["type"],
				}}
				setNum={3}
			/>,
		);

		await expect.element(screen.getByText("3")).toBeInTheDocument();
		await userEvent.click(screen.getByText("Dropset"));

		await vi.waitFor(() => {
			expect(mockUpdateSet).toHaveBeenCalledWith({
				id: "set-1",
				type: SetType.DROPSET,
			});
		});
	});
});
