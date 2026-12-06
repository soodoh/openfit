import { useNavigate } from "@tanstack/react-router";
import dayjs from "dayjs";
import {
	CheckCircle2,
	Clock,
	Dumbbell,
	Loader2,
	Star,
	Trophy,
	X,
} from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import {
	useSaveSessionAsRoutine,
	useSyncSessionToTemplate,
	useUpdateSession,
} from "@/hooks";
import { clearRestTimerState } from "@/lib/rest-timer-storage";
import { toast } from "@/lib/toast";
import type { WorkoutSessionWithData } from "@/lib/types";

export function formatElapsedDuration(
	startTime: Date | string,
	endTimeMs: number,
): string {
	const diffMs = Math.max(0, endTimeMs - dayjs(startTime).valueOf());
	const totalMinutes = Math.floor(diffMs / 60_000);
	const hours = Math.floor(totalMinutes / 60);
	const mins = totalMinutes % 60;
	if (hours > 0) {
		return `${hours}h ${mins}m`;
	}
	return `${totalMinutes} min`;
}

export function formatSessionVolume(session: WorkoutSessionWithData): string {
	const totalsByUnit = new Map<string, number>();

	for (const group of session.setGroups) {
		for (const set of group.sets) {
			if (!set.completed || set.weight <= 0 || set.reps <= 0) {
				continue;
			}
			const unitName = set.weightUnit?.name?.trim() ?? "";
			const current = totalsByUnit.get(unitName) ?? 0;
			totalsByUnit.set(unitName, current + set.reps * set.weight);
		}
	}

	if (totalsByUnit.size === 0) {
		return "—";
	}

	return Array.from(totalsByUnit.entries())
		.map(([unitName, total]) => {
			const formatted = total.toLocaleString("en-US", {
				maximumFractionDigits: 1,
			});
			return unitName ? `${formatted} ${unitName}` : formatted;
		})
		.join(" · ");
}

export const FinishSessionModal = ({
	session,
	open,
	onOpenChange,
	returnFocusRef,
}: {
	session: WorkoutSessionWithData;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	returnFocusRef?: RefObject<HTMLButtonElement | null>;
}): ReactNode => {
	const navigate = useNavigate();
	const updateSessionMutation = useUpdateSession({ retry: false });
	const syncTemplateMutation = useSyncSessionToTemplate();
	const saveAsRoutineMutation = useSaveSessionAsRoutine();

	const [capturedEndTime, setCapturedEndTime] = useState<number>(() =>
		Date.now(),
	);
	const [impression, setImpression] = useState<number | undefined>(
		session.impression ?? undefined,
	);
	const [hoveredStar, setHoveredStar] = useState<number | undefined>(undefined);
	const [notes, setNotes] = useState<string>(session.notes ?? "");
	const [syncToTemplate, setSyncToTemplate] = useState(false);
	const [saveAsRoutine, setSaveAsRoutine] = useState(false);
	const [routineName, setRoutineName] = useState<string>(session.name ?? "");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const submitting = useRef(false);
	const [finishError, setFinishError] = useState<string>();

	useEffect(() => {
		if (open) {
			setCapturedEndTime(Date.now());
			setImpression(session.impression ?? undefined);
			setHoveredStar(undefined);
			setNotes(session.notes ?? "");
			setSyncToTemplate(false);
			setSaveAsRoutine(false);
			setRoutineName(session.name ?? "");
			setFinishError(undefined);
		}
	}, [open, session.impression, session.notes, session.name]);

	const completedSets = session.setGroups.reduce(
		(acc, group) => acc + group.sets.filter((set) => set.completed).length,
		0,
	);
	const totalSets = session.setGroups.reduce(
		(acc, group) => acc + group.sets.length,
		0,
	);
	const elapsedLabel = formatElapsedDuration(
		session.startTime,
		capturedEndTime,
	);
	const volumeLabel = formatSessionVolume(session);
	const activeRating = hoveredStar ?? impression ?? 0;
	const hasTemplate = Boolean(session.templateId);
	const canSaveAsRoutine = !hasTemplate && session.setGroups.length > 0;
	const isPending =
		isSubmitting ||
		updateSessionMutation.isPending ||
		syncTemplateMutation.isPending ||
		saveAsRoutineMutation.isPending;

	const handleFinish = async () => {
		if (isPending || submitting.current) return;
		submitting.current = true;
		setFinishError(undefined);
		setIsSubmitting(true);
		try {
			await updateSessionMutation.mutateAsync({
				id: session.id,
				endTime: Date.now(),
				notes,
				...(impression !== undefined ? { impression } : {}),
			});
		} catch (error) {
			const message = error instanceof Error ? ` ${error.message}` : "";
			setFinishError(`Failed to finish workout. Try again.${message}`);
			submitting.current = false;
			setIsSubmitting(false);
			return;
		}

		try {
			if (hasTemplate && syncToTemplate) {
				try {
					await syncTemplateMutation.mutateAsync(session.id);
					toast.success({
						title: "Routine template updated",
						description: "Your workout changes were synced to the routine.",
					});
				} catch (error) {
					toast.error({
						title: "Routine sync failed",
						description:
							error instanceof Error
								? error.message
								: "Your workout was saved, but the routine template could not be updated.",
					});
				}
			} else if (canSaveAsRoutine && saveAsRoutine) {
				const trimmedRoutineName = routineName.trim();
				const displayName =
					trimmedRoutineName || session.name.trim() || "Custom Routine";
				try {
					await saveAsRoutineMutation.mutateAsync({
						sessionId: session.id,
						...(trimmedRoutineName ? { routineName: trimmedRoutineName } : {}),
						...(session.name.trim()
							? { dayDescription: session.name.trim() }
							: {}),
					});
					toast.success({
						title: "Saved as new routine",
						description: `"${displayName}" is now available in your routines.`,
					});
				} catch (error) {
					toast.error({
						title: "Could not save routine",
						description:
							error instanceof Error
								? error.message
								: "Your workout was saved, but creating the routine failed.",
					});
				}
			}

			clearRestTimerState(session.id);
			onOpenChange(false);
			void navigate({ to: "/logs" });
		} finally {
			submitting.current = false;
			setIsSubmitting(false);
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!isPending) onOpenChange(next);
			}}
		>
			<DialogContent
				mobile="tall"
				returnFocusRef={returnFocusRef}
				dirty={
					isPending ||
					impression !== (session.impression ?? undefined) ||
					notes !== (session.notes ?? "") ||
					syncToTemplate ||
					saveAsRoutine
				}
				className="sm:max-w-[500px] flex flex-col"
			>
				<DialogHeader className="shrink-0">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center shrink-0">
							<Trophy className="h-5 w-5 text-primary dark:text-foreground" />
						</div>
						<div>
							<DialogTitle>Finish Workout</DialogTitle>
							<DialogDescription>
								Review your session summary before wrapping up.
							</DialogDescription>
						</div>
					</div>
				</DialogHeader>

				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-5 px-1 py-2">
					{/* Summary Stats */}
					<div className="grid grid-cols-3 gap-2.5">
						<div className="rounded-lg border bg-card p-3">
							<div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
								<Clock className="h-3.5 w-3.5 shrink-0" />
								<span>Duration</span>
							</div>
							<p className="text-sm font-semibold tempo-numeric">
								{elapsedLabel}
							</p>
						</div>
						<div className="rounded-lg border bg-card p-3">
							<div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
								<CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
								<span>Logged sets</span>
							</div>
							<p className="text-sm font-semibold tempo-numeric">
								{completedSets} / {totalSets}
							</p>
						</div>
						<div className="rounded-lg border bg-card p-3">
							<div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
								<Dumbbell className="h-3.5 w-3.5 shrink-0" />
								<span>Volume</span>
							</div>
							<p className="text-sm font-semibold tempo-numeric wrap-break-word">
								{volumeLabel}
							</p>
						</div>
					</div>

					{totalSets > completedSets && (
						<p className="rounded-inset bg-muted px-3 py-2 text-sm">
							{totalSets - completedSets}{" "}
							{totalSets - completedSets === 1 ? "set is" : "sets are"}{" "}
							unlogged. You can finish anyway.
						</p>
					)}

					{/* Rating */}
					<div className="space-y-2">
						<Label>How did it feel?</Label>
						<div className="flex flex-wrap items-center gap-1">
							{[1, 2, 3, 4, 5].map((starValue) => {
								const isFilled = starValue <= activeRating;
								return (
									<button
										key={`finish-rating-${starValue}`}
										type="button"
										aria-label={`Set rating ${starValue}`}
										onClick={() => setImpression(starValue)}
										onMouseEnter={() => setHoveredStar(starValue)}
										onMouseLeave={() => setHoveredStar(undefined)}
										disabled={isPending}
										aria-pressed={impression === starValue}
										className="tempo-touch-target tempo-focus inline-flex items-center justify-center rounded-control p-1 disabled:pointer-events-none"
									>
										<Star
											className={`size-6 ${isFilled ? "fill-primary text-primary" : "text-muted-foreground"}`}
										/>
									</button>
								);
							})}
							{impression !== undefined && (
								<button
									type="button"
									aria-label="Clear rating"
									onClick={() => setImpression(undefined)}
									disabled={isPending}
									className="tempo-touch-target tempo-focus inline-flex items-center justify-center rounded-control text-muted-foreground hover:text-foreground disabled:pointer-events-none"
								>
									<X className="h-4 w-4" />
								</button>
							)}
						</div>
					</div>

					{/* Notes */}
					<div className="space-y-2">
						<Label htmlFor="finish-session-notes">Notes</Label>
						<Textarea
							id="finish-session-notes"
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							placeholder="How did the workout feel? Any PRs or adjustments..."
							rows={3}
							disabled={isPending}
						/>
					</div>

					{/* Routine Sync Option */}
					{hasTemplate && (
						<div className="rounded-lg border bg-muted/30 p-3.5">
							<div className="flex items-start gap-3">
								<Checkbox
									id="sync-template-checkbox"
									checked={syncToTemplate}
									onCheckedChange={(checked) =>
										setSyncToTemplate(checked === true)
									}
									disabled={isPending}
									className="mt-0.5"
								/>
								<div className="space-y-0.5 leading-snug">
									<Label
										htmlFor="sync-template-checkbox"
										className="cursor-pointer font-medium"
									>
										Update routine template with changes
									</Label>
									<p className="text-xs text-muted-foreground">
										Replace the routine day&apos;s sets with your updated
										exercises, reps, and weights.
									</p>
								</div>
							</div>
						</div>
					)}

					{/* Save as New Routine Option */}
					{canSaveAsRoutine && (
						<div className="rounded-lg border bg-muted/30 p-3.5 space-y-3">
							<div className="flex items-start gap-3">
								<Checkbox
									id="save-as-routine-checkbox"
									checked={saveAsRoutine}
									onCheckedChange={(checked) =>
										setSaveAsRoutine(checked === true)
									}
									disabled={isPending}
									className="mt-0.5"
								/>
								<div className="space-y-0.5 leading-snug">
									<Label
										htmlFor="save-as-routine-checkbox"
										className="cursor-pointer font-medium"
									>
										Save as a new routine
									</Label>
									<p className="text-xs text-muted-foreground">
										Reuse this workout structure as a template for future
										sessions.
									</p>
								</div>
							</div>

							{saveAsRoutine && (
								<div className="space-y-1.5 pl-7">
									<Label htmlFor="save-routine-name" className="text-xs">
										Routine Name
									</Label>
									<Input
										id="save-routine-name"
										value={routineName}
										onChange={(e) => setRoutineName(e.target.value)}
										placeholder="e.g., Push Day"
										disabled={isPending}
									/>
								</div>
							)}
						</div>
					)}
				</div>

				<InlineFeedback message={finishError} error />
				<InlineFeedback
					message={isPending ? "Finishing workout…" : undefined}
				/>
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isPending}
					>
						Keep logging
					</Button>
					<Button
						type="button"
						onClick={() => void handleFinish()}
						aria-disabled={isPending}
						className="gap-2"
					>
						{isPending ? (
							<Loader2 className="h-4 w-4 motion-safe:animate-spin" />
						) : (
							<CheckCircle2 className="h-4 w-4" />
						)}
						Finish Workout
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default FinishSessionModal;
