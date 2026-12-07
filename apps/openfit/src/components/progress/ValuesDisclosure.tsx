import type { ReactNode } from "react";

export type ValuesRow = {
	key: string;
	/** Row heading, such as the date. */
	label: ReactNode;
	cells: ReactNode[];
};

/**
 * Native disclosure with a table of exact values, operable by keyboard and
 * touch without relying on hover.
 */
export function ValuesDisclosure({
	label,
	headings,
	rows,
}: {
	label: string;
	headings: string[];
	rows: ValuesRow[];
}): ReactNode {
	return (
		<details className="group mt-2">
			<summary className="tempo-focus flex min-h-11 cursor-pointer items-center rounded-control text-tempo-small font-bold text-primary">
				{label}
			</summary>
			<table
				aria-label={label}
				className="w-full border-collapse text-tempo-small tempo-numeric"
			>
				<thead>
					<tr>
						{headings.map((heading, index) => (
							<th
								key={heading}
								scope="col"
								className={`border-b border-border py-2 text-tempo-caption text-muted-foreground ${index === 0 ? "text-left" : "text-right"}`}
							>
								{heading}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.key}>
							<th
								scope="row"
								className="border-b border-border py-2 pr-2 text-left font-semibold"
							>
								{row.label}
							</th>
							{row.cells.map((cell, index) => (
								<td
									// biome-ignore lint/suspicious/noArrayIndexKey: cells follow the fixed headings
									key={index}
									className="border-b border-border py-2 text-right"
								>
									{cell}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</details>
	);
}
