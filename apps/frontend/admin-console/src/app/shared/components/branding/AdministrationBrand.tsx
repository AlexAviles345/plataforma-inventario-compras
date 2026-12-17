import type { SVGProps } from 'react';

import { cn } from '@shared/utils/cn';

type BrandSize = 'sm' | 'md';

export function AdministrationBrandMark({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...props}
    >
      <rect width="64" height="64" rx="15" fill="#0b2447" />
      <path d="M8 15h31l-8 9h-7v25h-9V24H8z" fill="#f8fafc" />
      <path d="M35 15h9l14 17-14 17H31l15-17z" fill="#14c8b8" />
      <path d="m39 24 7 8-7 8h-8l7-8-7-8z" fill="#0b2447" />
    </svg>
  );
}

export function AdministrationBrandLockup({
  className,
  markClassName,
  inverted = false,
  size = 'sm',
}: {
  className?: string;
  markClassName?: string;
  inverted?: boolean;
  size?: BrandSize;
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-3', className)}>
      <AdministrationBrandMark
        className={cn(size === 'md' ? 'size-10' : 'size-9', markClassName)}
      />
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate font-semibold tracking-tight',
            size === 'md' ? 'text-base' : 'text-sm',
            inverted ? 'text-white' : 'text-foreground',
          )}
        >
          TechDistribution
        </span>
        <span
          className={cn(
            'mt-0.5 block truncate text-[11px]',
            inverted ? 'text-slate-400' : 'text-muted-foreground',
          )}
        >
          Administración
        </span>
      </span>
    </span>
  );
}
