import "server-only";

import { cache } from "react";

import { getMyCourses } from "./get-my-courses";

// Request-scoped memo of the enrolled-courses loader. The (app) layout needs
// the learner's courses for the top bar's search palette, and the dashboard
// page needs them for its sections; both call this, so on `/` the query runs
// once per request instead of twice. The loader itself is untouched.
export const getMyCoursesCached = cache(getMyCourses);
