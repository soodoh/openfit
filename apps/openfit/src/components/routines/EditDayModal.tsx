import { CalendarDays, Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { WeekdaySelector } from "@/components/routines/WeekdaySelector";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useCreateRoutineDay, useUpdateRoutineDay } from "@/hooks";
import type { RoutineDay } from "@/lib/types";
export const EditDayModal = ({
	open,
	onClose,
	routineId,
	routineDay,
	onSuccess,
}: {
	open: boolean;
	onClose: () => void;
	routineId: string;
	routineDay?: Pick<RoutineDay, "id" | "description" | "weekdays">;
	onSuccess?: (dayId: string) => void;
}): ReactNode => {
	const [selectedWeekdays, setWeekdays] = useState<number[]>(
		routineDay?.weekdays ?? [],
	);
	const [description, setDescription] = useState(routineDay?.description ?? "");
	const [isPending, setIsPending] = useState(false);
	const [error, setError] = useState<string>();
	// Reset form when modal opens/closes or routineDay changes
	useEffect(() => {
		if (open) {
			setWeekdays(routineDay?.weekdays ?? []);
			setDescription(routineDay?.description ?? "");
			setError(undefined);
		}
	}, [open, routineDay]);
	const createDayMutation = useCreateRoutineDay();
	const updateDayMutation = useUpdateRoutineDay();
	const dialogDescription = routineDay
		? "Update workout day details and schedule"
		: "Create a new workout day for this routine";
	const submitLabel = routineDay ? "Save Changes" : "Add Day";
	const onSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		setIsPending(true);
		setError(undefined);
		try {
			if (routineDay) {
				await updateDayMutation.mutateAsync({
					id: routineDay.id,
					description,
					weekdays: selectedWeekdays,
				});
				onSuccess?.(routineDay.id);
			} else {
				const result = (await createDayMutation.mutateAsync({
					routineId,
					description,
					weekdays: selectedWeekdays,
				})) as { id?: string } | undefined;
				if (result?.id) {
					onSuccess?.(result.id);
				}
			}
			onClose();
			setWeekdays([]);
			setDescription("");
		} catch {
			setError(
				`Couldn't ${routineDay ? "save" : "add"} this day. Your changes are kept; try again.`,
			);
		} finally {
			setIsPending(false);
		}
	};
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => {
				if (!isOpen) {
					onClose();
				}
			}}
		>
			<DialogContent
				dirty={
					isPending ||
					description !== (routineDay?.description ?? "") ||
					JSON.stringify(selectedWeekdays) !==
						JSON.stringify(routineDay?.weekdays ?? [])
				}
				className="sm:max-w-[480px] p-0"
			>
				<form onSubmit={onSubmit}>
					{/* Header with gradient */}
					<DialogHeader className="px-6 pt-6 pb-4 bg-linear-to-br from-accent/10 via-transparent to-primary/5">
						<div className="flex items-center gap-3">
							<div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
								<CalendarDays className="h-5 w-5 text-primary dark:text-foreground" />
							</div>
							<div>
								<DialogTitle className="text-xl">
									{routineDay ? "Edit Workout Day" : "Add Workout Day"}
								</DialogTitle>
								<DialogDescription className="text-sm">
									{dialogDescription}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					{/* Form Content */}
					<div className="px-6 py-5 space-y-5">
						<div className="space-y-2">
							<Label htmlFor="workoutDay-name" className="text-sm font-medium">
								Day Name
							</Label>
							<Input
								id="workoutDay-name"
								name="description"
								placeholder="e.g., Chest & Triceps, Leg Day, Pull Day"
								value={description}
								onChange={(event) => setDescription(event.target.value)}
								required
								className="h-11"
							/>
						</div>

						<div className="space-y-3">
							<Label className="text-sm font-medium">
								Schedule{" "}
								<span className="text-muted-foreground font-normal">
									(optional)
								</span>
							</Label>
							<p className="text-xs text-muted-foreground -mt-1">
								Select days of the week for this workout
							</p>

							<WeekdaySelector
								selectedWeekdays={selectedWeekdays}
								onChange={setWeekdays}
							/>
						</div>
					</div>

					{/* Outside the field stack, so the empty live region adds no space. */}
					<div className={error ? "px-6 pb-5" : undefined}>
						<InlineFeedback message={error} error />
					</div>

					{/* Footer */}
					<DialogFooter className="px-6 py-4 bg-muted/30 border-t border-border/50">
						<Button
							type="button"
							variant="ghost"
							onClick={onClose}
							className="mr-2"
						>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={isPending}
							className="min-w-[100px]"
						>
							{isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									Saving...
								</>
							) : (
								submitLabel
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
};
export default EditDayModal;
