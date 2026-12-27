import type {
	ExerciseForce,
	ExerciseLevel,
	ExerciseLoadType,
	ExerciseMechanic,
} from "@/db/schema/exercises";

/** The single-value fields of a draft. An empty string means nothing is chosen. */
export type ExerciseDraftFields = {
	name: string;
	categoryId: string;
	level: ExerciseLevel;
	equipmentId: string;
	force: ExerciseForce | "";
	mechanic: ExerciseMechanic | "";
	loadType: ExerciseLoadType;
};

export type ExerciseMuscleRole = "primary" | "secondary";
export type RequiredExerciseField = "name" | "category" | "primary";

/** What saving a draft sends. An empty choice is an explicit `null`, which clears it. */
export type ExerciseDraftRequest = {
	name: string;
	categoryId: string;
	level: ExerciseLevel;
	equipmentId: string | null;
	force: ExerciseForce | null;
	mechanic: ExerciseMechanic | null;
	loadType: ExerciseLoadType;
	primaryMuscleIds: string[];
	secondaryMuscleIds: string[];
	instructions: string[];
};

/** The exercise a draft edits. */
export type ExerciseDraftSource = {
	name: string;
	categoryId: string;
	level: ExerciseLevel;
	loadType: ExerciseLoadType;
	equipmentId?: string | null;
	force?: ExerciseForce | null;
	mechanic?: ExerciseMechanic | null;
	primaryMuscleIds?: readonly string[];
	secondaryMuscleIds?: readonly string[];
	instructions?: readonly string[];
};

type ExerciseDraftStep = { readonly id: number; readonly text: string };

/** An exercise being created or edited. Every change returns a new draft. */
export type ExerciseDraft = Readonly<ExerciseDraftFields> & {
	readonly muscleIds: Readonly<Record<ExerciseMuscleRole, readonly string[]>>;
	/** Never empty. Ids are unique within the draft and stable across edits. */
	readonly steps: readonly ExerciseDraftStep[];
	/** Whether any value differs from the starting exercise. */
	readonly dirty: boolean;
	/** The required fields without a value, in form order. */
	readonly missing: readonly RequiredExerciseField[];
	/** `undefined` exactly while something is missing. */
	readonly request: ExerciseDraftRequest | undefined;
	set(fields: Partial<ExerciseDraftFields>): ExerciseDraft;
	/** Turning a muscle on in one role removes it from the other. */
	toggleMuscle(role: ExerciseMuscleRole, muscleId: string): ExerciseDraft;
	setStep(stepId: number, text: string): ExerciseDraft;
	addStep(): ExerciseDraft;
	/** Does nothing to the only step. */
	removeStep(stepId: number): ExerciseDraft;
};

type DraftState = {
	readonly fields: Readonly<ExerciseDraftFields>;
	readonly muscleIds: ExerciseDraft["muscleIds"];
	readonly steps: ExerciseDraft["steps"];
	readonly nextStepId: number;
};

/** Starts a draft from an exercise to edit, or from the defaults for a new one. */
export function createExerciseDraft(
	exercise?: ExerciseDraftSource,
): ExerciseDraft {
	const instructions = exercise?.instructions?.length
		? exercise.instructions
		: [""];
	const initial: DraftState = {
		fields: {
			name: exercise?.name ?? "",
			categoryId: exercise?.categoryId ?? "",
			level: exercise?.level ?? "beginner",
			equipmentId: exercise?.equipmentId ?? "",
			force: exercise?.force ?? "",
			mechanic: exercise?.mechanic ?? "",
			loadType: exercise?.loadType ?? "external",
		},
		muscleIds: {
			primary: exercise?.primaryMuscleIds ?? [],
			secondary: exercise?.secondaryMuscleIds ?? [],
		},
		steps: instructions.map((text, id) => ({ id, text })),
		nextStepId: instructions.length,
	};
	return toDraft(initial, comparable(initial));
}

function toDraft(state: DraftState, baseline: string): ExerciseDraft {
	const { fields, muscleIds, steps, nextStepId } = state;
	const missing = missingFields(state);
	const change = (next: Partial<DraftState>) =>
		toDraft({ ...state, ...next }, baseline);

	return {
		...fields,
		muscleIds,
		steps,
		dirty: comparable(state) !== baseline,
		missing,
		request: missing.length === 0 ? toRequest(state) : undefined,
		set: (changes) => change({ fields: { ...fields, ...changes } }),
		toggleMuscle: (role, muscleId) =>
			change({ muscleIds: withMuscleToggled(muscleIds, role, muscleId) }),
		setStep: (stepId, text) =>
			change({
				steps: steps.map((step) =>
					step.id === stepId ? { ...step, text } : step,
				),
			}),
		addStep: () =>
			change({
				steps: [...steps, { id: nextStepId, text: "" }],
				nextStepId: nextStepId + 1,
			}),
		removeStep: (stepId) =>
			change({
				steps:
					steps.length > 1 ? steps.filter(({ id }) => id !== stepId) : steps,
			}),
	};
}

/**
 * Some built-in exercises list a muscle in both roles, so turning it off in one
 * role must leave the other alone.
 */
function withMuscleToggled(
	muscleIds: ExerciseDraft["muscleIds"],
	role: ExerciseMuscleRole,
	muscleId: string,
): ExerciseDraft["muscleIds"] {
	const without = (ids: readonly string[]) =>
		ids.filter((id) => id !== muscleId);
	if (muscleIds[role].includes(muscleId)) {
		return { ...muscleIds, [role]: without(muscleIds[role]) };
	}
	const added = [...muscleIds[role], muscleId];
	return role === "primary"
		? { primary: added, secondary: without(muscleIds.secondary) }
		: { primary: without(muscleIds.primary), secondary: added };
}

/** The draft's values as a string. Step ids are not values. */
function comparable({ fields, muscleIds, steps }: DraftState): string {
	return JSON.stringify([fields, muscleIds, steps.map(({ text }) => text)]);
}

function missingFields({
	fields,
	muscleIds,
}: DraftState): RequiredExerciseField[] {
	const missing: RequiredExerciseField[] = [];
	if (!fields.name.trim()) missing.push("name");
	if (!fields.categoryId) missing.push("category");
	if (muscleIds.primary.length === 0) missing.push("primary");
	return missing;
}

function toRequest({
	fields,
	muscleIds,
	steps,
}: DraftState): ExerciseDraftRequest {
	return {
		name: fields.name.trim(),
		categoryId: fields.categoryId,
		level: fields.level,
		equipmentId: fields.equipmentId || null,
		force: fields.force || null,
		mechanic: fields.mechanic || null,
		loadType: fields.loadType,
		primaryMuscleIds: [...muscleIds.primary],
		secondaryMuscleIds: [...muscleIds.secondary],
		instructions: steps.map(({ text }) => text.trim()).filter(Boolean),
	};
}
