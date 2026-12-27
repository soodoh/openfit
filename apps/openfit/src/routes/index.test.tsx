import {
	focusManager,
	onlineManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthProvider } from "@/components/providers/AuthProvider";
import {
	useDashboardAnalytics,
	useDashboardStats,
	useRecentSessions,
	useTodayWorkouts,
} from "@/hooks/queries/use-dashboard";
import { useUnits } from "@/hooks/queries/use-lookups";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import type { ViewQuery } from "@/hooks/use-inline-retry";
import type { DashboardAnalytics } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { DashboardRecentSession, WorkoutSession } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createAuthState, createWorkoutSession } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { getRouteComponent } from "@/test/route";
import { regainWindowFocus } from "@/test/window-focus";
import HomeRoute from "./index";
import "@/styles/globals.css";

const HomePage = getRouteComponent(HomeRoute);

type Hooks = typeof import("@/hooks");

const mockNavigate = vi.fn();
const mockUseAuth =
	vi.fn<typeof import("@/components/providers/AuthProvider").useAuth>();
const mockAuthSession = vi.fn();
const mockUseCurrentSession = vi.fn<Hooks["useCurrentSession"]>();
const mockUseDashboardAnalytics = vi.fn<Hooks["useDashboardAnalytics"]>();
const mockUseDashboardStats = vi.fn<Hooks["useDashboardStats"]>();
const mockUseRecentSessions = vi.fn<Hooks["useRecentSessions"]>();
const mockUseSession = vi.fn<Hooks["useSession"]>();
const mockUseTodayWorkouts = vi.fn<Hooks["useTodayWorkouts"]>();
const mockUseUnits = vi.fn<Hooks["useUnits"]>();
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
			activeOptions: _activeOptions,
			...props
		}: {
			children: ReactNode;
			to: string;
			activeOptions?: unknown;
			[key: string]: unknown;
		}) => (
			<a href={to} {...props}>
				{children}
			</a>
		),
		useLocation: ({
			select,
		}: {
			select: (location: { pathname: string }) => unknown;
		}) => select({ pathname: "/" }),
		useNavigate: () => mockNavigate,
	};
});

vi.mock("@/components/providers/AuthProvider", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => mockAuthSession() },
}));

vi.mock("@/components/sessions/CreateSession", () => ({
	CreateSessionButton: ({ label = "New Session" }: { label?: string }) => (
		<button type="button">{label}</button>
	),
}));

vi.mock("@/components/dashboard/ProgressAnalytics", () => ({
	ProgressAnalytics: ({
		query,
	}: {
		query: ViewQuery<{ totalVolume30d?: number }>;
	}) => (
		<div>
			<div data-testid="progress-analytics">
				{query.isPending
					? "loading"
					: query.isError && query.data === undefined
						? "error"
						: `volume:${query.data?.totalVolume30d ?? 0}`}
			</div>
			<button type="button" onClick={() => void query.refetch()}>
				Retry analytics
			</button>
		</div>
	),
}));

vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({ setGroups }: { setGroups: unknown[] }) => (
		<p>{setGroups.length} exercises listed</p>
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
	useSession: (id: string | undefined) => mockUseSession(id),
	useTodayWorkouts: (weekday?: number) => mockUseTodayWorkouts(weekday),
	useUnits: () => mockUseUnits(),
}));

const pushDay = {
	id: "day-1",
	routineId: "routine-1",
	routineName: "PPL Split",
	description: "Push Day",
	weekdays: [1, 4],
	exerciseCount: 4,
	setCount: 12,
};
const coreDay = {
	id: "day-2",
	routineId: "routine-2",
	routineName: "Core",
	description: "Core Finisher",
	weekdays: [1],
	exerciseCount: 1,
	setCount: 1,
};

/** What a user with no completed workouts gets. */
const noAnalytics: DashboardAnalytics = {
	weeklyVolume: [],
	muscleGroupDistribution: [],
	personalRecords: [],
	sessionPrCounts: {},
	primaryWeightUnit: "lb",
	totalVolume30d: 0,
};

function recentSession(
	id: string,
	name: string,
	start: string,
	sets = 2,
): DashboardRecentSession {
	return {
		id,
		name,
		startTime: start,
		endTime: new Date(Date.parse(start) + 46 * 60_000).toISOString(),
		impression: null,
		setGroups: [
			{
				id: `${id}-g`,
				type: "NORMAL",
				order: 0,
				sets: Array.from({ length: sets }, (_, index) => ({
					id: `${id}-set-${index + 1}`,
					exerciseId: "bench",
					exercise: null,
				})),
			},
		],
	};
}

function signedIn() {
	mockUseAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));
}

/** Signs in and runs the dashboard's own queries against a stubbed API. */
function serveDashboard() {
	const payloads: Record<string, unknown> = {
		"/api/dashboard/today-workouts": [pushDay],
		"/api/sessions/current": null,
		"/api/dashboard/recent-sessions": [],
		"/api/dashboard/analytics": { totalVolume30d: 100, sessionPrCounts: {} },
		"/api/dashboard/stats": {
			totalSessions: 12,
			thisWeekSessions: 3,
			currentStreak: 5,
			totalRoutines: 4,
		},
	};
	const respond: Record<string, () => Response | Promise<Response>> = {};
	const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
		const path = String(input).split("?")[0] ?? "";
		return (
			(await respond[path]?.()) ?? createJsonSuccessResponse(payloads[path])
		);
	});

	beforeEach(() => {
		signedIn();
		for (const path of Object.keys(respond)) delete respond[path];
		vi.stubGlobal("fetch", fetchMock);
		mockUseTodayWorkouts.mockImplementation(useTodayWorkouts);
		mockUseCurrentSession.mockImplementation(useCurrentSession);
		mockUseRecentSessions.mockImplementation(useRecentSessions);
		mockUseDashboardStats.mockImplementation(useDashboardStats);
		mockUseDashboardAnalytics.mockImplementation(useDashboardAnalytics);
		mockUseUnits.mockImplementation(useUnits);
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		focusManager.setFocused(undefined);
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const renderHome = (client = createTestQueryClient()) =>
		render(
			<QueryClientProvider client={client}>
				<HomePage />
			</QueryClientProvider>,
		);

	return { payloads, respond, fetchMock, renderHome };
}

describe("home route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSession.mockResolvedValue(
			createWorkoutSession({ id: "new-session-1" }),
		);
		mockUseAuth.mockReturnValue(createAuthState());
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockUseDashboardAnalytics.mockReturnValue(queryResult.loaded(noAnalytics));
		mockUseDashboardStats.mockReturnValue(
			queryResult.loaded({
				totalSessions: 12,
				thisWeekSessions: 3,
				currentStreak: 5,
				totalRoutines: 4,
			}),
		);
		mockUseRecentSessions.mockReturnValue(queryResult.loaded([]));
		mockUseTodayWorkouts.mockReturnValue(queryResult.loaded([]));
		mockUseSession.mockImplementation((id) =>
			id
				? queryResult.loaded(
						createWorkoutSession({ id, name: "Leg Day", setGroups: [{}] }),
					)
				: queryResult.disabled(),
		);
		mockUseUnits.mockReturnValue(
			queryResult.loaded({ repetitionUnits: [], weightUnits: [] }),
		);
	});

	describe("auth readiness", () => {
		it("shows a neutral pending state, neither home, while auth is unresolved", async () => {
			mockUseAuth.mockReturnValue(createAuthState({ isLoading: true }));

			const screen = await render(<HomePage />);

			await expect
				.element(screen.getByRole("status", { name: "Loading OpenFit" }))
				.toBeInTheDocument();
			await expect.element(screen.getByRole("heading")).not.toBeInTheDocument();
			await expect.element(screen.getByRole("link")).not.toBeInTheDocument();
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it("says the session could not be checked, with a retry, instead of the guest landing", async () => {
			const retrySessionCheck = vi.fn();
			mockUseAuth.mockReturnValue(
				createAuthState({ sessionCheckFailed: true, retrySessionCheck }),
			);

			const screen = await render(<HomePage />);

			await expect
				.element(screen.getByRole("alert"))
				.toMatchTextContent("We couldn’t check your session");
			await expect.element(screen.getByRole("link")).not.toBeInTheDocument();
			expect(mockUseDashboardStats).not.toHaveBeenCalled();

			await screen.getByRole("button", { name: "Try again" }).click();
			expect(retrySessionCheck).toHaveBeenCalledOnce();
		});

		it("keeps signed-in data requests off the guest landing", async () => {
			await render(<HomePage />);

			expect(mockUseDashboardStats).not.toHaveBeenCalled();
			expect(mockUseRecentSessions).not.toHaveBeenCalled();
			expect(mockUseCurrentSession).not.toHaveBeenCalled();
		});
	});

	describe("retrying a failed session check", () => {
		afterEach(() => {
			vi.unstubAllGlobals();
		});

		/** The real provider and auth client, so a retry looks as it does in the app. */
		async function renderFailedCheck() {
			const api = stubFetch({ "/api/auth/get-session": failWith() });
			const client = createAuthClient({ baseURL: window.location.origin });
			mockAuthSession.mockImplementation(client.useSession);
			const { useAuth } = await vi.importActual<
				typeof import("@/components/providers/AuthProvider")
			>("@/components/providers/AuthProvider");
			mockUseAuth.mockImplementation(useAuth);
			const screen = await render(
				<AuthProvider>
					<HomePage />
				</AuthProvider>,
			);
			const retry = screen.getByRole("button", { name: "Try again" });
			await expect.element(retry).toBeVisible();
			const button = retry.element() as HTMLButtonElement;
			button.focus();
			return { api, screen, button };
		}

		it("keeps the same button, with focus, while the check is made again and fails", async () => {
			const { api, screen, button } = await renderFailedCheck();
			const alert = screen.getByRole("alert").element();
			const held = holdAnswer();
			api.answer("/api/auth/get-session", held);

			await userEvent.keyboard("{Enter}");

			await expect.element(button).toHaveTextContent("Checking…");
			await expect.element(button).toHaveAttribute("aria-disabled", "true");
			await expect.element(button).toHaveFocus();
			await expect
				.element(screen.getByRole("status", { name: "Loading OpenFit" }))
				.not.toBeInTheDocument();

			await userEvent.keyboard("{Enter}");
			held.release(failWith());

			await expect.element(button).toHaveTextContent("Try again");
			await expect.element(button).toHaveAttribute("aria-disabled", "false");
			await expect.element(button).toHaveFocus();
			expect(api.calls("/api/auth/get-session")).toHaveLength(2);
			// A new alert, so that the repeated failure is announced
			expect(screen.getByRole("alert").element()).not.toBe(alert);
		});

		it.each([
			["a guest", null, "Your training. Your terms."],
			[
				"a signed-in user",
				{ session: { id: "session-1" }, user: { id: "user-1" } },
				"Dashboard",
			],
		])("shows %s their home once a retry succeeds", async (_, body, name) => {
			const { api, screen, button } = await renderFailedCheck();
			api.answer("/api/auth/get-session", succeedWith(body));

			await userEvent.keyboard("{Enter}");

			await expect
				.element(screen.getByRole("heading", { level: 1, name }))
				.toBeVisible();
			await expect.element(button).not.toBeInTheDocument();
		});
	});

	describe("guest landing", () => {
		it("introduces OpenFit with Sign in and public Browse exercises, without redirecting", async () => {
			const screen = await render(<HomePage />);

			await expect
				.element(
					screen.getByRole("heading", {
						level: 1,
						name: "Your training. Your terms.",
					}),
				)
				.toBeInTheDocument();
			await expect
				.element(screen.getByRole("link", { name: "Sign in" }))
				.toHaveAttribute("href", "/signin");
			await expect
				.element(screen.getByRole("link", { name: "Browse exercises" }))
				.toHaveAttribute("href", "/exercises");
			expect(mockNavigate).not.toHaveBeenCalled();
			await expect
				.element(screen.getByRole("heading", { name: "Dashboard" }))
				.not.toBeInTheDocument();
		});

		it("shows a clearly labeled, static example of logging sets", async () => {
			const screen = await render(<HomePage />);

			const example = screen.getByRole("figure", {
				name: "Example workout: Upper Body A",
			});
			await expect.element(example).toBeInTheDocument();
			await expect
				.element(example.getByText("Sample data", { exact: true }))
				.toBeInTheDocument();
			const rows = example.getByRole("row").all();
			expect(rows.map((row) => row.element().textContent)).toEqual([
				"SetWeightRepsStatus",
				"160 kg8Logged",
				"260 kg8Next",
			]);
			await expect.element(example.getByRole("button")).not.toBeInTheDocument();
			await expect
				.element(example.getByRole("textbox"))
				.not.toBeInTheDocument();
			await expect.element(example.getByRole("link")).not.toBeInTheDocument();
		});

		it("explains routines, logging and progress", async () => {
			const screen = await render(<HomePage />);

			const features = screen.getByRole("region", {
				name: "What you can do with OpenFit",
			});
			expect(
				features
					.getByRole("heading", { level: 2 })
					.all()
					.map((heading) => heading.element().textContent),
			).toEqual([
				"Plan your training",
				"Log as you lift",
				"See what’s changing",
			]);
		});
	});

	describe("launch area", () => {
		beforeEach(signedIn);

		it("leads with Today's workouts in their existing order, each with a labeled Start", async () => {
			mockUseTodayWorkouts.mockReturnValue(
				queryResult.loaded([pushDay, coreDay]),
			);

			const screen = await render(<HomePage />);

			await expect
				.element(screen.getByRole("heading", { level: 1, name: "Dashboard" }))
				.toBeInTheDocument();
			const launch = screen.getByRole("region", { name: "Today's workouts" });
			const entries = launch.getByRole("listitem").all();
			expect(entries.map((entry) => entry.element().textContent)).toEqual([
				expect.stringContaining("Push DayPPL Split · 4 exercises · 12 sets"),
				expect.stringContaining("Core FinisherCore · 1 exercise · 1 set"),
			]);
			await expect
				.element(launch.getByRole("button", { name: "Start Push Day" }))
				.toBeEnabled();
			await expect
				.element(launch.getByRole("button", { name: "Start Core Finisher" }))
				.toBeEnabled();
			await expect
				.element(launch.getByRole("button", { name: "New workout" }))
				.toBeInTheDocument();
			await expect
				.element(launch.getByRole("link", { name: "Browse routines" }))
				.toHaveAttribute("href", "/routines");
		});

		it("starts a scheduled workout through its existing direct entry and blocks a second start meanwhile", async () => {
			let finish: (value: WorkoutSession) => void = () => {};
			mockCreateSession.mockReturnValue(
				new Promise((resolve) => {
					finish = resolve;
				}),
			);
			mockUseTodayWorkouts.mockReturnValue(
				queryResult.loaded([pushDay, coreDay]),
			);

			const screen = await render(<HomePage />);
			await userEvent.click(
				screen.getByRole("button", { name: "Start Push Day" }),
			);

			await expect
				.element(screen.getByRole("button", { name: "Start Core Finisher" }))
				.toBeDisabled();
			expect(mockCreateSession).toHaveBeenCalledExactlyOnceWith({
				templateId: "day-1",
			});
			finish(createWorkoutSession({ id: "new-session-1" }));
			await vi.waitFor(() => {
				expect(mockNavigate).toHaveBeenCalledWith({ to: "/workout" });
			});
		});

		it("shows a start failure without leaving the dashboard", async () => {
			mockCreateSession.mockRejectedValueOnce(
				new Error("Active session exists"),
			);
			mockUseTodayWorkouts.mockReturnValue(queryResult.loaded([pushDay]));

			const screen = await render(<HomePage />);
			await userEvent.click(
				screen.getByRole("button", { name: "Start Push Day" }),
			);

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
			await expect
				.element(screen.getByRole("button", { name: "Start Push Day" }))
				.toBeEnabled();
		});

		it("names the workout in progress, marks its scheduled entry and offers no concurrent start", async () => {
			mockUseCurrentSession.mockReturnValue(
				queryResult.loaded(
					createWorkoutSession({
						id: "active-1",
						name: "Push Day",
						templateId: "day-1",
					}),
				),
			);
			mockUseTodayWorkouts.mockReturnValue(
				queryResult.loaded([pushDay, coreDay]),
			);

			const screen = await render(<HomePage />);

			const launch = screen.getByRole("region", { name: "Today's workouts" });
			const current = launch.getByRole("region", { name: "In progress" });
			await expect.element(current).toBeInTheDocument();
			await expect.element(current).toMatchTextContent("Push Day");
			const [push, core] = launch.getByRole("listitem").all();
			await expect.element(push).toMatchTextContent("In progress");
			await expect.element(push.getByRole("button")).not.toBeInTheDocument();
			await expect
				.element(core.getByRole("button", { name: "Start Core Finisher" }))
				.toBeDisabled();
			await expect
				.element(
					launch.getByText(
						"Finish the active workout before starting another.",
					),
				)
				.toBeInTheDocument();
			await expect
				.element(screen.getByRole("button", { name: "New workout" }))
				.not.toBeInTheDocument();
		});

		it("offers Resume in the launch area on desktop only; phones use the shell's Resume", async () => {
			mockUseCurrentSession.mockReturnValue(
				queryResult.loaded(
					createWorkoutSession({
						id: "active-1",
						name: "Evening lift",
						templateId: null,
					}),
				),
			);

			await page.viewport(1280, 800);
			const screen = await render(<HomePage />);
			const resume = screen
				.getByRole("region", { name: "Today's workouts" })
				.getByRole("link", { name: "Resume workout" });
			await expect.element(resume).toHaveAttribute("href", "/workout");
			await expect.element(resume).toBeVisible();

			const link = resume.element();
			await page.viewport(390, 844);
			await vi.waitFor(() => expect(link.checkVisibility()).toBe(false));
			await expect
				.element(screen.getByRole("region", { name: "In progress" }))
				.toMatchTextContent("Evening lift");
		});

		it("keeps starts unavailable until the active-workout check resolves", async () => {
			mockUseCurrentSession.mockReturnValue(queryResult.loading());
			mockUseTodayWorkouts.mockReturnValue(queryResult.loaded([pushDay]));

			const screen = await render(<HomePage />);

			await expect
				.element(screen.getByRole("button", { name: "Start Push Day" }))
				.toBeDisabled();
			await expect
				.element(screen.getByRole("button", { name: "New workout" }))
				.not.toBeInTheDocument();
		});

		it("recovers inline when the active-workout check fails", async () => {
			const failed = queryResult.failed();
			mockUseCurrentSession.mockReturnValue(failed);
			mockUseTodayWorkouts.mockReturnValue(queryResult.loaded([pushDay]));

			const screen = await render(<HomePage />);

			const launch = screen.getByRole("region", { name: "Today's workouts" });
			await expect
				.element(launch.getByText("Couldn't check for a workout in progress."))
				.toBeInTheDocument();
			await expect
				.element(launch.getByRole("button", { name: "Start Push Day" }))
				.toBeDisabled();
			await userEvent.click(launch.getByRole("button", { name: "Try again" }));
			expect(failed.refetch).toHaveBeenCalledOnce();
		});

		it("distinguishes loading and failed schedules from an empty one", async () => {
			mockUseTodayWorkouts.mockReturnValue(queryResult.loading());
			const screen = await render(<HomePage />);
			const launch = screen.getByRole("region", { name: "Today's workouts" });
			await expect
				.element(
					launch.getByRole("status", { name: "Loading today's workouts" }),
				)
				.toBeInTheDocument();
			await expect
				.element(launch.getByText("No workouts scheduled for today."))
				.not.toBeInTheDocument();

			const failed = queryResult.failed();
			mockUseTodayWorkouts.mockReturnValue(failed);
			screen.rerender(<HomePage />);
			await expect
				.element(launch.getByText("Couldn't load today's workouts."))
				.toBeInTheDocument();
			await expect
				.element(launch.getByText("No workouts scheduled for today."))
				.not.toBeInTheDocument();
			await expect
				.element(launch.getByRole("button", { name: "New workout" }))
				.toBeInTheDocument();
			await userEvent.click(launch.getByRole("button", { name: "Try again" }));
			expect(failed.refetch).toHaveBeenCalledOnce();
		});

		it("separates nothing scheduled from a first workout", async () => {
			mockUseRecentSessions.mockReturnValue(
				queryResult.loaded([
					recentSession("s1", "Leg Day", "2026-04-06T17:00:00Z"),
				]),
			);
			const screen = await render(<HomePage />);
			const launch = screen.getByRole("region", { name: "Today's workouts" });
			await expect
				.element(launch.getByText("No workouts scheduled for today."))
				.toBeInTheDocument();
			await expect
				.element(launch.getByRole("button", { name: "New workout" }))
				.toBeInTheDocument();

			mockUseRecentSessions.mockReturnValue(queryResult.loaded([]));
			mockUseDashboardStats.mockReturnValue(
				queryResult.loaded({
					totalSessions: 0,
					thisWeekSessions: 0,
					currentStreak: 0,
					totalRoutines: 0,
				}),
			);
			screen.rerender(<HomePage />);
			await expect
				.element(launch.getByText("Log your first workout"))
				.toBeInTheDocument();
			await expect
				.element(
					launch.getByText(
						"Start empty, or create a routine to reuse next time.",
					),
				)
				.toBeInTheDocument();
			await expect
				.element(launch.getByRole("button", { name: "New workout" }))
				.toBeInTheDocument();
		});
	});

	describe("history, summary and progress", () => {
		beforeEach(signedIn);

		it("lists recent workouts with date, duration, sets and PR cue, opening the shared detail", async () => {
			mockUseRecentSessions.mockReturnValue(
				queryResult.loaded([
					recentSession("s1", "Leg Day", "2026-04-06T17:00:00Z", 3),
					recentSession("s2", "Pull Day", "2026-04-04T17:00:00Z", 1),
				]),
			);
			mockUseDashboardAnalytics.mockReturnValue(
				queryResult.loaded({
					...noAnalytics,
					sessionPrCounts: { s1: 2 },
					totalVolume30d: 100,
				}),
			);

			const screen = await render(<HomePage />);

			const recent = screen.getByRole("region", { name: "Recent workouts" });
			const rows = recent.getByRole("listitem").all();
			expect(rows.map((row) => row.element().textContent)).toEqual([
				"Leg DayApr 6, 2026 · 46 min · 3 sets2 PRs",
				"Pull DayApr 4, 2026 · 46 min · 1 set",
			]);
			await expect
				.element(recent.getByRole("link", { name: "View logs" }))
				.toHaveAttribute("href", "/logs");

			const leg = recent.getByRole("button", { name: /^Leg Day/ });
			await userEvent.click(leg);
			const detail = screen.getByRole("dialog", { name: "Leg Day" });
			await expect.element(detail.getByText("2 PRs")).toBeVisible();

			await detail.getByRole("button", { name: "Close" }).click();
			await expect.element(leg).toHaveFocus();
		});

		it("explains where finished workouts appear on a first visit", async () => {
			const screen = await render(<HomePage />);

			const recent = screen.getByRole("region", { name: "Recent workouts" });
			await expect
				.element(recent.getByText("No workouts yet"))
				.toBeInTheDocument();
			await expect
				.element(recent.getByText("Finished workouts will appear here."))
				.toBeInTheDocument();
			await expect
				.element(recent.getByRole("link", { name: "View logs" }))
				.not.toBeInTheDocument();
		});

		it("never shows pending or failed history as empty", async () => {
			mockUseRecentSessions.mockReturnValue(queryResult.loading());
			const screen = await render(<HomePage />);
			const recent = screen.getByRole("region", { name: "Recent workouts" });
			await expect
				.element(
					recent.getByRole("status", { name: "Loading recent workouts" }),
				)
				.toBeInTheDocument();
			await expect
				.element(recent.getByText("No workouts yet"))
				.not.toBeInTheDocument();

			const failed = queryResult.failed();
			mockUseRecentSessions.mockReturnValue(failed);
			screen.rerender(<HomePage />);
			await expect
				.element(recent.getByText("Couldn't load recent workouts."))
				.toBeInTheDocument();
			await expect
				.element(recent.getByText("No workouts yet"))
				.not.toBeInTheDocument();
			await userEvent.click(recent.getByRole("button", { name: "Try again" }));
			expect(failed.refetch).toHaveBeenCalledOnce();
		});

		it("keeps the summary metrics, without turning pending or failed data into zeros", async () => {
			const screen = await render(<HomePage />);
			const summary = screen.getByRole("region", { name: "Training summary" });
			const terms = summary.getByRole("term").all();
			const values = summary.getByRole("definition").all();
			expect(
				terms.map(
					(term, index) =>
						`${term.element().textContent}=${values[index]?.element().textContent}`,
				),
			).toEqual([
				"Sessions this week=3",
				"Total sessions=12",
				"Day streak=5",
				"Routines=4",
			]);

			mockUseDashboardStats.mockReturnValue(queryResult.loading());
			screen.rerender(<HomePage />);
			await expect
				.element(
					summary.getByRole("status", { name: "Loading training summary" }),
				)
				.toBeInTheDocument();
			await expect
				.element(summary.getByRole("definition"))
				.not.toBeInTheDocument();

			const failed = queryResult.failed();
			mockUseDashboardStats.mockReturnValue(failed);
			screen.rerender(<HomePage />);
			await expect
				.element(summary.getByText("Couldn't load your training summary."))
				.toBeInTheDocument();
			await expect
				.element(summary.getByRole("definition"))
				.not.toBeInTheDocument();
			await userEvent.click(summary.getByRole("button", { name: "Try again" }));
			expect(failed.refetch).toHaveBeenCalledOnce();
		});

		it("passes an analytics load failure and its retry to progress analytics", async () => {
			const failed = queryResult.failed();
			mockUseDashboardAnalytics.mockReturnValue(failed);

			const screen = await render(<HomePage />);

			await expect
				.element(screen.getByTestId("progress-analytics"))
				.toHaveTextContent("error");
			await userEvent.click(
				screen.getByRole("button", { name: "Retry analytics" }),
			);
			expect(failed.refetch).toHaveBeenCalledOnce();
		});

		it("reads launch, recent workouts, summary, then progress on a phone", async () => {
			mockUseRecentSessions.mockReturnValue(
				queryResult.loaded([
					recentSession("s1", "Leg Day", "2026-04-06T17:00:00Z"),
				]),
			);
			await page.viewport(390, 844);
			const screen = await render(<HomePage />);

			const boxes = [
				screen.getByRole("region", { name: "Today's workouts" }),
				screen.getByRole("region", { name: "Recent workouts" }),
				screen.getByRole("region", { name: "Training summary" }),
				screen.getByRole("region", { name: "Progress & analytics" }),
			].map((region) => region.element().getBoundingClientRect());
			for (let index = 1; index < boxes.length; index++) {
				expect(boxes[index].top).toBeGreaterThanOrEqual(
					boxes[index - 1].bottom,
				);
			}
		});

		it("places progress beside recent workouts on desktop", async () => {
			mockUseRecentSessions.mockReturnValue(
				queryResult.loaded([
					recentSession("s1", "Leg Day", "2026-04-06T17:00:00Z"),
				]),
			);
			await page.viewport(1280, 800);
			const screen = await render(<HomePage />);

			const launch = screen
				.getByRole("region", { name: "Today's workouts" })
				.element()
				.getBoundingClientRect();
			const recent = screen
				.getByRole("region", { name: "Recent workouts" })
				.element()
				.getBoundingClientRect();
			const progress = screen
				.getByRole("region", { name: "Progress & analytics" })
				.element()
				.getBoundingClientRect();
			expect(recent.top).toBeGreaterThanOrEqual(launch.bottom);
			expect(progress.left).toBeGreaterThanOrEqual(recent.right);
			expect(progress.top).toBe(recent.top);
		});
	});

	describe("a section that failed to load", () => {
		const failure = () => createJsonErrorResponse("Failed", { status: 500 });
		const { payloads, respond, renderHome } = serveDashboard();

		type Screen = Awaited<ReturnType<typeof renderHome>>;

		async function focusRetry(screen: Screen, region: string, message: string) {
			const section = screen.getByRole("region", { name: region });
			const error = section.getByText(message);
			await expect.element(error).toBeVisible();
			const retry = section.getByRole("button", { name: "Try again" });
			(retry.element() as HTMLElement).focus();
			return { section, error, retry };
		}

		const landingTarget = (
			screen: Screen,
			section: Awaited<ReturnType<typeof focusRetry>>["section"],
			region: string,
			landing: "heading" | "region",
		) =>
			landing === "heading"
				? screen.getByRole("heading", { name: region })
				: section;

		const sections = [
			[
				"/api/dashboard/today-workouts",
				"Today's workouts",
				"Couldn't load today's workouts.",
				"heading",
			],
			[
				"/api/sessions/current",
				"Today's workouts",
				"Couldn't check for a workout in progress.",
				"heading",
			],
			[
				"/api/dashboard/recent-sessions",
				"Recent workouts",
				"Couldn't load recent workouts.",
				"heading",
			],
			[
				"/api/dashboard/stats",
				"Training summary",
				"Couldn't load your training summary.",
				"region",
			],
		] as const;

		it.each(sections)(
			"keeps the focused retry while %s is refetched on window focus, then moves focus to %s",
			async (path, region, message, landing) => {
				respond[path] = failure;
				const screen = await renderHome();
				const { section, error, retry } = await focusRetry(
					screen,
					region,
					message,
				);

				const pending = Promise.withResolvers<Response>();
				respond[path] = () => pending.promise;
				regainWindowFocus();

				await expect.element(retry).toHaveAttribute("aria-disabled", "true");
				await expect.element(error).toBeVisible();
				await expect.element(retry).toHaveFocus();
				await expect
					.element(section.getByRole("status", { name: /^Loading/ }))
					.not.toBeInTheDocument();
				pending.resolve(failure());
				await expect.element(retry).toHaveAttribute("aria-disabled", "false");
				await expect.element(retry).toHaveFocus();

				delete respond[path];
				regainWindowFocus();

				await expect.element(error).not.toBeInTheDocument();
				await expect.element(retry).not.toBeInTheDocument();
				await expect
					.element(landingTarget(screen, section, region, landing))
					.toHaveFocus();
			},
		);

		it.each(sections)(
			"keeps the focused retry of %s while it waits for a connection",
			async (path, region, message, landing) => {
				respond[path] = failure;
				const screen = await renderHome();
				const { section, error, retry } = await focusRetry(
					screen,
					region,
					message,
				);

				onlineManager.setOnline(false);
				await userEvent.keyboard("{Enter}");

				await expect.element(retry).toHaveAttribute("aria-disabled", "true");
				await expect.element(error).toBeVisible();
				await expect.element(retry).toHaveFocus();
				await expect
					.element(section.getByRole("status", { name: /^Loading/ }))
					.not.toBeInTheDocument();

				delete respond[path];
				onlineManager.setOnline(true);

				await expect.element(error).not.toBeInTheDocument();
				await expect
					.element(landingTarget(screen, section, region, landing))
					.toHaveFocus();
			},
		);

		it("opens a chosen workout with an error and a retry when units could not be loaded", async () => {
			payloads["/api/lookups/units"] = {
				repetitionUnits: [],
				weightUnits: [],
			};
			respond["/api/lookups/units"] = failure;
			mockUseRecentSessions.mockReturnValue(
				queryResult.loaded([
					recentSession("s1", "Leg Day", "2026-04-06T17:00:00Z"),
				]),
			);
			const screen = await renderHome();

			await screen.getByRole("button", { name: /^Leg Day/ }).click();

			const failed = screen.getByRole("dialog", {
				name: "Workout unavailable",
			});
			await expect
				.element(failed.getByText("Couldn't load this workout."))
				.toBeVisible();

			delete respond["/api/lookups/units"];
			await failed.getByRole("button", { name: "Try again" }).click();

			const detail = screen.getByRole("dialog", { name: "Leg Day" });
			await expect
				.element(detail.getByText("1 exercises listed"))
				.toBeVisible();
		});

		it("keeps starting disabled and the retry focused through the current-workout poll", async () => {
			vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
			respond["/api/sessions/current"] = failure;
			const screen = await renderHome();
			const { error, retry } = await focusRetry(
				screen,
				"Today's workouts",
				"Couldn't check for a workout in progress.",
			);
			const start = screen.getByRole("button", { name: "Start Push Day" });
			await expect.element(start).toBeDisabled();

			const pending = Promise.withResolvers<Response>();
			respond["/api/sessions/current"] = () => pending.promise;
			await vi.advanceTimersByTimeAsync(30_000);

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect.element(start).toBeDisabled();
			await expect
				.element(screen.getByRole("button", { name: "New workout" }))
				.not.toBeInTheDocument();
			pending.resolve(createJsonSuccessResponse(null));

			await expect.element(start).toBeEnabled();
			await expect
				.element(screen.getByRole("heading", { name: "Today's workouts" }))
				.toHaveFocus();
		});

		it("offers no start when the check fails after finding no workout, until it succeeds again", async () => {
			const screen = await renderHome();
			const start = screen.getByRole("button", { name: "Start Push Day" });
			await expect.element(start).toBeEnabled();

			respond["/api/sessions/current"] = failure;
			regainWindowFocus();
			const { error, retry } = await focusRetry(
				screen,
				"Today's workouts",
				"Couldn't check for a workout in progress.",
			);
			await expect.element(start).toBeDisabled();

			const pending = Promise.withResolvers<Response>();
			respond["/api/sessions/current"] = () => pending.promise;
			await userEvent.keyboard("{Enter}");

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect.element(start).toBeDisabled();
			pending.resolve(createJsonSuccessResponse(null));

			await expect.element(start).toBeEnabled();
			await expect.element(error).not.toBeInTheDocument();
		});
	});

	describe("while the browser is offline", () => {
		const { respond, fetchMock, renderHome } = serveDashboard();

		it.each([
			[
				"Recent workouts",
				"Loading recent workouts",
				"No workouts yet",
				"No workouts yet",
			],
			[
				"Today's workouts",
				"Loading today's workouts",
				"No workouts scheduled for today.",
				"PPL Split · 4 exercises · 12 sets",
			],
			[
				"Training summary",
				"Loading training summary",
				"Couldn't load your training summary.",
				"Total sessions",
			],
		])(
			"shows %s as loading until the connection returns",
			async (region, loading, notYet, loaded) => {
				onlineManager.setOnline(false);
				const screen = await renderHome();
				const section = screen.getByRole("region", { name: region });
				const status = section.getByRole("status", { name: loading });

				await expect.element(status).toBeVisible();
				await expect.element(section.getByText(notYet)).not.toBeInTheDocument();
				expect(fetchMock).not.toHaveBeenCalled();

				onlineManager.setOnline(true);

				await expect
					.element(section.getByText(loaded, { exact: true }))
					.toBeVisible();
				await expect.element(status).not.toBeInTheDocument();
			},
		);

		it("passes progress analytics as loading until the connection returns", async () => {
			onlineManager.setOnline(false);
			const screen = await renderHome();
			const progress = screen.getByTestId("progress-analytics");

			await expect.element(progress).toHaveTextContent("loading");

			onlineManager.setOnline(true);

			await expect.element(progress).toHaveTextContent("volume:100");
		});

		it("keeps what was loaded earlier on screen, empty results included", async () => {
			respond["/api/dashboard/today-workouts"] = () =>
				createJsonSuccessResponse([]);
			const client = createTestQueryClient({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			});
			const first = await renderHome(client);
			await expect
				.element(first.getByText("Log your first workout"))
				.toBeVisible();
			await expect.element(first.getByText("Total sessions")).toBeVisible();
			await expect
				.element(first.getByTestId("progress-analytics"))
				.toHaveTextContent("volume:100");
			await first.unmount();

			// The data is stale, so returning to the dashboard pauses a refetch of it
			onlineManager.setOnline(false);
			const screen = await renderHome(client);

			await expect
				.element(screen.getByText("Log your first workout"))
				.toBeVisible();
			await expect.element(screen.getByText("No workouts yet")).toBeVisible();
			await expect.element(screen.getByText("Total sessions")).toBeVisible();
			await expect
				.element(screen.getByTestId("progress-analytics"))
				.toHaveTextContent("volume:100");
			await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
			expect(client.isFetching()).toBe(0);
			client.clear();
		});

		it("keeps starts disabled while the current-workout check waits for a connection", async () => {
			const client = createTestQueryClient();
			client.setQueryData(
				queryKeys.dashboard.todayWorkouts(new Date().getDay()),
				[pushDay],
			);
			onlineManager.setOnline(false);
			const screen = await renderHome(client);

			await expect
				.element(screen.getByRole("button", { name: "Start Push Day" }))
				.toBeDisabled();
			await expect
				.element(screen.getByRole("button", { name: "New workout" }))
				.not.toBeInTheDocument();
		});
	});
});
