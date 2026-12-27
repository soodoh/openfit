import { Loader2 } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { useInlineRetry, useQueriesRetry } from "@/hooks/use-inline-retry";
import { BodyWeightField } from "./BodyWeightField";
import {
	isTheme,
	type useProfileSettingsForm,
} from "./use-profile-settings-form";

const THEME_OPTIONS = [
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
	{ value: "system", label: "System" },
] as const;

export function SettingsSection({
	form,
	onCancel,
}: {
	form: ReturnType<typeof useProfileSettingsForm>;
	onCancel: () => void;
}): ReactNode {
	const id = useId();
	const { values, units } = form;
	const firstFieldRef = useRef<HTMLButtonElement>(null);
	const bodyWeightRef = useRef<HTMLInputElement>(null);
	const loadRetry = useQueriesRetry(form.queries, {
		focusRef: firstFieldRef,
	});
	// A null profile is a successful load, so it isn't among the failures above
	const unavailableRetry = useInlineRetry({
		...form.profileRetry,
		ready: Boolean(values),
		focusRef: firstFieldRef,
	});
	const loadShown = loadRetry.failed || loadRetry.retrying;
	// One message and button for both, so Retry keeps focus if one follows the other
	const retryState = loadShown ? loadRetry : unavailableRetry;
	return (
		<form
			onSubmit={(event) =>
				void form.save(event, () => bodyWeightRef.current?.focus())
			}
			className="flex min-h-0 flex-1 flex-col"
			noValidate
		>
			<DialogBody className="space-y-6 px-6 py-5">
				<RetryFeedback
					state={retryState}
					errorText={
						loadShown
							? "Could not load your settings."
							: "Your profile is unavailable. Retry, or sign out and sign in again."
					}
					loadingText="Loading settings…"
					label="Retry loading settings"
				/>
				{(!values || !units) && !retryState.failed && !retryState.retrying && (
					<p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
						<Loader2 aria-hidden="true" className="size-5 animate-spin" />
						Loading settings…
					</p>
				)}
				{values && units && (
					<>
						<fieldset className="min-w-0 space-y-4">
							<legend className="text-base font-semibold">
								Workout defaults
							</legend>
							<p className="-mt-2 text-sm text-muted-foreground">
								Starting units for new workout entries.
							</p>
							<div className="grid gap-4 md:grid-cols-2">
								<div className="space-y-2">
									<Label htmlFor={`${id}-reps`}>Default repetition unit</Label>
									<p
										id={`${id}-reps-hint`}
										className="text-xs text-muted-foreground"
									>
										Used when adding exercises to workouts.
									</p>
									<Select
										value={values.repetitionUnitId}
										onValueChange={(value) =>
											form.change("repetitionUnitId", value)
										}
									>
										<SelectTrigger
											ref={firstFieldRef}
											id={`${id}-reps`}
											aria-describedby={`${id}-reps-hint`}
											className="h-11"
										>
											<SelectValue placeholder="Select repetition unit" />
										</SelectTrigger>
										<SelectContent>
											{units.repetitionUnits.map((unit) => (
												<SelectItem key={unit.id} value={unit.id}>
													{unit.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2">
									<Label htmlFor={`${id}-weight`}>Default weight unit</Label>
									<p
										id={`${id}-weight-hint`}
										className="text-xs text-muted-foreground"
									>
										Used when logging weights.
									</p>
									<Select
										value={values.weightUnitId}
										onValueChange={(value) =>
											form.change("weightUnitId", value)
										}
									>
										<SelectTrigger
											id={`${id}-weight`}
											aria-describedby={`${id}-weight-hint`}
											className="h-11"
										>
											<SelectValue placeholder="Select weight unit" />
										</SelectTrigger>
										<SelectContent>
											{units.weightUnits.map((unit) => (
												<SelectItem key={unit.id} value={unit.id}>
													{unit.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							</div>
						</fieldset>

						<div className="md:max-w-[calc(50%-0.5rem)]">
							<BodyWeightField
								value={values.bodyWeight}
								unit={values.bodyWeightUnit}
								onValueChange={(value) => form.change("bodyWeight", value)}
								onUnitChange={(unit) => form.change("bodyWeightUnit", unit)}
								hint="Optional. Each new workout starts with a copy of it."
								error={form.bodyWeightError}
								inputRef={bodyWeightRef}
							/>
						</div>

						<div
							role="radiogroup"
							aria-labelledby={`${id}-theme`}
							aria-describedby={`${id}-theme-hint`}
							className="space-y-3"
						>
							<h3 id={`${id}-theme`} className="text-base font-semibold">
								Appearance
							</h3>
							<p
								id={`${id}-theme-hint`}
								className="-mt-2 text-sm text-muted-foreground"
							>
								System follows your device. Applies when you save.
							</p>
							<div className="grid grid-cols-3 gap-2">
								{THEME_OPTIONS.map((option) => (
									<label
										key={option.value}
										className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border px-3 text-sm font-medium has-checked:border-primary has-checked:bg-primary/10 has-checked:font-bold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
									>
										<input
											type="radio"
											name={`${id}-theme`}
											value={option.value}
											checked={values.theme === option.value}
											onChange={(event) => {
												if (isTheme(event.target.value))
													form.change("theme", event.target.value);
											}}
											className="size-4 accent-primary"
										/>
										{option.label}
									</label>
								))}
							</div>
						</div>
					</>
				)}
				<InlineFeedback message={form.error} error />
			</DialogBody>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-4">
				<Button type="button" variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" disabled={!form.dirty || form.pending}>
					{form.pending ? "Saving…" : "Save settings"}
				</Button>
			</div>
		</form>
	);
}

export default SettingsSection;
