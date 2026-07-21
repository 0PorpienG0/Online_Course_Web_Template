import type { Role } from "@/features/admin/types";

// The viewer the SERVER already identified, handed to the sidebar as props.
//
// Why this type exists (Q5): `(app)/layout.tsx` awaits requireSession() and
// holds the user, but used to pass only `isStaff` — so the account footer
// re-fetched the same user through a client useSession hook. This is the
// contract that replaces that: the server resolves the viewer once, the
// sidebar renders it.
//
// `role` costs ZERO extra queries: getViewerRole is wrapped in React's
// cache(), and resolveIsStaff already calls it for the same user in the same
// request, so reading the real Role reuses that lookup.
//
// THE PROP SHAPE IS OPEN BY CONSTRUCTION. It carries the direction
// (server-resolved, no client session fetch, no unreachable signed-out
// branches) but not a ceiling: a redesign that wants another server-resolved
// field should get it added here rather than reaching for a client hook. The
// direction is the constraint; the field list is not.
export type SidebarViewer = {
  name: string;
  email: string;
  role: Role | null;
};
