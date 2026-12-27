import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";

/**
 * Shown where a page would otherwise have to guess who is visiting. Keep it
 * mounted while `sessionCheckRetrying`, so that Retry keeps focus.
 */
export function SessionCheckError() {
	const { sessionCheckRetrying, retrySessionCheck } = useAuth();
	const [wasRetrying, setWasRetrying] = useState(sessionCheckRetrying);
	const [failedAgain, setFailedAgain] = useState(0);
	if (wasRetrying !== sessionCheckRetrying) {
		setWasRetrying(sessionCheckRetrying);
		// Still mounted once a check ends, so it failed
		if (wasRetrying) setFailedAgain((count) => count + 1);
	}

	return (
		<main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:px-6">
			{/* A new alert for each repeated failure, so that it is announced */}
			<div key={failedAgain} role="alert" className="flex flex-col gap-2">
				<h1 className="text-tempo-title">We couldn’t check your session</h1>
				<p className="text-sm text-muted-foreground">
					OpenFit can’t tell whether you’re signed in. Check your connection and
					try again.
				</p>
			</div>
			<Button
				type="button"
				aria-disabled={sessionCheckRetrying}
				className="aria-disabled:opacity-70"
				onClick={() => {
					if (!sessionCheckRetrying) void retrySessionCheck();
				}}
			>
				{sessionCheckRetrying ? (
					<>
						<Loader2 aria-hidden="true" className="animate-spin" />
						Checking…
					</>
				) : (
					"Try again"
				)}
			</Button>
		</main>
	);
}
