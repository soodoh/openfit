import { Dumbbell } from "lucide-react";
import { type RefObject, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateGym, useUpdateGym } from "@/hooks";
import type { Gym } from "@/lib/types";
import { EquipmentSelector } from "./equipment-selector";
import {
	GYM_FIELD_ERRORS,
	type GymFormError,
	validateGymDraft,
} from "./gym-validation";

type GymFormModalProps = {
	open: boolean;
	onClose: () => void;
	gym?: Gym;
	returnFocusRef?: RefObject<HTMLElement | null>;
};
export function GymFormModal({
	open,
	onClose,
	gym,
	returnFocusRef,
}: GymFormModalProps) {
	const createGymMutation = useCreateGym();
	const updateGymMutation = useUpdateGym();
	const [name, setName] = useState("");
	const [selectedEquipmentIds, setSelectedEquipmentIds] = useState<string[]>(
		[],
	);
	const [error, setError] = useState<GymFormError>();
	const [isPending, setIsPending] = useState(false);
	const isEditMode = Boolean(gym);
	const nameErrorId = useId();
	const nameError = error?.kind === "name-required";
	const dirty =
		name !== (gym?.name ?? "") ||
		JSON.stringify(selectedEquipmentIds) !==
			JSON.stringify(gym?.equipmentIds ?? []);
	const dialogDescription = isEditMode
		? "Update your gym configuration"
		: "Add a new gym with available equipment";
	const submitLabel = isEditMode ? "Save Changes" : "Save Gym";
	// Reset form when modal opens
	useEffect(() => {
		if (open) {
			if (gym) {
				setName(gym.name);
				setSelectedEquipmentIds(gym.equipmentIds);
			} else {
				setName("");
				setSelectedEquipmentIds([]);
			}
			setError(undefined);
		}
	}, [open, gym]);
	const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
		e.preventDefault();
		const validationError = validateGymDraft(name, selectedEquipmentIds);
		setError(validationError);
		if (validationError) return;
		setIsPending(true);
		try {
			await (gym
				? updateGymMutation.mutateAsync({
						id: gym.id,
						name: name.trim(),
						equipmentIds: selectedEquipmentIds,
					})
				: createGymMutation.mutateAsync({
						name: name.trim(),
						equipmentIds: selectedEquipmentIds,
					}));
			onClose();
		} catch (caughtError) {
			setError({
				kind: "save",
				message:
					caughtError instanceof Error
						? caughtError.message
						: `Failed to ${gym ? "update" : "create"} gym`,
			});
		} finally {
			setIsPending(false);
		}
	};
	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				mobile="tall"
				dirty={dirty || isPending}
				returnFocusRef={returnFocusRef}
				className="p-4 sm:max-w-[500px] flex flex-col"
			>
				<form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
					<DialogHeader className="pb-4 shrink-0">
						<div className="flex items-center gap-3">
							<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
								<Dumbbell className="h-5 w-5 text-primary dark:text-foreground" />
							</div>
							<div>
								<DialogTitle className="text-xl">
									{isEditMode ? "Edit Gym" : "Create New Gym"}
								</DialogTitle>
								<DialogDescription className="text-sm">
									{dialogDescription}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					<div className="flex-1 overflow-y-auto py-4 space-y-4 min-h-0">
						<div className="space-y-2">
							<Label htmlFor="gym-name" className="text-sm font-medium">
								Gym Name
							</Label>
							<Input
								id="gym-name"
								aria-invalid={nameError || undefined}
								aria-describedby={nameError ? nameErrorId : undefined}
								placeholder="e.g., Home Gym, Planet Fitness"
								value={name}
								onChange={(e) => {
									setName(e.target.value);
									if (nameError && e.target.value.trim()) setError(undefined);
								}}
								className="h-11"
							/>
							<InlineFeedback
								id={nameErrorId}
								message={
									nameError ? GYM_FIELD_ERRORS["name-required"] : undefined
								}
								error
							/>
						</div>

						<EquipmentSelector
							selectedIds={selectedEquipmentIds}
							error={
								error?.kind === "equipment-required"
									? GYM_FIELD_ERRORS["equipment-required"]
									: undefined
							}
							onSelectionChange={(ids) => {
								setSelectedEquipmentIds(ids);
								if (ids.length && error?.kind === "equipment-required")
									setError(undefined);
							}}
						/>

						<InlineFeedback
							message={error?.kind === "save" ? error.message : undefined}
							error
						/>
						<InlineFeedback message={isPending ? "Saving gym…" : undefined} />
					</div>

					<DialogFooter className="pt-4 border-t border-border/50">
						<Button type="button" variant="ghost" onClick={onClose}>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={isPending}
							className="min-w-[100px]"
						>
							{submitLabel}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
export default GymFormModal;
