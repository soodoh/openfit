import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { useLastPerformance, useUpdateSet } from "@/hooks";
import { clearRestTimerState } from "@/lib/rest-timer-storage";
import type { Units } from "@/lib/types";
import { createJsonSuccessResponse } from "@/test/fetch";
import { createWorkoutSession } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { CurrentSessionPage } from "./CurrentSessionPage";
import { WorkoutDetailDialog } from "./WorkoutDetailDialog";

// The real list, rows, rest timer and save run here, over a stand-in for the
// server. The hooks are only spied on, to count renders.
vi.mock("@/hooks", { spy: true });

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	useNavigate: () => vi.fn(),
}));

// Its exercise search needs server data this test has no use for.
vi.mock("@/components/routines/AddExerciseRow", () => ({
	AddExerciseRow: () => null,
}));

const units: Units = {
	repetitionUnits: [{ id: "reps", name: "Reps" }],
	weightUnits: [{ id: "lb", name: "lbs" }],
};

const session = createWorkoutSession({
	id: "session-1",
	endTime: null,
	setGroups: [{ sets: [{ id: "set-1", restTime: 75 }] }],
});

function stubServer() {
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		if (url === "/api/sessions/session-1") {
			return createJsonSuccessResponse(session);
		}
		if (url === "/api/lookups/units") return createJsonSuccessResponse(units);
		// The other lookups and "Previous" that the list also loads.
		if (!init) return createJsonSuccessResponse([]);
		return createJsonSuccessResponse(session);
	});
}

describe("Rest timer in an active workout", () => {
	beforeEach(() => {
		clearRestTimerState(session.id);
		stubServer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.clearAllMocks();
		clearRestTimerState(session.id);
	});

	it.each([
		{
			surface: "the active workout page",
			element: <CurrentSessionPage session={session} units={units} />,
		},
		{
			surface: "the Logs detail dialog",
			element: (
				<WorkoutDetailDialog
					sessionId={session.id}
					open
					isActive
					onClose={() => {}}
				/>
			),
		},
	])(
		"starts on logging a set in $surface, without re-rendering the list as it counts down",
		async ({ element }) => {
			const screen = await render(
				<QueryClientProvider client={createTestQueryClient()}>
					{element}
				</QueryClientProvider>,
			);

			await screen.getByRole("button", { name: /^Log set 1/ }).click();

			const running = screen.getByRole("button", { name: /^Rest: Running/ });
			await expect.element(running).toBeVisible();
			const countdown = () => running.element().textContent;
			const tick = { timeout: 3000 };
			await expect.poll(countdown, tick).toContain("1:14");
			// `useLastPerformance` runs on each list render, `useUpdateSet` on each row's.
			const listRenders = vi.mocked(useLastPerformance).mock.calls.length;
			const rowRenders = vi.mocked(useUpdateSet).mock.calls.length;
			expect(listRenders).toBeGreaterThan(0);
			expect(rowRenders).toBeGreaterThan(0);

			await expect.poll(countdown, { timeout: 4000 }).toContain("1:12");
			expect(vi.mocked(useLastPerformance).mock.calls).toHaveLength(
				listRenders,
			);
			expect(vi.mocked(useUpdateSet).mock.calls).toHaveLength(rowRenders);
		},
		// Waits out a live countdown, so it needs more than the project's timeout.
		15_000,
	);
});
