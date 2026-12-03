import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { SetGroupWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { WorkoutSetGroup } from "./workout-set-group";

const mockCreateSet = vi.fn();
const mockReorderSets = vi.fn();
const mockBulkEditSetGroup = vi.fn();
const mockUpdateSetGroup = vi.fn();
const mockDeleteSetGroup = vi.fn();
const mockSetNodeRef = vi.fn();

vi.mock("@/hooks", () => ({
	useCreateSet: () => ({
		mutateAsync: mockCreateSet,
	}),
	useReorderSets: () => ({
		mutateAsync: mockReorderSets,
	}),
	useBulkEditSetGroup: () => ({
		mutateAsync: mockBulkEditSetGroup,
	}),
	useUpdateSetGroup: () => ({
		mutateAsync: mockUpdateSetGroup,
	}),
	useDeleteSetGroup: () => ({
		mutateAsync: mockDeleteSetGroup,
	}),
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
					onDragEnd?.({ active: { id: "set-1" }, over: { id: "set-2" } })
				}
			>
				Trigger drag end
			</button>
			<button
				type="button"
				onClick={() =>
					onDragEnd?.({ active: { id: "set-1" }, over: { id: "set-1" } })
				}
			>
				Trigger noop drag end
			</button>
		</div>
	),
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
	useSortable: () => ({
		attributes: {},
		listeners: {},
		setNodeRef: mockSetNodeRef,
		transform: null,
		transition: undefined,
	}),
	verticalListSortingStrategy: {},
}));

vi.mock("@dnd-kit/utilities", () => ({
	CSS: {
		Transform: {
			toString: () => "",
		},
	},
}));

vi.mock("@/components/exercises/exercise-detail-modal", () => ({
	ExerciseDetailModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div>
				<span>exercise-detail-open</span>
				<button type="button" onClick={onClose}>
					Close detail
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/exercises/replace-exercise-modal", () => ({
	ReplaceExerciseModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div>
				<span>replace-exercise-open</span>
				<button type="button" onClick={onClose}>
					Close replace
				</button>
			</div>
		) : null,
}));

vi.mock("./workout-set-row", () => ({
	WorkoutSetRow: ({
		setNum,
		set,
		previousSet,
	}: {
		setNum: number;
		set: { id: string };
		previousSet?: { weight: number; reps: number };
	}) => (
		<div>
			{`set-row-${set.id}-${setNum}`}
			{previousSet ? `-prev-${previousSet.weight}x${previousSet.reps}` : ""}
		</div>
	),
}));

const mockUnits: Units = {
	repetitionUnits: [{ id: "rep", name: "Reps" }],
	weightUnits: [{ id: "weight", name: "lb" }],
};

const buildSetGroup = ({
	exercise,
	completed,
	comment,
	setIds = ["set-1"],
}: {
	exercise: {
		id: string;
		name: string;
		imageUrl: string | null | undefined;
	} | null;
	completed: boolean;
	comment?: string;
	setIds?: string[];
}): SetGroupWithRelations => ({
	id: "group-1",
	userId: "user-1",
	routineDayId: null,
	sessionId: "session-1",
	type: "NORMAL",
	order: 0,
	comment: comment ?? null,
	sets: setIds.map((setId, index) => ({
		id: setId,
		userId: "user-1",
		setGroupId: "group-1",
		exerciseId: exercise?.id ?? "unknown-exercise-id",
		type: SetType.NORMAL,
		order: index,
		reps: 8,
		repetitionUnitId: "rep",
		weight: 135,
		weightUnitId: "weight",
		restTime: 90,
		completed,
		exercise,
		repetitionUnit: { id: "rep", name: "Reps" },
		weightUnit: { id: "weight", name: "lb" },
	})),
});

describe("WorkoutSetGroup", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		mockCreateSet.mockResolvedValue({});
		mockReorderSets.mockResolvedValue({});
		mockBulkEditSetGroup.mockResolvedValue({});
		mockUpdateSetGroup.mockResolvedValue({});
		mockDeleteSetGroup.mockResolvedValue({});
	});

	it("shows unknown exercise branch and does not add a set without an exercise", async () => {
		const setGroup = buildSetGroup({ exercise: null, completed: false });

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByText("Unknown exercise"))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Replace with similar exercise" }),
			)
			.not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		expect(mockCreateSet).not.toHaveBeenCalled();
	});

	it("adds sets and opens bulk edit/comment/delete controls", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			comment: "Squeeze at the top",
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await vi.waitFor(() => {
			expect(mockCreateSet).toHaveBeenCalledWith({
				setGroupId: "group-1",
				exerciseId: "exercise-1",
			});
		});

		await userEvent.click(
			screen.getByRole("button", { name: "Bulk edit sets" }),
		);
		await expect
			.element(screen.getByRole("heading", { name: "Bulk Update Sets" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await userEvent.click(screen.getByRole("button", { name: "Add comment" }));
		await expect
			.element(screen.getByRole("heading", { name: "Update Set Comment" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await userEvent.click(
			screen.getByRole("button", { name: "Delete exercise" }),
		);
		await expect
			.element(screen.getByRole("heading", { name: "Delete Exercise" }))
			.toBeInTheDocument();
	});

	it("auto-collapses when all sets become completed in current-session view", async () => {
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildSetGroup({
					exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
					completed: false,
				})}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeInTheDocument();

		await screen.rerender(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildSetGroup({
					exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
					completed: true,
				})}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.not.toBeInTheDocument();
	});

	it("wires drag-end sorting to reorder-set mutation with new set order", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1", "set-2"],
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger drag end" }),
		);

		await vi.waitFor(() => {
			expect(mockReorderSets).toHaveBeenCalledWith({
				setGroupId: "group-1",
				setIds: ["set-2", "set-1"],
			});
		});
	});

	it("hides exercise actions while reorder mode is active", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(
				screen.getByRole("button", {
					name: "Replace with similar exercise",
				}),
			)
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "View exercise details" }))
			.not.toBeInTheDocument();
	});

	it("opens and closes the exercise detail and replace modals", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "View exercise details" }),
		);
		await expect
			.element(screen.getByText("exercise-detail-open"))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Close detail" }));
		await expect
			.element(screen.getByText("exercise-detail-open"))
			.not.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Replace with similar exercise" }),
		);
		await expect
			.element(screen.getByText("replace-exercise-open"))
			.toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Close replace" }),
		);
		await expect
			.element(screen.getByText("replace-exercise-open"))
			.not.toBeInTheDocument();
	});

	it("toggles the group open state and closes the delete modal", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeInTheDocument();

		await userEvent.click(screen.getByText("Barbell Row"));
		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.not.toBeInTheDocument();

		await userEvent.click(screen.getByText("Barbell Row"));
		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Delete exercise" }),
		);
		await expect
			.element(screen.getByRole("heading", { name: "Delete Exercise" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "No" }));
		await expect
			.element(screen.getByRole("heading", { name: "Delete Exercise" }))
			.not.toBeInTheDocument();
	});

	it("ignores drag end events that do not change order and shows the singular set label", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1"],
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect.element(screen.getByText("1 set")).toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger noop drag end" }),
		);
		await vi.waitFor(() => {
			expect(mockReorderSets).not.toHaveBeenCalled();
		});
	});

	it("surfaces an error toast when reordering sets fails", async () => {
		mockReorderSets.mockRejectedValueOnce(new Error("Set reorder failed"));
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1", "set-2"],
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger drag end" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to reorder sets",
					description: "Set reorder failed",
					variant: "destructive",
				}),
			]);
		});
	});

	it("renders the last performance banner and passes indexed previousSet in CurrentSession", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1", "set-2"],
		});

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
				lastPerformance={{
					sessionId: "prev-session",
					sessionName: "Back Day",
					date: "2026-04-12T12:00:00.000Z",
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
				}}
			/>,
		);

		await expect
			.element(screen.getByText(/Last performed Apr 12 · 1 set$/))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-set-1-1-prev-185x8"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-set-2-2"))
			.toBeInTheDocument();
	});

	it("shows plural set count in last performance banner in CurrentSession", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1", "set-2"],
		});
		const lastPerformance = {
			sessionId: "prev-session",
			sessionName: "Back Day",
			date: "2026-04-12T12:00:00.000Z",
			sets: [
				{
					order: 0,
					type: "NORMAL",
					reps: 8,
					weight: 185,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				},
				{
					order: 1,
					type: "NORMAL",
					reps: 6,
					weight: 195,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
				},
			],
		};

		const currentScreen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
				lastPerformance={lastPerformance}
			/>,
		);
		await expect
			.element(currentScreen.getByText(/Last performed Apr 12 · 2 sets/))
			.toBeInTheDocument();
	});

	it("hides last performance banner and previousSet in EditTemplate", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			setIds: ["set-1", "set-2"],
		});
		const lastPerformance = {
			sessionId: "prev-session",
			sessionName: "Back Day",
			date: "2026-04-12T12:00:00.000Z",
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
		};

		const templateScreen = await render(
			<WorkoutSetGroup
				view={ListView.EditTemplate}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				startRestTimer={vi.fn()}
				lastPerformance={lastPerformance}
			/>,
		);
		await userEvent.click(templateScreen.getByText("Barbell Row"));
		await expect
			.element(templateScreen.getByText(/Last performed/))
			.not.toBeInTheDocument();
		await expect
			.element(templateScreen.getByText("set-row-set-1-1"))
			.toBeInTheDocument();
	});
});
