import Link from 'next/link'

import type { ButtonHTMLAttributes, ComponentProps, ComponentPropsWithoutRef, ReactNode } from 'react'

import { cn } from '../lib/cn'

type LinkProps = ComponentProps<typeof Link>

export function Eyebrow({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<'p'>) {
  return (
    <p
      className={cn('m-0 w-fit rounded-full border border-iconcat-line bg-card/85 px-3 py-2 text-xs! font-extrabold leading-none! text-primary uppercase', className)}
      {...props}
    >
      {children}
    </p>
  )
}

export function PrimaryButton({
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(buttonClassName(), 'disabled:cursor-not-allowed disabled:opacity-60', className)}
      type={type}
      {...props}
    />
  )
}

export function PrimaryLink({
  className,
  ...props
}: LinkProps) {
  return (
    <Link
      className={cn(buttonClassName(), className)}
      {...props}
    />
  )
}

export function SecondaryLink({
  className,
  ...props
}: LinkProps) {
  return (
    <Link
      className={cn(buttonClassName('secondary'), className)}
      {...props}
    />
  )
}

export function SegmentGroup({
  children,
  className,
  label,
}: {
  children: ReactNode
  className?: string
  label: string
}) {
  return (
    <div className={cn('grid grid-cols-2 gap-1 rounded-lg border border-iconcat-line bg-muted/20 p-1 max-mobile:w-full', className)} aria-label={label}>
      {children}
    </div>
  )
}

export function SegmentControlButton({
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn('min-w-0 cursor-pointer rounded-md border-0 bg-transparent px-2 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-primary/10 hover:text-primary aria-pressed:bg-primary/10 aria-pressed:text-primary disabled:cursor-not-allowed disabled:opacity-45', className)}
      type='button'
      {...props}
    />
  )
}

function buttonClassName(variant: 'primary' | 'secondary' = 'primary') {
  return cn(
    'inline-flex min-h-10.5 items-center justify-center rounded-lg border px-4 font-bold no-underline transition hover:-translate-y-px',
    variant === 'primary'
      ? 'border-[color-mix(in_oklab,var(--color-fd-primary)_74%,var(--color-fd-border))] bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,var(--color-fd-primary)_88%,black)]'
      : 'border-iconcat-line bg-card/75 text-foreground',
  )
}
