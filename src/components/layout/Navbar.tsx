"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Navbar() {
  const pathname = usePathname();

  const isPlatform = pathname === "/";
  const isTestLab =
    pathname.startsWith("/test") ||
    pathname.startsWith("/run") ||
    pathname.startsWith("/result");

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[rgba(112,149,219,0.14)] bg-[#050714]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
        <Link
          href="/"
          id="nav-logo-link"
          className="group flex shrink-0 items-baseline gap-2 focus:outline-none"
        >
          <span className="text-base font-bold tracking-[0.18em] text-[#58b9ff] transition-colors group-hover:text-[#84cdff]">
            ACT
          </span>
          <span className="hidden text-[0.68rem] font-semibold tracking-[0.25em] text-[#e9eef9] min-[440px]:inline">
            AGENTCRASHTEST
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex items-center gap-4 sm:gap-8"
        >
          <Link
            href="/"
            id="nav-platform-link"
            className={`whitespace-nowrap text-[0.65rem] font-medium tracking-[0.2em] uppercase transition-colors sm:text-[0.68rem] sm:tracking-[0.22em] ${
              isPlatform
                ? "text-white"
                : "text-[#8d9ec0] hover:text-white"
            }`}
          >
            Platform
          </Link>
          <Link
            href="/test"
            id="nav-test-library-link"
            className={`whitespace-nowrap text-[0.65rem] font-medium tracking-[0.2em] uppercase transition-colors sm:text-[0.68rem] sm:tracking-[0.22em] ${
              isTestLab
                ? "text-white"
                : "text-[#8d9ec0] hover:text-white"
            }`}
          >
            Test Library
          </Link>
          <Link
            href="/test#how-it-works"
            id="nav-docs-link"
            className="hidden whitespace-nowrap text-[0.68rem] font-medium tracking-[0.22em] text-[#8d9ec0] uppercase transition-colors hover:text-white md:inline-block"
          >
            Documentation
          </Link>
          <span className="act-pill act-pill-blue hidden sm:inline-flex">
            Beta
          </span>
        </nav>
      </div>
    </header>
  );
}
