import * as React from "react"
import { cn } from "cn"

/** A native range input with a glass thumb. `value` is needed: it says how much of the track is filled. */
function Slider({
  className,
  style,
  value,
  min = 0,
  max = 100,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "value" | "min" | "max"> & {
  value: number
  min?: number
  max?: number
}) {
  const filled = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
  return (
    <input
      type="range"
      data-slot="slider"
      min={min}
      max={max}
      value={value}
      className={cn(
        "liquid-range h-11 w-full min-w-0 cursor-pointer rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      style={{ "--filled": filled, ...style } as React.CSSProperties}
      {...props}
    />
  )
}

export { Slider }
