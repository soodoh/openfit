import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import type { ReactNode } from "react";
import { useState } from "react";

const BROWSER_GC_TIME_MS = 5 * 60 * 1000;

export function createQueryClient(
	isServer = typeof window === "undefined",
): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				// Keep data fresh for 1 minute
				staleTime: 60 * 1000,
				// Avoid scheduling ref'd GC timers during SSR so per-request clients
				// do not retain memory or keep the server event loop alive on shutdown.
				gcTime: isServer ? Number.POSITIVE_INFINITY : BROWSER_GC_TIME_MS,
				// Retry failed requests 3 times
				retry: 3,
				// Don't refetch on window focus in development
				refetchOnWindowFocus: import.meta.env.PROD,
			},
			mutations: {
				// The default holds an offline mutation until reconnect without
				// rejecting it, so the caller can't say that nothing was saved.
				networkMode: "always",
				// A request whose response was lost may have been saved, so repeating
				// a create can save it twice. A retry is also held while the app is in
				// the background and sent later. A hook that opts in must say why
				// both are safe for its request.
				retry: false,
			},
		},
	});
}

type QueryProviderProps = {
	children: ReactNode;
};
export function QueryProvider({ children }: QueryProviderProps) {
	const [queryClient] = useState(() => createQueryClient());
	return (
		<QueryClientProvider client={queryClient}>
			{children}
			<ReactQueryDevtools initialIsOpen={false} />
		</QueryClientProvider>
	);
}

export default QueryProvider;
