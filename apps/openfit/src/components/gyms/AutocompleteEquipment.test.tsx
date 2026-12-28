import { useState } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AutocompleteEquipment } from "./AutocompleteEquipment";

const equipment = [
	{ id: "kettlebell", name: "Kettlebell" },
	{ id: "barbell", name: "Barbell" },
	{ id: "dumbbell", name: "Dumbbell" },
];

function Picker({
	options = equipment,
	disabled = false,
}: {
	options?: Array<{ id: string; name: string; retired?: boolean }>;
	disabled?: boolean;
}) {
	const [selected, setSelected] = useState<string[]>([]);
	return (
		<AutocompleteEquipment
			equipment={options}
			selectedIds={selected}
			onSelect={(id) => setSelected([...selected, id])}
			disabled={disabled}
		/>
	);
}

describe("AutocompleteEquipment", () => {
	it("only offers matching options and returns focus to search after picking one", async () => {
		const screen = await render(<Picker />);
		const input = screen.getByRole("textbox", { name: "Find equipment" });
		await input.fill("ke");
		await expect
			.element(screen.getByRole("button", { name: "Kettlebell" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Barbell" }))
			.not.toBeInTheDocument();
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("");
		await expect.element(input).toHaveFocus();
		await input.click();
		await expect
			.element(screen.getByRole("button", { name: "Kettlebell" }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Barbell" }))
			.toBeVisible();
	});

	it("distinguishes an empty catalog from a search without matches", async () => {
		const screen = await render(<Picker options={[]} />);
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("No equipment is available.");
		await screen.rerender(<Picker />);
		const input = screen.getByRole("textbox", { name: "Find equipment" });
		await input.fill("zzz");
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("No equipment matches your search.");
		await expect.element(input).toHaveFocus();
	});

	it("announces when all equipment has been added", async () => {
		const screen = await render(<Picker options={[equipment[0]]} />);
		const input = screen.getByRole("textbox", { name: "Find equipment" });
		await input.click();
		await screen.getByRole("button", { name: "Kettlebell" }).click();
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("All equipment added.");
		await expect.element(input).toHaveFocus();
	});

	it("disables selection when disabled", async () => {
		const screen = await render(<Picker disabled />);
		await expect
			.element(screen.getByRole("textbox", { name: "Find equipment" }))
			.toBeDisabled();
	});

	it("doesn't offer equipment the catalog has retired", async () => {
		const screen = await render(
			<Picker
				options={[
					{ id: "barbell", name: "Barbell" },
					{ id: "rope", name: "Rope", retired: true },
				]}
			/>,
		);
		await screen.getByRole("textbox", { name: "Find equipment" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Barbell" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Rope" }))
			.not.toBeInTheDocument();
	});
});
