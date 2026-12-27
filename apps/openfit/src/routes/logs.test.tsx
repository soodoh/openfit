import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useUnits } from "@/hooks/queries/use-lookups";
import {
	useSessions,
	useSessionsByDateRange,
} from "@/hooks/queries/use-sessions";
import type { WorkoutSessionSummary } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
	stubFetch,
} from "@/test/fetch";
import {
	createUserProfile,
	createWorkoutSession,
	createWorkoutSessionSummary,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { getRouteComponent } from "@/test/route";
import LogsRoute from "./logs";

const LogsPage = getRouteComponent(LogsRoute);

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	useCurrentSession: vi.fn<Hooks["useCurrentSession"]>(),
	useSessions: vi.fn<Hooks["useSessions"]>(),
	useSessionsByDateRange: vi.fn<Hooks["useSessionsByDateRange"]>(),
	useUnits: vi.fn<Hooks["useUnits"]>(),
	useSession: vi.fn<Hooks["useSession"]>(),
	useUserProfile: vi.fn<Hooks["useUserProfile"]>(),
	updateSession: vi.fn(),
	deleteSession: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: hooks.useCurrentSession,
	useSessions: hooks.useSessions,
	useSessionsByDateRange: hooks.useSessionsByDateRange,
	useUnits: hooks.useUnits,
	useSession: hooks.useSession,
	useUserProfile: hooks.useUserProfile,
	useUpdateSession: () => ({ mutateAsync: hooks.updateSession }),
	useDeleteSession: () => ({ mutateAsync: hooks.deleteSession }),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));

vi.mock("@/components/sessions/CreateSession", () => ({
	CreateSessionButton: () => <button type="button">New Session</button>,
}));

vi.mock("@/components/sessions/EditSessionModal", () => ({
	EditSessionModal: ({
		open,
		defaultStartDate,
		onClose,
	}: {
		open: boolean;
		defaultStartDate?: Date;
		onClose: () => void;
	}) =>
		open ? (
			<div role="dialog" aria-label="New Session">
				<p>{defaultStartDate?.toISOString()}</p>
				<button type="button" onClick={onClose}>
					Cancel new workout
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/sessions/ResumeSessionButton", () => ({
	ResumeSessionButton: () => <a href="/workout">Resume workout</a>,
}));

vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({ setGroups }: { setGroups: unknown[] }) => (
		<p>{setGroups.length} exercises listed</p>
	),
}));

const summary = (
	id: string,
	name: string,
	start: string,
	end: string | null,
	impression: number | null = null,
	notes = "",
): WorkoutSessionSummary =>
	createWorkoutSessionSummary({
		id,
		name,
		createdAt: new Date(start),
		startTime: new Date(start),
		endTime: end ? new Date(end) : null,
		impression,
		notes,
	});

const busyMonth = [
	summary("walk", "Recovery walk", "2026-05-19T19:30", "2026-05-19T19:45", 3),
	summary("push", "Push day", "2026-05-19T07:00", "2026-05-19T07:46", 4),
	summary("lower", "Lower body", "2026-05-19T17:10", "2026-05-19T18:14", 5),
	summary(
		"mobility",
		"Lunch mobility",
		"2026-05-19T12:15",
		"2026-05-19T12:32",
		null,
		"Calves felt tight",
	),
	summary("pull", "Pull day", "2026-05-22T17:45", "2026-05-22T18:37", 5),
	summary("april", "Push day", "2026-04-29T17:20", "2026-04-29T18:07", 5),
];

/** The full session behind a summary. */
const sessionFromSummary = ({
	id,
	name,
	notes,
	impression,
	startTime,
	endTime,
}: WorkoutSessionSummary) =>
	createWorkoutSession({
		id,
		name,
		notes,
		impression,
		startTime: new Date(startTime),
		endTime: endTime ? new Date(endTime) : null,
	});

describe("Logs", () => {
	beforeEach(() => {
		vi.useFakeTimers({
			toFake: ["Date"],
			// Locator retries measure elapsed time with Date.
			shouldAdvanceTime: true,
			now: new Date("2026-05-19T10:00:00"),
		});
		hooks.useCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		hooks.useSessionsByDateRange.mockReturnValue(queryResult.loaded(busyMonth));
		hooks.useSessions.mockReturnValue(queryResult.loaded([]));
		hooks.useUnits.mockReturnValue(
			queryResult.loaded({ repetitionUnits: [], weightUnits: [] }),
		);
		hooks.useSession.mockReturnValue(queryResult.disabled());
		hooks.useUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile()),
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
		vi.clearAllMocks();
	});

	it("lists every workout on the selected busy day in time order", async () => {
		const screen = await render(<LogsPage />);

		const panel = screen.getByRole("region", { name: "Tuesday, May 19" });
		await expect.element(panel.getByText("4 workouts")).toBeVisible();
		const rows = panel.getByRole("button", { name: /AM|PM/ }).elements();
		expect(rows.map((row) => row.querySelector("strong")?.textContent)).toEqual(
			["Push day", "Lunch mobility", "Lower body", "Recovery walk"],
		);
		const mobility = panel.getByRole("button", { name: /Lunch mobility/ });
		await expect
			.element(mobility)
			.toMatchTextContent("12:15 PM · 17 min · Unrated");
		await expect
			.element(
				screen.getByRole("button", { name: "Tuesday, May 19, 4 workouts" }),
			)
			.toHaveAttribute("aria-pressed", "true");
		await expect
			.element(
				screen.getByRole("button", { name: "Friday, May 22, 1 workout" }),
			)
			.toHaveAttribute("aria-pressed", "false");
		await expect
			.element(screen.getByText("5 workouts this month"))
			.toBeVisible();
		await expect
			.element(page.getByText("more", { exact: false }))
			.not.toBeInTheDocument();
	});

	it("tells an unlogged day from one whose workouts are filtered out", async () => {
		const screen = await render(<LogsPage />);

		await screen
			.getByRole("button", { name: "Wednesday, May 20, 0 workouts" })
			.click();
		const empty = screen.getByRole("region", { name: "Wednesday, May 20" });
		await expect
			.element(empty.getByText("No workouts logged on this day."))
			.toBeVisible();
		await empty
			.getByRole("button", { name: "Add workout on Wednesday, May 20" })
			.click();
		await expect
			.element(screen.getByText(new Date("2026-05-20T09:00").toISOString()))
			.toBeVisible();
		await screen.getByRole("button", { name: "Cancel new workout" }).click();

		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("pull");
		await screen
			.getByRole("button", { name: "Tuesday, May 19, 0 workouts" })
			.click();
		const filtered = screen.getByRole("region", { name: "Tuesday, May 19" });
		await expect
			.element(
				filtered.getByText("No workouts match your filters on this day."),
			)
			.toBeVisible();
		await expect
			.element(
				screen.getByRole("button", { name: "Friday, May 22, 1 workout" }),
			)
			.toBeVisible();
		await expect
			.element(screen.getByText("1 workout this month (filtered)"))
			.toBeVisible();
		await filtered.getByRole("button", { name: "Clear filters" }).click();
		await expect.element(filtered.getByText("4 workouts")).toBeVisible();
	});

	it("moves between days with the arrow keys and selects with Enter", async () => {
		const screen = await render(<LogsPage />);
		const selected = screen.getByRole("button", {
			name: "Tuesday, May 19, 4 workouts",
		});
		await expect.element(selected).toHaveAttribute("tabindex", "0");
		await expect.element(selected).toHaveAttribute("aria-current", "date");

		selected.element().focus();
		await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
		const friday = screen.getByRole("button", {
			name: "Friday, May 22, 1 workout",
		});
		await expect.element(friday).toHaveFocus();
		await userEvent.keyboard("{ArrowUp}{Home}");
		const sunday = screen.getByRole("button", {
			name: "Sunday, May 10, 0 workouts",
		});
		await expect.element(sunday).toHaveFocus();
		await expect.element(sunday).toHaveAttribute("tabindex", "0");
		await expect.element(selected).toHaveAttribute("tabindex", "-1");
		await expect.element(sunday).toHaveAttribute("aria-pressed", "false");

		await userEvent.keyboard("{Enter}");
		await expect.element(sunday).toHaveAttribute("aria-pressed", "true");
		await expect
			.element(screen.getByRole("region", { name: "Sunday, May 10" }))
			.toBeVisible();
	});

	it("selects the first day of another month, and today when Today is pressed", async () => {
		const screen = await render(<LogsPage />);

		await screen.getByRole("button", { name: "Previous month" }).click();
		await expect
			.element(screen.getByRole("heading", { name: "April 2026" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("region", { name: "Wednesday, April 1" }))
			.toBeVisible();
		expect(hooks.useSessionsByDateRange).toHaveBeenLastCalledWith(
			new Date("2026-03-29T00:00").valueOf(),
			new Date("2026-05-02T23:59:59.999").valueOf(),
			{ enabled: true, keepPrevious: true },
		);

		await screen.getByRole("button", { name: "Next month" }).click();
		await screen.getByRole("button", { name: "Next month" }).click();
		await expect
			.element(screen.getByRole("region", { name: "Monday, June 1" }))
			.toBeVisible();

		const today = screen.getByRole("button", { name: "Today", exact: true });
		await today.click();
		await expect
			.element(screen.getByRole("region", { name: "Tuesday, May 19" }))
			.toBeVisible();
		await expect.element(today).toHaveFocus();
	});

	it("filters by rating and shows the calendar while a month loads", async () => {
		const screen = await render(<LogsPage />);
		await screen.getByRole("combobox", { name: "Filter by rating" }).click();
		await page.getByRole("option", { name: "5 stars" }).click();
		const panel = screen.getByRole("region", { name: "Tuesday, May 19" });
		await expect.element(panel.getByText("1 workout")).toBeVisible();
		await expect
			.element(screen.getByText("2 workouts this month (filtered)"))
			.toBeVisible();

		hooks.useSessionsByDateRange.mockReturnValue(
			queryResult.placeholder(busyMonth),
		);
		await screen.getByRole("button", { name: "Next month" }).click();
		await expect
			.element(
				screen
					.getByRole("region", { name: "Monday, June 1" })
					.getByText("Loading workouts…"),
			)
			.toBeVisible();
	});

	it("matches search text against notes in the calendar, as List does", async () => {
		const screen = await render(<LogsPage />);
		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("calves");

		const panel = screen.getByRole("region", { name: "Tuesday, May 19" });
		await expect.element(panel.getByText("1 workout")).toBeVisible();
		await expect
			.element(panel.getByRole("button", { name: /Lunch mobility/ }))
			.toBeVisible();
		await expect
			.element(
				panel.getByRole("button", {
					name: /Push day|Lower body|Recovery walk/,
				}),
			)
			.not.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Tuesday, May 19, 1 workout" }),
			)
			.toBeVisible();
		await expect
			.element(
				screen.getByRole("button", { name: "Friday, May 22, 0 workouts" }),
			)
			.toBeVisible();
		await expect
			.element(screen.getByText("1 workout this month (filtered)"))
			.toBeVisible();

		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("zzz");
		await expect
			.element(
				screen.getByRole("button", { name: "Tuesday, May 19, 0 workouts" }),
			)
			.toBeVisible();
	});

	it("says in both views that search covers names and notes", async () => {
		const screen = await render(<LogsPage />);
		const search = screen.getByRole("searchbox", { name: "Search sessions" });
		const placeholder = "Search sessions by name or notes...";
		await expect.element(search).toHaveAttribute("placeholder", placeholder);

		await screen.getByRole("button", { name: "List" }).click();
		await expect.element(search).toHaveAttribute("placeholder", placeholder);
	});

	it("matches search text against notes in List", async () => {
		hooks.useSessions.mockReturnValue(
			queryResult.loaded(busyMonth.map(sessionFromSummary)),
		);
		const screen = await render(<LogsPage />);
		await screen.getByRole("button", { name: "List" }).click();
		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("calves");
		await expect
			.element(screen.getByText("Lunch mobility").first())
			.toBeVisible();
		await expect.element(screen.getByText("Push day")).not.toBeInTheDocument();

		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("zzz");
		await expect.element(screen.getByText("No sessions found")).toBeVisible();
	});

	it("shows List's loading, empty and filtered states", async () => {
		hooks.useSessions.mockReturnValue(queryResult.loading());
		const screen = await render(<LogsPage />);
		await screen.getByRole("button", { name: "List" }).click();
		await expect.element(screen.getByText("Loading sessions...")).toBeVisible();

		hooks.useSessions.mockReturnValue(queryResult.loaded([]));
		await screen.rerender(<LogsPage />);
		await expect.element(screen.getByText("No workout logs yet")).toBeVisible();

		hooks.useSessions.mockReturnValue(
			queryResult.loaded(busyMonth.map(sessionFromSummary)),
		);
		await screen.rerender(<LogsPage />);
		await screen
			.getByRole("searchbox", { name: "Search sessions" })
			.fill("zzz");
		await expect.element(screen.getByText("No sessions found")).toBeVisible();
		await screen.getByRole("button", { name: "Clear filters" }).last().click();
		await expect
			.element(
				screen.getByRole("heading", { name: "All workouts: 6 workouts total" }),
			)
			.toBeVisible();
	});

	describe("requests in flight and failed", () => {
		// Requests for workouts wait here until the test answers them
		let requests: Array<(response: Response) => void> = [];
		const fail = () =>
			requests.shift()?.(createJsonErrorResponse("Failed", { status: 500 }));
		const succeed = (data: unknown) =>
			requests.shift()?.(createJsonSuccessResponse(data));

		beforeEach(() => {
			requests = [];
			vi.stubGlobal(
				"fetch",
				() => new Promise<Response>((resolve) => requests.push(resolve)),
			);
			hooks.useSessions.mockImplementation(useSessions);
			hooks.useSessionsByDateRange.mockImplementation(useSessionsByDateRange);
		});

		const renderLogs = (queries?: {
			retry?: number;
			retryDelay?: number;
			gcTime?: number;
		}) =>
			render(
				<QueryClientProvider
					client={createTestQueryClient({ defaultOptions: { queries } })}
				>
					<LogsPage />
				</QueryClientProvider>,
			);

		it("shows no count until the first load settles, retries included", async () => {
			const screen = await renderLogs({ retry: 1, retryDelay: 0 });
			const day = screen.getByRole("button", {
				name: "Tuesday, May 19",
				exact: true,
			});
			const monthCount = screen.getByText("this month", { exact: false });

			await expect.element(screen.getByText("Loading workouts…")).toBeVisible();
			await expect.element(day).toMatchTextContent(/^19$/);
			await expect.element(monthCount).not.toBeInTheDocument();

			fail();
			await expect.poll(() => requests).toHaveLength(1);
			await expect.element(day).toMatchTextContent(/^19$/);
			await expect.element(monthCount).not.toBeInTheDocument();

			succeed(busyMonth);
			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();
			await expect
				.element(
					screen.getByRole("button", { name: "Tuesday, May 19, 4 workouts" }),
				)
				.toBeVisible();
		});

		it("shows no count while the first load is paused offline", async () => {
			onlineManager.setOnline(false);
			try {
				const screen = await renderLogs();

				await expect
					.element(screen.getByText("Loading workouts…"))
					.toBeVisible();
				await expect
					.element(
						screen.getByRole("button", {
							name: "Tuesday, May 19",
							exact: true,
						}),
					)
					.toBeVisible();
				await expect
					.element(screen.getByText("this month", { exact: false }))
					.not.toBeInTheDocument();
				expect(requests).toHaveLength(0);
			} finally {
				onlineManager.setOnline(true);
			}
		});

		it("shows no count for a new month until it has loaded", async () => {
			const screen = await renderLogs({ gcTime: Number.POSITIVE_INFINITY });
			succeed(busyMonth);
			const monthCount = screen.getByText("this month", { exact: false });
			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();

			await screen.getByRole("button", { name: "Previous month" }).click();

			// May stands in for April, and both grids show April 29
			await expect.element(screen.getByText("Loading workouts…")).toBeVisible();
			await expect.element(monthCount).not.toBeInTheDocument();
			await expect
				.element(
					screen.getByRole("button", {
						name: "Wednesday, April 29",
						exact: true,
					}),
				)
				.toMatchTextContent(/^29$/);

			succeed([busyMonth[5]]);
			await expect
				.element(screen.getByText("1 workout this month"))
				.toBeVisible();
			await expect
				.element(
					screen.getByRole("button", {
						name: "Wednesday, April 29, 1 workout",
					}),
				)
				.toBeVisible();

			// May is cached, so it is counted while it is refetched
			await screen.getByRole("button", { name: "Next month" }).click();
			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();
			expect(requests).toHaveLength(1);
		});

		it("gives List no total until it has loaded", async () => {
			const screen = await renderLogs();
			succeed(busyMonth);
			await screen.getByRole("button", { name: "List" }).click();

			await expect
				.element(screen.getByText("Loading sessions..."))
				.toBeVisible();
			await expect
				.element(
					screen.getByRole("heading", { name: "All workouts", exact: true }),
				)
				.toBeVisible();

			succeed(busyMonth.map(sessionFromSummary));
			await expect
				.element(
					screen.getByRole("heading", {
						name: "All workouts: 6 workouts total",
					}),
				)
				.toBeVisible();
		});

		it("shows List as loading while its first load is paused offline", async () => {
			const api = stubFetch({
				"/api/sessions": (url) =>
					createJsonSuccessResponse(url.search ? busyMonth : []),
			});
			const screen = await renderLogs();
			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();
			const calendarRequests = api.calls().length;
			const loading = screen.getByText("Loading sessions...");
			const empty = screen.getByText("No workout logs yet");
			onlineManager.setOnline(false);

			await screen.getByRole("button", { name: "List" }).click();

			await expect.element(loading).toBeVisible();
			await expect
				.element(
					screen.getByRole("heading", { name: "All workouts", exact: true }),
				)
				.toBeVisible();
			await expect.element(empty).not.toBeInTheDocument();
			expect(api.calls()).toHaveLength(calendarRequests);

			onlineManager.setOnline(true);
			await expect.element(empty).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
		});

		it("says Calendar could not load, and shows the workouts after a retry", async () => {
			const screen = await renderLogs();
			fail();

			await expect
				.element(screen.getByText("Could not load your workouts."))
				.toBeVisible();
			await expect
				.element(screen.getByText("workouts this month", { exact: false }))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByText("No workouts logged on this day."))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByText("0 workouts", { exact: false }))
				.not.toBeInTheDocument();
			const day = screen.getByRole("button", {
				name: "Tuesday, May 19",
				exact: true,
			});
			await expect.element(day).toBeVisible();

			const retry = screen.getByRole("button", {
				name: "Retry loading workouts",
			});
			await retry.click();
			await expect.element(screen.getByText("Loading workouts…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			fail();
			await expect
				.element(screen.getByText("Could not load your workouts."))
				.toBeVisible();
			await expect.element(retry).toHaveFocus();

			await retry.click();
			succeed(busyMonth);

			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("heading", { name: "Tuesday, May 19" }))
				.toHaveFocus();
		});

		it("says a month could not load without counting the month before it", async () => {
			const screen = await renderLogs();
			succeed(busyMonth);
			await expect
				.element(screen.getByText("5 workouts this month"))
				.toBeVisible();

			await screen.getByRole("button", { name: "Previous month" }).click();
			fail();

			await expect
				.element(screen.getByText("Could not load your workouts."))
				.toBeVisible();
			await expect
				.element(screen.getByText("this month", { exact: false }))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByText("No workouts logged on this day."))
				.not.toBeInTheDocument();

			const retry = screen.getByRole("button", {
				name: "Retry loading workouts",
			});
			await retry.click();
			// May stands in for April while April is requested again
			await expect.element(screen.getByText("Loading workouts…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect
				.element(screen.getByText("this month", { exact: false }))
				.not.toBeInTheDocument();
			await expect
				.element(
					screen.getByRole("button", {
						name: "Wednesday, April 29",
						exact: true,
					}),
				)
				.toBeVisible();
			succeed([busyMonth[5]]);

			await expect
				.element(screen.getByText("1 workout this month"))
				.toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
		});

		it("says List could not load, and shows the workouts after a retry", async () => {
			const screen = await renderLogs();
			succeed(busyMonth);
			await screen.getByRole("button", { name: "List" }).click();
			fail();

			await expect
				.element(screen.getByText("Could not load your workouts."))
				.toBeVisible();
			await expect
				.element(screen.getByRole("heading", { name: "All workouts" }))
				.toBeVisible();
			await expect
				.element(screen.getByText("0 workouts", { exact: false }))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByText("No workout logs yet"))
				.not.toBeInTheDocument();

			const retry = screen.getByRole("button", {
				name: "Retry loading workouts",
			});
			await retry.click();
			await expect.element(screen.getByText("Loading workouts…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect
				.element(screen.getByText("Loading sessions..."))
				.not.toBeInTheDocument();
			succeed(busyMonth.map(sessionFromSummary));

			const heading = screen.getByRole("heading", {
				name: "All workouts: 6 workouts total",
			});
			await expect.element(heading).toHaveFocus();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByText("Lunch mobility").first())
				.toBeVisible();
		});
	});

	describe("workout detail", () => {
		const annotated = (workout: WorkoutSessionSummary) =>
			sessionFromSummary({ ...workout, notes: "Calves felt tight" });
		beforeEach(() => {
			hooks.useSession.mockImplementation((id) =>
				id
					? queryResult.loaded(
							busyMonth
								.filter((workout) => workout.id === id)
								.map(annotated)
								.at(0),
						)
					: queryResult.disabled(),
			);
			hooks.useSessions.mockReturnValue(
				queryResult.loaded(busyMonth.map(annotated)),
			);
			hooks.updateSession.mockResolvedValue(createWorkoutSession());
		});

		it("opens the same detail from the day panel and from List", async () => {
			const screen = await render(<LogsPage />);
			const panel = screen.getByRole("region", { name: "Tuesday, May 19" });

			await panel.getByRole("button", { name: /Recovery walk/ }).click();
			let detail = screen.getByRole("dialog", { name: "Recovery walk" });
			await expect
				.element(detail.getByText("Tuesday, May 19, 2026 · 7:30 PM"))
				.toBeVisible();
			await expect.element(detail.getByText("15 min")).toBeVisible();
			await expect.element(detail.getByText("Calves felt tight")).toBeVisible();
			await detail.getByRole("button", { name: "Close" }).click();
			await expect
				.element(panel.getByRole("button", { name: /Recovery walk/ }))
				.toHaveFocus();

			await screen.getByRole("button", { name: "List" }).click();
			await screen
				.getByRole("listitem")
				.filter({ hasText: "Recovery walk" })
				.getByRole("button")
				.click();
			detail = screen.getByRole("dialog", { name: "Recovery walk" });
			await expect
				.element(detail.getByRole("button", { name: "Edit workout" }))
				.toBeVisible();
		});

		it("opens with an error and a retry when units could not be loaded", async () => {
			let available = false;
			vi.stubGlobal("fetch", async () =>
				available
					? createJsonSuccessResponse({
							repetitionUnits: [],
							weightUnits: [],
						})
					: createJsonErrorResponse("Failed", { status: 500 }),
			);
			hooks.useUnits.mockImplementation(useUnits);
			const screen = await render(
				<QueryClientProvider client={createTestQueryClient()}>
					<LogsPage />
				</QueryClientProvider>,
			);
			const row = screen.getByRole("button", { name: /Push day/ });

			await row.click();

			const failed = screen.getByRole("dialog", {
				name: "Workout unavailable",
			});
			await expect
				.element(failed.getByText("Couldn't load this workout."))
				.toBeVisible();

			available = true;
			await failed.getByRole("button", { name: "Try again" }).click();

			const detail = screen.getByRole("dialog", { name: "Push day" });
			await expect
				.element(detail.getByText("0 exercises listed"))
				.toBeVisible();

			await detail.getByRole("button", { name: "Close" }).click();
			await expect.element(row).toHaveFocus();
		});

		it("edits in place and returns to the same detail on Save or Cancel", async () => {
			const screen = await render(<LogsPage />);
			await screen
				.getByRole("region", { name: "Tuesday, May 19" })
				.getByRole("button", { name: /Lower body/ })
				.click();

			await screen.getByRole("button", { name: "Edit workout" }).click();
			const form = screen.getByRole("dialog", { name: "Edit workout" });
			await expect
				.element(form.getByRole("textbox", { name: "Workout name" }))
				.toHaveFocus();
			await expect
				.element(screen.getByRole("dialog"))
				.toHaveAccessibleName("Edit workout");
			await form.getByRole("button", { name: "Cancel" }).click();
			await expect
				.element(screen.getByRole("button", { name: "Edit workout" }))
				.toHaveFocus();
			expect(hooks.updateSession).not.toHaveBeenCalled();

			await screen.getByRole("button", { name: "Edit workout" }).click();
			await form.getByRole("textbox", { name: "Workout name" }).fill("Leg day");
			await form.getByRole("radio", { name: "3 stars" }).click();
			await form.getByRole("textbox", { name: /Notes/ }).fill("Heavy squats");
			await form.getByRole("button", { name: "Save workout" }).click();

			expect(hooks.updateSession).toHaveBeenCalledWith({
				id: "lower",
				name: "Leg day",
				notes: "Heavy squats",
				impression: 3,
				startTime: new Date("2026-05-19T17:10").valueOf(),
				endTime: new Date("2026-05-19T18:14").valueOf(),
			});
			await expect
				.element(screen.getByRole("button", { name: "Edit workout" }))
				.toHaveFocus();
			await expect
				.element(screen.getByRole("dialog", { name: "Lower body" }))
				.toBeVisible();
		});

		it("keeps the day selected and focuses its panel when an edit moves the workout away", async () => {
			const screen = await render(<LogsPage />);
			await screen
				.getByRole("button", { name: "Wednesday, May 13, 0 workouts" })
				.click();
			await screen.getByRole("button", { name: "Next month" }).click();
			await screen.getByRole("button", { name: "Today", exact: true }).click();
			await screen
				.getByRole("searchbox", { name: "Search sessions" })
				.fill("o");
			const panel = screen.getByRole("region", { name: "Tuesday, May 19" });
			await panel.getByRole("button", { name: /Recovery walk/ }).click();
			await screen.getByRole("button", { name: "Edit workout" }).click();
			const form = screen.getByRole("dialog", { name: "Edit workout" });
			await form.getByLabelText("Start date").fill("2026-05-20");
			await form.getByLabelText("End date").fill("2026-05-20");
			hooks.updateSession.mockImplementation(async () => {
				hooks.useSessionsByDateRange.mockReturnValue(
					queryResult.loaded(
						busyMonth.map((workout) =>
							workout.id === "walk"
								? {
										...workout,
										startTime: new Date("2026-05-20T19:30").toISOString(),
									}
								: workout,
						),
					),
				);
				return createWorkoutSession();
			});
			await form.getByRole("button", { name: "Save workout" }).click();
			await screen.getByRole("button", { name: "Close" }).click();

			await expect
				.element(panel.getByRole("heading", { name: "Tuesday, May 19" }))
				.toHaveFocus();
			await expect.element(panel.getByText("2 workouts")).toBeVisible();
			await expect
				.element(
					screen.getByRole("button", { name: "Wednesday, May 20, 1 workout" }),
				)
				.toBeVisible();
			await expect
				.element(screen.getByRole("searchbox", { name: "Search sessions" }))
				.toHaveValue("o");
			await expect
				.element(screen.getByRole("heading", { name: "May 2026" }))
				.toBeVisible();
		});
	});
});
