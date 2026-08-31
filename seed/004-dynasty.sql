-- ══════════════════════════════════════════════════════════════════
-- 004-dynasty.sql — Dynastie : garder jusqu'à 3 joueurs entre saisons
-- 30-0-0 | Le Défi Botola
--
-- À exécuter dans Supabase → SQL Editor → Run.
-- Idempotent : peut être relancé sans risque.
-- Prérequis : 002-auth-leaderboard.sql (colonne user_id).
--
-- Règle produit (décidée avec l'owner, 2026-08-30) :
--   • À la fin d'une saison, le joueur peut garder jusqu'à 3 joueurs
--     de SON XI pour redémarrer un draft avec eux déjà en place.
--   • Jamais d'accumulation : la nouvelle sélection REMPLACE
--     l'ancienne (≤ 3 lignes par joueur à tout moment).
--   • Compte requis (la dynastie est un état serveur lié au compte).
--   • Pas de pub pour l'instant — verrou publicité prévu plus tard,
--     quand AdSense sera validé.
--
-- Ce que fait ce script :
--   1. Table `dynasty_players` (l'état de la dynastie d'un compte)
--   2. Colonne `carry_count` sur `game_sessions` (badge classement 🛡)
--   3. RLS : lecture de ses propres lignes uniquement ; AUCUNE
--      politique d'écriture directe — tout passe par save_dynasty(),
--      qui valide les picks contre la saison réellement jouée.
--   4. Fonction save_dynasty(p_session, p_picks) : remplace la
--      dynastie du joueur, en vérifiant que chaque pick figure bien
--      dans le selected_xi de CETTE session (anti-triche).
-- ══════════════════════════════════════════════════════════════════

-- ─── 0. Prérequis ──────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name   = 'game_sessions'
      and column_name  = 'user_id'
  ) then
    raise exception
      '004-dynasty.sql requiert 002-auth-leaderboard.sql (game_sessions.user_id absent). Exécuter 002 d''abord.';
  end if;
end $$;

-- ─── 1. Table des joueurs gardés ───────────────────────────────────
-- ≤ 3 lignes par compte (appliqué par save_dynasty, pas par une
-- contrainte SQL — une contrainte d'unicité par user serait trompeuse :
-- elle autoriserait un nombre quelconque de joueurs distincts).
create table if not exists public.dynasty_players (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  player_id            uuid not null references public.players (id) on delete cascade,
  position             text not null,
  season_id            uuid not null references public.seasons (id) on delete cascade,
  team_name            text not null default '',
  carried_from_session uuid references public.game_sessions (id) on delete set null,
  created_at           timestamptz not null default now(),
  unique (user_id, player_id)
);

comment on table public.dynasty_players is
  'Dynastie d''un compte : jusqu''à 3 joueurs gardés d''une saison à l''autre. Écrites uniquement via save_dynasty().';

create index if not exists idx_dynasty_players_user
  on public.dynasty_players (user_id);

-- ─── 2. Colonne carry_count sur game_sessions ──────────────────────
-- Nombre de joueurs hérités dans la saison (0 = draft pur).
-- Sert au badge « 🛡+N » du classement : une saison avec dynastie
-- n'est pas comparable à un draft from scratch, on l'affiche.
alter table public.game_sessions
  add column if not exists carry_count integer not null default 0;

alter table public.game_sessions
  drop constraint if exists game_sessions_carry_range;
alter table public.game_sessions
  add constraint game_sessions_carry_range
  check (carry_count between 0 and 3);

-- ─── 3. RLS ────────────────────────────────────────────────────────
-- Lecture : ses propres lignes seulement (bootstrap du draft).
-- Écriture : AUCUNE politique — insert/update/delete direct interdit
-- à anon comme à authenticated. Tout passe par save_dynasty()
-- (security definer) qui valide les picks. service_role contourne
-- la RLS (seed/admin).
alter table public.dynasty_players enable row level security;

drop policy if exists "dynasty_own_read" on public.dynasty_players;

create policy "dynasty_own_read"
  on public.dynasty_players for select
  to authenticated using (user_id = auth.uid());

-- ─── 4. save_dynasty(p_session, p_picks) ───────────────────────────
-- p_picks : tableau JSON [{player_id, position, season_id, team_name}]
--   — player_id + position + season_id doivent figurer TELS QUELS
--     dans le selected_xi de la session (le team_name, pure donnée
--     d'affichage, est repris tel quel, tronqué à 100 caractères).
--   — ≤ 3 picks, sans doublon de joueur.
--   — la session doit appartenir à l'appelant.
-- Effet : REMPLACE la dynastie actuelle du compte (sémantique
-- « remplacer, jamais accumuler »). Tableau vide = effacer.
-- Retour : le nombre de joueurs gardés.
create or replace function public.save_dynasty(
  p_session uuid,
  p_picks   jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user  uuid := auth.uid();
  v_owner uuid;
  v_xi    jsonb;
  v_pick  jsonb;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_picks is null or jsonb_typeof(p_picks) <> 'array'
     or jsonb_array_length(p_picks) > 3 then
    raise exception 'invalid_picks';
  end if;

  select user_id, selected_xi
    into v_owner, v_xi
    from public.game_sessions
    where id = p_session;

  if v_owner is null then
    raise exception 'session_not_found';
  end if;
  if v_owner <> v_user then
    raise exception 'not_your_session';
  end if;

  if jsonb_array_length(p_picks) > 0 then

    -- Pas deux fois le même joueur dans la sélection
    if (select count(distinct x->>'player_id')
          from jsonb_array_elements(p_picks) x)
       <> jsonb_array_length(p_picks) then
      raise exception 'duplicate_pick';
    end if;

    if v_xi is null or jsonb_typeof(v_xi) <> 'array' then
      raise exception 'session_without_xi';
    end if;

    -- Chaque pick doit avoir été réellement joué dans cette session
    for v_pick in select * from jsonb_array_elements(p_picks) loop
      if not exists (
        select 1
          from jsonb_array_elements(v_xi) s
         where s->>'player_id' = v_pick->>'player_id'
           and s->>'position'  = v_pick->>'position'
           and s->>'season_id' = v_pick->>'season_id'
      ) then
        raise exception 'invalid_pick';
      end if;
    end loop;

  end if;

  -- Remplacement atomique : on vide, on réécrit
  delete from public.dynasty_players where user_id = v_user;

  insert into public.dynasty_players
    (user_id, player_id, position, season_id, team_name, carried_from_session)
  select
    v_user,
    (x->>'player_id')::uuid,
    x->>'position',
    (x->>'season_id')::uuid,
    left(coalesce(x->>'team_name', ''), 100),
    p_session
  from jsonb_array_elements(p_picks) x;

  return jsonb_array_length(p_picks);
end;
$$;

-- Exécution réservée aux comptes (service_role garde l'accès par défaut)
revoke all on function public.save_dynasty(uuid, jsonb) from public;
grant execute on function public.save_dynasty(uuid, jsonb) to authenticated;

-- ══════════════════════════════════════════════════════════════════
-- Après exécution : rien à faire côté dashboard. Le front détecte
-- l'absence de la table/fonction et masque la carte dynastie
-- (dégradation propre) tant que ce script n'est pas passé.
-- ══════════════════════════════════════════════════════════════════
