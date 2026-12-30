import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * Buttons are pills, 40px tall (44px hit area on touch screens via `touch-target`).
 * Liquid glass: lit edges, a highlight below the mouse, and they give way when pressed. Hover is a light tint. `default` is the solid accent button for the main action; `glass`
 * is for floating buttons over content.
 */
const buttonVariants = cva(
  "group/button touch-target relative inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap liquid-press outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "liquid-light bg-primary text-primary-foreground shadow-(--liquid-control) hover:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_10%)] aria-expanded:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_10%)]",
        outline:
          "liquid-light border-border bg-card/80 shadow-(--liquid-control) hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_5%)] hover:text-foreground aria-expanded:bg-[color-mix(in_oklch,var(--card),var(--foreground)_5%)] aria-expanded:text-foreground dark:border-input",
        secondary:
          "liquid-light bg-secondary shadow-(--liquid-control) text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_6%)] aria-expanded:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_6%)]",
        ghost:
          "hover:bg-foreground/6 hover:text-foreground aria-expanded:bg-foreground/6 aria-expanded:text-foreground",
        destructive:
          "liquid-light bg-destructive/10 shadow-(--liquid-control) text-destructive hover:bg-destructive/16 focus-visible:ring-destructive/30 dark:bg-destructive/20 dark:hover:bg-destructive/28 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
        glass:
          "glass liquid-light text-foreground hover:bg-[color-mix(in_oklch,var(--glass),var(--foreground)_8%)] aria-expanded:bg-[color-mix(in_oklch,var(--glass),var(--foreground)_8%)]",
      },
      size: {
        default:
          "h-10 gap-2 px-4 has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
        xs: "h-7 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 gap-1.5 px-3 text-[0.8125rem] has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-10",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
