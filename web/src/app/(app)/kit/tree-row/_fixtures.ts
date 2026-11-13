/**
 * Course tree-editor row-anatomy kit board fixtures — static data only.
 *
 * `FIXTURE_COURSE_ID` anchors the "Edit chapters" link's href the same way
 * the real editor does (`/admin/courses/${courseId}/lessons/${lesson.id}/chapters`).
 *
 * Section 1 alone carries every upload state the real course-tree-editor
 * renders (course-tree-editor.tsx ~lines 1080-1186): no video yet, `creating`
 * (session being minted), `uploading` (with a live percent), `processing`
 * (Bunny transcoding), `errored` (with the destructive alert + retry), and
 * `finished` in BOTH a published and a draft flavor — so the Draft badge and
 * the "video ready" status can be compared side by side on an otherwise
 * identical state. Section 2 is short on purpose: it exists only to prove
 * the reorder boundary rules (first-lesson-up / last-lesson-down disabled)
 * hold across more than one section, not just within a long one.
 */
import type { TreeRowCourseFixture } from "./_variants/types";

export const FIXTURE_COURSE_ID = "course-fixture-0001";

export const treeRowCourseFixture: TreeRowCourseFixture = {
  sections: [
    {
      id: "section-1",
      title: "บทที่ 1: พื้นฐานไวยากรณ์",
      lessons: [
        {
          id: "lesson-none",
          title: "บทนำ: ทำไมต้องเรียนไวยากรณ์",
          durationSeconds: null,
          published: true,
          upload: { phase: "none" },
        },
        {
          id: "lesson-creating",
          title: "โครงสร้างประโยคพื้นฐาน",
          durationSeconds: null,
          published: true,
          upload: { phase: "creating" },
        },
        {
          id: "lesson-uploading",
          title: "กาลปัจจุบัน (Present Tense)",
          durationSeconds: null,
          published: true,
          upload: { phase: "uploading", progress: 42 },
        },
        {
          id: "lesson-processing",
          title: "กาลอดีต (Past Tense)",
          durationSeconds: null,
          published: true,
          upload: { phase: "processing" },
        },
        {
          id: "lesson-errored",
          title: "กาลอนาคต (Future Tense)",
          durationSeconds: null,
          published: true,
          upload: { phase: "errored", message: "อัปโหลดวิดีโอล้มเหลว ลองใหม่อีกครั้ง" },
        },
        {
          id: "lesson-finished-published",
          title: "แบบฝึกหัดท้ายบท",
          durationSeconds: 720,
          published: true,
          upload: { phase: "finished" },
        },
        {
          id: "lesson-finished-draft",
          title: "เฉลยแบบฝึกหัด",
          durationSeconds: 185,
          published: false,
          upload: { phase: "finished" },
        },
      ],
    },
    {
      id: "section-2",
      title: "บทที่ 2: การอ่านจับใจความ",
      lessons: [
        {
          id: "lesson-2-1",
          title: "อ่านจับใจความสำคัญ",
          durationSeconds: 540,
          published: true,
          upload: { phase: "finished" },
        },
        {
          id: "lesson-2-2",
          title: "สรุปความจากบทความ",
          durationSeconds: null,
          published: true,
          upload: { phase: "none" },
        },
      ],
    },
  ],
};
