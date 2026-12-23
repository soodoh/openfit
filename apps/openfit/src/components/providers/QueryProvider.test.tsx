import type { QueryClient } from "@tanstack/react-query";
import {
	focusManager,
	MutationObserver,
	onlineManager,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { createQueryClient, QueryProvider } from "./QueryProvider";

let devtoolsInitialIsOpen: boolean | undefined;

vi.mock("@tanstack/react-query-devtools", () => ({
	ReactQueryDevtools: ({ initialIsOpen }: { initialIsOpen: boolean }) => {
		devtoolsInitialIsOpen = initialIsOpen;
		return <div data-testid="react-query-devtools" />;
	},
}));

function QueryClientConsumer({
	onClient,
}: {
	onClient: (client: QueryClient) => void;
}) {
	const queryClient = useQueryClient();

	useEffect(() => {
		onClient(queryClient);
	}, [onClient, queryClient]);

	return <div>query client consumer</div>;
}

describe("QueryProvider", () => {
	beforeEach(() => {
		devtoolsInitialIsOpen = undefined;
	});

	it("renders children and configures query client defaults", async () => {
		let capturedClient: QueryClient | undefined;

		const screen = await render(
			<QueryProvider>
				<QueryClientConsumer
					onClient={(queryClient) => {
						capturedClient = queryClient;
					}}
				/>
			</QueryProvider>,
		);

		await expect
			.element(screen.getByText("query client consumer"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("react-query-devtools"))
			.toBeInTheDocument();
		expect(devtoolsInitialIsOpen).toBe(false);
		expect(capturedClient).toBeDefined();
		expect(capturedClient?.getDefaultOptions().queries?.staleTime).toBe(
			60 * 1000,
		);
		expect(capturedClient?.getDefaultOptions().queries?.gcTime).toBe(
			5 * 60 * 1000,
		);
		expect(capturedClient?.getDefaultOptions().queries?.retry).toBe(3);
	});

	it("keeps the same query client instance across rerenders", async () => {
		const seenClients = new Set<QueryClient>();
		const onClient = (queryClient: QueryClient) => {
			seenClients.add(queryClient);
		};

		const { rerender } = await render(
			<QueryProvider>
				<QueryClientConsumer onClient={onClient} />
			</QueryProvider>,
		);

		await rerender(
			<QueryProvider>
				<QueryClientConsumer onClient={onClient} />
			</QueryProvider>,
		);

		expect(seenClients.size).toBe(1);
	});

	it("sends a mutation once when its request fails, so a create can't be saved twice", async () => {
		const send = vi
			.spyOn(globalThis, "fetch")
			.mockRejectedValue(new TypeError("Failed to fetch"));
		const queryClient = createQueryClient(false);
		const save = new MutationObserver(queryClient, {
			mutationFn: () => fetch("/api/routines", { method: "POST" }),
		});

		try {
			await expect(save.mutate()).rejects.toThrow("Failed to fetch");
			expect(send).toHaveBeenCalledTimes(1);
		} finally {
			send.mockRestore();
			queryClient.clear();
		}
	});

	describe("while the browser is offline", () => {
		afterEach(() => {
			onlineManager.setOnline(true);
			focusManager.setFocused(undefined);
		});

		it.each([
			["on screen", true],
			["in the background", false],
		])(
			"fails a save made with the app %s instead of holding it for reconnect",
			async (_, focused) => {
				const queryClient = createQueryClient(false);
				const send = vi.fn(() =>
					Promise.reject(new TypeError("Failed to fetch")),
				);
				const save = new MutationObserver(queryClient, { mutationFn: send });
				onlineManager.setOnline(false);
				focusManager.setFocused(focused);

				save.mutate().catch(() => {});

				await vi.waitFor(() => {
					expect(save.getCurrentResult().error?.message).toBe(
						"Failed to fetch",
					);
				});

				onlineManager.setOnline(true);
				focusManager.setFocused(true);
				await queryClient.resumePausedMutations();
				expect(send).toHaveBeenCalledTimes(1);
				queryClient.clear();
			},
		);
	});

	it("disables GC timers for server query clients", () => {
		const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
		try {
			const serverClient = createQueryClient(true);
			expect(serverClient.getDefaultOptions().queries?.gcTime).toBe(
				Number.POSITIVE_INFINITY,
			);

			serverClient.getQueryCache().build(serverClient, {
				queryKey: ["ssr-probe"],
			});
			expect(setTimeoutSpy).not.toHaveBeenCalled();

			const browserClient = createQueryClient(false);
			expect(browserClient.getDefaultOptions().queries?.gcTime).toBe(
				5 * 60 * 1000,
			);
			browserClient.clear();
		} finally {
			setTimeoutSpy.mockRestore();
		}
	});
});
