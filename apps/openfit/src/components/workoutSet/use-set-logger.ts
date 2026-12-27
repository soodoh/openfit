import { useRef, useState } from "react";
import {
	useDeleteSet,
	useLatestSaved,
	useRestoreSet,
	useSetPositionsChanging,
	useUpdateSet,
} from "@/hooks";
import type { SetOrigin } from "@/hooks/mutations/use-set-mutations";
import type { UpdateSetInput } from "@/lib/contracts/set";
import { parseSetInput, type SetInputField } from "@/lib/set-input";
import { type ToastAction, toast } from "@/lib/toast";
import type { SetType, WorkoutSet } from "@/lib/types";
import { findWorkoutSet } from "@/lib/workout-cache";
import { useStartRest } from "./WorkoutRestContext";

/**
 * What is wrong: a rejected entry, a time the set timer can't count down, or a
 * log or unlog that failed to save.
 */
type LogProblem = SetInputField | "timer" | "log" | "unlog";
type FieldEdit = Omit<UpdateSetInput, "completed">;

/** Said in the toast and in the set type menu. */
export const TYPE_CHANGE_FAILURE = "Couldn't change the set type";

export type SetLogger = ReturnType<typeof useSetLogger>;

function reportFailure(title: string, error: unknown, action?: ToastAction) {
	toast.error({
		title,
		description: error instanceof Error ? error.message : undefined,
		action,
	});
}

/** Everything that changes one set. Each set row calls it once. */
export function useSetLogger({
	set,
	origin,
	active,
}: {
	set: WorkoutSet;
	/** Where Undo puts the set back after a delete. */
	origin: SetOrigin;
	/** Whether the set is in an active workout, where logged sets are read-only. */
	active: boolean;
}) {
	const startRest = useStartRest();
	const updateSet = useUpdateSet();
	const removeSet = useDeleteSet();
	const restoreSet = useRestoreSet();
	const latestSaved = useLatestSaved();
	const positionsChanging = useSetPositionsChanging();
	const [drafts, setDrafts] = useState<Partial<Record<SetInputField, string>>>(
		{},
	);
	const [problem, setProblem] = useState<LogProblem>();
	const [saving, setSaving] = useState(false);
	// A ref, because a second press can come before the next render.
	const toggling = useRef(false);
	// A weight typed before the exercise changed load type means something else
	// now, and would hide the reset weight.
	const loadType = set.exercise?.loadType;
	const [draftLoadType, setDraftLoadType] = useState(loadType);
	if (draftLoadType !== loadType) {
		setDraftLoadType(loadType);
		setDrafts(({ weight, ...others }) => others);
		setProblem((current) => (current === "weight" ? undefined : current));
	}

	const entry = (field: SetInputField) =>
		(set.completed ? undefined : drafts[field]) ?? String(set[field]);

	/** Gets the number entered in a field, or says that the entry isn't one. */
	const validateEntry = (field: SetInputField) => {
		const value = parseSetInput(entry(field), field);
		setProblem(value === undefined ? field : undefined);
		return value;
	};

	const toggleLogged = async () => {
		if (toggling.current) return;
		const completed = !set.completed;
		const update: UpdateSetInput = { completed };
		if (completed) {
			update.weight = validateEntry("weight");
			if (update.weight === undefined) return;
			update.reps = validateEntry("reps");
			if (update.reps === undefined) return;
		}
		toggling.current = true;
		setSaving(true);
		setProblem(undefined);
		try {
			const workout = await updateSet.mutateAsync({ id: set.id, ...update });
			const restTime = findWorkoutSet(workout, set.id)?.restTime ?? 0;
			if (completed && restTime > 0) startRest(restTime);
			setDrafts({});
		} catch {
			setProblem(completed ? "log" : "unlog");
		} finally {
			toggling.current = false;
			setSaving(false);
		}
	};

	const isReadOnly = () => active && (set.completed || toggling.current);

	/**
	 * Sends a field edit. Every edit goes through here. Does nothing if the set is
	 * read-only: its controls are then disabled, and menus that were open close.
	 */
	const sendEdit = async (edit: FieldEdit) => {
		if (isReadOnly()) return;
		// biome-ignore lint/plugin: editSet, saveRest's caller and changeType each show the error.
		await updateSet.mutateAsync({ id: set.id, ...edit });
	};

	/** Saves an edit and reports a failure, even if the row has closed by then. */
	const editSet = (edit: FieldEdit, onFailure?: () => void) => {
		// Not `mutate(edit, { onError })`: that callback is dropped once the row
		// starts another save or unmounts, and this failure would go unreported.
		void sendEdit(edit).catch((error: unknown) => {
			onFailure?.();
			reportFailure("Failed to save set", error);
		});
	};

	/** Deletes the set and offers Undo. Resolves to whether it was deleted. */
	const deleteSet = async (): Promise<boolean> => {
		if (positionsChanging) return false;
		// Captured now: the row, and its group, may be gone once Undo is pressed.
		const { owner, groupPosition, position } = origin;
		const { set: saved, setGroup } = latestSaved(set, origin);
		const deleted = {
			owner,
			setGroup: {
				id: setGroup.id,
				type: setGroup.type,
				comment: setGroup.comment,
				position: groupPosition,
			},
			set: {
				id: saved.id,
				exerciseId: saved.exerciseId,
				type: saved.type,
				reps: saved.reps,
				repetitionUnitId: saved.repetitionUnitId,
				weight: saved.weight,
				weightUnitId: saved.weightUnitId,
				restTime: saved.restTime,
				rpe: saved.rpe,
				completed: saved.completed,
				position,
			},
		};
		const undo = async () => {
			try {
				await restoreSet.mutateAsync(deleted);
			} catch (error) {
				reportFailure("Failed to restore set", error, {
					label: "Retry",
					onClick: undo,
				});
			}
		};
		try {
			// Unlike `mutate` callbacks, this still settles after the row unmounts.
			await removeSet.mutateAsync({
				id: set.id,
				owner,
				onDeleted: () =>
					toast.info({
						title: "Set deleted",
						action: { label: "Undo", onClick: undo },
					}),
			});
			return true;
		} catch (error) {
			reportFailure("Failed to delete set", error);
			return false;
		}
	};

	return {
		/** Whether the set's fields can't be edited now. */
		readOnly: active && (set.completed || saving),
		/** Whether logging or unlogging is still being saved. */
		saving,
		problem,
		/** What the logging fields hold: drafts until the set is logged. */
		entries: { weight: entry("weight"), reps: entry("reps") },
		setEntry: (field: SetInputField, value: string) => {
			if (isReadOnly()) return;
			setDrafts((current) => ({ ...current, [field]: value }));
			setProblem(undefined);
		},
		validateEntry,
		/** Says that the entered time is too long to count down. It can still be logged. */
		refuseTimer: () => setProblem("timer"),
		toggleLogged,
		editSet,
		/**
		 * Saves what an uncontrolled field holds, or puts its saved value back if that
		 * can't be saved. The field must be keyed on the saved value, so that its
		 * default is that value and a later save that changes it replaces the field.
		 */
		saveField: (input: HTMLInputElement, field: SetInputField) => {
			const submitted = input.value;
			const value = parseSetInput(submitted, field);
			if (value === undefined || isReadOnly()) {
				input.value = input.defaultValue;
				return;
			}
			editSet({ [field]: value }, () => {
				// Anything typed since is a newer edit with its own save.
				if (input.value === submitted) input.value = input.defaultValue;
			});
		},
		/** Rejects if the save fails, for the rest editor to show beside its draft. */
		saveRest: (restTime: number) => sendEdit({ restTime }),
		/**
		 * Reports a failure and resolves to `false`, for the type menu to show it too:
		 * dialogs such as set details cover the toast.
		 */
		changeType: async (type: SetType): Promise<boolean> => {
			try {
				await sendEdit({ type });
				return true;
			} catch (error) {
				reportFailure(TYPE_CHANGE_FAILURE, error);
				return false;
			}
		},
		/** False while a delete, restore or reorder is still moving sets. */
		canDelete: !positionsChanging,
		deleteSet,
	};
}
