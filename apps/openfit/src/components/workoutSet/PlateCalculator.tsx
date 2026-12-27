import { Calculator } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import {
	BAR_WEIGHT_PRESETS,
	calculateBarbellPlates,
	DEFAULT_BAR_WEIGHT,
	type PlateCount,
	type PlateUnit,
} from "@/lib/plate-calculator";
import { parseSetInput } from "@/lib/set-input";

const MAX_VISUAL_PLATES = 12;

function getPlateVisualStyle(
	weight: number,
	unit: PlateUnit,
): { heightClass: string; colorClass: string } {
	const heaviest = unit === "lbs" ? 45 : 25;
	const heavy = unit === "lbs" ? 35 : 20;
	const medium = unit === "lbs" ? 25 : 15;

	if (weight >= heaviest) {
		return { heightClass: "h-16", colorClass: "bg-red-600 text-white" };
	}
	if (weight >= heavy) {
		return { heightClass: "h-14", colorClass: "bg-blue-600 text-white" };
	}
	if (weight >= medium) {
		return { heightClass: "h-12", colorClass: "bg-amber-500 text-slate-950" };
	}
	if (weight >= 10) {
		return { heightClass: "h-10", colorClass: "bg-emerald-600 text-white" };
	}
	if (weight >= 5) {
		return { heightClass: "h-8", colorClass: "bg-slate-600 text-white" };
	}
	return { heightClass: "h-6", colorClass: "bg-zinc-400 text-zinc-950" };
}

function formatPlatesBreakdown(
	platesPerSide: PlateCount[],
	unit: PlateUnit,
): string {
	return `${platesPerSide.map((plate) => `${plate.count} × ${plate.weight} ${unit}`).join(", ")} per side`;
}

type PlateCalculatorProps = {
	defaultUnit?: PlateUnit;
	defaultTargetWeight?: number;
};

export function PlateCalculatorDialog(props: PlateCalculatorProps) {
	return <PlateCalculator {...props} dialog />;
}

export function PlateCalculatorPopover(props: PlateCalculatorProps) {
	return <PlateCalculator {...props} />;
}

function PlateCalculator({
	defaultUnit = "lbs",
	defaultTargetWeight,
	dialog = false,
}: PlateCalculatorProps & { dialog?: boolean }): ReactNode {
	const targetId = useId();
	const [open, setOpen] = useState(false);
	const [unit, setUnit] = useState<PlateUnit>(defaultUnit);
	const [barWeight, setBarWeight] = useState<number>(
		DEFAULT_BAR_WEIGHT[defaultUnit],
	);
	const [isBarWeightCustomized, setIsBarWeightCustomized] = useState(false);
	const [targetWeightInput, setTargetWeightInput] = useState("");

	const targetWeight = parseSetInput(targetWeightInput, "weight");

	const calculation =
		targetWeight === undefined
			? null
			: calculateBarbellPlates({
					targetWeight,
					barWeight,
					unit,
				});
	const visiblePlates: Array<{ id: string; weight: number }> = [];
	let totalPlates = 0;
	for (const entry of calculation?.platesPerSide ?? []) {
		totalPlates += entry.count;
		for (
			let count = 1;
			count <= entry.count && visiblePlates.length < MAX_VISUAL_PLATES;
			count++
		) {
			visiblePlates.push({
				id: `${entry.weight}-${count}`,
				weight: entry.weight,
			});
		}
	}
	const hiddenPlateCount = totalPlates - visiblePlates.length;

	const handleUnitChange = (nextUnit: PlateUnit) => {
		setUnit(nextUnit);
		if (
			!isBarWeightCustomized ||
			!BAR_WEIGHT_PRESETS[nextUnit].includes(barWeight)
		) {
			setBarWeight(DEFAULT_BAR_WEIGHT[nextUnit]);
			setIsBarWeightCustomized(false);
		}
	};

	const handleBarWeightSelect = (nextBarWeight: number) => {
		setBarWeight(nextBarWeight);
		setIsBarWeightCustomized(nextBarWeight !== DEFAULT_BAR_WEIGHT[unit]);
	};

	// The calculator stays mounted while its trigger is on screen, so the
	// defaults are read on every open rather than once.
	const handleOpenChange = (nextOpen: boolean) => {
		if (nextOpen) {
			handleUnitChange(defaultUnit);
			setTargetWeightInput(
				String(defaultTargetWeight ?? (defaultUnit === "kg" ? 60 : 135)),
			);
		}
		setOpen(nextOpen);
	};

	const trigger = (
		<Button
			type="button"
			variant="outline"
			size="sm"
			aria-label="Plate calculator"
			className="h-9 gap-1.5 rounded-full px-3 text-xs font-medium"
		>
			<Calculator className="h-3.5 w-3.5 text-muted-foreground" />
			<span>{dialog ? "Plate calculator" : "Plates"}</span>
		</Button>
	);
	const calculationFields = (
		<div className="space-y-3.5">
			<div className="flex items-center gap-2">
				<div className="inline-flex rounded-md border p-0.5 bg-muted/40">
					{(["lbs", "kg"] as const).map((unitOption) => (
						<Button
							key={unitOption}
							type="button"
							size="sm"
							variant={unit === unitOption ? "secondary" : "ghost"}
							aria-pressed={unit === unitOption}
							className="h-6 px-2 text-xs"
							onClick={() => handleUnitChange(unitOption)}
						>
							{unitOption}
						</Button>
					))}
				</div>
			</div>

			<div className="space-y-1.5">
				<Label htmlFor={targetId} className="text-xs">
					Target Weight ({unit})
				</Label>
				<Input
					id={targetId}
					type="text"
					inputMode="decimal"
					aria-label="Target weight"
					placeholder={unit === "kg" ? "60" : "135"}
					value={targetWeightInput}
					onChange={(event) => setTargetWeightInput(event.target.value)}
					className="h-9 text-sm tempo-numeric"
				/>
			</div>

			<div className="space-y-1.5">
				<span className="text-xs font-medium">Bar Weight</span>
				<div className="grid grid-cols-3 gap-1.5">
					{BAR_WEIGHT_PRESETS[unit].map((presetWeight) => (
						<Button
							key={presetWeight}
							type="button"
							size="sm"
							variant={barWeight === presetWeight ? "secondary" : "outline"}
							aria-pressed={barWeight === presetWeight}
							className="h-7 px-2 text-xs tempo-numeric"
							onClick={() => handleBarWeightSelect(presetWeight)}
						>
							{presetWeight} {unit}
						</Button>
					))}
				</div>
			</div>

			<div
				className="rounded-lg border bg-muted/30 p-3 space-y-2.5"
				data-testid="plate-calculator-result"
			>
				{/* Visual barbell sleeve diagram (one side) */}
				<div
					role="img"
					className="flex items-center h-18 overflow-hidden px-1"
					aria-label="Barbell sleeve diagram"
				>
					<div className="w-7 h-2 rounded-l-full bg-muted-foreground/45 shrink-0" />
					<div className="w-2 h-5 rounded-xs bg-muted-foreground/70 shrink-0" />
					<div className="flex items-center gap-0.5 px-0.5 min-w-0">
						{visiblePlates.map((plate) => {
							const style = getPlateVisualStyle(plate.weight, unit);
							return (
								<div
									key={plate.id}
									title={`${plate.weight} ${unit}`}
									className={`${style.heightClass} ${style.colorClass} min-w-5 px-0.5 rounded-xs flex items-center justify-center text-[9px] font-bold tempo-numeric shadow-xs`}
								>
									{plate.weight}
								</div>
							);
						})}
						{hiddenPlateCount > 0 && (
							<span className="ml-1 text-[10px] font-medium text-muted-foreground tempo-numeric">
								+{hiddenPlateCount}
							</span>
						)}
					</div>
					<div className="flex-1 min-w-3 h-2 rounded-r-full bg-muted-foreground/35" />
				</div>

				{calculation === null ? (
					<p className="text-xs text-muted-foreground">
						Enter a target weight to calculate plates.
					</p>
				) : calculation.belowBarWeight ? (
					<p className="text-xs text-amber-600 dark:text-amber-400">
						Target weight is below the {barWeight} {unit} bar weight.
					</p>
				) : calculation.platesPerSide.length === 0 ? (
					<div className="space-y-1">
						<p className="text-xs font-medium">Empty bar — no plates needed.</p>
						<p className="text-[11px] text-muted-foreground tabular-nums">
							Total: {calculation.achievableWeight} {unit}
						</p>
					</div>
				) : (
					<div className="space-y-1">
						<p className="text-xs font-medium tempo-numeric">
							{formatPlatesBreakdown(calculation.platesPerSide, unit)}
						</p>
						<p className="text-[11px] text-muted-foreground tabular-nums">
							{calculation.perSideWeight} {unit} per side ·{" "}
							{calculation.achievableWeight} {unit} total
						</p>
					</div>
				)}

				{calculation && !calculation.belowBarWeight && !calculation.isExact && (
					<p className="text-[11px] text-amber-600 dark:text-amber-400 tempo-numeric">
						Rounded to nearest loadable weight: {calculation.achievableWeight}{" "}
						{unit} ({calculation.remainder} {unit} under target).
					</p>
				)}
			</div>
		</div>
	);
	return dialog ? (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>Plate calculator</DialogTitle>
					<DialogDescription>
						Plates to load on each side. This won’t change any sets.
					</DialogDescription>
				</DialogHeader>
				{calculationFields}
			</DialogContent>
		</Dialog>
	) : (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<PopoverTrigger asChild>{trigger}</PopoverTrigger>
			<PopoverContent className="w-80 space-y-3 p-4" align="end">
				<div>
					<h4 className="text-sm font-semibold">Plate Calculator</h4>
					<p className="text-xs text-muted-foreground">
						Plates to load on each side
					</p>
				</div>
				{calculationFields}
			</PopoverContent>
		</Popover>
	);
}
