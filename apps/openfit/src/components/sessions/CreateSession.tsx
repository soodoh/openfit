import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { EditSessionModal } from "@/components/sessions/EditSessionModal";
import { Button, type ButtonProps } from "@/components/ui/Button";
import type { WorkoutOrigin } from "@/lib/workout-origin";
export const CreateSessionButton = ({
	workoutOrigin,
	label = "New Session",
	variant,
	disabled,
}: {
	workoutOrigin?: WorkoutOrigin;
	label?: string;
	variant?: ButtonProps["variant"];
	disabled?: boolean;
}): ReactNode => {
	const [open, setOpen] = useState(false);
	return (
		<>
			<EditSessionModal
				open={open}
				onClose={() => setOpen(false)}
				workoutOrigin={workoutOrigin}
			/>

			<Button
				onClick={(event) => {
					// WebKit doesn't focus a clicked button; the dialog returns focus here.
					event.currentTarget.focus({ preventScroll: true });
					setOpen(true);
				}}
				variant={variant}
				disabled={disabled}
				className="gap-2 shadow-xs hover:shadow-md transition-shadow"
			>
				<Plus className="h-4 w-4" />
				{label}
			</Button>
		</>
	);
};

export default CreateSessionButton;
