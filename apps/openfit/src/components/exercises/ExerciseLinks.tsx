import { ChevronRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { ExerciseDetail, ExerciseLink } from "@/lib/contracts/exercise";

/** Leads from an assisted exercise to its unassisted version, or back to its assisted ones. */
export function ExerciseLinks({
	exercise: { unassistedVersion, assistedVersions },
	onFollow,
}: {
	exercise: Pick<ExerciseDetail, "unassistedVersion" | "assistedVersions">;
	onFollow: (link: ExerciseLink) => void;
}): ReactNode {
	const headingId = useId();
	const links = unassistedVersion ? [unassistedVersion] : assistedVersions;
	if (links.length === 0) return null;
	return (
		<section aria-labelledby={headingId} className="space-y-2">
			<h4 id={headingId} className="text-sm font-medium">
				{unassistedVersion ? "Unassisted version" : "Assisted versions"}
			</h4>
			<ul className="space-y-2">
				{links.map((link) => (
					<li key={link.id}>
						<Button
							type="button"
							variant="outline"
							onClick={() => onFollow(link)}
							className="h-auto min-h-11 w-full justify-start whitespace-normal text-start"
						>
							<span className="min-w-0 flex-1 wrap-anywhere">{link.name}</span>
							{link.archived ? (
								<Badge variant="secondary" className="text-xs">
									Archived
								</Badge>
							) : null}
							<ChevronRight aria-hidden="true" />
						</Button>
					</li>
				))}
			</ul>
		</section>
	);
}
