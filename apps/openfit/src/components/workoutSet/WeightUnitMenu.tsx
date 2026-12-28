import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { offeredLookups } from "@/lib/lookups";
import type { Units, WeightUnit } from "@/lib/types";
export const WeightUnitMenu = ({
	id,
	label,
	onChange,
	units,
	disabled,
}: {
	id: string;
	label: string;
	onChange: (weightUnit: WeightUnit) => void;
	units: Units;
	disabled: boolean;
}): ReactNode => {
	const [open, setOpen] = useState(false);
	// The set can be logged elsewhere while this is open.
	if (disabled && open) setOpen(false);
	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={disabled}
					className="px-2 text-xs text-muted-foreground hover:text-foreground shrink-0 underline decoration-dashed decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground/50 transition-colors"
				>
					{label}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent>
				{offeredLookups(units.weightUnits).map((unit) => (
					<DropdownMenuItem
						key={`weight-unit-${id}-${unit.id}`}
						onClick={() => {
							onChange(unit);
							setOpen(false);
						}}
					>
						{unit.name}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default WeightUnitMenu;
