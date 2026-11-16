create table if not exists transactions (
  id text primary key,
  owner text not null,
  stage text not null check (stage in ('production', 'preview')),
  kind text not null check (kind in ('credit', 'debit')),
  amount_paise bigint not null check (amount_paise > 0 and amount_paise <= 10000000000),
  channel text not null,
  category text not null,
  payee text not null,
  note text not null default '',
  occurred_on date not null,
  sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists transactions_owner_stage_day
  on transactions (owner, stage, occurred_on desc);

create table if not exists preferences (
  owner text not null,
  stage text not null check (stage in ('production', 'preview')),
  sample_dismissed boolean not null default false,
  primary key (owner, stage)
);
