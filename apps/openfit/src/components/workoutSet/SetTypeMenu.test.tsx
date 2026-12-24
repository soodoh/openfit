import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { SetType, type WorkoutSet } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import {
	createWorkoutSession,
	createWorkoutSet,
	createWorkoutSetGroup,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { SetTypeMenu } from "./SetTypeMenu";
import { useSetLogger } from "./use-set-logger";

const saveSet = vi.fn<() => Promise<Response>>();
const saved = () => createJsonSuccessResponse(createWorkoutSession());
const failed = () => createJsonErrorResponse("Server exploded");

const origin = {
	owner: { type: "session" as const, id: "session-1" },
	setGroup: createWorkoutSetGroup(),
	groupPosition: 0,
	position: 0,
};

function Menu({ set }: { set: WorkoutSet }) {
	const logger = useSetLogger({ set, origin, active: true });
	return <SetTypeMenu set={set} setNum={1} logger={logger} />;
}

const renderMenu = (set = createWorkoutSet({ type: SetType.NORMAL })) =>
	render(
		<QueryClientProvider client={createTestQueryClient()}>
			<Menu set={set} />
		</QueryClientProvider>,
	);

async function chooseDropset() {
	const screen = await renderMenu();
	await userEvent.click(screen.getByRole("button", { name: "1" }));
	await userEvent.click(page.getByRole("menuitem", { name: "Dropset" }));
}

describe("SetTypeMenu", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		saveSet.mockImplementation(async () => saved());
		vi.stubGlobal("fetch", saveSet);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("changes the set type and closes the menu", async () => {
		await chooseDropset();

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
		expect(saveSet).toHaveBeenCalledExactlyOnceWith(
			"/api/sets/set-1",
			expect.objectContaining({
				body: JSON.stringify({ type: SetType.DROPSET }),
			}),
		);
	});

	it("keeps the menu open and says the type was not changed when saving fails", async () => {
		saveSet.mockResolvedValueOnce(failed());

		await chooseDropset();

		// A dialog covers the toast, so the menu says it too.
		await expect
			.element(page.getByRole("status"))
			.toHaveTextContent("Couldn't change the set type. Try again.");
		await expect.element(page.getByRole("menu")).toBeVisible();
		expect(getToastsSnapshot()).toEqual([
			expect.objectContaining({
				title: "Couldn't change the set type",
				description: "Server exploded",
				variant: "destructive",
			}),
		]);

		await userEvent.click(page.getByRole("menuitem", { name: "Dropset" }));

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});

	it("sends one change at a time", async () => {
		const request = Promise.withResolvers<Response>();
		saveSet.mockReturnValueOnce(request.promise);
		await chooseDropset();

		await userEvent.click(page.getByRole("menuitem", { name: "Failure" }));
		expect(saveSet).toHaveBeenCalledTimes(1);
		request.resolve(saved());

		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});

	it("still says so when the menu was dismissed before saving failed", async () => {
		const request = Promise.withResolvers<Response>();
		saveSet.mockReturnValueOnce(request.promise);
		await chooseDropset();
		await userEvent.keyboard("{Escape}");
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();

		request.resolve(failed());

		await vi.waitFor(() => {
			expect(getToastsSnapshot()).toHaveLength(1);
		});
		await userEvent.click(page.getByRole("button", { name: "1" }));
		await expect
			.element(page.getByRole("status"))
			.toHaveTextContent("Couldn't change the set type. Try again.");
	});

	it("drops the message once the menu is closed", async () => {
		saveSet.mockResolvedValueOnce(failed());
		await chooseDropset();
		await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();

		await userEvent.keyboard("{Escape}");
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
		await userEvent.click(page.getByRole("button", { name: "1" }));

		await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
	});

	it("can't be opened for a logged set in an active workout", async () => {
		const screen = await renderMenu(createWorkoutSet({ completed: true }));

		await expect
			.element(screen.getByRole("button", { name: "1" }))
			.toBeDisabled();
	});

	it("closes for good when the set is logged elsewhere while it is open", async () => {
		const queryClient = createTestQueryClient();
		const menu = (completed: boolean) => (
			<QueryClientProvider client={queryClient}>
				<Menu set={createWorkoutSet({ completed })} />
			</QueryClientProvider>
		);
		const screen = await render(menu(false));
		await userEvent.click(screen.getByRole("button", { name: "1" }));
		await expect.element(page.getByRole("menu")).toBeVisible();

		await screen.rerender(menu(true));
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();

		await screen.rerender(menu(false));
		await expect
			.element(screen.getByRole("button", { name: "1" }))
			.toBeEnabled();
		await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
	});
});
