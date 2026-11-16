alter table transactions add column if not exists source text not null default 'manual';
alter table transactions add column if not exists ref text not null default '';

create index if not exists transactions_owner_stage_ref
  on transactions (owner, stage, ref)
  where ref <> '';

create table if not exists budgets (
  owner text not null,
  stage text not null check (stage in ('production', 'preview')),
  category text not null,
  limit_paise bigint not null check (limit_paise > 0 and limit_paise <= 10000000000),
  primary key (owner, stage, category)
);

create table if not exists recurring (
  id text primary key,
  owner text not null,
  stage text not null check (stage in ('production', 'preview')),
  kind text not null check (kind in ('credit', 'debit')),
  amount_paise bigint not null check (amount_paise > 0 and amount_paise <= 10000000000),
  channel text not null,
  category text not null,
  payee text not null,
  note text not null default '',
  day_of_month integer not null check (day_of_month between 1 and 31),
  start_month text not null,
  created_at timestamptz not null default now()
);

create index if not exists recurring_owner_stage on recurring (owner, stage);

create table if not exists recurring_runs (
  recurring_id text not null,
  month text not null,
  transaction_id text,
  primary key (recurring_id, month)
);

alter table preferences add column if not exists savings_target_paise bigint not null default 0;
