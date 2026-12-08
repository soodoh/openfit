import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useCreateGym, useUpdateGym } from "@/hooks";
import type { Gym } from "@/lib/types";
import { EquipmentSelector } from "./EquipmentSelector";
import {
	GYM_FIELD_ERRORS,
	type GymFormError,
	validateGymDraft,
} from "./gym-validation";

/** Add or edit a gym inside the Profile overlay, replacing the gym list until Save or Cancel. */
export function GymForm({
	gym,
	onCancel,
	onSaved,
	onDirtyChange,
}: {
	gym?: Gym;
	onCancel: () => void;
	onSaved: (saved: { id: string; name: string }) => void;
	onDirtyChange: (dirty: boolean) => void;
}): ReactNode {
	const createGym = useCreateGym();
	const updateGym = useUpdateGym();
	const nameRef = useRef<HTMLInputElement>(null);
	const nameId = useId();
	const nameErrorId = useId();
	const [name, setName] = useState(gym?.name ?? "");
	const [equipmentIds, setEquipmentIds] = useState<string[]>(
		gym?.equipmentIds ?? [],
	);
	const [error, setError] = useState<GymFormError>();
	const [pending, setPending] = useState(false);
	const dirty =
		pending ||
		name !== (gym?.name ?? "") ||
		equipmentIds.toSorted().join() !==
			(gym?.equipmentIds ?? []).toSorted().join();

	useEffect(() => {
		nameRef.current?.focus();
	}, []);
	useEffect(() => {
		onDirtyChange(dirty);
	}, [dirty, onDirtyChange]);
	useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

	const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		const validationError = validateGymDraft(name, equipmentIds);
		setError(validationError);
		if (validationError) {
			if (validationError.kind === "name-required") nameRef.current?.focus();
			return;
		}
		setPending(true);
		try {
			const saved = gym
				? await updateGym.mutateAsync({
						id: gym.id,
						name: name.trim(),
						equipmentIds,
					})
				: await createGym.mutateAsync({ name: name.trim(), equipmentIds });
			onSaved({ id: saved.id, name: name.trim() });
		} catch (caughtError) {
			setPending(false);
			setError({
				kind: "save",
				message:
					caughtError instanceof Error && caughtError.message
						? `${caughtError.message}. Your changes are kept; try again.`
						: `Couldn't ${gym ? "save" : "add"} this gym. Your changes are kept; try again.`,
			});
		}
	};

	const nameError = error?.kind === "name-required";
	return (
		<form
			onSubmit={(event) => void submit(event)}
			className="flex min-h-0 flex-1 flex-col"
			noValidate
		>
			<DialogBody className="space-y-5 px-6 py-5">
				<div className="space-y-2">
					<Label htmlFor={nameId}>Gym name</Label>
					<Input
						ref={nameRef}
						id={nameId}
						aria-invalid={nameError || undefined}
						aria-describedby={nameError ? nameErrorId : undefined}
						placeholder="e.g. Home gym"
						value={name}
						onChange={(event) => {
							setName(event.target.value);
							if (event.target.value.trim() && nameError) setError(undefined);
						}}
						className="h-11"
					/>
					<InlineFeedback
						id={nameErrorId}
						message={nameError ? GYM_FIELD_ERRORS["name-required"] : undefined}
						error
					/>
				</div>
				<EquipmentSelector
					selectedIds={equipmentIds}
					onSelectionChange={(ids) => {
						setEquipmentIds(ids);
						if (ids.length && error?.kind === "equipment-required")
							setError(undefined);
					}}
					error={
						error?.kind === "equipment-required"
							? GYM_FIELD_ERRORS["equipment-required"]
							: undefined
					}
				/>
				<InlineFeedback
					message={error?.kind === "save" ? error.message : undefined}
					error
				/>
			</DialogBody>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-4">
				<Button type="button" variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : gym ? "Save gym" : "Add gym"}
				</Button>
			</div>
		</form>
	);
}

export default GymForm;
