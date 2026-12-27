import {
	keepPreviousData,
	onlineManager,
	useQuery,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
	type RetryableQuery,
	useQueriesRetry,
	useQueryRetry,
} from "@/hooks/use-inline-retry";
import { createTestQueryWrapper } from "@/test/query-client";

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

describe("useQueryRetry", () => {
	afterEach(() => {
		onlineManager.setOnline(true);
	});

	type Props = {
		queryKey: string;
		needed?: boolean;
		resetKey?: string;
		reportFailedRefetch?: boolean;
		/** An older result, as a child has until its parent renders the new one. */
		rendered?: RetryableQuery;
	};

	async function renderQuery({
		select,
		keepPrevious = false,
		...options
	}: Partial<Props> & {
		select?: (data: unknown) => unknown;
		keepPrevious?: boolean;
	} = {}) {
		// One load per query key, so an answer can't reach another key's request
		const loads: Record<string, ReturnType<typeof createLoad>> = {
			first: createLoad(),
			second: createLoad(),
		};
		const { wrapper } = createTestQueryWrapper();
		const initialProps: Props = { queryKey: "first", ...options };
		const { result, act, rerender } = await renderHook(
			(props: Props = initialProps) => {
				const query = useQuery({
					queryKey: [props.queryKey],
					queryFn: () => loads[props.queryKey].queryFn(),
					select,
					placeholderData: keepPrevious ? keepPreviousData : undefined,
				});
				const state = useQueryRetry(props.rendered ?? query, {
					focusRef: { current: target },
					needed: props.needed,
					resetKey: props.resetKey,
					reportFailedRefetch: props.reportFailedRefetch,
				});
				return {
					...state,
					query,
					flags: {
						status: query.status,
						fetchStatus: query.fetchStatus,
						isPlaceholderData: query.isPlaceholderData,
					},
				};
			},
			{ wrapper, initialProps },
		);
		// Stands in for the button that `RetryFeedback` draws.
		result.current.retryRef.current = retryButton;
		return {
			first: loads.first,
			second: loads.second,
			result,
			rerender: (props: Partial<Props>) =>
				rerender({ ...initialProps, ...props }),
			/** Presses Retry, and returns when that press has been dealt with. */
			press: async () => {
				let settled = Promise.resolve();
				await act(() => {
					settled = result.current.retry();
				});
				return { settled: () => act(() => settled) };
			},
			refetch: () => void result.current.query.refetch(),
			/** Waits until React Query reports these flags. */
			queryIs: (expected: Partial<typeof result.current.flags>) =>
				vi.waitFor(() => expect(result.current.flags).toMatchObject(expected)),
			/** What the view shows: nothing, the error or the loading message. */
			shows: (message: "none" | "error" | "loading", enabled = false) =>
				vi.waitFor(() => {
					const { failed, retrying, shown, busy } = result.current;
					expect({
						message: failed ? "error" : retrying ? "loading" : "none",
						shown,
						enabled: shown && !busy,
					}).toEqual({ message, shown: message !== "none", enabled });
				}),
		};
	}

	it("shows nothing during a first load, or once it has succeeded", async () => {
		const { first, queryIs, shows } = await renderQuery();
		await queryIs({ status: "pending", fetchStatus: "fetching" });
		await shows("none");

		first.succeed();

		await queryIs({ status: "success" });
		await shows("none");
	});

	it("shows nothing for a first load that is paused offline", async () => {
		onlineManager.setOnline(false);
		const { queryIs, shows } = await renderQuery();

		await queryIs({ status: "pending", fetchStatus: "paused" });
		await shows("none");
	});

	it("shows a failed first load, also while it is refetched without a press", async () => {
		const { first, queryIs, refetch, shows } = await renderQuery();
		first.fail();
		await shows("error", true);

		refetch();

		await queryIs({ status: "pending", fetchStatus: "fetching" });
		await shows("error");
		first.succeed();
		await queryIs({ status: "success" });
		await shows("none");
	});

	it("keeps showing a failed key while its refetch shows the previous key's data", async () => {
		const { first, second, queryIs, refetch, rerender, shows } =
			await renderQuery({ keepPrevious: true });
		first.succeed();
		await queryIs({ status: "success" });
		await rerender({ queryKey: "second" });
		await queryIs({ status: "success", isPlaceholderData: true });
		await shows("none");
		second.fail();
		await shows("error", true);

		refetch();

		await queryIs({
			status: "success",
			fetchStatus: "fetching",
			isPlaceholderData: true,
		});
		await shows("error");
	});

	it("counts a success that is selected to undefined as loaded, also when its refetch fails", async () => {
		const { first, press, queryIs, refetch, shows } = await renderQuery({
			select: () => undefined,
		});
		first.fail();
		await shows("error", true);
		await press();
		first.succeed(null);
		await queryIs({ status: "success" });
		await shows("none");

		refetch();
		await queryIs({ fetchStatus: "fetching" });
		first.fail();

		await queryIs({ status: "error" });
		await shows("none");
	});

	it("shows nothing when a query that has loaded fails to refetch", async () => {
		const { first, queryIs, refetch, shows } = await renderQuery();
		first.succeed();
		await queryIs({ status: "success" });

		refetch();
		await queryIs({ fetchStatus: "fetching" });
		first.fail();

		await queryIs({ status: "error", fetchStatus: "idle" });
		await shows("none");
	});

	it("shows a failed refetch until one succeeds, when asked to report it", async () => {
		const { first, press, queryIs, refetch, shows } = await renderQuery({
			reportFailedRefetch: true,
		});
		first.succeed();
		await queryIs({ status: "success" });
		refetch();
		await queryIs({ fetchStatus: "fetching" });
		first.fail();
		await shows("error", true);

		refetch();
		await queryIs({ status: "error", fetchStatus: "fetching" });
		await shows("error");
		first.fail();
		await shows("error", true);

		await press();
		await shows("loading");
		first.succeed();
		await queryIs({ status: "success" });
		await shows("none");
	});

	it("hides a failure while the query isn't needed, and shows it once it is", async () => {
		const { first, queryIs, rerender, shows } = await renderQuery({
			needed: false,
		});
		first.fail();
		await queryIs({ status: "error" });
		await shows("none");

		await rerender({ needed: true });
		await shows("error", true);

		await rerender({ needed: false });
		await shows("none");
	});

	it("drops a retry under way when it would be for something else", async () => {
		const { first, press, rerender, shows } = await renderQuery({
			resetKey: "first",
		});
		first.fail();
		await shows("error", true);
		await press();
		await shows("loading");

		await rerender({ resetKey: "second" });

		await shows("error");
	});

	it("keeps a new retry under way when one for an earlier key fails late", async () => {
		const { first, second, press, rerender, shows } = await renderQuery({
			resetKey: "first",
		});
		first.fail();
		await shows("error", true);
		const earlier = await press();
		await rerender({ queryKey: "second", resetKey: "second" });
		await shows("none");
		second.fail();
		await shows("error", true);
		await press();
		await shows("loading");

		first.fail();
		await earlier.settled();

		await shows("loading");
		second.fail();
		await shows("error", true);
	});

	it("offers nothing for a key that never failed, without being told that it changed", async () => {
		const { first, second, queryIs, rerender, shows } = await renderQuery();
		first.fail();
		await shows("error", true);

		await rerender({ queryKey: "second" });

		await queryIs({ status: "pending", fetchStatus: "fetching" });
		await shows("none");
		second.succeed();
		await queryIs({ status: "success" });
		await shows("none");
	});

	it("keeps a retry covered when it succeeds before its result reaches the view", async () => {
		const { first, press, queryIs, rerender, result, shows } =
			await renderQuery();
		first.fail();
		await shows("error", true);
		await rerender({ rendered: { ...result.current.query } });
		const retry = await press();

		first.succeed();
		await retry.settled();

		await queryIs({ status: "success" });
		await shows("loading");

		await rerender({ rendered: undefined });
		await shows("none");
	});

	it.each([
		{ focused: true, name: "moves focus once loaded when Retry has it" },
		{ focused: false, name: "leaves focus alone when Retry does not have it" },
	])("$name", async ({ focused }) => {
		const { first, press, shows } = await renderQuery();
		first.fail();
		await shows("error", true);
		if (focused) retryButton.focus();
		await press();
		await shows("loading");

		first.succeed();

		await shows("none");
		expect(document.activeElement === target).toBe(focused);
	});
});

describe("useQueriesRetry", () => {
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
