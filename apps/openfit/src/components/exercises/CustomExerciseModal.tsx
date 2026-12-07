import { type ReactNode, useCallback, useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { toast } from "@/lib/toast";
import { ExerciseForm } from "./ExerciseForm";

/** Create a custom exercise; editing happens inside the exercise's detail dialog. */
export function CustomExerciseModal({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}): ReactNode {
	const [dirty, setDirty] = useState(false);
	// Each opening starts from an empty draft.
	const [opened, setOpened] = useState({ open, count: 0 });
	if (opened.open !== open) {
		setOpened({ open, count: opened.count + (open ? 1 : 0) });
	}
	const handleDirty = useCallback((next: boolean) => setDirty(next), []);
	return (
		<Dialog open={open} onOpenChange={(next) => !next && onClose()}>
			<DialogContent
				mobile="tall"
				dirty={dirty}
				className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-[40rem]"
			>
				<DialogHeader className="shrink-0 border-b px-6 pt-5 pb-4">
					<p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
						Exercise library
					</p>
					<DialogTitle className="text-xl font-bold tracking-tight">
						New custom exercise
					</DialogTitle>
					<DialogDescription className="sr-only">
						Add a personal exercise to your library.
					</DialogDescription>
				</DialogHeader>
				<ExerciseForm
					key={opened.count}
					onCancel={onClose}
					onDirtyChange={handleDirty}
					onSaved={(saved) => {
						toast.success(`${saved.name} created`);
						onClose();
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}

export default CustomExerciseModal;
