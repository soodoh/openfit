import { Star } from "lucide-react";
import {
	type ReactNode,
	type SubmitEvent,
	useEffect,
	useId,
	useLayoutEffect,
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
import { useSessionBodyWeight } from "./use-session-body-weight";
import {
	type SessionDetailsErrors,
	useSessionDetails,
} from "./use-session-details";

type Field = keyof SessionDetailsErrors;
type Errors = Partial<Record<Field | "save", string>>;

const START_ERRORS = {
	required: "Enter a start date and time.",
	wrongYear: "The start year is wrong. Enter all four digits, such as 2026.",
} satisfies Record<NonNullable<SessionDetailsErrors["start"]>, string>;

const END_ERRORS = {
	required: "Enter an end date and time.",
	incomplete: "Enter both an end date and time, or clear both.",
	notAfterStart: "End must be after the start.",
	wrongYear: "The end year is wrong. Enter all four digits, such as 2026.",
} satisfies Record<NonNullable<SessionDetailsErrors["end"]>, string>;

function fieldErrors({ name, start, end }: SessionDetailsErrors): Errors {
	return {
		...(name && { name: "Enter a workout name." }),
		...(start && { start: START_ERRORS[start] }),
		...(end && { end: END_ERRORS[end] }),
	};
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
	const {
		details,
		changed,
		change,
		read: readDetails,
	} = useSessionDetails(session);
	const { name, notes, impression, start, end } = details;
	const bodyWeight = useSessionBodyWeight(session);
	const [errors, setErrors] = useState<Errors>({});
	const [pending, setPending] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	const updateSession = useUpdateSession();
	const hadEnd = Boolean(session.endTime);

	useEffect(() => {
		form.current?.querySelector<HTMLInputElement>("input")?.focus();
	}, []);

	// Reported from an effect, as a refetch can make the draft match what is saved
	// without a change event. It is a layout effect so that the dialog knows before an
	// immediate Escape, which could otherwise discard the draft.
	const dirty = pending || changed || bodyWeight.changed;
	useLayoutEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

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
		const result = readDetails();
		const nextErrors =
			result.kind === "invalid" ? fieldErrors(result.errors) : {};
		setErrors(nextErrors);
		// Read even if other fields are invalid, so all errors show together.
		const bodyWeightChange = bodyWeight.read();
		if (result.kind === "invalid") {
			const firstInvalid = (["name", "start", "end"] as const).find(
				(field) => nextErrors[field],
			);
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
		try {
			await updateSession.mutateAsync({
				...result.request,
				...bodyWeightChange,
			});
			setPending(false);
			onSaved();
		} catch {
			setPending(false);
			setErrors({
				save: "Couldn't save this workout. Check your connection and try again.",
			});
		}
	};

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
						value={name}
						onChange={(event) => change("name", event.target.value)}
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
								value={start.date}
								onChange={(event) =>
									change("start", {
										date: event.target.value,
										time: start.time,
									})
								}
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
								value={start.time}
								onChange={(event) =>
									change("start", {
										date: start.date,
										time: event.target.value,
									})
								}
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
								value={end.date}
								onChange={(event) =>
									change("end", { date: event.target.value, time: end.time })
								}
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
								value={end.time}
								onChange={(event) =>
									change("end", { date: end.date, time: event.target.value })
								}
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
						{[0, 1, 2, 3, 4, 5].map((value) => {
							const checked = (impression ?? 0) === value;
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
										onChange={() => change("impression", value || undefined)}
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
													value <= (impression ?? 0)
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
						value={notes}
						onChange={(event) => change("notes", event.target.value)}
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
