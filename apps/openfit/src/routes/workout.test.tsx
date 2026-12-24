import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createWorkoutSession } from "@/test/fixtures";
import { getRouteComponent } from "@/test/route";
import WorkoutRoute from "./workout";

const WorkoutPage = getRouteComponent(WorkoutRoute);

const mockNavigate = vi.fn();
const mockUseCurrentSession = vi.fn();
const mockUseUnits = vi.fn();

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);

	return {
		...actual,
		useLocation: () => undefined,
		useNavigate: () => mockNavigate,
	};
});

vi.mock("@/components/sessions/CurrentSessionPage", () => ({
	CurrentSessionPage: ({
		session,
		onFinishOpenChange,
	}: {
		session: { id: string };
		onFinishOpenChange: (open: boolean) => void;
	}) => (
		<div>
			<div data-testid="current-session-page">{session.id}</div>
			<button type="button" onClick={() => onFinishOpenChange(true)}>
				Open finish
			</button>
			<button type="button" onClick={() => onFinishOpenChange(false)}>
				Close finish
			</button>
		</div>
	),
}));

vi.mock("@/components/sessions/EditSessionModal", () => ({
	EditSessionModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div data-testid="edit-session-modal">
				modal open
				<button type="button" onClick={onClose}>
					Close modal
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/ui/Button", () => ({
	Button: ({
		children,
		onClick,
		...props
	}: {
		children: React.ReactNode;
		onClick?: () => void;
		[key: string]: unknown;
	}) => (
		<button type="button" onClick={onClick} {...props}>
			{children}
		</button>
	),
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: () => mockUseCurrentSession(),
	useUnits: () => mockUseUnits(),
}));

describe("workout route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});
	});

	it("shows a loading message while session data is pending", async () => {
		mockUseCurrentSession.mockReturnValue({ data: undefined, isLoading: true });

		const screen = await render(<WorkoutPage />);

		await expect.element(screen.getByText("Loading...")).toBeInTheDocument();
	});

	it("shows a loading message while units are pending", async () => {
		mockUseUnits.mockReturnValue({ data: undefined, isLoading: true });

		const screen = await render(<WorkoutPage />);

		await expect.element(screen.getByText("Loading...")).toBeInTheDocument();
	});

	it("shows the empty workout state and opens the new-session modal", async () => {
		const screen = await render(<WorkoutPage />);

		await expect
			.element(screen.getByText("No Active Workout"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Start New Workout"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Start New Workout" }),
		);

		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Back to Dashboard" }),
		);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/" });
		});
	});

	it("closes the new-session modal when it requests to close", async () => {
		const screen = await render(<WorkoutPage />);

		await userEvent.click(
			screen.getByRole("button", { name: "Start New Workout" }),
		);
		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Close modal" }));

		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.not.toBeInTheDocument();
	});

	it("renders the current session page when a workout is active", async () => {
		mockUseCurrentSession.mockReturnValue({
			data: createWorkoutSession(),
			isLoading: false,
		});

		const screen = await render(<WorkoutPage />);

		await expect
			.element(screen.getByTestId("current-session-page"))
			.toHaveTextContent("session-1");
	});

	it("keeps the workout on screen while its finish dialog is open, even once a refetch no longer returns it", async () => {
		mockUseCurrentSession.mockReturnValue({
			data: createWorkoutSession(),
			isLoading: false,
		});
		const screen = await render(<WorkoutPage />);
		await userEvent.click(screen.getByRole("button", { name: "Open finish" }));

		// As when the server finished the workout but its response was lost.
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		await screen.rerender(<WorkoutPage />);

		await expect
			.element(screen.getByTestId("current-session-page"))
			.toHaveTextContent("session-1");

		await userEvent.click(screen.getByRole("button", { name: "Close finish" }));

		await expect
			.element(screen.getByText("No Active Workout"))
			.toBeInTheDocument();
	});
});
