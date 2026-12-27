import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";

/** Shown where a page would otherwise have to guess who is visiting. */
export function SessionCheckError() {
	const { retrySessionCheck } = useAuth();

	return (
		<main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:px-6">
			<div role="alert" className="flex flex-col gap-2">
				<h1 className="text-tempo-title">We couldn’t check your session</h1>
				<p className="text-sm text-muted-foreground">
					OpenFit can’t tell whether you’re signed in. Check your connection and
					try again.
				</p>
			</div>
			<Button type="button" onClick={retrySessionCheck}>
				Try again
			</Button>
		</main>
	);
}
