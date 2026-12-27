import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import type { RoutineDay } from "@/lib/types";
import { createRoutineDay } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { SelectTemplate } from "./SelectTemplate";

const templateA = createRoutineDay({
	id: "template-a",
	description: "Push Day",
	routine: { id: "routine-a", name: "Strength" },
});

const templateB = createRoutineDay({
	id: "template-b",
	description: "Pull Day",
	routine: { id: "routine-b", name: "Strength" },
});

/** Answers the workout search, given the term that was searched for. */
const search = vi.fn<(term: string) => Promise<Response>>();

const found =
	(...workouts: RoutineDay[]) =>
	async () =>
		Response.json(workouts);
const failure = async () => new Response(null, { status: 500 });
/** Lets a response that has just been resolved reach the component. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

/** The picker where the New Session form has it: in a form, in a modal dialog. */
function NewSessionHarness({
	disabled = false,
	onSubmit,
}: {
	disabled?: boolean;
	onSubmit?: () => void;
}) {
	const [value, setValue] = useState<RoutineDay | undefined>();
	return (
		<Dialog open>
			<DialogContent aria-describedby={undefined}>
				<DialogTitle>New Session</DialogTitle>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						onSubmit?.();
					}}
				>
					<SelectTemplate
						value={value}
						onChange={setValue}
						disabled={disabled}
						label="Start from a Routine"
					/>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/** The picker's button, found by the name its label gives it. */
function picker(screen: Awaited<ReturnType<typeof render>>) {
	return screen.getByRole("combobox", { name: "Start from a Routine" });
}

async function renderPicker(
	props: Parameters<typeof NewSessionHarness>[0],
	queryClient = createTestQueryClient(),
) {
	const screen = await render(
		<QueryClientProvider client={queryClient}>
			<NewSessionHarness {...props} />
		</QueryClientProvider>,
	);
	return { screen, queryClient };
}

async function openPicker(
	props: Parameters<typeof NewSessionHarness>[0] = {},
	client?: Parameters<typeof renderPicker>[1],
) {
	const { screen, queryClient } = await renderPicker(props, client);
	const trigger = picker(screen);
	await trigger.click();
	const searchField = screen.getByPlaceholder("Search workouts...");
	await expect.element(searchField).toHaveFocus();
	return {
		screen,
		queryClient,
		trigger,
		searchField,
		retry: screen.getByRole("button", { name: "Retry loading workouts" }),
		error: screen.getByText("Could not load workouts."),
		empty: screen.getByText("No workouts found."),
	};
}

describe("SelectTemplate", () => {
	beforeEach(() => {
		search.mockReset().mockImplementation(found(templateA, templateB));
		vi.stubGlobal("fetch", async (url: string) =>
			search(
				new URL(url, window.location.origin).searchParams.get("search") ?? "",
			),
		);
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	it("updates the selection, shows routine metadata, and can clear the current template", async () => {
		const { screen, searchField } = await openPicker();

		await expect.element(searchField).toHaveValue("");
		await searchField.fill("push");
		await vi.waitFor(() => expect(search).toHaveBeenLastCalledWith("push"));

		await screen.getByRole("option", { name: "Push DayStrength" }).click();
		const trigger = picker(screen);
		await expect.element(trigger).toHaveTextContent("Push Day");

		await trigger.click();
		await screen.getByRole("option", { name: "Push DayStrength" }).click();

		await expect.element(trigger).toHaveTextContent("Empty workout");
	});

	it("is named by its label, and shows the choice without taking it as its name", async () => {
		const { screen } = await renderPicker({});

		await expect
			.element(picker(screen))
			.toHaveAccessibleName("Start from a Routine");
		await expect.element(picker(screen)).toHaveTextContent("Empty workout");
	});

	it("opens from a click on its label", async () => {
		const { screen } = await renderPicker({});

		await screen.getByText("Start from a Routine").click();

		await expect
			.element(screen.getByPlaceholder("Search workouts..."))
			.toHaveFocus();
	});

	it("says that the first search is loading, then that it found nothing", async () => {
		const request = Promise.withResolvers<Response>();
		search.mockImplementation(() => request.promise);
		const { screen, empty } = await openPicker();

		await expect.element(screen.getByText("Loading...")).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();

		request.resolve(Response.json([]));

		await expect.element(empty).toBeVisible();
	});

	it("disables the picker when requested", async () => {
		const { screen } = await renderPicker({ disabled: true });

		await expect.element(picker(screen)).toBeDisabled();
	});

	it("stops wheel and touchmove propagation on the popover content", async () => {
		const { searchField } = await openPicker();
		const onScroll = vi.fn();
		document.addEventListener("wheel", onScroll);
		document.addEventListener("touchmove", onScroll);

		for (const type of ["wheel", "touchmove"]) {
			searchField
				.element()
				.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
		}

		document.removeEventListener("wheel", onScroll);
		document.removeEventListener("touchmove", onScroll);
		expect(onScroll).not.toHaveBeenCalled();
	});

	it("shows an error with a retry, not an empty state, when the search fails", async () => {
		search.mockImplementation(failure);
		const { screen, retry, error, empty } = await openPicker();

		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();
		await expect
			.element(screen.getByText("Loading..."))
			.not.toBeInTheDocument();
	});

	it("retries from the keyboard without selecting, submitting or closing", async () => {
		const request = Promise.withResolvers<Response>();
		search
			.mockImplementationOnce(failure)
			.mockImplementation(() => request.promise);
		const onSubmit = vi.fn();
		const { screen, trigger, searchField, retry, error } = await openPicker({
			onSubmit,
		});
		await expect.element(error).toBeVisible();

		await userEvent.keyboard("{Tab}");
		await expect.element(retry).toHaveFocus();
		await userEvent.keyboard("{Enter}");

		await expect
			.element(screen.getByText("Loading workouts…"))
			.toBeInTheDocument();
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(retry).toHaveFocus();
		expect(search).toHaveBeenCalledTimes(2);

		request.resolve(Response.json([templateA]));

		await expect
			.element(screen.getByRole("option", { name: "Push DayStrength" }))
			.toBeVisible();
		await expect.element(searchField).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(trigger).toHaveTextContent("Empty workout");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("retries by pointer and says when there are no workouts", async () => {
		search.mockImplementationOnce(failure).mockImplementation(found());
		const onSubmit = vi.fn();
		const { searchField, retry, empty } = await openPicker({ onSubmit });

		await retry.click();

		await expect.element(empty).toBeVisible();
		await expect.element(searchField).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("drops a previous term's failure and pending retry when the term changes", async () => {
		const staleRetry = Promise.withResolvers<Response>();
		const nextSearch = Promise.withResolvers<Response>();
		search
			.mockImplementationOnce(failure)
			.mockImplementationOnce(() => staleRetry.promise)
			.mockImplementation(() => nextSearch.promise);
		const { screen, searchField, retry, error } = await openPicker();
		await retry.click();
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");

		await searchField.fill("leg");

		await expect.element(screen.getByText("Loading...")).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await expect
			.element(screen.getByText("Loading workouts…"))
			.not.toBeInTheDocument();

		nextSearch.resolve(new Response(null, { status: 500 }));

		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");

		// The new term's own retry outlasts the previous term's
		const ownRetry = Promise.withResolvers<Response>();
		search.mockImplementation(() => ownRetry.promise);
		await retry.click();
		staleRetry.resolve(Response.json([templateB]));
		await settled();

		await expect
			.element(screen.getByText("Loading workouts…"))
			.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
	});

	it("waits for a connection rather than saying there are no workouts", async () => {
		onlineManager.setOnline(false);
		const { screen, empty } = await openPicker();

		await expect.element(screen.getByText("Loading...")).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();
		expect(search).not.toHaveBeenCalled();

		onlineManager.setOnline(true);

		await expect
			.element(screen.getByRole("option", { name: "Push DayStrength" }))
			.toBeVisible();
	});

	it("keeps loading when the connection drops during a search", async () => {
		search.mockImplementationOnce(async () => {
			onlineManager.setOnline(false);
			throw new TypeError("Failed to fetch");
		});
		// As in the app, a failed request is retried, which waits while offline
		const { screen, error, empty } = await openPicker(
			{},
			createTestQueryClient({
				defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
			}),
		);
		await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(1));
		await settled();

		await expect.element(screen.getByText("Loading...")).toBeVisible();
		await expect.element(empty).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();

		onlineManager.setOnline(true);

		await expect
			.element(screen.getByRole("option", { name: "Push DayStrength" }))
			.toBeVisible();
	});

	it("keeps the listed workouts when a background refetch fails", async () => {
		const { screen, queryClient, retry, error } = await openPicker();
		const option = screen.getByRole("option", { name: "Push DayStrength" });
		await expect.element(option).toBeVisible();

		search.mockImplementation(failure);
		await queryClient.refetchQueries();
		// Observers hear of the failure after the refetch has resolved
		await settled();

		expect(search).toHaveBeenCalledTimes(2);
		await expect.element(option).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});
});
