import { type ReactNode, type Ref, useId } from "react";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { BODY_WEIGHT_UNITS } from "@/lib/body-weight";
import { isMassUnit, type WeightUnitName } from "@/lib/units";

/**
 * A body weight and its lb or kg unit. The caller holds the entry as typed and
 * reads it with `readBodyWeightEntry`, passing `error` when it rejects one.
 */
export function BodyWeightField({
	value,
	unit,
	onValueChange,
	onUnitChange,
	hint,
	error,
	inputRef,
	disabled,
}: {
	value: string;
	unit: WeightUnitName;
	onValueChange: (value: string) => void;
	onUnitChange: (unit: WeightUnitName) => void;
	hint: string;
	error?: string;
	inputRef?: Ref<HTMLInputElement>;
	disabled?: boolean;
}): ReactNode {
	const id = useId();
	const hintId = `${id}-hint`;
	const errorId = `${id}-error`;
	return (
		<div className="space-y-2">
			<Label htmlFor={id}>Body weight</Label>
			<p id={hintId} className="text-xs text-muted-foreground">
				{hint}
			</p>
			<div className="flex gap-2">
				<Input
					ref={inputRef}
					id={id}
					type="text"
					inputMode="decimal"
					autoComplete="off"
					value={value}
					onChange={(event) => onValueChange(event.target.value)}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? `${hintId} ${errorId}` : hintId}
					disabled={disabled}
					className="h-11 min-w-0 flex-1"
				/>
				<Select
					value={unit}
					disabled={disabled}
					onValueChange={(next) => {
						if (isMassUnit(next)) onUnitChange(next);
					}}
				>
					<SelectTrigger aria-label="Body weight unit" className="h-11 w-24">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{BODY_WEIGHT_UNITS.map((option) => (
							<SelectItem key={option} value={option}>
								{option}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<InlineFeedback id={errorId} message={error} error />
		</div>
	);
}

export default BodyWeightField;
