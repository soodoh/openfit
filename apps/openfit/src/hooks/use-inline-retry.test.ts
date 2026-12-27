import { useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import {
	hasFailedWithoutData,
	type RetryableQuery,
	useInlineRetry,
	useQueriesRetry,
} from "@/hooks/use-inline-retry";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";

describe("hasFailedWithoutData", () => {
	const failure = async () =>
		createJsonErrorResponse("Failed", { status: 500 });
	/** A successful "no workout", which the hook selects to `undefined`. */
	const noWorkout = async () => createJsonSuccessResponse(null);

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("reports a query that has only ever failed, also while it is refetched", async () => {
		const fetchMock = vi.fn(failure);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();
		const { result } = await renderHook(() => useCurrentSession(), { wrapper });
		await vi.waitFor(() => expect(result.current.isError).toBe(true));
		expect(hasFailedWithoutData(result.current)).toBe(true);

		fetchMock.mockReturnValue(new Promise(() => {}));
		void result.current.refetch();

		await vi.waitFor(() => expect(result.current.isPending).toBe(true));
		expect(hasFailedWithoutData(result.current)).toBe(true);
	});

	it("does not report a query whose successful response is selected to undefined as never loaded", async () => {
		const fetchMock = vi.fn(noWorkout);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper({
			defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
		});
		const { result } = await renderHook(() => useCurrentSession(), { wrapper });
		await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

		fetchMock.mockImplementation(failure);
		await result.current.refetch();

		await vi.waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.data).toBeUndefined();
		expect(hasFailedWithoutData(result.current)).toBe(false);
	});
});

describe("useInlineRetry", () => {
	it("keeps a new retry under way when one for an earlier key fails late", async () => {
		const earlier = Promise.withResolvers<{ isSuccess: boolean }>();
		const later = Promise.withResolvers<{ isSuccess: boolean }>();
		const refetch = vi
			.fn<() => Promise<{ isSuccess: boolean }>>()
			.mockReturnValueOnce(earlier.promise)
			.mockReturnValueOnce(later.promise);
		const focusRef = { current: null };
		const { result, rerender, act } = await renderHook(
			(props) =>
				useInlineRetry({
					failed: true,
					ready: false,
					isFetching: false,
					refetch,
					focusRef,
					resetKey: props?.resetKey,
				}),
			{ initialProps: { resetKey: "first" } },
		);
		await act(() => {
			void result.current.retry();
		});
		await rerender({ resetKey: "second" });
		await act(() => {
			void result.current.retry();
		});

		await act(async () => {
			earlier.resolve({ isSuccess: false });
			await earlier.promise;
		});

		expect(result.current.retrying).toBe(true);

		await act(async () => {
			later.resolve({ isSuccess: false });
			await later.promise;
		});

		expect(result.current.retrying).toBe(false);
		expect(result.current.failed).toBe(true);
	});
});

describe("useQueriesRetry", () => {
	/** A request that stays open until the test answers it, one answer per call. */
	function createLoad() {
		const calls: PromiseWithResolvers<unknown>[] = [];
		const queryFn = vi.fn(() => {
			const call = Promise.withResolvers<unknown>();
			calls.push(call);
			return call.promise;
		});
		return {
			queryFn,
			succeed: (data: unknown = "loaded") => calls.at(-1)?.resolve(data),
			fail: () => calls.at(-1)?.reject(new Error("Failed")),
		};
	}

	const retryButton = document.createElement("button");
	const target = document.createElement("button");

	beforeEach(() => {
		document.body.append(retryButton, target);
	});

	afterEach(() => {
		retryButton.remove();
		target.remove();
	});

	async function renderTwoQueries({
		select,
	}: {
		select?: (data: unknown) => unknown;
	} = {}) {
		const a = createLoad();
		const b = createLoad();
		const { queryClient, wrapper } = createTestQueryWrapper();
		const { result, act, rerender } = await renderHook(
			(props) => {
				const queryA = useQuery({
					queryKey: ["a"],
					queryFn: a.queryFn,
					select,
				});
				const queryB = useQuery({ queryKey: ["b"], queryFn: b.queryFn });
				const state = useQueriesRetry([queryA, queryB], {
					focusRef: { current: target },
					resetKey: props?.resetKey,
				});
				const { failedQueries } = state;
				return {
					...state,
					failedNames: [
						...(failedQueries.includes(queryA) ? ["a"] : []),
						...(failedQueries.includes(queryB) ? ["b"] : []),
					],
				};
			},
			{ wrapper, initialProps: { resetKey: "first" } },
		);
		// Stands in for the button that `RetryFeedback` draws.
		result.current.retryRef.current = retryButton;
		return {
			a,
			b,
			queryClient,
			rerender,
			press: () =>
				act(() => {
					void result.current.retry();
				}),
			refetch: (key: string) =>
				void queryClient.refetchQueries({ queryKey: [key] }),
			/** What the view shows: nothing, the error or the loading message. */
			shows: (expected: {
				message: "none" | "error" | "loading";
				/** Whether Retry can be pressed. */
				enabled?: boolean;
				failed?: string[];
			}) =>
				vi.waitFor(() => {
					const { failed, retrying, isFetching, failedNames } = result.current;
					expect({
						message: failed ? "error" : retrying ? "loading" : "none",
						enabled: (failed || retrying) && !isFetching && !retrying,
						failed: failedNames,
					}).toEqual({ enabled: false, failed: [], ...expected });
				}),
		};
	}

	it("offers nothing while the queries first load, or once they have", async () => {
		const { a, b, shows } = await renderTwoQueries();
		await shows({ message: "none" });

		a.succeed();
		b.succeed();

		await shows({ message: "none" });
	});

	it("shows the error again when a retry fails while another query is on its first load", async () => {
		const { a, b, press, shows } = await renderTwoQueries();
		a.fail();
		await shows({ message: "error", enabled: true, failed: ["a"] });

		await press();
		await shows({ message: "loading", failed: ["a"] });
		a.fail();

		await shows({ message: "error", enabled: true, failed: ["a"] });
		expect(a.queryFn).toHaveBeenCalledTimes(2);
		expect(b.queryFn).toHaveBeenCalledTimes(1);
	});

	it("shows a query that fails during another's retry, and offers a retry for it once that one succeeds", async () => {
		const { a, b, press, shows } = await renderTwoQueries();
		a.fail();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		await press();

		b.fail();
		await shows({ message: "error", failed: ["a", "b"] });
		a.succeed();
		await shows({ message: "error", enabled: true, failed: ["b"] });

		await press();
		await shows({ message: "loading", failed: ["b"] });
		b.succeed();

		await shows({ message: "none" });
		expect(a.queryFn).toHaveBeenCalledTimes(2);
		expect(b.queryFn).toHaveBeenCalledTimes(2);
	});

	it("keeps a focused Retry when a query recovers without a press, until the other has loaded", async () => {
		const { a, b, refetch, shows } = await renderTwoQueries();
		a.fail();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		retryButton.focus();

		refetch("a");
		await shows({ message: "error", failed: ["a"] });
		a.succeed();
		await shows({ message: "loading" });
		expect(document.activeElement).toBe(retryButton);

		b.succeed();

		await shows({ message: "none" });
		expect(document.activeElement).toBe(target);
	});

	it("offers Retry again when the query still loading fails after the other recovered", async () => {
		const { a, b, press, shows } = await renderTwoQueries();
		a.fail();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		await press();
		a.succeed();
		await shows({ message: "loading" });

		b.fail();

		await shows({ message: "error", enabled: true, failed: ["b"] });
	});

	it("leaves focus alone when Retry does not have it", async () => {
		const { a, b, press, shows } = await renderTwoQueries();
		a.fail();
		b.succeed();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		await press();

		a.succeed();

		await shows({ message: "none" });
		expect(document.activeElement).not.toBe(target);
	});

	it("neither waits for nor repeats the refetch of a query that has loaded", async () => {
		const { a, b, press, refetch, shows } = await renderTwoQueries();
		a.fail();
		b.succeed();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		retryButton.focus();
		refetch("b");
		await vi.waitFor(() => expect(b.queryFn).toHaveBeenCalledTimes(2));
		await shows({ message: "error", enabled: true, failed: ["a"] });

		await press();
		a.succeed();

		await shows({ message: "none" });
		expect(document.activeElement).toBe(target);
		expect(b.queryFn).toHaveBeenCalledTimes(2);
	});

	it("counts a success that is selected to undefined as loaded, also when its refetch fails", async () => {
		const { a, b, press, queryClient, refetch, shows } = await renderTwoQueries(
			{
				select: () => undefined,
			},
		);
		a.fail();
		b.succeed();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		await press();
		a.succeed(null);
		await shows({ message: "none" });

		refetch("a");
		await vi.waitFor(() => expect(a.queryFn).toHaveBeenCalledTimes(3));
		a.fail();

		await vi.waitFor(() =>
			expect(queryClient.getQueryState(["a"])?.status).toBe("error"),
		);
		await shows({ message: "none" });
	});

	it("doesn't show the error again when a retry succeeds before its result reaches the view", async () => {
		const retried = Promise.withResolvers<{ isSuccess: boolean }>();
		const refetch = vi.fn(() => retried.promise);
		const query = (loaded: boolean) =>
			({
				dataUpdatedAt: loaded ? 1 : 0,
				errorUpdateCount: 1,
				isFetching: false,
				refetch,
			}) as unknown as RetryableQuery;
		const focusRef = { current: null };
		// Like a child that gets its queries from a parent that hasn't rendered yet.
		const { result, act, rerender } = await renderHook(
			(props) => useQueriesRetry([query(props?.loaded ?? false)], { focusRef }),
			{ initialProps: { loaded: false } },
		);
		await act(() => {
			void result.current.retry();
		});

		await act(async () => {
			retried.resolve({ isSuccess: true });
			await retried.promise;
		});

		expect(result.current.failed).toBe(false);
		expect(result.current.retrying).toBe(true);

		await rerender({ loaded: true });

		expect(result.current.retrying).toBe(false);
	});

	it("drops a retry under way when it would be for something else", async () => {
		const { a, press, rerender, shows } = await renderTwoQueries();
		a.fail();
		await shows({ message: "error", enabled: true, failed: ["a"] });
		await press();
		await shows({ message: "loading", failed: ["a"] });

		await rerender({ resetKey: "second" });

		await shows({ message: "error", failed: ["a"] });
	});
});
