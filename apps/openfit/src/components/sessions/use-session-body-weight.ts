import { useCallback, useRef, useState } from "react";
import { useUserProfile } from "@/hooks";
import {
	type BodyWeight,
	type BodyWeightEntry,
	bodyWeightEntryChanged,
	INVALID_BODY_WEIGHT,
	NO_BODY_WEIGHT,
	readBodyWeightEntry,
} from "@/lib/body-weight";
import { displayWeightUnit } from "@/lib/personal-records";
import type { WeightUnitName } from "@/lib/units";

/**
 * The body weight in a form for a session. It starts as the session's
 * own, or as the profile's for a new session. Until the user changes it, it
 * follows what is saved and isn't sent: a session keeps its own, and the server
 * gives a new one the profile's.
 */
export function useSessionBodyWeight(
	/** Left out for a new session. */
	session: BodyWeight | undefined,
	{
		onChange,
		hint,
		ignoreProfileUnit = false,
	}: {
		/** Called when the user changes the entry, with whether it differs from what is saved. */
		onChange?: (changed: boolean) => void;
		/** Replaces the hint of a form with a session's details. */
		hint?: string;
		/** Preselects the default weight unit over the profile's body weight unit. */
		ignoreProfileUnit?: boolean;
	} = {},
) {
	// biome-ignore lint/plugin: without a profile a new session's hint says it hasn't loaded, and an existing session without one only preselects lb, which the field shows
	const { data: profile } = useUserProfile();
	// Unknown for a new session until the profile has loaded. Null means there is none.
	const saved = session ?? (profile === null ? NO_BODY_WEIGHT : profile);
	const [draft, setDraft] = useState<BodyWeightEntry>();
	// The unit chosen or typed in, kept while the entry is blank
	const [chosenUnit, setChosenUnit] = useState<WeightUnitName>();
	const [error, setError] = useState<string>();
	const inputRef = useRef<HTMLInputElement>(null);

	const entry: BodyWeightEntry = draft ?? {
		value: saved?.bodyWeight?.toString() ?? "",
		unit:
			saved?.bodyWeightUnit ??
			chosenUnit ??
			(ignoreProfileUnit ? undefined : profile?.bodyWeightUnit) ??
			displayWeightUnit(profile?.defaultWeightUnit?.name),
	};
	const isChanged = (next: BodyWeightEntry) =>
		bodyWeightEntryChanged(next, saved ?? NO_BODY_WEIGHT);
	const changed = isChanged(entry);

	const change = (next: BodyWeightEntry) => {
		const differs = isChanged(next);
		// An entry that matches what is saved keeps following it. So a blank one
		// can't clear a body weight that loads later, which the user never saw.
		setDraft(differs ? next : undefined);
		setChosenUnit(next.unit);
		setError(undefined);
		onChange?.(differs);
	};

	return {
		/** Props for `BodyWeightField`. */
		field: {
			...entry,
			onValueChange: (value: string) => change({ ...entry, value }),
			onUnitChange: (unit: WeightUnitName) => change({ ...entry, unit }),
			hint:
				hint ??
				(saved
					? "Optional. Changes here don't affect your profile."
					: "Your profile hasn't loaded. Leave this blank to use its body weight."),
			error,
			inputRef,
		},
		/** Whether the entry differs from what is saved. */
		changed,
		/**
		 * What to send, which is nothing unless it changed. `undefined` rejects the
		 * entry, and the field then says why.
		 */
		read: (): Partial<BodyWeight> | undefined => {
			if (!changed) return {};
			const bodyWeight = readBodyWeightEntry(entry);
			if (!bodyWeight) setError(INVALID_BODY_WEIGHT);
			return bodyWeight;
		},
		focus: () => inputRef.current?.focus(),
		/** Drops what the user entered. */
		reset: useCallback(() => {
			setDraft(undefined);
			setChosenUnit(undefined);
			setError(undefined);
		}, []),
	} as const;
}

export default useSessionBodyWeight;
