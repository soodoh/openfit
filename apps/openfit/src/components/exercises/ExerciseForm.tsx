import { Plus, X } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import type { ExerciseForce, ExerciseMechanic } from "@/db/schema/exercises";
import {
	useCategories,
	useCreateUserExercise,
	useEquipment,
	useMuscleGroups,
	useUpdateUserExercise,
} from "@/hooks";
import {
	hasFailedWithoutData,
	type RetryableQuery,
	useInlineRetry,
} from "@/hooks/use-inline-retry";
import {
	createExerciseDraft,
	type ExerciseDraft,
	type ExerciseDraftFields,
	type RequiredExerciseField,
} from "@/lib/exercise-draft";
import type { ExerciseDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LEVEL_OPTIONS } from "./ExerciseFilters";
import {
	formatDisplayName,
	LOAD_TYPE_OPTIONS,
	loadTypeHint,
} from "./exercise-format";

const NONE = "__none__";
const FORCE_OPTIONS: Array<{ id: ExerciseForce; name: string }> = [
	{ id: "push", name: "Push" },
	{ id: "pull", name: "Pull" },
	{ id: "static", name: "Static" },
];
const MECHANIC_OPTIONS: Array<{ id: ExerciseMechanic; name: string }> = [
	{ id: "compound", name: "Compound" },
	{ id: "isolation", name: "Isolation" },
];

const FIELD_ERRORS: Record<RequiredExerciseField, string> = {
	name: "Enter a name.",
	category: "Select a category.",
	primary: "Select at least one primary muscle.",
};

function isOneOf<T extends string>(
	options: Array<{ id: T }>,
	value: string,
): value is T {
	return options.some((option) => option.id === value);
}

function OptionSelect({
	id,
	value,
	none,
	options,
	invalid,
	describedBy,
	triggerRef,
	onChange,
}: {
	id: string;
	value: string;
	none?: string;
	options: Array<{ id: string; name: string }>;
	invalid?: boolean;
	describedBy?: string;
	triggerRef?: RefObject<HTMLButtonElement | null>;
	onChange: (value: string) => void;
}): ReactNode {
	return (
		<Select
			value={value || (none ? NONE : "")}
			onValueChange={(next) => onChange(next === NONE ? "" : next)}
		>
			<SelectTrigger
				ref={triggerRef}
				id={id}
				aria-invalid={invalid || undefined}
				aria-describedby={describedBy}
				className="h-11"
			>
				<SelectValue placeholder="Select" />
			</SelectTrigger>
			<SelectContent>
				{none ? <SelectItem value={NONE}>{none}</SelectItem> : null}
				{options.map((option) => (
					<SelectItem key={option.id} value={option.id}>
						{formatDisplayName(option.name)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

function MuscleGroup({
	legend,
	selected,
	options,
	errorId,
	error,
	firstRef,
	onToggle,
}: {
	legend: string;
	selected: readonly string[];
	options: Array<{ id: string; name: string }>;
	errorId?: string;
	error?: string;
	firstRef?: RefObject<HTMLButtonElement | null>;
	onToggle: (id: string) => void;
}): ReactNode {
	return (
		<fieldset
			aria-describedby={error ? errorId : undefined}
			className="m-0 grid gap-2 border-0 p-0"
		>
			<legend className="mb-2 text-sm font-medium">{legend}</legend>
			<div className="flex flex-wrap gap-1.5">
				{options.map((muscle, index) => {
					const on = selected.includes(muscle.id);
					return (
						<button
							key={muscle.id}
							ref={index === 0 ? firstRef : undefined}
							type="button"
							aria-pressed={on}
							onClick={() => onToggle(muscle.id)}
							className={cn(
								"tempo-focus tempo-touch-target rounded-control border px-3 py-1.5 text-sm font-medium motion-safe:transition-colors",
								on
									? "border-primary bg-primary text-primary-foreground"
									: "border-input bg-background text-foreground hover:bg-accent",
							)}
						>
							{formatDisplayName(muscle.name)}
						</button>
					);
				})}
			</div>
			<InlineFeedback id={errorId} message={error} error />
		</fieldset>
	);
}

type OptionList = {
	/** What the error calls these options. */
	name: string;
	query: RetryableQuery & { data: unknown };
	/** The field that offers these options. */
	fieldRef: RefObject<HTMLButtonElement | null>;
};

/** One error and Retry for every option list that failed to load. */
function OptionsFeedback({ lists }: { lists: OptionList[] }): ReactNode {
	const failed = lists.filter((list) => hasFailedWithoutData(list.query));
	const isFetching = failed.some((list) => list.query.isFetching);
	const firstFailedField = failed[0]?.fieldRef;
	const recoveringField = useRef<OptionList["fieldRef"]>(undefined);
	const focusRef = useRef<HTMLButtonElement | null>(null);
	// Runs before the retry's own effect. A field may only exist once its options have loaded.
	useEffect(() => {
		// Held while fetching, so that lists arriving one by one don't move the target.
		if (firstFailedField && (!isFetching || !recoveringField.current)) {
			recoveringField.current = firstFailedField;
		}
		focusRef.current = recoveringField.current?.current ?? null;
	});
	// Every list that has failed, which only grows: a list that loads cannot fail this way again.
	const [seen, setSeen] = useState<string[]>([]);
	const unseen = failed.filter((list) => !seen.includes(list.name));
	if (unseen.length > 0) {
		setSeen([...seen, ...unseen.map((list) => list.name)]);
	}
	const retry = useInlineRetry({
		failed: failed.length > 0,
		// A list still on its first load has not failed, so it holds nothing up.
		ready: failed.length === 0,
		isFetching,
		refetch: async () => {
			const results = await Promise.all(
				failed.map((list) => list.query.refetch()),
			);
			return { isSuccess: results.every((result) => result.isSuccess) };
		},
		focusRef,
		// A pressed retry does not cover a list that fails after the press, so drop it.
		resetKey: seen.join(),
	});
	const names = new Intl.ListFormat("en").format(
		failed.map((list) => list.name),
	);
	return (
		<RetryFeedback
			state={retry}
			errorText={`Could not load ${names}.`}
			loadingText="Loading options…"
			label="Retry loading options"
		/>
	);
}

/**
 * The one create/edit form for custom exercises. Required fields come first; force,
 * mechanic, secondary muscles and instructions sit under a disclosure that starts open on edit.
 */
export function ExerciseForm({
	exercise,
	onCancel,
	onSaved,
	onDirtyChange,
}: {
	exercise?: ExerciseDetail;
	onCancel: () => void;
	onSaved: (saved: { id: string; name: string }) => void;
	onDirtyChange: (dirty: boolean) => void;
}): ReactNode {
	const createExercise = useCreateUserExercise();
	const updateExercise = useUpdateUserExercise();
	const categoryQuery = useCategories();
	const equipmentQuery = useEquipment();
	const muscleQuery = useMuscleGroups();
	const categories = categoryQuery.data ?? [];
	const equipment = equipmentQuery.data ?? [];
	const muscles = muscleQuery.data ?? [];
	const ids = useId();
	const nameRef = useRef<HTMLInputElement>(null);
	const categoryRef = useRef<HTMLButtonElement>(null);
	const equipmentRef = useRef<HTMLButtonElement>(null);
	const primaryRef = useRef<HTMLButtonElement>(null);
	const focusStep = useRef<number | undefined>(undefined);
	// Made once: `exercise` is a live query result, and a refetch must not discard edits.
	const [draft, setDraft] = useState(() => createExerciseDraft(exercise));
	const latest = useRef(draft);
	const [errors, setErrors] = useState<RequiredExerciseField[]>([]);
	const [saveError, setSaveError] = useState<string>();
	const [pending, setPending] = useState(false);
	const dirty = pending || draft.dirty;

	useEffect(() => {
		if (exercise) nameRef.current?.focus();
	}, [exercise]);
	useEffect(() => {
		onDirtyChange(dirty);
	}, [dirty, onDirtyChange]);
	useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
	useEffect(() => {
		if (focusStep.current === undefined) return;
		document.getElementById(`${ids}-step-${focusStep.current}`)?.focus();
		focusStep.current = undefined;
	});

	const update = (change: (current: ExerciseDraft) => ExerciseDraft) => {
		// Build on the latest draft, not this render's: two inputs can land before a re-render.
		const next = change(latest.current);
		latest.current = next;
		setDraft(next);
		// Report in the same event, so an immediate Escape already meets a dirty dialog.
		onDirtyChange(next.dirty);
		// Once shown, an error clears as soon as its field becomes valid.
		setErrors((shown) => shown.filter((field) => next.missing.includes(field)));
	};

	const setFields = (fields: Partial<ExerciseDraftFields>) =>
		update((current) => current.set(fields));

	const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		const { missing, request } = draft;
		setErrors([...missing]);
		setSaveError(undefined);
		if (!request) {
			const first = {
				name: nameRef,
				category: categoryRef,
				primary: primaryRef,
			}[missing[0]];
			first.current?.focus();
			return;
		}
		setPending(true);
		try {
			let savedId: string;
			if (exercise) {
				await updateExercise.mutateAsync({ id: exercise.id, ...request });
				savedId = exercise.id;
			} else {
				savedId = (await createExercise.mutateAsync(request)).id;
			}
			setPending(false);
			onSaved({ id: savedId, name: request.name });
		} catch (caughtError) {
			setPending(false);
			const reason =
				caughtError instanceof Error && caughtError.message
					? caughtError.message
					: `Couldn't ${exercise ? "save" : "create"} this exercise`;
			setSaveError(`${reason}. Your changes are kept; try again.`);
		}
	};

	const errorFor = (field: RequiredExerciseField) =>
		errors.includes(field) ? FIELD_ERRORS[field] : undefined;
	const loadHint = loadTypeHint(draft.loadType);
	const loadHintId = `${ids}-load-type-hint`;
	const errorId = (field: RequiredExerciseField) => `${ids}-${field}-error`;

	return (
		<form
			noValidate
			onSubmit={(event) => void submit(event)}
			className="flex min-h-0 flex-1 flex-col"
		>
			<DialogBody className="space-y-5 px-6 py-5">
				<div className="space-y-2">
					<Label htmlFor={`${ids}-name`}>Name (required)</Label>
					<Input
						ref={nameRef}
						id={`${ids}-name`}
						value={draft.name}
						placeholder="e.g. Landmine press"
						aria-invalid={errorFor("name") ? true : undefined}
						aria-describedby={errorFor("name") ? errorId("name") : undefined}
						onChange={(event) => setFields({ name: event.target.value })}
						className="h-11"
					/>
					<InlineFeedback
						id={errorId("name")}
						message={errorFor("name")}
						error
					/>
				</div>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor={`${ids}-category`}>Category (required)</Label>
						<OptionSelect
							id={`${ids}-category`}
							triggerRef={categoryRef}
							value={draft.categoryId}
							options={categories}
							invalid={Boolean(errorFor("category"))}
							describedBy={
								errorFor("category") ? errorId("category") : undefined
							}
							onChange={(categoryId) => setFields({ categoryId })}
						/>
						<InlineFeedback
							id={errorId("category")}
							message={errorFor("category")}
							error
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor={`${ids}-level`}>Level</Label>
						<OptionSelect
							id={`${ids}-level`}
							value={draft.level}
							options={LEVEL_OPTIONS}
							onChange={(level) => {
								if (isOneOf(LEVEL_OPTIONS, level)) {
									setFields({ level });
								}
							}}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor={`${ids}-equipment`}>Equipment</Label>
						<OptionSelect
							id={`${ids}-equipment`}
							triggerRef={equipmentRef}
							value={draft.equipmentId}
							none="None / Bodyweight"
							options={equipment}
							onChange={(equipmentId) => setFields({ equipmentId })}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor={`${ids}-load-type`}>Load type</Label>
						<OptionSelect
							id={`${ids}-load-type`}
							value={draft.loadType}
							options={LOAD_TYPE_OPTIONS}
							describedBy={loadHint ? loadHintId : undefined}
							onChange={(loadType) => {
								if (isOneOf(LOAD_TYPE_OPTIONS, loadType)) {
									setFields({ loadType });
								}
							}}
						/>
						{loadHint ? (
							<p id={loadHintId} className="text-sm text-muted-foreground">
								{loadHint}
							</p>
						) : null}
					</div>
				</div>
				<OptionsFeedback
					lists={[
						{ name: "categories", query: categoryQuery, fieldRef: categoryRef },
						{
							name: "equipment",
							query: equipmentQuery,
							fieldRef: equipmentRef,
						},
						{ name: "muscles", query: muscleQuery, fieldRef: primaryRef },
					]}
				/>
				<MuscleGroup
					legend="Primary muscles (required)"
					selected={draft.muscleIds.primary}
					options={muscles}
					errorId={errorId("primary")}
					error={errorFor("primary")}
					firstRef={primaryRef}
					onToggle={(id) =>
						update((current) => current.toggleMuscle("primary", id))
					}
				/>
				<details
					open={Boolean(exercise) || undefined}
					className="group border-t pt-3"
				>
					<summary className="tempo-focus tempo-touch-target flex cursor-pointer items-center rounded-control py-2 font-medium">
						Optional details and instructions
					</summary>
					<div className="mt-3 space-y-5">
						<div className="grid gap-4 sm:grid-cols-2">
							<div className="space-y-2">
								<Label htmlFor={`${ids}-force`}>Force</Label>
								<OptionSelect
									id={`${ids}-force`}
									value={draft.force}
									none="None"
									options={FORCE_OPTIONS}
									onChange={(force) =>
										setFields({
											force: isOneOf(FORCE_OPTIONS, force) ? force : "",
										})
									}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor={`${ids}-mechanic`}>Mechanic</Label>
								<OptionSelect
									id={`${ids}-mechanic`}
									value={draft.mechanic}
									none="None"
									options={MECHANIC_OPTIONS}
									onChange={(mechanic) =>
										setFields({
											mechanic: isOneOf(MECHANIC_OPTIONS, mechanic)
												? mechanic
												: "",
										})
									}
								/>
							</div>
						</div>
						<MuscleGroup
							legend="Secondary muscles"
							selected={draft.muscleIds.secondary}
							options={muscles}
							onToggle={(id) =>
								update((current) => current.toggleMuscle("secondary", id))
							}
						/>
						<fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
							<legend className="mb-2 text-sm font-medium">Instructions</legend>
							{draft.steps.map((item, index) => (
								<div key={item.id} className="flex items-start gap-2">
									<span
										aria-hidden="true"
										className="mt-2.5 w-5 shrink-0 text-xs font-medium text-muted-foreground"
									>
										{index + 1}.
									</span>
									<Textarea
										id={`${ids}-step-${index}`}
										rows={2}
										placeholder={`Step ${index + 1}`}
										aria-label={`Instruction step ${index + 1}`}
										value={item.text}
										onChange={(event) => {
											const text = event.target.value;
											update((current) => current.setStep(item.id, text));
										}}
									/>
									{draft.steps.length > 1 ? (
										<Button
											type="button"
											variant="ghost"
											size="icon"
											aria-label={`Remove step ${index + 1}`}
											onClick={() => {
												focusStep.current = Math.min(
													index,
													draft.steps.length - 2,
												);
												update((current) => current.removeStep(item.id));
											}}
											className="shrink-0"
										>
											<X aria-hidden="true" />
										</Button>
									) : null}
								</div>
							))}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => {
									focusStep.current = draft.steps.length;
									update((current) => current.addStep());
								}}
							>
								<Plus aria-hidden="true" />
								Add step
							</Button>
						</fieldset>
					</div>
				</details>
				<InlineFeedback message={saveError} error />
			</DialogBody>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-4">
				<Button type="button" variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : exercise ? "Save changes" : "Create exercise"}
				</Button>
			</div>
		</form>
	);
}

export default ExerciseForm;
