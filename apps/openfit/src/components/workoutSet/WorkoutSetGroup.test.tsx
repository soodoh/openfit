import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { SetOrigin } from "@/hooks/mutations/use-set-mutations";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { SetGroupWithRelations, Units } from "@/lib/types";
import { ListView, SetGroupType, SetType } from "@/lib/types";
import { WorkoutSetGroup } from "./WorkoutSetGroup";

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
		Translate: {
			toString: () => "",
		},
	},
}));

vi.mock("@/components/exercises/ExerciseDetailModal", () => ({
	ExerciseDetailModal: ({
		open,
		onClose,
		exercise,
	}: {
		open: boolean;
		onClose: () => void;
		exercise: { name: string };
	}) =>
		open ? (
			<div>
				<span>{`exercise-detail-open:${exercise.name}`}</span>
				<button type="button" onClick={onClose}>
					Close detail
				</button>
			</div>
		) : null,
}));

vi.mock("./AddSupersetExerciseModal", () => ({
	AddSupersetExerciseModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div>
				<span>add-superset-exercise-open</span>
				<button type="button" onClick={onClose}>
					Close add superset
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/exercises/ReplaceExerciseModal", () => ({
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

vi.mock("./WorkoutSetRow", () => ({
	WorkoutSetRow: ({
		setNum,
		set,
		previousSet,
		exerciseName,
		onExerciseInfoClick,
		origin,
	}: {
		setNum: number;
		set: { id: string };
		previousSet?: { weight: number; reps: number };
		exerciseName?: string;
		onExerciseInfoClick?: () => void;
		origin: SetOrigin;
	}) => (
		<div data-testid={`origin-${set.id}`} data-origin={JSON.stringify(origin)}>
			<span>
				{`set-row-${set.id}-${setNum}`}
				{exerciseName ? `-${exerciseName}` : ""}
				{previousSet ? `-prev-${previousSet.weight}x${previousSet.reps}` : ""}
			</span>
			{exerciseName && onExerciseInfoClick && (
				<button type="button" onClick={onExerciseInfoClick}>
					{`row-info-${set.id}`}
				</button>
			)}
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

// The API returns `exercise: null` for a set of another user's custom exercise.
const buildGroupWithHiddenSets = (
	...exercises: ({ id: string; name: string; imageUrl: null } | string)[]
): SetGroupWithRelations => {
	const group = buildSetGroup({
		exercise: null,
		completed: false,
		setIds: exercises.map((_, index) => `set-${index + 1}`),
	});
	return {
		...group,
		sets: group.sets.map((set, index) => {
			const exercise = exercises[index];
			return typeof exercise === "string"
				? { ...set, exerciseId: exercise }
				: { ...set, exerciseId: exercise.id, exercise };
		}),
	};
};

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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen.getByRole("menuitem", { name: "Bulk edit sets" }).click();
		await expect
			.element(screen.getByRole("heading", { name: "Bulk Update Sets" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen.getByRole("menuitem", { name: "Add comment" }).click();
		await expect
			.element(screen.getByRole("heading", { name: "Update Set Comment" }))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen.getByRole("menuitem", { name: "Delete exercise" }).click();
		await expect
			.element(screen.getByRole("heading", { name: "Delete Barbell Row?" }))
			.toBeInTheDocument();
	});

	it("tells each set where Undo should put it back", async () => {
		const setGroup = buildSetGroup({
			exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
			completed: false,
			comment: "Slow",
			setIds: ["set-1", "set-2"],
		});
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect.element(screen.getByTestId("origin-set-2")).toHaveAttribute(
			"data-origin",
			JSON.stringify({
				owner: { type: "session", id: "session-1" },
				setGroup,
				groupPosition: 2,
				position: 1,
			}),
		);
	});

	it("stays open when all sets become completed in current-session view", async () => {
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildSetGroup({
					exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
					completed: false,
				})}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeVisible();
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen
			.getByRole("menuitem", { name: "View Barbell Row details" })
			.click();
		await expect
			.element(screen.getByText("exercise-detail-open:Barbell Row"))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Close detail" }));
		await expect
			.element(screen.getByText("exercise-detail-open:Barbell Row"))
			.not.toBeInTheDocument();

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen
			.getByRole("menuitem", { name: "Replace with similar exercise" })
			.click();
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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

		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await screen.getByRole("menuitem", { name: "Delete exercise" }).click();
		await expect
			.element(screen.getByRole("heading", { name: "Delete Barbell Row?" }))
			.toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Cancel", exact: true }),
		);
		await expect
			.element(screen.getByRole("heading", { name: "Delete Barbell Row?" }))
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect.element(screen.getByText("0/1 logged")).toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Trigger noop drag end" }),
		);
		await vi.waitFor(() => {
			expect(mockReorderSets).not.toHaveBeenCalled();
		});
	});

	it("surfaces an error toast when adding a set to a single-exercise group fails", async () => {
		mockCreateSet.mockRejectedValueOnce(new Error("Set creation failed"));
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildSetGroup({
					exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
					completed: false,
				})}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Failed to add set",
					description: "Set creation failed",
					variant: "destructive",
				}),
			]);
		});
	});

	it("disables Add Set on a single-exercise group while the request is pending", async () => {
		const pending = Promise.withResolvers<unknown>();
		mockCreateSet.mockReturnValueOnce(pending.promise);
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildSetGroup({
					exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
					completed: false,
				})}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);
		const addSet = screen.getByRole("button", { name: "Add Set" });

		await userEvent.click(addSet);
		await expect.element(addSet).toBeDisabled();

		pending.resolve({});
		await expect.element(addSet).toBeEnabled();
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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
				owner={{ type: "session", id: "session-1" }}
				position={2}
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

	it("opens AddSupersetExerciseModal from exercise tools and shows Superset badge on SUPERSET type", async () => {
		const setGroup: SetGroupWithRelations = {
			...buildSetGroup({
				exercise: { id: "exercise-1", name: "Barbell Row", imageUrl: null },
				completed: false,
			}),
			type: SetGroupType.SUPERSET,
		};

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect.element(screen.getByText("Superset")).toBeInTheDocument();
		await screen.getByRole("button", { name: "Tools for Barbell Row" }).click();
		await expect
			.element(
				screen.getByRole("menuitem", { name: "Replace with similar exercise" }),
			)
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add exercise to superset" }),
		);
		await expect
			.element(screen.getByText("add-superset-exercise-open"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Close add superset" }),
		);
		await expect
			.element(screen.getByText("add-superset-exercise-open"))
			.not.toBeInTheDocument();
	});

	it("renders multi-exercise superset header, per-exercise set numbering, per-exercise previousSet, and exercise info actions", async () => {
		const bench = { id: "bench", name: "Bench Press", imageUrl: null };
		const row = { id: "row", name: "Dumbbell Row", imageUrl: null };
		const setGroup: SetGroupWithRelations = {
			id: "group-superset",
			userId: "user-1",
			routineDayId: null,
			sessionId: "session-1",
			type: SetGroupType.SUPERSET,
			order: 0,
			comment: null,
			sets: [
				{
					id: "s1",
					userId: "user-1",
					setGroupId: "group-superset",
					exerciseId: "bench",
					type: SetType.WARMUP,
					order: 0,
					reps: 10,
					repetitionUnitId: "rep",
					weight: 135,
					weightUnitId: "weight",
					restTime: 60,
					completed: false,
					exercise: bench,
					repetitionUnit: { id: "rep", name: "Reps" },
					weightUnit: { id: "weight", name: "lb" },
				},
				{
					id: "s2",
					userId: "user-1",
					setGroupId: "group-superset",
					exerciseId: "bench",
					type: SetType.NORMAL,
					order: 1,
					reps: 8,
					repetitionUnitId: "rep",
					weight: 185,
					weightUnitId: "weight",
					restTime: 90,
					completed: false,
					exercise: bench,
					repetitionUnit: { id: "rep", name: "Reps" },
					weightUnit: { id: "weight", name: "lb" },
				},
				{
					id: "s3",
					userId: "user-1",
					setGroupId: "group-superset",
					exerciseId: "row",
					type: SetType.NORMAL,
					order: 2,
					reps: 10,
					repetitionUnitId: "rep",
					weight: 70,
					weightUnitId: "weight",
					restTime: 90,
					completed: false,
					exercise: row,
					repetitionUnit: { id: "rep", name: "Reps" },
					weightUnit: { id: "weight", name: "lb" },
				},
				{
					id: "s4",
					userId: "user-1",
					setGroupId: "group-superset",
					exerciseId: "bench",
					type: SetType.NORMAL,
					order: 3,
					reps: 8,
					repetitionUnitId: "rep",
					weight: 185,
					weightUnitId: "weight",
					restTime: 90,
					completed: false,
					exercise: bench,
					repetitionUnit: { id: "rep", name: "Reps" },
					weightUnit: { id: "weight", name: "lb" },
				},
				{
					id: "s5",
					userId: "user-1",
					setGroupId: "group-superset",
					exerciseId: "row",
					type: SetType.NORMAL,
					order: 4,
					reps: 10,
					repetitionUnitId: "rep",
					weight: 70,
					weightUnitId: "weight",
					restTime: 90,
					completed: false,
					exercise: row,
					repetitionUnit: { id: "rep", name: "Reps" },
					weightUnit: { id: "weight", name: "lb" },
				},
			],
		};

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
				lastPerformanceByExercise={{
					bench: {
						sessionId: "prev-1",
						sessionName: "Upper A",
						date: "2026-04-12T12:00:00.000Z",
						sets: [
							{
								order: 0,
								type: "WARMUP",
								reps: 10,
								weight: 135,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
							},
							{
								order: 1,
								type: "NORMAL",
								reps: 8,
								weight: 180,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
							},
						],
					},
					row: {
						sessionId: "prev-2",
						sessionName: "Upper A",
						date: "2026-04-10T12:00:00.000Z",
						sets: [
							{
								order: 0,
								type: "NORMAL",
								reps: 12,
								weight: 65,
								weightUnit: "lbs",
								repetitionUnit: "Reps",
							},
						],
					},
				}}
			/>,
		);

		await expect
			.element(screen.getByText("Bench Press + Dumbbell Row"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Superset")).toBeInTheDocument();
		await expect.element(screen.getByText("0/5 logged")).toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Replace with similar exercise" }),
			)
			.not.toBeInTheDocument();

		// Multi-exercise last performance banner
		await expect.element(screen.getByText(/Bench Press:/)).toBeInTheDocument();
		await expect
			.element(screen.getByText(/Apr 12 · 2 sets/))
			.toBeInTheDocument();
		await expect.element(screen.getByText(/Dumbbell Row:/)).toBeInTheDocument();
		await expect
			.element(screen.getByText(/Apr 10 · 1 set/))
			.toBeInTheDocument();

		// Per-exercise set numbering and per-exercise zero-based previousSet matching
		await expect
			.element(screen.getByText("set-row-s1-0-Bench Press-prev-135x10"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-s2-1-Bench Press-prev-180x8"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-s3-1-Dumbbell Row-prev-65x12"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-s4-2-Bench Press"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-s5-2-Dumbbell Row"))
			.toBeInTheDocument();

		// Row-level exercise info opens ExerciseDetailModal for that exercise
		await userEvent.click(screen.getByRole("button", { name: "row-info-s3" }));
		await expect
			.element(screen.getByText("exercise-detail-open:Dumbbell Row"))
			.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Close detail" }));

		// Header info dropdown opens ExerciseDetailModal for chosen exercise
		await userEvent.click(
			screen.getByRole("button", {
				name: "Tools for Bench Press + Dumbbell Row",
			}),
		);
		await userEvent.click(
			screen.getByRole("menuitem", { name: "View Bench Press details" }),
		);
		await expect
			.element(screen.getByText("exercise-detail-open:Bench Press"))
			.toBeInTheDocument();
	});

	it("formats title with '+ N more' for 3+ exercises and supports Add Set dropdown actions", async () => {
		const bench = { id: "bench", name: "Bench Press", imageUrl: null };
		const row = { id: "row", name: "Dumbbell Row", imageUrl: null };
		const curl = { id: "curl", name: "Bicep Curl", imageUrl: null };
		const setGroup: SetGroupWithRelations = {
			id: "group-triset",
			userId: "user-1",
			routineDayId: null,
			sessionId: "session-1",
			type: SetGroupType.NORMAL,
			order: 0,
			comment: null,
			sets: [bench, row, curl].map((ex, index) => ({
				id: `s-${index}`,
				userId: "user-1",
				setGroupId: "group-triset",
				exerciseId: ex.id,
				type: SetType.NORMAL,
				order: index,
				reps: 10,
				repetitionUnitId: "rep",
				weight: 50,
				weightUnitId: "weight",
				restTime: 60,
				completed: false,
				exercise: ex,
				repetitionUnit: { id: "rep", name: "Reps" },
				weightUnit: { id: "weight", name: "lb" },
			})),
		};

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={setGroup}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await expect
			.element(screen.getByText("Bench Press + Dumbbell Row + 1 more"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Superset")).toBeInTheDocument();

		// Add round (1 set each) sends one request, in displayed exercise order
		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add round (1 set each)" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({ title: "Round added", variant: "success" }),
			]);
		});
		expect(mockCreateSet).toHaveBeenCalledTimes(1);
		expect(mockCreateSet).toHaveBeenCalledWith({
			setGroupId: "group-triset",
			exerciseIds: ["bench", "row", "curl"],
		});
		toast.clear();

		// Add single set for a specific exercise
		mockCreateSet.mockClear();
		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add set: Dumbbell Row" }),
		);

		await vi.waitFor(() => {
			expect(mockCreateSet).toHaveBeenCalledTimes(1);
			expect(mockCreateSet).toHaveBeenCalledWith({
				setGroupId: "group-triset",
				exerciseId: "row",
			});
		});

		// Surfaces error toast if adding a single set fails
		mockCreateSet.mockRejectedValueOnce(new Error("Set creation failed"));
		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add set: Bicep Curl" }),
		);

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						title: "Failed to add set",
						description: "Set creation failed",
						variant: "destructive",
					}),
				]),
			);
		});

		// Keeps the add control disabled while the round is pending, then shows one error
		toast.clear();
		mockCreateSet.mockClear();
		const pending = Promise.withResolvers<unknown>();
		mockCreateSet.mockReturnValueOnce(pending.promise);
		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add round (1 set each)" }),
		);
		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeDisabled();

		pending.reject(new Error("Round creation failed"));

		await expect
			.element(screen.getByRole("button", { name: "Add Set" }))
			.toBeEnabled();
		expect(getToastsSnapshot()).toEqual([
			expect.objectContaining({
				title: "Failed to add round",
				description: "Round creation failed",
				variant: "destructive",
			}),
		]);
		expect(mockCreateSet).toHaveBeenCalledTimes(1);
	});

	it("keeps a group with a hidden exercise multi-exercise", async () => {
		const bench = { id: "bench", name: "Bench Press", imageUrl: null };

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.ViewSession}
				setGroup={buildGroupWithHiddenSets(bench, "hidden")}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);
		await userEvent.click(screen.getByText("Bench Press", { exact: true }));

		await expect
			.element(screen.getByText("set-row-set-1-1-Bench Press"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("set-row-set-2-1-Unknown exercise"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "row-info-set-2" }))
			.not.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Replace with similar exercise" }),
			)
			.not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		expect(screen.getByRole("menuitem").elements()).toHaveLength(2);
		await userEvent.click(
			screen.getByRole("menuitem", { name: "Add round (1 set each)" }),
		);
		await vi.waitFor(() => {
			expect(mockCreateSet).toHaveBeenCalledWith({
				setGroupId: "group-1",
				exerciseIds: ["bench"],
			});
		});
	});

	it("does not offer to replace a group with a hidden exercise in the active workout", async () => {
		const bench = { id: "bench", name: "Bench Press", imageUrl: null };
		const hiddenPerformance = {
			sessionId: "prev-1",
			sessionName: "Push",
			date: "2025-01-01T12:00:00.000Z",
			sets: [
				{
					order: 0,
					type: SetType.NORMAL,
					reps: 5,
					weight: 99,
					weightUnit: "lb",
					repetitionUnit: "Reps",
				},
			],
		};

		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildGroupWithHiddenSets("hidden", bench)}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
				lastPerformance={hiddenPerformance}
				lastPerformanceByExercise={{ hidden: hiddenPerformance }}
			/>,
		);

		// The hidden exercise's last performance is not the visible one's.
		await expect
			.element(screen.getByText("set-row-set-2-1-Bench Press", { exact: true }))
			.toBeInTheDocument();
		await screen.getByRole("button", { name: "Tools for Bench Press" }).click();
		await expect
			.element(
				screen.getByRole("menuitem", { name: "View Bench Press details" }),
			)
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("menuitem", {
					name: "Replace with similar exercise",
				}),
			)
			.not.toBeInTheDocument();
	});

	it("does not add a set to a group of several hidden exercises", async () => {
		const screen = await render(
			<WorkoutSetGroup
				view={ListView.CurrentSession}
				setGroup={buildGroupWithHiddenSets("hidden-1", "hidden-2")}
				isReorderActive={false}
				units={mockUnits}
				owner={{ type: "session", id: "session-1" }}
				position={2}
				startRestTimer={vi.fn()}
			/>,
		);

		await userEvent.click(screen.getByRole("button", { name: "Add Set" }));
		await expect.element(screen.getByRole("menuitem")).not.toBeInTheDocument();
		expect(mockCreateSet).not.toHaveBeenCalled();
	});
});
