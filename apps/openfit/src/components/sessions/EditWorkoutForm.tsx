import dayjs from "dayjs";
import { Star } from "lucide-react";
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
import { DialogBody, DialogFooter } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useUpdateSession } from "@/hooks";
import type { WorkoutSession } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DAY_KEY } from "@/lib/workout-logs";
import { useSessionBodyWeight } from "./use-session-body-weight";

type Draft = {
	name: string;
	startDate: string;
	startTime: string;
	endDate: string;
	endTime: string;
	rating: number | undefined;
	notes: string;
};
type Field = "name" | "start" | "end";
type Errors = Partial<Record<Field | "save", string>>;

const TIME = "HH:mm";

function draftFrom(session: WorkoutSession): Draft {
	const start = dayjs(session.startTime);
	const end = session.endTime ? dayjs(session.endTime) : undefined;
	return {
		name: session.name,
		startDate: start.format(DAY_KEY),
		startTime: start.format(TIME),
		endDate: end?.format(DAY_KEY) ?? "",
		endTime: end?.format(TIME) ?? "",
		rating: session.impression ?? undefined,
		notes: session.notes,
	};
}

function toTime(date: string, time: string): number | undefined {
	if (!date || !time) return undefined;
	const value = dayjs(`${date}T${time}`);
	return value.isValid() ? value.valueOf() : undefined;
}

/**
 * One side's time: what to send, and what it would be after saving. Its fields
 * only hold minutes, so while they are unchanged the saved time stands, seconds
 * included, and none is sent.
 */
function readTime(
	[date, time]: [string, string],
	[initialDate, initialTime]: [string, string],
	saved: string | null,
) {
	const edited = date !== initialDate || time !== initialTime;
	const toSend = edited ? toTime(date, time) : undefined;
	const kept = saved ? dayjs(saved).valueOf() : undefined;
	return { edited, toSend, afterSave: edited ? toSend : kept };
}

function readTimes(draft: Draft, initial: Draft, session: WorkoutSession) {
	return {
		start: readTime(
			[draft.startDate, draft.startTime],
			[initial.startDate, initial.startTime],
			session.startTime,
		),
		end: readTime(
			[draft.endDate, draft.endTime],
			[initial.endDate, initial.endTime],
			session.endTime,
		),
	};
}

/** Field errors, in form order. The API can't clear an end time, so a saved end stays required. */
function validate(
	draft: Draft,
	{ start, end }: ReturnType<typeof readTimes>,
	hadEnd: boolean,
): Errors {
	const errors: Errors = {};
	if (!draft.name.trim()) errors.name = "Enter a workout name.";
	if (start.afterSave === undefined)
		errors.start = "Enter a start date and time.";
	const endStarted = Boolean(draft.endDate || draft.endTime);
	if (end.afterSave === undefined && (hadEnd || endStarted)) {
		errors.end = hadEnd
			? "Enter an end date and time."
			: "Enter both an end date and time, or clear both.";
	} else if (
		// Saved times that stay as they are don't block other changes: an imported
		// workout can end the moment it starts.
		(start.edited || end.edited) &&
		start.afterSave !== undefined &&
		end.afterSave !== undefined &&
		end.afterSave <= start.afterSave
	) {
		errors.end = "End must be after the start.";
	}
	return errors;
}

export function EditWorkoutForm({
	session,
	onCancel,
	onSaved,
	onDirtyChange,
}: {
	session: WorkoutSession;
	onCancel: () => void;
	onSaved: () => void;
	onDirtyChange: (dirty: boolean) => void;
}): ReactNode {
	const id = useId();
	const [initial] = useState(() => draftFrom(session));
	const [draft, setDraft] = useState(initial);
	const [errors, setErrors] = useState<Errors>({});
	const [pending, setPending] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	const updateSession = useUpdateSession();
	const hadEnd = Boolean(session.endTime);
	const differs = (next: Draft) =>
		(Object.keys(initial) as Array<keyof Draft>).some(
			(key) => next[key] !== initial[key],
		);
	const bodyWeight = useSessionBodyWeight(session, {
		onChange: (changed) => onDirtyChange(changed || differs(draft)),
	});

	useEffect(() => {
		form.current?.querySelector<HTMLInputElement>("input")?.focus();
	}, []);

	// Report changes in the same event, so an immediate Escape can't discard the draft.
	const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
		const next = { ...draft, [key]: value };
		setDraft(next);
		onDirtyChange(differs(next) || bodyWeight.changed);
	};
	const fieldError = (field: Field) =>
		errors[field]
			? {
					"aria-invalid": true,
					"aria-describedby": `${id}-${field}-error`,
				}
			: {};

	const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		const times = readTimes(draft, initial, session);
		const nextErrors = validate(draft, times, hadEnd);
		setErrors(nextErrors);
		const bodyWeightChange = bodyWeight.read();
		const firstInvalid = (["name", "start", "end"] as const).find(
			(field) => nextErrors[field],
		);
		if (firstInvalid) {
			form.current
				?.querySelector<HTMLElement>(`[data-field="${firstInvalid}"]`)
				?.focus();
			return;
		}
		if (!bodyWeightChange) {
			bodyWeight.focus();
			return;
		}
		setPending(true);
		onDirtyChange(true);
		try {
			await updateSession.mutateAsync({
				id: session.id,
				name: draft.name.trim(),
				notes: draft.notes,
				startTime: times.start.toSend,
				endTime: times.end.toSend,
				impression: draft.rating,
				...bodyWeightChange,
			});
			setPending(false);
			onSaved();
		} catch {
			setPending(false);
			onDirtyChange(differs(draft) || bodyWeight.changed);
			setErrors({
				save: "Couldn't save this workout. Check your connection and try again.",
			});
		}
	};

	const ratingOptions = session.impression
		? [1, 2, 3, 4, 5]
		: [0, 1, 2, 3, 4, 5];

	return (
		<form
			ref={form}
			noValidate
			onSubmit={handleSubmit}
			className="flex min-h-0 flex-1 flex-col"
		>
			<DialogBody className="space-y-5 px-6 py-5">
				<div className="space-y-2">
					<Label htmlFor={`${id}-name`}>Workout name</Label>
					<Input
						id={`${id}-name`}
						data-field="name"
						value={draft.name}
						onChange={(event) => update("name", event.target.value)}
						{...fieldError("name")}
					/>
					<InlineFeedback id={`${id}-name-error`} message={errors.name} error />
				</div>

				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Start</legend>
					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1">
							<Label
								htmlFor={`${id}-start-date`}
								className="text-xs text-muted-foreground"
							>
								Start date
							</Label>
							<Input
								id={`${id}-start-date`}
								type="date"
								data-field="start"
								value={draft.startDate}
								onChange={(event) => update("startDate", event.target.value)}
								{...fieldError("start")}
							/>
						</div>
						<div className="space-y-1">
							<Label
								htmlFor={`${id}-start-time`}
								className="text-xs text-muted-foreground"
							>
								Start time
							</Label>
							<Input
								id={`${id}-start-time`}
								type="time"
								value={draft.startTime}
								onChange={(event) => update("startTime", event.target.value)}
								{...fieldError("start")}
							/>
						</div>
					</div>
					<InlineFeedback
						id={`${id}-start-error`}
						message={errors.start}
						error
					/>
				</fieldset>

				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">
						End{" "}
						{!hadEnd && (
							<span className="font-normal text-muted-foreground">
								(optional)
							</span>
						)}
					</legend>
					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1">
							<Label
								htmlFor={`${id}-end-date`}
								className="text-xs text-muted-foreground"
							>
								End date
							</Label>
							<Input
								id={`${id}-end-date`}
								type="date"
								data-field="end"
								value={draft.endDate}
								onChange={(event) => update("endDate", event.target.value)}
								{...fieldError("end")}
							/>
						</div>
						<div className="space-y-1">
							<Label
								htmlFor={`${id}-end-time`}
								className="text-xs text-muted-foreground"
							>
								End time
							</Label>
							<Input
								id={`${id}-end-time`}
								type="time"
								value={draft.endTime}
								onChange={(event) => update("endTime", event.target.value)}
								{...fieldError("end")}
							/>
						</div>
					</div>
					<InlineFeedback id={`${id}-end-error`} message={errors.end} error />
				</fieldset>

				<BodyWeightField {...bodyWeight.field} />

				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Rating</legend>
					<div className="flex flex-wrap items-center gap-1">
						{ratingOptions.map((value) => {
							const checked = (draft.rating ?? 0) === value;
							return (
								<label
									key={value}
									className={cn(
										"relative flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-sm outline-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 hover:bg-accent",
										value === 0 && "border",
										value === 0 &&
											checked &&
											"border-primary bg-accent font-medium",
									)}
								>
									<input
										type="radio"
										name={`${id}-rating`}
										value={value}
										checked={checked}
										onChange={() => update("rating", value || undefined)}
										// The transparent input covers the whole target, so taps land on it.
										className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-control opacity-0"
									/>
									{value === 0 ? (
										"Unrated"
									) : (
										<>
											<Star
												aria-hidden="true"
												className={cn(
													"size-6",
													value <= (draft.rating ?? 0)
														? "fill-amber-400 text-amber-400"
														: "text-muted-foreground",
												)}
											/>
											<span className="sr-only">
												{value} {value === 1 ? "star" : "stars"}
											</span>
										</>
									)}
								</label>
							);
						})}
					</div>
				</fieldset>

				<div className="space-y-2">
					<Label htmlFor={`${id}-notes`}>
						Notes{" "}
						<span className="font-normal text-muted-foreground">
							(optional)
						</span>
					</Label>
					<Textarea
						id={`${id}-notes`}
						rows={4}
						maxLength={5000}
						value={draft.notes}
						onChange={(event) => update("notes", event.target.value)}
						className="resize-none"
					/>
				</div>

				<InlineFeedback message={errors.save} error />
				<InlineFeedback message={pending ? "Saving workout…" : undefined} />
			</DialogBody>
			<DialogFooter className="border-t bg-muted/30 px-6 py-4">
				<Button
					type="button"
					variant="ghost"
					onClick={onCancel}
					disabled={pending}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save workout"}
				</Button>
			</DialogFooter>
		</form>
	);
}

export default EditWorkoutForm;
