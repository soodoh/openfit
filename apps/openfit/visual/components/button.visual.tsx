import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Button } from "@/components/ui/Button";
import "@/styles/globals.css";

test("destructive button shows keyboard focus in dark mode", async () => {
	vi.setSystemTime(new Date("2026-04-08T12:00:00Z"));
	const rootClasses = document.documentElement.classList;
	const wasDark = rootClasses.contains("dark");
	rootClasses.add("dark");
	try {
		// The capture is cropped to this section, padded so the focus ring shows.
		const screen = await render(
			<section
				aria-label="Button specimen"
				className="inline-block bg-background p-4"
			>
				<Button variant="destructive">Delete workout</Button>
			</section>,
		);
		const button = screen.getByRole("button", { name: "Delete workout" });
		await expect.element(button).toBeVisible();
		await userEvent.tab();
		await expect.element(button).toHaveFocus();
		await document.fonts.ready;
		await expect
			.element(screen.getByRole("region", { name: "Button specimen" }))
			.toMatchScreenshot("button-destructive-keyboard-focus-dark");
	} finally {
		rootClasses.toggle("dark", wasDark);
		vi.useRealTimers();
	}
});
