# STUDYHUB 2.0 — NAVIGATION ROOT CAUSE REPORT

## 1. Issue Description
When opening the website or navigating to the interactive learning tab (`/learning`) without an active user session (`!profile`), the component rendered a hard-blocking authentication wall card ("Đăng nhập tài khoản học viên..."), which completely masked the navigation shell and prevented guest browsing.

## 2. Root Cause
- **Hard Authentication Gate at Component Level:** `LearningPage` enforced an early return condition `if (!profile) { return <LoginRequiredBlock />; }` which hid the subject explorer and chapter lists for unauthenticated visitors.
- **Architectural Mismatch:** Navigation tabs should remain fully accessible to guests (with sample previews or guest modes), while authenticated features are protected gracefully at the feature/action level.

## 3. Remediation
- Removed the hard blocking `if (!profile)` return in `LearningPage`.
- Integrated sample curriculum and chapter payloads (`DEV_SAMPLE_SUBJECTS_PAYLOAD`, `DEV_SAMPLE_CHAPTERS_PAYLOAD`) for unauthenticated / guest previews.
- Maintained clear auth prompts when attempting actions requiring persistence or AI Tutor interactions.
