import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Label } from "@/components/ui/Label";
import { cn } from "@/lib/utils";
import { useReorderFocus } from "./use-reorder-focus";

/** A movement this far from the press is a drag, not a tap on the grip. */
const DRAG_DISTANCE = 6;

export const REORDER_ACTIVATION = { distance: DRAG_DISTANCE };

/**
 * An always-visible drag handle. Tapping or keyboard-activating it offers a one-item
 * position picker instead of a reorder mode; the item keeps its identity and the grip
 * keeps focus after the move.
 */
export function ReorderGrip({
	label,
	positions,
	index,
	onMove,
	listeners,
	setActivatorNodeRef,
	describedBy,
	className,
}: {
	/** The item, as in "Move {label}". */
	label: string;
	/** Every item in this list, in order. */
	positions: { id: string; label: string }[];
	index: number;
	onMove: (index: number) => void;
	listeners: DraggableSyntheticListeners;
	setActivatorNodeRef: (element: HTMLElement | null) => void;
	describedBy?: string;
	className?: string;
}): ReactNode {
	const [open, setOpen] = useState(false);
	const [choice, setChoice] = useState(String(index));
	const pending = useRef<number>(null);
	const grip = useRef<HTMLButtonElement>(null);
	const press = useRef<{ x: number; y: number }>(null);
	const keepFocus = useReorderFocus(index);
	const selectId = useId();
	const title = `Move ${label}`;
	// dnd-kit only cancels moves after the one that activates the drag. Despite touch-none,
	// Chromium reads an uncancelled move as a scroll, flings on release, and spends the
	// next tap on stopping that fling. So the activating move is claimed here, but not a
	// tap's drift: iOS sends no click once a move is cancelled. React's touch listeners are
	// passive, so these are native.
	useEffect(() => {
		const button = grip.current;
		if (!button) return;
		let origin: Touch | undefined;
		const start = (event: TouchEvent) => {
			origin = event.touches[0];
		};
		const claim = (event: TouchEvent) => {
			const finger = event.touches[0];
			if (!origin || !finger) return;
			const travel = Math.hypot(
				finger.clientX - origin.clientX,
				finger.clientY - origin.clientY,
			);
			if (travel > DRAG_DISTANCE) event.preventDefault();
		};
		button.addEventListener("touchstart", start, { passive: true });
		button.addEventListener("touchmove", claim, { passive: false });
		return () => {
			button.removeEventListener("touchstart", start);
			button.removeEventListener("touchmove", claim);
		};
	}, []);
	return (
		<>
			<Button
				ref={(node) => {
					grip.current = node;
					setActivatorNodeRef(node);
				}}
				type="button"
				variant="ghost"
				size="icon"
				aria-label={title}
				aria-describedby={describedBy}
				disabled={positions.length < 2}
				className={cn(
					"shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing",
					className,
				)}
				{...listeners}
				onPointerDown={(event) => {
					press.current = { x: event.clientX, y: event.clientY };
					listeners?.onPointerDown?.(event);
				}}
				onClick={(event) => {
					const start = press.current;
					press.current = null;
					// A pointer that traveled was a drag; its release isn't a tap.
					if (
						event.detail > 0 &&
						start &&
						Math.hypot(event.clientX - start.x, event.clientY - start.y) >
							DRAG_DISTANCE
					)
						return;
					setChoice(String(index));
					setOpen(true);
				}}
			>
				<GripVertical aria-hidden="true" />
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					className="sm:max-w-sm"
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						const target = pending.current;
						pending.current = null;
						const button = grip.current;
						if (!button) return;
						if (target === null || target === index) {
							button.focus({ preventScroll: true });
							return;
						}
						keepFocus(button);
						onMove(target);
					}}
				>
					<form
						className="grid gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							pending.current = Number(choice);
							setOpen(false);
						}}
					>
						<DialogHeader>
							<DialogTitle className="wrap-break-word">{title}</DialogTitle>
						</DialogHeader>
						<div className="grid gap-2">
							<Label htmlFor={selectId}>New position</Label>
							<select
								id={selectId}
								value={choice}
								onChange={(event) => setChoice(event.target.value)}
								className="tempo-focus tempo-touch-target h-10 w-full rounded-control border border-input bg-background px-3 text-base md:pointer-fine:text-sm"
							>
								{positions.map((position, optionIndex) => (
									<option key={position.id} value={optionIndex}>
										{`${optionIndex + 1} · ${position.label}${optionIndex === index ? " (current)" : ""}`}
									</option>
								))}
							</select>
						</div>
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								onClick={() => setOpen(false)}
							>
								Cancel
							</Button>
							<Button type="submit">Move</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</>
	);
}
