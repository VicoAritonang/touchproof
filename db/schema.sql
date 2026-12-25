-- Everything the guide stores. One visitor is one browser. No names, no accounts.
create schema if not exists guide;

create table if not exists guide.visitors (
  id uuid primary key,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists guide.sessions (
  id uuid primary key default gen_random_uuid(),
  visitor uuid not null references guide.visitors on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sessions_visitor on guide.sessions (visitor, updated_at desc);

-- The conversation, in the order the chat model needs it: messages, tool calls and tool results.
create table if not exists guide.items (
  id bigint generated always as identity primary key,
  session uuid not null references guide.sessions on delete cascade,
  item jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists items_session on guide.items (session, id);

-- Every fast decision, with its probabilities, so a person can see why the guide did what it did.
create table if not exists guide.decisions (
  id bigint generated always as identity primary key,
  session uuid references guide.sessions on delete cascade,
  visitor uuid references guide.visitors on delete cascade,
  purpose text not null,
  answers jsonb not null,
  ms integer not null,
  created_at timestamptz not null default now()
);
create index if not exists decisions_session on guide.decisions (session, id);

-- What each model call cost. Kept when a visitor deletes their data, without any link to them.
create table if not exists guide.spend (
  id bigint generated always as identity primary key,
  visitor uuid references guide.visitors on delete set null,
  network text,
  model text not null,
  purpose text not null,
  tokens_in integer not null,
  tokens_cached integer not null default 0,
  tokens_out integer not null default 0,
  usd numeric(12, 8) not null,
  created_at timestamptz not null default now()
);
create index if not exists spend_visitor on guide.spend (visitor, created_at);
create index if not exists spend_network on guide.spend (network, created_at);

-- A student the teacher wants the guide to remember, under a nickname.
create table if not exists guide.learners (
  id bigint generated always as identity primary key,
  visitor uuid not null references guide.visitors on delete cascade,
  nickname text not null check (length(nickname) between 1 and 40),
  finger text not null default 'practised' check (finger in ('practised', 'beginner')),
  note text not null default '' check (length(note) <= 400),
  updated_at timestamptz not null default now(),
  unique (visitor, nickname)
);

-- Answers given while practising. The next question is chosen from these.
create table if not exists guide.attempts (
  id bigint generated always as identity primary key,
  visitor uuid not null references guide.visitors on delete cascade,
  learner text not null default '',
  figure text not null,
  part text not null,
  said text not null,
  verdict text not null,
  mixed_with text,
  created_at timestamptz not null default now()
);
create index if not exists attempts_visitor on guide.attempts (visitor, learner, figure, id);

-- Figures made in conversation, with the result of the touch exam. They never count as approved.
create table if not exists guide.figures (
  visitor uuid not null references guide.visitors on delete cascade,
  id text not null,
  title text not null,
  figure jsonb not null,
  meta jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (visitor, id)
);
