/**
 * The React Query behaviour that `docs/query-states.md` describes, read from real
 * observers so an upgrade that changes it fails here. Test names follow the rows
 * of the doc's table.
 */
import {
	focusManager,
	InfiniteQueryObserver,
	keepPreviousData,
	notifyManager,
	onlineManager,
	type QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasFailedWithoutData } from "@/hooks/use-inline-retry";
import { createTestQueryClient } from "@/test/query-client";

const failure = () => Promise.reject(new Error("Failed"));
const unanswered = <T>() => new Promise<T>(() => {});

let client: QueryClient;

beforeEach(() => {
	client = createTestQueryClient();
});

afterEach(() => {
	client.clear();
	focusManager.setFocused(undefined);
	onlineManager.setOnline(true);
});

/** A query with a subscriber, as a mounted `useQuery` has. */
function observeQuery() {
	const request = vi.fn<(key: string) => Promise<string>>();
	const options = (key: string) => ({
		queryKey: [key],
		queryFn: () => request(key),
	});
	const observer = new QueryObserver(client, options("first"));
	return {
		request,
		observer,
		result: () => observer.getCurrentResult(),
		subscribe: () => observer.subscribe(() => {}),
		/** Moves to another key, keeping this one's data until that one loads. */
		showKeepingPrevious: (key: string) =>
			observer.setOptions({
				...options(key),
				placeholderData: keepPreviousData,
			}),
	};
}

type Page = { name: string; next: string | null };

const firstPage: Page = { name: "first", next: "second" };
const secondPage: Page = { name: "second", next: null };

/** An infinite query that has loaded its first page and has a second to load. */
async function observeLoadedList({ retry = 0 } = {}) {
	const request = vi.fn<(page: string) => Promise<Page>>();
	request.mockResolvedValueOnce(firstPage);
	const observer = new InfiniteQueryObserver(client, {
		queryKey: ["list"],
		queryFn: ({ pageParam }) => request(pageParam),
		initialPageParam: "first",
		getNextPageParam: (lastPage: Page) => lastPage.next,
		retry,
		retryDelay: 1,
	});
	observer.subscribe(() => {});
	const result = () => observer.getCurrentResult();
	await vi.waitFor(() => expect(result().isSuccess).toBe(true));
	return { request, observer, result };
}

describe("first load paused offline", () => {
	it("is pending and paused, and neither loading, fetching nor failed", () => {
		onlineManager.setOnline(false);
		const query = observeQuery();

		query.subscribe();

		expect(query.result()).toMatchObject({
			isPending: true,
			isLoading: false,
			isFetching: false,
			isError: false,
			fetchStatus: "paused",
		});
		expect(query.request).not.toHaveBeenCalled();
	});
});

describe("fetch paused between retries in a hidden tab", () => {
	it("is not fetching, and a next-page request replaces it", async () => {
		const list = await observeLoadedList({ retry: 1 });
		focusManager.setFocused(false);
		list.request.mockImplementationOnce(failure);
		void list.observer.refetch();
		await vi.waitFor(() => expect(list.result().fetchStatus).toBe("paused"));
		expect(list.result().isFetching).toBe(false);

		list.request.mockResolvedValueOnce(secondPage);
		const result = await list.observer.fetchNextPage();

		// The tab is still hidden, so a kept refetch would still be paused
		expect(result.data?.pages).toEqual([firstPage, secondPage]);
		expect(list.request.mock.calls).toEqual([["first"], ["first"], ["second"]]);
	});
});

describe("first load failed, now refetching", () => {
	it("is pending again and not an error, but remembers the failure", async () => {
		const query = observeQuery();
		query.request.mockImplementationOnce(failure);
		query.subscribe();
		await vi.waitFor(() => expect(query.result().isError).toBe(true));

		query.request.mockReturnValueOnce(unanswered());
		void query.observer.refetch();

		expect(query.result()).toMatchObject({
			status: "pending",
			isError: false,
			errorUpdateCount: 1,
			dataUpdatedAt: 0,
		});
		expect(hasFailedWithoutData(query.result())).toBe(true);
	});

	it("shows the previous key's data as a success with keepPreviousData", async () => {
		const query = observeQuery();
		query.request.mockResolvedValueOnce("first data");
		query.subscribe();
		await vi.waitFor(() => expect(query.result().isSuccess).toBe(true));
		query.request.mockImplementationOnce(failure);
		query.showKeepingPrevious("second");
		await vi.waitFor(() => expect(query.result().isError).toBe(true));

		query.request.mockReturnValueOnce(unanswered());
		void query.observer.refetch();

		expect(query.result()).toMatchObject({
			isSuccess: true,
			isError: false,
			isPlaceholderData: true,
			data: "first data",
			errorUpdateCount: 1,
			dataUpdatedAt: 0,
		});
		expect(hasFailedWithoutData(query.result())).toBe(false);
	});
});

describe("loaded, refetch failed, refetching again", () => {
	it("stays an error until the refetch succeeds", async () => {
		const query = observeQuery();
		query.request.mockResolvedValueOnce("loaded");
		query.subscribe();
		await vi.waitFor(() => expect(query.result().isSuccess).toBe(true));
		query.request.mockImplementationOnce(failure);
		await query.observer.refetch();

		const answer = Promise.withResolvers<string>();
		query.request.mockReturnValueOnce(answer.promise);
		const refetched = query.observer.refetch();

		expect(query.result()).toMatchObject({
			status: "error",
			isFetching: true,
			data: "loaded",
		});

		answer.resolve("loaded again");
		expect((await refetched).status).toBe("success");
	});
});

describe("list refetch failed, then the first next-page request starts", () => {
	it("already reports a next-page error while that request runs", async () => {
		const list = await observeLoadedList();
		list.request.mockImplementationOnce(failure);
		await list.observer.refetch();
		expect(list.result().isFetchNextPageError).toBe(false);

		list.request.mockReturnValueOnce(unanswered());
		void list.observer.fetchNextPage();

		expect(list.result()).toMatchObject({
			isFetchNextPageError: true,
			isFetchingNextPage: true,
			fetchStatus: "fetching",
		});
	});
});

describe("next page failed, then the list is refetched", () => {
	it("no longer reports a next-page error", async () => {
		const list = await observeLoadedList();
		list.request.mockImplementationOnce(failure);
		await list.observer.fetchNextPage();
		expect(list.result().isFetchNextPageError).toBe(true);

		list.request.mockResolvedValueOnce(firstPage);
		const refetched = list.observer.refetch();
		expect(list.result().isFetchNextPageError).toBe(false);

		await refetched;
		expect(list.result().isFetchNextPageError).toBe(false);
		expect(list.result().data?.pages).toEqual([firstPage]);
	});
});

describe("next-page request cancelled by an invalidation", () => {
	/** Requests the next page, then has an invalidation replace that request. */
	async function cancelNextPageRequest() {
		const list = await observeLoadedList();
		list.request.mockReturnValueOnce(unanswered());
		const settled = vi.fn();
		const requested = list.observer.fetchNextPage().then((result) => {
			settled();
			return result;
		});

		const refetch = Promise.withResolvers<Page>();
		list.request.mockReturnValueOnce(refetch.promise);
		void client.invalidateQueries();
		await new Promise((resolve) => setTimeout(resolve));
		expect(settled).not.toHaveBeenCalled();
		return { requested, refetch };
	}

	it("resolves as a success without the page once the refetch succeeds", async () => {
		const { requested, refetch } = await cancelNextPageRequest();

		refetch.resolve(firstPage);
		const result = await requested;

		expect(result.isSuccess).toBe(true);
		expect(result.data?.pages).toEqual([firstPage]);
	});

	it("resolves as a failure if the refetch fails", async () => {
		const { requested, refetch } = await cancelNextPageRequest();

		refetch.reject(new Error("Failed"));

		expect((await requested).isSuccess).toBe(false);
	});
});

describe("await refetch() has resolved", () => {
	it("has not told the subscriber that renders the result yet", async () => {
		const query = observeQuery();
		query.request.mockImplementationOnce(failure);
		const notified = vi.fn();
		// Subscribes as `useQuery` does, which defers the call that renders
		query.observer.subscribe(
			notifyManager.batchCalls(() => notified(query.result().status)),
		);
		await vi.waitFor(() => expect(notified).toHaveBeenLastCalledWith("error"));
		query.request.mockResolvedValueOnce("loaded");

		const result = await query.observer.refetch();

		expect(result.isSuccess).toBe(true);
		expect(notified).not.toHaveBeenCalledWith("success");
		await vi.waitFor(() =>
			expect(notified).toHaveBeenLastCalledWith("success"),
		);
	});
});
