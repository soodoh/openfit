import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as React from "react";
import { buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = React.forwardRef<
	React.ComponentRef<typeof DialogPrimitive.Trigger>,
	React.ComponentPropsWithoutRef<typeof DialogPrimitive.Trigger>
>(({ onClick, ...props }, ref) => (
	<DialogPrimitive.Trigger
		ref={ref}
		{...props}
		onClick={(event) => {
			onClick?.(event);
			// WebKit does not focus buttons clicked with a pointer.
			if (!event.defaultPrevented)
				event.currentTarget.focus({ preventScroll: true });
		}}
	/>
));
DialogTrigger.displayName = "DialogTrigger";
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;
const DialogOverlay = React.forwardRef<
	React.ComponentRef<typeof DialogPrimitive.Overlay>,
	React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
	<DialogPrimitive.Overlay
		ref={ref}
		className={cn(
			"fixed inset-0 z-50 bg-black/60 tempo-overlay-enter tempo-backdrop-exit",
			className,
		)}
		{...props}
	/>
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;
type Edge = "top" | "right" | "bottom" | "left";

type DialogContentProps = React.ComponentPropsWithoutRef<
	typeof DialogPrimitive.Content
> & {
	mobile?: "short" | "tall";
	/** Require an explicit Close or Cancel while this task has unsaved changes. */
	dirty?: boolean;
	/** Supply a stable control when opening from a menu or replacing the trigger. */
	returnFocusRef?: React.RefObject<HTMLElement | null>;
};

const DialogSurface = React.forwardRef<
	React.ComponentRef<typeof DialogPrimitive.Content>,
	DialogContentProps & { side?: Edge }
>(
	(
		{
			className,
			children,
			mobile = "short",
			side,
			dirty = false,
			returnFocusRef,
			onEscapeKeyDown,
			onPointerDownOutside,
			onOpenAutoFocus,
			onCloseAutoFocus,
			...props
		},
		ref,
	) => {
		const opener = React.useRef<HTMLElement | null>(null);
		const setSurface = React.useCallback(
			(node: HTMLDivElement | null) => {
				if (!node) return;
				const cleanRef =
					typeof ref === "function"
						? (ref as React.RefCallback<HTMLDivElement>)(node)
						: undefined;
				if (ref && typeof ref !== "function") ref.current = node;
				// dvh accounts for browser chrome, but not an overlaying soft keyboard.
				const viewport = window.visualViewport;
				const sync = () => {
					if (viewport?.scale !== 1) return;
					node.style.setProperty(
						"--tempo-viewport-height",
						`${viewport.height}px`,
					);
					node.style.setProperty(
						"--tempo-viewport-top",
						`${viewport.offsetTop}px`,
					);
				};
				sync();
				viewport?.addEventListener("resize", sync);
				viewport?.addEventListener("scroll", sync);
				return () => {
					viewport?.removeEventListener("resize", sync);
					viewport?.removeEventListener("scroll", sync);
					if (typeof ref === "function") {
						if (cleanRef) cleanRef();
						else ref(null);
					} else if (ref) ref.current = null;
				};
			},
			[ref],
		);
		return (
			<DialogPortal>
				<DialogOverlay />
				<DialogPrimitive.Content
					ref={setSurface}
					className={cn(
						"tempo-dialog tempo-overlay-enter fixed z-50 grid content-start max-w-lg gap-4 border bg-popover p-6 shadow-raised overflow-y-auto",
						className,
					)}
					data-side={side}
					data-mobile={mobile}
					data-dirty={dirty || undefined}
					onOpenAutoFocus={(event) => {
						opener.current =
							document.activeElement instanceof HTMLElement
								? document.activeElement
								: null;
						onOpenAutoFocus?.(event);
						// Opening a sheet should not summon the touch keyboard on its own.
						if (
							!event.defaultPrevented &&
							matchMedia("(any-pointer: coarse)").matches
						) {
							const close = (
								event.target as HTMLElement
							).querySelector<HTMLElement>("[data-dialog-close]");
							if (close) {
								event.preventDefault();
								close.focus({ preventScroll: true });
							}
						}
					}}
					onCloseAutoFocus={(event) => {
						onCloseAutoFocus?.(event);
						if (event.defaultPrevented) return;
						for (const target of [returnFocusRef?.current, opener.current]) {
							if (!target?.isConnected || target === document.body) continue;
							target.focus({ preventScroll: true });
							if (document.activeElement === target) {
								event.preventDefault();
								return;
							}
						}
						// First let Radix restore its Trigger (e.g. a WebKit touch opener).
						queueMicrotask(() => {
							if (document.activeElement !== document.body) return;
							const closes = document.querySelectorAll<HTMLElement>(
								"[data-dialog-close]",
							);
							const fallback =
								closes[closes.length - 1] ??
								document.querySelector<HTMLElement>(
									"[data-overlay-focus-fallback]",
								);
							fallback?.focus({ preventScroll: true });
						});
					}}
					onEscapeKeyDown={(event) => {
						onEscapeKeyDown?.(event);
						if (dirty) event.preventDefault();
					}}
					onPointerDownOutside={(event) => {
						onPointerDownOutside?.(event);
						if (dirty) event.preventDefault();
					}}
					{...props}
				>
					{children}
					<DialogPrimitive.Close
						data-dialog-close=""
						className={cn(
							buttonVariants({ variant: "ghost", size: "sm" }),
							"absolute end-2 top-2 z-10",
						)}
					>
						{dirty ? "Cancel edits" : "Close"}
					</DialogPrimitive.Close>
				</DialogPrimitive.Content>
			</DialogPortal>
		);
	},
);
DialogSurface.displayName = "DialogSurface";
const DialogContent = DialogSurface;
const DialogHeader = ({
	className,
	...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
	<div
		className={cn(
			"tempo-dialog-header flex flex-col space-y-1.5 text-start",
			className,
		)}
		{...props}
	/>
);
DialogHeader.displayName = "DialogHeader";
const DialogFooter = ({
	className,
	...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
	<div
		className={cn(
			"flex shrink-0 flex-wrap items-center justify-end gap-2",
			className,
		)}
		{...props}
	/>
);
DialogFooter.displayName = "DialogFooter";
const DialogTitle = React.forwardRef<
	React.ComponentRef<typeof DialogPrimitive.Title>,
	React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
	<DialogPrimitive.Title
		ref={ref}
		className={cn(
			"text-lg font-semibold leading-none tracking-tight",
			className,
		)}
		{...props}
	/>
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;
const DialogDescription = React.forwardRef<
	React.ComponentRef<typeof DialogPrimitive.Description>,
	React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
	<DialogPrimitive.Description
		ref={ref}
		className={cn("text-sm text-muted-foreground", className)}
		{...props}
	/>
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogOverlay,
	DialogPortal,
	DialogSurface,
	DialogTitle,
	DialogTrigger,
};
