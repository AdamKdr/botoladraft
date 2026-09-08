-- ══════════════════════════════════════════════════════════════════
-- 005-wallet.sql — portefeuille joueur, roue quotidienne, série
--
-- À exécuter dans Supabase → SQL Editor → Run. Idempotent.
--
-- RÈGLE DE SÉCURITÉ CENTRALE : la roue est tirée CÔTÉ SERVEUR.
-- Si le client décidait du lot, n'importe qui ouvrirait la console du
-- navigateur et s'octroierait des jetons « saison icon » et un 4e slot
-- de dynastie permanent — ce qui fausserait le classement de façon
-- irréversible. Le client ne fait qu'AFFICHER le résultat.
--
-- Même discipline que dynasty_players (004) : aucune politique
-- d'écriture directe sur la table, tout passe par des RPC
-- SECURITY DEFINER qui valident auth.uid().
--
-- Prérequis : 002 (game_sessions.user_id) et 004 (dynastie).
-- ══════════════════════════════════════════════════════════════════

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'game_sessions'
       and column_name  = 'user_id'
  ) then
    raise exception '005-wallet.sql requiert 002-auth-leaderboard.sql. Exécuter 002 d''abord.';
  end if;
  if not exists (
    select 1 from information_schema.tables
     where table_schema = 'public' and table_name = 'dynasty_players'
  ) then
    raise exception '005-wallet.sql requiert 004-dynasty.sql. Exécuter 004 d''abord.';
  end if;
end $$;

-- ─── 1. Table ────────────────────────────────────────────────────
create table if not exists public.player_wallet (
  user_id           uuid primary key references auth.users (id) on delete cascade,

  -- Relances bancarisées : s'AJOUTENT aux 3 de base du draft.
  -- Plafond 5 pour qu'un joueur très assidu ne transforme pas un
  -- draft en tirage illimité.
  reroll_bank       int not null default 0
                    check (reroll_bank between 0 and 5),

  -- Jetons « saison icon garantie ». Puissants → plafond bas (2).
  icon_pull_tokens  int not null default 0
                    check (icon_pull_tokens between 0 and 2),

  -- Jetons « coup d'œil » : révèle une note masquée en mode Expert.
  peek_tokens       int not null default 0
                    check (peek_tokens between 0 and 5),

  -- 4e slot de dynastie TEMPORAIRE (lot de roue). NULL = inactif.
  -- Le permanent (3 → 4 définitif) est volontairement reporté : il
  -- changerait le sens du badge 🛡 du classement de façon irréversible.
  carry_bonus_until timestamptz,

  -- Jackpot : un tirage garanti de cette légende, jusqu'à utilisation.
  jackpot_player_id uuid references public.players (id) on delete set null,

  -- Roue quotidienne : une seule par date (côté serveur, fait foi).
  last_spin_date    date,
  spins_total       int not null default 0,

  -- Série de connexion quotidienne.
  streak_count      int not null default 0 check (streak_count >= 0),
  last_streak_date  date,

  -- Flex cosmétique affiché au classement (aucun effet de jeu).
  flair             text,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.player_wallet is
  'Portefeuille d''un compte : relances bancarisées, jetons, roue quotidienne et série. Écrit uniquement via les RPC de 005-wallet.sql.';

create index if not exists idx_player_wallet_streak
  on public.player_wallet (streak_count desc);

-- ─── 2. RLS ──────────────────────────────────────────────────────
-- Lecture : ses propres lignes uniquement. Écriture : AUCUNE
-- politique — insert/update/delete direct interdit à anon comme à
-- authenticated. Tout passe par les RPC ci-dessous.
alter table public.player_wallet enable row level security;

drop policy if exists "player_wallet_own_read" on public.player_wallet;
create policy "player_wallet_own_read"
  on public.player_wallet for select
  to authenticated using (user_id = auth.uid());

-- ─── 3. Alimentation automatique ─────────────────────────────────
-- Une ligne de portefeuille par compte, créée avec le profil.
create or replace function public.handle_new_user_wallet()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into public.player_wallet (user_id) values (new.id)
    on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created_wallet on public.profiles;
create trigger on_auth_user_created_wallet
  after insert on public.profiles
  for each row execute function public.handle_new_user_wallet();

-- Rattrapage : les comptes créés avant cette migration.
insert into public.player_wallet (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

-- ─── 4. Plafonds : un seul endroit à changer ─────────────────────
-- Fonctions immuables pour que les CHECK et les RPC ne puissent pas
-- se contredire.
create or replace function public.wallet_cap(p_kind text)
returns int language sql immutable as $$
  select case p_kind
    when 'reroll' then 5
    when 'icon'   then 2
    when 'peek'   then 5
    else 0
  end;
$$;

-- ─── 5. Roue quotidienne ─────────────────────────────────────────
-- Ordre du tableau de gains, du moins au plus précieux. Sert aussi
-- d'échelle de repli : si la banque du lot tiré est pleine, on
-- descend d'un cran plutôt que de gaspiller le tour.
--
--   peek      jeton coup d'œil        (cap 5)
--   reroll    relance bancarisée      (cap 5)
--   icon      saison icon garantie    (cap 2)
--   carry     4e slot 24 h            (toujours possible)
--   jackpot   légende du jour         (toujours possible)
--   flair     badge cosmétique        (toujours possible → jamais
--                                      de tour perdu)
create or replace function public.wallet_can_grant(
  w public.player_wallet, p_prize text
) returns boolean language sql immutable as $$
  select case p_prize
    when 'peek'   then w.peek_tokens      < public.wallet_cap('peek')
    when 'reroll' then w.reroll_bank      < public.wallet_cap('reroll')
    when 'icon'   then w.icon_pull_tokens < public.wallet_cap('icon')
    -- Prolongation : toujours possible (on repart de maintenant).
    when 'carry'  then true
    -- Pas de jackpot si un tirage garanti attend déjà : en accorder un
    -- second écraserait le premier.
    when 'jackpot'then w.jackpot_player_id is null
    when 'flair'  then true
    else false
  end;
$$;

-- La légende du jour : déterministe par date, donc identique pour
-- tout le monde aujourd'hui (« today's legend »), et pas de stockage
-- inutile. On pioche parmi les joueurs à 90+.
create or replace function public.legend_of_the_day()
returns uuid language sql stable as $$
  select id
    from public.players
   where overall_rating >= 90
   order by md5(id::text || current_date::text)
   limit 1;
$$;

-- ─── 6. spin_daily() ─────────────────────────────────────────────
-- Tire le lot CÔTÉ SERVEUR, applique les plafonds avec repli, met à
-- jour la série, et renvoie de quoi afficher le résultat.
--
-- Retour : { status, prize, convertedFrom, wallet, legend }
--   status = 'ok' | 'already_spun'
create or replace function public.spin_daily()
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  v_user   uuid := auth.uid();
  v_wallet public.player_wallet;
  v_roll   double precision;
  v_prize  text;   -- lot réellement tiré au 1er essai
  v_final  text;   -- lot finalement accordé (après repli éventuel)
  v_cand   text;
  v_try    int;
  v_legend public.players;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  insert into public.player_wallet (user_id) values (v_user)
    on conflict (user_id) do nothing;

  -- Verrou : deux onglets ne doivent pas pouvoir tourner deux fois.
  select * into v_wallet
    from public.player_wallet where user_id = v_user for update;

  if v_wallet.last_spin_date = current_date then
    -- « today » : la date CÔTÉ SERVEUR. Le client doit la comparer à
    -- last_spin_date, pas sa propre date locale — sinon un joueur en
    -- UTC+1 peut rejouer entre 00 h et 01 h locales (le serveur est
    -- encore à la veille) et obtenir deux tours dans la même journée.
    return jsonb_build_object('status', 'already_spun', 'today', current_date);
  end if;

  -- ── Série de connexion (avant le tirage, pour que le 1er spin du
  --    jour la compte aussi).
  if v_wallet.last_streak_date is null
     or v_wallet.last_streak_date < current_date - 1 then
    v_wallet.streak_count := 1;
  elsif v_wallet.last_streak_date = current_date - 1 then
    v_wallet.streak_count := v_wallet.streak_count + 1;
  end if;
  v_wallet.last_streak_date := current_date;

  -- ── Tirage. Pondérations (somme = 1) :
  --      40.0 % +1 relance
  --      22.0 % +1 jeton coup d'œil
  --      18.0 % +1 jeton saison icon
  --      12.0 % 4e slot de dynastie 24 h
  --       6.5 % jackpot légende du jour
  --       1.5 % badge cosmétique
  --
  -- Banque pleine → on RETIRE le lot plutôt que de perdre le tour
  -- (le propriétaire l'a demandé explicitement : « wasting a spin
  -- outright feels bad »). On retire jusqu'à 10 fois ; « carry »,
  -- « jackpot » et « flair » restent possibles dans la plupart des
  -- cas, donc on sort presque toujours au premier essai.
  v_final := null;
  for v_try in 1 .. 10 loop
    v_roll := random();
    v_cand := case
      when v_roll < 0.400 then 'reroll'
      when v_roll < 0.620 then 'peek'
      when v_roll < 0.800 then 'icon'
      when v_roll < 0.920 then 'carry'
      when v_roll < 0.985 then 'jackpot'
      else 'flair'
    end;
    if v_try = 1 then v_prize := v_cand; end if;
    if public.wallet_can_grant(v_wallet, v_cand) then
      v_final := v_cand;
      exit;
    end if;
  end loop;
  -- Ultime repli : « flair » est cosmétique et toujours accordable,
  -- donc un tour n'est jamais perdu.
  if v_final is null then v_final := 'flair'; end if;

  -- ── Application
  if v_final = 'peek' then
    v_wallet.peek_tokens := least(v_wallet.peek_tokens + 1, public.wallet_cap('peek'));

  elsif v_final = 'reroll' then
    v_wallet.reroll_bank := least(v_wallet.reroll_bank + 1, public.wallet_cap('reroll'));

  elsif v_final = 'icon' then
    v_wallet.icon_pull_tokens := least(v_wallet.icon_pull_tokens + 1, public.wallet_cap('icon'));

  elsif v_final = 'carry' then
    -- Prolongation : on repart de maintenant si le bonus est déjà actif.
    v_wallet.carry_bonus_until :=
      greatest(coalesce(v_wallet.carry_bonus_until, now()), now()) + interval '24 hours';

  elsif v_final = 'jackpot' then
    select * into v_legend from public.players where id = public.legend_of_the_day();
    v_wallet.jackpot_player_id := v_legend.id;

  elsif v_final = 'flair' then
    v_wallet.flair := '🌟';
  end if;

  v_wallet.last_spin_date := current_date;
  v_wallet.spins_total    := v_wallet.spins_total + 1;
  v_wallet.updated_at     := now();

  update public.player_wallet set
    reroll_bank       = v_wallet.reroll_bank,
    icon_pull_tokens  = v_wallet.icon_pull_tokens,
    peek_tokens       = v_wallet.peek_tokens,
    carry_bonus_until = v_wallet.carry_bonus_until,
    jackpot_player_id = v_wallet.jackpot_player_id,
    last_spin_date    = v_wallet.last_spin_date,
    spins_total       = v_wallet.spins_total,
    streak_count      = v_wallet.streak_count,
    last_streak_date  = v_wallet.last_streak_date,
    flair             = v_wallet.flair,
    updated_at        = v_wallet.updated_at
  where user_id = v_user;

  return jsonb_build_object(
    'status', 'ok',
    'today',  current_date,
    'prize',  v_final,
    -- Renseigné seulement si le lot tiré n'a pas pu être donné tel quel.
    'convertedFrom', case when v_final = v_prize then null else v_prize end,
    'streak', v_wallet.streak_count,
    'wallet', jsonb_build_object(
      'reroll_bank',       v_wallet.reroll_bank,
      'icon_pull_tokens',  v_wallet.icon_pull_tokens,
      'peek_tokens',       v_wallet.peek_tokens,
      'carry_bonus_until', v_wallet.carry_bonus_until,
      'jackpot_player_id', v_wallet.jackpot_player_id,
      'last_spin_date',    v_wallet.last_spin_date,
      'streak_count',      v_wallet.streak_count,
      'spins_total',       v_wallet.spins_total,
      'flair',             v_wallet.flair
    ),
    'legend', case when v_legend.id is null then null else jsonb_build_object(
      'id',             v_legend.id,
      'name',           v_legend.name,
      'position',       v_legend.position,
      'overall_rating', v_legend.overall_rating
    ) end,
    -- Pour que le client puisse afficher « today's legend » sans
    -- devoir la deviner.
    'legendOfTheDay', (
      select jsonb_build_object('id', p.id, 'name', p.name,
                                'position', p.position,
                                'overall_rating', p.overall_rating)
        from public.players p where p.id = public.legend_of_the_day()
    )
  );
end $$;

-- ─── 7. claim_streak() ───────────────────────────────────────────
-- Appelée au chargement du tableau de bord. Remet la série à 1 si le
-- joueur a sauté un jour, sinon l'incrémente. Idempotent dans la
-- journée : rappeler ne change rien.
create or replace function public.claim_streak()
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_w    public.player_wallet;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  insert into public.player_wallet (user_id) values (v_user)
    on conflict (user_id) do nothing;

  select * into v_w from public.player_wallet where user_id = v_user for update;

  if v_w.last_streak_date = current_date then
    null; -- déjà compté aujourd'hui
  elsif v_w.last_streak_date = current_date - 1 then
    v_w.streak_count     := v_w.streak_count + 1;
    v_w.last_streak_date := current_date;
  else
    v_w.streak_count     := 1;
    v_w.last_streak_date := current_date;
  end if;

  update public.player_wallet
     set streak_count = v_w.streak_count,
         last_streak_date = v_w.last_streak_date,
         updated_at = now()
   where user_id = v_user;

  return jsonb_build_object('streak_count', v_w.streak_count,
                            'last_streak_date', v_w.last_streak_date,
                            -- Même raison que dans spin_daily() : le client
                            -- doit raisonner sur la date du serveur.
                            'today', current_date);
end $$;

-- ─── 8. Dépenses (anti-triche : décrémenté côté serveur) ─────────

-- Consomme UNE relance bancarisée. Appelée par wheel.js uniquement
-- quand une relance bancarisée est réellement utilisée (pas à
-- l'ouverture du draft : un draft abandonné ne doit rien coûter).
create or replace function public.spend_reroll()
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_left int;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  update public.player_wallet
     set reroll_bank = reroll_bank - 1,
         updated_at  = now()
   where user_id = v_user
     and reroll_bank > 0
  returning reroll_bank into v_left;

  if v_left is null then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;
  return jsonb_build_object('ok', true, 'reroll_bank', v_left);
end $$;

-- Consomme un jeton « saison icon garantie » et renvoie l'id de
-- saison icon à forcer. Le client ne choisit pas : il applique.
create or replace function public.spend_icon_token()
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_left int;
  v_sid  uuid;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  update public.player_wallet
     set icon_pull_tokens = icon_pull_tokens - 1,
         updated_at       = now()
   where user_id = v_user
     and icon_pull_tokens > 0
  returning icon_pull_tokens into v_left;

  if v_left is null then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;

  -- Saison icon = toute saison autre que la saison courante 2025/26
  -- (même règle que isIconEntry() côté client).
  select s.id into v_sid
    from public.seasons s
    join public.wheel_entries we on we.season_id = s.id
   where we.is_active
     and not (s.year_start = 2025 and s.year_end = 2026)
   order by random()
   limit 1;

  return jsonb_build_object('ok', true, 'icon_pull_tokens', v_left,
                            'season_id', v_sid);
end $$;

-- Consomme le jackpot au moment où il est utilisé.
create or replace function public.spend_jackpot()
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_pid  uuid;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;

  update public.player_wallet
     set jackpot_player_id = null, updated_at = now()
   where user_id = v_user
     and jackpot_player_id is not null
  returning jackpot_player_id into v_pid;

  if v_pid is null then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;
  return jsonb_build_object('ok', true, 'player_id', v_pid);
end $$;

-- ─── 9. Le 4e slot temporaire doit vraiment marcher ──────────────
-- save_dynasty() plafonnait à 3 en dur. On remplace le plafond par
-- une lecture du portefeuille : 4 seulement tant que le bonus est
-- actif. Le permanent reste à 3 (décision produit reportée).
create or replace function public.dynasty_slot_limit()
returns int language plpgsql security definer
stable set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_until timestamptz;
begin
  if v_user is null then return 3; end if;
  select carry_bonus_until into v_until
    from public.player_wallet where user_id = v_user;
  if v_until is not null and v_until > now() then
    return 4;
  end if;
  return 3;
end $$;

-- ─── 9bis. save_dynasty() doit respecter le plafond dynamique ────
-- 004 écrivait `jsonb_array_length(p_picks) > 3` en dur. On remplace
-- par une lecture du portefeuille pour que le 4e slot temporaire
-- gagné à la roue soit réellement utilisable.
-- (Le reste de la fonction — anti-triche, appartenance de la session
-- — est repris à l'identique depuis 004.)
create or replace function public.save_dynasty(
  p_session uuid,
  p_picks   jsonb
) returns integer language plpgsql security definer
set search_path = public as $$
declare
  v_user  uuid := auth.uid();
  v_owner uuid;
  v_xi    jsonb;
  v_pick  jsonb;
  v_limit int := public.dynasty_slot_limit();
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_picks is null or jsonb_typeof(p_picks) <> 'array'
     or jsonb_array_length(p_picks) > v_limit then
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
    if (select count(distinct x->>'player_id')
          from jsonb_array_elements(p_picks) x)
       <> jsonb_array_length(p_picks) then
      raise exception 'duplicate_pick';
    end if;

    if v_xi is null or jsonb_typeof(v_xi) <> 'array' then
      raise exception 'session_without_xi';
    end if;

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

  -- Remplacement atomique : on vide, on réécrit. Pas d'accumulation
  -- d'une saison à l'autre (règle produit, 2026-08-30).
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
end $$;

-- 004 avait déjà posé ces droits ; on les réaffirme car
-- create or replace ne les supprime pas, mais garde la migration
-- relançable telle quelle.
revoke all on function public.save_dynasty(uuid, jsonb) from public;
grant execute on function public.save_dynasty(uuid, jsonb) to authenticated;

-- ─── 10. Droits d'exécution ──────────────────────────────────────
-- anon ne doit rien pouvoir appeler ; tout exige une session.
revoke all on function public.spin_daily()      from public, anon;
revoke all on function public.claim_streak()    from public, anon;
revoke all on function public.spend_reroll()    from public, anon;
revoke all on function public.spend_icon_token() from public, anon;
revoke all on function public.spend_jackpot()   from public, anon;

grant execute on function public.spin_daily()       to authenticated;
grant execute on function public.claim_streak()     to authenticated;
grant execute on function public.spend_reroll()     to authenticated;
grant execute on function public.spend_icon_token() to authenticated;
grant execute on function public.spend_jackpot()    to authenticated;

-- ─── 11. Vérification ────────────────────────────────────────────
-- Après exécution :
--   select public.dynasty_slot_limit();          → 3 (ou 4 si bonus)
--   select public.legend_of_the_day();           → un uuid de légende
--   select public.spin_daily();                  → status 'ok' puis
--                                                  'already_spun' si
--                                                  rappelé le même jour
