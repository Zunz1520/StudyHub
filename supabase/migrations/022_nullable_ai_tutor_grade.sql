-- AI Tutor class is optional; do not silently assign the schema's former grade-10 default.
alter table public.ai_conversations
  alter column grade drop not null,
  alter column grade drop default;

alter table public.ai_practice_sessions
  alter column grade drop not null,
  alter column grade drop default;
