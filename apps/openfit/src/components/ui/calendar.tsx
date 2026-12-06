import {
	ChevronDownIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
} from "lucide-react";
import * as React from "react";
import type {
	ChevronProps,
	DayButton,
	RootProps,
	WeekNumberProps,
} from "react-day-picker";
import { DayPicker } from "react-day-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function CalendarRoot({
	className: rootClassName,
	rootRef,
	...rootProps
}: RootProps): React.JSX.Element {
	return (
		<div
			data-slot="calendar"
			ref={rootRef}
			className={rootClassName}
			{...rootProps}
		/>
	);
}

function CalendarChevron({
	className: chevronClassName,
	orientation,
	...chevronProps
}: ChevronProps): React.JSX.Element {
	if (orientation === "left") {
		return (
			<ChevronLeftIcon
				className={cn("size-4", chevronClassName)}
				{...chevronProps}
			/>
		);
	}
	if (orientation === "right") {
		return (
			<ChevronRightIcon
				className={cn("size-4", chevronClassName)}
				{...chevronProps}
			/>
		);
	}
	return (
		<ChevronDownIcon
			className={cn("size-4", chevronClassName)}
			{...chevronProps}
		/>
	);
}

function CalendarWeekNumber({
	children,
	...weekNumberProps
}: WeekNumberProps): React.JSX.Element {
	return (
		<td {...weekNumberProps}>
			<div className="flex size-(--cell-size) items-center justify-center text-center">
				{children}
			</div>
		</td>
	);
}

function CalendarDayButton({
	className,
	day,
	modifiers,
	...props
}: React.ComponentProps<typeof DayButton>): React.JSX.Element {
	const ref = React.useRef<HTMLButtonElement>(null);
	React.useEffect(() => {
		if (modifiers.focused) {
			ref.current?.focus();
		}
	}, [modifiers.focused]);
	return (
		<Button
			ref={ref}
			variant="ghost"
			size="icon"
			data-tempo-cell=""
			data-day={day.date.toLocaleDateString()}
			data-today={modifiers.today}
			data-selected-single={
				modifiers.selected &&
				!modifiers.range_start &&
				!modifiers.range_end &&
				!modifiers.range_middle
			}
			data-range-start={modifiers.range_start}
			data-range-end={modifiers.range_end}
			data-range-middle={modifiers.range_middle}
			className={cn(
				"data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground data-[range-middle=true]:bg-accent data-[range-middle=true]:text-accent-foreground data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-ring/50 data-[today=true]:shadow-[inset_0_0_0_2px_var(--color-ring)] data-[today=true]:data-[selected-single=true]:shadow-[inset_0_0_0_2px_var(--color-primary-foreground)] flex aspect-square h-auto w-full min-w-0 flex-col gap-1 font-normal leading-none data-[range-end=true]:rounded-md data-[range-middle=true]:rounded-none data-[range-start=true]:rounded-md group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px]",
				className,
			)}
			{...props}
		/>
	);
}
function Calendar({
	className,
	classNames,
	showOutsideDays = true,
	captionLayout = "label",
	buttonVariant = "ghost",
	formatters,
	components,
	...props
}: React.ComponentProps<typeof DayPicker> & {
	buttonVariant?: React.ComponentProps<typeof Button>["variant"];
}): React.JSX.Element {
	return (
		<DayPicker
			showOutsideDays={showOutsideDays}
			className={cn(
				"bg-background group/calendar p-2 [--cell-size:min(44px,calc((100dvw-2rem)/7))] [--month-nav-size:44px]",
				className,
			)}
			captionLayout={captionLayout}
			formatters={{
				formatMonthDropdown: (date) =>
					date.toLocaleString("default", { month: "short" }),
				...formatters,
			}}
			classNames={{
				root: "w-fit",
				months: "relative flex flex-col gap-4 md:flex-row",
				month: "flex w-full flex-col gap-4",
				nav: "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
				button_previous: cn(
					buttonVariants({ variant: buttonVariant }),
					"size-(--month-nav-size) select-none p-0 aria-disabled:bg-muted aria-disabled:text-muted-foreground",
				),
				button_next: cn(
					buttonVariants({ variant: buttonVariant }),
					"size-(--month-nav-size) select-none p-0 aria-disabled:bg-muted aria-disabled:text-muted-foreground",
				),
				month_caption:
					"flex h-(--month-nav-size) w-full items-center justify-center px-(--month-nav-size)",
				dropdowns:
					"flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
				dropdown_root:
					"has-focus:border-ring border-input shadow-2xs has-focus:ring-ring/50 has-focus:ring-[3px] relative rounded-md border",
				dropdown: "bg-popover absolute inset-0 opacity-0",
				caption_label: cn(
					"select-none font-medium",
					captionLayout === "label"
						? "text-sm"
						: "[&>svg]:text-muted-foreground flex h-8 items-center gap-1 rounded-md pl-2 pr-1 text-sm [&>svg]:size-3.5",
				),
				table: "w-full border-collapse",
				weekdays: "flex",
				weekday:
					"text-muted-foreground flex-1 select-none rounded-md text-[0.8rem] font-normal",
				week: "mt-2 flex w-full",
				week_number_header: "w-(--cell-size) select-none",
				week_number: "text-muted-foreground select-none text-[0.8rem]",
				day: "group/day relative aspect-square w-(--cell-size) min-w-0 flex-1 select-none p-0 text-center",
				range_start: "bg-accent rounded-l-md",
				range_middle: "rounded-none",
				range_end: "bg-accent rounded-r-md",
				today: "font-semibold",
				outside: "text-muted-foreground aria-selected:text-muted-foreground",
				disabled: "text-muted-foreground",
				hidden: "invisible",
				...classNames,
			}}
			components={{
				Root: CalendarRoot,
				Chevron: CalendarChevron,
				DayButton: CalendarDayButton,
				WeekNumber: CalendarWeekNumber,
				...components,
			}}
			{...props}
		/>
	);
}

export { Calendar, CalendarDayButton };
