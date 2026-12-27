import type {
	InfiniteData,
	UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { type RefObject, useEffect, useState } from "react";
import { useInlineRetry } from "@/hooks/use-inline-retry";
import type { CursorPage } from "@/lib/api-types";

type PagedQuery<T> = Pick<
	UseInfiniteQueryResult<InfiniteData<CursorPage<T>, string | undefined>>,
	"data" | "fetchNextPage" | "fetchStatus" | "isFetchNextPageError"
>;

/**
 * Loads a list's next page while the end of the list is in view. After a failure
 * nothing asks for the page again until Retry is pressed or `listKey` changes.
 * Returns the state that the list's `RetryFeedback` is drawn from.
 */
export function useNextPage<T>({
	query: { data, fetchNextPage, fetchStatus, isFetchNextPageError },
	hasNextPage,
	inView,
	listKey,
	listRef,
}: {
	query: PagedQuery<T>;
	hasNextPage: boolean;
	/** Whether the end of the list is in view. */
	inView: boolean;
	/** Changes when another list is shown, which leaves the failure behind. */
	listKey: string;
	/** Has one child per listed item, in order, each holding a button. */
	listRef: RefObject<HTMLElement | null>;
}) {
	const pages = data?.pages ?? [];
	// Not `!isFetching`, which also holds while a fetch is paused: offline, or
	// between retries in a hidden tab. A page request would cancel that fetch,
	// losing a refetch of the listed pages or restarting a failing page's retries.
	const idle = fetchStatus === "idle";
	// After a failed refetch of the listed pages the query stays in error, so
	// `isFetchNextPageError` is already true while the next page is first being
	// requested, or waiting for the network. It means a failure only once idle.
	const nextPageFailed = Boolean(isFetchNextPageError) && idle;
	// A refetch of the listed pages clears `isFetchNextPageError`, so the failure
	// is held until the page arrives
	const [failure, setFailure] = useState<{
		listKey: string;
		pageCount: number;
	}>();
	const listFailure = failure?.listKey === listKey ? failure : undefined;
	const failed =
		nextPageFailed ||
		(hasNextPage &&
			listFailure !== undefined &&
			pages.length <= listFailure.pageCount);
	if (nextPageFailed && listFailure?.pageCount !== pages.length) {
		setFailure({ listKey, pageCount: pages.length });
	} else if (!failed && failure) {
		setFailure(undefined);
	}

	const state = useInlineRetry({
		failed,
		ready: !failed,
		isFetching: !idle,
		// A refetch of the listed pages cancels a page request, whose promise then
		// resolves with the refetch's success. Only a new page counts.
		refetch: async () => {
			const result = await fetchNextPage();
			return {
				isSuccess:
					result.isSuccess && (result.data?.pages.length ?? 0) > pages.length,
			};
		},
		// The first appended row, which is where Retry was, or else the last row
		focusRef: {
			get current() {
				const rows = pages.reduce((count, { page }) => count + page.length, 0);
				const appended = pages.length > 1 ? pages.at(-1)?.page.length : 0;
				const row = Math.min(rows - (appended ?? 0), rows - 1);
				return listRef.current?.children[row]?.querySelector("button") ?? null;
			},
		},
		resetKey: listKey,
	});

	useEffect(() => {
		if (inView && hasNextPage && idle && !failed) {
			void fetchNextPage();
		}
	}, [failed, fetchNextPage, hasNextPage, idle, inView]);

	return state;
}
