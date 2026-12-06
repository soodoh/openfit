import "@/styles/globals.css";
import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Calendar } from "./Calendar";

it("uses the available width for seven separate day targets and keeps month controls at 44px", async () => {
	const today = new Date(2026, 3, 8);
	await page.viewport(320, 640);
	const screen = await render(
		<Calendar
			mode="single"
			defaultMonth={today}
			selected={today}
			today={today}
		/>,
	);
	const day = screen.getByRole("button", { name: /April 8th/ });
	const week = day.element().closest("tr");
	if (!week) throw new Error("Missing calendar week");
	const days = Array.from(week.querySelectorAll("button"));
	expect(days).toHaveLength(7);
	for (const [index, control] of days.entries()) {
		const { left, top, width, height, right } = control.getBoundingClientRect();
		expect(width).toBeGreaterThanOrEqual(40);
		expect(height).toBeGreaterThanOrEqual(40);
		expect(document.elementFromPoint(left + 2, top + height / 2)).toBe(control);
		if (days[index + 1])
			expect(right).toBeLessThanOrEqual(
				days[index + 1].getBoundingClientRect().left,
			);
	}
	for (const control of screen
		.getByRole("button", { name: /month/i })
		.elements()) {
		expect(control.getBoundingClientRect().height).toBe(44);
		expect(control.getBoundingClientRect().width).toBe(44);
	}
	await page.viewport(390, 844);
	expect(day.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(
		44,
	);
	await day.click();
	await userEvent.keyboard("{ArrowRight}");
	await expect
		.element(screen.getByRole("button", { name: /April 9th/ }))
		.toHaveFocus();
});
