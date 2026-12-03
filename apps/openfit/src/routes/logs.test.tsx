import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { WorkoutSessionWithData } from "@/lib/types";
import LogsRoute from "./logs";

const mockUseCurrentSession = vi.fn();
const mockUseSessions = vi.fn();
const mockUseSessionsByDateRange = vi.fn();
const mockUseUnits = vi.fn();

vi.mock("@/components/sessions/create-session", () => ({
	CreateSessionButton: () => <button type="button">Create session</button>,
}));

vi.mock("@/components/sessions/monthly-calendar", () => ({
	MonthlyCalendar: ({
		currentMonth,
		sessions,
	}: {
		currentMonth: { format: (pattern: string) => string };
		sessions: Array<{ id: string; name: string }>;
	}) => (
		<div data-testid="monthly-calendar">
			{currentMonth.format("MMMM YYYY")} - {sessions.length}
			{sessions.map((session) => (
				<span key={session.id}>{session.name}</span>
			))}
		</div>
	),
}));

vi.mock("@/components/sessions/resume-session-button", () => ({
	ResumeSessionButton: ({ session }: { session: { id: string } }) => (
		<div data-testid="resume-session-button">{session.id}</div>
	),
}));

vi.mock("@/components/sessions/session-summary-card", () => ({
	SessionSummaryCard: ({
		session,
		isActive,
		onClick,
	}: {
		session: { id: string; name: string };
		isActive?: boolean;
		onClick?: () => void;
	}) => (
		<button
			type="button"
			data-testid={`session-summary-${session.id}`}
			data-active={String(Boolean(isActive))}
			onClick={onClick}
		>
			{session.name}
		</button>
	),
}));

vi.mock("@/components/sessions/session-detail-modal", () => ({
	SessionDetailModal: ({
		sessionId,
		open,
		onClose,
		isActive,
	}: {
		sessionId: string | undefined;
		open: boolean;
		onClose: () => void;
		isActive?: boolean;
	}) =>
		open ? (
			<div
				data-testid="session-detail-modal"
				data-active={String(Boolean(isActive))}
			>
				<span>Detail: {sessionId}</span>
				<button type="button" onClick={onClose}>
					Close detail
				</button>
			</div>
		) : null,
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: () => mockUseCurrentSession(),
	useSessions: (options?: unknown) => mockUseSessions(options),
	useSessionsByDateRange: (...args: unknown[]) =>
		mockUseSessionsByDateRange(...args),
	useUnits: () => mockUseUnits(),
}));

const buildFullSession = (
	overrides: Partial<WorkoutSessionWithData> & { id: string; name: string },
): WorkoutSessionWithData => ({
	userId: "user-1",
	notes: "",
	impression: null,
	startTime: new Date().toISOString(),
	endTime: null,
	templateId: null,
	createdAt: new Date(),
	updatedAt: new Date(),
	setGroups: [],
	...overrides,
});

describe("logs route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseCurrentSession.mockReturnValue({ data: undefined });
		mockUseSessionsByDateRange.mockReturnValue({ data: [], isLoading: false });
		mockUseSessions.mockReturnValue({ data: [], isLoading: false });
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});
	});

	it("shows a loading skeleton while the session data is pending", async () => {
		mockUseSessionsByDateRange.mockReturnValue({
			data: undefined,
			isLoading: true,
		});

		await render(<LogsRoute.options.component />);

		await vi.waitFor(() =>
			expect(document.querySelector(".animate-spin")).toBeTruthy(),
		);
	});

	it("renders the empty state when there are no sessions in the current month", async () => {
		const screen = await render(<LogsRoute.options.component />);

		await expect
			.element(screen.getByText("No workout logs yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Create session"))
			.toBeInTheDocument();
	});

	it("renders the month summary and calendar when sessions exist", async () => {
		const currentSession = { id: "session-1" };
		const sessions = [
			{
				id: "session-1",
				name: "Upper Body",
				startTime: new Date().toISOString(),
				endTime: null,
				impression: 5,
				createdAt: new Date().toISOString(),
			},
		];

		mockUseCurrentSession.mockReturnValue({ data: currentSession });
		mockUseSessionsByDateRange.mockReturnValue({
			data: sessions,
			isLoading: false,
		});

		const screen = await render(<LogsRoute.options.component />);

		await expect
			.element(screen.getByTestId("resume-session-button"))
			.toHaveTextContent("session-1");
		await expect
			.element(screen.getByText("Create session"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("monthly-calendar"))
			.toBeInTheDocument();
		await expect.element(screen.getByText(/session in/i)).toBeInTheDocument();
		expect(mockUseSessions).toHaveBeenCalledWith({ enabled: false });
	});

	it("toggles between calendar and list views and opens session details on card click", async () => {
		const fullSessions = [
			buildFullSession({
				id: "session-1",
				name: "Push Day",
				notes: "Bench PR",
				impression: 5,
			}),
			buildFullSession({
				id: "session-2",
				name: "Leg Day",
				notes: "Squats felt solid",
				impression: 4,
			}),
		];

		mockUseCurrentSession.mockReturnValue({ data: { id: "session-1" } });
		mockUseSessionsByDateRange.mockReturnValue({
			data: [
				{
					id: "session-1",
					name: "Push Day",
					startTime: new Date().toISOString(),
					endTime: null,
					impression: 5,
					createdAt: new Date().toISOString(),
				},
			],
			isLoading: false,
		});
		mockUseSessions.mockReturnValue({
			data: fullSessions,
			isLoading: false,
		});

		const screen = await render(<LogsRoute.options.component />);

		await expect
			.element(screen.getByTestId("monthly-calendar"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "List" }));

		expect(mockUseSessions).toHaveBeenCalledWith({ enabled: true });
		await expect
			.element(screen.getByText("2 sessions total"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-summary-session-1"))
			.toHaveAttribute("data-active", "true");
		await expect
			.element(screen.getByTestId("session-summary-session-2"))
			.toHaveAttribute("data-active", "false");

		await userEvent.click(screen.getByTestId("session-summary-session-1"));
		await expect
			.element(screen.getByText("Detail: session-1"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-detail-modal"))
			.toHaveAttribute("data-active", "true");

		await userEvent.click(screen.getByRole("button", { name: "Close detail" }));
		await expect
			.element(screen.getByTestId("session-detail-modal"))
			.not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Calendar" }));
		await expect
			.element(screen.getByTestId("monthly-calendar"))
			.toBeInTheDocument();
	});

	it("filters sessions by search query and rating in list view and handles empty filtered state", async () => {
		const fullSessions = [
			buildFullSession({
				id: "session-1",
				name: "Push Day",
				notes: "Heavy bench press",
				impression: 5,
			}),
			buildFullSession({
				id: "session-2",
				name: "Pull Day",
				notes: "Weighted pullups",
				impression: 4,
			}),
			buildFullSession({
				id: "session-3",
				name: "Cardio Run",
				notes: "Easy 5k",
				impression: 3,
			}),
			buildFullSession({
				id: "session-4",
				name: "Mobility Flow",
				notes: "",
				impression: null,
			}),
		];

		mockUseSessions.mockReturnValue({
			data: fullSessions,
			isLoading: false,
		});

		const screen = await render(<LogsRoute.options.component />);

		await userEvent.click(screen.getByRole("button", { name: "List" }));

		const searchInput = screen.getByLabelText("Search sessions");
		await userEvent.type(searchInput, "pullups");

		await expect
			.element(screen.getByText("1 session found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-summary-session-2"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-summary-session-1"))
			.not.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Clear filters" }),
		);
		await expect
			.element(screen.getByText("4 sessions total"))
			.toBeInTheDocument();

		const ratingSelect = screen.getByRole("combobox", {
			name: "Filter by rating",
		});

		await userEvent.click(ratingSelect);
		await userEvent.click(screen.getByRole("option", { name: "5 stars" }));
		await expect
			.element(screen.getByText("1 session found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-summary-session-1"))
			.toBeInTheDocument();

		await userEvent.click(ratingSelect);
		await userEvent.click(screen.getByRole("option", { name: "4+ stars" }));
		await expect
			.element(screen.getByText("2 sessions found"))
			.toBeInTheDocument();

		await userEvent.click(ratingSelect);
		await userEvent.click(screen.getByRole("option", { name: "3+ stars" }));
		await expect
			.element(screen.getByText("3 sessions found"))
			.toBeInTheDocument();

		await userEvent.click(ratingSelect);
		await userEvent.click(screen.getByRole("option", { name: "Unrated" }));
		await expect
			.element(screen.getByText("1 session found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("session-summary-session-4"))
			.toBeInTheDocument();

		await userEvent.type(searchInput, "nonexistent");
		await expect
			.element(screen.getByText("No sessions found"))
			.toBeInTheDocument();

		const clearButtons = screen.getByRole("button", { name: "Clear filters" });
		await userEvent.click(clearButtons.last());
		await expect
			.element(screen.getByText("4 sessions total"))
			.toBeInTheDocument();
	});

	it("filters sessions in calendar view and shows empty filtered notice when none match", async () => {
		const now = new Date().toISOString();
		mockUseSessionsByDateRange.mockReturnValue({
			data: [
				{
					id: "session-1",
					name: "Push Day",
					startTime: now,
					endTime: null,
					impression: 5,
					createdAt: now,
				},
				{
					id: "session-2",
					name: "Leg Day",
					startTime: now,
					endTime: null,
					impression: 3,
					createdAt: now,
				},
			],
			isLoading: false,
		});

		const screen = await render(<LogsRoute.options.component />);

		const searchInput = screen.getByLabelText("Search sessions");
		await userEvent.type(searchInput, "push");

		await expect
			.element(screen.getByText(/1 session in .* \(filtered\)/i))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("monthly-calendar").getByText("Push Day"))
			.toBeInTheDocument();

		await userEvent.clear(searchInput);
		await userEvent.type(searchInput, "missing");

		await expect
			.element(screen.getByText(/No sessions match your filters in/i))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Clear filters" }).last(),
		);
		await expect
			.element(screen.getByText(/2 sessions in/i))
			.toBeInTheDocument();
	});

	it("renders loading and empty states in list view", async () => {
		mockUseSessions.mockReturnValue({
			data: undefined,
			isLoading: true,
		});

		const screen = await render(<LogsRoute.options.component />);

		await userEvent.click(screen.getByRole("button", { name: "List" }));
		await vi.waitFor(() =>
			expect(document.querySelector(".animate-spin")).toBeTruthy(),
		);

		mockUseSessions.mockReturnValue({
			data: [],
			isLoading: false,
		});
		await userEvent.click(screen.getByRole("button", { name: "Calendar" }));
		await userEvent.click(screen.getByRole("button", { name: "List" }));

		await expect
			.element(screen.getByText("No workout logs yet"))
			.toBeInTheDocument();
	});
});
