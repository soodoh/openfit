import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Pagination } from "./Pagination";

describe("Pagination", () => {
	it("shows the no-results state without page navigation", async () => {
		const screen = await render(
			<Pagination
				label="Users pages"
				currentPage={1}
				totalPages={1}
				startIndex={0}
				endIndex={0}
				totalItems={0}
				onPageChange={vi.fn()}
			/>,
		);
		const nav = screen.getByRole("navigation", { name: "Users pages" });
		await expect.element(nav.getByText("No results")).toBeVisible();
		await expect
			.element(nav.getByRole("button", { name: "Previous page" }))
			.toBeDisabled();
		await expect
			.element(nav.getByRole("button", { name: "Next page" }))
			.toBeDisabled();
		await expect
			.element(nav.getByRole("combobox", { name: "Page" }))
			.not.toBeInTheDocument();
	});

	it("moves to the previous, next or a chosen page", async () => {
		const onPageChange = vi.fn();
		const screen = await render(
			<Pagination
				label="Exercises pages"
				currentPage={4}
				totalPages={8}
				startIndex={31}
				endIndex={40}
				totalItems={80}
				onPageChange={onPageChange}
			/>,
		);
		await expect.element(screen.getByText("Showing 31–40 of 80")).toBeVisible();
		await userEvent.click(
			screen.getByRole("button", { name: "Previous page" }),
		);
		await userEvent.click(screen.getByRole("button", { name: "Next page" }));
		const pageChoice = screen.getByRole("combobox", { name: "Page" });
		await expect.element(pageChoice).toHaveTextContent("4 of 8");
		await userEvent.click(pageChoice);
		await userEvent.click(page.getByRole("option", { name: "7 of 8" }));
		expect(onPageChange.mock.calls).toEqual([[3], [5], [7]]);
	});
});
