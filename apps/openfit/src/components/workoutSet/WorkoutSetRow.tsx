import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Info, Timer, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import {
	useDeleteSet,
	useLatestSaved,
	useRestoreSet,
	useSetPositionsChanging,
	useUpdateSet,
} from "@/hooks";
import {
	findWorkoutSet,
	type SetOrigin,
} from "@/hooks/mutations/use-set-mutations";
import { formatRestSeconds } from "@/lib/rest-timer-storage";
import { toast } from "@/lib/toast";
import type {
	LastPerformanceSetDto,
	SetWithRelations,
	Units,
} from "@/lib/types";
import { ListView, type SetGroupType, SetType } from "@/lib/types";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { ActiveWorkoutSet } from "./ActiveWorkoutSet";
import { ReorderGrip } from "./ReorderGrip";
import { RepUnitMenu } from "./RepUnitMenu";
import { SetDetailsDialog } from "./SetDetailsDialog";
import { SetRestEditor } from "./SetRestEditor";
import { SetTypeMenu } from "./SetTypeMenu";
import { useReorderFocus } from "./use-reorder-focus";
import { WeightUnitMenu } from "./WeightUnitMenu";

const RPE_OPTIONS = [
	{ rpe: 6, rir: "4 RIR" },
	{ rpe: 6.5, rir: "3.5 RIR" },
	{ rpe: 7, rir: "3 RIR" },
	{ rpe: 7.5, rir: "2.5 RIR" },
	{ rpe: 8, rir: "2 RIR" },
	{ rpe: 8.5, rir: "1.5 RIR" },
	{ rpe: 9, rir: "1 RIR" },
	{ rpe: 9.5, rir: "0.5 RIR" },
	{ rpe: 10, rir: "0 RIR" },
] as const;

function parseWeightInput(value: string): number {
	const parsed = Number.parseFloat(value);
	if (!Number.isFinite(parsed) || parsed <= 0) {
		return 0;
	}
	return parsed;
}

function getErrorDescription(error: unknown): string | undefined {
	return error instanceof Error ? error.message : undefined;
}

/**
 * Captures what an uncontrolled field is submitting, and returns how to undo it
 * if the save fails. The field is keyed on the saved value, so its default is
 * that value, and a later save that changes it replaces the field.
 */
function restoreOnFailure(field: HTMLInputElement): () => void {
	const submitted = field.value;
	return () => {
		// Anything typed since is a newer edit with its own save.
		if (field.value === submitted) field.value = field.defaultValue;
	};
}

export const WorkoutSetRow = ({
	view,
	set,
	setNum,
	units,
	origin,
	startRestTimer,
	previousSet,
	exerciseName,
	onExerciseInfoClick,
	next = false,
	round,
	isReorderActive = false,
	onMove,
	moveUp = false,
	moveDown = false,
	placement,
}: {
	view: ListView;
	set: SetWithRelations;
	setNum: number;
	units: Units;
	/** Where Undo puts the set back after a delete. */
	origin: SetOrigin;
	startRestTimer: (seconds: number) => void;
	previousSet?: LastPerformanceSetDto;
	exerciseName?: string;
	onExerciseInfoClick?: () => void;
	next?: boolean;
	round?: number;
	isReorderActive?: boolean;
	onMove?: (delta: number) => void;
	moveUp?: boolean;
	moveDown?: boolean;
	/** Routine days: a grip with a position picker scoped to this set's group. */
	placement?: {
		label: string;
		positions: { id: string; label: string }[];
		index: number;
		moveTo: (index: number) => void;
		describedBy?: string;
	};
}): ReactNode => {
	const active = view === ListView.CurrentSession;
	const reducedMotion = useReducedMotion();
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
		activeIndex,
		index,
	} = useSortable({
		id: set.id,
		disabled: active && !isReorderActive,
		transition: active || reducedMotion ? null : undefined,
	});
	const keepMoveFocus = useReorderFocus(index);
	const isRowDisabled = set.completed && view === ListView.CurrentSession;
	const restoreSetMutation = useRestoreSet();
	const updateSetMutation = useUpdateSet();
	const deleteSetMutation = useDeleteSet();
	const positionsChanging = useSetPositionsChanging();
	const latestSaved = useLatestSaved();
	const [detailsOpen, setDetailsOpen] = useState(false);
	const [restPopoverOpen, setRestPopoverOpen] = useState(false);
	const [rpePopoverOpen, setRpePopoverOpen] = useState(false);
	const [restInput, setRestInput] = useState(() =>
		set.restTime > 0 ? formatRestSeconds(set.restTime) : "",
	);
	const updateSet = (
		input: Parameters<typeof updateSetMutation.mutateAsync>[0],
		onFailure?: () => void,
	) => {
		// Not `mutate(input, { onError })`: that callback is dropped once the row
		// starts another save or unmounts, and this failure would go unreported.
		void updateSetMutation.mutateAsync(input).catch((error: unknown) => {
			onFailure?.();
			toast.error({
				title: "Failed to save set",
				description: getErrorDescription(error),
			});
		});
	};
	const handleDelete = async () => {
		if (positionsChanging) return;
		// Captured now: the row, and its group, may be gone once Undo is pressed.
		const { owner, groupPosition, position } = origin;
		const { set: saved, setGroup } = latestSaved(set, origin.setGroup);
		// The response types still widen both types to `string`.
		const deleted = {
			owner,
			setGroup: {
				id: setGroup.id,
				type: setGroup.type as SetGroupType,
				comment: setGroup.comment ?? null,
				position: groupPosition,
			},
			set: {
				id: saved.id,
				exerciseId: saved.exerciseId,
				type: saved.type as SetType,
				reps: saved.reps,
				repetitionUnitId: saved.repetitionUnitId,
				weight: saved.weight,
				weightUnitId: saved.weightUnitId,
				restTime: saved.restTime,
				rpe: saved.rpe ?? null,
				completed: saved.completed,
				position,
			},
		};
		const undo = async () => {
			try {
				await restoreSetMutation.mutateAsync(deleted);
			} catch (error) {
				toast.error({
					title: "Failed to restore set",
					description: getErrorDescription(error),
				});
			}
		};
		try {
			// Unlike `mutate` callbacks, this still settles after the row unmounts.
			await deleteSetMutation.mutateAsync(set.id);
		} catch (error) {
			toast.error({
				title: "Failed to delete set",
				description: getErrorDescription(error),
			});
			return;
		}
		setDetailsOpen(false);
		toast.info({
			title: "Set deleted",
			action: { label: "Undo", onClick: undo },
		});
	};
	const handleRestPopoverOpenChange = (nextOpen: boolean) => {
		setRestPopoverOpen(nextOpen);
		if (nextOpen) {
			setRestInput(set.restTime > 0 ? formatRestSeconds(set.restTime) : "");
		}
	};
	const handleSaveRestTime = (seconds: number) => {
		updateSet({
			id: set.id,
			restTime: Math.max(0, seconds),
		});
		setRestPopoverOpen(false);
	};
	const handleSaveRpe = (nextRpe: number | null) => {
		updateSet({
			id: set.id,
			rpe: nextRpe,
		});
		setRpePopoverOpen(false);
	};
	const handle = (
		<Button
			variant="ghost"
			size="icon"
			className="touch-manipulation h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
			{...attributes}
			{...listeners}
			aria-label={active ? "Drag to reorder set" : undefined}
		>
			<GripVertical className="h-4 w-4" />
		</Button>
	);
	const repUnitMenu = (
		<RepUnitMenu
			id={set.id}
			label={set.repetitionUnit?.name ?? "reps"}
			units={units}
			onChange={(repUnit) => {
				updateSet({
					id: set.id,
					repetitionUnitId: repUnit.id,
				});
			}}
		/>
	);
	const weightUnitMenu = (
		<WeightUnitMenu
			id={set.id}
			label={set.weightUnit?.name ?? "lbs"}
			units={units}
			onChange={(weightUnit) => {
				updateSet({
					id: set.id,
					weightUnitId: weightUnit.id,
				});
			}}
		/>
	);
	const restPopover = (
		<Popover open={restPopoverOpen} onOpenChange={handleRestPopoverOpenChange}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={isRowDisabled}
					aria-label={
						set.restTime > 0
							? `Rest time ${formatRestSeconds(set.restTime)}`
							: "Set rest time"
					}
					className={`h-8 shrink-0 gap-1 rounded-full text-xs font-medium ${
						set.restTime > 0
							? "px-2 bg-muted/60 text-foreground hover:bg-muted"
							: "px-1.5 text-quiet-foreground hover:text-foreground"
					}`}
				>
					<Timer className="h-3.5 w-3.5 shrink-0" />
					{set.restTime > 0 && (
						<span className="tempo-numeric">
							{formatRestSeconds(set.restTime)}
						</span>
					)}
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-64 p-3" align="end">
				<SetRestEditor
					value={restInput}
					onChange={setRestInput}
					savedSeconds={set.restTime}
					onSave={handleSaveRestTime}
					onCancel={() => setRestPopoverOpen(false)}
				/>
			</PopoverContent>
		</Popover>
	);
	const effortPopover = (
		<Popover open={rpePopoverOpen} onOpenChange={setRpePopoverOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={isRowDisabled}
					aria-label={set.rpe != null ? `RPE ${set.rpe}` : "Set RPE"}
					className={`h-8 shrink-0 gap-1 rounded-full text-xs font-medium tempo-numeric ${
						set.rpe != null
							? "px-2 bg-muted/60 text-foreground hover:bg-muted"
							: "px-1.5 text-quiet-foreground hover:text-foreground"
					}`}
				>
					<span>{set.rpe != null ? `RPE ${set.rpe}` : "RPE"}</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-60 p-3" align="end">
				<div className="space-y-2.5">
					<div>
						<p className="text-xs font-medium">Effort (RPE / RIR)</p>
						<p className="text-[11px] text-muted-foreground">
							Rate of perceived exertion
						</p>
					</div>
					<div className="grid grid-cols-3 gap-1.5">
						{RPE_OPTIONS.map((option) => (
							<Button
								key={option.rpe}
								type="button"
								variant={set.rpe === option.rpe ? "secondary" : "outline"}
								size="sm"
								className="h-auto py-1.5 px-1.5 flex-col gap-0 leading-tight"
								onClick={() => handleSaveRpe(option.rpe)}
							>
								<span className="text-xs font-semibold tempo-numeric">
									{option.rpe}
								</span>
								<span className="text-[10px] text-muted-foreground tempo-numeric">
									{option.rir}
								</span>
							</Button>
						))}
					</div>
					<div className="flex justify-end pt-1 border-t">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							className="h-7 px-2 text-xs text-muted-foreground"
							onClick={() => handleSaveRpe(null)}
						>
							Clear RPE
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
	const deleteButton = (
		<Button
			variant="ghost"
			size="icon"
			className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
			aria-disabled={positionsChanging}
			onClick={() => void handleDelete()}
			aria-label="Delete set"
		>
			<Trash2 className="h-4 w-4" />
		</Button>
	);
	if (active) {
		const label =
			round === undefined
				? set.type === SetType.NORMAL
					? `Set ${setNum}`
					: set.type
				: `Round ${round} · ${set.exercise?.name ?? "Unknown exercise"}`;
		const context =
			round === undefined
				? `set ${set.order + 1} for ${set.exercise?.name ?? "Unknown exercise"}`
				: label;
		return (
			<div
				ref={setNodeRef}
				style={
					isDragging
						? {
								transform: CSS.Translate.toString(transform),
								position: "relative",
								zIndex: 1,
							}
						: undefined
				}
				data-insertion={
					isOver && !isDragging && activeIndex !== index
						? activeIndex > index
							? "top"
							: "bottom"
						: undefined
				}
			>
				<ActiveWorkoutSet
					set={set}
					label={label}
					context={context}
					next={next}
					previous={previousSet}
					save={async (update) => {
						// biome-ignore lint/plugin: ActiveWorkoutSet's toggleLogged awaits this and shows the error.
						const workout = await updateSetMutation.mutateAsync({
							id: set.id,
							...update,
						});
						const restTime = findWorkoutSet(workout, set.id)?.restTime ?? 0;
						if (update.completed && restTime > 0) startRestTimer(restTime);
					}}
					reorder={
						isReorderActive && (
							<>
								{handle}
								<Button
									size="sm"
									variant="ghost"
									aria-label={`Move ${context} up`}
									aria-disabled={!moveUp}
									onClick={(event) => {
										if (moveUp) {
											keepMoveFocus(event.currentTarget);
											onMove?.(-1);
										}
									}}
								>
									↑
								</Button>
								<Button
									size="sm"
									variant="ghost"
									aria-label={`Move ${context} down`}
									aria-disabled={!moveDown}
									onClick={(event) => {
										if (moveDown) {
											keepMoveFocus(event.currentTarget);
											onMove?.(1);
										}
									}}
								>
									↓
								</Button>
							</>
						)
					}
					details={(busy) => (
						<SetDetailsDialog
							context={context}
							open={detailsOpen}
							onOpenChange={setDetailsOpen}
							busy={busy}
							restSeconds={set.restTime}
							logged={set.completed}
							saveRest={(restTime) =>
								updateSetMutation.mutateAsync({ id: set.id, restTime })
							}
							settings={
								<>
									<SetTypeMenu set={set} setNum={setNum} />
									{repUnitMenu}
									{weightUnitMenu}
									{effortPopover}
								</>
							}
							actions={
								<>
									{exerciseName && onExerciseInfoClick && (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={onExerciseInfoClick}
										>
											View {exerciseName}
										</Button>
									)}
									{deleteButton}
								</>
							}
						/>
					)}
				/>
			</div>
		);
	}
	return (
		<div
			ref={setNodeRef}
			style={{
				transform: placement
					? CSS.Translate.toString(transform)
					: CSS.Transform.toString(transform),
				transition,
			}}
			className={`flex items-center gap-1.5 sm:gap-3 px-2 sm:px-4 py-3 min-h-[56px] hover:bg-muted/20 ${isDragging && placement ? "relative bg-card opacity-40 outline-2 outline-dashed outline-primary -outline-offset-2" : ""}`}
		>
			{placement ? (
				<ReorderGrip
					label={placement.label}
					positions={placement.positions}
					index={placement.index}
					onMove={placement.moveTo}
					listeners={listeners}
					setActivatorNodeRef={setActivatorNodeRef}
					describedBy={placement.describedBy}
				/>
			) : (
				handle
			)}

			<SetTypeMenu set={set} setNum={setNum} />

			<div className="flex-1 min-w-0">
				{exerciseName && (
					<div className="mb-1 flex items-center min-w-0">
						{onExerciseInfoClick ? (
							<button
								type="button"
								onClick={onExerciseInfoClick}
								className="inline-flex items-center gap-1 max-w-full rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/15 transition-colors truncate"
							>
								<span className="truncate">{exerciseName}</span>
								<Info className="h-3 w-3 shrink-0 opacity-75" />
							</button>
						) : (
							<span className="inline-flex items-center max-w-full rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground truncate">
								{exerciseName}
							</span>
						)}
					</div>
				)}
				<div className="flex flex-wrap sm:flex-nowrap gap-1.5 sm:gap-2 items-center min-w-0">
					<div className="flex items-center gap-0.5 flex-1 min-w-[84px]">
						<Input
							key={`reps-${set.id}-${set.reps}`}
							type="text"
							inputMode="numeric"
							aria-label="Reps"
							disabled={isRowDisabled}
							defaultValue={set.reps}
							className="h-9 px-1.5 sm:px-3 text-sm text-right font-medium flex-1 min-w-11 tempo-numeric"
							onBlur={(event) => {
								updateSet(
									{
										id: set.id,
										reps: Number.parseInt(event.target.value, 10) || 0,
									},
									restoreOnFailure(event.target),
								);
							}}
						/>
						{repUnitMenu}
					</div>

					<div className="flex items-center gap-0.5 flex-1 min-w-[84px]">
						<Input
							key={`weight-${set.id}-${set.weight}`}
							type="text"
							inputMode="decimal"
							aria-label="Weight"
							disabled={isRowDisabled}
							defaultValue={set.weight}
							className="h-9 px-1.5 sm:px-3 text-sm text-right font-medium flex-1 min-w-11 tempo-numeric"
							onBlur={(event) => {
								updateSet(
									{
										id: set.id,
										weight: parseWeightInput(event.target.value),
									},
									restoreOnFailure(event.target),
								);
							}}
						/>
						{weightUnitMenu}
					</div>

					{restPopover}
					{effortPopover}
				</div>
			</div>

			{deleteButton}
		</div>
	);
};

export default WorkoutSetRow;
