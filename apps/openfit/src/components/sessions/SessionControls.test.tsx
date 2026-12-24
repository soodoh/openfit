import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createWorkoutSession } from "@/test/fixtures";
import { CreateSessionButton } from "./CreateSession";
import { DeleteSessionModal } from "./DeleteSessionModal";
import { ResumeSessionButton } from "./ResumeSessionButton";

const mockCreateSession = vi.fn();
const mockDeleteSession = vi.fn();
const mockUpdateSession = vi.fn();

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock("@/hooks", () => ({
	useCreateSession: () => ({ mutateAsync: mockCreateSession }),
	useDeleteSession: () => ({ mutateAsync: mockDeleteSession }),
	useUpdateSession: () => ({ mutateAsync: mockUpdateSession }),
}));

vi.mock("./EditSessionModal", () => ({
	EditSessionModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div data-testid="edit-session-modal">
				<button type="button" onClick={onClose}>
					Close create session modal
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/ui/Dialog", () => ({
	Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
		open ? <div>{children}</div> : null,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogDescription: ({ children }: { children: ReactNode }) => (
		<p>{children}</p>
	),
	DialogFooter: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/ui/Popover", () => ({
	Popover: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	PopoverContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const session = createWorkoutSession({
	setGroups: [{ sets: [{ completed: true }] }],
});

describe("session controls", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockCreateSession.mockResolvedValue(createWorkoutSession());
		mockDeleteSession.mockResolvedValue({});
		mockUpdateSession.mockResolvedValue(createWorkoutSession());
	});

	it("opens the create session modal", async () => {
		const screen = await render(<CreateSessionButton />);

		await userEvent.click(screen.getByRole("button", { name: "New Session" }));
		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.toBeInTheDocument();
	});

	it("closes the create session modal when the nested modal closes", async () => {
		const screen = await render(<CreateSessionButton />);

		await userEvent.click(screen.getByRole("button", { name: "New Session" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Close create session modal" }),
		);

		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.not.toBeInTheDocument();
	});

	it("deletes a session after confirmation", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<DeleteSessionModal open onClose={onClose} sessionId="session-1" />,
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Delete session", exact: true }),
		);

		await vi.waitFor(() => {
			expect(mockDeleteSession).toHaveBeenCalledWith("session-1");
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("shows set count only when sets exist in resume session button", async () => {
		const screen = await render(<ResumeSessionButton session={session} />);
		await expect
			.element(screen.getByText("1 of 1 sets completed"))
			.toBeInTheDocument();

		await screen.rerender(
			<ResumeSessionButton session={createWorkoutSession()} />,
		);

		await expect
			.element(screen.getByText(/sets completed/))
			.not.toBeInTheDocument();
	});
});
