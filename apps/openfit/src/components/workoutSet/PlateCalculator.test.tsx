import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	PlateCalculatorDialog,
	PlateCalculatorPopover,
} from "./PlateCalculator";

describe("Plate calculator", () => {
	it("keeps the calculator non-modal outside Active workout", async () => {
		const screen = await render(
			<>
				<button type="button">Outside action</button>
				<PlateCalculatorPopover />
			</>,
		);
		await screen.getByRole("button", { name: "Plate calculator" }).click();
		await expect
			.element(screen.getByRole("textbox", { name: "Target weight" }))
			.toBeVisible();
		await screen.getByRole("button", { name: "Outside action" }).click();
		await expect
			.element(screen.getByRole("textbox", { name: "Target weight" }))
			.not.toBeInTheDocument();
	});

	it("opens from the trigger button and displays plates per side for default lbs weight", async () => {
		const screen = await render(<PlateCalculatorDialog defaultUnit="lbs" />);

		await userEvent.click(
			screen.getByRole("button", { name: "Plate calculator" }),
		);

		await expect
			.element(screen.getByRole("dialog", { name: "Plate calculator" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Target weight" }))
			.toHaveAttribute("inputmode", "decimal");
		await expect
			.element(screen.getByText("1 × 45 lbs per side"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("45 lbs per side · 135 lbs total"))
			.toBeInTheDocument();

		await screen.getByRole("textbox", { name: "Target weight" }).fill("245");
		await expect
			.element(screen.getByText("2 × 45 lbs, 1 × 10 lbs per side"))
			.toBeInTheDocument();
	});

	it("switches default bar weight automatically when toggling units unless user customized bar weight", async () => {
		const screen = await render(<PlateCalculatorDialog defaultUnit="lbs" />);

		await userEvent.click(
			screen.getByRole("button", { name: "Plate calculator" }),
		);

		await expect
			.element(screen.getByRole("button", { name: "45 lbs" }))
			.toHaveAttribute("aria-pressed", "true");

		// Switch to kg without customizing bar weight -> updates to 20 kg
		await userEvent.click(screen.getByRole("button", { name: "kg" }));
		await expect
			.element(screen.getByRole("button", { name: "20 kg" }))
			.toHaveAttribute("aria-pressed", "true");

		// Customize bar weight to 15 kg
		await userEvent.click(screen.getByRole("button", { name: "15 kg" }));
		await expect
			.element(screen.getByRole("button", { name: "15 kg" }))
			.toHaveAttribute("aria-pressed", "true");

		// Switch back to lbs -> keeps customized bar weight 15 lbs
		await userEvent.click(screen.getByRole("button", { name: "lbs" }));
		await expect
			.element(screen.getByRole("button", { name: "15 lbs" }))
			.toHaveAttribute("aria-pressed", "true");

		// Reset to default 45 lbs -> resumes auto-switching
		await userEvent.click(screen.getByRole("button", { name: "45 lbs" }));
		await userEvent.click(screen.getByRole("button", { name: "kg" }));
		await expect
			.element(screen.getByRole("button", { name: "20 kg" }))
			.toHaveAttribute("aria-pressed", "true");
	});

	it("handles below-bar weight, empty bar, non-exact rounding, invalid input, and visual plate overflow", async () => {
		const screen = await render(
			<PlateCalculatorDialog defaultUnit="kg" defaultTargetWeight={100} />,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Plate calculator" }),
		);

		// 100 kg with 20 kg bar -> 1 × 25, 1 × 15
		await expect
			.element(screen.getByText("1 × 25 kg, 1 × 15 kg per side"))
			.toBeInTheDocument();

		const input = screen.getByRole("textbox", { name: "Target weight" });

		// Empty bar (20 kg)
		await input.fill("20");
		await expect
			.element(screen.getByText("Empty bar — no plates needed."))
			.toBeInTheDocument();

		// Below bar weight (10 kg)
		await input.fill("10");
		await expect
			.element(screen.getByText("Target weight is below the 20 kg bar weight."))
			.toBeInTheDocument();

		// Non-exact target (61 kg -> nearest loadable 60 kg, 1 kg under)
		await input.fill("61");
		await expect
			.element(screen.getByText("1 × 20 kg per side"))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByText(
					"Rounded to nearest loadable weight: 60 kg (1 kg under target).",
				),
			)
			.toBeInTheDocument();

		// Fractional plates (all size brackets: 25, 20, 15, 10, 5, 2.5, 1.25 -> 177.5 kg)
		await input.fill("177.5");
		await expect
			.element(screen.getByText("3 × 25 kg, 1 × 2.5 kg, 1 × 1.25 kg per side"))
			.toBeInTheDocument();

		// Exercise smaller plate height tiers (10, 5, 2.5, 1.25 -> 57.5 kg)
		await input.fill("57.5");
		await expect
			.element(screen.getByText("1 × 15 kg, 1 × 2.5 kg, 1 × 1.25 kg per side"))
			.toBeInTheDocument();

		// Exercise 10 kg and 5 kg tiers (50 kg -> 1 × 15; 45 kg -> 1 × 10, 1 × 2.5; 50? wait 20 + 2*(10+5) = 50 -> 1×15! Use 30 + 20? 20 + 2*10 = 40 -> 1×10; 20 + 2*5 = 30 -> 1×5)
		await input.fill("40");
		await expect
			.element(screen.getByText("1 × 10 kg per side"))
			.toBeInTheDocument();
		await input.fill("30");
		await expect
			.element(screen.getByText("1 × 5 kg per side"))
			.toBeInTheDocument();

		// Visual overflow badge when more than 12 plates per side
		await input.fill("700");
		await expect.element(screen.getByText("+2")).toBeInTheDocument();

		// Empty / invalid input
		await input.fill("");
		await expect
			.element(screen.getByText("Enter a target weight to calculate plates."))
			.toBeInTheDocument();
		await input.fill("-5");
		await expect
			.element(screen.getByText("Enter a target weight to calculate plates."))
			.toBeInTheDocument();
	});

	it("starts from the current target weight each time it opens", async () => {
		const screen = await render(
			<PlateCalculatorDialog defaultTargetWeight={60} />,
		);
		const trigger = screen.getByRole("button", { name: "Plate calculator" });
		const input = screen.getByRole("textbox", { name: "Target weight" });

		await trigger.click();
		await expect.element(input).toHaveValue("60");
		await input.fill("225");
		await userEvent.keyboard("{Escape}");
		await expect.element(input).not.toBeInTheDocument();

		await screen.rerender(<PlateCalculatorDialog defaultTargetWeight={100} />);
		await trigger.click();
		await expect.element(input).toHaveValue("100");
		await userEvent.keyboard("{Escape}");
		await expect.element(input).not.toBeInTheDocument();

		await screen.rerender(<PlateCalculatorDialog defaultTargetWeight={0} />);
		await trigger.click();
		await expect.element(input).toHaveValue("0");
	});

	it("starts from the current unit each time it opens", async () => {
		const screen = await render(<PlateCalculatorPopover defaultUnit="lbs" />);
		const trigger = screen.getByRole("button", { name: "Plate calculator" });
		const input = screen.getByRole("textbox", { name: "Target weight" });

		await trigger.click();
		await expect.element(input).toHaveValue("135");
		await userEvent.keyboard("{Escape}");
		await expect.element(input).not.toBeInTheDocument();

		await screen.rerender(<PlateCalculatorPopover defaultUnit="kg" />);
		await trigger.click();
		await expect.element(input).toHaveValue("60");
		await expect
			.element(screen.getByRole("button", { name: "kg" }))
			.toHaveAttribute("aria-pressed", "true");
		await expect
			.element(screen.getByRole("button", { name: "20 kg" }))
			.toHaveAttribute("aria-pressed", "true");

		// A chosen bar weight is kept on the next open.
		await screen.getByRole("button", { name: "15 kg" }).click();
		await userEvent.keyboard("{Escape}");
		await expect.element(input).not.toBeInTheDocument();
		await trigger.click();
		await expect
			.element(screen.getByRole("button", { name: "15 kg" }))
			.toHaveAttribute("aria-pressed", "true");
	});
});
