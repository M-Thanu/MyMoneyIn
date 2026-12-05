import type { ButtonHTMLAttributes } from "react";
import { cva } from "class-variance-authority";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
export const buttonVariants = cva("button", {
  variants: {
    variant: {
      primary: "button-primary",
      outline: "button-outline",
      ghost: "button-ghost",
      gold: "button-gold",
    },
  },
  defaultVariants: { variant: "primary" },
});
export function Button({
  className,
  variant,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "gold";
}) {
  return (
    <button
      data-slot="button"
      type={type}
      className={twMerge(clsx(buttonVariants({ variant }), className))}
      {...props}
    />
  );
}
