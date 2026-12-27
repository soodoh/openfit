import {
	type InfiniteData,
	InfiniteQueryObserver,
	QueryClient,
	type QueryKey,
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

function withRefetch<TData>(
	state: UseQueryResult<TData>,
	{ refetch }: QueryFunctions<TData> = {},
): UseQueryResult<TData> {
	const result: UseQueryResult<TData> = {
		...state,
		refetch: refetch ?? vi.fn(async () => result),
	};
	return result;
}

function buildQuery<TData>(
	state: keyof typeof STATES,
	data: TData | undefined,
	functions?: QueryFunctions<TData>,
) {
	const { client, options } = seed(state, data);
	const observer = new QueryObserver<TData>(client, options);
	return withRefetch(observer.getCurrentResult(), functions);
}

function buildPlaceholder<TData>(
	data: TData,
	functions?: QueryFunctions<TData>,
) {
	const { client, options } = seed("loading");
	// Placeholder data belongs to the observer: the query itself has none yet
	const observer = new QueryObserver<true, Error, TData>(client, {
		...options,
		placeholderData: true,
		select: () => data,
	});
	return withRefetch(observer.getCurrentResult(), functions);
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
	/** The first load, under way, while another query's data stands in. */
	placeholder: <TData>(data: TData, functions?: QueryFunctions<TData>) =>
		buildPlaceholder<TData>(data, functions),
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

// The app's paged hooks ask for the first page without a cursor
type Cursor = string | undefined;
type InfiniteResult<TPage> = UseInfiniteQueryResult<
	InfiniteData<TPage, Cursor>
>;
type InfiniteFunctions<TPage> = Partial<
	Pick<InfiniteResult<TPage>, "fetchNextPage" | "refetch">
>;
type ListOptions<TPage> = InfiniteFunctions<TPage> & { hasNextPage?: boolean };

function buildInfiniteQuery<TPage>(
	state: keyof typeof STATES,
	pages: TPage[] | undefined,
	{ hasNextPage = false, fetchNextPage, refetch }: ListOptions<TPage> = {},
): InfiniteResult<TPage> {
	const cursor = (index: number): Cursor =>
		index === 0 ? undefined : `cursor-${index}`;
	const data = pages && {
		pages,
		pageParams: pages.map((_, index) => cursor(index)),
	};
	const { client, options } = seed<InfiniteData<TPage, Cursor>>(state, data);
	const observer = new InfiniteQueryObserver<
		TPage,
		Error,
		InfiniteData<TPage, Cursor>,
		QueryKey,
		Cursor
	>(client, {
		...options,
		initialPageParam: undefined,
		getNextPageParam: (_, allPages) =>
			hasNextPage ? cursor(allPages.length) : undefined,
	});
	const result: InfiniteResult<TPage> = {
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
