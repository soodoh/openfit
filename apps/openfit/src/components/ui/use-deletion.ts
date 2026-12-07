import { useEffect, useState } from "react";

/**
 * Runs one confirmed deletion at a time. While it is pending the caller holds Cancel and
 * dismissal; a failure keeps the confirmation open with `error`.
 */
export function useDeletion({
	onConfirm,
	onDeleted,
	describeFailure,
	onPendingChange,
}: {
	onConfirm: () => Promise<unknown>;
	onDeleted: () => void;
	describeFailure: (failure: unknown) => string;
	onPendingChange?: (pending: boolean) => void;
}) {
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string>();
	useEffect(() => {
		onPendingChange?.(pending);
	}, [pending, onPendingChange]);
	const confirm = async () => {
		if (pending) return;
		setPending(true);
		setError(undefined);
		try {
			await onConfirm();
			setPending(false);
			onDeleted();
		} catch (failure) {
			setPending(false);
			setError(describeFailure(failure));
		}
	};
	return { pending, error, confirm, clearError: () => setError(undefined) };
}
