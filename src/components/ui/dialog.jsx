import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-backdrop data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = "DialogOverlay";

// variant="dialog": centered, max 480px (desktop).
// variant="alert": centered, max 320px, for destructive confirmations.
// variant="sheet": bottom sheet with grabber (mobile); translucent material.
const contentVariants = cva("fixed z-50 text-label focus:outline-none", {
  variants: {
    variant: {
      dialog:
        "left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-raised p-5 shadow-popover data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out",
      alert:
        "left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-raised p-5 text-center shadow-popover data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out",
      sheet:
        "inset-x-0 bottom-0 max-h-[90dvh] overflow-auto rounded-t-lg bg-raised p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-popover data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out"
    }
  },
  defaultVariants: { variant: "dialog" }
});

const DialogContent = React.forwardRef(({ className, variant, children, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogOverlay />
    <DialogPrimitive.Content ref={ref} className={cn(contentVariants({ variant }), className)} {...props}>
      {variant === "sheet" && (
        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-9 rounded-full bg-label-3" />
      )}
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = "DialogContent";

const DialogHeader = ({ className, ...props }) => (
  <div className={cn("mb-4 flex flex-col gap-1", className)} {...props} />
);

const DialogFooter = ({ className, ...props }) => (
  <div className={cn("mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("text-headline", className)} {...props} />
));
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-footnote text-label-2", className)} {...props} />
));
DialogDescription.displayName = "DialogDescription";

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription
};
