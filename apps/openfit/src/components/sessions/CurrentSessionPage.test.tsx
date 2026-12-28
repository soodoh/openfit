import { createRef, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	clearRestTimerState,
	loadRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";
import type { Units } from "@/lib/types";
import { createWorkoutSession } from "@/test/fixtures";
import { queryResult } from "@/test/query-result";
import { CurrentSessionPage } from "./CurrentSessionPage";

const mockNavigate = vi.fn();
const mockMutateAsync = vi.fn();
vi.mock("@tanstack/react-query", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-query")>()),
	useIsMutating: () => 0,
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
		<a href={to} {...props} rel="noreferrer">
			{children}
		</a>
	),
	useNavigate: () => mockNavigate,
}));
vi.mock("@/hooks", () => ({
	useFinishSession: () => ({ mutateAsync: mockMutateAsync }),
	useUserProfile: () => queryResult.loaded(null),
}));
vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: () => <div data-testid="workout-list" />,
}));
vi.mock("./CurrentDuration", () => ({
	CurrentDuration: () => <div>Duration</div>,
}));
vi.mock("./EditSessionMenu", () => ({
	EditSessionMenu: () => <div data-testid="edit-session-menu" />,
}));
const mockSession = createWorkoutSession({ name: "Leg Day" });
const mockUnits: Units = {
	repetitionUnits: [],
	weightUnits: [],
};
describe("CurrentSessionPage end session confirmation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockMutateAsync.mockResolvedValue(createWorkoutSession());
		clearRestTimerState(mockSession.id);
	});

	it.each([
		{ origin: "/logs/", label: "Back to Logs", href: "/logs" },
		{ origin: "//example.com", label: "Back to Dashboard", href: "/" },
	])(
		"shows $label for origin $origin without finishing",
		async ({ origin, label, href }) => {
			const screen = await render(
				<CurrentSessionPage
					session={mockSession}
					units={mockUnits}
					origin={origin}
				/>,
			);
			await expect
				.element(screen.getByRole("link", { name: label, exact: true }))
				.toHaveAttribute("href", href);
			expect(mockMutateAsync).not.toHaveBeenCalled();
		},
	);

	it("opens the finish summary dialog and does nothing when canceled", async () => {
		const screen = await render(
			<CurrentSessionPage session={mockSession} units={mockUnits} />,
		);
		await userEvent.click(screen.getByRole("button", { name: "Finish" }));
		await expect
			.element(screen.getByRole("heading", { name: "Finish Workout" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Keep logging" }));
		expect(mockMutateAsync).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("ends the session and navigates to logs after confirmation", async () => {
		const screen = await render(
			<CurrentSessionPage session={mockSession} units={mockUnits} />,
		);
		await userEvent.click(screen.getByRole("button", { name: "Finish" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);
		await vi.waitFor(() => {
			expect(mockMutateAsync).toHaveBeenCalledTimes(1);
		});
		const [payload] = mockMutateAsync.mock.calls[0];
		expect(payload.id).toBe(mockSession.id);
		expect(typeof payload.endTime).toBe("number");
		expect(mockNavigate).toHaveBeenCalledWith({ to: "/logs" });
	});

	it("lets its page move focus to the workout's heading", async () => {
		const headingRef = createRef<HTMLHeadingElement>();
		const screen = await render(
			<CurrentSessionPage
				session={mockSession}
				units={mockUnits}
				headingRef={headingRef}
			/>,
		);

		headingRef.current?.focus();

		await expect
			.element(screen.getByRole("heading", { name: "Leg Day" }))
			.toHaveFocus();
	});

	it("renders fallback title, notes, and computed progress stats", async () => {
		const sessionWithProgress = createWorkoutSession({
			name: "",
			notes: "Keep elbows tucked",
			setGroups: [{ sets: [{ completed: true }, {}, {}] }],
		});

		const screen = await render(
			<CurrentSessionPage session={sessionWithProgress} units={mockUnits} />,
		);

		await expect
			.element(screen.getByRole("heading", { name: "Workout Session" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Keep elbows tucked"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("1/3", { exact: true }))
			.toBeInTheDocument();
	});

	it("renders the sticky workout action bar with rest timer pill and Finish button", async () => {
		saveRestTimerState(mockSession.id, {
			endTimeMs: Date.now() + 60_000,
			totalSeconds: 60,
			muted: false,
		});

		const screen = await render(
			<CurrentSessionPage session={mockSession} units={mockUnits} />,
		);

		const bar = screen.getByRole("region", { name: "Active workout bar" });
		await expect
			.element(bar.getByRole("button", { name: /^Rest: Running/ }))
			.toBeVisible();
		await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Finish" }));
		await expect
			.element(screen.getByRole("heading", { name: "Finish Workout" }))
			.toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Finish Workout" }),
		);
		await vi.waitFor(() => {
			expect(mockMutateAsync).toHaveBeenCalledTimes(1);
		});
		expect(loadRestTimerState(mockSession.id)).toBeNull();
	});
});
