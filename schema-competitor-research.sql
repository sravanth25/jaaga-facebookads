-- Supabase SQL schema for Competitor Research. Run once in the Supabase SQL editor.

create table if not exists competitor_research (
  id uuid primary key,
  query text not null,
  country text not null default 'ALL',
  ad_limit int not null default 50,
  status text not null,                   -- finding | choose_page | fetching | analysing | done | failed
  run_id text,                            -- Apify run
  dataset_id text,                        -- Apify dataset
  page jsonb,                             -- { id, name, picture, url }
  candidates jsonb,                       -- pages to choose from when the name is ambiguous
  ads_count int not null default 0,
  analysed_count int not null default 0,
  avg_score real,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists competitor_ads (
  research_id uuid not null references competitor_research(id) on delete cascade,
  ad_id text not null,                    -- Ad Library id
  position int not null,                  -- order by impressions, highest first
  data jsonb not null,
  analysis jsonb,
  adaptation jsonb,
  saved boolean not null default false,
  attempts int not null default 0,
  primary key (research_id, ad_id)
);

create table if not exists business_brain (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_competitor_ads_saved on competitor_ads(saved) where saved;

-- The server uses the service key, which bypasses RLS; this blocks the public anon key.
alter table competitor_research enable row level security;
alter table competitor_ads enable row level security;
alter table business_brain enable row level security;
