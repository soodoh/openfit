import { AlertCircle, Dumbbell, Loader2, Plus, X } from "lucide-react";
import { type ReactNode, type SubmitEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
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
	ExerciseMechanic,
} from "@/db/schema/exercises";
import {
	useCategories,
	useCreateUserExercise,
	useEquipment,
	useMuscleGroups,
	useUpdateUserExercise,
} from "@/hooks";
import { toast } from "@/lib/toast";
import type { Exercise } from "@/lib/types";

const NONE_OPTION_VALUE = "__none__";

const LEVEL_OPTIONS: Array<{ value: ExerciseLevel; label: string }> = [
	{ value: "beginner", label: "Beginner" },
	{ value: "intermediate", label: "Intermediate" },
	{ value: "expert", label: "Expert" },
];

const FORCE_OPTIONS: Array<{ value: ExerciseForce; label: string }> = [
	{ value: "push", label: "Push" },
	{ value: "pull", label: "Pull" },
	{ value: "static", label: "Static" },
];

const MECHANIC_OPTIONS: Array<{ value: ExerciseMechanic; label: string }> = [
	{ value: "compound", label: "Compound" },
	{ value: "isolation", label: "Isolation" },
];

function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

function isExerciseLevel(value: string): value is ExerciseLevel {
	return value === "beginner" || value === "intermediate" || value === "expert";
}

function isExerciseForce(value: string): value is ExerciseForce {
	return value === "push" || value === "pull" || value === "static";
}

function isExerciseMechanic(value: string): value is ExerciseMechanic {
	return value === "compound" || value === "isolation";
}

type InstructionDraft = {
	id: string;
	text: string;
};

let instructionDraftSeq = 0;

function createInstructionDraft(text = ""): InstructionDraft {
	instructionDraftSeq += 1;
	return { id: `instruction-${instructionDraftSeq}`, text };
}

type CustomExerciseModalProps = {
	open: boolean;
	onClose: () => void;
	exercise?: Exercise;
};

export function CustomExerciseModal({
	open,
	onClose,
	exercise,
}: CustomExerciseModalProps): ReactNode {
	const isEditMode = Boolean(exercise);
	const createExerciseMutation = useCreateUserExercise();
	const updateExerciseMutation = useUpdateUserExercise();
	const { data: categories = [] } = useCategories();
	const { data: equipmentList = [] } = useEquipment();
	const { data: muscleGroups = [] } = useMuscleGroups();

	const [name, setName] = useState("");
	const [categoryId, setCategoryId] = useState("");
	const [level, setLevel] = useState<ExerciseLevel>("beginner");
	const [equipmentId, setEquipmentId] = useState<string>("");
	const [force, setForce] = useState<ExerciseForce | "">("");
	const [mechanic, setMechanic] = useState<ExerciseMechanic | "">("");
	const [primaryMuscleIds, setPrimaryMuscleIds] = useState<string[]>([]);
	const [secondaryMuscleIds, setSecondaryMuscleIds] = useState<string[]>([]);
	const [instructions, setInstructions] = useState<InstructionDraft[]>(() => [
		createInstructionDraft(),
	]);
	const [error, setError] = useState<string | undefined>(undefined);
	const [isPending, setIsPending] = useState(false);

	useEffect(() => {
		if (!open) {
			return;
		}
		if (exercise) {
			setName(exercise.name);
			setCategoryId(exercise.categoryId);
			setLevel(exercise.level);
			setEquipmentId(exercise.equipmentId ?? "");
			setForce(exercise.force ?? "");
			setMechanic(exercise.mechanic ?? "");
			setPrimaryMuscleIds(exercise.primaryMuscleIds ?? []);
			setSecondaryMuscleIds(exercise.secondaryMuscleIds ?? []);
			setInstructions(
				exercise.instructions && exercise.instructions.length > 0
					? exercise.instructions.map((text) => createInstructionDraft(text))
					: [createInstructionDraft()],
			);
		} else {
			setName("");
			setCategoryId("");
			setLevel("beginner");
			setEquipmentId("");
			setForce("");
			setMechanic("");
			setPrimaryMuscleIds([]);
			setSecondaryMuscleIds([]);
			setInstructions([createInstructionDraft()]);
		}
		setError(undefined);
	}, [open, exercise]);

	const togglePrimaryMuscle = (muscleId: string) => {
		setPrimaryMuscleIds((prev) => {
			if (prev.includes(muscleId)) {
				return prev.filter((id) => id !== muscleId);
			}
			setSecondaryMuscleIds((sec) => sec.filter((id) => id !== muscleId));
			return [...prev, muscleId];
		});
	};

	const toggleSecondaryMuscle = (muscleId: string) => {
		setSecondaryMuscleIds((prev) => {
			if (prev.includes(muscleId)) {
				return prev.filter((id) => id !== muscleId);
			}
			setPrimaryMuscleIds((prim) => prim.filter((id) => id !== muscleId));
			return [...prev, muscleId];
		});
	};

	const handleInstructionChange = (id: string, value: string) => {
		setInstructions((prev) =>
			prev.map((item) => (item.id === id ? { ...item, text: value } : item)),
		);
	};

	const handleAddInstruction = () => {
		setInstructions((prev) => [...prev, createInstructionDraft()]);
	};

	const handleRemoveInstruction = (id: string) => {
		setInstructions((prev) =>
			prev.length > 1 ? prev.filter((item) => item.id !== id) : prev,
		);
	};

	const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError(undefined);

		if (!name.trim()) {
			setError("Exercise name is required");
			return;
		}
		if (!categoryId) {
			setError("Category is required");
			return;
		}
		if (primaryMuscleIds.length === 0) {
			setError("Select at least one primary muscle");
			return;
		}

		setIsPending(true);
		const cleanedInstructions = instructions
			.map((step) => step.text.trim())
			.filter((step) => step.length > 0);

		const payload = {
			name: name.trim(),
			categoryId,
			level,
			equipmentId: equipmentId || null,
			force: force || null,
			mechanic: mechanic || null,
			primaryMuscleIds,
			secondaryMuscleIds,
			instructions: cleanedInstructions,
		};

		try {
			if (exercise) {
				await updateExerciseMutation.mutateAsync({
					id: exercise.id,
					...payload,
				});
				toast.success("Custom exercise updated");
			} else {
				await createExerciseMutation.mutateAsync(payload);
				toast.success("Custom exercise created");
			}
			onClose();
		} catch (caughtError) {
			setError(
				caughtError instanceof Error
					? caughtError.message
					: `Failed to ${isEditMode ? "update" : "create"} exercise`,
			);
		} finally {
			setIsPending(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				mobile="tall"
				dirty={
					isPending ||
					name !== (exercise?.name ?? "") ||
					categoryId !== (exercise?.categoryId ?? "") ||
					level !== (exercise?.level ?? "beginner") ||
					equipmentId !== (exercise?.equipmentId ?? "") ||
					force !== (exercise?.force ?? "") ||
					mechanic !== (exercise?.mechanic ?? "") ||
					JSON.stringify(primaryMuscleIds) !==
						JSON.stringify(exercise?.primaryMuscleIds ?? []) ||
					JSON.stringify(secondaryMuscleIds) !==
						JSON.stringify(exercise?.secondaryMuscleIds ?? []) ||
					JSON.stringify(instructions.map((item) => item.text)) !==
						JSON.stringify(
							exercise?.instructions?.length ? exercise.instructions : [""],
						)
				}
				className="sm:max-w-[560px] p-0 flex flex-col"
			>
				<DialogHeader className="px-6 pt-6 pb-4 bg-linear-to-br from-accent/10 via-transparent to-primary/5 shrink-0">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
							<Dumbbell className="h-5 w-5 text-primary dark:text-foreground" />
						</div>
						<div>
							<DialogTitle className="text-xl">
								{isEditMode ? "Edit Custom Exercise" : "New Custom Exercise"}
							</DialogTitle>
							<DialogDescription className="text-sm">
								{isEditMode
									? "Update your custom exercise details"
									: "Add a personal exercise to your library"}
							</DialogDescription>
						</div>
					</div>
				</DialogHeader>

				<form
					onSubmit={handleSubmit}
					className="flex flex-col flex-1 min-h-0 overflow-hidden"
				>
					<div className="px-6 py-5 space-y-5 overflow-y-auto flex-1">
						<div className="space-y-2">
							<Label htmlFor="custom-exercise-name">Name *</Label>
							<Input
								id="custom-exercise-name"
								placeholder="e.g., Landmine Single-Arm Press"
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
							<div className="space-y-2">
								<Label htmlFor="custom-exercise-category">Category *</Label>
								<Select value={categoryId} onValueChange={setCategoryId}>
									<SelectTrigger id="custom-exercise-category">
										<SelectValue placeholder="Select category" />
									</SelectTrigger>
									<SelectContent>
										{categories.map((cat) => (
											<SelectItem key={cat.id} value={cat.id}>
												{formatDisplayName(cat.name)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div className="space-y-2">
								<Label htmlFor="custom-exercise-level">Level *</Label>
								<Select
									value={level}
									onValueChange={(value) => {
										if (isExerciseLevel(value)) {
											setLevel(value);
										}
									}}
								>
									<SelectTrigger id="custom-exercise-level">
										<SelectValue placeholder="Select level" />
									</SelectTrigger>
									<SelectContent>
										{LEVEL_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={option.value}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
							<div className="space-y-2">
								<Label htmlFor="custom-exercise-equipment">Equipment</Label>
								<Select
									value={equipmentId || NONE_OPTION_VALUE}
									onValueChange={(value) =>
										setEquipmentId(value === NONE_OPTION_VALUE ? "" : value)
									}
								>
									<SelectTrigger id="custom-exercise-equipment">
										<SelectValue placeholder="None" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE_OPTION_VALUE}>
											None / Bodyweight
										</SelectItem>
										{equipmentList.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{formatDisplayName(item.name)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div className="space-y-2">
								<Label htmlFor="custom-exercise-force">Force</Label>
								<Select
									value={force || NONE_OPTION_VALUE}
									onValueChange={(value) =>
										setForce(
											value === NONE_OPTION_VALUE || !isExerciseForce(value)
												? ""
												: value,
										)
									}
								>
									<SelectTrigger id="custom-exercise-force">
										<SelectValue placeholder="Optional" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE_OPTION_VALUE}>None</SelectItem>
										{FORCE_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={option.value}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div className="space-y-2">
								<Label htmlFor="custom-exercise-mechanic">Mechanic</Label>
								<Select
									value={mechanic || NONE_OPTION_VALUE}
									onValueChange={(value) =>
										setMechanic(
											value === NONE_OPTION_VALUE || !isExerciseMechanic(value)
												? ""
												: value,
										)
									}
								>
									<SelectTrigger id="custom-exercise-mechanic">
										<SelectValue placeholder="Optional" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE_OPTION_VALUE}>None</SelectItem>
										{MECHANIC_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={option.value}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="space-y-2">
							<Label>Primary Muscles *</Label>
							<fieldset
								aria-label="Primary Muscles"
								className="flex flex-wrap gap-1.5 border-0 p-0 m-0"
							>
								{muscleGroups.map((muscle) => {
									const selected = primaryMuscleIds.includes(muscle.id);
									return (
										<button
											key={muscle.id}
											type="button"
											aria-pressed={selected}
											onClick={() => togglePrimaryMuscle(muscle.id)}
											className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
												selected
													? "border-primary bg-primary text-primary-foreground"
													: "border-border bg-background text-muted-foreground hover:bg-muted"
											}`}
										>
											{formatDisplayName(muscle.name)}
										</button>
									);
								})}
							</fieldset>
						</div>

						<div className="space-y-2">
							<Label>Secondary Muscles</Label>
							<fieldset
								aria-label="Secondary Muscles"
								className="flex flex-wrap gap-1.5 border-0 p-0 m-0"
							>
								{muscleGroups.map((muscle) => {
									const selected = secondaryMuscleIds.includes(muscle.id);
									return (
										<button
											key={muscle.id}
											type="button"
											aria-pressed={selected}
											onClick={() => toggleSecondaryMuscle(muscle.id)}
											className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
												selected
													? "border-secondary bg-secondary text-secondary-foreground"
													: "border-border bg-background text-muted-foreground hover:bg-muted"
											}`}
										>
											{formatDisplayName(muscle.name)}
										</button>
									);
								})}
							</fieldset>
						</div>

						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<Label>Instructions</Label>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={handleAddInstruction}
									className="h-7 px-2 text-xs"
								>
									<Plus className="h-3.5 w-3.5 mr-1" />
									Add Step
								</Button>
							</div>
							<div className="space-y-2">
								{instructions.map((step, index) => (
									<div key={step.id} className="flex items-start gap-2">
										<span className="mt-2.5 text-xs font-medium text-muted-foreground w-5 shrink-0">
											{index + 1}.
										</span>
										<Textarea
											rows={2}
											placeholder={`Step ${index + 1}`}
											aria-label={`Instruction step ${index + 1}`}
											value={step.text}
											onChange={(event) =>
												handleInstructionChange(step.id, event.target.value)
											}
										/>
										{instructions.length > 1 && (
											<Button
												type="button"
												variant="ghost"
												size="icon"
												aria-label={`Remove step ${index + 1}`}
												onClick={() => handleRemoveInstruction(step.id)}
												className="h-8 w-8 mt-1 shrink-0"
											>
												<X className="h-4 w-4" />
											</Button>
										)}
									</div>
								))}
							</div>
						</div>

						{error && (
							<p className="text-sm text-destructive flex items-center gap-1.5">
								<AlertCircle className="h-4 w-4 shrink-0" />
								{error}
							</p>
						)}
					</div>

					<DialogFooter className="px-6 py-4 bg-muted/30 border-t border-border/50 shrink-0">
						<Button type="button" variant="ghost" onClick={onClose}>
							Cancel
						</Button>
						<Button type="submit" disabled={isPending}>
							{isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									Saving...
								</>
							) : isEditMode ? (
								"Save Changes"
							) : (
								"Create Exercise"
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default CustomExerciseModal;
