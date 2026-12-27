import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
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
