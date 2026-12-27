import { useTheme } from "next-themes";
import { type SubmitEvent, useState } from "react";
import { type Theme, ThemeEnum } from "@/db/schema/user-data";
import { useUnits, useUpdateUserProfile, useUserProfile } from "@/hooks";
import { hasFailedWithoutData } from "@/hooks/use-inline-retry";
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

	// The draft needs both requests, so one retry covers whichever is missing
	const queries = [profileQuery, unitsQuery];
	const missing = queries.filter((query) => query.data === undefined);
	const load = {
		failed: queries.some(hasFailedWithoutData),
		// Refetching what has already loaded must not hold up recovery
		isFetching: missing.some((query) => query.isFetching),
		refetch: async () => {
			const results = await Promise.all(
				missing.map((query) => query.refetch()),
			);
			return { isSuccess: results.every((result) => result.isSuccess) };
		},
	};

	return {
		values,
		units,
		dirty,
		pending,
		error,
		load,
		change,
		save,
	} as const;
}

export default useProfileSettingsForm;
