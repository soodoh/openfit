import { useNavigate } from "@tanstack/react-router";
import { AlertCircle, CalendarPlus, Loader2, Star, X } from "lucide-react";
import {
	type ReactNode,
	type SubmitEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { BodyWeightField } from "@/components/profile/BodyWeightField";
import { Button } from "@/components/ui/Button";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useCreateSession, useCurrentSession, useUpdateSession } from "@/hooks";
import { RequestError } from "@/lib/request-helpers";
import type { RoutineDay, WorkoutSession } from "@/lib/types";
import type { WorkoutOrigin } from "@/lib/workout-origin";
import {
	ActiveWorkoutCheckFeedback,
	hasCheckedForActiveWorkout,
} from "./ActiveWorkoutCheckFeedback";
import { SelectTemplate } from "./SelectTemplate";
import { useSessionBodyWeight } from "./use-session-body-weight";
import {
	type SessionDetailsErrors,
	useSessionDetails,
} from "./use-session-details";

function isEditingDescription(session: WorkoutSession | undefined): string {
	return session
		? "Update your workout session details"
		: "Create a new workout session to track your exercises";
}

const END_ERRORS = {
	required: "Enter an end date and time.",
	incomplete: "Enter a valid end date and time.",
	notAfterStart: "End time must be after start time",
	// The picker only supplies whole dates, so it has no year to get wrong.
	wrongYear: "Enter a valid end date and time.",
} satisfies Record<NonNullable<SessionDetailsErrors["end"]>, string>;

/** The first error in form order, which is all the form's one error box shows. */
function firstError({
	name,
	start,
	end,
}: SessionDetailsErrors): string | undefined {
	if (name) return "Enter a session name.";
	if (start) return "Enter a start date and time.";
	return end && END_ERRORS[end];
}

export const EditSessionModal = ({
	session,
	open,
	onClose,
	defaultStartDate,
	workoutOrigin,
}: {
	open: boolean;
	session?: WorkoutSession;
	onClose: () => void;
	defaultStartDate?: Date;
	workoutOrigin?: WorkoutOrigin;
}): ReactNode => {
	const {
		details,
		changed,
		change,
		read: readDetails,
		reset: resetDetails,
	} = useSessionDetails(session, defaultStartDate);
	const { name, notes, impression, start, end } = details;
	const [workoutTemplate, setWorkoutTemplate] = useState<
		RoutineDay | undefined
	>(undefined);
	const bodyWeight = useSessionBodyWeight(session);
	const resetBodyWeight = bodyWeight.reset;
	const [hoveredStar, setHoveredStar] = useState<number | undefined>(undefined);
	const [isPending, setIsPending] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const navigate = useNavigate();
	const currentCheck = useCurrentSession();
	const currentSession = currentCheck.data;
	const titleRef = useRef<HTMLHeadingElement>(null);
	const createSessionMutation = useCreateSession();
	const updateSessionMutation = useUpdateSession();
	const isEditing = Boolean(session);
	// Only a new session without an end time is a workout in progress
	const startsWorkout = !isEditing && !end.value;
	const hasActiveSessionConflict = startsWorkout && Boolean(currentSession);
	const awaitsCheck =
		startsWorkout && !hasCheckedForActiveWorkout(currentCheck);
	const startBlocked = hasActiveSessionConflict || awaitsCheck;
	const checkNoteId = useId();
	const dialogDescription = isEditingDescription(session);
	const submitLabel = session ? "Save Changes" : "Create Session";
	// Reset the form when it opens, shows another session or gets another default
	// start, which changes `resetDetails`. A refetch of the same session must not, as
	// that would drop what the user entered.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the session's id is what resets the form, though the effect doesn't read it
	useEffect(() => {
		if (open) {
			resetDetails();
			setWorkoutTemplate(undefined);
			resetBodyWeight();
			setHoveredStar(undefined);
			setError(undefined);
		}
	}, [open, session?.id, resetDetails, resetBodyWeight]);
	const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
		e.preventDefault();
		setError(undefined);
		if (startBlocked) {
			return;
		}
		const result = readDetails();
		if (result.kind === "invalid") {
			setError(firstError(result.errors));
			return;
		}
		const bodyWeightChange = bodyWeight.read();
		if (!bodyWeightChange) {
			bodyWeight.focus();
			return;
		}
		setIsPending(true);
		try {
			if (result.kind === "update") {
				await updateSessionMutation.mutateAsync({
					...result.request,
					...bodyWeightChange,
				});
				onClose();
			} else {
				await createSessionMutation.mutateAsync({
					templateId: workoutTemplate?.id,
					...result.request,
					...bodyWeightChange,
				});
				onClose();
				if (result.request.endTime === undefined) {
					void navigate({
						to: "/workout",
						...(workoutOrigin ? { state: { workoutOrigin } } : {}),
					});
				}
			}
		} catch (cause) {
			// A conflict says what to do about it, and trying again wouldn't help.
			setError(
				cause instanceof RequestError && cause.status === 409
					? cause.message
					: "Failed to save session. Please try again.",
			);
		} finally {
			setIsPending(false);
		}
	};
	const activeRating = hoveredStar ?? impression ?? 0;
	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				mobile="tall"
				dirty={
					isPending || changed || Boolean(workoutTemplate) || bodyWeight.changed
				}
				className="sm:max-w-[480px] p-0"
			>
				<form onSubmit={handleSubmit}>
					{/* Header with gradient */}
					<DialogHeader className="px-6 pt-6 pb-4 bg-linear-to-br from-accent/10 via-transparent to-primary/5">
						<div className="flex items-center gap-3">
							<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
								<CalendarPlus className="h-5 w-5 text-primary dark:text-foreground" />
							</div>
							<div>
								<DialogTitle
									ref={titleRef}
									tabIndex={-1}
									className="tempo-focus text-xl"
								>
									{isEditing ? "Edit Session" : "New Session"}
								</DialogTitle>
								<DialogDescription className="text-sm">
									{dialogDescription}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					{/* Form Content */}
					<div className="px-6 py-5 space-y-5">
						{/* Template Selection */}
						{!isEditing && (
							<div className="space-y-2">
								<SelectTemplate
									disabled={isEditing}
									label="Start from a Routine"
									value={workoutTemplate}
									onChange={(selectedTemplate) => {
										setWorkoutTemplate(selectedTemplate);
										if (selectedTemplate?.description) {
											change("name", selectedTemplate.description);
										}
									}}
								/>
								<p className="text-xs text-muted-foreground">
									Select a routine to pre-populate exercises and sets, or leave
									empty to start fresh
								</p>
							</div>
						)}

						{/* Session Name */}
						<div className="space-y-2">
							<Label htmlFor="session-name" className="text-sm font-medium">
								Session Name
							</Label>
							<Input
								id="session-name"
								name="name"
								placeholder="e.g., Morning Workout, Leg Day"
								value={name}
								onChange={(event) => change("name", event.target.value)}
								className="h-11"
							/>
						</div>

						{/* Time Pickers, which keep a time chosen without a date until remounted */}
						<div key={session?.id} className="grid grid-cols-2 gap-3">
							<DateTimePicker
								label="Start Time"
								value={start.value}
								onChange={(newTime) => change("start", newTime)}
							/>
							<DateTimePicker
								label="End Time"
								value={end.value}
								onChange={(newTime) => change("end", newTime)}
							/>
						</div>

						<BodyWeightField {...bodyWeight.field} />

						{/* Rating */}
						<div className="space-y-2">
							<Label className="text-sm font-medium">
								How did it feel?{" "}
								<span className="text-muted-foreground font-normal">
									(optional)
								</span>
							</Label>
							<div className="flex items-center gap-1">
								{[1, 2, 3, 4, 5].map((starValue) => {
									const isFilled = starValue <= activeRating;
									return (
										<button
											key={`rating-star-${starValue}`}
											type="button"
											aria-label={`Set rating ${starValue}`}
											onClick={() => change("impression", starValue)}
											onMouseEnter={() => setHoveredStar(starValue)}
											onMouseLeave={() => setHoveredStar(undefined)}
											className="p-1 rounded-md transition-all duration-150 hover:scale-110 focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-1"
										>
											<Star
												className={`h-6 w-6 transition-colors ${
													isFilled
														? "text-amber-400 fill-amber-400"
														: "text-muted/40 hover:text-amber-300"
												}`}
											/>
										</button>
									);
								})}
								{impression && (
									<button
										type="button"
										aria-label="Clear rating"
										onClick={() => change("impression", undefined)}
										className="ml-2 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
									>
										<X className="h-4 w-4" />
									</button>
								)}
							</div>
						</div>

						{/* Notes */}
						<div className="space-y-2">
							<Label htmlFor="session-notes" className="text-sm font-medium">
								Notes{" "}
								<span className="text-muted-foreground font-normal">
									(optional)
								</span>
							</Label>
							<textarea
								id="session-notes"
								name="notes"
								placeholder="How did the workout go? Any PRs or things to remember?"
								rows={3}
								value={notes}
								onChange={(event) => change("notes", event.target.value)}
								className="flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
							/>
						</div>

						{/* Active Session Notice */}
						{hasActiveSessionConflict && (
							<div
								role="alert"
								className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 text-sm"
							>
								<AlertCircle className="h-4 w-4 shrink-0" />
								<span>
									You already have an active session in progress. Finish it
									first or set an end time to log a past session.
								</span>
							</div>
						)}

						{/* Error Message */}
						{error && (
							<div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive dark:text-red-400 text-sm">
								<AlertCircle className="h-4 w-4 shrink-0" />
								<span>{error}</span>
							</div>
						)}
					</div>

					{/* Outside the spaced fields, where an empty region would add a gap */}
					{!isEditing && (
						<div className="px-6 has-[p:not(:empty)]:pb-5">
							<ActiveWorkoutCheckFeedback
								id={checkNoteId}
								check={currentCheck}
								focusRef={titleRef}
								needed={startsWorkout}
							/>
						</div>
					)}

					{/* Footer */}
					<DialogFooter className="px-6 py-4 bg-muted/30 border-t border-border/50">
						<Button
							type="button"
							variant="ghost"
							onClick={onClose}
							className="mr-2"
						>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={isPending || startBlocked}
							aria-describedby={awaitsCheck ? checkNoteId : undefined}
							className="min-w-[100px]"
						>
							{isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									Saving...
								</>
							) : (
								submitLabel
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
};
export default EditSessionModal;
