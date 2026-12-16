"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@robosim/ui/lib/utils";

/**
 * A short row of mutually exclusive choices, all visible at once (a radio group drawn as joined
 * buttons). Arrow keys move between choices; the chosen one lights up like a live channel.
 */
function Segmented({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="segmented"
      orientation="horizontal"
      className={cn(
        "inline-flex h-(--control-h) items-stretch gap-px rounded-md border border-input bg-canvas p-px",
        className,
      )}
      {...props}
    />
  );
}

function SegmentedItem({
  className,
  children,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Item> & { children: ReactNode }) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="segmented-item"
      className={cn(
        "inline-flex flex-1 items-center justify-center gap-1 rounded-[calc(var(--radius-md)-2px)] px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground",
        "transition-[color,background-color,box-shadow] duration-(--duration-fast) ease-(--ease-out)",
        "hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1",
        "disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
        "data-[state=checked]:bg-brand-soft data-[state=checked]:text-foreground data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-brand)]",
        className,
      )}
      {...props}
    >
      {children}
    </RadioGroupPrimitive.Item>
  );
}

export { Segmented, SegmentedItem };
