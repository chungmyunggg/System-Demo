import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

// iOS-style switch, 51x31.
const Switch = React.forwardRef(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      "inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full p-0.5",
      "bg-fill transition-colors duration-toggle data-[state=checked]:bg-success disabled:opacity-40",
      className
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb className="block size-[27px] rounded-full bg-white shadow-popover transition-transform duration-toggle ease-ios data-[state=checked]:translate-x-5" />
  </SwitchPrimitive.Root>
));
Switch.displayName = "Switch";

export { Switch };
