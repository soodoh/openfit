import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

/** The one destructive action; it keeps focus while pending and ignores repeat presses. */
export function DeleteButton({
	action,
	pending,
	onConfirm,
}: {
	action: string;
	pending: boolean;
	onConfirm: () => void;
}): ReactNode {
	return (
		<Button
			type="button"
			variant="destructive"
			aria-disabled={pending || undefined}
			className="aria-disabled:opacity-70"
			onClick={() => {
				if (!pending) onConfirm();
			}}
		>
			{pending ? (
				<>
					<Loader2 aria-hidden="true" className="animate-spin" />
					Deleting…
				</>
			) : (
				action
			)}
		</Button>
	);
}
