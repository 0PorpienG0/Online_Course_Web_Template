// FIRST Thai pass for the watch-page surface — src/features/player/ and
// src/features/course-site/ were built English-only during an early
// prototyping phase and never translated, unlike the rest of this
// Thai-first app. This file is the single Thai copy source for both
// feature directories, mirroring admin-copy.ts's pattern: one exported
// `as const` object, grouped by UI region.
//
// Terminology carried over verbatim from surfaces that already shipped Thai
// (do not coin new synonyms for these concepts):
//   - course-home-header.tsx (HEADER_COPY): เริ่มเรียน (Start), ดูต่อ
//     (Continue/Resume), บทเรียน (lesson unit), บท (chapter unit).
//   - course-home-outline.tsx: เร็ว ๆ นี้ (coming soon), เรียนจบแล้ว
//     (completed), ดูต่อ (continue), เริ่มเรียน (start).
//   - outline-core.ts: นาที (minutes), ชม. (hours) duration formatting.
//
// Numbers are NEVER stored here — user-facing numbers render in the body
// sans with tabular-nums at the component (DESIGN.md hard rule). This file
// holds only the surrounding label/unit/prefix text; the calling component
// interpolates the number itself.

export const WATCH_COPY = {
  /** Bottom control-bar (control-bar.tsx) + the persistent center button
   * (center-controls.tsx, which reuses play/pause). */
  controlBar: {
    play: "เล่น",
    pause: "หยุดชั่วคราว",
    /** "{prefix} {n} {secondsUnit}" — e.g. "ถอยหลัง 10 วินาที". */
    backPrefix: "ถอยหลัง",
    forwardPrefix: "เดินหน้า",
    secondsUnit: "วินาที",
    mute: "ปิดเสียง",
    unmute: "เปิดเสียง",
    volume: "ระดับเสียง",
    enterFullscreen: "เข้าสู่เต็มจอ",
    exitFullscreen: "ออกจากเต็มจอ",

    speed: {
      /** Pill button aria-label + the in-panel header label. */
      label: "ความเร็ว",
      normal: "ปกติ",
      /** Slider aria-label + the panel's BottomSheet title. */
      playbackAriaLabel: "ความเร็วการเล่น",
      /** "{prefix} {rate}" — e.g. "ตั้งความเร็วเป็น 1.5". */
      setToPrefix: "ตั้งความเร็วเป็น",
    },

    settings: {
      ariaLabel: "การตั้งค่า",
      quality: "คุณภาพ",
      auto: "อัตโนมัติ",
      /** "{prefix} {height}p" — e.g. "ตั้งคุณภาพเป็น 1080p". */
      setToPrefix: "ตั้งคุณภาพเป็น",
      setToAuto: "ตั้งคุณภาพเป็นอัตโนมัติ",
      skip: "ข้าม",
      /** "{prefix} {n} {secondsUnit}" — e.g. "ตั้งค่าข้ามเป็น 30 วินาที". */
      setSkipToPrefix: "ตั้งค่าข้ามเป็น",
      keyboardShortcuts: "แป้นพิมพ์ลัด",
    },

    /** Keyboard-shortcuts reference card rows (action column). */
    shortcuts: {
      playPause: "เล่น / หยุดชั่วคราว",
      /** "{label} {n} {secondsUnit}" — e.g. "ข้ามถอยหลัง/เดินหน้า 10 วินาที". */
      skipBackForwardPrefix: "ข้ามถอยหลัง/เดินหน้า",
      prevNextChapter: "บทก่อนหน้า / บทถัดไป",
      volumeUpDown: "เพิ่ม/ลดระดับเสียง",
      muteUnmute: "ปิด/เปิดเสียง",
      fullscreen: "เต็มจอ",
    },

    chapters: {
      /** Trigger button aria-label + the BottomSheet title. */
      triggerAriaLabel: "รายการบท",
      previous: "บทก่อนหน้า",
      next: "บทถัดไป",
      /** "{prefix}: {title}" — e.g. "ไปที่บท: บทนำ". */
      goToPrefix: "ไปที่บท",
    },
  },

  /** Seek bar (scrubber.tsx). */
  scrubber: {
    seekAriaLabel: "แถบเลื่อนเวลา",
    /** "{time} {ofSeparator} {duration}" — e.g. "0:30 จาก 2:00". */
    ofSeparator: "จาก",
  },

  /** Terminal (dead-end) overlay — bootstrap failures and access/session
   * statuses that stop playback for good (player-core.tsx). */
  terminal: {
    loggedOut: "คุณออกจากระบบแล้ว",
    capped: "คุณใช้เวลารับชมครบแล้ว",
    ended: "สิทธิ์การเข้าถึงของคุณสิ้นสุดแล้ว",
    takenOver: "การรับชมถูกโอนไปยังอุปกรณ์อื่น",
    cappedHelp:
      "คุณใช้เวลารับชมของคอร์สนี้ครบตามกำหนดแล้ว หากต้องการเวลาเพิ่มเติม กรุณาติดต่อผู้สอนของคุณ",
    signInAgain: "เข้าสู่ระบบอีกครั้ง",
    backToCourse: "กลับไปที่คอร์ส",
    watermarkUnavailable: "ลายน้ำไม่พร้อมใช้งาน",
  },

  /** Quiet in-frame chips (player-core.tsx). */
  chips: {
    savingTrouble: "บันทึกความคืบหน้าไม่สำเร็จ",
    tapToUnmute: "แตะเพื่อเปิดเสียง",
  },

  /** End-of-video card (player-core.tsx). */
  endCard: {
    lessonComplete: "จบบทเรียนแล้ว",
    courseComplete: "จบคอร์สแล้ว",
    continueNextQuestion: "ไปยังบทเรียนถัดไปหรือไม่?",
    finishedLast: "คุณเรียนจบบทเรียนสุดท้ายแล้ว",
    watchAgain: "ดูอีกครั้ง",
    continueNext: "ไปบทเรียนถัดไป",
  },

  reconnecting: "กำลังเชื่อมต่อใหม่…",

  /** Bootstrap (mint) failure messages — watch-session.ts's BOOTSTRAP_MESSAGES. */
  bootstrap: {
    misconfigured: "วิดีโอไม่พร้อมใช้งาน",
    capped: "คุณใช้เวลารับชมครบแล้ว",
    expired: "สิทธิ์การเข้าถึงของคุณหมดอายุแล้ว",
    none: "ไม่มีสิทธิ์เข้าถึง",
    loggedout: "คุณออกจากระบบแล้ว",
    unsupported:
      "เบราว์เซอร์นี้เล่นวิดีโอนี้ไม่ได้ กรุณาอัปเดต iOS หรือเปิดบนคอมพิวเตอร์หรืออุปกรณ์ Android",
  },

  /** Shared between course-watch-rail.tsx / outline-progress-header.tsx /
   * course-outline.tsx (the watch-page sidebar rail composite). */
  rail: {
    nowPlaying: "กำลังเล่นอยู่",
    lessonsUnit: "บทเรียน",
  },

  /** course-outline.tsx (chapter -> lesson accordion, shared by course-home
   * "detail" mode and the watch-page "watch" mode). */
  outline: {
    actionLabels: {
      rewatch: "ดูซ้ำ",
      resume: "ดูต่อ",
      start: "เริ่มเรียน",
    },
    badges: {
      preview: "ตัวอย่าง",
      comingSoon: "เร็ว ๆ นี้",
    },
    notRecordedYet: "ยังไม่มีวิดีโอ",
    /** "{prefix} "{title}"" — e.g. "แสดง/ซ่อนบท "บทนำ"". */
    toggleChapterPrefix: "แสดง/ซ่อนบท",
  },

  /** lesson-switch-alert.tsx — F15 silent failed lesson switch. */
  switchAlert: {
    /** "{prefix} "{title}"" when the lesson we stayed on is known. */
    failedPrefix: "โหลดบทเรียนนี้ไม่สำเร็จ — คุณยังอยู่ที่",
    failedGeneric: "โหลดบทเรียนนี้ไม่สำเร็จ — คุณยังอยู่ที่บทเรียนเดิม",
    dismiss: "ปิด",
  },

  /** watch-shell.tsx — the windowed coming-soon card for an unrecorded lesson. */
  comingSoonCard: {
    title: "เร็ว ๆ นี้",
    description: "บทเรียนนี้ยังไม่พร้อมให้ชม — ยังไม่มีการบันทึกวิดีโอ",
  },
} as const;
