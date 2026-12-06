import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { EditSessionModal } from "@/components/sessions/EditSessionModal";
import { Button } from "@/components/ui/Button";
import type { WorkoutOrigin } from "@/lib/workout-origin";
export const CreateSessionButton = ({
	workoutOrigin,
}: {
	workoutOrigin?: WorkoutOrigin;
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
				onClick={() => setOpen(true)}
				className="gap-2 shadow-xs hover:shadow-md transition-shadow"
			>
				<Plus className="h-4 w-4" />
				New Session
			</Button>
		</>
	);
};

export default CreateSessionButton;
