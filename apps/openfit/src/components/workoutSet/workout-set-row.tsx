import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Info, Timer, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DurationInput,
	parseDurationToSeconds,
} from "@/components/ui/duration-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useCreateSet, useDeleteSet, useUpdateSet } from "@/hooks";
import { formatLastSetHint } from "@/lib/exercise-metrics";
import { formatRestSeconds } from "@/lib/rest-timer-storage";
import { toast } from "@/lib/toast";
import type {
	LastPerformanceSetDto,
	SetWithRelations,
	Units,
} from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { RepUnitMenu } from "./rep-unit-menu";
import { SetTypeMenu } from "./set-type-menu";
import { WeightUnitMenu } from "./weight-unit-menu";
import { WorkoutTimer } from "./workout-timer";

const REST_TIME_PRESETS = [
	{ label: "0:30", seconds: 30 },
	{ label: "1:00", seconds: 60 },
	{ label: "1:30", seconds: 90 },
	{ label: "2:00", seconds: 120 },
	{ label: "3:00", seconds: 180 },
] as const;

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

const VALID_SET_TYPES = new Set<string>(Object.values(SetType));

function toSetType(value: string): SetType | undefined {
	return VALID_SET_TYPES.has(value) ? (value as SetType) : undefined;
}

function getErrorDescription(error: unknown): string | undefined {
	return error instanceof Error ? error.message : undefined;
}

export const WorkoutSetRow = ({
	view,
	set,
	setNum,
	units,
	startRestTimer,
	previousSet,
	exerciseName,
	onExerciseInfoClick,
}: {
	view: ListView;
	set: SetWithRelations;
	setNum: number;
	units: Units;
	startRestTimer: (seconds: number) => void;
	previousSet?: LastPerformanceSetDto;
	exerciseName?: string;
	onExerciseInfoClick?: () => void;
}): ReactNode => {
	const { attributes, listeners, setNodeRef, transform, transition } =
		useSortable({ id: set.id });
	const isRowDisabled = set.completed && view === ListView.CurrentSession;
	const createSetMutation = useCreateSet();
	const updateSetMutation = useUpdateSet();
	const deleteSetMutation = useDeleteSet();
	const [restPopoverOpen, setRestPopoverOpen] = useState(false);
	const [rpePopoverOpen, setRpePopoverOpen] = useState(false);
	const [restInput, setRestInput] = useState(() =>
		set.restTime > 0 ? formatRestSeconds(set.restTime) : "",
	);
	const updateSet = (input: Parameters<typeof updateSetMutation.mutate>[0]) => {
		updateSetMutation.mutate(input, {
			onError: (error) => {
				toast.error({
					title: "Failed to save set",
					description: getErrorDescription(error),
				});
			},
		});
	};
	const handleDelete = () => {
		const restorePayload = {
			setGroupId: set.setGroupId,
			exerciseId: set.exerciseId,
			type: toSetType(set.type),
			reps: set.reps,
			repetitionUnitId: set.repetitionUnitId,
			weight: set.weight,
			weightUnitId: set.weightUnitId,
			restTime: set.restTime,
			rpe: set.rpe ?? null,
		};
		deleteSetMutation.mutate(set.id, {
			onSuccess: (result) => {
				if (result?.setGroupDeleted) {
					toast.info({
						title: "Set deleted",
					});
					return;
				}
				toast.info({
					title: "Set deleted",
					action: {
						label: "Undo",
						onClick: () => {
							void createSetMutation
								.mutateAsync(restorePayload)
								.catch((error: unknown) => {
									toast.error({
										title: "Failed to restore set",
										description: getErrorDescription(error),
									});
								});
						},
					},
				});
			},
			onError: (error) => {
				toast.error({
					title: "Failed to delete set",
					description: getErrorDescription(error),
				});
			},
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
	return (
		<div
			ref={setNodeRef}
			style={{ transform: CSS.Transform.toString(transform), transition }}
			className={`flex items-center gap-1.5 sm:gap-3 px-2 sm:px-4 py-3 min-h-[56px] transition-colors ${isRowDisabled ? "bg-muted/40" : "hover:bg-muted/20"}`}
		>
			<Button
				variant="ghost"
				size="icon"
				className="touch-manipulation h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
				{...attributes}
				{...listeners}
			>
				<GripVertical className="h-4 w-4" />
			</Button>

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
							className="h-9 px-1.5 sm:px-3 text-sm text-right font-medium flex-1 min-w-11 lining-nums tabular-nums"
							onBlur={(event) => {
								updateSet({
									id: set.id,
									reps: Number.parseInt(event.target.value, 10) || 0,
								});
							}}
						/>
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
					</div>

					<div className="flex items-center gap-0.5 flex-1 min-w-[84px]">
						<Input
							key={`weight-${set.id}-${set.weight}`}
							type="text"
							inputMode="decimal"
							aria-label="Weight"
							disabled={isRowDisabled}
							defaultValue={set.weight}
							className="h-9 px-1.5 sm:px-3 text-sm text-right font-medium flex-1 min-w-11 lining-nums tabular-nums"
							onBlur={(event) => {
								updateSet({
									id: set.id,
									weight: parseWeightInput(event.target.value),
								});
							}}
						/>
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
					</div>

					<Popover
						open={restPopoverOpen}
						onOpenChange={handleRestPopoverOpenChange}
					>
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
										: "px-1.5 text-muted-foreground/70 hover:text-foreground"
								}`}
							>
								<Timer className="h-3.5 w-3.5 shrink-0" />
								{set.restTime > 0 && (
									<span className="lining-nums tabular-nums">
										{formatRestSeconds(set.restTime)}
									</span>
								)}
							</Button>
						</PopoverTrigger>
						<PopoverContent className="w-60 p-3" align="end">
							<form
								className="space-y-3"
								onSubmit={(event) => {
									event.preventDefault();
									handleSaveRestTime(parseDurationToSeconds(restInput) ?? 0);
								}}
							>
								<div className="space-y-1.5">
									<Label htmlFor={`rest-time-${set.id}`} className="text-xs">
										Rest Time (MM:ss)
									</Label>
									<DurationInput
										id={`rest-time-${set.id}`}
										aria-label="Rest time"
										placeholder="1:30"
										value={restInput}
										onChange={setRestInput}
										className="h-9 text-sm"
									/>
								</div>
								<div className="grid grid-cols-3 gap-1.5">
									{REST_TIME_PRESETS.map((preset) => (
										<Button
											key={preset.seconds}
											type="button"
											variant={
												set.restTime === preset.seconds
													? "secondary"
													: "outline"
											}
											size="sm"
											className="h-7 px-2 text-xs lining-nums tabular-nums"
											onClick={() => handleSaveRestTime(preset.seconds)}
										>
											{preset.label}
										</Button>
									))}
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className="h-7 px-2 text-xs text-muted-foreground"
										onClick={() => handleSaveRestTime(0)}
									>
										Clear
									</Button>
								</div>
								<div className="flex justify-end gap-1.5 pt-1 border-t">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className="h-7 text-xs"
										onClick={() => setRestPopoverOpen(false)}
									>
										Cancel
									</Button>
									<Button type="submit" size="sm" className="h-7 text-xs">
										Save
									</Button>
								</div>
							</form>
						</PopoverContent>
					</Popover>

					<Popover open={rpePopoverOpen} onOpenChange={setRpePopoverOpen}>
						<PopoverTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={isRowDisabled}
								aria-label={set.rpe != null ? `RPE ${set.rpe}` : "Set RPE"}
								className={`h-8 shrink-0 gap-1 rounded-full text-xs font-medium lining-nums tabular-nums ${
									set.rpe != null
										? "px-2 bg-muted/60 text-foreground hover:bg-muted"
										: "px-1.5 text-muted-foreground/70 hover:text-foreground"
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
											<span className="text-xs font-semibold lining-nums tabular-nums">
												{option.rpe}
											</span>
											<span className="text-[10px] text-muted-foreground lining-nums tabular-nums">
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
										Clear
									</Button>
								</div>
							</div>
						</PopoverContent>
					</Popover>

					{view === ListView.CurrentSession &&
						(set.repetitionUnit?.name === "Seconds" && !set.completed ? (
							<WorkoutTimer
								set={set}
								onComplete={async () => {
									updateSet({
										id: set.id,
										completed: true,
									});
									if (set.restTime) {
										startRestTimer(set.restTime);
									}
								}}
							/>
						) : (
							<div className="flex items-center justify-center w-8 shrink-0">
								<Checkbox
									aria-label="Mark as Completed"
									checked={set.completed}
									className="h-5 w-5 data-[state=checked]:bg-completed-bg data-[state=checked]:border-completed-fg data-[state=checked]:text-completed-fg"
									onCheckedChange={(checked: boolean) => {
										updateSet({
											id: set.id,
											completed: checked,
										});
										if (set.restTime && checked) {
											startRestTimer(set.restTime);
										}
									}}
								/>
							</div>
						))}
				</div>
				{view === ListView.CurrentSession && previousSet && (
					<p className="mt-1 text-[11px] text-quiet-foreground lining-nums tabular-nums truncate">
						Prev: {formatLastSetHint(previousSet)}
					</p>
				)}
			</div>

			<Button
				variant="ghost"
				size="icon"
				className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
				onClick={handleDelete}
				aria-label="Delete set"
			>
				<Trash2 className="h-4 w-4" />
			</Button>
		</div>
	);
};

export default WorkoutSetRow;
