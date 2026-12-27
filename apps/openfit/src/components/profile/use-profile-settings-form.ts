import { useTheme } from "next-themes";
import { type SubmitEvent, useState } from "react";
import { type Theme, ThemeEnum } from "@/db/schema/user-data";
import { useUnits, useUpdateUserProfile, useUserProfile } from "@/hooks";
import { parseBodyWeight } from "@/lib/body-weight";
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

	const saved: ProfileSettings | undefined =
		profile && units
			? {
					repetitionUnitId:
						profile.defaultRepetitionUnitId ??
						units.repetitionUnits.find(
							(unit) => unit.name === REPETITION_UNIT.repetitions,
						)?.id ??
						units.repetitionUnits[0]?.id ??
						"",
					weightUnitId:
						profile.defaultWeightUnitId ??
						units.weightUnits.find((unit) => unit.name === WEIGHT_UNIT.lb)
							?.id ??
						units.weightUnits[0]?.id ??
						"",
					theme: isTheme(profile.theme) ? profile.theme : ThemeEnum.system,
					bodyWeight: profile.bodyWeight?.toString() ?? "",
					bodyWeightUnit:
						profile.bodyWeightUnit ??
						preselectedUnit(profile.defaultWeightUnitId),
				}
			: undefined;
	const values = saved
		? {
				...saved,
				// Without a saved body weight, the unit follows the default being chosen
				...(profile?.bodyWeight === null &&
					draft.weightUnitId !== undefined && {
						bodyWeightUnit: preselectedUnit(draft.weightUnitId),
					}),
				...draft,
			}
		: undefined;
	// A blank body weight has no unit to save
	const bodyWeightDirty = Boolean(
		saved &&
			values &&
			(values.bodyWeight !== saved.bodyWeight ||
				(values.bodyWeight !== "" &&
					values.bodyWeightUnit !== saved.bodyWeightUnit)),
	);
	const dirty = Boolean(
		bodyWeightDirty ||
			(saved &&
				values &&
				(["repetitionUnitId", "weightUnitId", "theme"] as const).some(
					(key) => values[key] !== saved[key],
				)),
	);

	const change = <Key extends keyof ProfileSettings>(
		key: Key,
		value: ProfileSettings[Key],
	) => {
		setDraft((current) => ({
			...current,
			// A typed weight keeps the unit it was typed in
			...(key === "bodyWeight" && {
				bodyWeightUnit: current.bodyWeightUnit ?? values?.bodyWeightUnit,
			}),
			[key]: value,
		}));
		setError(undefined);
		if (key === "bodyWeight") setBodyWeightError(undefined);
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
		let bodyWeightChange:
			| { bodyWeight: number | null; bodyWeightUnit: WeightUnitName | null }
			| undefined;
		if (bodyWeightDirty) {
			const bodyWeight = parseBodyWeight(values.bodyWeight);
			if (bodyWeight === undefined) {
				setBodyWeightError("Enter a body weight above 0, or leave it blank.");
				onInvalidBodyWeight();
				return;
			}
			bodyWeightChange = {
				bodyWeight,
				bodyWeightUnit: bodyWeight === null ? null : values.bodyWeightUnit,
			};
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
		units,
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
