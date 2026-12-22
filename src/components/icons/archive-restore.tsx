import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number | string;
  strokeWidth?: number | string;
  title?: string;
};

export function ArchiveRestore({ size = 24, strokeWidth = 2, title, ...props }: IconProps) {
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
      <path d="M3 6C3 4.89543 3.89543 4 5 4H19C20.10457 4 21 4.89543 21 6C21 7.10457 20.10457 8 19 8H5C3.89543 8 3 7.10457 3 6ZM5 8V18C5 19.10457 5.89543 20 7 20H17C18.10457 20 19 19.10457 19 18V8M15 14L12 11L9 14M12 11V17" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
