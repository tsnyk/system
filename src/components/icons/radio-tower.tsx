import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number | string;
  strokeWidth?: number | string;
  title?: string;
};

export function RadioTower({ size = 24, strokeWidth = 2, title, ...props }: IconProps) {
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
      <path d="M12 13L8 21M12 13L16 21M12 9H12.01M15 6C16.65685 7.65685 16.65685 10.34315 15 12M18 3C21.31371 6.31371 21.31371 11.68629 18 15M9 12C7.34315 10.34315 7.34315 7.65685 9 6M6 15C2.68629 11.68629 2.68629 6.31371 6 3" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
