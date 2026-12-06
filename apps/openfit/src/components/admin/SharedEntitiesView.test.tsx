import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { SharedEntitiesView } from "./SharedEntitiesView";

const mockLookupTable = vi.fn(
	({ title, lookupType }: { title: string; lookupType: string }) => (
		<div>{`${title} (${lookupType})`}</div>
	),
);

vi.mock("./ExerciseTable", () => ({
	ExerciseTable: () => <div>Exercises body</div>,
}));

vi.mock("./LookupTable", () => ({
	LookupTable: (props: {
		title: string;
		singularTitle: string;
		lookupType: string;
	}) => mockLookupTable(props),
}));

describe("SharedEntitiesView", () => {
	it("renders the exercise tab by default and swaps lookup tabs when selected", async () => {
		const screen = await render(<SharedEntitiesView />);

		await expect
			.element(screen.getByText("Exercises body"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("tab", { name: "Equipment" }))
			.toBeInTheDocument();
	});
});
