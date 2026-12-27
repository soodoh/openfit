import {
	onlineManager,
	type QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useRoutines } from "@/hooks/queries/use-routines";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { Routine } from "@/lib/types";
import {
	setInView,
	settle,
	useEndOfList,
	useUnreachedEndOfList,
} from "@/test/end-of-list";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createRoutine, createWorkoutSession } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { getRouteComponent } from "@/test/route";
import RoutinesRoute from "./routines";

const RoutinesPage = getRouteComponent(RoutinesRoute);

const hooks = vi.hoisted(() => ({
	fetchNextPage: vi.fn(),
	useCurrentSession: vi.fn(),
	useInView: vi.fn(),
	useRoutines: vi.fn(),
	createSession: vi.fn(),
	navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useNavigate: () => hooks.navigate,
}));

vi.mock("@/components/routines/CreateRoutine", () => ({
	CreateRoutine: () => <button type="button">New routine</button>,
}));

vi.mock("@/components/routines/RoutineBuilder", () => ({
	RoutineBuilder: ({
		open,
		routine,
		onDeleted,
	}: {
		open: boolean;
		routine: { name: string };
		onDeleted: () => void;
	}) =>
		open ? (
			<div role="dialog" aria-label={`Build ${routine.name}`}>
				<button type="button" onClick={onDeleted}>
					Finish deleting
				</button>
			</div>
		) : null,
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: () => hooks.useCurrentSession(),
	useInView: () => hooks.useInView(),
	useRoutines: (...args: unknown[]) => hooks.useRoutines(...args),
	useCreateSession: () => ({ mutateAsync: hooks.createSession }),
}));

const strength = createRoutine({
	id: "strength",
	name: "Strength foundations",
	description: "A four-day rotation for simple, repeatable strength work.",
	updatedAt: new Date("2026-04-08T12:00:00Z"),
	routineDays: [
		{
			id: "upper",
			description: "Upper body · Push + pull",
			weekdays: [1, 4],
		},
		{ id: "lower", description: "Lower body · Squat focus" },
	],
});

const draft = createRoutine({
	id: "draft",
	name: "Next block draft",
	description: null,
	updatedAt: new Date("2026-04-08T12:00:00Z"),
});

/** A check that succeeded and found no workout in progress. */
const noWorkout = { data: undefined, dataUpdatedAt: 1 };

function listRoutines(page: Routine[]) {
	hooks.useRoutines.mockReturnValue({
		data: { pages: [{ page }] },
		isPending: false,
		fetchNextPage: hooks.fetchNextPage,
		hasNextPage: false,
		isFetchingNextPage: false,
	});
}

describe("routines route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		hooks.useCurrentSession.mockReturnValue(noWorkout);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		hooks.createSession.mockResolvedValue(createWorkoutSession());
		listRoutines([]);
	});

	it("shows a skeleton while routines are loading", async () => {
		hooks.useRoutines.mockReturnValue({
			data: undefined,
			isPending: true,
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		});

		await render(<RoutinesPage />);

		expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
	});

	it("renders the empty state when there are no routines", async () => {
		const screen = await render(<RoutinesPage />);

		await expect
			.element(screen.getByText("No routines yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText(/Create your first workout routine/i))
			.toBeInTheDocument();
	});

	it("lists each named day with its schedule and a labeled Start", async () => {
		listRoutines([strength, draft]);
		const screen = await render(<RoutinesPage />);

		const panel = screen.getByRole("article", {
			name: "Strength foundations",
		});
		await expect
			.element(panel.getByText(strength.description ?? ""))
			.toBeVisible();
		await expect.element(panel.getByText("2 days")).toBeVisible();
		await expect
			.element(panel.getByText("Upper body · Push + pull", { exact: false }))
			.toBeVisible();
		await expect.element(panel.getByText("Mon · Thu")).toBeVisible();
		await expect.element(panel.getByText("Unscheduled")).toBeVisible();
		await expect
			.element(
				panel.getByRole("button", { name: "Start Lower body · Squat focus" }),
			)
			.toBeEnabled();
		await expect
			.element(
				panel.getByRole("button", {
					name: "Build routine: Strength foundations",
				}),
			)
			.toBeVisible();

		const empty = screen.getByRole("article", { name: "Next block draft" });
		await expect.element(empty.getByText("0 days")).toBeVisible();
		await expect.element(empty.getByText("No workout days yet")).toBeVisible();
		await expect
			.element(
				empty.getByRole("button", { name: "Set up routine: Next block draft" }),
			)
			.toBeVisible();
		await expect
			.element(screen.getByText("2 routines total"))
			.toBeInTheDocument();
	});

	it("starts exactly the chosen day and opens the workout", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		await userEvent.click(
			screen.getByRole("button", { name: "Start Lower body · Squat focus" }),
		);

		await vi.waitFor(() => {
			expect(hooks.createSession).toHaveBeenCalledWith({
				templateId: "lower",
			});
			expect(hooks.navigate).toHaveBeenCalledWith({
				to: "/workout",
				state: { workoutOrigin: "/routines" },
			});
		});
		expect(hooks.createSession).toHaveBeenCalledTimes(1);
	});

	it("reports a failed start and lets the lifter try again", async () => {
		hooks.createSession.mockRejectedValueOnce(new Error("Server unavailable"));
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);
		const start = screen.getByRole("button", {
			name: "Start Lower body · Squat focus",
		});

		await userEvent.click(start);

		await vi.waitFor(() =>
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Couldn't start the workout",
					description: "Server unavailable",
				}),
			]),
		);
		expect(hooks.navigate).not.toHaveBeenCalled();
		await expect.element(start).toBeEnabled();
	});

	it("explains why Start is disabled during a workout and leaves Resume to the shell", async () => {
		hooks.useCurrentSession.mockReturnValue({
			data: createWorkoutSession({ id: "active", name: "Push day" }),
			dataUpdatedAt: 1,
		});
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		const start = screen.getByRole("button", {
			name: "Start Upper body · Push + pull",
		});
		await expect.element(start).toBeDisabled();
		await expect
			.element(start)
			.toHaveAccessibleDescription(
				"A workout is in progress. Finish it or resume it before starting another day.",
			);
		await expect
			.element(screen.getByRole("link", { name: /resume/i }))
			.not.toBeInTheDocument();
		await userEvent.click(start, { force: true });
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("opens the builder separately from Start", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		await userEvent.click(
			screen.getByRole("button", {
				name: "Build routine: Strength foundations",
			}),
		);

		await expect
			.element(
				screen.getByRole("dialog", { name: "Build Strength foundations" }),
			)
			.toBeInTheDocument();
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("returns focus to the page heading once a deleted routine's builder closes", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);
		await userEvent.click(
			screen.getByRole("button", {
				name: "Build routine: Strength foundations",
			}),
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Finish deleting" }),
		);

		await expect
			.element(screen.getByRole("heading", { name: "Routines", level: 1 }))
			.toHaveFocus();
	});

	it("fetches the next page when the sentinel enters view", async () => {
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: true });
		hooks.useRoutines.mockReturnValue({
			data: { pages: [{ page: [strength] }] },
			isPending: false,
			fetchNextPage: hooks.fetchNextPage,
			fetchStatus: "idle",
			hasNextPage: true,
			isFetchingNextPage: false,
		});

		const screen = await render(<RoutinesPage />);

		await expect
			.element(screen.getByRole("button", { name: "New routine" }))
			.toBeInTheDocument();
		await vi.waitFor(() => {
			expect(hooks.fetchNextPage).toHaveBeenCalledTimes(1);
		});
	});

	it("shows the search empty state without paging when no routines match", async () => {
		hooks.useRoutines.mockImplementation((args: { search?: string }) => ({
			data: { pages: [{ page: args.search ? [] : [strength] }] },
			isPending: false,
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		}));

		const screen = await render(<RoutinesPage />);

		await screen
			.getByRole("searchbox", { name: "Search routines" })
			.fill("missing");

		await expect
			.element(screen.getByText("No routines found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText('No routines match "missing"'))
			.toBeInTheDocument();
		expect(hooks.fetchNextPage).not.toHaveBeenCalled();
	});
});

describe("routines route when routines fail to load", () => {
	const fetchRoutines = vi.fn<(url: string) => Promise<Response>>();
	const retry = page.getByRole("button", { name: "Retry loading routines" });
	const error = page.getByText("Could not load your routines.");

	const failure = () => Promise.resolve(createJsonErrorResponse("Unavailable"));
	const success = (routines: Routine[], continueCursor: string | null = null) =>
		Promise.resolve(
			createJsonSuccessResponse({
				page: routines,
				isDone: continueCursor === null,
				continueCursor,
			}),
		);

	async function renderPage() {
		const queryClient = createTestQueryClient();
		await render(
			<QueryClientProvider client={queryClient}>
				<RoutinesPage />
			</QueryClientProvider>,
		);
		return queryClient;
	}

	/** The state of the only query the page makes through the client. */
	const routinesState = (queryClient: QueryClient) =>
		queryClient.getQueryCache().getAll()[0]?.state;

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("fetch", fetchRoutines);
		fetchRoutines.mockReset().mockImplementation(failure);
		hooks.useCurrentSession.mockReturnValue(noWorkout);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		hooks.useRoutines.mockImplementation(useRoutines);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("shows an error with a retry instead of the empty state", async () => {
		await renderPage();

		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect
			.element(page.getByText("No routines yet"))
			.not.toBeInTheDocument();
	});

	const heading = page.getByRole("heading", { name: "Routines", level: 1 });
	const searchField = page.getByRole("searchbox", { name: "Search routines" });
	const noMatches = page.getByText("No routines found");
	const listed = page.getByRole("article", { name: "Strength foundations" });

	it("lists the routines after a retry and moves focus to the search field", async () => {
		await renderPage();
		await expect.element(retry).toBeVisible();

		const response = Promise.withResolvers<Response>();
		fetchRoutines.mockImplementation(() => response.promise);
		await userEvent.click(retry);

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(retry).toHaveFocus();
		await expect.element(page.getByText("Loading routines…")).toBeVisible();
		expect(document.querySelector(".animate-pulse")).not.toBeInTheDocument();

		response.resolve(await success([strength]));

		await expect.element(listed).toBeVisible();
		await expect.element(searchField).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
	});

	it("shows the empty state after a retry and moves focus to the heading", async () => {
		await renderPage();
		await expect.element(retry).toBeVisible();

		fetchRoutines.mockImplementation(() => success([]));
		await userEvent.click(retry);

		await expect.element(page.getByText("No routines yet")).toBeVisible();
		await expect.element(heading).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	/** Lists the routines, then searches for "leg" while the request fails. */
	async function searchAndFail() {
		fetchRoutines.mockImplementation((url) =>
			url.includes("search=") ? failure() : success([strength]),
		);
		const queryClient = await renderPage();
		await searchField.fill("leg");
		await expect.element(retry).toBeVisible();
		return queryClient;
	}

	it("shows the error in place of no matches and keeps the search field", async () => {
		await searchAndFail();

		await expect.element(error).toBeVisible();
		await expect.element(noMatches).not.toBeInTheDocument();
		await expect.element(searchField).toHaveValue("leg");
		await expect.element(searchField).toHaveFocus();
	});

	it("shows no matches after a retried search and moves focus to the search field", async () => {
		await searchAndFail();

		fetchRoutines.mockImplementation(() => success([]));
		await userEvent.click(retry);

		await expect.element(noMatches).toBeVisible();
		await expect.element(searchField).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("drops a failed search's error when the search changes", async () => {
		await searchAndFail();

		fetchRoutines.mockImplementation(() => new Promise<Response>(() => {}));
		await searchField.fill("legs");

		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(noMatches).not.toBeInTheDocument();
		expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
	});

	it("drops a pending retry when the search changes", async () => {
		await searchAndFail();
		const retried = Promise.withResolvers<Response>();
		fetchRoutines.mockImplementation(() => retried.promise);
		await userEvent.click(retry);
		await expect.element(page.getByText("Loading routines…")).toBeVisible();

		const next = Promise.withResolvers<Response>();
		fetchRoutines.mockImplementation(() => next.promise);
		await searchField.fill("legs");

		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(page.getByText("Loading routines…"))
			.not.toBeInTheDocument();
		expect(document.querySelector(".animate-pulse")).toBeInTheDocument();

		retried.resolve(await failure());
		next.resolve(await success([]));

		await expect.element(noMatches).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(searchField).toHaveFocus();
	});

	it("keeps the listed routines when a background refetch fails", async () => {
		fetchRoutines.mockImplementation(() => success([strength]));
		const queryClient = await renderPage();
		await expect.element(listed).toBeVisible();

		fetchRoutines.mockImplementation(failure);
		await queryClient.refetchQueries();

		expect(routinesState(queryClient)?.status).toBe("error");
		await expect.element(listed).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
	});
});

describe("routines route when a further page cannot be loaded", () => {
	const fetchRoutines = vi.fn<(url: string) => Promise<Response>>();
	const error = page.getByText("Could not load more routines.");
	const loading = page.getByText("Loading more routines…");
	const retry = page.getByRole("button", {
		name: "Retry loading more routines",
	});
	const searchField = page.getByRole("searchbox", { name: "Search routines" });
	const listed = page.getByRole("article", { name: "Strength foundations" });
	const appended = page.getByRole("article", { name: "Next block draft" });

	const success = (routines: Routine[], continueCursor: string | null = null) =>
		createJsonSuccessResponse({
			page: routines,
			isDone: continueCursor === null,
			continueCursor,
		});
	const failure = () => createJsonErrorResponse("Unavailable");

	/** Answers the requests for a further page. The first page always loads. */
	let nextPageResponse: (cursor: string) => Response | Promise<Response>;
	const nextPageRequests = () =>
		fetchRoutines.mock.calls.filter(([url]) => url.includes("cursor=")).length;
	async function renderPage() {
		const queryClient = createTestQueryClient({
			defaultOptions: { queries: { gcTime: 60_000 } },
		});
		await render(
			<QueryClientProvider client={queryClient}>
				<RoutinesPage />
			</QueryClientProvider>,
		);
		return queryClient;
	}

	async function renderFailedNextPage() {
		const queryClient = await renderPage();
		await expect.element(error).toBeVisible();
		return queryClient;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("fetch", fetchRoutines);
		nextPageResponse = failure;
		fetchRoutines
			.mockReset()
			.mockImplementation(async (url) =>
				url.includes("cursor=")
					? nextPageResponse(
							new URL(url, "http://openfit.test").searchParams.get("cursor") ??
								"",
						)
					: success([strength], "second"),
			);
		hooks.useCurrentSession.mockReturnValue(noWorkout);
		hooks.useInView.mockImplementation(useEndOfList);
		hooks.useRoutines.mockImplementation(useRoutines);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("asks for the page once, keeps the listed routines and offers a retry", async () => {
		await renderFailedNextPage();

		await expect.element(listed).toBeVisible();
		await expect.element(retry).toBeVisible();
		await settle();
		expect(nextPageRequests()).toBe(1);

		setInView(false);
		await settle();
		setInView(true);
		await settle();

		expect(nextPageRequests()).toBe(1);
		await expect.element(error).toBeVisible();
	});

	it("appends the retried page, moves focus to it and resumes loading on scroll", async () => {
		await renderFailedNextPage();
		const response = Promise.withResolvers<Response>();
		const third = Promise.withResolvers<Response>();
		nextPageResponse = (cursor) =>
			cursor === "second" ? response.promise : third.promise;

		await retry.click();

		await expect.element(loading).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");

		response.resolve(success([draft], "third"));

		await expect.element(appended).toBeVisible();
		await expect.element(listed).toBeVisible();
		await expect
			.element(
				appended.getByRole("button", {
					name: "Set up routine: Next block draft",
				}),
			)
			.toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await vi.waitFor(() => expect(nextPageRequests()).toBe(3));
		third.resolve(success([]));
	});

	it("shows the error again, without asking again, when the retry fails", async () => {
		await renderFailedNextPage();

		await retry.click();

		await vi.waitFor(() => expect(nextPageRequests()).toBe(2));
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await settle();
		expect(nextPageRequests()).toBe(2);
		await expect.element(listed).toBeVisible();
	});

	it("keeps the error through a refetch of the listed routines", async () => {
		const queryClient = await renderFailedNextPage();

		await queryClient.refetchQueries();
		await settle();

		expect(nextPageRequests()).toBe(1);
		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();

		fetchRoutines.mockImplementation(async () => failure());
		await queryClient.refetchQueries();
		await settle();

		expect(nextPageRequests()).toBe(1);
		await expect.element(error).toBeVisible();
		await expect.element(listed).toBeVisible();
	});

	it("offers Retry again when a refetch cancels the retried request", async () => {
		const queryClient = await renderFailedNextPage();
		nextPageResponse = () => Promise.withResolvers<Response>().promise;
		await retry.click();
		await expect.element(loading).toBeVisible();

		// As saving or deleting a routine does
		await queryClient.invalidateQueries();

		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await settle();
		expect(nextPageRequests()).toBe(2);
	});

	it("moves focus to the last routine when a refetch leaves no further page", async () => {
		const queryClient = await renderPage();
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();
		fetchRoutines.mockImplementation(async () => success([strength, draft]));

		await queryClient.refetchQueries();

		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(
				appended.getByRole("button", {
					name: "Set up routine: Next block draft",
				}),
			)
			.toHaveFocus();
		expect(nextPageRequests()).toBe(1);
	});

	/**
	 * A refetch of the listed routines fails before the end of the list is
	 * reached, which leaves the query in error. The next page is then held.
	 */
	async function renderFailedRefetch() {
		hooks.useInView.mockImplementation(useUnreachedEndOfList);
		const queryClient = await renderPage();
		await expect.element(listed).toBeVisible();
		const answer = fetchRoutines.getMockImplementation();
		fetchRoutines.mockImplementation(async () => failure());
		await queryClient.refetchQueries();
		expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe("error");
		if (answer) fetchRoutines.mockImplementation(answer);
		const response = Promise.withResolvers<Response>();
		nextPageResponse = () => response.promise;
		return { queryClient, response };
	}

	async function expectNoNextPageFailure() {
		await settle();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	}

	it("loads a further page after a failed refetch without calling it failed", async () => {
		const { response } = await renderFailedRefetch();

		setInView(true);

		await vi.waitFor(() => expect(nextPageRequests()).toBe(1));
		await expectNoNextPageFailure();
		expect(document.querySelector(".animate-spin")).toBeInTheDocument();

		response.resolve(success([draft]));

		await expect.element(appended).toBeVisible();
	});

	it("does not call a page failed while it waits for the network", async () => {
		await renderFailedRefetch();
		onlineManager.setOnline(false);
		try {
			setInView(true);

			await expectNoNextPageFailure();
		} finally {
			onlineManager.setOnline(true);
		}
		await vi.waitFor(() => expect(nextPageRequests()).toBe(1));
	});

	it("asks again for a page that a refetch cancelled after an earlier failed one", async () => {
		const { queryClient } = await renderFailedRefetch();
		setInView(true);
		await vi.waitFor(() => expect(nextPageRequests()).toBe(1));

		await queryClient.invalidateQueries();

		await vi.waitFor(() => expect(nextPageRequests()).toBe(2));
		await expectNoNextPageFailure();
	});

	it("leaves the error behind when the search changes", async () => {
		await renderFailedNextPage();
		fetchRoutines.mockImplementation(async () => success([draft]));

		await searchField.fill("draft");

		await expect.element(appended).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});
});

describe("routines route while the browser is offline", () => {
	const fetchRoutines = vi.fn<(url: string) => Promise<Response>>();
	const heading = page.getByRole("heading", { name: "Routines", level: 1 });
	const searchField = page.getByRole("searchbox", { name: "Search routines" });
	const noRoutines = page.getByText("No routines yet");
	const noMatches = page.getByText("No routines found");
	const listed = page.getByRole("article", { name: "Strength foundations" });
	const skeleton = () => document.querySelector(".animate-pulse");

	const success = (routines: Routine[]) =>
		Promise.resolve(
			createJsonSuccessResponse({
				page: routines,
				isDone: true,
				continueCursor: null,
			}),
		);

	const renderPage = (queryClient = createTestQueryClient()) =>
		render(
			<QueryClientProvider client={queryClient}>
				<RoutinesPage />
			</QueryClientProvider>,
		);

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("fetch", fetchRoutines);
		fetchRoutines.mockReset();
		hooks.useCurrentSession.mockReturnValue(noWorkout);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		hooks.useRoutines.mockImplementation(useRoutines);
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	it.each([
		["the fetched routines", [strength], listed],
		["that there are none", [], noRoutines],
	])(
		"keeps the first load as loading until the connection returns and shows %s",
		async (_, routines, loaded) => {
			fetchRoutines.mockImplementation(() => success(routines));
			onlineManager.setOnline(false);
			await renderPage();

			await expect.element(heading).toBeVisible();
			expect(skeleton()).toBeInTheDocument();
			await expect.element(noRoutines).not.toBeInTheDocument();
			expect(fetchRoutines).not.toHaveBeenCalled();

			onlineManager.setOnline(true);

			await expect.element(loaded).toBeVisible();
			expect(skeleton()).not.toBeInTheDocument();
		},
	);

	it.each([
		["the matches", [strength], listed],
		["that there are none", [], noMatches],
	])(
		"keeps a new search as loading until the connection returns and shows %s",
		async (_, matches, loaded) => {
			fetchRoutines.mockImplementation((url) =>
				success(url.includes("search=") ? matches : [strength]),
			);
			await renderPage();
			await expect.element(listed).toBeVisible();

			onlineManager.setOnline(false);
			await searchField.fill("leg");

			await expect.element(listed).not.toBeInTheDocument();
			expect(skeleton()).toBeInTheDocument();
			await expect.element(noMatches).not.toBeInTheDocument();
			await expect.element(noRoutines).not.toBeInTheDocument();
			expect(fetchRoutines).toHaveBeenCalledTimes(1);

			onlineManager.setOnline(true);

			await expect.element(loaded).toBeVisible();
			expect(skeleton()).not.toBeInTheDocument();
		},
	);

	it.each([
		["routines", [strength], listed],
		["an empty result", [], noRoutines],
	])("still shows %s loaded earlier", async (_, routines, loaded) => {
		fetchRoutines.mockImplementation(() => success(routines));
		const queryClient = createTestQueryClient({
			defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
		});
		const first = await renderPage(queryClient);
		await expect.element(loaded).toBeVisible();
		await first.unmount();

		// The data is stale, so coming back pauses a refetch of it
		onlineManager.setOnline(false);
		await renderPage(queryClient);

		await expect.element(loaded).toBeVisible();
		expect(skeleton()).not.toBeInTheDocument();
		expect(fetchRoutines).toHaveBeenCalledTimes(1);
		queryClient.clear();
	});
});

describe("routines route when the check for a workout in progress fails or is pending", () => {
	const fetchCurrent = vi.fn<() => Promise<Response>>();
	const retry = page.getByRole("button", { name: "Retry workout check" });
	const error = page.getByText("Could not check for a workout in progress.");
	const checking = page.getByText("Checking for a workout in progress…");
	const activeNote = page.getByText("A workout is in progress.", {
		exact: false,
	});
	const heading = page.getByRole("heading", { name: "Routines", level: 1 });
	const starts = [
		page.getByRole("button", { name: "Start Upper body · Push + pull" }),
		page.getByRole("button", { name: "Start Lower body · Squat focus" }),
	];

	const failure = () => Promise.resolve(createJsonErrorResponse("Unavailable"));
	const success = (session: ReturnType<typeof createWorkoutSession> | null) =>
		Promise.resolve(createJsonSuccessResponse(session));

	async function renderPage() {
		const queryClient = createTestQueryClient();
		await render(
			<QueryClientProvider client={queryClient}>
				<RoutinesPage />
			</QueryClientProvider>,
		);
		return queryClient;
	}

	const checkStatus = (queryClient: QueryClient) =>
		queryClient.getQueryCache().getAll()[0]?.state.status;

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("fetch", fetchCurrent);
		fetchCurrent.mockReset().mockImplementation(failure);
		hooks.useCurrentSession.mockImplementation(useCurrentSession);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		listRoutines([strength]);
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	it.each([
		["is still loading", true],
		["is paused offline", false],
	])("lets no day start while the first check %s", async (_, online) => {
		fetchCurrent.mockImplementation(() => new Promise<Response>(() => {}));
		onlineManager.setOnline(online);
		await renderPage();

		await expect.element(checking).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		for (const start of starts) {
			await expect.element(start).toBeDisabled();
			await expect
				.element(start)
				.toHaveAccessibleDescription("Checking for a workout in progress…");
			await userEvent.click(start, { force: true });
		}
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("allows a start once the first check finds no workout", async () => {
		const response = Promise.withResolvers<Response>();
		fetchCurrent.mockImplementation(() => response.promise);
		await renderPage();
		await expect.element(starts[0]).toBeDisabled();

		response.resolve(await success(null));

		await expect.element(starts[0]).toBeEnabled();
		await expect.element(starts[0]).not.toHaveAccessibleDescription();
		await expect.element(checking).not.toBeInTheDocument();
	});

	it("shows an error with a retry and lets no day start", async () => {
		await renderPage();

		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect.element(activeNote).not.toBeInTheDocument();
		for (const start of starts) {
			await expect.element(start).toBeDisabled();
			await expect
				.element(start)
				.toHaveAccessibleDescription(
					"Could not check for a workout in progress.",
				);
			await userEvent.click(start, { force: true });
		}
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("keeps the retry, and Start unavailable, while the check is polled again", async () => {
		const queryClient = await renderPage();
		await expect.element(retry).toBeVisible();

		fetchCurrent.mockImplementation(() => new Promise<Response>(() => {}));
		void queryClient.refetchQueries();

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(starts[0]).toBeDisabled();
	});

	it("allows a start after a retry finds no workout, and moves focus to the heading", async () => {
		await renderPage();
		await expect.element(retry).toBeVisible();

		const response = Promise.withResolvers<Response>();
		fetchCurrent.mockImplementation(() => response.promise);
		await userEvent.click(retry);

		await expect.element(checking).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(starts[0]).toBeDisabled();

		response.resolve(await success(null));

		await expect.element(starts[0]).toBeEnabled();
		await expect.element(starts[0]).not.toHaveAccessibleDescription();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(checking).not.toBeInTheDocument();
		await expect.element(heading).toHaveFocus();
	});

	it("shows the workout in progress after a retry finds one", async () => {
		await renderPage();
		await expect.element(retry).toBeVisible();

		fetchCurrent.mockImplementation(() => success(createWorkoutSession()));
		await userEvent.click(retry);

		await expect.element(activeNote).toBeVisible();
		await expect.element(starts[0]).toBeDisabled();
		await expect
			.element(starts[0])
			.toHaveAccessibleDescription(
				"A workout is in progress. Finish it or resume it before starting another day.",
			);
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
	});

	it.each([
		["no workout", null, true],
		["a workout", createWorkoutSession(), false],
	])(
		"changes nothing when a refetch fails after finding %s",
		async (_, session, startable) => {
			fetchCurrent.mockImplementation(() => success(session));
			const queryClient = await renderPage();
			await vi.waitFor(() => expect(checkStatus(queryClient)).toBe("success"));

			fetchCurrent.mockImplementation(failure);
			await queryClient.refetchQueries();

			expect(checkStatus(queryClient)).toBe("error");
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(error).not.toBeInTheDocument();
			if (startable) {
				await expect.element(starts[0]).toBeEnabled();
				await expect.element(activeNote).not.toBeInTheDocument();
			} else {
				await expect.element(starts[0]).toBeDisabled();
				await expect.element(activeNote).toBeVisible();
			}
		},
	);
});
