-- ══════════════════════════════════════════════════════════════════
-- 002-auth-leaderboard.sql — Comptes joueurs + classements
-- 30-0-0 | Le Défi Botola
--
-- À exécuter dans Supabase → SQL Editor → Run.
-- Idempotent : peut être relancé sans risque.
--
-- Ce que fait ce script :
--   1. Table `profiles` (nom public d'un compte) + trigger de création
--   2. Colonnes `user_id`, `tss`, `points` sur `game_sessions` (+ backfill)
--   3. Index pour les requêtes du classement
--   4. Row Level Security : lecture publique, insertion attribuée
-- ══════════════════════════════════════════════════════════════════

-- ─── 1. Table des profils ──────────────────────────────────────────
-- Une ligne par compte, créée automatiquement à l'inscription
-- par le trigger `on_auth_user_created`.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique
             check (char_length(username) between 3 and 20),
  created_at timestamptz not null default now()
);

comment on table public.profiles is
  'Profil public d''un compte joueur : pseudo affiché dans les classements.';

-- ─── 2. Colonnes de classement sur game_sessions ───────────────────
alter table public.game_sessions
  add column if not exists user_id uuid references auth.users (id) on delete set null,
  add column if not exists tss    numeric
    constraint game_sessions_tss_range check (tss is null or (tss >= 0 and tss <= 100)),
  add column if not exists points integer
    constraint game_sessions_points_range check (points is null or (points between 0 and 90));

-- Bornes simples sur les résultats (les 28 lignes existantes passent).
-- NB : PostgreSQL n'a pas « ADD CONSTRAINT IF NOT EXISTS » — on passe
-- par drop if exists + add, sûr à relancer.
alter table public.game_sessions drop constraint if exists game_sessions_wins_range;
alter table public.game_sessions add constraint game_sessions_wins_range
  check (final_wins between 0 and 30);

alter table public.game_sessions drop constraint if exists game_sessions_draws_range;
alter table public.game_sessions add constraint game_sessions_draws_range
  check (final_draws between 0 and 30);

alter table public.game_sessions drop constraint if exists game_sessions_losses_range;
alter table public.game_sessions add constraint game_sessions_losses_range
  check (final_losses between 0 and 30);

-- Backfill : tss depuis le JSONB, points = 3 × victoires + nuls.
update public.game_sessions
  set tss    = coalesce(tss, (simulation_result->>'tss')::numeric),
      points = coalesce(points, 3 * final_wins + final_draws)
  where tss is null or points is null;

-- Index du classement (uniquement là où c'est utile).
create index if not exists idx_game_sessions_tss
  on public.game_sessions (tss desc);
create index if not exists idx_game_sessions_points
  on public.game_sessions (points desc);
create index if not exists idx_game_sessions_user
  on public.game_sessions (user_id) where user_id is not null;
create index if not exists idx_game_sessions_achieved
  on public.game_sessions (achieved_30_0_0) where achieved_30_0_0;

-- ─── 3. Trigger : profil automatique à l'inscription ───────────────
-- Le pseudo vient des métadonnées d'inscription (champ `username`).
-- Si le pseudo est déjà pris, l'inscription échoue (contrainte unique) :
-- le joueur doit en choisir un autre — c'est voulu.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'username'), ''),
      'joueur_' || substr(new.id::text, 1, 8)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── 4. Row Level Security ─────────────────────────────────────────

-- profiles : lisible par tous (classement), modifiable par son propriétaire.
alter table public.profiles enable row level security;

drop policy if exists "profiles_public_read"  on public.profiles;
drop policy if exists "profiles_own_insert"   on public.profiles;
drop policy if exists "profiles_own_update"   on public.profiles;

create policy "profiles_public_read"
  on public.profiles for select
  to public using (true);

create policy "profiles_own_insert"
  on public.profiles for insert
  to authenticated with check (id = auth.uid());

create policy "profiles_own_update"
  on public.profiles for update
  to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- game_sessions : lecture publique (classement), insertions strictement
-- attribuées. On remplace TOUTES les politiques d'insertion existantes
-- (quel que soit leur nom d'origine) par deux politiques déterministes :
--   - anonyme       : sessions sans compte (user_id null)
--   - authentifié   : sessions attribuées à soi-même uniquement
-- service_role contourne la RLS : le seeding continue de fonctionner.
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename  = 'game_sessions'
      and cmd = 'INSERT'
  loop
    execute format('drop policy %I on public.game_sessions', p.policyname);
  end loop;
end $$;

create policy "game_sessions_anon_insert"
  on public.game_sessions for insert
  to anon with check (user_id is null);

create policy "game_sessions_auth_insert"
  on public.game_sessions for insert
  to authenticated with check (user_id = auth.uid());

-- Lecture publique (additif — les politiques SELECT existantes
-- sont conservées, elles se cumulent en OU permissif).
drop policy if exists "game_sessions_public_read" on public.game_sessions;
create policy "game_sessions_public_read"
  on public.game_sessions for select
  to public using (true);

-- ══════════════════════════════════════════════════════════════════
-- Après exécution, vérifier dans Studio → Authentication → Providers :
--   • « Confirm email » est ACTIVÉ par défaut. Les inscriptions
--     reçoivent un e-mail de confirmation (limite de l'expéditeur
--     intégré : ~3-4 e-mails/heure sur le plan gratuit).
--     Pour des inscriptions immédiates sans e-mail :
--     Authentication → Sign In / Providers → Email →
--     désactiver « Confirm email ».
-- ══════════════════════════════════════════════════════════════════
