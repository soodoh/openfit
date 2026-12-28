import {
	AlertCircle,
	Check,
	ChevronsUpDown,
	Dumbbell,
	ImagePlus,
	Loader2,
	Plus,
	X,
} from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { ExerciseImage } from "@/components/exercises/ExerciseImage";
import {
	LOAD_TYPE_OPTIONS,
	loadTypeHint,
} from "@/components/exercises/exercise-format";
import { UnassistedVersionField } from "@/components/exercises/UnassistedVersionField";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/Command";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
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
import type { AdminExercise } from "@/hooks";
import {
	useAdminCategories,
	useAdminCreateExercise,
	useAdminEquipment,
	useAdminMuscleGroups,
	useAdminUpdateExercise,
	useUploadFile,
} from "@/hooks";
import { useQueriesRetry } from "@/hooks/use-inline-retry";
import {
	createExerciseDraft,
	type ExerciseDraftFields,
	type ExerciseMuscleRole,
	type RequiredExerciseField,
} from "@/lib/exercise-draft";
import { offeredLookups } from "@/lib/lookups";
import { useExerciseImageQueue } from "./use-exercise-image-queue";

type ExerciseFormModalProps = {
	open: boolean;
	onClose: () => void;
	exercise: AdminExercise | undefined;
	returnFocusRef?: RefObject<HTMLElement | null>;
};
const MISSING_FIELD_ERRORS: Record<RequiredExerciseField, string> = {
	name: "Exercise name is required",
	category: "Category is required",
	primary: "At least one primary muscle is required",
};
function getExerciseFormText(isEditMode: boolean): {
	title: string;
	description: string;
	submitLabel: string;
} {
	if (isEditMode) {
		return {
			title: "Edit Exercise",
			description: "Update exercise details",
			submitLabel: "Save Changes",
		};
	}
	return {
		title: "Add Exercise",
		description: "Create a new exercise",
		submitLabel: "Create",
	};
}
export function ExerciseFormModal({
	open,
	onClose,
	exercise,
	returnFocusRef,
}: ExerciseFormModalProps) {
	const createExerciseMutation = useAdminCreateExercise();
	const updateExerciseMutation = useAdminUpdateExercise();
	const uploadFileMutation = useUploadFile();
	const equipmentQuery = useAdminEquipment();
	const categoriesQuery = useAdminCategories();
	const muscleGroupsQuery = useAdminMuscleGroups();
	const nameRef = useRef<HTMLInputElement>(null);
	const lookupRetry = useQueriesRetry(
		[categoriesQuery, equipmentQuery, muscleGroupsQuery],
		{ focusRef: nameRef },
	);
	// Retired ones only where the saved exercise has them, so a change can be undone.
	const equipment =
		equipmentQuery.data &&
		offeredLookups(equipmentQuery.data, [exercise?.equipment?.id]);
	const categories =
		categoriesQuery.data &&
		offeredLookups(categoriesQuery.data, [exercise?.category.id]);
	const muscleGroups =
		muscleGroupsQuery.data &&
		offeredLookups(muscleGroupsQuery.data, [
			...(exercise?.primaryMuscles.map((muscle) => muscle.id) ?? []),
			...(exercise?.secondaryMuscles.map((muscle) => muscle.id) ?? []),
		]);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [draft, setDraft] = useState(() => createExerciseDraft(exercise));
	const [error, setError] = useState<string>();
	const [isPending, setIsPending] = useState(false);
	const [uploadProgress, setUploadProgress] = useState<string>();
	useEffect(() => {
		if (!open) return;
		setDraft(createExerciseDraft(exercise));
		setError(undefined);
		setUploadProgress(undefined);
	}, [open, exercise]);
	const setFields = (fields: Partial<ExerciseDraftFields>) =>
		setDraft((current) => current.set(fields));
	const toggleMuscle = (role: ExerciseMuscleRole, muscleId: string) =>
		setDraft((current) => current.toggleMuscle(role, muscleId));
	const { images, addFiles, removeImage } = useExerciseImageQueue({
		open,
		imageUrls: exercise?.imageUrls,
	});
	const originalImages = (exercise?.imageUrls ?? []).filter(Boolean);
	const imagesDirty =
		images.length !== originalImages.length ||
		images.some(
			(image, index) =>
				image.type === "new" || image.url !== originalImages[index],
		);
	const isEditMode = Boolean(exercise);
	// An edit saves only what changed, so only that counts as unsaved.
	const unsaved =
		imagesDirty ||
		(isEditMode ? Object.keys(draft.changes).length > 0 : draft.dirty);
	const { title, description, submitLabel } = getExerciseFormText(isEditMode);
	const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
		e.preventDefault();
		setError(undefined);
		// The API rejects an empty update.
		if (isEditMode && !unsaved) {
			onClose();
			return;
		}
		// Taken before the uploads: edits made meanwhile must not change what is sent.
		const { missing, request, changes } = draft;
		if (!request) {
			setError(MISSING_FIELD_ERRORS[missing[0]]);
			return;
		}
		setIsPending(true);
		try {
			// Upload new images first
			const imageUrls: string[] = [];
			const newImages = images.filter((img) => img.type === "new" && img.file);
			if (newImages.length > 0) {
				setUploadProgress(`Uploading images (0/${newImages.length})...`);
			}
			for (const img of images) {
				if (img.type === "existing" && img.url) {
					imageUrls.push(img.url);
				} else if (img.type === "new" && img.file) {
					const uploadedPath = await uploadFileMutation.mutateAsync(img.file);
					imageUrls.push(uploadedPath);
					const uploadedCount =
						imageUrls.length -
						images.filter((image) => image.type === "existing").length;
					setUploadProgress(
						`Uploading images (${uploadedCount}/${newImages.length})...`,
					);
				}
			}
			setUploadProgress(undefined);
			await (exercise
				? updateExerciseMutation.mutateAsync({
						id: exercise.id,
						...changes,
						// Saving them replaces every image row.
						...(imagesDirty ? { imageUrls } : {}),
					})
				: createExerciseMutation.mutateAsync({ ...request, imageUrls }));
			onClose();
		} catch (caughtError) {
			setError(
				caughtError instanceof Error
					? caughtError.message
					: `Failed to ${isEditMode ? "update" : "create"} exercise`,
			);
		} finally {
			setIsPending(false);
			setUploadProgress(undefined);
		}
	};
	const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = e.target.files;
		if (!files || files.length === 0) {
			return;
		}
		addFiles(Array.from(files));
		// Reset file input
		if (fileInputRef.current) {
			fileInputRef.current.value = "";
		}
	};
	const loadHint = loadTypeHint(draft.loadType);
	const isLoading = !equipment || !categories || !muscleGroups;
	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				mobile="tall"
				returnFocusRef={returnFocusRef}
				dirty={unsaved || isPending}
				scroll="body"
				className="gap-4 p-6 sm:max-w-[600px]"
			>
				<form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
					<DialogHeader className="pb-4 bg-linear-to-br from-accent/10 via-transparent to-primary/5 -mx-6 -mt-6 px-6 pt-6">
						<div className="flex items-center gap-3">
							<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
								<Dumbbell className="h-5 w-5 text-primary dark:text-foreground" />
							</div>
							<div>
								<DialogTitle className="text-xl">{title}</DialogTitle>
								<DialogDescription className="text-sm">
									{description}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					<div
						className={
							lookupRetry.failed || lookupRetry.retrying ? "py-6" : undefined
						}
					>
						<RetryFeedback
							state={lookupRetry}
							errorText="Couldn’t load the categories, equipment and muscle groups this form needs."
							loadingText="Loading categories, equipment and muscle groups…"
							label="Retry"
						/>
					</div>
					{isLoading ? (
						!lookupRetry.failed &&
						!lookupRetry.retrying && (
							<div className="flex items-center justify-center py-12">
								<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
							</div>
						)
					) : (
						<DialogBody className="space-y-4 py-4">
							{/* Name */}
							<div className="space-y-2">
								<Label htmlFor="name">Name *</Label>
								<Input
									ref={nameRef}
									id="name"
									value={draft.name}
									onChange={(e) => setFields({ name: e.target.value })}
									placeholder="Exercise name"
								/>
							</div>

							{/* Category and Equipment */}
							<div className="grid grid-cols-2 gap-4">
								<div className="space-y-2">
									<Label>Category *</Label>
									<Select
										value={draft.categoryId}
										onValueChange={(categoryId) => setFields({ categoryId })}
									>
										<SelectTrigger>
											<SelectValue placeholder="Select category" />
										</SelectTrigger>
										<SelectContent>
											{categories?.map((cat) => (
												<SelectItem key={cat.id} value={cat.id}>
													{cat.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2">
									<Label>Equipment</Label>
									<Select
										value={draft.equipmentId || "__none__"}
										onValueChange={(v) =>
											setFields({ equipmentId: v === "__none__" ? "" : v })
										}
									>
										<SelectTrigger>
											<SelectValue placeholder="None" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="__none__">None</SelectItem>
											{equipment?.map((eq) => (
												<SelectItem key={eq.id} value={eq.id}>
													{eq.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							</div>

							{/* Level, Force, Mechanic */}
							<div className="grid grid-cols-3 gap-4">
								<div className="space-y-2">
									<Label>Level *</Label>
									<Select
										value={draft.level}
										onValueChange={(v) =>
											setFields({ level: v as ExerciseLevel })
										}
									>
										<SelectTrigger>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="beginner">Beginner</SelectItem>
											<SelectItem value="intermediate">Intermediate</SelectItem>
											<SelectItem value="expert">Expert</SelectItem>
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2">
									<Label>Force</Label>
									<Select
										value={draft.force || "__none__"}
										onValueChange={(v) =>
											setFields({
												force: v === "__none__" ? "" : (v as ExerciseForce),
											})
										}
									>
										<SelectTrigger>
											<SelectValue placeholder="None" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="__none__">None</SelectItem>
											<SelectItem value="push">Push</SelectItem>
											<SelectItem value="pull">Pull</SelectItem>
											<SelectItem value="static">Static</SelectItem>
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2">
									<Label>Mechanic</Label>
									<Select
										value={draft.mechanic || "__none__"}
										onValueChange={(v) =>
											setFields({
												mechanic:
													v === "__none__" ? "" : (v as ExerciseMechanic),
											})
										}
									>
										<SelectTrigger>
											<SelectValue placeholder="None" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="__none__">None</SelectItem>
											<SelectItem value="compound">Compound</SelectItem>
											<SelectItem value="isolation">Isolation</SelectItem>
										</SelectContent>
									</Select>
								</div>
							</div>

							{/* Load Type */}
							<div className="space-y-2">
								<Label htmlFor="load-type">Load Type</Label>
								<Select
									value={draft.loadType}
									onValueChange={(v) =>
										setFields({ loadType: v as ExerciseLoadType })
									}
								>
									<SelectTrigger
										id="load-type"
										aria-describedby={loadHint ? "load-type-hint" : undefined}
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{LOAD_TYPE_OPTIONS.map((option) => (
											<SelectItem key={option.id} value={option.id}>
												{option.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{loadHint && (
									<p
										id="load-type-hint"
										className="text-sm text-muted-foreground"
									>
										{loadHint}
									</p>
								)}
							</div>

							{draft.loadType === "assisted" && (
								<UnassistedVersionField
									value={draft.unassistedVersion}
									onChange={(unassistedVersion) =>
										setFields({ unassistedVersion })
									}
									scope="shared"
									exerciseId={exercise?.id}
								/>
							)}

							{/* Primary Muscles */}
							<div className="space-y-2">
								<Label>Primary Muscles *</Label>
								<Popover>
									<PopoverTrigger asChild>
										<Button
											variant="outline"
											className="w-full justify-between font-normal"
										>
											{draft.muscleIds.primary.length > 0
												? `${draft.muscleIds.primary.length} selected`
												: "Select primary muscles"}
											<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
										</Button>
									</PopoverTrigger>
									<PopoverContent className="w-full p-0" align="start">
										<Command>
											<CommandInput placeholder="Search muscles..." />
											<CommandList>
												<CommandEmpty>No muscle found.</CommandEmpty>
												<CommandGroup>
													{muscleGroups?.map((muscle) => (
														<CommandItem
															key={muscle.id}
															value={muscle.name}
															onSelect={() =>
																toggleMuscle("primary", muscle.id)
															}
														>
															<Check
																className={`mr-2 h-4 w-4 ${
																	draft.muscleIds.primary.includes(muscle.id)
																		? "opacity-100"
																		: "opacity-0"
																}`}
															/>
															{muscle.name}
														</CommandItem>
													))}
												</CommandGroup>
											</CommandList>
										</Command>
									</PopoverContent>
								</Popover>
								{draft.muscleIds.primary.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{draft.muscleIds.primary.map((id) => {
											const muscle = muscleGroups?.find((m) => m.id === id);
											return (
												<Badge
													key={id}
													variant="secondary"
													className="cursor-pointer"
													onClick={() => toggleMuscle("primary", id)}
												>
													{muscle?.name}
													<X className="ml-1 h-3 w-3" />
												</Badge>
											);
										})}
									</div>
								)}
							</div>

							{/* Secondary Muscles */}
							<div className="space-y-2">
								<Label>Secondary Muscles</Label>
								<Popover>
									<PopoverTrigger asChild>
										<Button
											variant="outline"
											className="w-full justify-between font-normal"
										>
											{draft.muscleIds.secondary.length > 0
												? `${draft.muscleIds.secondary.length} selected`
												: "Select secondary muscles"}
											<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
										</Button>
									</PopoverTrigger>
									<PopoverContent className="w-full p-0" align="start">
										<Command>
											<CommandInput placeholder="Search muscles..." />
											<CommandList>
												<CommandEmpty>No muscle found.</CommandEmpty>
												<CommandGroup>
													{muscleGroups?.map((muscle) => (
														<CommandItem
															key={muscle.id}
															value={muscle.name}
															onSelect={() =>
																toggleMuscle("secondary", muscle.id)
															}
														>
															<Check
																className={`mr-2 h-4 w-4 ${
																	draft.muscleIds.secondary.includes(muscle.id)
																		? "opacity-100"
																		: "opacity-0"
																}`}
															/>
															{muscle.name}
														</CommandItem>
													))}
												</CommandGroup>
											</CommandList>
										</Command>
									</PopoverContent>
								</Popover>
								{draft.muscleIds.secondary.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{draft.muscleIds.secondary.map((id) => {
											const muscle = muscleGroups?.find((m) => m.id === id);
											return (
												<Badge
													key={id}
													variant="secondary"
													className="cursor-pointer"
													onClick={() => toggleMuscle("secondary", id)}
												>
													{muscle?.name}
													<X className="ml-1 h-3 w-3" />
												</Badge>
											);
										})}
									</div>
								)}
							</div>

							{/* Instructions */}
							<div className="space-y-2">
								<div className="flex items-center justify-between">
									<Label>Instructions</Label>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => setDraft((current) => current.addStep())}
									>
										<Plus className="h-4 w-4 mr-1" />
										Add Step
									</Button>
								</div>
								<div className="space-y-2">
									{draft.steps.map((step, index) => (
										<div key={step.id} className="flex items-start gap-2">
											<span className="text-sm text-muted-foreground mt-2 w-6">
												{index + 1}.
											</span>
											<Textarea
												value={step.text}
												onChange={(e) => {
													const text = e.target.value;
													setDraft((current) => current.setStep(step.id, text));
												}}
												placeholder="Enter instruction step"
												className="flex-1 min-h-[60px]"
											/>
											{draft.steps.length > 1 && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() =>
														setDraft((current) => current.removeStep(step.id))
													}
													className="shrink-0"
												>
													<X className="h-4 w-4" />
												</Button>
											)}
										</div>
									))}
								</div>
							</div>

							{/* Images */}
							<div className="space-y-2">
								<Label>Images</Label>
								<div className="flex gap-2">
									<input
										ref={fileInputRef}
										type="file"
										accept="image/*"
										multiple
										onChange={handleFileSelect}
										className="hidden"
									/>
									<Button
										type="button"
										variant="outline"
										onClick={() => fileInputRef.current?.click()}
										className="w-full"
									>
										<ImagePlus className="h-4 w-4 mr-2" />
										Add Images
									</Button>
								</div>
								{images.length > 0 && (
									<div className="grid grid-cols-3 gap-2 mt-2">
										{images.map((img, index) => (
											<div
												key={img.url ?? img.file?.name ?? "image"}
												className="relative aspect-square rounded-lg overflow-hidden border bg-muted"
											>
												{img.url ? (
													<ExerciseImage
														src={img.url}
														alt={`Exercise image ${index + 1}`}
														layout="fullWidth"
														aspectRatio={1}
														className="object-cover"
														fallback={
															<div className="flex items-center justify-center h-full text-muted-foreground">
																<Dumbbell
																	aria-hidden="true"
																	className="h-6 w-6"
																/>
															</div>
														}
													/>
												) : (
													<div className="flex items-center justify-center h-full text-muted-foreground text-xs">
														No preview
													</div>
												)}
												<Button
													type="button"
													variant="outline"
													size="icon"
													aria-label={`Remove image ${index + 1}`}
													className="absolute top-1 right-1 h-6 w-6"
													onClick={() => removeImage(index)}
												>
													<X className="h-3 w-3" />
												</Button>
												{img.type === "new" && (
													<span className="absolute bottom-1 left-1 bg-primary text-primary-foreground text-xs px-1.5 py-0.5 rounded">
														New
													</span>
												)}
											</div>
										))}
									</div>
								)}
							</div>

							{error && (
								<p className="text-sm text-destructive flex items-center gap-1.5">
									<AlertCircle className="h-3.5 w-3.5" />
									{error}
								</p>
							)}
						</DialogBody>
					)}

					<DialogFooter className="pt-4 border-t border-border/50">
						<Button type="button" variant="ghost" onClick={onClose}>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={isPending || isLoading}
							className="min-w-[100px]"
						>
							{isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									{uploadProgress ?? "Saving..."}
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
}
export default ExerciseFormModal;
