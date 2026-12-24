import { DndContext, DragOverlay } from "@dnd-kit/core";
import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ArrowUpDown, Dumbbell } from "lucide-react";
import { memo, type ReactNode, useId, useMemo, useRef, useState } from "react";
import { AddExerciseRow } from "@/components/routines/AddExerciseRow";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import { Switch } from "@/components/ui/Switch";
import { useLastPerformance, useReorderSetGroups } from "@/hooks";
import { resolvePlateUnit } from "@/lib/plate-calculator";
import { getSessionProgress } from "@/lib/session-progress";
import type {
	RoutineDayId,
	Units,
	WorkoutSetGroup as WorkoutSetGroupData,
} from "@/lib/types";
import { ListView } from "@/lib/types";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import {
	PlateCalculatorDialog,
	PlateCalculatorPopover,
} from "./PlateCalculator";
import { describeSetGroup } from "./set-group-model";
import { useReorderableList } from "./use-reorderable-list";
import { WorkoutSetGroup } from "./WorkoutSetGroup";

const noRest = () => {};

type WorkoutListProps = {
	setGroups: WorkoutSetGroupData[];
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
	const [isReorderActive, setReorderActive] = useState(false);
	const activeWorkout = view === ListView.CurrentSession;
	const template = view === ListView.EditTemplate;
	const reducedMotion = useReducedMotion();
	const dragHelpId = useId();
	const container = useRef<HTMLDivElement>(null);
	const PlateCalculator = activeWorkout
		? PlateCalculatorDialog
		: PlateCalculatorPopover;
	const reorderSetGroupsMutation = useReorderSetGroups();
	const {
		items: orderedSetGroups,
		ids: setGroupIds,
		move: moveGroup,
		draggingId: draggingGroupId,
		positionMessage,
		dragProps,
	} = useReorderableList({
		items: setGroups,
		save: (ids) => reorderSetGroupsMutation.mutateAsync({ setGroupIds: ids }),
		describePosition: (group, position, total) =>
			`${describeSetGroup(group).title} moved to position ${position} of ${total}.`,
		failureTitle: "Failed to reorder exercises",
		dragByGrip: template,
	});
	const exerciseIds = useMemo(() => {
		if (view !== ListView.CurrentSession) {
			return [];
		}
		const ids = new Set<string>();
		for (const setGroup of orderedSetGroups) {
			for (const set of setGroup.sets) {
				if (set.exerciseId) {
					ids.add(set.exerciseId);
				}
			}
		}
		return Array.from(ids);
	}, [orderedSetGroups, view]);
	const defaultPlateUnit = useMemo(() => {
		const [firstSet] = orderedSetGroups.flatMap(({ sets }) => sets);
		return resolvePlateUnit(
			(firstSet?.weightUnit ?? units.weightUnits[0])?.name,
		);
	}, [orderedSetGroups, units.weightUnits]);
	const lastPerformanceQuery = useLastPerformance(exerciseIds, sessionOrDayId, {
		enabled: view === ListView.CurrentSession && exerciseIds.length > 0,
	});
	const lastPerformanceByExercise = lastPerformanceQuery?.data;
	const groupPositions = useMemo(
		() =>
			orderedSetGroups.map((group) => ({
				id: group.id,
				label: describeSetGroup(group).title,
			})),
		[orderedSetGroups],
	);
	const nextId = activeWorkout
		? getSessionProgress(orderedSetGroups).nextSetId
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
	const draggingGroup = orderedSetGroups[draggingIndex];
	return (
		<div ref={container} className="pb-4">
			{(!activeWorkout || orderedSetGroups.length === 0) && exerciseForm}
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

			<div className="sr-only">
				<InlineFeedback message={positionMessage} />
			</div>
			{/* Exercise List */}
			{orderedSetGroups.length > 0 ? (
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
						<DndContext id="set-groups" {...dragProps}>
							<SortableContext
								items={setGroupIds}
								strategy={verticalListSortingStrategy}
							>
								{orderedSetGroups.map((setGroup, index) => {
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
											moveGroupDown={index + 1 < orderedSetGroups.length}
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
											chooseReturnFocus={() => {
												// Focus the group that takes its place, or Add exercise.
												const neighbor =
													setGroupIds[index + 1] ?? setGroupIds[index - 1];
												return (
													container.current?.querySelector<HTMLElement>(
														neighbor
															? `[data-group-toggle="${CSS.escape(neighbor)}"]`
															: "[data-add-exercise] input, [data-add-exercise] button",
													) ?? null
												);
											}}
											lastPerformanceByExercise={lastPerformanceByExercise}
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
			{activeWorkout && orderedSetGroups.length > 0 && exerciseForm}
		</div>
	);
});

export default WorkoutList;
