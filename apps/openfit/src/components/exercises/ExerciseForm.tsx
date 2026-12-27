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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import type {
	ExerciseForce,
	ExerciseLevel,
	ExerciseLoadType,
	ExerciseMechanic,
} from "@/db/schema/exercises";
import {
	useCategories,
	useCreateUserExercise,
	useEquipment,
	useMuscleGroups,
	useUpdateUserExercise,
} from "@/hooks";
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

type Step = { id: number; text: string };
type Draft = {
	name: string;
	categoryId: string;
	level: ExerciseLevel;
	equipmentId: string;
	force: ExerciseForce | "";
	mechanic: ExerciseMechanic | "";
	loadType: ExerciseLoadType;
	primaryMuscleIds: string[];
	secondaryMuscleIds: string[];
	steps: Step[];
};
type FieldError = "name" | "category" | "primary";
const FIELD_ERRORS: Record<FieldError, string> = {
	name: "Enter a name.",
	category: "Select a category.",
	primary: "Select at least one primary muscle.",
};

let nextStepId = 0;
function step(text = ""): Step {
	nextStepId += 1;
	return { id: nextStepId, text };
}

function initialDraft(exercise?: ExerciseDetail): Draft {
	return {
		name: exercise?.name ?? "",
		categoryId: exercise?.categoryId ?? "",
		level: exercise?.level ?? "beginner",
		equipmentId: exercise?.equipmentId ?? "",
		force: exercise?.force ?? "",
		mechanic: exercise?.mechanic ?? "",
		loadType: exercise?.loadType ?? "external",
		primaryMuscleIds: exercise?.primaryMuscleIds ?? [],
		secondaryMuscleIds: exercise?.secondaryMuscleIds ?? [],
		steps: exercise?.instructions.length
			? exercise.instructions.map((text) => step(text))
			: [step()],
	};
}

function comparable(draft: Draft): string {
	return JSON.stringify({
		...draft,
		steps: draft.steps.map((item) => item.text),
	});
}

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
	selected: string[];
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
	const { data: categories = [] } = useCategories();
	const { data: equipment = [] } = useEquipment();
	const { data: muscles = [] } = useMuscleGroups();
	const ids = useId();
	const nameRef = useRef<HTMLInputElement>(null);
	const categoryRef = useRef<HTMLButtonElement>(null);
	const primaryRef = useRef<HTMLButtonElement>(null);
	const focusStep = useRef<number | undefined>(undefined);
	const [initial] = useState(() => initialDraft(exercise));
	const [draft, setDraft] = useState(initial);
	const latest = useRef(draft);
	const [errors, setErrors] = useState<FieldError[]>([]);
	const [saveError, setSaveError] = useState<string>();
	const [pending, setPending] = useState(false);
	const dirty = pending || comparable(draft) !== comparable(initial);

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

	const missing = (next: Draft): FieldError[] =>
		[
			!next.name.trim() && "name",
			!next.categoryId && "category",
			next.primaryMuscleIds.length === 0 && "primary",
		].filter((field): field is FieldError => Boolean(field));

	const update = (
		patch: Partial<Draft> | ((current: Draft) => Partial<Draft>),
	) => {
		// Build on the latest draft, not this render's: two inputs can land before a re-render.
		const current = latest.current;
		const next = {
			...current,
			...(typeof patch === "function" ? patch(current) : patch),
		};
		latest.current = next;
		setDraft(next);
		// Report in the same event, so an immediate Escape already meets a dirty dialog.
		onDirtyChange(comparable(next) !== comparable(initial));
		// Once shown, an error clears as soon as its field becomes valid.
		const still = missing(next);
		setErrors((shown) => shown.filter((field) => still.includes(field)));
	};

	const toggle = (
		key: "primaryMuscleIds" | "secondaryMuscleIds",
		id: string,
	) => {
		const other =
			key === "primaryMuscleIds" ? "secondaryMuscleIds" : "primaryMuscleIds";
		update((current) => ({
			[key]: current[key].includes(id)
				? current[key].filter((item) => item !== id)
				: [...current[key], id],
			[other]: current[other].filter((item) => item !== id),
		}));
	};

	const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		const invalid = missing(draft);
		setErrors(invalid);
		setSaveError(undefined);
		if (invalid.length) {
			const first = {
				name: nameRef,
				category: categoryRef,
				primary: primaryRef,
			}[invalid[0]];
			first.current?.focus();
			return;
		}
		const payload = {
			name: draft.name.trim(),
			categoryId: draft.categoryId,
			level: draft.level,
			equipmentId: draft.equipmentId || null,
			force: draft.force || null,
			mechanic: draft.mechanic || null,
			loadType: draft.loadType,
			primaryMuscleIds: draft.primaryMuscleIds,
			secondaryMuscleIds: draft.secondaryMuscleIds,
			instructions: draft.steps
				.map((item) => item.text.trim())
				.filter((text) => text.length > 0),
		};
		setPending(true);
		try {
			let savedId: string;
			if (exercise) {
				await updateExercise.mutateAsync({ id: exercise.id, ...payload });
				savedId = exercise.id;
			} else {
				savedId = (await createExercise.mutateAsync(payload)).id;
			}
			setPending(false);
			onSaved({ id: savedId, name: payload.name });
		} catch (caughtError) {
			setPending(false);
			const reason =
				caughtError instanceof Error && caughtError.message
					? caughtError.message
					: `Couldn't ${exercise ? "save" : "create"} this exercise`;
			setSaveError(`${reason}. Your changes are kept; try again.`);
		}
	};

	const errorFor = (field: FieldError) =>
		errors.includes(field) ? FIELD_ERRORS[field] : undefined;
	const loadHint = loadTypeHint(draft.loadType);
	const loadHintId = `${ids}-load-type-hint`;
	const errorId = (field: FieldError) => `${ids}-${field}-error`;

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
						onChange={(event) => update({ name: event.target.value })}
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
							onChange={(categoryId) => update({ categoryId })}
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
								if (isOneOf(LEVEL_OPTIONS, level)) update({ level });
							}}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor={`${ids}-equipment`}>Equipment</Label>
						<OptionSelect
							id={`${ids}-equipment`}
							value={draft.equipmentId}
							none="None / Bodyweight"
							options={equipment}
							onChange={(equipmentId) => update({ equipmentId })}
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
								if (isOneOf(LOAD_TYPE_OPTIONS, loadType)) update({ loadType });
							}}
						/>
						{loadHint ? (
							<p id={loadHintId} className="text-sm text-muted-foreground">
								{loadHint}
							</p>
						) : null}
					</div>
				</div>
				<MuscleGroup
					legend="Primary muscles (required)"
					selected={draft.primaryMuscleIds}
					options={muscles}
					errorId={errorId("primary")}
					error={errorFor("primary")}
					firstRef={primaryRef}
					onToggle={(id) => toggle("primaryMuscleIds", id)}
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
										update({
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
										update({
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
							selected={draft.secondaryMuscleIds}
							options={muscles}
							onToggle={(id) => toggle("secondaryMuscleIds", id)}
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
											update(({ steps }) => ({
												steps: steps.map((current) =>
													current.id === item.id
														? { ...current, text }
														: current,
												),
											}));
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
												update(({ steps }) => ({
													steps: steps.filter(
														(current) => current.id !== item.id,
													),
												}));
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
									const added = step();
									focusStep.current = draft.steps.length;
									update(({ steps }) => ({ steps: [...steps, added] }));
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
