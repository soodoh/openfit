import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { SetGroupWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { WorkoutList } from "./WorkoutList";

const mockReorderSetGroups = vi.fn();
const mockUseLastPerformance = vi.fn();
vi.mock("@/hooks", () => ({
	useLastPerformance: (...args: unknown[]) => mockUseLastPerformance(...args),
	useReorderSetGroups: () => ({
		mutateAsync: mockReorderSetGroups,
	}),
}));

vi.mock("@/components/routines/AddExerciseRow", () => ({
	AddExerciseRow: ({ isSession }: { isSession: boolean }) => (
		<div data-testid="add-exercise-row">{String(isSession)}</div>
	),
}));

vi.mock("./WorkoutSetGroup", () => ({
	WorkoutSetGroup: ({
		setGroup,
		isReorderActive,
		startRestTimer,
		lastPerformance,
		lastPerformanceByExercise,
		owner,
		position,
	}: {
		setGroup: { id: string };
		isReorderActive: boolean;
		startRestTimer: (seconds: number) => void;
		lastPerformance?: { sessionId: string; sets: unknown[] };
		lastPerformanceByExercise?: Record<
			string,
			{ sessionId: string; sets: unknown[] }
		>;
		owner: { type: string; id: string };
		position: number;
	}) => (
		<div>
			<div>{`${setGroup.id} is ${owner.type} ${owner.id} group ${position}`}</div>
			<div>{`group-${setGroup.id}-${String(isReorderActive)}`}</div>
			{lastPerformance && (
				<div data-testid={`last-perf-${setGroup.id}`}>
					{`${lastPerformance.sessionId}-${lastPerformance.sets.length}`}
				</div>
			)}
			{lastPerformanceByExercise && (
				<div data-testid={`last-perf-map-${setGroup.id}`}>
					{Object.keys(lastPerformanceByExercise).sort().join(",")}
				</div>
			)}
			<button type="button" onClick={() => startRestTimer(75)}>
				Start rest
			</button>
		</div>
	),
}));

vi.mock("@dnd-kit/core", () => ({
	DndContext: ({
		children,
		onDragEnd,
	}: {
		children: ReactNode;
		onDragEnd?: (event: {
			active: { id: string };
			over: { id: string } | null;
		}) => void;
	}) => (
		<div>
			{children}
			<button
				type="button"
				onClick={() =>
					onDragEnd?.({ active: { id: "group-1" }, over: { id: "group-2" } })
				}
			>
				Trigger reorder
			</button>
			<button
				type="button"
				onClick={() =>
					onDragEnd?.({ active: { id: "group-1" }, over: { id: "group-1" } })
				}
			>
				Trigger noop reorder
			</button>
		</div>
	),
	DragOverlay: () => null,
	KeyboardSensor: class KeyboardSensor {},
	MouseSensor: class MouseSensor {},
	TouchSensor: class TouchSensor {},
	useSensor: () => ({}),
	useSensors: (...sensors: unknown[]) => sensors,
}));

vi.mock("@dnd-kit/sortable", () => ({
	arrayMove: <T,>(items: T[], oldIndex: number, newIndex: number) => {
		const next = [...items];
		const [moved] = next.splice(oldIndex, 1);
		next.splice(newIndex, 0, moved);
		return next;
	},
	SortableContext: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	verticalListSortingStrategy: {},
}));

const mockUnits: Units = {
	repetitionUnits: [],
	weightUnits: [],
};

const buildSetGroup = (id: string): SetGroupWithRelations =>
	({
		id,
		userId: "user-1",
		routineDayId: null,
		sessionId: "session-1",
		type: "NORMAL",
		order: 0,
		comment: null,
		sets: [
			{
				id: `${id}-set-1`,
				userId: "user-1",
				setGroupId: id,
				exerciseId: "exercise-1",
				type: SetType.NORMAL,
				order: 0,
				reps: 8,
				repetitionUnitId: "rep",
				weight: 135,
				weightUnitId: "weight",
				restTime: 75,
				completed: false,
				exercise: { id: "exercise-1", name: "Bench", imageUrl: null },
				repetitionUnit: { id: "rep", name: "Reps" },
				weightUnit: { id: "weight", name: "lb" },
			},
		],
	}) as SetGroupWithRelations;

describe("WorkoutList", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockReorderSetGroups.mockResolvedValue({});
		mockUseLastPerformance.mockReturnValue({ data: undefined });
	});

	it.each([
		{ view: ListView.EditTemplate, owner: "routineDay" },
		{ view: ListView.ViewSession, owner: "session" },
	])(
		"gives each group its $owner and its position in it",
		async ({ view, owner }) => {
			const screen = await render(
				<WorkoutList
					view={view}
					setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
					units={mockUnits}
					sessionOrDayId="workout-1"
				/>,
			);

			await expect
				.element(screen.getByText(`group-2 is ${owner} workout-1 group 1`))
				.toBeInTheDocument();
		},
	);

	it("shows the empty state when there are no set groups", async () => {
		const screen = await render(
			<WorkoutList
				view={ListView.EditTemplate}
				setGroups={[]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await expect
			.element(screen.getByText("No exercises yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("add-exercise-row"))
			.toHaveTextContent("false");
		await expect
			.element(screen.getByTestId("rest-timer"))
			.not.toBeInTheDocument();
	});

	it("toggles reorder mode and reorders groups", async () => {
		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await expect
			.element(screen.getByTestId("add-exercise-row"))
			.toHaveTextContent("true");
		await expect
			.element(screen.getByText("group-group-1-false"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("group-group-2-false"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("switch", { name: "Reorder exercises" }),
		);

		await expect
			.element(screen.getByText("group-group-1-true"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("group-group-2-true"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger reorder" }),
		);

		await vi.waitFor(() => {
			expect(mockReorderSetGroups).toHaveBeenCalledWith({
				setGroupIds: ["group-2", "group-1"],
			});
		});
	});

	it("ignores drag events that do not move a set group", async () => {
		const screen = await render(
			<WorkoutList
				view={ListView.EditTemplate}
				setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger noop reorder" }),
		);

		await vi.waitFor(() => {
			expect(mockReorderSetGroups).not.toHaveBeenCalled();
		});
	});

	it("surfaces an error toast when reordering exercise groups fails", async () => {
		mockReorderSetGroups.mockRejectedValueOnce(new Error("Reorder failed"));

		const screen = await render(
			<WorkoutList
				view={ListView.EditTemplate}
				setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger reorder" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to reorder exercises",
					description: "Reorder failed",
					variant: "destructive",
				}),
			]);
		});
	});

	it("fetches last performance for unique exercises in CurrentSession and passes it to matching groups", async () => {
		mockUseLastPerformance.mockReturnValue({
			data: {
				"exercise-1": {
					sessionId: "prev-session",
					sessionName: "Previous Push",
					date: "2026-04-12T10:00:00.000Z",
					sets: [
						{
							order: 0,
							type: "NORMAL",
							reps: 8,
							weight: 185,
							weightUnit: "lbs",
							repetitionUnit: "Reps",
						},
					],
				},
			},
		});

		const secondGroup = buildSetGroup("group-2");
		secondGroup.sets[0] = {
			...secondGroup.sets[0],
			exerciseId: "exercise-2",
			exercise: { id: "exercise-2", name: "Fly", imageUrl: null },
		};

		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[
					buildSetGroup("group-1"),
					secondGroup,
					buildSetGroup("group-3"),
				]}
				units={mockUnits}
				sessionOrDayId="session-current"
			/>,
		);

		expect(mockUseLastPerformance).toHaveBeenCalledWith(
			["exercise-1", "exercise-2"],
			"session-current",
			{ enabled: true },
		);
		await expect
			.element(screen.getByTestId("last-perf-group-1"))
			.toHaveTextContent("prev-session-1");
		await expect
			.element(screen.getByTestId("last-perf-group-2"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("last-perf-group-3"))
			.toHaveTextContent("prev-session-1");
	});

	it("passes lastPerformanceByExercise with all superset exercises in CurrentSession", async () => {
		mockUseLastPerformance.mockReturnValue({
			data: {
				"exercise-1": {
					sessionId: "prev-1",
					sessionName: "Upper",
					date: "2026-04-12T10:00:00.000Z",
					sets: [],
				},
				"exercise-2": {
					sessionId: "prev-2",
					sessionName: "Upper",
					date: "2026-04-11T10:00:00.000Z",
					sets: [],
				},
			},
		});

		const supersetGroup = buildSetGroup("group-super");
		supersetGroup.type = "SUPERSET";
		supersetGroup.sets.push({
			...supersetGroup.sets[0],
			id: "group-super-set-2",
			order: 1,
			exerciseId: "exercise-2",
			exercise: { id: "exercise-2", name: "Dumbbell Row", imageUrl: null },
		});

		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[supersetGroup]}
				units={mockUnits}
				sessionOrDayId="session-superset"
			/>,
		);

		expect(mockUseLastPerformance).toHaveBeenCalledWith(
			["exercise-1", "exercise-2"],
			"session-superset",
			{ enabled: true },
		);
		await expect
			.element(screen.getByTestId("last-perf-map-group-super"))
			.toHaveTextContent("exercise-1,exercise-2");
	});

	it("mounts the barbell plate calculator and defaults its unit from sets or units", async () => {
		const kgGroup = buildSetGroup("group-kg");
		kgGroup.sets[0] = {
			...kgGroup.sets[0],
			weightUnit: { id: "kg", name: "kg" },
		};

		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[kgGroup]}
				units={{
					repetitionUnits: [],
					weightUnits: [{ id: "lb", name: "lbs" }],
				}}
				sessionOrDayId="session-plates"
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Plate calculator" }),
		);
		await expect
			.element(screen.getByRole("button", { name: "20 kg" }))
			.toHaveAttribute("aria-pressed", "true");
	});
});
