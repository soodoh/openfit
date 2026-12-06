import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineFeedback } from "@/components/ui/inline-feedback";
import { useEquipment } from "@/hooks";
import { AutocompleteEquipment } from "./autocomplete-equipment";

type EquipmentSelectorProps = {
	selectedIds: string[];
	onSelectionChange: (ids: string[]) => void;
};
export function EquipmentSelector({
	selectedIds,
	onSelectionChange,
}: EquipmentSelectorProps) {
	const {
		data: equipment,
		isFetching,
		isLoading,
		isError,
		refetch,
	} = useEquipment();
	const searchRef = useRef<HTMLInputElement>(null);
	const retryRef = useRef<HTMLButtonElement>(null);
	const [retrying, setRetrying] = useState(false);
	useEffect(() => {
		if (retrying && equipment) {
			if (document.activeElement === retryRef.current)
				searchRef.current?.focus();
			setRetrying(false);
		}
	}, [equipment, retrying]);
	const retryEquipment = async () => {
		if (isFetching || retrying) return;
		setRetrying(true);
		const result = await refetch();
		if (!result.data) setRetrying(false);
	};
	// Get selected equipment details sorted alphabetically
	const selectedEquipment = useMemo(() => {
		if (!equipment) {
			return [];
		}
		return equipment
			.filter((e) => selectedIds.includes(e.id))
			.toSorted((a, b) => a.name.localeCompare(b.name));
	}, [equipment, selectedIds]);
	const handleSelect = (equipmentId: string) => {
		onSelectionChange([...selectedIds, equipmentId]);
	};
	const handleRemove = (equipmentId: string) => {
		onSelectionChange(selectedIds.filter((id) => id !== equipmentId));
	};
	const retry = isError && !equipment;
	return (
		<div className="space-y-3">
			<InlineFeedback
				message={
					retrying || isLoading
						? "Loading equipment…"
						: retry
							? "Could not load equipment."
							: undefined
				}
				error={retry && !retrying}
				action={
					(retry || retrying) && (
						<Button
							ref={retryRef}
							type="button"
							variant="outline"
							size="sm"
							className="mt-2"
							aria-disabled={isFetching || retrying}
							onClick={() => void retryEquipment()}
						>
							Retry loading equipment
						</Button>
					)
				}
			/>
			{equipment && (
				<AutocompleteEquipment
					equipment={equipment}
					selectedIds={selectedIds}
					onSelect={handleSelect}
					searchRef={searchRef}
				/>
			)}

			{/* Selected equipment list */}
			{selectedEquipment.length > 0 && (
				<div className="space-y-1 max-h-[250px] overflow-y-auto">
					{selectedEquipment.map((item) => (
						<div
							key={item.id}
							className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-muted/50 text-sm"
						>
							<span>{item.name}</span>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								className="h-6 w-6 text-muted-foreground hover:text-destructive"
								onClick={() => handleRemove(item.id)}
								aria-label={`Remove ${item.name}`}
							>
								<X className="h-4 w-4" />
							</Button>
						</div>
					))}
				</div>
			)}

			<p
				role="status"
				aria-atomic="true"
				className="text-xs text-muted-foreground"
			>
				{selectedIds.length} equipment selected
			</p>
		</div>
	);
}

export default EquipmentSelector;
