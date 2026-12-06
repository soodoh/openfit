import * as SwitchPrimitives from "@radix-ui/react-switch";
import * as React from "react";
import { cn } from "@/lib/utils";

const Switch = React.forwardRef<
	React.ComponentRef<typeof SwitchPrimitives.Root>,
	React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
	<SwitchPrimitives.Root
		className={cn(
			"tempo-touch-target tempo-focus group/switch peer inline-grid h-8 w-11 shrink-0 cursor-pointer place-items-center rounded-control disabled:cursor-not-allowed",
			className,
		)}
		{...props}
		ref={ref}
	>
		<span
			aria-hidden="true"
			className="pointer-events-none flex h-6 w-11 items-center rounded-full border border-input bg-muted px-0.5 group-data-[state=checked]/switch:bg-primary"
		>
			<SwitchPrimitives.Thumb className="block size-[18px] rounded-full bg-foreground data-[state=checked]:translate-x-[20px] data-[state=checked]:bg-primary-foreground group-data-disabled/switch:bg-muted-foreground" />
		</span>
	</SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
export default Switch;
