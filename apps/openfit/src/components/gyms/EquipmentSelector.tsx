import { X } from "lucide-react";
import { useId, useMemo, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useEquipment } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { AutocompleteEquipment } from "./AutocompleteEquipment";

type EquipmentSelectorProps = {
	selectedIds: string[];
	onSelectionChange: (ids: string[]) => void;
	error?: string;
};
export function EquipmentSelector({
	selectedIds,
	onSelectionChange,
	error,
}: EquipmentSelectorProps) {
	const equipmentQuery = useEquipment();
	const { data: equipment, isFetching, isLoading, refetch } = equipmentQuery;
	const searchRef = useRef<HTMLInputElement>(null);
	const errorId = useId();
	const { retryRef, failed, retrying, retry } = useInlineRetry({
		failed: hasFailedWithoutData(equipmentQuery),
		ready: Boolean(equipment),
		isFetching,
		refetch,
		focusRef: searchRef,
	});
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
	return (
		<fieldset
			className="min-w-0 space-y-3"
			aria-describedby={error ? errorId : undefined}
		>
			<legend className="text-sm font-medium">Equipment</legend>
			<p className="text-xs text-muted-foreground">
				Select the equipment available at this gym
			</p>
			<InlineFeedback
				message={
					failed
						? "Could not load equipment."
						: retrying || isLoading
							? "Loading equipment…"
							: undefined
				}
				error={failed}
				action={
					(failed || retrying) && (
						<Button
							ref={retryRef}
							type="button"
							variant="outline"
							size="sm"
							className="mt-2"
							aria-disabled={isFetching || retrying}
							onClick={() => void retry()}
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
					errorId={error ? errorId : undefined}
				/>
			)}
			<InlineFeedback id={errorId} message={error} error />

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
		</fieldset>
	);
}

export default EquipmentSelector;
