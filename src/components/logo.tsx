import Link from "next/link";
import { cn } from "@/lib/utils";

/** An eye, what it sees, and the door in its view. */
export const Logo = ({ className, short }: { className?: string; short?: boolean }) => (
  <Link prefetch={false} href="/" aria-label="CogniPath-ETH, front page" className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
    <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
      <path d="M6 23 27 9v14Z" fill="var(--color-flow)" fillOpacity="0.3" />
      <path d="M27 7.5v17" stroke="var(--color-flow)" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="6" cy="23" r="3.6" fill="currentColor" />
    </svg>
    <span className={cn("whitespace-nowrap", short && "max-md:sr-only")}>CogniPath-ETH</span>
  </Link>
);
