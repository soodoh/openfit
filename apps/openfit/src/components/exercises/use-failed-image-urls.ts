import { useCallback, useState } from "react";

export function useFailedImageUrls(): {
	hasFailed: (url: string | null | undefined) => boolean;
	markFailed: (url: string) => void;
} {
	const [failedUrls, setFailedUrls] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const hasFailed = useCallback(
		(url: string | null | undefined) => Boolean(url && failedUrls.has(url)),
		[failedUrls],
	);
	const markFailed = useCallback((url: string) => {
		setFailedUrls((current) =>
			current.has(url) ? current : new Set(current).add(url),
		);
	}, []);
	return { hasFailed, markFailed };
}
