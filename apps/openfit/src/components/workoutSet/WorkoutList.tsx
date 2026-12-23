import type { DragEndEvent } from "@dnd-kit/core";
import {
	DndContext,
	DragOverlay,
	KeyboardSensor,
	MouseSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ArrowUpDown, Dumbbell } from "lucide-react";
import {
	memo,
	type ReactNode,
	useId,
	useMemo,
	useOptimistic,
	useRef,
	useState,
	useTransition,
} from "react";
import { AddExerciseRow } from "@/components/routines/AddExerciseRow";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { useLastPerformance, useReorderSetGroups } from "@/hooks";
import { resolvePlateUnit } from "@/lib/plate-calculator";
import { toast } from "@/lib/toast";
import type { RoutineDayId, SetGroupWithRelations, Units } from "@/lib/types";
import { ListView } from "@/lib/types";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { getGroupTitle } from "./group-title";
import {
	PlateCalculatorDialog,
	PlateCalculatorPopover,
} from "./PlateCalculator";
import { REORDER_ACTIVATION } from "./ReorderGrip";
import { WorkoutSetGroup } from "./WorkoutSetGroup";

const noRest = () => {};

type WorkoutListProps = {
	setGroups: SetGroupWithRelations[];
	units: Units;
	sessionOrDayId: RoutineDayId;
} & (
	| {
			view: typeof ListView.CurrentSession;
			startRestTimer: (seconds: number) => void;
	  }
	| {
			view: Exclude<ListView, typeof ListView.CurrentSession>;
			startRestTimer?: never;
	  }
);

export const WorkoutList = memo(function WorkoutList({
	view,
	setGroups,
	units,
	sessionOrDayId,
	startRestTimer = noRest,
}: WorkoutListProps): ReactNode {
	const [, startTransition] = useTransition();
	const [optimisticSetGroups, optimisticUpdateSetGroups] = useOptimistic<
		SetGroupWithRelations[],
		SetGroupWithRelations[]
	>(setGroups, (_, newSetGroups) => newSetGroups);
	const [isReorderActive, setReorderActive] = useState(false);
	const activeWorkout = view === ListView.CurrentSession;
	const template = view === ListView.EditTemplate;
	const reducedMotion = useReducedMotion();
	const dragHelpId = useId();
	const [draggingGroupId, setDraggingGroupId] = useState<string>();
	const container = useRef<HTMLDivElement>(null);
	const PlateCalculator = activeWorkout
		? PlateCalculatorDialog
		: PlateCalculatorPopover;
	const [positionMessage, setPositionMessage] = useState<string>();
	const reorderSetGroupsMutation = useReorderSetGroups();
	const setGroupIds = useMemo(
		() => optimisticSetGroups.map((sg) => sg.id),
		[optimisticSetGroups],
	);
	const exerciseIds = useMemo(() => {
		if (view !== ListView.CurrentSession) {
			return [];
		}
		const ids = new Set<string>();
		for (const setGroup of optimisticSetGroups) {
			for (const set of setGroup.sets) {
				if (set.exerciseId) {
					ids.add(set.exerciseId);
				}
			}
		}
		return Array.from(ids);
	}, [optimisticSetGroups, view]);
	const defaultPlateUnit = useMemo(() => {
		for (const setGroup of optimisticSetGroups) {
			for (const set of setGroup.sets) {
				if (set.weightUnit?.name) {
					return resolvePlateUnit(set.weightUnit.name);
				}
			}
		}
		return resolvePlateUnit(units.weightUnits[0]?.name);
	}, [optimisticSetGroups, units.weightUnits]);
	const lastPerformanceQuery = useLastPerformance(exerciseIds, sessionOrDayId, {
		enabled: view === ListView.CurrentSession && exerciseIds.length > 0,
	});
	const lastPerformanceByExercise = lastPerformanceQuery?.data;
	const mouseSensor = useSensor(MouseSensor);
	const touchSensor = useSensor(TouchSensor);
	const keyboardSensor = useSensor(KeyboardSensor);
	// A routine grip's tap or keypress opens the position picker instead of dragging.
	const gripMouseSensor = useSensor(MouseSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const gripTouchSensor = useSensor(TouchSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const sensors = useSensors(
		...(template
			? [gripMouseSensor, gripTouchSensor]
			: [mouseSensor, touchSensor, keyboardSensor]),
	);
	const groupPositions = useMemo(
		() =>
			optimisticSetGroups.map((group) => ({
				id: group.id,
				label: getGroupTitle(group),
			})),
		[optimisticSetGroups],
	);
	const moveGroup = (id: string, newIndex: number) => {
		if (reorderSetGroupsMutation.isPending) return;
		const oldIndex = optimisticSetGroups.findIndex((group) => group.id === id);
		if (
			oldIndex < 0 ||
			newIndex < 0 ||
			newIndex >= optimisticSetGroups.length ||
			oldIndex === newIndex
		)
			return;
		const newSetGroups = arrayMove(optimisticSetGroups, oldIndex, newIndex);
		startTransition(async () => {
			optimisticUpdateSetGroups(newSetGroups);
			try {
				await reorderSetGroupsMutation.mutateAsync({
					setGroupIds: newSetGroups.map((group) => group.id),
				});
				if (activeWorkout || template)
					setPositionMessage(
						`${getGroupTitle(newSetGroups[newIndex])} moved to position ${newIndex + 1} of ${newSetGroups.length}.`,
					);
			} catch (error) {
				toast.error({
					title: "Failed to reorder exercises",
					description: error instanceof Error ? error.message : undefined,
				});
			}
		});
	};
	const handleSort = ({ active, over }: DragEndEvent) => {
		setDraggingGroupId(undefined);
		if (over)
			moveGroup(String(active.id), setGroupIds.indexOf(String(over.id)));
	};
	const nextId = activeWorkout
		? optimisticSetGroups
				.find((group) => group.sets.some((set) => !set.completed))
				?.sets.find((set) => !set.completed)?.id
		: undefined;
	const exerciseForm = (
		<div className="py-4" data-add-exercise="">
			<div className="rounded-xl border bg-card p-4">
				<div className="flex items-center gap-3 mb-4">
					<div className="w-8 h-8 rounded-lg bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
						<Dumbbell className="h-4 w-4 text-primary dark:text-foreground" />
					</div>
					<div>
						<h3 className="font-medium text-sm">Add Exercise</h3>
						<p className="text-xs text-muted-foreground">
							Search and add exercises to your workout
						</p>
					</div>
				</div>
				<AddExerciseRow
					sessionOrDayId={sessionOrDayId}
					isSession={view !== ListView.EditTemplate}
				/>
			</div>
		</div>
	);
	const draggingIndex = draggingGroupId
		? setGroupIds.indexOf(draggingGroupId)
		: -1;
	const draggingGroup = optimisticSetGroups[draggingIndex];
	return (
		<div ref={container} className="pb-4">
			{(!activeWorkout || optimisticSetGroups.length === 0) && exerciseForm}
			{/* Controls Section */}
			<div className="py-2">
				<div className="flex flex-wrap items-center justify-between gap-2">
					{template ? (
						<p id={dragHelpId} className="px-1 text-xs text-muted-foreground">
							Drag a grip to move it, or press it to choose a position.
						</p>
					) : (
						<div className="flex items-center gap-3 px-1">
							<div className="flex items-center gap-2">
								<Switch
									id="reorder-switch"
									checked={isReorderActive}
									onCheckedChange={setReorderActive}
								/>
								<Label
									htmlFor="reorder-switch"
									className="tempo-touch-target text-sm text-muted-foreground flex items-center gap-1.5 cursor-pointer"
								>
									<ArrowUpDown className="h-3.5 w-3.5" />
									Reorder exercises
								</Label>
							</div>
						</div>
					)}

					<div className="flex items-center gap-2">
						<PlateCalculator defaultUnit={defaultPlateUnit} />
					</div>
				</div>
			</div>

			{(activeWorkout || template) && (
				<div className="sr-only">
					<InlineFeedback message={positionMessage} />
				</div>
			)}
			{/* Exercise List */}
			{optimisticSetGroups.length > 0 ? (
				<div className="py-4">
					<section
						aria-label={activeWorkout ? "Workout exercises" : undefined}
						className={
							activeWorkout
								? "workout-ledger space-y-3"
								: "rounded-xl border bg-card overflow-hidden divide-y divide-border"
						}
					>
						{activeWorkout && (
							<div
								className="workout-ledger-header workout-ledger-row gap-x-3 px-3 py-2 text-xs font-semibold text-muted-foreground"
								aria-hidden="true"
							>
								<span>Set / exercise</span>
								<span className="text-right">Weight</span>
								<span className="text-right">Reps / time</span>
								<span className="text-right">Previous</span>
								<span>Completion</span>
								<span />
							</div>
						)}
						<DndContext
							id="set-groups"
							onDragStart={({ active }) =>
								setDraggingGroupId(String(active.id))
							}
							onDragCancel={() => setDraggingGroupId(undefined)}
							onDragEnd={handleSort}
							sensors={sensors}
						>
							<SortableContext
								items={setGroupIds}
								strategy={verticalListSortingStrategy}
							>
								{optimisticSetGroups.map((setGroup, index) => {
									const groupExerciseId = setGroup.sets[0]?.exerciseId;
									const lastPerformance =
										view === ListView.CurrentSession && groupExerciseId
											? lastPerformanceByExercise?.[groupExerciseId]
											: undefined;
									return (
										<WorkoutSetGroup
											view={view}
											key={`set-${setGroup.id}`}
											isReorderActive={isReorderActive}
											setGroup={setGroup}
											units={units}
											owner={{
												type: template ? "routineDay" : "session",
												id: sessionOrDayId,
											}}
											position={index}
											startRestTimer={startRestTimer}
											nextId={nextId}
											onMoveGroup={(delta) =>
												moveGroup(setGroup.id, index + delta)
											}
											moveGroupUp={index > 0}
											moveGroupDown={index + 1 < optimisticSetGroups.length}
											placement={
												template
													? {
															positions: groupPositions,
															index,
															moveTo: (to) => moveGroup(setGroup.id, to),
														}
													: undefined
											}
											dragHelpId={template ? dragHelpId : undefined}
											onDeleted={(returnFocus) => {
												// Focus the group that takes its place, or Add exercise.
												const neighbor =
													setGroupIds[index + 1] ?? setGroupIds[index - 1];
												returnFocus.current = neighbor
													? (container.current?.querySelector<HTMLElement>(
															`[data-group-toggle="${CSS.escape(neighbor)}"]`,
														) ?? null)
													: (container.current?.querySelector<HTMLElement>(
															"[data-add-exercise] input, [data-add-exercise] button",
														) ?? null);
											}}
											lastPerformance={lastPerformance}
											lastPerformanceByExercise={
												view === ListView.CurrentSession
													? lastPerformanceByExercise
													: undefined
											}
										/>
									);
								})}
							</SortableContext>
							{template && (
								<DragOverlay dropAnimation={reducedMotion ? null : undefined}>
									{draggingGroup && (
										<div className="rounded-control bg-card px-4 py-3 shadow-raised ring-2 ring-primary">
											<p className="text-sm font-medium">
												{groupPositions[draggingIndex]?.label}
											</p>
											<p className="text-xs text-muted-foreground">
												{draggingGroup.sets.length}{" "}
												{draggingGroup.sets.length === 1 ? "set" : "sets"}
											</p>
										</div>
									)}
								</DragOverlay>
							)}
						</DndContext>
					</section>
				</div>
			) : (
				<div className="py-8">
					<div className="text-center py-12 rounded-xl border border-dashed bg-muted/20">
						<div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
							<Dumbbell className="h-6 w-6 text-muted-foreground" />
						</div>
						<h3 className="font-medium text-muted-foreground mb-1">
							No exercises yet
						</h3>
						<p className="text-sm text-quiet-foreground">
							Add your first exercise using the form above
						</p>
					</div>
				</div>
			)}
			{activeWorkout && optimisticSetGroups.length > 0 && exerciseForm}
		</div>
	);
});

export default WorkoutList;
