import { useTheme } from "next-themes";
import { type SubmitEvent, useState } from "react";
import { type Theme, ThemeEnum } from "@/db/schema/user-data";
import { useUnits, useUpdateUserProfile, useUserProfile } from "@/hooks";
import {
	type BodyWeight,
	type BodyWeightEntry,
	bodyWeightEntryChanged,
	INVALID_BODY_WEIGHT,
	readBodyWeightEntry,
} from "@/lib/body-weight";
import { offeredLookups } from "@/lib/lookups";
import { displayWeightUnit } from "@/lib/personal-records";
import { REPETITION_UNIT, WEIGHT_UNIT, type WeightUnitName } from "@/lib/units";

export type ProfileSettings = {
	repetitionUnitId: string;
	weightUnitId: string;
	theme: Theme;
	/** As typed; blank means unknown. */
	bodyWeight: string;
	bodyWeightUnit: WeightUnitName;
};

export function isTheme(value: string | undefined): value is Theme {
	return (
		value === ThemeEnum.light ||
		value === ThemeEnum.dark ||
		value === ThemeEnum.system
	);
}

/**
 * The Settings draft. It overlays the saved profile, so switching sections or a profile refresh
 * keeps unsaved choices. Appearance is applied only once the draft is saved.
 */
export function useProfileSettingsForm({ onSaved }: { onSaved: () => void }) {
	const { setTheme } = useTheme();
	const profileQuery = useUserProfile();
	const unitsQuery = useUnits();
	const { data: profile } = profileQuery;
	const { data: units } = unitsQuery;
	const updateProfile = useUpdateUserProfile();
	const [draft, setDraft] = useState<Partial<ProfileSettings>>({});
	// The unit a weight was typed in, kept while the field holds it
	const [typedInUnit, setTypedInUnit] = useState<WeightUnitName>();
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const [bodyWeightError, setBodyWeightError] = useState<string | undefined>(
		undefined,
	);

	/** The body weight unit to preselect while there is no saved body weight. */
	const preselectedUnit = (weightUnitId: string | null | undefined) =>
		displayWeightUnit(
			units?.weightUnits.find((unit) => unit.id === weightUnitId)?.name,
		);

	// A profile without a default unit never starts on a retired one.
	const repetitionFallbacks = offeredLookups(units?.repetitionUnits ?? []);
	const weightFallbacks = offeredLookups(units?.weightUnits ?? []);

	const saved: ProfileSettings | undefined =
		profile && units
			? {
					repetitionUnitId:
						profile.defaultRepetitionUnitId ??
						repetitionFallbacks.find(
							(unit) => unit.name === REPETITION_UNIT.repetitions,
						)?.id ??
						repetitionFallbacks[0]?.id ??
						"",
					weightUnitId:
						profile.defaultWeightUnitId ??
						weightFallbacks.find((unit) => unit.name === WEIGHT_UNIT.lb)?.id ??
						weightFallbacks[0]?.id ??
						"",
					theme: isTheme(profile.theme) ? profile.theme : ThemeEnum.system,
					bodyWeight: profile.bodyWeight?.toString() ?? "",
					bodyWeightUnit:
						profile.bodyWeightUnit ??
						preselectedUnit(profile.defaultWeightUnitId),
				}
			: undefined;
	const values =
		profile && saved
			? {
					...saved,
					// Until there's a saved or typed weight, follow the default being chosen
					bodyWeightUnit:
						typedInUnit ??
						profile.bodyWeightUnit ??
						preselectedUnit(draft.weightUnitId ?? profile.defaultWeightUnitId),
					...draft,
				}
			: undefined;
	const bodyWeightEntry: BodyWeightEntry | undefined = values && {
		value: values.bodyWeight,
		unit: values.bodyWeightUnit,
	};
	const bodyWeightDirty = Boolean(
		profile &&
			bodyWeightEntry &&
			bodyWeightEntryChanged(bodyWeightEntry, profile),
	);
	const dirty = Boolean(
		bodyWeightDirty ||
			(saved &&
				values &&
				(Object.keys(saved) as (keyof ProfileSettings)[]).some(
					(key) =>
						key !== "bodyWeight" &&
						key !== "bodyWeightUnit" &&
						values[key] !== saved[key],
				)),
	);

	const change = <Key extends keyof ProfileSettings>(
		key: Key,
		value: ProfileSettings[Key],
	) => {
		setDraft((current) => ({ ...current, [key]: value }));
		setError(undefined);
		if (key === "bodyWeight") {
			setTypedInUnit(value === "" ? undefined : values?.bodyWeightUnit);
			setBodyWeightError(undefined);
		}
	};

	const save = async (
		event: SubmitEvent<HTMLFormElement>,
		onInvalidBodyWeight: () => void,
	) => {
		event.preventDefault();
		if (!values || pending) return;
		if (!values.repetitionUnitId || !values.weightUnitId) {
			setError("Choose both default units.");
			return;
		}
		// Sent only when changed, so saving other settings can't overwrite it
		let bodyWeightChange: BodyWeight | undefined;
		if (bodyWeightEntry && bodyWeightDirty) {
			bodyWeightChange = readBodyWeightEntry(bodyWeightEntry);
			if (!bodyWeightChange) {
				setBodyWeightError(INVALID_BODY_WEIGHT);
				onInvalidBodyWeight();
				return;
			}
		}
		setPending(true);
		setError(undefined);
		try {
			await updateProfile.mutateAsync({
				defaultRepetitionUnitId: values.repetitionUnitId,
				defaultWeightUnitId: values.weightUnitId,
				theme: values.theme,
				...bodyWeightChange,
			});
			setTheme(values.theme);
			setDraft({});
			setTypedInUnit(undefined);
			onSaved();
		} catch {
			setError(
				"Couldn't save your settings. Your changes are kept; try again.",
			);
		} finally {
			setPending(false);
		}
	};

	return {
		values,
		/** The choices for the defaults; a retired one only where it already is one. */
		units: units && {
			repetitionUnits: offeredLookups(units.repetitionUnits, [
				saved?.repetitionUnitId,
				values?.repetitionUnitId,
			]),
			weightUnits: offeredLookups(units.weightUnits, [
				saved?.weightUnitId,
				values?.weightUnitId,
			]),
		},
		dirty,
		pending,
		error,
		bodyWeightError,
		/** What the draft needs, so one retry covers whichever failed. */
		queries: [profileQuery, unitsQuery],
		/** For a profile that loaded as null: there is no session, or no profile. */
		profileRetry: {
			// Waits for the units, so a retry that finds the profile can show the form
			failed: profile === null && units !== undefined,
			isFetching: profileQuery.isFetching,
			/** Succeeds only once there is a profile, so a null answer can be retried. */
			refetch: async () => {
				const { isSuccess, data } = await profileQuery.refetch();
				return { isSuccess: isSuccess && data !== null };
			},
		},
		change,
		save,
	} as const;
}

export default useProfileSettingsForm;
