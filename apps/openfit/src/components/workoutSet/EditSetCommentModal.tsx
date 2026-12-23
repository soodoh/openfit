import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { useUpdateSetGroup } from "@/hooks";
import type { WorkoutSetGroup } from "@/lib/types";
export const EditSetCommentModal = ({
	open,
	onClose,
	setGroup,
}: {
	open: boolean;
	onClose: () => void;
	setGroup: WorkoutSetGroup;
}): ReactNode => {
	const [comment, setComment] = useState(setGroup.comment ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();
	const updateSetGroupMutation = useUpdateSetGroup();
	// Held while saving, so that a failure can't arrive after the dialog has gone.
	const cancel = () => {
		if (saving) return;
		setError(undefined);
		onClose();
	};
	const save = async () => {
		setSaving(true);
		setError(undefined);
		try {
			await updateSetGroupMutation.mutateAsync({
				id: setGroup.id,
				comment: comment || undefined,
			});
			onClose();
		} catch {
			setError("Couldn't save the comment. Your changes are kept; try again.");
		} finally {
			setSaving(false);
		}
	};
	return (
		<Dialog open={open} onOpenChange={cancel}>
			<DialogContent
				dirty={saving || comment !== (setGroup.comment ?? "")}
				className="sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle>Update Set Comment</DialogTitle>
				</DialogHeader>
				<div className="flex flex-col gap-2">
					<Label htmlFor="comment">Comment</Label>
					<Textarea
						id="comment"
						value={comment}
						onChange={(event) => setComment(event.target.value)}
						rows={4}
						placeholder="Add a comment..."
					/>
				</div>
				<InlineFeedback message={error} error />
				<DialogFooter>
					<Button variant="outline" onClick={cancel} disabled={saving}>
						Cancel
					</Button>
					<Button onClick={() => void save()} disabled={saving}>
						Update
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default EditSetCommentModal;
