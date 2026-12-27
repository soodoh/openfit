import { Check, ChevronDown, Dumbbell } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandItem,
	CommandList,
} from "@/components/ui/Command";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@/components/ui/Popover";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { useExerciseSearch } from "@/hooks";
import { useDefaultGym } from "@/hooks/use-default-gym";
import { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";
import { useGymList } from "@/hooks/use-gym-list";
import { useInlineRetry } from "@/hooks/use-inline-retry";
import { tabbable } from "@/lib/tabbable";
import type { ExerciseSummary } from "@/lib/types";
import { useExerciseLookups } from "@/lib/use-exercise-lookups";
import { cn } from "@/lib/utils";
import { ExerciseImage } from "./ExerciseImage";
import { GymEquipmentFeedback, GymListFeedback } from "./GymEquipmentFeedback";

function handleAutocompleteKeyDown(args: {
	event: React.KeyboardEvent<HTMLInputElement>;
	value: ExerciseSummary | undefined;
	highlighted: ExerciseSummary | undefined;
	open: boolean;
	onChange: (exercise: ExerciseSummary | undefined) => void;
	onSelect: (exercise: ExerciseSummary) => void;
	setSearchTerm: (term: string) => void;
	setOpen: (open: boolean) => void;
}): void {
	const {
		event,
		value,
		highlighted,
		open,
		onChange,
		onSelect,
		setSearchTerm,
		setOpen,
	} = args;
	if (value) {
		if (event.key === "Backspace" || event.key === "Delete") {
			event.preventDefault();
			onChange(undefined);
			setSearchTerm("");
			return;
		}
		if (event.key.length === 1) {
			event.preventDefault();
			onChange(undefined);
			setSearchTerm(event.key);
			setOpen(true);
			return;
		}
		if (event.key === "Escape") {
			setOpen(false);
			return;
		}
		return;
	}
	if (event.key === "Enter" && open && highlighted) {
		event.preventDefault();
		onSelect(highlighted);
	}
	if (event.key === "Escape") {
		setOpen(false);
	}
}
/**
 * Where Shift+Tab goes from a dialog's first control: round to its last. The
 * open list pauses the dialog's focus trap, which would otherwise do this.
 */
function dialogWrapTarget(control: HTMLElement): HTMLElement | undefined {
	const dialog = control.closest<HTMLElement>('[role="dialog"]');
	if (!dialog) return undefined;
	const controls = tabbable(dialog);
	return controls[0] === control ? controls.at(-1) : undefined;
}
/**
 * Rendered in cmdk's list or option. cmdk picks their ids, so the input's ARIA
 * reads them off the element, and it doesn't scroll to a highlight we control.
 */
function ReportOwnerId({
	role,
	onId,
	reveal = false,
}: {
	role: "listbox" | "option";
	onId: (id: string | undefined) => void;
	reveal?: boolean;
}): ReactNode {
	const ref = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		const owner = ref.current?.closest(`[role="${role}"]`);
		onId(owner?.id);
		if (reveal) owner?.scrollIntoView({ block: "nearest" });
		return () => onId(undefined);
	}, [role, onId, reveal]);
	return <span ref={ref} hidden />;
}

export const AutocompleteExercise = ({
	value,
	onChange,
}: {
	value: ExerciseSummary | undefined;
	onChange: (exercise: ExerciseSummary | undefined) => void;
}): ReactNode => {
	const [searchTerm, setSearchTerm] = useState("");
	const [open, setOpen] = useState(false);
	const [selectedGymId, setSelectedGymId] = useState<string>();
	const inputRef = useRef<HTMLInputElement>(null);
	const menuRef = useRef<HTMLButtonElement>(null);
	const { getMuscleGroupNames } = useExerciseLookups();
	const defaultGym = useDefaultGym(selectedGymId, inputRef);
	const { awaitingDefaultGym, gymId: effectiveGymId } = defaultGym;
	const equipmentFilter = useGymEquipmentFilter(
		effectiveGymId === "all" ? undefined : effectiveGymId,
		inputRef,
	);
	const gymList = useGymList({
		gymId: effectiveGymId,
		chosenGymId: selectedGymId,
		awaitingDefaultGym,
		focusRef: inputRef,
	});
	const userGyms = gymList.gyms;
	const awaitingFilter =
		awaitingDefaultGym || equipmentFilter.awaitingEquipment;
	// Search with gym equipment filter (always query, even without search term)
	const search = useExerciseSearch(
		searchTerm || "",
		equipmentFilter.equipmentIds,
		{ enabled: !awaitingFilter },
	);
	// Not `isError`: a refetch of a failed search resets it to pending, under the
	// previous term's results. Results that loaded outlive a failed refetch
	const searchRetry = useInlineRetry({
		failed:
			!awaitingFilter &&
			search.dataUpdatedAt === 0 &&
			search.errorUpdateCount > 0,
		ready: search.dataUpdatedAt > 0,
		isFetching: search.isFetching,
		refetch: search.refetch,
		focusRef: inputRef,
		resetKey: JSON.stringify([
			effectiveGymId,
			equipmentFilter.equipmentIds,
			searchTerm,
		]),
	});
	const recoveringSearch = searchRetry.failed || searchRetry.retrying;
	const showFeedback =
		awaitingFilter ||
		defaultGym.retrying ||
		equipmentFilter.retrying ||
		gymList.failed ||
		gymList.retrying ||
		recoveringSearch;
	// Nothing can be chosen until the gym, its equipment and the search have loaded
	const options = awaitingFilter || recoveringSearch ? undefined : search.data;
	// Enter chooses the highlighted result: the first, until the arrows or the
	// pointer move it. It returns there whenever the results listed change.
	const resultsKey = JSON.stringify([
		open,
		effectiveGymId,
		searchTerm,
		options?.map((option) => option.id),
	]);
	const [highlight, setHighlight] = useState<{
		id: string;
		byPointer: boolean;
	}>();
	const [highlightResultsKey, setHighlightResultsKey] = useState(resultsKey);
	if (highlightResultsKey !== resultsKey) {
		setHighlightResultsKey(resultsKey);
		setHighlight(undefined);
	}
	const highlighted =
		options?.find((option) => option.id === highlight?.id) ?? options?.[0];
	const [listId, setListId] = useState<string>();
	const [highlightedElementId, setHighlightedElementId] = useState<string>();
	const moveHighlight = (step: 1 | -1) => {
		if (!options || !highlighted) return;
		const next = options[options.indexOf(highlighted) + step];
		if (next) setHighlight({ id: next.id, byPointer: false });
	};
	const handleSelect = (exercise: ExerciseSummary) => {
		onChange(exercise);
		setSearchTerm("");
		setOpen(false);
	};
	// The popover is portalled away from the input, so Tab is routed by hand:
	// input, equipment menu, any retries showing, then whatever follows the input
	const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Tab" && !event.shiftKey && open && menuRef.current) {
			event.preventDefault();
			menuRef.current.focus();
			return;
		}
		// Ctrl and Cmd with Tab belong to the browser
		if (
			event.key === "Tab" &&
			event.shiftKey &&
			!event.ctrlKey &&
			!event.metaKey
		) {
			const target = dialogWrapTarget(event.currentTarget);
			if (target) {
				event.preventDefault();
				// The input's blur closes the list
				target.focus();
			}
			return;
		}
		const arrow = event.key === "ArrowDown" || event.key === "ArrowUp";
		const modified =
			event.shiftKey || event.altKey || event.ctrlKey || event.metaKey;
		// A modified arrow selects text, and an IME's arrows pick its candidates
		if (
			arrow &&
			!modified &&
			!event.nativeEvent.isComposing &&
			open &&
			!value
		) {
			// Or the caret would jump to an end of the search term
			event.preventDefault();
			moveHighlight(event.key === "ArrowDown" ? 1 : -1);
			return;
		}
		handleAutocompleteKeyDown({
			event,
			value,
			highlighted,
			open,
			onChange,
			onSelect: handleSelect,
			setSearchTerm,
			setOpen,
		});
	};
	const handlePopoverTab = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (event.key !== "Tab") return;
		// The popover would keep Tab cycling inside itself
		event.stopPropagation();
		// In the order they show
		const stops = [
			menuRef.current,
			gymList.retryRef.current,
			defaultGym.retryRef.current ?? equipmentFilter.retryRef.current,
			searchRetry.retryRef.current,
		].filter((stop) => stop !== null);
		const from = stops.indexOf(event.currentTarget);
		const next = stops[from + (event.shiftKey ? -1 : 1)];
		if (next) {
			event.preventDefault();
			next.focus();
			return;
		}
		// Shift+Tab stops at the input; Tab moves on to whatever follows it
		if (event.shiftKey) event.preventDefault();
		inputRef.current?.focus();
	};
	const handleGymChange = (gymId: string) => {
		setSelectedGymId(gymId);
	};
	return (
		<div className="w-full">
			<Popover open={open} onOpenChange={setOpen} modal={false}>
				<PopoverAnchor asChild>
					<Input
						ref={inputRef}
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={open}
						aria-controls={listId}
						aria-activedescendant={highlightedElementId}
						placeholder="Search exercises..."
						value={value?.name ?? searchTerm}
						onChange={(e) => {
							// If there's a selected value, keyDown handler takes care of clearing
							// This onChange is only for when there's no selected value
							if (!value) {
								setSearchTerm(e.target.value);
								if (!open && e.target.value) {
									setOpen(true);
								}
							}
						}}
						onFocus={() => !value && setOpen(true)}
						onBlur={(e) => {
							// Don't close if clicking inside popover
							if (
								!e.relatedTarget?.closest("[data-radix-popper-content-wrapper]")
							) {
								setOpen(false);
							}
						}}
						onKeyDown={handleKeyDown}
						className="flex-1"
					/>
				</PopoverAnchor>
				<PopoverContent
					className="w-(--radix-popover-trigger-width) p-0"
					align="start"
					onOpenAutoFocus={(e) => e.preventDefault()}
					// A click anywhere else outside closes the list. The input's blur
					// can't when a button in here has focus, such as the equipment menu's.
					onInteractOutside={(e) => {
						// Don't close if interacting with the input
						if (e.target === inputRef.current) {
							e.preventDefault();
						}
					}}
					// Closing removes a focused button in here, so focus the input first.
					// That reopens the list, and the dismissal that follows closes it.
					// Escape is heard document-wide: leave focus elsewhere where it is.
					onEscapeKeyDown={() => {
						if (
							document.activeElement?.closest(
								"[data-radix-popper-content-wrapper]",
							)
						) {
							inputRef.current?.focus();
						}
					}}
				>
					{/* Gym Filter Header */}
					<div className="flex items-center gap-1 px-3 py-2 border-b bg-muted/30">
						<span className="text-xs text-muted-foreground">
							Available equipment:
						</span>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<button
									ref={menuRef}
									type="button"
									onKeyDown={handlePopoverTab}
									className="tempo-focus flex items-center gap-1 px-1.5 py-0.5 text-xs font-medium rounded hover:bg-accent transition-colors"
								>
									<span>{gymList.label}</span>
									<ChevronDown className="h-3 w-3" />
								</button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-48">
								{userGyms && userGyms.length > 0 ? (
									<>
										{userGyms.map((gym) => (
											<DropdownMenuItem
												key={gym.id}
												onClick={() => handleGymChange(gym.id)}
												className="flex items-center justify-between cursor-pointer"
											>
												<span>{gym.name}</span>
												{effectiveGymId === gym.id && (
													<Check className="h-4 w-4 text-primary" />
												)}
											</DropdownMenuItem>
										))}
										<DropdownMenuSeparator />
									</>
								) : null}
								<DropdownMenuItem
									onClick={() => handleGymChange("all")}
									className="flex items-center justify-between cursor-pointer"
								>
									<span>All Equipment</span>
									{effectiveGymId === "all" && (
										<Check className="h-4 w-4 text-primary" />
									)}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					<div
						className={cn("flex flex-col gap-2 px-3", showFeedback && "py-2")}
					>
						<GymListFeedback
							list={gymList}
							popover={{ onKeyDown: handlePopoverTab }}
						/>
						<GymEquipmentFeedback
							filter={equipmentFilter}
							defaultGym={defaultGym}
							popover={{ onKeyDown: handlePopoverTab }}
						/>
						<RetryFeedback
							state={searchRetry}
							errorText="Could not load exercises."
							loadingText="Loading exercises…"
							label="Retry loading exercises"
							popover={{ onKeyDown: handlePopoverTab }}
						/>
					</div>

					<Command
						shouldFilter={false}
						value={highlighted?.id ?? ""}
						// The arrows are handled by the input, so this is the pointer
						onValueChange={(id) => setHighlight({ id, byPointer: true })}
					>
						<CommandList
							onWheel={(e) => e.stopPropagation()}
							onTouchMove={(e) => e.stopPropagation()}
						>
							<ReportOwnerId role="listbox" onId={setListId} />
							{!awaitingFilter && !recoveringSearch && (
								<CommandEmpty>
									{search.isPending
										? "Loading exercises..."
										: "No exercises found"}
								</CommandEmpty>
							)}
							<CommandGroup>
								{options?.map((option) => (
									<CommandItem
										key={option.id}
										value={option.id}
										onSelect={() => handleSelect(option)}
										className="flex items-center gap-3 p-3 cursor-pointer"
									>
										{option === highlighted && (
											<ReportOwnerId
												// Remounts, so scrolls again, for other results
												key={resultsKey}
												role="option"
												onId={setHighlightedElementId}
												// Scrolling under the pointer would move the row away
												reveal={!highlight?.byPointer}
											/>
										)}
										<div className="h-10 w-10 rounded-full overflow-hidden bg-muted flex items-center justify-center shrink-0">
											<ExerciseImage
												src={option.imageUrl}
												alt={`${option.name} thumbnail`}
												width={40}
												height={40}
												layout="fixed"
												className="object-cover"
												fallback={
													<Dumbbell className="h-4 w-4 text-muted-foreground" />
												}
											/>
										</div>
										<div className="flex flex-col">
											<span className="font-medium">{option.name}</span>
											{option.primaryMuscleIds.length > 0 && (
												<span className="text-sm text-muted-foreground">
													{getMuscleGroupNames(option.primaryMuscleIds).join(
														", ",
													)}
												</span>
											)}
										</div>
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</div>
	);
};
export default AutocompleteExercise;
