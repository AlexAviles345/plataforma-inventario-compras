import type { SVGProps } from 'react';

type BrandSize = 'sm' | 'md';

export function PurchasesBrandMark({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <rect width="64" height="64" rx="15" fill="#202741" />
      <path
        d="M13.5 14.5h27v27h-27z"
        fill="none"
        stroke="#f8fafc"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M28.5 28.5h22v22h-22z"
        fill="#202741"
        stroke="#7c5ce1"
        strokeWidth="7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PurchasesBrandLockup({
  className = '',
  markClassName = '',
  inverted = false,
  size = 'sm',
}: {
  className?: string;
  markClassName?: string;
  inverted?: boolean;
  size?: BrandSize;
}) {
  return (
    <span className={`flex min-w-0 items-center gap-3 ${className}`}>
      <PurchasesBrandMark
        className={`${size === 'md' ? 'size-10' : 'size-9'} shrink-0 ${markClassName}`}
      />
      <span className="min-w-0">
        <span
          className={`block truncate font-semibold tracking-tight ${size === 'md' ? 'text-base' : 'text-sm'} ${inverted ? 'text-white' : 'text-ink'}`}
        >
          TechDistribution
        </span>
        <span
          className={`mt-0.5 block truncate text-[11px] font-medium ${inverted ? 'text-white/55' : 'text-muted'}`}
        >
          Compras
        </span>
      </span>
    </span>
  );
}
