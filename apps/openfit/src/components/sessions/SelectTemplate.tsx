import { Check, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/Command";
import { Label } from "@/components/ui/Label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { useRoutineDaySearch } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import type { RoutineDay } from "@/lib/types";
import { cn } from "@/lib/utils";
export const SelectTemplate = ({
	value,
	onChange,
	disabled,
	label,
}: {
	value: RoutineDay | undefined;
	onChange: (newValue: RoutineDay | undefined) => void;
	disabled: boolean;
	label: string;
}): ReactNode => {
	const [open, setOpen] = useState(false);
	const [searchTerm, setSearchTerm] = useState("");
	const triggerId = useId();
	const listId = useId();
	const searchRef = useRef<HTMLInputElement>(null);
	const search = useRoutineDaySearch(searchTerm);
	const { data: options, isPending } = search;
	const searchRetry = useInlineRetry({
		failed: hasFailedWithoutData(search),
		ready: options !== undefined,
		isFetching: search.isFetching,
		refetch: search.refetch,
		focusRef: searchRef,
		resetKey: searchTerm,
	});
	const recovering = searchRetry.failed || searchRetry.retrying;
	let commandContent: ReactNode;
	if (recovering) {
		// The feedback below the list speaks for it
		commandContent = null;
	} else if (isPending) {
		// Pending also covers a search paused until there is a connection
		commandContent = <CommandEmpty>Loading...</CommandEmpty>;
	} else if (!options || options.length === 0) {
		commandContent = <CommandEmpty>No workouts found.</CommandEmpty>;
	} else {
		commandContent = (
			<CommandGroup>
				{options.map((option) => (
					<CommandItem
						key={option.id}
						value={option.description}
						onSelect={() => {
							onChange(option.id === value?.id ? undefined : option);
							setOpen(false);
						}}
					>
						<Check
							className={cn(
								"mr-2 h-4 w-4",
								value?.id === option.id ? "opacity-100" : "opacity-0",
							)}
						/>
						<div className="flex flex-col">
							<span>{option.description}</span>
							{option.routine?.name && (
								<span className="text-sm text-muted-foreground">
									{option.routine.name}
								</span>
							)}
						</div>
					</CommandItem>
				))}
			</CommandGroup>
		);
	}
	return (
		<div className="space-y-2">
			<Label htmlFor={triggerId}>{label}</Label>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						id={triggerId}
						type="button"
						variant="outline"
						role="combobox"
						aria-expanded={open}
						aria-controls={listId}
						className="w-full justify-between"
						disabled={disabled}
					>
						{value?.description ?? "Empty workout"}
						<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
					</Button>
				</PopoverTrigger>
				<PopoverContent
					className="w-full p-0"
					onWheel={(e) => e.stopPropagation()}
					onTouchMove={(e) => e.stopPropagation()}
				>
					<Command shouldFilter={false}>
						<CommandInput
							ref={searchRef}
							placeholder="Search workouts..."
							value={searchTerm}
							onValueChange={setSearchTerm}
						/>
						<CommandList id={listId}>{commandContent}</CommandList>
					</Command>
					{/* Outside Command, which would take Enter on Retry for itself */}
					<div className={cn(recovering && "p-2")}>
						<RetryFeedback
							state={searchRetry}
							errorText="Could not load workouts."
							loadingText="Loading workouts…"
							label="Retry loading workouts"
						/>
					</div>
				</PopoverContent>
			</Popover>
		</div>
	);
};
export default SelectTemplate;
