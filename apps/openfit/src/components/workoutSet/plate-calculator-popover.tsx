import { Calculator } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	BAR_WEIGHT_PRESETS,
	calculateBarbellPlates,
	DEFAULT_BAR_WEIGHT,
	type PlateCount,
	type PlateUnit,
} from "@/lib/plate-calculator";

const MAX_VISUAL_PLATES = 12;

function parseTargetWeight(value: string): number | null {
	const trimmed = value.trim();
	if (!trimmed) {
		return null;
	}
	const parsed = Number.parseFloat(trimmed);
	if (!Number.isFinite(parsed) || parsed < 0) {
		return null;
	}
	return parsed;
}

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

export const PlateCalculatorPopover = ({
	defaultUnit = "lbs",
	defaultTargetWeight,
}: {
	defaultUnit?: PlateUnit;
	defaultTargetWeight?: number;
}): ReactNode => {
	const [open, setOpen] = useState(false);
	const [unit, setUnit] = useState<PlateUnit>(defaultUnit);
	const [barWeight, setBarWeight] = useState<number>(
		DEFAULT_BAR_WEIGHT[defaultUnit],
	);
	const [isBarWeightCustomized, setIsBarWeightCustomized] = useState(false);
	const [targetWeightInput, setTargetWeightInput] = useState<string>(() =>
		defaultTargetWeight !== undefined
			? String(defaultTargetWeight)
			: defaultUnit === "kg"
				? "60"
				: "135",
	);

	const parsedTargetWeight = parseTargetWeight(targetWeightInput);

	const calculation = useMemo(() => {
		if (parsedTargetWeight === null) {
			return null;
		}
		return calculateBarbellPlates({
			targetWeight: parsedTargetWeight,
			barWeight,
			unit,
		});
	}, [parsedTargetWeight, barWeight, unit]);

	const expandedPlates = useMemo(() => {
		if (!calculation) {
			return [];
		}
		const plates: Array<{ id: string; weight: number }> = [];
		for (const entry of calculation.platesPerSide) {
			for (let count = 1; count <= entry.count; count += 1) {
				plates.push({
					id: `${entry.weight}-${count}`,
					weight: entry.weight,
				});
			}
		}
		return plates;
	}, [calculation]);

	const visiblePlates = expandedPlates.slice(0, MAX_VISUAL_PLATES);
	const hiddenPlateCount = Math.max(
		0,
		expandedPlates.length - MAX_VISUAL_PLATES,
	);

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

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					size="sm"
					aria-label="Plate calculator"
					className="h-9 gap-1.5 rounded-full px-3 text-xs font-medium"
				>
					<Calculator className="h-3.5 w-3.5 text-muted-foreground" />
					<span>Plates</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-80 p-4" align="end">
				<div className="space-y-3.5">
					<div className="flex items-center justify-between gap-2">
						<div>
							<h4 className="text-sm font-semibold leading-none">
								Plate Calculator
							</h4>
							<p className="mt-1 text-[11px] text-muted-foreground">
								Plates to load on each side
							</p>
						</div>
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
						<Label htmlFor="plate-calc-target-weight" className="text-xs">
							Target Weight ({unit})
						</Label>
						<Input
							id="plate-calc-target-weight"
							type="text"
							inputMode="decimal"
							aria-label="Target weight"
							placeholder={unit === "kg" ? "60" : "135"}
							value={targetWeightInput}
							onChange={(event) => setTargetWeightInput(event.target.value)}
							className="h-9 text-sm lining-nums tabular-nums"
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
									className="h-7 px-2 text-xs lining-nums tabular-nums"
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
							className="flex items-center h-18 px-1"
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
											className={`${style.heightClass} ${style.colorClass} min-w-5 px-0.5 rounded-xs flex items-center justify-center text-[9px] font-bold lining-nums tabular-nums shadow-xs`}
										>
											{plate.weight}
										</div>
									);
								})}
								{hiddenPlateCount > 0 && (
									<span className="ml-1 text-[10px] font-medium text-muted-foreground lining-nums tabular-nums">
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
								<p className="text-xs font-medium">
									Empty bar — no plates needed.
								</p>
								<p className="text-[11px] text-muted-foreground tabular-nums">
									Total: {calculation.achievableWeight} {unit}
								</p>
							</div>
						) : (
							<div className="space-y-1">
								<p className="text-xs font-medium lining-nums tabular-nums">
									{formatPlatesBreakdown(calculation.platesPerSide, unit)}
								</p>
								<p className="text-[11px] text-muted-foreground tabular-nums">
									{calculation.perSideWeight} {unit} per side ·{" "}
									{calculation.achievableWeight} {unit} total
								</p>
							</div>
						)}

						{calculation &&
							!calculation.belowBarWeight &&
							!calculation.isExact && (
								<p className="text-[11px] text-amber-600 dark:text-amber-400 lining-nums tabular-nums">
									Rounded to nearest loadable weight:{" "}
									{calculation.achievableWeight} {unit} ({calculation.remainder}{" "}
									{unit} under target).
								</p>
							)}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
};

export default PlateCalculatorPopover;
