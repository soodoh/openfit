import { setVolumeInUnit } from "@/lib/personal-records";
import type { WorkoutSet, WorkoutSetGroup } from "@/lib/types";
import { WEIGHT_UNIT, type WeightUnitName } from "@/lib/units";

export type SessionProgress = {
	completedSets: number;
	totalSets: number;
	/** The first unlogged set in workout order; undefined when there is none. */
	nextSetId: string | undefined;
	/**
	 * Exact volume of the completed sets, warmups included, each unit summed on
	 * its own. A unit without volume is left out.
	 */
	volumeByUnit: Partial<Record<WeightUnitName, number>>;
};

/** A workout's progress, taking its set groups in the order they are given. */
export function getSessionProgress(
	setGroups: readonly WorkoutSetGroup[],
): SessionProgress {
	const sets = setGroups.flatMap((group) => group.sets);
	const completed = sets.filter((set) => set.completed);
	const volumeByUnit: SessionProgress["volumeByUnit"] = {};
	for (const set of completed) {
		addVolume(volumeByUnit, set);
	}
	return {
		completedSets: completed.length,
		totalSets: sets.length,
		nextSetId: sets.find((set) => !set.completed)?.id,
		volumeByUnit,
	};
}

function addVolume(
	volumeByUnit: SessionProgress["volumeByUnit"],
	set: WorkoutSet,
): void {
	const unit = set.weightUnit.name;
	if (unit !== WEIGHT_UNIT.lb && unit !== WEIGHT_UNIT.kg) {
		return;
	}
	const volume = setVolumeInUnit(
		{
			reps: set.reps,
			weight: set.weight,
			weightUnitName: unit,
			repetitionUnitName: set.repetitionUnit.name,
			loadType: set.exercise?.loadType ?? "external",
		},
		unit,
	);
	if (volume > 0) {
		volumeByUnit[unit] = (volumeByUnit[unit] ?? 0) + volume;
	}
}
