import { useTheme } from "next-themes";
import { type SubmitEvent, useState } from "react";
import { type Theme, ThemeEnum } from "@/db/schema/user-data";
import { useUnits, useUpdateUserProfile, useUserProfile } from "@/hooks";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

export type ProfileSettings = {
	repetitionUnitId: string;
	weightUnitId: string;
	theme: Theme;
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
				}
			: undefined;
	const values = saved ? { ...saved, ...draft } : undefined;
	const dirty = Boolean(
		saved &&
			values &&
			(Object.keys(saved) as (keyof ProfileSettings)[]).some(
				(key) => values[key] !== saved[key],
			),
	);

	const change = <Key extends keyof ProfileSettings>(
		key: Key,
		value: ProfileSettings[Key],
	) => {
		setDraft((current) => ({ ...current, [key]: value }));
		setError(undefined);
	};

	const save = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!values || pending) return;
		if (!values.repetitionUnitId || !values.weightUnitId) {
			setError("Choose both default units.");
			return;
		}
		setPending(true);
		setError(undefined);
		try {
			await updateProfile.mutateAsync({
				defaultRepetitionUnitId: values.repetitionUnitId,
				defaultWeightUnitId: values.weightUnitId,
				theme: values.theme,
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
