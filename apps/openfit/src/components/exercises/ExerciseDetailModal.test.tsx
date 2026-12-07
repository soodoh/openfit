import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ExerciseDetailModal } from "./ExerciseDetailModal";

const mockUseExercise = vi.fn();
const mockUseExerciseHistory = vi.fn();
const mockUseAuth = vi.fn();
const mockDeleteUserExercise = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@unpic/react", () => ({
	Image: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock("@/components/ui/Badge", () => ({
	Badge: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

vi.mock("@/components/ui/Button", () => ({
	Button: ({
		children,
		onClick,
	}: {
		children: ReactNode;
		onClick?: () => void;
	}) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
}));

vi.mock("@/components/ui/Carousel", () => ({
	Carousel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	CarouselContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	CarouselDots: () => <div data-testid="carousel-dots" />,
	CarouselItem: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	CarouselNext: () => <button type="button">Next</button>,
	CarouselPrevious: () => <button type="button">Previous</button>,
}));

vi.mock("@/components/ui/Dialog", () => ({
	Dialog: ({ children, open }: { children: ReactNode; open: boolean }) =>
		open ? <div>{children}</div> : null,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogDescription: ({ children }: { children: ReactNode }) => (
		<p>{children}</p>
	),
	DialogFooter: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks", () => ({
	useExercise: (...args: unknown[]) => mockUseExercise(...args),
	useExerciseHistory: (...args: unknown[]) => mockUseExerciseHistory(...args),
	useDeleteUserExercise: () => ({
		mutateAsync: mockDeleteUserExercise,
		isPending: false,
	}),
}));

vi.mock("@/lib/toast", () => ({
	toast: {
		success: (...args: unknown[]) => mockToastSuccess(...args),
		error: (...args: unknown[]) => mockToastError(...args),
	},
}));

vi.mock("./CustomExerciseModal", () => ({
	CustomExerciseModal: ({
		open,
		onClose,
		exercise,
	}: {
		open: boolean;
		onClose: () => void;
		exercise?: { name: string };
	}) =>
		open ? (
			<div>
				<span>Edit modal for {exercise?.name}</span>
				<button type="button" onClick={onClose}>
					Close edit modal
				</button>
			</div>
		) : null,
}));

vi.mock("@/lib/use-exercise-lookups", () => ({
	useExerciseLookups: () => ({
		getCategoryName: (id: string) =>
			({ "category-1": "compound movement" })[id] ?? "",
		getEquipmentName: (id: string | undefined) =>
			({ "equipment-1": "barbell" })[id ?? ""] ?? undefined,
		getMuscleGroupNames: (ids: string[] | undefined) =>
			(ids ?? []).map(
				(id) =>
					({ chest: "chest", triceps: "triceps", shoulders: "shoulders" })[
						id
					] ?? id,
			),
	}),
}));

describe("ExerciseDetailModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: false,
		});
		mockUseExercise.mockReturnValue({
			data: {
				id: "exercise-1",
				name: "Bench Press",
				categoryId: "category-1",
				equipmentId: "equipment-1",
				level: "intermediate",
				force: "push",
				mechanic: "compound",
				primaryMuscleIds: ["chest", "triceps"],
				secondaryMuscleIds: ["shoulders"],
				instructions: ["Set your shoulders", "Press the bar"],
				imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
				imageUrl: "/bench-cover.jpg",
			},
		});
	});

	it("renders the fetched exercise details and closes from the footer button", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseDetailModal
				exercise={{
					id: "exercise-1",
					name: "Bench Press",
					imageUrl: "/bench-cover.jpg",
				}}
				open
				onClose={onClose}
			/>,
		);

		expect(mockUseExercise).toHaveBeenCalledWith("exercise-1");
		await expect
			.element(screen.getByRole("heading", { name: "Bench Press" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Compound Movement"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByAltText("Bench Press - image 1"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Level")).toBeInTheDocument();
		await expect.element(screen.getByText("Equipment")).toBeInTheDocument();
		await expect.element(screen.getByText("Force")).toBeInTheDocument();
		await expect.element(screen.getByText("Mechanic")).toBeInTheDocument();
		await expect
			.element(screen.getByText("Primary Muscles"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Secondary Muscles"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Instructions")).toBeInTheDocument();

		await screen.getByRole("button", { name: "Close" }).click();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("falls back to the prop image when the fetched exercise has not loaded yet", async () => {
		mockUseExercise.mockReturnValue({ data: undefined });

		const screen = await render(
			<ExerciseDetailModal
				exercise={{
					id: "exercise-1",
					name: "Bench Press",
					imageUrl: "/bench-cover.jpg",
				}}
				open
				onClose={vi.fn()}
			/>,
		);

		expect(mockUseExercise).toHaveBeenCalledWith("exercise-1");
		await expect
			.element(screen.getByRole("img", { name: "Bench Press" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("Instructions"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("tab", { name: "History" }))
			.not.toBeInTheDocument();
		expect(mockUseExerciseHistory).toHaveBeenCalledWith("exercise-1", {
			enabled: false,
		});
	});

	it("shows History tab loading state when authenticated", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: undefined,
			isLoading: true,
			isError: false,
		});

		const loadingScreen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Bench Press" }}
				open
				onClose={vi.fn()}
			/>,
		);

		await userEvent.click(loadingScreen.getByRole("tab", { name: "History" }));
		expect(mockUseExerciseHistory).toHaveBeenLastCalledWith("exercise-1", {
			enabled: true,
		});
		await expect
			.element(
				loadingScreen.getByRole("status", { name: "Loading exercise history" }),
			)
			.toBeInTheDocument();
	});

	it("shows History tab error state when history fails to load", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: true,
		});
		const errorScreen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Bench Press" }}
				open
				onClose={vi.fn()}
			/>,
		);
		await userEvent.click(errorScreen.getByRole("tab", { name: "History" }));
		await expect
			.element(errorScreen.getByText("Failed to load exercise history"))
			.toBeInTheDocument();
	});

	it("shows History tab empty state when no workouts exist", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: {
				exerciseId: "exercise-1",
				personalBests: {
					maxWeight: null,
					bestE1rm: null,
					bestSetVolume: null,
					totalSessions: 0,
				},
				sessions: [],
			},
			isLoading: false,
			isError: false,
		});
		const emptyScreen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Bench Press" }}
				open
				onClose={vi.fn()}
			/>,
		);
		await userEvent.click(emptyScreen.getByRole("tab", { name: "History" }));
		await expect
			.element(emptyScreen.getByText("No workout history yet"))
			.toBeInTheDocument();
	});

	it("renders personal bests, progression chart, and session list in the History tab", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: {
				exerciseId: "exercise-1",
				personalBests: {
					maxWeight: {
						value: 205,
						unit: "lbs",
						date: "2026-04-12T12:00:00.000Z",
					},
					bestE1rm: {
						value: 239.2,
						unit: "lbs",
						date: "2026-04-12T12:00:00.000Z",
					},
					bestSetVolume: {
						value: 1480,
						unit: "lbs",
						date: "2026-04-05T12:00:00.000Z",
					},
					totalSessions: 2,
				},
				sessions: [
					{
						sessionId: "sess-2",
						sessionName: "Upper Power",
						date: "2026-04-12T12:00:00.000Z",
						bestWeight: 205,
						bestE1rm: 239.2,
						totalVolume: 1025,
						sets: [
							{
								id: "s-w",
								type: "WARMUP",
								reps: 10,
								weight: 135,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
								completed: true,
							},
							{
								id: "s-1",
								type: "NORMAL",
								reps: 5,
								weight: 205,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
								completed: true,
							},
							{
								id: "s-d",
								type: "DROPSET",
								reps: 8,
								weight: 155,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
								completed: true,
							},
							{
								id: "s-f",
								type: "FAILURE",
								reps: 6,
								weight: 155,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
								completed: true,
							},
						],
					},
					{
						sessionId: "sess-1",
						sessionName: "Push Day",
						date: "2026-04-05T12:00:00.000Z",
						bestWeight: 185,
						bestE1rm: 234.3,
						totalVolume: 1480,
						sets: [
							{
								id: "s-2",
								type: "NORMAL",
								reps: 8,
								weight: 185,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
								completed: true,
							},
						],
					},
				],
			},
			isLoading: false,
			isError: false,
		});

		const screen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Bench Press" }}
				open
				onClose={vi.fn()}
			/>,
		);

		await userEvent.click(screen.getByRole("tab", { name: "History" }));

		await expect.element(screen.getByText("Max Weight")).toBeInTheDocument();
		await expect.element(screen.getByText("205 lbs")).toBeInTheDocument();
		await expect.element(screen.getByText("Est. 1RM")).toBeInTheDocument();
		// Personal best card and the latest estimate readout.
		expect(
			await screen.getByText("239.2 lbs", { exact: true }).all(),
		).toHaveLength(2);
		await expect
			.element(screen.getByText("Best Set Volume"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("1,480 lbs")).toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("img", {
					name: /^Estimated 1RM in lbs across 2 sessions/,
				}),
			)
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("2 sessions total"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Upper Power")).toBeInTheDocument();
		await expect.element(screen.getByText("Push Day")).toBeInTheDocument();
		await expect.element(screen.getByText("205 lbs × 5")).toBeInTheDocument();
		await expect.element(screen.getByText("185 lbs × 8")).toBeInTheDocument();
		await expect.element(screen.getByText("W")).toBeInTheDocument();
		await expect.element(screen.getByText("D")).toBeInTheDocument();
		await expect.element(screen.getByText("F")).toBeInTheDocument();
	});

	it("does not plot measured weights as estimated 1RMs", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: {
				exerciseId: "exercise-1",
				personalBests: {
					maxWeight: {
						value: 100,
						unit: "",
						date: "2026-04-12T12:00:00.000Z",
					},
					bestE1rm: null,
					bestSetVolume: null,
					totalSessions: 2,
				},
				sessions: [
					{
						sessionId: "sess-2",
						sessionName: "Session 2",
						date: "2026-04-12T12:00:00.000Z",
						bestWeight: 100,
						bestE1rm: 0,
						totalVolume: 0,
						sets: [],
					},
					{
						sessionId: "sess-1",
						sessionName: "Session 1",
						date: "2026-04-05T12:00:00.000Z",
						bestWeight: 100,
						bestE1rm: 0,
						totalVolume: 0,
						sets: [],
					},
				],
			},
			isLoading: false,
			isError: false,
		});

		const flatScreen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Bench Press" }}
				open
				onClose={vi.fn()}
			/>,
		);
		await userEvent.click(flatScreen.getByRole("tab", { name: "History" }));
		await expect
			.element(flatScreen.getByText("No weighted estimates yet"))
			.toBeVisible();
		await expect
			.element(flatScreen.getByRole("img", { name: /Estimated 1RM/ }))
			.not.toBeInTheDocument();
		await expect.element(flatScreen.getByText("Session 1")).toBeVisible();
	});

	it("hides the progression chart when no session has a weighted estimate", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseExerciseHistory.mockReturnValue({
			data: {
				exerciseId: "exercise-1",
				personalBests: {
					maxWeight: null,
					bestE1rm: null,
					bestSetVolume: null,
					totalSessions: 1,
				},
				sessions: [
					{
						sessionId: "sess-only",
						sessionName: "Single Session",
						date: "2026-04-12T12:00:00.000Z",
						bestWeight: 0,
						bestE1rm: 0,
						totalVolume: 0,
						sets: [
							{
								id: "s-bw",
								type: "NORMAL",
								reps: 15,
								weight: 0,
								weightUnit: "",
								repetitionUnit: "Repetitions",
								completed: true,
							},
						],
					},
				],
			},
			isLoading: false,
			isError: false,
		});

		const singleScreen = await render(
			<ExerciseDetailModal
				exercise={{ id: "exercise-1", name: "Push Up" }}
				open
				onClose={vi.fn()}
			/>,
		);
		await userEvent.click(singleScreen.getByRole("tab", { name: "History" }));
		await expect
			.element(singleScreen.getByText("1 session total"))
			.toBeInTheDocument();
		await expect.element(singleScreen.getByText("15 reps")).toBeInTheDocument();
		await expect
			.element(
				singleScreen.getByRole("img", {
					name: /Estimated 1RM/,
				}),
			)
			.not.toBeInTheDocument();
	});

	it("shows Edit and Delete actions for an authenticated user's custom exercise", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockDeleteUserExercise.mockResolvedValue({ success: true });
		mockUseExercise.mockReturnValue({
			data: {
				id: "ex-custom",
				name: "Landmine Press",
				categoryId: "category-1",
				equipmentId: "equipment-1",
				level: "intermediate",
				force: "push",
				mechanic: "compound",
				createdByUserId: "user-1",
				primaryMuscleIds: ["chest"],
				secondaryMuscleIds: [],
				instructions: [],
				imageUrls: [],
				imageUrl: null,
			},
		});

		const onClose = vi.fn();
		const screen = await render(
			<ExerciseDetailModal
				exercise={{ id: "ex-custom", name: "Landmine Press" }}
				open
				onClose={onClose}
			/>,
		);

		// Open & close edit modal
		await userEvent.click(screen.getByRole("button", { name: "Edit" }));
		await expect
			.element(screen.getByText("Edit modal for Landmine Press"))
			.toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Close edit modal" }),
		);
		await expect
			.element(screen.getByText("Edit modal for Landmine Press"))
			.not.toBeInTheDocument();

		// Open delete confirmation then cancel
		await userEvent.click(screen.getByRole("button", { name: "Delete" }));
		await expect
			.element(screen.getByText("Delete this exercise?"))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		await expect
			.element(screen.getByText("Delete this exercise?"))
			.not.toBeInTheDocument();

		// Confirm delete error path
		mockDeleteUserExercise.mockRejectedValueOnce(new Error("Delete failed"));
		await userEvent.click(screen.getByRole("button", { name: "Delete" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Confirm Delete" }),
		);
		expect(mockToastError).toHaveBeenCalledWith("Delete failed");
		expect(onClose).not.toHaveBeenCalled();

		// Confirm delete success path
		mockDeleteUserExercise.mockResolvedValueOnce({ success: true });
		await userEvent.click(
			screen.getByRole("button", { name: "Confirm Delete" }),
		);
		expect(mockDeleteUserExercise).toHaveBeenCalledWith("ex-custom");
		expect(mockToastSuccess).toHaveBeenCalledWith("Custom exercise deleted");
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
