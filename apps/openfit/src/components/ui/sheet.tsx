import * as React from "react";
import {
	DialogSurface,
	Dialog as Sheet,
	DialogClose as SheetClose,
	DialogDescription as SheetDescription,
	DialogFooter as SheetFooter,
	DialogHeader as SheetHeader,
	DialogOverlay as SheetOverlay,
	DialogPortal as SheetPortal,
	DialogTitle as SheetTitle,
	DialogTrigger as SheetTrigger,
} from "@/components/ui/dialog";

const SheetContent = React.forwardRef<
	React.ComponentRef<typeof DialogSurface>,
	React.ComponentPropsWithoutRef<typeof DialogSurface>
>(({ side = "right", ...props }, ref) => (
	<DialogSurface side={side} {...props} ref={ref} />
));
SheetContent.displayName = "SheetContent";

export {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetOverlay,
	SheetPortal,
	SheetTitle,
	SheetTrigger,
};
