import { useState } from "react";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { InlineFeedback } from "@/components/ui/inline-feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import "@/styles/globals.css";
import { expectContrast } from "./contrast";

function NameEditor() {
	const [error, setError] = useState<string>();
	return (
		<main className="min-h-dvh bg-background p-6">
			<Dialog>
				<DialogTrigger asChild>
					<Button variant="outline">Rename gym</Button>
				</DialogTrigger>
				<DialogContent className="p-4">
					<DialogHeader>
						<DialogTitle>Rename gym</DialogTitle>
						<DialogDescription>
							Choose a name you’ll recognize.
						</DialogDescription>
					</DialogHeader>
					<form
						className="space-y-4"
						onSubmit={(event) => {
							event.preventDefault();
							setError("Enter a gym name to save your changes.");
						}}
					>
						<div className="space-y-2">
							<Label htmlFor="specimen-gym-name">Gym name</Label>
							<Input
								id="specimen-gym-name"
								aria-invalid={Boolean(error)}
								aria-describedby={error ? "specimen-gym-error" : undefined}
							/>
							<InlineFeedback id="specimen-gym-error" message={error} error />
						</div>
						<DialogFooter>
							<DialogClose asChild>
								<Button type="button" variant="outline">
									Cancel
								</Button>
							</DialogClose>
							<Button type="submit">Save name</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</main>
	);
}

const matrix = [
	{ palette: "light", viewport: "desktop", width: 1280, height: 800 },
	{ palette: "dark", viewport: "desktop", width: 1280, height: 800 },
	{ palette: "light", viewport: "phone", width: 390, height: 844 },
	{ palette: "dark", viewport: "phone", width: 390, height: 844 },
] as const;

test.for(matrix)(
	"shared controls: $palette $viewport",
	async ({ palette, viewport, width, height }) => {
		const root = document.documentElement;
		const originalClass = root.className;
		root.classList.remove("light", "dark");
		root.classList.add(palette);
		await page.viewport(width, height);
		try {
			const screen = await render(<NameEditor />);
			await document.fonts.ready;
			await userEvent.tab();
			await expect
				.element(screen.getByRole("button", { name: "Rename gym" }))
				.toHaveFocus();
			await userEvent.keyboard("{Enter}");
			const dialog = screen.getByRole("dialog", { name: "Rename gym" });
			const field = dialog.getByRole("textbox", { name: "Gym name" });
			await expect.element(field).toHaveFocus();
			await userEvent.tab();
			await userEvent.tab();
			const save = dialog.getByRole("button", { name: "Save name" });
			await expect.element(save).toHaveFocus();
			await userEvent.keyboard("{Enter}");
			await expect
				.element(field)
				.toHaveAccessibleDescription("Enter a gym name to save your changes.");
			await expect.element(save).toHaveFocus();
			const style = getComputedStyle(save.element());
			const surface = getComputedStyle(dialog.element()).backgroundColor;
			expect(style.outlineWidth).toBe("2px");
			expect(style.outlineOffset).toBe("2px");
			expectContrast("Save focus outline", style.outlineColor, surface, 3);
			const message = dialog.getByRole("status").element();
			if (!message.parentElement)
				throw new Error("Missing inline feedback surface");
			expectContrast(
				"Inline error text",
				getComputedStyle(message).color,
				getComputedStyle(message.parentElement).backgroundColor,
				4.5,
			);
			expectContrast(
				"Invalid field boundary",
				getComputedStyle(field.element()).borderTopColor,
				surface,
				3,
			);
			if (viewport === "phone") {
				await expect
					.poll(() =>
						Math.round(dialog.element().getBoundingClientRect().bottom),
					)
					.toBe(height);
				await expect
					.element(document.body)
					.toMatchScreenshot(`rename-gym-sheet-inline-error-${palette}-390`);
			} else {
				await expect
					.element(dialog)
					.toMatchScreenshot(
						`rename-gym-dialog-focus-inline-error-${palette}-1280`,
					);
			}
		} finally {
			root.className = originalClass;
			await page.viewport(1280, 800);
		}
	},
);
