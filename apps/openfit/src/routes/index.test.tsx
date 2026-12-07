import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { getRouteComponent } from "@/test/route";
import HomeRoute from "./index";

const HomePage = getRouteComponent(HomeRoute);

const mockNavigate = vi.fn();
const mockUseAuth = vi.fn();
const mockUseCurrentSession = vi.fn();
const mockUseDashboardAnalytics = vi.fn();
const mockUseDashboardStats = vi.fn();
const mockUseRecentSessions = vi.fn();
const mockUseTodayWorkouts = vi.fn();
const mockUseUnits = vi.fn();
const mockCreateSession = vi.fn();

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);

	return {
		...actual,
		Link: ({
			children,
			to,
			...props
		}: {
			children: ReactNode;
			to: string;
			[key: string]: unknown;
		}) => (
			<a href={to} {...props}>
				{children}
			</a>
		),
		useNavigate: () => mockNavigate,
	};
});

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/components/sessions/CreateSession", () => ({
	CreateSessionButton: () => <button type="button">Create session</button>,
}));

vi.mock("@/components/sessions/ResumeSessionButton", () => ({
	ResumeSessionButton: ({ session }: { session: { id: string } }) => (
		<div data-testid="resume-session-button">{session.id}</div>
	),
}));

vi.mock("@/components/dashboard/ProgressAnalytics", () => ({
	ProgressAnalytics: ({
		analytics,
		isLoading,
		isError,
		onRetry,
	}: {
		analytics: { totalVolume30d?: number } | undefined;
		isLoading?: boolean;
		isError?: boolean;
		onRetry?: () => void;
	}) => (
		<>
			<div data-testid="progress-analytics">
				{isLoading
					? "loading"
					: isError
						? "error"
						: `volume:${analytics?.totalVolume30d ?? 0}`}
			</div>
			{onRetry ? (
				<button type="button" onClick={onRetry}>
					Retry analytics
				</button>
			) : null}
		</>
	),
}));

vi.mock("@/components/sessions/WorkoutDetailDialog", () => ({
	WorkoutDetailDialog: ({
		sessionId,
		open,
		prCount,
	}: {
		sessionId: string | undefined;
		open: boolean;
		prCount?: number;
	}) =>
		open ? (
			<div data-testid="session-detail-modal">
				{sessionId ?? "empty"}
				{prCount ? `:pr=${prCount}` : ""}
			</div>
		) : null,
}));

vi.mock("@/components/sessions/SessionSummaryCard", () => ({
	SessionSummaryCard: ({
		session,
		onClick,
		prCount,
	}: {
		session: { id: string; name?: string };
		onClick: () => void;
		prCount?: number;
	}) => (
		<button type="button" onClick={onClick} data-pr-count={prCount ?? 0}>
			{session.name ?? session.id}
		</button>
	),
}));

vi.mock("@/hooks", () => ({
	useCreateSession: () => ({
		mutateAsync: mockCreateSession,
		isPending: false,
	}),
	useCurrentSession: () => mockUseCurrentSession(),
	useDashboardAnalytics: () => mockUseDashboardAnalytics(),
	useDashboardStats: () => mockUseDashboardStats(),
	useRecentSessions: () => mockUseRecentSessions(),
	useTodayWorkouts: (weekday?: number) => mockUseTodayWorkouts(weekday),
	useUnits: () => mockUseUnits(),
}));

describe("home route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSession.mockResolvedValue({ id: "new-session-1" });
		mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseDashboardAnalytics.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseDashboardStats.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseRecentSessions.mockReturnValue({ data: [], isLoading: false });
		mockUseTodayWorkouts.mockReturnValue({ data: [], isLoading: false });
		mockUseUnits.mockReturnValue({ data: undefined, isLoading: false });
	});

	it("shows a loader while auth is still pending", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: true });

		await render(<HomePage />);

		expect(document.querySelector(".animate-spin")).toBeInTheDocument();
	});

	it("redirects anonymous users to sign in", async () => {
		const screen = await render(<HomePage />);

		await vi.waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/signin" });
		});
		await expect
			.element(screen.getByText("Welcome back"))
			.not.toBeInTheDocument();
	});

	it("renders the empty recent activity state when there are no sessions", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseDashboardStats.mockReturnValue({
			data: {
				totalSessions: 12,
				thisWeekSessions: 3,
				currentStreak: 5,
				totalRoutines: 4,
			},
			isLoading: false,
		});
		mockUseRecentSessions.mockReturnValue({ data: [], isLoading: false });
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		const screen = await render(<HomePage />);

		await expect.element(screen.getByText("Welcome back")).toBeInTheDocument();
		await expect
			.element(screen.getByText("No workouts yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("link", { name: "View all" }))
			.not.toBeInTheDocument();
	});

	it("renders the recent activity skeleton while session data is loading", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseDashboardStats.mockReturnValue({
			data: undefined,
			isLoading: true,
		});
		mockUseRecentSessions.mockReturnValue({
			data: undefined,
			isLoading: true,
		});
		mockUseCurrentSession.mockReturnValue({
			data: undefined,
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		await render(<HomePage />);

		expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(
			0,
		);
	});

	it("renders dashboard cards and opens session details for a recent session", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseCurrentSession.mockReturnValue({
			data: { id: "current-session-1" },
			isLoading: false,
		});
		mockUseDashboardStats.mockReturnValue({
			data: {
				totalSessions: 12,
				thisWeekSessions: 3,
				currentStreak: 5,
				totalRoutines: 4,
			},
			isLoading: false,
		});
		mockUseDashboardAnalytics.mockReturnValue({
			data: {
				weeklyVolume: [],
				muscleGroupDistribution: [],
				personalRecords: [],
				sessionPrCounts: { "recent-session-1": 2 },
				primaryWeightUnit: "lbs",
				totalVolume30d: 15000,
			},
			isLoading: false,
		});
		mockUseRecentSessions.mockReturnValue({
			data: [{ id: "recent-session-1", name: "Leg Day" }],
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		const screen = await render(<HomePage />);

		await expect
			.element(screen.getByTestId("resume-session-button"))
			.toHaveTextContent("current-session-1");
		await expect
			.element(screen.getByTestId("progress-analytics"))
			.toHaveTextContent("volume:15000");
		await expect.element(screen.getByText("Leg Day")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Leg Day" }))
			.toHaveAttribute("data-pr-count", "2");
		await expect
			.element(screen.getByRole("link", { name: "View all" }))
			.toHaveAttribute("href", "/logs");

		await userEvent.click(screen.getByRole("button", { name: "Leg Day" }));

		await expect
			.element(screen.getByTestId("session-detail-modal"))
			.toHaveTextContent("recent-session-1:pr=2");
	});

	it("passes an analytics load failure and its retry to progress analytics", async () => {
		const refetch = vi.fn();
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseDashboardAnalytics.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: true,
			refetch,
		});

		const screen = await render(<HomePage />);

		await expect
			.element(screen.getByTestId("progress-analytics"))
			.toHaveTextContent("error");
		await userEvent.click(
			screen.getByRole("button", { name: "Retry analytics" }),
		);
		expect(refetch).toHaveBeenCalledOnce();
	});

	it("renders Today's Scheduled Workout section and starts a scheduled session on click", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseDashboardStats.mockReturnValue({
			data: {
				totalSessions: 5,
				thisWeekSessions: 2,
				currentStreak: 2,
				totalRoutines: 1,
			},
			isLoading: false,
		});
		mockUseTodayWorkouts.mockReturnValue({
			data: [
				{
					id: "day-1",
					routineId: "routine-1",
					routineName: "PPL Split",
					description: "Push Day",
					weekdays: [1, 4],
					exerciseCount: 4,
					setCount: 12,
				},
				{
					id: "day-2",
					routineId: "routine-2",
					routineName: "",
					description: "Core Finisher",
					weekdays: [1],
					exerciseCount: 1,
					setCount: 1,
				},
			],
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		const screen = await render(<HomePage />);

		await expect
			.element(
				screen.getByRole("heading", { name: "Today's Scheduled Workout" }),
			)
			.toBeInTheDocument();
		await expect.element(screen.getByText("PPL Split")).toBeInTheDocument();
		await expect.element(screen.getByText("Push Day")).toBeInTheDocument();
		await expect
			.element(screen.getByText("4 exercises · 12 sets"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("1 exercise · 1 set"))
			.toBeInTheDocument();

		const startButtons = screen.getByRole("button", { name: "Start" }).all();
		await userEvent.click(startButtons[0]);

		await vi.waitFor(() => {
			expect(mockCreateSession).toHaveBeenCalledWith({ templateId: "day-1" });
			expect(mockNavigate).toHaveBeenCalledWith({ to: "/workout" });
		});
	});

	it("shows In Progress link for active template day and disables Start for other scheduled days", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseCurrentSession.mockReturnValue({
			data: { id: "active-1", templateId: "day-1" },
			isLoading: false,
		});
		mockUseDashboardStats.mockReturnValue({
			data: {
				totalSessions: 5,
				thisWeekSessions: 2,
				currentStreak: 2,
				totalRoutines: 1,
			},
			isLoading: false,
		});
		mockUseTodayWorkouts.mockReturnValue({
			data: [
				{
					id: "day-1",
					routineId: "routine-1",
					routineName: "PPL Split",
					description: "Push Day",
					weekdays: [1],
					exerciseCount: 3,
					setCount: 9,
				},
				{
					id: "day-2",
					routineId: "routine-1",
					routineName: "PPL Split",
					description: "Pull Day",
					weekdays: [1],
					exerciseCount: 4,
					setCount: 12,
				},
			],
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		const screen = await render(<HomePage />);

		const inProgressLink = screen.getByRole("link", { name: "In Progress" });
		await expect.element(inProgressLink).toHaveAttribute("href", "/workout");
		await expect
			.element(screen.getByRole("button", { name: "Start" }))
			.toBeDisabled();
	});

	it("shows an error toast when starting a scheduled workout fails", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockCreateSession.mockRejectedValueOnce(new Error("Active session exists"));
		mockUseDashboardStats.mockReturnValue({
			data: {
				totalSessions: 1,
				thisWeekSessions: 1,
				currentStreak: 1,
				totalRoutines: 1,
			},
			isLoading: false,
		});
		mockUseTodayWorkouts.mockReturnValue({
			data: [
				{
					id: "day-1",
					routineId: "routine-1",
					routineName: "PPL Split",
					description: "Push Day",
					weekdays: [1],
					exerciseCount: 3,
					setCount: 9,
				},
			],
			isLoading: false,
		});
		mockUseUnits.mockReturnValue({
			data: { repetitionUnits: [], weightUnits: [] },
			isLoading: false,
		});

		const screen = await render(<HomePage />);

		await userEvent.click(screen.getByRole("button", { name: "Start" }));

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						title: "Could not start workout",
						description: "Active session exists",
						variant: "destructive",
					}),
				]),
			);
		});
		expect(mockNavigate).not.toHaveBeenCalled();
	});
});
