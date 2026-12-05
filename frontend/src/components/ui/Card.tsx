import type { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

// The shadcn Card primitive with the project's financial theme.
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="card" className={twMerge("card", className)} {...props} />
  );
}
