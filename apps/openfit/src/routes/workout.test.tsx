import type { RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createWorkoutSession } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { getRouteComponent } from "@/test/route";
import WorkoutRoute from "./workout";

const WorkoutPage = getRouteComponent(WorkoutRoute);

const mockNavigate = vi.fn();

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
		headingRef,
		onFinishOpenChange,
	}: {
		session: { id: string };
		headingRef: RefObject<HTMLHeadingElement | null>;
		onFinishOpenChange: (open: boolean) => void;
	}) => (
		<div>
			<h1 ref={headingRef} tabIndex={-1} data-testid="current-session-page">
				{session.id}
			</h1>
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

type Load = () => Promise<Response>;

const succeed =
	(body: unknown): Load =>
	() =>
		Promise.resolve(createJsonSuccessResponse(body));
const fail: Load = () =>
	Promise.resolve(createJsonErrorResponse("Failed", { status: 500 }));
const hang: Load = () => new Promise(() => {});

const noWorkout = succeed(null);
const activeWorkout = succeed(createWorkoutSession());
const units = succeed({ repetitionUnits: [], weightUnits: [] });

const loadSession = vi.fn<Load>();
const loadUnits = vi.fn<Load>();

const SESSION_ERROR = "Could not check for a workout in progress.";
const UNITS_ERROR = "Could not load weight and repetition units.";

async function renderPage() {
	const { queryClient, wrapper } = createTestQueryWrapper();
	const screen = await render(<WorkoutPage />, { wrapper });
	return {
		screen,
		status: screen.getByRole("status"),
		retry: screen.getByRole("button", { name: "Retry loading workout" }),
		empty: screen.getByRole("heading", { name: "No Active Workout" }),
		start: screen.getByRole("button", { name: "Start New Workout" }),
		workout: screen.getByTestId("current-session-page"),
		refetchSession: () =>
			queryClient.refetchQueries({ queryKey: queryKeys.sessions.current() }),
	};
}

describe("workout route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		loadSession.mockImplementation(noWorkout);
		loadUnits.mockImplementation(units);
		vi.stubGlobal("fetch", (url: string) => {
			if (url === "/api/sessions/current") return loadSession();
			if (url === "/api/lookups/units") return loadUnits();
			throw new Error(`Unexpected request: ${url}`);
		});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it.each([
		{ name: "session data is", load: loadSession },
		{ name: "units are", load: loadUnits },
	])("shows a loading message while $name pending", async ({ load }) => {
		load.mockImplementation(hang);

		const { status, retry } = await renderPage();

		await expect.element(status).toHaveTextContent("Loading...");
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("shows the empty workout state and opens the new-session modal", async () => {
		const { screen, empty, start } = await renderPage();

		await expect.element(empty).toBeInTheDocument();

		await userEvent.click(start);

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
		const { screen, start } = await renderPage();

		await userEvent.click(start);
		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Close modal" }));

		await expect
			.element(screen.getByTestId("edit-session-modal"))
			.not.toBeInTheDocument();
	});

	it("renders the current session page when a workout is active", async () => {
		loadSession.mockImplementation(activeWorkout);

		const page = await renderPage();

		await expect.element(page.workout).toHaveTextContent("session-1");
	});

	it("keeps the workout on screen while its finish dialog is open, even once a refetch no longer returns it", async () => {
		loadSession.mockImplementation(activeWorkout);
		const page = await renderPage();
		await userEvent.click(
			page.screen.getByRole("button", { name: "Open finish" }),
		);

		// As when the server finished the workout but its response was lost.
		loadSession.mockImplementation(noWorkout);
		await page.refetchSession();

		await expect.element(page.workout).toHaveTextContent("session-1");

		await userEvent.click(
			page.screen.getByRole("button", { name: "Close finish" }),
		);

		await expect.element(page.empty).toBeInTheDocument();
	});

	it("says that it could not check for a workout, rather than that there is none", async () => {
		loadSession.mockImplementation(fail);

		const { status, retry, empty, start } = await renderPage();

		await expect.element(status).toHaveTextContent(SESSION_ERROR);
		await expect.element(retry).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();
		await expect.element(start).not.toBeInTheDocument();
	});

	it("says that units could not be loaded, instead of loading forever", async () => {
		loadUnits.mockImplementation(fail);

		const { status, retry, empty } = await renderPage();

		await expect.element(status).toHaveTextContent(UNITS_ERROR);
		await expect.element(retry).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();
	});

	it.each([
		{ failure: "session", failed: [loadSession] },
		{ failure: "units", failed: [loadUnits] },
		{ failure: "session and units", failed: [loadSession, loadUnits] },
	])(
		"shows the workout and focuses its heading after one retry of failed $failure",
		async ({ failed }) => {
			loadSession.mockImplementation(activeWorkout);
			for (const load of failed) load.mockImplementationOnce(fail);
			const page = await renderPage();
			await expect.element(page.retry).toBeVisible();

			await page.retry.click();

			await expect.element(page.workout).toHaveFocus();
			await expect.element(page.retry).not.toBeInTheDocument();
			await expect.element(page.status).toHaveTextContent("");
		},
	);

	it("shows that there is no workout, and focuses that heading, once a retry finds none", async () => {
		loadSession.mockImplementationOnce(fail);
		const { retry, empty } = await renderPage();

		await retry.click();

		await expect.element(empty).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("reports the failure that is left when a retry recovers only the other", async () => {
		loadSession.mockImplementationOnce(fail);
		loadUnits.mockImplementation(fail);
		const { status, retry, empty } = await renderPage();
		await expect.element(status).toHaveTextContent(SESSION_ERROR);

		await retry.click();

		await expect.element(status).toHaveTextContent(UNITS_ERROR);
		await expect.element(retry).toHaveFocus();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");

		loadUnits.mockImplementation(units);
		await retry.click();

		await expect.element(empty).toHaveFocus();
	});

	it("keeps the error and the focused retry while the 30-second poll refetches, then moves focus on", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		loadSession.mockImplementation(fail);
		const page = await renderPage();
		await expect.element(page.retry).toBeVisible();
		const button = page.retry.element() as HTMLButtonElement;
		button.focus();

		const poll = Promise.withResolvers<Response>();
		loadSession.mockImplementation(() => poll.promise);
		await vi.advanceTimersByTimeAsync(30_000);

		expect(loadSession).toHaveBeenCalledTimes(2);
		await expect.element(page.retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(page.status).toHaveTextContent(SESSION_ERROR);
		expect(page.retry.element()).toBe(button);
		await expect.element(page.retry).toHaveFocus();

		poll.resolve(createJsonErrorResponse("Failed", { status: 500 }));

		await expect.element(page.retry).toHaveAttribute("aria-disabled", "false");
		expect(page.retry.element()).toBe(button);
		await expect.element(page.retry).toHaveFocus();

		loadSession.mockImplementation(activeWorkout);
		await vi.advanceTimersByTimeAsync(30_000);

		await expect.element(page.workout).toHaveFocus();
		await expect.element(page.retry).not.toBeInTheDocument();
	});

	it("keeps the focused retry when the session recovers while units are still loading", async () => {
		const firstUnits = Promise.withResolvers<Response>();
		loadUnits.mockImplementation(() => firstUnits.promise);
		loadSession.mockImplementationOnce(fail);
		const { status, retry, empty, refetchSession } = await renderPage();
		await expect.element(status).toHaveTextContent(SESSION_ERROR);
		(retry.element() as HTMLButtonElement).focus();

		await refetchSession();

		await expect.element(status).toHaveTextContent("Loading...");
		await expect.element(retry).toHaveFocus();

		firstUnits.resolve(await units());

		await expect.element(empty).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("shows a retry that fails again while units are still loading", async () => {
		loadUnits.mockImplementation(hang);
		loadSession.mockImplementation(fail);
		const { status, retry } = await renderPage();
		await expect.element(status).toHaveTextContent(SESSION_ERROR);

		await retry.click();

		await vi.waitFor(() => expect(loadSession).toHaveBeenCalledTimes(2));
		await expect.element(status).toHaveTextContent(SESSION_ERROR);
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(retry).toHaveFocus();
		expect(loadUnits).toHaveBeenCalledTimes(1);
	});

	it("leaves focus alone when the poll recovers and the retry does not have it", async () => {
		loadSession.mockImplementationOnce(fail);
		const { retry, empty, refetchSession } = await renderPage();
		await expect.element(retry).toBeVisible();

		await refetchSession();

		await expect.element(empty).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(empty).not.toHaveFocus();
	});

	it("keeps the workout and its finish dialog through a failed background refetch", async () => {
		loadSession.mockImplementation(activeWorkout);
		const page = await renderPage();
		await expect.element(page.workout).toBeVisible();
		const heading = page.workout.element();
		loadSession.mockImplementation(fail);

		await page.refetchSession();
		await page.screen.getByRole("button", { name: "Open finish" }).click();
		await page.refetchSession();

		expect(loadSession).toHaveBeenCalledTimes(3);
		// The same element, so the page and its open dialog were never remounted
		expect(page.workout.element()).toBe(heading);
		await expect.element(page.retry).not.toBeInTheDocument();
	});

	it("keeps saying that there is no workout through a failed background refetch", async () => {
		const { retry, empty, start, refetchSession } = await renderPage();
		await expect.element(empty).toBeVisible();
		loadSession.mockImplementation(fail);

		await refetchSession();

		expect(loadSession).toHaveBeenCalledTimes(2);
		await expect.element(empty).toBeVisible();
		await expect.element(start).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
	});
});
