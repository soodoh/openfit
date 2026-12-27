import {
	type InfiniteData,
	InfiniteQueryObserver,
	QueryClient,
	QueryObserver,
	type QueryState,
	type UseInfiniteQueryResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import { vi } from "vitest";

/*
 * Results for tests that mock a query hook. Each one seeds a query's state in a
 * throwaway client and reads it through an observer, so React Query derives the
 * flags and a component can read any of them.
 */

const error = new Error("Request failed");
const success = {
	status: "success",
	dataUpdateCount: 1,
	dataUpdatedAt: 1,
} as const;
const failure = {
	status: "error",
	error,
	errorUpdateCount: 1,
	errorUpdatedAt: 1,
	fetchFailureCount: 1,
	fetchFailureReason: error,
} as const;

// What each state changes in a query that has never been fetched
const STATES = {
	loading: { fetchStatus: "fetching" },
	paused: { fetchStatus: "paused" },
	disabled: {},
	loaded: success,
	failed: failure,
	// Fetching again clears the error of a query with no data, but not its count
	refetchingFailed: {
		errorUpdateCount: 1,
		errorUpdatedAt: 1,
		fetchStatus: "fetching",
	},
	refetchFailed: { ...success, ...failure, isInvalidated: true },
} satisfies Record<string, Partial<QueryState>>;

const queryKey = ["query-result"];

function seed<TData>(state: keyof typeof STATES, data?: TData) {
	const client = new QueryClient({
		// Leaves no garbage collection timer behind
		defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
	});
	client
		.getQueryCache()
		.build<TData, Error, TData>(client, { queryKey })
		.setState({ ...STATES[state], data });
	// The observer is never subscribed to, so being enabled fetches nothing
	return { client, options: { queryKey, enabled: state !== "disabled" } };
}

type QueryFunctions<TData> = Partial<Pick<UseQueryResult<TData>, "refetch">>;

function buildQuery<TData>(
	state: keyof typeof STATES,
	data: TData | undefined,
	{ refetch }: QueryFunctions<TData> = {},
): UseQueryResult<TData> {
	const { client, options } = seed(state, data);
	const result: UseQueryResult<TData> = {
		...new QueryObserver<TData>(client, options).getCurrentResult(),
		refetch: refetch ?? vi.fn(async () => result),
	};
	return result;
}

/**
 * A `useQuery` result in the named state. Its `refetch` is a mock that resolves
 * with the same result, unless the test passes its own.
 */
export const queryResult = {
	/** The first load, under way. */
	loading: <TData = never>(functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("loading", undefined, functions),
	/** The first load, waiting for the network. */
	paused: <TData = never>(functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("paused", undefined, functions),
	/** Never fetched, because the query is disabled. */
	disabled: <TData = never>(functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("disabled", undefined, functions),
	/** A successful load, which may have left `data` undefined. */
	loaded: <TData>(data: TData, functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("loaded", data, functions),
	/** A first load that failed. */
	failed: <TData = never>(functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("failed", undefined, functions),
	/** A failed first load, being fetched again. */
	refetchingFailed: <TData = never>(functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("refetchingFailed", undefined, functions),
	/** Data loaded earlier, after a refetch that failed. */
	refetchFailed: <TData>(data: TData, functions?: QueryFunctions<TData>) =>
		buildQuery<TData>("refetchFailed", data, functions),
};

type InfiniteFunctions<TPage> = Partial<
	Pick<UseInfiniteQueryResult<InfiniteData<TPage>>, "fetchNextPage" | "refetch">
>;
type ListOptions<TPage> = InfiniteFunctions<TPage> & { hasNextPage?: boolean };

function buildInfiniteQuery<TPage>(
	state: keyof typeof STATES,
	pages: TPage[] | undefined,
	{ hasNextPage = false, fetchNextPage, refetch }: ListOptions<TPage> = {},
): UseInfiniteQueryResult<InfiniteData<TPage>> {
	const data = pages && { pages, pageParams: pages.map((_, index) => index) };
	const { client, options } = seed<InfiniteData<TPage>>(state, data);
	const observer = new InfiniteQueryObserver<TPage>(client, {
		...options,
		initialPageParam: 0,
		getNextPageParam: (_, allPages) =>
			hasNextPage ? allPages.length : undefined,
	});
	const result: UseInfiniteQueryResult<InfiniteData<TPage>> = {
		...observer.getCurrentResult(),
		fetchNextPage: fetchNextPage ?? vi.fn(async () => result),
		refetch: refetch ?? vi.fn(async () => result),
	};
	return result;
}

/** `queryResult` for a paged list: a `useInfiniteQuery` result. */
export const infiniteQueryResult = {
	loading: <TPage = never>(functions?: InfiniteFunctions<TPage>) =>
		buildInfiniteQuery<TPage>("loading", undefined, functions),
	paused: <TPage = never>(functions?: InfiniteFunctions<TPage>) =>
		buildInfiniteQuery<TPage>("paused", undefined, functions),
	disabled: <TPage = never>(functions?: InfiniteFunctions<TPage>) =>
		buildInfiniteQuery<TPage>("disabled", undefined, functions),
	loaded: <TPage>(pages: TPage[], options?: ListOptions<TPage>) =>
		buildInfiniteQuery<TPage>("loaded", pages, options),
	failed: <TPage = never>(functions?: InfiniteFunctions<TPage>) =>
		buildInfiniteQuery<TPage>("failed", undefined, functions),
	refetchingFailed: <TPage = never>(functions?: InfiniteFunctions<TPage>) =>
		buildInfiniteQuery<TPage>("refetchingFailed", undefined, functions),
	refetchFailed: <TPage>(pages: TPage[], options?: ListOptions<TPage>) =>
		buildInfiniteQuery<TPage>("refetchFailed", pages, options),
};
