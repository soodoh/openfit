import type {
	InfiniteData,
	UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { type RefObject, useEffect, useState } from "react";
import { useInlineRetry } from "@/hooks/use-inline-retry";
import type { CursorPage } from "@/lib/api-types";

type PagedQuery<T> = Pick<
	UseInfiniteQueryResult<InfiniteData<CursorPage<T>, string | undefined>>,
	"data" | "fetchNextPage" | "isFetching" | "isFetchNextPageError"
>;

/**
 * Loads a list's next page while the end of the list is in view. After a failure
 * nothing asks for the page again until Retry is pressed or `listKey` changes.
 * Returns the state that the list's `RetryFeedback` is drawn from.
 */
export function useNextPage<T>({
	query: { data, fetchNextPage, isFetching, isFetchNextPageError },
	hasNextPage,
	inView,
	listKey,
	listRef,
	fallbackFocusRef,
}: {
	query: PagedQuery<T>;
	hasNextPage: boolean;
	/** Whether the end of the list is in view. */
	inView: boolean;
	/** Changes when another list is shown, which leaves the failure behind. */
	listKey: string;
	/** The element whose children are the rows, each holding a button. */
	listRef: RefObject<HTMLElement | null>;
	/** Takes focus from Retry when the retried page has no rows. */
	fallbackFocusRef: RefObject<HTMLElement | null>;
}) {
	const pages = data?.pages ?? [];
	// A refetch of the listed pages clears `isFetchNextPageError`, so the failure
	// is held until the page arrives
	const [held, setHeld] = useState<{ listKey: string; pageCount: number }>();
	const heldHere = held?.listKey === listKey ? held : undefined;
	const failed =
		Boolean(isFetchNextPageError) ||
		(hasNextPage &&
			heldHere !== undefined &&
			pages.length <= heldHere.pageCount);
	if (isFetchNextPageError && heldHere?.pageCount !== pages.length) {
		setHeld({ listKey, pageCount: pages.length });
	} else if (!failed && held) {
		setHeld(undefined);
	}

	const state = useInlineRetry({
		failed,
		ready: !failed,
		isFetching: Boolean(isFetching),
		refetch: fetchNextPage,
		// The first appended row, which is where Retry was
		focusRef: {
			get current() {
				const rows = pages.reduce((count, { page }) => count + page.length, 0);
				const firstAppended = rows - (pages.at(-1)?.page.length ?? 0);
				return (
					listRef.current?.children[firstAppended]?.querySelector("button") ??
					fallbackFocusRef.current
				);
			},
		},
		resetKey: listKey,
	});

	// Waits out a refetch of the listed pages, which a page request would cancel
	useEffect(() => {
		if (inView && hasNextPage && !isFetching && !failed) {
			void fetchNextPage();
		}
	}, [failed, fetchNextPage, hasNextPage, inView, isFetching]);

	return state;
}
