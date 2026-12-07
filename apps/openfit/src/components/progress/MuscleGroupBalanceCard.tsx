import { type ReactNode, useId } from "react";
import { Card } from "@/components/ui/Card";
import type { MuscleGroupDistributionItem } from "@/lib/api-types";
import { cn } from "@/lib/utils";
import { ChartEmptyState } from "./ChartEmptyState";

function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

/**
 * Completed sets per primary muscle group, in the supplied order, on a shared
 * 0–100% scale. Counts and shares are always visible.
 */
export function MuscleGroupBalanceCard({
	muscleGroupDistribution,
	className,
}: {
	muscleGroupDistribution: MuscleGroupDistributionItem[];
	className?: string;
}): ReactNode {
	const headingId = useId();
	return (
		<Card
			role="region"
			aria-labelledby={headingId}
			className={cn("flex min-w-0 flex-col p-4", className)}
		>
			<div className="mb-3">
				<h3 id={headingId} className="text-tempo-body font-bold">
					Muscle group balance
				</h3>
				<p className="text-tempo-caption text-muted-foreground">
					Completed sets by primary muscle group · last 30 days
				</p>
			</div>
			{muscleGroupDistribution.length === 0 ? (
				<ChartEmptyState title="No completed sets in this period">
					Log sets in a workout to see their distribution.
				</ChartEmptyState>
			) : (
				<>
					<ul className="grid gap-3">
						{muscleGroupDistribution.map((item) => (
							<li key={item.muscleGroupId}>
								<p className="flex items-baseline justify-between gap-2 text-tempo-small">
									<span className="min-w-0 truncate font-semibold">
										{formatDisplayName(item.name)}
									</span>
									<span className="shrink-0 text-muted-foreground tempo-numeric">
										{`${item.sets} ${item.sets === 1 ? "set" : "sets"} · ${item.percentage}%`}
									</span>
								</p>
								<div
									data-share-track
									aria-hidden="true"
									className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
								>
									<div
										className="h-full rounded-full bg-primary"
										style={{
											width: `${Math.min(Math.max(item.percentage, 0), 100)}%`,
										}}
									/>
								</div>
							</li>
						))}
					</ul>
					<p
						aria-hidden="true"
						className="mt-2 flex justify-between text-tempo-caption text-quiet-foreground"
					>
						<span>0%</span>
						<span>100%</span>
					</p>
				</>
			)}
		</Card>
	);
}
