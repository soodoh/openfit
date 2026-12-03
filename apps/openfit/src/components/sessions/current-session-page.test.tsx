import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { RestTimerSnapshot } from "@/components/workoutSet/workout-list";
import {
	clearRestTimerState,
	loadRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";
import type { Units, WorkoutSessionWithData } from "@/lib/types";
import { CurrentSessionPage } from "./current-session-page";

const mockNavigate = vi.fn();
const mockMutateAsync = vi.fn();
const mockOpenTimer = vi.fn();
let capturedOnRestTimerChange:
	| ((snapshot: RestTimerSnapshot) => void)
	| undefined;
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
		<a href={to} {...props} rel="noreferrer">
			{children}
		</a>
	),
	useNavigate: () => mockNavigate,
}));
vi.mock("@/hooks", () => ({
	useUpdateSession: () => ({
		mutateAsync: mockMutateAsync,
		isPending: false,
	}),
	useSyncSessionToTemplate: () => ({
		mutateAsync: vi.fn(),
		isPending: false,
	}),
	useSaveSessionAsRoutine: () => ({
		mutateAsync: vi.fn(),
		isPending: false,
	}),
}));
vi.mock("@/components/workoutSet/workout-list", () => ({
	WorkoutList: ({
		onRestTimerChange,
	}: {
		onRestTimerChange?: (snapshot: RestTimerSnapshot) => void;
	}) => {
		capturedOnRestTimerChange = onRestTimerChange;
		return (
			<div data-testid="workout-list">
				<button
					type="button"
					onClick={() =>
						onRestTimerChange?.({
							isRunning: true,
							remainingSeconds: 75,
							totalSeconds: 90,
							openTimer: mockOpenTimer,
						})
					}
				>
					Emit active rest timer
				</button>
				<button
					type="button"
					onClick={() =>
						onRestTimerChange?.({
							isRunning: false,
							remainingSeconds: 0,
							totalSeconds: 90,
							openTimer: mockOpenTimer,
						})
					}
				>
					Emit idle rest timer
				</button>
			</div>
		);
	},
}));
vi.mock("./current-duration", () => ({
	CurrentDuration: ({ compact }: { compact?: boolean }) => (
		<div data-testid={compact ? "sticky-duration" : "current-duration"} />
	),
}));
vi.mock("./edit-session-menu", () => ({
	EditSessionMenu: () => <div data-testid="edit-session-menu" />,
}));
const mockSession = {
	id: "session-1",
	userId: "user-1",
	name: "Leg Day",
	notes: "",
	impression: null,
	startTime: new Date("2026-02-19T10:00:00.000Z"),
	endTime: null,
	templateId: null,
	createdAt: new Date("2026-02-19T10:00:00.000Z"),
	updatedAt: new Date("2026-02-19T10:00:00.000Z"),
	setGroups: [],
} satisfies WorkoutSessionWithData;
const mockUnits: Units = {
	repetitionUnits: [],
	weightUnits: [],
};
describe("CurrentSessionPage end session confirmation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockMutateAsync.mockResolvedValue({});
		capturedOnRestTimerChange = undefined;
		clearRestTimerState(mockSession.id);
	});

	it("opens the finish summary dialog and does nothing when canceled", async () => {
		const screen = await render(
			<CurrentSessionPage session={mockSession} units={mockUnits} />,
		);
		await userEvent.click(screen.getByRole("button", { name: "End Session" }));
		await expect
			.element(screen.getByRole("heading", { name: "Finish Workout" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(mockMutateAsync).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("ends the session and navigates to logs after confirmation", async () => {
		const screen = await render(
			<CurrentSessionPage session={mockSession} units={mockUnits} />,
		);
		await userEvent.click(screen.getByRole("button", { name: "End Session" }));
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

	it("renders fallback title, notes, and computed progress stats", async () => {
		const sessionWithProgress = {
			...mockSession,
			name: "",
			notes: "Keep elbows tucked",
			setGroups: [
				{
					id: "group-1",
					userId: "user-1",
					routineDayId: null,
					sessionId: "session-1",
					type: "NORMAL",
					order: 0,
					comment: null,
					sets: [
						{
							id: "set-1",
							userId: "user-1",
							setGroupId: "group-1",
							exerciseId: "exercise-1",
							type: "NORMAL",
							order: 0,
							reps: 8,
							repetitionUnitId: "rep",
							weight: 135,
							weightUnitId: "weight",
							restTime: 90,
							completed: true,
							exercise: { id: "exercise-1", name: "Bench", imageUrl: null },
							repetitionUnit: { id: "rep", name: "Reps" },
							weightUnit: { id: "weight", name: "lb" },
						},
						{
							id: "set-2",
							userId: "user-1",
							setGroupId: "group-1",
							exerciseId: "exercise-1",
							type: "NORMAL",
							order: 1,
							reps: 8,
							repetitionUnitId: "rep",
							weight: 135,
							weightUnitId: "weight",
							restTime: 90,
							completed: false,
							exercise: { id: "exercise-1", name: "Bench", imageUrl: null },
							repetitionUnit: { id: "rep", name: "Reps" },
							weightUnit: { id: "weight", name: "lb" },
						},
						{
							id: "set-3",
							userId: "user-1",
							setGroupId: "group-1",
							exerciseId: "exercise-1",
							type: "NORMAL",
							order: 2,
							reps: 8,
							repetitionUnitId: "rep",
							weight: 135,
							weightUnitId: "weight",
							restTime: 90,
							completed: false,
							exercise: { id: "exercise-1", name: "Bench", imageUrl: null },
							repetitionUnit: { id: "rep", name: "Reps" },
							weightUnit: { id: "weight", name: "lb" },
						},
					],
				},
			],
		} satisfies WorkoutSessionWithData;

		const screen = await render(
			<CurrentSessionPage session={sessionWithProgress} units={mockUnits} />,
		);

		await expect
			.element(screen.getByRole("heading", { name: "Workout Session" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Keep elbows tucked"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("33%")).toBeInTheDocument();
		await expect.element(screen.getByText("1 / 3 sets")).toBeInTheDocument();
		await expect.element(screen.getByText("1/3 sets")).toBeInTheDocument();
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

		expect(capturedOnRestTimerChange).toBeTypeOf("function");
		await expect
			.element(screen.getByRole("region", { name: "Active workout bar" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("sticky-duration"))
			.toBeInTheDocument();

		// Trigger active rest timer snapshot and click pill
		await userEvent.click(
			screen.getByRole("button", { name: "Emit active rest timer" }),
		);
		const activePill = screen.getByRole("button", {
			name: "Open rest timer (1:15 remaining)",
		});
		await expect.element(activePill).toHaveTextContent("1:15");
		await userEvent.click(activePill);
		expect(mockOpenTimer).toHaveBeenCalledTimes(1);

		// Trigger idle rest timer snapshot
		await userEvent.click(
			screen.getByRole("button", { name: "Emit idle rest timer" }),
		);
		await expect
			.element(screen.getByRole("button", { name: "Open rest timer" }))
			.toBeInTheDocument();

		// Finish button opens the finish summary dialog and clears persisted rest timer on confirm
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
