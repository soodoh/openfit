import { useState } from "react";
import type { Mock } from "vitest";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import type { SetGroupWithRelations, Units } from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

/** Mutations a routine day test mocks at the `@/hooks` boundary. */
export type RoutineDayMutations = {
	reorderGroups: Mock;
	reorderSets: Mock;
	deleteGroup: Mock;
};

const units: Units = {
	repetitionUnits: [{ id: "reps", name: REPETITION_UNIT.repetitions }],
	weightUnits: [{ id: WEIGHT_UNIT.lb, name: WEIGHT_UNIT.lb }],
};

const group = (
	id: string,
	name: string,
	weights: number[],
): SetGroupWithRelations =>
	({
		id,
		userId: "user",
		routineDayId: "lower",
		sessionId: null,
		type: "NORMAL",
		order: 0,
		comment: null,
		sets: weights.map((weight, order) => ({
			id: `${id}-${order + 1}`,
			userId: "user",
			setGroupId: id,
			exerciseId: `${id}-exercise`,
			type: SetType.NORMAL,
			order,
			reps: 5,
			repetitionUnitId: "reps",
			weight,
			weightUnitId: WEIGHT_UNIT.lb,
			restTime: 0,
			rpe: null,
			completed: false,
			exercise: { id: `${id}-exercise`, name, imageUrl: null },
			repetitionUnit: units.repetitionUnits[0],
			weightUnit: units.weightUnits[0],
		})),
	}) as SetGroupWithRelations;

/** Applies each reorder or deletion the way a refreshed routine day would. */
export function RoutineDayHarness({ hooks }: { hooks: RoutineDayMutations }) {
	const [groups, setGroups] = useState([
		group("squat", "Barbell back squat", [185, 205, 225]),
		group("rdl", "Romanian deadlift", [135, 155]),
		group("lunge", "Walking lunge", [40]),
	]);
	hooks.reorderGroups.mockImplementation(
		async ({ setGroupIds }: { setGroupIds: string[] }) => {
			setGroups((current) =>
				setGroupIds.flatMap((id) => current.filter((item) => item.id === id)),
			);
		},
	);
	hooks.reorderSets.mockImplementation(
		async ({
			setGroupId,
			setIds,
		}: {
			setGroupId: string;
			setIds: string[];
		}) => {
			setGroups((current) =>
				current.map((item) =>
					item.id === setGroupId
						? {
								...item,
								sets: setIds.flatMap((id) =>
									item.sets.filter((set) => set.id === id),
								),
							}
						: item,
				),
			);
		},
	);
	hooks.deleteGroup.mockImplementation(async (id: string) => {
		setGroups((current) => current.filter((item) => item.id !== id));
	});
	return (
		<WorkoutList
			view={ListView.EditTemplate}
			sessionOrDayId="lower"
			setGroups={groups}
			units={units}
		/>
	);
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Presses a grip and moves the mouse in steps, as dnd-kit expects of a real drag. */
export async function drag(from: Element, to: Element) {
	// dnd-kit cancels a drag on window resize, and the browser fires the resize from
	// `page.viewport()` at the next frame, before its animation-frame callbacks. Let
	// that frame pass so a pending resize can't land mid-drag.
	await frame();
	const start = from.getBoundingClientRect();
	const end = to.getBoundingClientRect();
	const x = start.x + start.width / 2;
	const fromY = start.y + start.height / 2;
	const toY = end.y + end.height / 2;
	const mouse = (type: string, y: number) =>
		new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
	from.dispatchEvent(mouse("mousedown", fromY));
	for (let step = 1; step <= 10; step += 1) {
		document.dispatchEvent(
			mouse("mousemove", fromY + ((toY - fromY) * step) / 10),
		);
		await frame();
	}
	document.dispatchEvent(mouse("mouseup", toY));
	await frame();
}
