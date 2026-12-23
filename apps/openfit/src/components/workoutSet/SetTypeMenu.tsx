import { Flame } from "lucide-react";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useUpdateSet } from "@/hooks";
import { toast } from "@/lib/toast";
import type { SetWithRelations } from "@/lib/types";
import { SetType } from "@/lib/types";

// Keep labels centralized for future localization.
const setTypes: Record<
	SetType,
	{
		label: string;
	}
> = {
	[SetType.WARMUP]: {
		label: "Warmup",
	},
	[SetType.NORMAL]: {
		label: "Normal",
	},
	[SetType.DROPSET]: {
		label: "Dropset",
	},
	// Future option: replace this with RiR (reps in reserve).
	[SetType.FAILURE]: {
		label: "Failure",
	},
};
const setTypeIcons: Partial<Record<SetType, ReactNode>> = {
	[SetType.WARMUP]: (
		<Avatar className="bg-yellow-600 text-white w-8 h-8">
			<AvatarFallback>
				<Flame className="h-4 w-4" />
			</AvatarFallback>
		</Avatar>
	),
	[SetType.DROPSET]: (
		<Avatar className="w-8 h-8">
			<AvatarFallback>D</AvatarFallback>
		</Avatar>
	),
	[SetType.FAILURE]: (
		<Avatar className="bg-red-900 text-white w-8 h-8">
			<AvatarFallback>F</AvatarFallback>
		</Avatar>
	),
};

function isSetType(value: string): value is SetType {
	return value in setTypes;
}

export const SetTypeMenu = ({
	set,
	setNum,
}: {
	set: SetWithRelations;
	setNum: number;
}): ReactNode => {
	const [open, setOpen] = useState(false);
	const [error, setError] = useState<string>();
	const updateSetMutation = useUpdateSet();
	// The menu stays open while saving, so ignore a second pick until then.
	const saving = useRef(false);
	const changeOpen = (next: boolean) => {
		setOpen(next);
		if (!next) setError(undefined);
	};
	const chooseType = async (type: SetType) => {
		if (saving.current) return;
		saving.current = true;
		setError(undefined);
		try {
			await updateSetMutation.mutateAsync({ id: set.id, type });
			changeOpen(false);
		} catch (caught) {
			const title = "Couldn't change the set type";
			toast.error({
				title,
				description: caught instanceof Error ? caught.message : undefined,
			});
			// Dialogs such as set details cover the toast.
			setError(`${title}. Try again.`);
		} finally {
			saving.current = false;
		}
	};
	return (
		<div className="flex items-center">
			<DropdownMenu open={open} onOpenChange={changeOpen}>
				<DropdownMenuTrigger asChild>
					<Button variant="ghost" className="p-0 h-auto">
						{(isSetType(set.type) ? setTypeIcons[set.type] : undefined) ?? (
							<Avatar className="w-8 h-8">
								<AvatarFallback>{setNum}</AvatarFallback>
							</Avatar>
						)}
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent className="max-w-60">
					{Object.values(SetType).map((setType) => (
						<DropdownMenuItem
							key={`set-type-${set.id}-${setType}`}
							// Stay open until the change is saved.
							onSelect={(event) => event.preventDefault()}
							onClick={() => void chooseType(setType)}
						>
							{setTypes[setType].label}
						</DropdownMenuItem>
					))}
					<InlineFeedback message={error} error />
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
};
export default SetTypeMenu;
