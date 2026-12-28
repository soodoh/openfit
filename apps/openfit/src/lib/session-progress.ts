import { setVolumeInUnit } from "@/lib/personal-records";
import type { WorkoutSession, WorkoutSetGroup } from "@/lib/types";
import { isMassUnit, type WeightUnitName } from "@/lib/units";

export type SessionProgress = {
	completedSets: number;
	totalSets: number;
	/** The first unlogged set in workout order; undefined when there is none. */
	nextSetId: string | undefined;
};

/** Exact volume, each unit summed on its own. A unit without volume is left out. */
export type VolumeByUnit = Partial<Record<WeightUnitName, number>>;

/** A workout's progress, taking its set groups in the order they are given. */
export function getSessionProgress(
	setGroups: readonly WorkoutSetGroup[],
): SessionProgress {
	const sets = setGroups.flatMap((group) => group.sets);
	return {
		completedSets: sets.filter((set) => set.completed).length,
		totalSets: sets.length,
		nextSetId: sets.find((set) => !set.completed)?.id,
	};
}

/**
 * Whether the session has no body weight although its volume needs one: it has
 * completed sets of a bodyweight or assisted exercise.
 */
export function isMissingBodyWeight({
	setGroups,
	bodyWeight,
}: Pick<WorkoutSession, "setGroups" | "bodyWeight">): boolean {
	return (
		bodyWeight === null &&
		setGroups.some((group) =>
			group.sets.some(
				(set) =>
					set.completed &&
					(set.exercise?.loadType === "bodyweight" ||
						set.exercise?.loadType === "assisted"),
			),
		)
	);
}

/**
 * The volume of a session's completed sets, warmups included. Each set counts
 * under its own unit, or under the body weight's when it is in "Body Weight".
 */
export function getSessionVolume({
	setGroups,
	bodyWeight,
	bodyWeightUnit,
}: Pick<
	WorkoutSession,
	"setGroups" | "bodyWeight" | "bodyWeightUnit"
>): VolumeByUnit {
	const volumeByUnit: VolumeByUnit = {};
	for (const set of setGroups.flatMap((group) => group.sets)) {
		const weightUnitName = set.weightUnit.name;
		const unit = isMassUnit(weightUnitName) ? weightUnitName : bodyWeightUnit;
		if (!set.completed || unit === null) {
			continue;
		}
		const volume = setVolumeInUnit(
			{
				reps: set.reps,
				weight: set.weight,
				weightUnitName,
				repetitionUnitName: set.repetitionUnit.name,
				loadType: set.exercise?.loadType ?? "external",
				bodyWeight,
				bodyWeightUnit,
			},
			unit,
		);
		if (volume > 0) {
			volumeByUnit[unit] = (volumeByUnit[unit] ?? 0) + volume;
		}
	}
	return volumeByUnit;
}
