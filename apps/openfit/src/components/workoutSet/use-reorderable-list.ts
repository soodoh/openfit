import {
	type DragEndEvent,
	type DragStartEvent,
	KeyboardSensor,
	MouseSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import { inOrderOf } from "@/lib/utils";
import { REORDER_ACTIVATION } from "./ReorderGrip";

/**
 * A list the lifter can put in another order. Dragging, the up and down buttons and
 * the position picker all move an item through here, one move at a time.
 */
export function useReorderableList<Item extends { id: string }>({
	items: savedItems,
	save,
	describePosition,
	failureTitle,
	dragByGrip,
}: {
	/** The items in their saved order. */
	items: Item[];
	/** Saves the new order. `items` must be in that order by the time it resolves. */
	save: (ids: string[]) => Promise<unknown>;
	/** Says where a moved item now is, counting positions from 1. */
	describePosition: (item: Item, position: number, total: number) => string;
	/** Titles the error toast when a move isn't saved. */
	failureTitle: string;
	/** Items drag by a `ReorderGrip`, whose tap or keypress opens a position picker. */
	dragByGrip: boolean;
}) {
	const [, startTransition] = useTransition();
	// Only the order is optimistic: other changes still show while it saves.
	const [items, showOrder] = useOptimistic<Item[], string[]>(
		savedItems,
		inOrderOf,
	);
	const ids = useMemo(() => items.map(({ id }) => id), [items]);
	const isSaving = useRef(false);
	const [draggingId, setDraggingId] = useState<string>();
	const [positionMessage, setPositionMessage] = useState<string>();

	const mouseSensor = useSensor(MouseSensor);
	const touchSensor = useSensor(TouchSensor);
	const keyboardSensor = useSensor(KeyboardSensor);
	const gripMouseSensor = useSensor(MouseSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const gripTouchSensor = useSensor(TouchSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const sensors = useSensors(
		...(dragByGrip
			? [gripMouseSensor, gripTouchSensor]
			: [mouseSensor, touchSensor, keyboardSensor]),
	);

	/** Moves an item to `newIndex`, unless that changes nothing or a move is saving. */
	const move = (id: string, newIndex: number) => {
		const oldIndex = ids.indexOf(id);
		if (
			isSaving.current ||
			oldIndex < 0 ||
			newIndex < 0 ||
			newIndex >= items.length ||
			oldIndex === newIndex
		)
			return;
		const newIds = arrayMove(ids, oldIndex, newIndex);
		isSaving.current = true;
		// A live region says nothing when its text stays the same, as it would when two
		// items in turn move to one position.
		setPositionMessage(undefined);
		startTransition(async () => {
			showOrder(newIds);
			try {
				await save(newIds);
				setPositionMessage(
					describePosition(items[oldIndex], newIndex + 1, items.length),
				);
			} catch (error) {
				toast.error({
					title: failureTitle,
					description: error instanceof Error ? error.message : undefined,
				});
			} finally {
				isSaving.current = false;
			}
		});
	};

	return {
		/** The items in the order to show. */
		items,
		ids,
		move,
		/** The item being dragged. */
		draggingId,
		/** Tells a screen reader where the last item to move went. */
		positionMessage,
		/** For the list's `DndContext`. */
		dragProps: {
			sensors,
			onDragStart: ({ active }: DragStartEvent) =>
				setDraggingId(String(active.id)),
			onDragCancel: () => setDraggingId(undefined),
			onDragEnd: ({ active, over }: DragEndEvent) => {
				setDraggingId(undefined);
				if (over) move(String(active.id), ids.indexOf(String(over.id)));
			},
		},
	};
}
