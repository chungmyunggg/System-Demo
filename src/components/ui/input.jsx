import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      "h-11 w-full rounded-sm bg-fill px-3 text-body text-label placeholder:text-label-2",
      "transition-colors duration-toggle disabled:cursor-not-allowed disabled:opacity-40",
      "aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export { Input };
