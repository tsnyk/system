import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number | string;
  strokeWidth?: number | string;
  title?: string;
};

export function Trash({ size = 24, strokeWidth = 2, title, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <path d="M6 6V19C6 20.10457 6.89543 21 8 21H16C17.10457 21 18 20.10457 18 19V6M4 6H20M8 6V5C8 3.89543 8.89543 3 10 3H14C15.10457 3 16 3.89543 16 5V6" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
