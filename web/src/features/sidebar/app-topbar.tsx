"use client";

import { usePathname } from "next/navigation";

import { BrandMark } from "./brand-mark";
import { NavAuth } from "./nav-auth";
import { pageTitleFor } from "./nav-items";
import { NotificationsBell } from "./notifications";
import { SearchPalette, type SearchCourse, type SearchResume } from "./search-palette";
import { StreakChip } from "./streak-chip";

// N00 top bar: a sticky glass strip over the page. Desktop shows the page you
// are on at the left; phones show the brand there instead (the sidebar is
// gone below md). Search, the day streak, notifications and the account
// menu sit at the right on both.
export function AppTopbar({
  isStaff,
  courses,
  resume = null,
  access,
}: {
  isStaff: boolean;
  courses: SearchCourse[];
  resume?: SearchResume | null;
  /** The account card's Access row, e.g. "Until 30 Mar 2027". */
  access?: string;
}) {
  const pathname = usePathname();
  const title = pageTitleFor(pathname);

  return (
    <header
      data-testid="app-topbar"
      className="sticky top-0 z-30 flex min-h-[60px] items-center gap-1 border-b border-foreground/[0.06] bg-background/80 py-2 pr-3 pl-4 backdrop-blur-[16px] backdrop-saturate-[1.6] md:min-h-16 md:gap-1.5 md:py-2.5 md:pr-6 md:pl-8"
    >
      <BrandMark className="mr-auto md:hidden" />
      <p className="mr-auto hidden h-6 overflow-hidden text-[15px] leading-6 font-semibold tracking-[-0.01em] text-foreground md:block">
        {/* Keyed on the title so each page change slides the new name in. */}
        <span key={title} className="block animate-title-in motion-reduce:animate-none">
          {title}
        </span>
      </p>
      <SearchPalette isStaff={isStaff} courses={courses} resume={resume} />
      <StreakChip />
      <NotificationsBell courses={courses} />
      <div className="ml-1">
        <NavAuth access={access} />
      </div>
    </header>
  );
}
