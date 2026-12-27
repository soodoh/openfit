import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	RetryFeedback,
	type RetryPopover,
} from "@/components/ui/RetryFeedback";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { createTestQueryClient } from "@/test/query-client";

/** A picker: a search field over a list that has to load. */
function Picker({
	load,
	popover,
}: {
	load: () => Promise<string[]>;
	popover?: RetryPopover;
}) {
	const searchRef = useRef<HTMLInputElement>(null);
	const things = useQuery({ queryKey: ["things"], queryFn: load });
	const state = useInlineRetry({
		failed: hasFailedWithoutData(things),
		ready: things.data !== undefined,
		isFetching: things.isFetching,
		refetch: things.refetch,
		focusRef: searchRef,
	});
	return (
		<>
			<input ref={searchRef} aria-label="Search" />
			<RetryFeedback
				state={state}
				errorText="Could not load things."
				loadingText="Loading things…"
				label="Retry loading things"
				pending={things.isLoading}
				message={things.data?.length === 0 ? "No things." : undefined}
				popover={popover}
			/>
		</>
	);
}

async function renderPicker(props: Parameters<typeof Picker>[0]) {
	return render(
		<QueryClientProvider client={createTestQueryClient()}>
			<Picker {...props} />
		</QueryClientProvider>,
	);
}

const failure = () => Promise.reject(new Error("Failed"));

describe("RetryFeedback", () => {
	it("goes from failed through retrying to recovered, then focuses the target", async () => {
		const request = Promise.withResolvers<string[]>();
		const load = vi
			.fn<() => Promise<string[]>>()
			.mockImplementationOnce(failure)
			.mockImplementation(() => request.promise);
		const screen = await renderPicker({ load });
		const status = screen.getByRole("status");
		const retry = screen.getByRole("button", { name: "Retry loading things" });
		await expect.element(status).toHaveTextContent("Could not load things.");
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		const liveRegion = status.element();

		await retry.click();

		await expect.element(status).toHaveTextContent("Loading things…");
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(retry).not.toHaveAttribute("disabled");
		await expect.element(retry).toHaveFocus();
		(retry.element() as HTMLButtonElement).click();
		expect(load).toHaveBeenCalledTimes(2);

		request.resolve([]);

		await expect
			.element(screen.getByRole("textbox", { name: "Search" }))
			.toHaveFocus();
		await expect.element(status).toHaveTextContent("No things.");
		await expect.element(retry).not.toBeInTheDocument();
		expect(status.element()).toBe(liveRegion);
	});

	it("says that a first load is under way, without offering a retry", async () => {
		const screen = await renderPicker({ load: () => new Promise(() => {}) });

		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Loading things…");
		await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
	});

	it("leaves focus on a popover's input through a press, and lets the popover handle Tab", async () => {
		const onKeyDown = vi.fn();
		const load = vi.fn<() => Promise<string[]>>().mockImplementation(failure);
		const screen = await renderPicker({ load, popover: { onKeyDown } });
		const search = screen.getByRole("textbox", { name: "Search" });
		const retry = screen.getByRole("button", { name: "Retry loading things" });
		await expect.element(retry).toBeVisible();
		await search.click();

		await retry.click();

		await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
		await expect.element(search).toHaveFocus();

		(retry.element() as HTMLButtonElement).focus();
		await userEvent.keyboard("{Tab}");

		expect(onKeyDown).toHaveBeenCalledWith(
			expect.objectContaining({ key: "Tab" }),
		);
	});
});
