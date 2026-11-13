"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Popover } from "@base-ui/react/popover";
import { BellIcon } from "@/shared/ui/n00-icons";

import { CourseThumb } from "@/features/dashboard/home/course-thumb";
import { cn } from "@/shared/utils/cn";
import type { SearchCourse } from "./search-palette";

// N00's notification bell: a red dot while anything is unread, a list in a
// popover, and "Mark all read". The platform sends no notifications yet, so
// the list is SAMPLE data built around the learner's real course names and
// tagged "Sample". Read state is a per-browser convenience (localStorage).

export interface SampleNotification {
  id: string;
  title: string;
  detail: string;
  when: string;
  href: string;
  unread: boolean;
  course: SearchCourse | null;
}

/** The mockup's three notifications, written around the learner's courses. */
export function sampleNotifications(courses: SearchCourse[]): SampleNotification[] {
  const pick = (i: number) => courses[i] ?? courses[courses.length - 1] ?? null;
  const items: SampleNotification[] = [];
  const a = pick(1);
  const b = courses.find((c) => c.expired) ?? pick(3);
  const c = pick(2);
  if (a) {
    items.push({
      id: "sample-new-lesson",
      title: `New lesson in ${a.title}`,
      detail: "Your tutor added a lesson",
      when: "2 h",
      href: `/courses/${a.slug}`,
      unread: true,
      course: a,
    });
  }
  if (b) {
    items.push({
      id: "sample-access-ended",
      title: `Access to ${b.title} has ended`,
      detail: "Ask your tutor to renew",
      when: "1 d",
      href: `/courses/${b.slug}`,
      unread: true,
      course: { ...b, expired: true },
    });
  }
  if (c) {
    items.push({
      id: "sample-finished",
      title: `You finished ${c.title}`,
      detail: "All lessons done",
      when: "2 Nov",
      href: `/courses/${c.slug}`,
      unread: false,
      course: c,
    });
  }
  if (items.length === 0) {
    items.push({
      id: "sample-welcome",
      title: "Welcome to Courses",
      detail: "Your tutor will add your courses here",
      when: "now",
      href: "/courses",
      unread: true,
      course: null,
    });
  }
  return items;
}

const READ_KEY = "notifications-read";

export function NotificationsBell({ courses }: { courses: SearchCourse[] }) {
  const items = sampleNotifications(courses);
  const [allRead, setAllRead] = useState(false);
  const [ring, setRing] = useState(false);

  useEffect(() => {
    try {
      // Storage is only readable after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem(READ_KEY) === "1") setAllRead(true);
    } catch {
      /* storage blocked: start unread */
    }
  }, []);

  const unread = allRead ? 0 : items.filter((n) => n.unread).length;

  const markAllRead = () => {
    setAllRead(true);
    try {
      window.localStorage.setItem(READ_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (open && unread > 0) setRing(true);
      }}
    >
      <Popover.Trigger
        aria-label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"}
        className="relative grid size-10 flex-none place-items-center rounded-full text-foreground outline-none transition-[background-color,scale] duration-200 ease-out-expo hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.92] active:duration-150 data-[popup-open]:bg-foreground/[0.06]"
      >
        <BellIcon
          className={cn("size-[19px] origin-[50%_8%]", ring && "motion-safe:animate-[bell-ring_0.6s_var(--ease-out-expo)]")}
          onAnimationEnd={() => setRing(false)}
          aria-hidden="true"
        />
        <i
          data-testid="notifications-dot"
          aria-hidden="true"
          className={cn(
            "absolute top-[9px] right-[10px] size-[7px] rounded-full bg-destructive shadow-[0_0_0_2px_var(--background)] transition-[scale,opacity] duration-300 ease-spring",
            unread > 0 ? "scale-100 opacity-100" : "scale-0 opacity-0",
          )}
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={12}>
          <Popover.Popup className="z-[60] grid w-[min(340px,calc(100vw-24px))] origin-[var(--transform-origin)] gap-0.5 rounded-[18px] bg-popover p-2 text-popover-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_24px_50px_-18px_rgb(0_0_0/0.35)] outline-none transition-[opacity,scale,translate] duration-[320ms] ease-out-expo data-[ending-style]:-translate-y-1 data-[ending-style]:scale-[0.94] data-[ending-style]:opacity-0 data-[ending-style]:duration-200 data-[starting-style]:-translate-y-1 data-[starting-style]:scale-[0.94] data-[starting-style]:opacity-0 motion-reduce:transition-none">
            <div className="flex items-center gap-2 px-2 pt-1.5 pb-2">
              <Popover.Title className="text-[15px] font-semibold">Notifications</Popover.Title>
              <span className="inline-flex items-center rounded-full bg-[#fff3d6] px-[7px] py-px text-[11.5px] leading-[1.5] font-medium text-[#7a5200]">
                Sample
              </span>
              <button
                type="button"
                onClick={markAllRead}
                disabled={unread === 0}
                className="ml-auto rounded-lg px-2 py-1.5 text-[13px] text-brand-ink outline-none transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:text-muted-foreground"
              >
                Mark all read
              </button>
            </div>
            <ul className="grid gap-0.5">
              {items.map((n, k) => {
                const isUnread = n.unread && !allRead;
                return (
                  <li key={n.id} className="n00-row" style={{ "--k": k } as React.CSSProperties}>
                    <Popover.Close
                      nativeButton={false}
                      render={<Link href={n.href} />}
                      className="relative flex items-center gap-3 rounded-xl py-2.5 pr-12 pl-2 outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.05]"
                    >
                      {n.course ? (
                        <CourseThumb slug={n.course.slug} title={n.course.title} expired={n.course.expired} />
                      ) : (
                        <span className="grid size-8 flex-none place-items-center rounded-[9px] bg-brand-soft text-brand-ink">
                          <BellIcon className="size-4" aria-hidden="true" />
                        </span>
                      )}
                      <span className="grid min-w-0 flex-1 leading-[1.4]">
                        <b className={cn("truncate text-[13.5px]", isUnread ? "font-semibold" : "font-medium")}>{n.title}</b>
                        <small className="truncate text-[12.5px] text-muted-foreground">{n.detail}</small>
                      </span>
                      <em className="absolute top-2.5 right-2.5 text-[11.5px] text-muted-foreground not-italic tabular-nums">
                        {n.when}
                      </em>
                      <i
                        aria-label={isUnread ? "Unread" : undefined}
                        aria-hidden={isUnread ? undefined : true}
                        className={cn(
                          "absolute right-3 bottom-4 size-[7px] rounded-full bg-primary transition-[scale] duration-300 ease-spring",
                          isUnread ? "scale-100" : "scale-0",
                        )}
                      />
                    </Popover.Close>
                  </li>
                );
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
