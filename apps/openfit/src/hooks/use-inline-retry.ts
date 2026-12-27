import { type RefObject, useEffect, useRef, useState } from "react";

/** Keep the Retry button mounted while a picker recovers. A passive data update never moves focus. */
export function useInlineRetry({
	ready,
	isFetching,
	refetch,
	focusRef,
	resetKey,
}: {
	ready: boolean;
	isFetching: boolean;
	refetch: () => Promise<{ isSuccess: boolean }>;
	focusRef: RefObject<HTMLElement | null>;
	/** Changes when the retry would be for something else, which drops one in flight. */
	resetKey?: string;
}) {
	const retryRef = useRef<HTMLButtonElement>(null);
	const [retrying, setRetrying] = useState(false);
	const [retryingKey, setRetryingKey] = useState(resetKey);
	if (retryingKey !== resetKey) {
		setRetryingKey(resetKey);
		setRetrying(false);
	}

	useEffect(() => {
		if (!retrying || !ready || isFetching) return;
		if (document.activeElement === retryRef.current) focusRef.current?.focus();
		setRetrying(false);
	}, [focusRef, isFetching, ready, retrying]);

	const retry = async () => {
		if (isFetching || retrying) return;
		setRetrying(true);
		const result = await refetch().catch(() => null);
		if (!result?.isSuccess) setRetrying(false);
	};

	return { retryRef, retrying, retry };
}
