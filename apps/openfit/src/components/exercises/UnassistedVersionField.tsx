import { Check, ChevronsUpDown } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Command,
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
import { useExerciseSearch } from "@/hooks";
import { useQueryRetry } from "@/hooks/use-inline-retry";
import type { ExerciseLink, ExerciseScope } from "@/lib/contracts/exercise";
import { cn } from "@/lib/utils";

const NONE = "__none__";

/** Chooses the unassisted version of an assisted exercise, for both exercise forms. */
export function UnassistedVersionField({
	value,
	onChange,
	scope,
	exerciseId,
}: {
	value: ExerciseLink | null;
	onChange: (value: ExerciseLink | null) => void;
	/** Of the exercise in the form. A shared one can link only to other shared ones. */
	scope: ExerciseScope;
	/** The exercise being edited, which can't be its own unassisted version. */
	exerciseId?: string;
}): ReactNode {
	const id = useId();
	const hintId = `${id}-hint`;
	const searchRef = useRef<HTMLInputElement>(null);
	const [open, setOpen] = useState(false);
	const [term, setTerm] = useState("");
	const query = term.trim();
	const search = useExerciseSearch(query, undefined, {
		enabled: open,
		unassistedVersionFor: scope,
		excludeExerciseId: exerciseId,
	});
	const retry = useQueryRetry(search, { focusRef: searchRef, resetKey: query });
	const options = retry.shown ? undefined : search.data;
	const status = options?.length === 0 ? "No exercises found" : undefined;
	const choose = (next: ExerciseLink | null) => {
		onChange(next);
		setOpen(false);
	};
	const check = (selected: boolean) => (
		<Check
			aria-hidden="true"
			className={cn(selected ? "opacity-100" : "opacity-0")}
		/>
	);

	return (
		<div className="space-y-2">
			<Label htmlFor={id}>Unassisted version</Label>
			<Popover
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
					if (next) setTerm("");
				}}
			>
				<PopoverTrigger asChild>
					<Button
						id={id}
						type="button"
						variant="outline"
						role="combobox"
						aria-describedby={hintId}
						className="h-11 w-full justify-between font-normal"
					>
						<span className="truncate">
							{value
								? `${value.name}${value.archived ? " (archived)" : ""}`
								: "None"}
						</span>
						<ChevronsUpDown aria-hidden="true" className="opacity-50" />
					</Button>
				</PopoverTrigger>
				<PopoverContent
					className="w-(--radix-popover-trigger-width) p-0"
					align="start"
				>
					<Command shouldFilter={false} label="Unassisted version">
						<CommandInput
							ref={searchRef}
							value={term}
							onValueChange={setTerm}
							placeholder="Search exercises..."
						/>
						<div
							className={cn(
								"px-3",
								(retry.shown || search.isPending || status) && "py-2",
							)}
						>
							<RetryFeedback
								state={retry}
								errorText="Could not load exercises."
								loadingText="Loading exercises…"
								label="Retry loading exercises"
								pending={search.isPending}
								message={status}
							/>
						</div>
						{/* The dialog behind would otherwise keep the list from scrolling */}
						<CommandList
							onWheel={(event) => event.stopPropagation()}
							onTouchMove={(event) => event.stopPropagation()}
						>
							<CommandGroup>
								{/* Not among search results, where Enter would choose it first */}
								{query ? null : (
									<CommandItem value={NONE} onSelect={() => choose(null)}>
										{check(value === null)}
										None
									</CommandItem>
								)}
								{options?.map(({ id: optionId, name }) => (
									<CommandItem
										key={optionId}
										value={optionId}
										onSelect={() =>
											choose({ id: optionId, name, archived: false })
										}
									>
										{check(value?.id === optionId)}
										{name}
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			<p id={hintId} className="text-sm text-muted-foreground">
				The exercise this one works towards. Each keeps its own history and
				records.
			</p>
		</div>
	);
}
