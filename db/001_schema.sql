-- One desk is one visitor. The made-up week itself is in the code; only what a visitor does is stored here.
create table desks (
  id uuid primary key default gen_random_uuid(),
  tools_off text[] not null default '{}',       -- which practice tools the visitor has switched off
  lose_reply boolean not null default false,    -- true: the invoicing tool saves the next bill, but its answer gets lost
  created_at timestamptz not null default now()
);

-- What changed inside the four practice tools: a visitor's edits, and invoices this system wrote.
create table records (
  desk_id uuid not null references desks on delete cascade,
  tool text not null check (tool in ('calendar', 'notes', 'supplier', 'invoicing')),
  ref text not null,
  job int,
  body jsonb,                                   -- null means the visitor removed it
  by_visitor boolean not null,
  primary key (desk_id, tool, ref)
);

-- One Friday check. next_step is the bookmark: after a failure it carries on from there.
create table runs (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null unique references desks on delete cascade,
  status text not null default 'running' check (status in ('running', 'waiting', 'done')),
  next_step int not null default 0,
  stale boolean not null default false,         -- true: a record changed after the check, so its results are old
  started_at timestamptz not null default now()
);

create table checked (
  run_id uuid not null references runs on delete cascade,
  job int not null,
  result text not null check (result in ('ok', 'early', 'flagged')),
  primary key (run_id, job)                     -- a job can't be counted twice in one check
);

create table findings (
  run_id uuid not null references runs on delete cascade,
  key text not null,
  body jsonb not null,
  primary key (run_id, key)
);

-- "Leave it" and "that's sorted". Remembered on the next check.
create table decisions (
  desk_id uuid not null references desks on delete cascade,
  key text not null,
  primary key (desk_id, key)
);

-- Approved bills on their way to the invoicing tool. Kept until the tool confirms.
create table fixes (
  desk_id uuid not null references desks on delete cascade,
  key text not null,
  finding text not null,
  body jsonb not null,
  sent boolean not null default false,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  primary key (desk_id, key)
);

-- The invoicing tool's own memory of every request it accepted. The same key can't make a second bill.
create table invoice_writes (
  desk_id uuid not null references desks on delete cascade,
  key text not null,
  primary key (desk_id, key)
);

create table log (
  id bigint generated always as identity primary key,
  desk_id uuid not null references desks on delete cascade,
  line text not null,
  at timestamptz not null default now()
);
create index log_desk on log (desk_id, id);
create index desks_age on desks (created_at);
