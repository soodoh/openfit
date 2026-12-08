import { SlidersHorizontal, X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Label } from "@/components/ui/Label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import type { ExerciseLevel } from "@/db/schema/exercises";
import { formatDisplayName } from "./exercise-format";

export type FilterKey =
	| "gymId"
	| "equipmentId"
	| "primaryMuscleId"
	| "categoryId"
	| "level";
export type ExerciseFilterValues = Partial<Record<FilterKey, string>>;
type Option = { id: string; name: string };
export type ExerciseFilterOptions = {
	/** Only signed-in users with gyms get the personal gym filter. */
	gyms: Option[];
	defaultGymId?: string | null;
	equipment: Option[];
	muscles: Option[];
	categories: Option[];
};

const ALL = "__all__";
export const LEVEL_OPTIONS: Array<{ id: ExerciseLevel; name: string }> = [
	{ id: "beginner", name: "Beginner" },
	{ id: "intermediate", name: "Intermediate" },
	{ id: "expert", name: "Expert" },
];

type FilterField = {
	key: FilterKey;
	label: string;
	all: string;
	options: Option[];
};

function filterFields(options: ExerciseFilterOptions): FilterField[] {
	const fields: FilterField[] = [
		{
			key: "equipmentId",
			label: "Equipment",
			all: "All equipment",
			options: options.equipment,
		},
		{
			key: "primaryMuscleId",
			label: "Muscle",
			all: "All muscles",
			options: options.muscles,
		},
		{
			key: "categoryId",
			label: "Category",
			all: "All categories",
			options: options.categories,
		},
		{ key: "level", label: "Level", all: "All levels", options: LEVEL_OPTIONS },
	];
	if (options.gyms.length > 0) {
		fields.unshift({
			key: "gymId",
			label: "Gym",
			all: "All gyms",
			options: options.gyms.map((gym) => ({
				id: gym.id,
				name:
					gym.id === options.defaultGymId ? `${gym.name} (Default)` : gym.name,
			})),
		});
	}
	return fields;
}

export type AppliedFilter = { key: FilterKey; label: string; value: string };

/** The applied filters in field order, named for removal. */
export function appliedFilters(
	values: ExerciseFilterValues,
	options: ExerciseFilterOptions,
): AppliedFilter[] {
	return filterFields(options).flatMap(({ key, label, options: choices }) => {
		const id = values[key];
		const choice = choices.find((option) => option.id === id);
		return choice
			? [{ key, label, value: formatDisplayName(choice.name) }]
			: [];
	});
}

/** Labeled selects shared by the desktop rail and the phone sheet. */
export function FilterFields({
	values,
	options,
	onChange,
}: {
	values: ExerciseFilterValues;
	options: ExerciseFilterOptions;
	onChange: (key: FilterKey, value: string | undefined) => void;
}): ReactNode {
	const prefix = useId();
	return filterFields(options).map(({ key, label, all, options: choices }) => {
		const id = `${prefix}-${key}`;
		return (
			<div key={key} className="grid gap-1.5">
				<Label htmlFor={id} className="text-xs font-bold">
					{label}
				</Label>
				<Select
					value={values[key] ?? ALL}
					onValueChange={(value) =>
						onChange(key, value === ALL ? undefined : value)
					}
				>
					<SelectTrigger id={id}>
						<SelectValue placeholder={all} />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL}>{all}</SelectItem>
						{choices.map((choice) => (
							<SelectItem key={choice.id} value={choice.id}>
								{formatDisplayName(choice.name)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		);
	});
}

/** Removable chips for each applied filter, plus Clear all. Search is never touched. */
export function AppliedFilters({
	filters,
	onRemove,
	onClear,
}: {
	filters: AppliedFilter[];
	onRemove: (key: FilterKey, index: number) => void;
	onClear: () => void;
}): ReactNode {
	if (filters.length === 0) return null;
	return (
		<fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0">
			<legend className="sr-only">Applied filters</legend>
			{filters.map((filter, index) => (
				<Button
					key={filter.key}
					type="button"
					variant="outline"
					size="sm"
					data-applied-filter={filter.key}
					aria-label={`Remove ${filter.label} filter: ${filter.value}`}
					onClick={() => onRemove(filter.key, index)}
					className="rounded-full border-primary/40 bg-accent text-accent-foreground"
				>
					{filter.value}
					<X aria-hidden="true" />
				</Button>
			))}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				aria-label="Clear all filters"
				onClick={onClear}
			>
				Clear all
			</Button>
		</fieldset>
	);
}

/** The phone Filters button, labeled with the number of applied filters. */
export function FiltersButton({
	count,
	onOpen,
	className,
}: {
	count: number;
	onOpen: () => void;
	className?: string;
}): ReactNode {
	return (
		<Button
			type="button"
			variant="outline"
			aria-label={count ? `Filters, ${count} applied` : "Filters"}
			onClick={(event) => {
				event.currentTarget.focus({ preventScroll: true });
				onOpen();
			}}
			className={className}
		>
			<SlidersHorizontal aria-hidden="true" />
			Filters
			{count ? (
				<span className="tempo-numeric rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground">
					{count}
				</span>
			) : null}
		</Button>
	);
}

/** A short sheet with a filter draft: Apply filters commits it; Clear all only resets the draft. */
export function FilterSheet({
	open,
	values,
	options,
	onApply,
	onClose,
}: {
	open: boolean;
	values: ExerciseFilterValues;
	options: ExerciseFilterOptions;
	onApply: (values: ExerciseFilterValues) => void;
	onClose: () => void;
}): ReactNode {
	const [draft, setDraft] = useState(values);
	const [opened, setOpened] = useState(open);
	if (opened !== open) {
		setOpened(open);
		if (open) setDraft(values);
	}
	return (
		<Dialog open={open} onOpenChange={(next) => !next && onClose()}>
			<DialogContent scroll="body" className="sm:max-w-md">
				<DialogHeader className="shrink-0 border-b px-5 pt-5 pb-4">
					<DialogTitle className="text-xl font-bold">Filters</DialogTitle>
					<DialogDescription>
						Narrow the library. Your search is kept.
					</DialogDescription>
				</DialogHeader>
				<DialogBody asChild className="grid gap-4 px-5 py-4">
					<form
						id="exercise-filter-sheet"
						onSubmit={(event) => {
							event.preventDefault();
							onApply(draft);
						}}
					>
						<FilterFields
							values={draft}
							options={options}
							onChange={(key, value) =>
								setDraft((current) => ({ ...current, [key]: value }))
							}
						/>
					</form>
				</DialogBody>
				<DialogFooter className="justify-between border-t bg-muted/30 px-5 py-3">
					<Button type="button" variant="ghost" onClick={() => setDraft({})}>
						Clear all
					</Button>
					<Button type="submit" form="exercise-filter-sheet">
						Apply filters
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
