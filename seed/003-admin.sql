-- ============================================================
-- 003-admin.sql — rôle administrateur + tableau de bord
-- 30-0-0 | Le Défi Botola
--
-- PRÉREQUIS : exécuter D'ABORD 002-auth-leaderboard.sql.
-- Ce script a besoin de la table `profiles` et des colonnes
-- user_id / tss / points sur `game_sessions`.
--
-- Rejouable : oui (idempotent).
-- ============================================================
--
-- ─── Comment fonctionne le rôle admin ─────────────────────
-- Le rôle vit dans les `app_metadata` du jeton JWT
-- (app_metadata.role = 'admin'), PAS dans une colonne de `profiles`.
--
-- Pourquoi ce choix :
--   • `app_metadata` n'est modifiable que via l'API d'administration
--     (clé service_role). Un utilisateur qui tente d'écrire
--     `app_metadata` depuis le client reçoit
--     403 not_admin « Updating app_metadata requires admin privileges ».
--     → aucune auto-promotion possible.
--   • Le rôle est lisible côté client sans requête supplémentaire
--     (il suffit de décoder le jeton de session).
--   • Côté serveur, RLS le lit avec auth.jwt().
--
-- ─── Promouvoir un autre administrateur ───────────────────
--   update auth.users
--      set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
--    where email = 'quelquun@exemple.com';
-- L'utilisateur doit se reconnecter pour que son jeton contienne
-- le nouveau rôle (ou attendre le rafraîchissement du jeton).
-- ============================================================


-- ─── 1. Helper : l'appelant est-il administrateur ? ─────────
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin',
    false
  );
$$;

comment on function public.is_admin() is
  'Vrai si le JWT de la requête porte app_metadata.role = admin.';


-- ─── 2. Profils manquants ──────────────────────────────────
-- Le trigger de 002 ne crée le profil qu'à la création du compte.
-- Tout compte créé AVANT l'application de 002 (par exemple le
-- compte admin créé depuis l'API d'administration) n'a donc pas
-- de profil. On recopie ici les manquants.
do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception
      'La table public.profiles est absente : appliquez d''abord 002-auth-leaderboard.sql.';
  end if;

  insert into public.profiles (id, username)
  select s.id, s.candidate
  from (
    select u.id,
           coalesce(
             nullif(u.raw_user_meta_data ->> 'username', ''),
             'joueur_' || substr(u.id::text, 1, 8)
           ) as candidate
    from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
  ) s
  -- évite de buter sur l'unicité du pseudo
  where not exists (select 1 from public.profiles p where p.username = s.candidate)
  on conflict do nothing;
end;
$$;


-- ─── 3. Vue d'ensemble du tableau de bord ──────────────────
-- SECURITY DEFINER : la fonction lit toutes les lignes, elle doit
-- donc vérifier elle-même le rôle. search_path figé pour éviter
-- qu'un schéma hostile ne détourne les références non qualifiées.
create or replace function public.admin_overview()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_admin() then
    raise exception 'Accès refusé : rôle administrateur requis.'
      using errcode = '42501';
  end if;

  select json_build_object(
    'generated_at', now(),

    -- ── Volumes ──
    'totals', json_build_object(
      'seasons',      (select count(*) from public.game_sessions),
      'seasons_today',(select count(*) from public.game_sessions
                         where created_at >= current_date),
      'seasons_7d',   (select count(*) from public.game_sessions
                         where created_at >= current_date - interval '7 days'),
      'perfect',      (select count(*) from public.game_sessions
                         where achieved_30_0_0),
      'attributed',   (select count(*) from public.game_sessions
                         where user_id is not null),
      'anonymous',    (select count(*) from public.game_sessions
                         where user_id is null),
      'players',      (select count(*) from public.profiles),
      'distinct_names',(select count(distinct player_name) from public.game_sessions)
    ),

    -- ── Moyennes ──
    'averages', json_build_object(
      'points', (select round(avg(points), 1) from public.game_sessions),
      'tss',    (select round(avg(tss), 2)   from public.game_sessions),
      'wins',   (select round(avg(final_wins), 2)   from public.game_sessions),
      'draws',  (select round(avg(final_draws), 2)  from public.game_sessions),
      'losses', (select round(avg(final_losses), 2) from public.game_sessions)
    ),

    -- ── Records ──
    'best', json_build_object(
      'points', (select max(points) from public.game_sessions),
      'tss',    (select max(tss)    from public.game_sessions),
      'wins',   (select max(final_wins) from public.game_sessions)
    ),

    -- ── Répartition globale des résultats ──
    'outcomes', json_build_object(
      'wins',   (select coalesce(sum(final_wins), 0)   from public.game_sessions),
      'draws',  (select coalesce(sum(final_draws), 0)  from public.game_sessions),
      'losses', (select coalesce(sum(final_losses), 0) from public.game_sessions)
    ),

    -- ── Formations les plus jouées ──
    'formations', coalesce((
      select json_agg(x) from (
        select coalesce(f.label, f.name, '—') as label,
               count(*)::int as count
        from public.game_sessions gs
        left join public.formations f on f.id = gs.formation_id
        group by coalesce(f.label, f.name, '—')
        order by count(*) desc
        limit 8
      ) x
    ), '[]'::json),

    -- ── Répartition par tranches de points ──
    -- La borne haute est explicite : une saison parfaite fait
    -- 30 victoires = 90 points, que la tranche 80-90 doit
    -- inclure (un « < lo + 10 » l'aurait exclue).
    'points_buckets', coalesce((
      select json_agg(x) from (
        select b.label as bucket,
               count(gs.id)::int as count
        from (values (0,'0-9',10),    (10,'10-19',20), (20,'20-29',30),
                     (30,'30-39',40), (40,'40-49',50), (50,'50-59',60),
                     (60,'60-69',70), (70,'70-79',80), (80,'80-90',91)
             ) as b(lo, label, hi)
        left join public.game_sessions gs
               on gs.points >= b.lo and gs.points < b.hi
        group by b.lo, b.label
        order by b.lo
      ) x
    ), '[]'::json),

    -- ── Activité des 14 derniers jours ──
    'daily', coalesce((
      select json_agg(x) from (
        select to_char(d.day, 'YYYY-MM-DD') as day,
               count(gs.id)::int as count
        from generate_series(
               (current_date - 13)::timestamp,
               current_date::timestamp,
               interval '1 day'
             ) as d(day)
        left join public.game_sessions gs
               on date_trunc('day', gs.created_at) = d.day
        group by d.day
        order by d.day
      ) x
    ), '[]'::json),

    -- ── Top 10 ──
    'top', coalesce((
      select json_agg(x) from (
        select coalesce(p.username, nullif(gs.player_name, ''), 'Anonyme') as name,
               gs.points, gs.tss,
               gs.final_wins, gs.final_draws, gs.final_losses,
               gs.achieved_30_0_0, gs.created_at
        from public.game_sessions gs
        left join public.profiles p on p.id = gs.user_id
        order by gs.points desc nulls last, gs.tss desc nulls last
        limit 10
      ) x
    ), '[]'::json),

    -- ── 25 dernières saisons (modération) ──
    'recent', coalesce((
      select json_agg(x) from (
        select gs.id,
               coalesce(p.username, nullif(gs.player_name, ''), 'Anonyme') as name,
               gs.points, gs.tss,
               gs.final_wins, gs.final_draws, gs.final_losses,
               gs.final_position, gs.achieved_30_0_0, gs.created_at,
               coalesce(f.label, f.name, '—') as formation,
               (gs.user_id is not null) as registered
        from public.game_sessions gs
        left join public.profiles p on p.id = gs.user_id
        left join public.formations f on f.id = gs.formation_id
        order by gs.created_at desc
        limit 25
      ) x
    ), '[]'::json)
  ) into result;

  return result;
end;
$$;

comment on function public.admin_overview() is
  'Agrégats du tableau de bord. Réservé aux administrateurs (app_metadata.role = admin).';


-- ─── 4. Suppression d'une saison (modération) ──────────────
create or replace function public.admin_delete_season(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Accès refusé : rôle administrateur requis.'
      using errcode = '42501';
  end if;

  delete from public.game_sessions where id = p_id;
  return found;
end;
$$;

comment on function public.admin_delete_season(uuid) is
  'Supprime une saison. Réservé aux administrateurs.';


-- ─── 5. Droits d'exécution ─────────────────────────────────
do $$
begin
  if to_regprocedure('public.admin_overview()') is not null then
    revoke all on function public.admin_overview() from public;
    grant execute on function public.admin_overview() to authenticated;
  end if;

  if to_regprocedure('public.admin_delete_season(uuid)') is not null then
    revoke all on function public.admin_delete_season(uuid) from public;
    grant execute on function public.admin_delete_season(uuid) to authenticated;
  end if;
end;
$$;

-- is_admin() est volontairement laissé exécutable : c'est un
-- simple prédicat sur le jeton, il ne révèle rien d'autre que
-- le rôle de l'appelant lui-même.


-- ─── 6. RLS : défense en profondeur ────────────────────────
-- Les RPC ci-dessus suffisent, mais si une politique DELETE
-- directe est un jour exposée, elle ne doit concerner que les
-- administrateurs. Aucune politique de suppression n'existait
-- jusqu'ici : personne ne pouvait effacer une saison.
drop policy if exists game_sessions_admin_delete on public.game_sessions;
create policy game_sessions_admin_delete
  on public.game_sessions
  for delete
  to authenticated
  using (public.is_admin());


-- ─── 7. Rechargement du cache PostgREST ────────────────────
-- Sans cela, /rest/v1/rpc/admin_overview peut renvoyer PGRST202
-- jusqu'au prochain rafraîchissement automatique.
notify pgrst, 'reload schema';

-- ============================================================
-- Après exécution : connectez-vous sur admin.html avec
-- admin@30-0-0.site pour vérifier que le tableau de bord
-- s'affiche. Un compte sans le rôle admin verra « Accès refusé ».
-- ============================================================
