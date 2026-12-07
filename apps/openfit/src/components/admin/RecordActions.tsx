import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";

type RecordActionsProps = {
	/** The record's visible name or email. */
	name: string;
	/** Record-specific accessible name that starts with the visible text. */
	editLabel: string;
	editText?: "Edit" | "Edit role";
	onEdit: (trigger: HTMLElement) => void;
	/** Omit where the record can't be deleted. */
	onDelete?: (trigger: HTMLElement) => void;
};

/** Edit stays visible; Delete sits behind an always-visible More actions trigger. */
export function RecordActions({
	name,
	editLabel,
	editText = "Edit",
	onEdit,
	onDelete,
}: RecordActionsProps) {
	const moreRef = useRef<HTMLButtonElement>(null);
	return (
		<div className="flex items-center justify-end gap-1">
			<Button
				variant="ghost"
				size="sm"
				aria-label={editLabel}
				onClick={(event) => onEdit(event.currentTarget)}
			>
				<Pencil aria-hidden="true" />
				{editText}
			</Button>
			{onDelete && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							ref={moreRef}
							variant="ghost"
							size="sm"
							aria-label={`More actions for ${name}`}
							className="w-9 px-0"
						>
							<MoreHorizontal aria-hidden="true" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem
							className="text-destructive focus:text-destructive"
							onSelect={() => {
								if (moreRef.current) onDelete(moreRef.current);
							}}
						>
							<Trash2 aria-hidden="true" />
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
}

export default RecordActions;
