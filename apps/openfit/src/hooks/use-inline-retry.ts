import type { UseQueryResult } from "@tanstack/react-query";
import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * Whether a query has failed and still has nothing to show. Unlike `isError`,
 * this holds while such a query is refetched, which resets it to pending. A
 * successful response that `select` turns into `undefined` is not "nothing":
 * only `dataUpdatedAt` tells it apart from a query that never loaded.
 */
export function hasFailedWithoutData({
	data,
	dataUpdatedAt,
	errorUpdateCount,
}: Pick<UseQueryResult, "data" | "dataUpdatedAt" | "errorUpdateCount">) {
	// `data` still counts: placeholder data leaves `dataUpdatedAt` at 0
	return data === undefined && dataUpdatedAt === 0 && errorUpdateCount > 0;
}

/** What a failed load's message and retry button are drawn from. */
export type InlineRetryState = ReturnType<typeof useInlineRetry>;

/**
 * Keep the Retry button mounted while a view recovers, from a press or from a
 * refetch nobody asked for. Recovery moves focus only if Retry has it.
 */
export function useInlineRetry({
	failed,
	ready,
	isFetching,
	refetch,
	focusRef,
	resetKey,
	sharedRetryNeeded = false,
}: {
	/** Stays true while what failed is refetched. */
	failed: boolean;
	ready: boolean;
	isFetching: boolean;
	refetch: () => Promise<{ isSuccess: boolean }>;
	focusRef: RefObject<HTMLElement | null>;
	/** Changes when the retry would be for something else, which drops one in flight. */
	resetKey?: string;
	/** Another failure shows the same button next, so recovery alone leaves focus. */
	sharedRetryNeeded?: boolean;
}) {
	const retryRef = useRef<HTMLButtonElement>(null);
	// Tells a press from the ones before it, which may still be in flight
	const latestPress = useRef(0);
	const [pressed, setPressed] = useState(false);
	// A failure offers Retry, which stays through recovery until focus has moved
	const [offered, setOffered] = useState(failed);
	const stillOffered = failed || (offered && ready);
	const [offeredKey, setOfferedKey] = useState(resetKey);
	if (offeredKey !== resetKey) {
		setOfferedKey(resetKey);
		setPressed(false);
		setOffered(false);
	} else if (offered !== stillOffered) {
		setOffered(stillOffered);
	}
	const retrying = pressed || (offered && ready);

	useEffect(() => {
		if (!retrying || !ready || isFetching) return;
		const leaveFocus = sharedRetryNeeded && !pressed;
		if (!leaveFocus && document.activeElement === retryRef.current) {
			focusRef.current?.focus();
		}
		setPressed(false);
		setOffered(false);
	}, [focusRef, isFetching, pressed, ready, retrying, sharedRetryNeeded]);

	const retry = async () => {
		if (isFetching || retrying) return;
		setPressed(true);
		const press = ++latestPress.current;
		const result = await refetch().catch(() => null);
		if (press === latestPress.current && !result?.isSuccess) setPressed(false);
	};

	return {
		retryRef,
		failed: failed && !retrying,
		retrying,
		isFetching,
		retry,
	};
}

export type RetryableQuery = Pick<
	UseQueryResult,
	| "dataUpdatedAt"
	| "errorUpdateCount"
	| "isError"
	| "isFetching"
	| "isPlaceholderData"
	| "isSuccess"
	| "refetch"
>;

/** What a view that shows a query's data, loading and failure reads from it. */
export type ViewQuery<T> = RetryableQuery &
	Pick<UseQueryResult<T>, "data" | "isLoading" | "isPending">;

/**
 * `useInlineRetry` for a view whose error replaces its content, even content
 * loaded earlier. A refetch resets a query that never loaded to pending, or to
 * its placeholder, so `isError` alone would drop the error. `data` can't tell
 * either: a `select` may leave it undefined after a successful response.
 */
export function useQueryRetry(
	query: RetryableQuery,
	{
		focusRef,
		resetKey,
	}: { focusRef: RefObject<HTMLElement | null>; resetKey?: string },
) {
	const { retryRef, failed, retrying, retry } = useInlineRetry({
		failed:
			query.isError ||
			(query.dataUpdatedAt === 0 && query.errorUpdateCount > 0),
		ready: query.isSuccess && !query.isPlaceholderData,
		isFetching: query.isFetching,
		refetch: query.refetch,
		focusRef,
		resetKey,
	});
	return {
		/** Whether to show the error and its Retry, including while it recovers. */
		shown: failed || retrying,
		busy: query.isFetching || retrying,
		retryRef,
		retry,
	};
}

const hasLoaded = (query: RetryableQuery) => query.dataUpdatedAt > 0;

/**
 * One error and Retry for a view that needs several queries. Pass every query
 * it needs: Retry stays from the first failure until all of them have loaded.
 * A query that has ever succeeded has loaded, even if its `data` is undefined
 * or it is refetched, and one on its first load doesn't hold up the others'
 * retry. Unlike `useQueryRetry`, content loaded earlier outlives a failed refetch.
 */
export function useQueriesRetry(
	queries: readonly RetryableQuery[],
	{
		focusRef,
		resetKey,
	}: {
		/** Takes focus once everything has loaded, if Retry has it. */
		focusRef: RefObject<HTMLElement | null>;
		/** Changes when the retry would be for something else, which drops one in flight. */
		resetKey?: string;
	},
) {
	const retryRef = useRef<HTMLButtonElement>(null);
	// Tells a press from the ones before it, which may still be in flight
	const latestPress = useRef(0);
	// The queries a press asked for, known by their `refetch`: results are new objects
	const [pressed, setPressed] = useState<RetryableQuery["refetch"][]>([]);
	const [offered, setOffered] = useState(false);
	const [offeredKey, setOfferedKey] = useState(resetKey);

	const failedQueries = queries.filter(
		(query) => !hasLoaded(query) && query.errorUpdateCount > 0,
	);
	const anyFailed = failedQueries.length > 0;
	const ready = queries.every(hasLoaded);
	if (offeredKey !== resetKey) {
		setOfferedKey(resetKey);
		setPressed([]);
		setOffered(false);
	} else if (anyFailed && !offered) {
		setOffered(true);
	}
	// A query that failed after the press isn't covered by it, so its error shows
	const retrying = anyFailed
		? failedQueries.every((query) => pressed.includes(query.refetch))
		: offered;
	const isFetching = failedQueries.some((query) => query.isFetching);

	const recovered = offered && ready;
	useEffect(() => {
		if (!recovered) return;
		if (document.activeElement === retryRef.current) focusRef.current?.focus();
		setPressed([]);
		setOffered(false);
	}, [focusRef, recovered]);

	const retry = async () => {
		if (isFetching || retrying) return;
		const refetches = failedQueries.map((query) => query.refetch);
		setPressed(refetches);
		const press = ++latestPress.current;
		const results = await Promise.all(refetches.map((refetch) => refetch()));
		if (press !== latestPress.current) return;
		// A success may settle before `queries` shows it, so it stays covered until then
		setPressed(refetches.filter((_, index) => results[index].isSuccess));
	};

	return {
		retryRef,
		failed: anyFailed && !retrying,
		retrying,
		isFetching,
		retry,
		/** Whether every query has loaded. */
		ready,
		/** The queries that have failed and never loaded, also while they are refetched. */
		failedQueries,
	};
}
