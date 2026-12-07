import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";

type PaginationProps = {
	/** Names the navigation landmark, such as "Exercises pages". */
	label: string;
	currentPage: number;
	totalPages: number;
	startIndex: number;
	endIndex: number;
	totalItems: number;
	onPageChange: (page: number) => void;
};
export function Pagination({
	label,
	currentPage,
	totalPages,
	startIndex,
	endIndex,
	totalItems,
	onPageChange,
}: PaginationProps) {
	return (
		<nav
			aria-label={label}
			className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
		>
			<p
				aria-live="polite"
				className="tempo-numeric text-sm text-muted-foreground"
			>
				{totalItems === 0
					? "No results"
					: `Showing ${startIndex}–${endIndex} of ${totalItems}`}
			</p>
			<div className="ms-auto flex items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					onClick={() => onPageChange(currentPage - 1)}
					disabled={currentPage <= 1}
					aria-label="Previous page"
				>
					<ChevronLeft aria-hidden="true" />
					<span className="hidden sm:inline">Previous</span>
				</Button>
				{totalPages > 1 && (
					<Select
						value={String(currentPage)}
						onValueChange={(value) => onPageChange(Number(value))}
					>
						<SelectTrigger
							aria-label="Page"
							className="tempo-numeric h-9 w-auto gap-2"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{Array.from({ length: totalPages }, (_, index) => index + 1).map(
								(page) => (
									<SelectItem key={page} value={String(page)}>
										{`${page} of ${totalPages}`}
									</SelectItem>
								),
							)}
						</SelectContent>
					</Select>
				)}
				<Button
					variant="outline"
					size="sm"
					onClick={() => onPageChange(currentPage + 1)}
					disabled={currentPage >= totalPages}
					aria-label="Next page"
				>
					<span className="hidden sm:inline">Next</span>
					<ChevronRight aria-hidden="true" />
				</Button>
			</div>
		</nav>
	);
}
export default Pagination;
