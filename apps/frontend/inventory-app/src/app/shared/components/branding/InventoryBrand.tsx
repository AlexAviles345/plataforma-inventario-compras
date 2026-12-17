import type { SVGProps } from 'react';

type BrandSize = 'sm' | 'md';

export function InventoryBrandMark({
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
      <rect width="64" height="64" rx="15" fill="#245b43" />
      <path d="m32 9 14 8-14 8-14-8z" fill="#efb83f" />
      <path d="m18 19 11 6v14l-11-6z" fill="#f8faf7" />
      <path d="m46 19-11 6v14l11-6z" fill="#dfe9e1" />
      <path d="m16 36 12 7-12 7-8-5V41z" fill="#f8faf7" />
      <path d="m48 36 8 5v4l-8 5-12-7z" fill="#f8faf7" />
      <path d="m32 27 3-2v14l-3 2-3-2V25z" fill="#ffffff" />
    </svg>
  );
}

export function InventoryBrandLockup({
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
      <InventoryBrandMark
        className={`${size === 'md' ? 'size-10' : 'size-9'} shrink-0 ${markClassName}`}
      />
      <span className="min-w-0">
        <span
          className={`block truncate font-semibold tracking-tight ${size === 'md' ? 'text-base' : 'text-sm'} ${inverted ? 'text-white' : 'text-ink'}`}
        >
          TechDistribution
        </span>
        <span
          className={`mt-0.5 block truncate text-[11px] ${inverted ? 'text-white/55' : 'text-muted'}`}
        >
          Inventario · Almacén
        </span>
      </span>
    </span>
  );
}
