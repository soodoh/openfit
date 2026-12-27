import { focusManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useRoutines } from "@/hooks/queries/use-routines";
import { useNextPage } from "@/hooks/use-next-page";
import type { Routine } from "@/lib/types";
import { settle } from "@/test/end-of-list";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createRoutine } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";

/** The first request and the retries after it. */
const ATTEMPTS = 4;

describe("useNextPage when the browser tab is hidden between retries", () => {
	const fetchMock = vi.fn<(url: string) => Promise<Response>>();
	const success = (name: string, continueCursor: string | null = null) =>
		createJsonSuccessResponse({
			page: [createRoutine({ id: name, name })] satisfies Routine[],
			isDone: continueCursor === null,
			continueCursor,
		});
	const failure = () => createJsonErrorResponse("Unavailable");

	let firstPage: () => Response;
	let nextPage: () => Response;
	const nextPageRequests = () =>
		fetchMock.mock.calls.filter(([url]) => url.includes("cursor=")).length;

	async function renderList(initialProps: { inView: boolean }) {
		const { queryClient, wrapper } = createTestQueryWrapper({
			defaultOptions: { queries: { retry: ATTEMPTS - 1, retryDelay: 10 } },
		});
		const listRef = { current: null };
		const { result, rerender } = await renderHook(
			({ inView }: { inView: boolean } = initialProps) => {
				const query = useRoutines();
				const state = useNextPage({
					query,
					hasNextPage: query.hasNextPage,
					inView,
					listKey: "",
					listRef,
				});
				return { query, state };
			},
			{ wrapper, initialProps },
		);
		const names = () =>
			result.current.query.data?.pages.flatMap(({ page }) =>
				page.map(({ name }) => name),
			);
		await vi.waitFor(() => expect(names()).toEqual(["Strength"]));
		return { queryClient, result, rerender, names };
	}

	type List = Awaited<ReturnType<typeof renderList>>;

	const expectPaused = ({ result }: List) =>
		vi.waitFor(() => expect(result.current.query.fetchStatus).toBe("paused"));

	/** Holds a refetch of the listed pages, which has a renamed routine to show. */
	async function pauseRefetch(list: List) {
		firstPage = failure;
		focusManager.setFocused(false);
		void list.queryClient.invalidateQueries();
		await expectPaused(list);
		firstPage = () => success("Renamed", "second");
	}

	beforeEach(() => {
		firstPage = () => success("Strength", "second");
		nextPage = failure;
		fetchMock
			.mockReset()
			.mockImplementation(async (url) =>
				url.includes("cursor=") ? nextPage() : firstPage(),
			);
		vi.stubGlobal("fetch", fetchMock);
		focusManager.setFocused(true);
	});

	afterEach(() => {
		focusManager.setFocused(undefined);
		vi.unstubAllGlobals();
	});

	it("leaves a failing page's remaining retries for when the tab is shown", async () => {
		nextPage = () => {
			focusManager.setFocused(false);
			return failure();
		};
		const list = await renderList({ inView: true });

		await expectPaused(list);
		await settle();
		expect(nextPageRequests()).toBe(1);
		expect(list.result.current.state.failed).toBe(false);

		nextPage = failure;
		focusManager.setFocused(true);

		await vi.waitFor(() => expect(list.result.current.state.failed).toBe(true));
		await settle();
		expect(nextPageRequests()).toBe(ATTEMPTS);

		nextPage = () => success("Next block");
		await list.result.current.state.retry();

		await vi.waitFor(() =>
			expect(list.names()).toEqual(["Strength", "Next block"]),
		);
		expect(list.result.current.state.failed).toBe(false);
	});

	it("does not replace a paused refetch of the listed pages with a page request", async () => {
		nextPage = () => success("Next block");
		const list = await renderList({ inView: false });
		await pauseRefetch(list);

		await list.rerender({ inView: true });
		await settle();
		expect(nextPageRequests()).toBe(0);

		focusManager.setFocused(true);

		await vi.waitFor(() =>
			expect(list.names()).toEqual(["Renamed", "Next block"]),
		);
	});

	it("does not replace a paused refetch when Retry is pressed", async () => {
		const list = await renderList({ inView: true });
		await vi.waitFor(() => expect(list.result.current.state.failed).toBe(true));
		await pauseRefetch(list);

		await list.result.current.state.retry();
		await settle();
		expect(nextPageRequests()).toBe(ATTEMPTS);

		focusManager.setFocused(true);

		await vi.waitFor(() => expect(list.names()).toEqual(["Renamed"]));
		expect(list.result.current.state.failed).toBe(true);
	});
});
