import { type RefObject, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { offeredLookups } from "@/lib/lookups";

type EquipmentOption = { id: string; name: string; retired?: boolean };

type AutocompleteEquipmentProps = {
	equipment: readonly EquipmentOption[];
	selectedIds: string[];
	onSelect: (equipmentId: string) => void;
	disabled?: boolean;
	searchRef?: RefObject<HTMLInputElement | null>;
	errorId?: string;
};

/** Actual buttons inside the form: no second overlay to fit above the keyboard. */
export function AutocompleteEquipment({
	equipment,
	selectedIds,
	onSelect,
	disabled = false,
	searchRef,
	errorId,
}: AutocompleteEquipmentProps) {
	const id = useId();
	const localRef = useRef<HTMLInputElement>(null);
	const inputRef = searchRef ?? localRef;
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const offered = offeredLookups(equipment);
	const available = offered.filter((item) => !selectedIds.includes(item.id));
	const matches = available
		.filter((item) =>
			item.name.toLowerCase().includes(search.trim().toLowerCase()),
		)
		.toSorted((a, b) => a.name.localeCompare(b.name));
	const message =
		offered.length === 0
			? "No equipment is available."
			: available.length === 0
				? "All equipment added."
				: open && matches.length === 0
					? "No equipment matches your search."
					: undefined;

	const select = (equipmentId: string) => {
		onSelect(equipmentId);
		setSearch("");
		inputRef.current?.focus();
		setOpen(false);
	};

	return (
		<div className="space-y-2">
			<Label htmlFor={id}>Find equipment</Label>
			<Input
				id={id}
				ref={inputRef}
				aria-invalid={errorId ? true : undefined}
				aria-describedby={errorId}
				placeholder="Search equipment…"
				autoComplete="off"
				value={search}
				disabled={disabled}
				onFocus={() => setOpen(true)}
				onClick={() => setOpen(true)}
				onChange={(event) => {
					setSearch(event.target.value);
					setOpen(true);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.key === "Enter") {
						event.preventDefault();
						if (open && matches[0]) select(matches[0].id);
					}
				}}
			/>
			<InlineFeedback message={message} />
			{!disabled && open && matches.length > 0 && (
				<ul
					aria-label="Available equipment"
					className="max-h-48 space-y-1 overflow-y-auto rounded-control border bg-muted p-2"
				>
					{matches.map((item) => (
						<li key={item.id}>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="w-full justify-start"
								onClick={() => select(item.id)}
							>
								{item.name}
							</Button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
