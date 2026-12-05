-- Rembourse : schéma de la base Supabase.
-- À exécuter une fois dans Supabase > SQL Editor > New query > Run.
-- Chaque table est protégée par des règles RLS : seuls les membres d'un foyer voient ses données.

-- ── Foyers et membres ────────────────────────────────────────────────
create table if not exists public.foyers (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  code_invitation text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.foyer_membres (
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now(),
  primary key (foyer_id, user_id)
);

create or replace function public.est_membre(p_foyer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.foyer_membres where foyer_id = p_foyer and user_id = auth.uid());
$$;

-- ── Données métier ───────────────────────────────────────────────────
create table if not exists public.organismes (
  id uuid primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  nom text not null,
  type text not null check (type in ('obligatoire', 'complementaire')),
  delai_jours integer not null default 30 check (delai_jours >= 0),
  telephone text,
  notes text,
  solde boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.beneficiaires (
  id uuid primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  prenom text not null,
  nom text,
  date_naissance date,
  couleur text not null default '#0f766e',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.couvertures (
  id uuid primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  beneficiaire_id uuid not null references public.beneficiaires(id) on delete cascade,
  organisme_id uuid not null references public.organismes(id) on delete cascade,
  ordre integer not null default 1,
  numero_adherent text,
  unique (beneficiaire_id, organisme_id)
);

create table if not exists public.soins (
  id uuid primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  beneficiaire_id uuid not null references public.beneficiaires(id) on delete cascade,
  date_soin date not null,
  categorie text not null,
  praticien text,
  montant_paye numeric(10,2) not null check (montant_paye >= 0),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.remboursements (
  id uuid primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  soin_id uuid not null references public.soins(id) on delete cascade,
  organisme_id uuid not null references public.organismes(id) on delete cascade,
  montant_attendu numeric(10,2) not null default 0 check (montant_attendu >= 0),
  montant_recu numeric(10,2) check (montant_recu >= 0),
  date_reception date,
  tiers_payant boolean not null default false
);

-- Mise à jour d'une base existante (case « soldé à la main »).
alter table public.soins add column if not exists solde boolean not null default false;

create index if not exists soins_foyer_idx on public.soins (foyer_id, date_soin desc);
create index if not exists remboursements_soin_idx on public.remboursements (soin_id);
create index if not exists remboursements_foyer_idx on public.remboursements (foyer_id);
create index if not exists couvertures_foyer_idx on public.couvertures (foyer_id);

-- ── Sécurité (Row Level Security) ────────────────────────────────────
alter table public.foyers enable row level security;
alter table public.foyer_membres enable row level security;
alter table public.organismes enable row level security;
alter table public.beneficiaires enable row level security;
alter table public.couvertures enable row level security;
alter table public.soins enable row level security;
alter table public.remboursements enable row level security;

drop policy if exists foyers_lecture on public.foyers;
create policy foyers_lecture on public.foyers for select using (public.est_membre(id));
drop policy if exists foyers_modif on public.foyers;
create policy foyers_modif on public.foyers for update using (public.est_membre(id)) with check (public.est_membre(id));

drop policy if exists membres_lecture on public.foyer_membres;
create policy membres_lecture on public.foyer_membres for select using (public.est_membre(foyer_id));
drop policy if exists membres_quitter on public.foyer_membres;
create policy membres_quitter on public.foyer_membres for delete using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['organismes', 'beneficiaires', 'couvertures', 'soins', 'remboursements'] loop
    execute format('drop policy if exists %I on public.%I', t || '_membres', t);
    execute format(
      'create policy %I on public.%I for all using (public.est_membre(foyer_id)) with check (public.est_membre(foyer_id))',
      t || '_membres', t);
  end loop;
end $$;

-- ── Fonctions appelées par l'appli ───────────────────────────────────
create or replace function public.creer_foyer(p_nom text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  loop
    v_code := upper(substr(translate(md5(random()::text || clock_timestamp()::text), '01', ''), 1, 8));
    exit when length(v_code) = 8 and not exists (select 1 from foyers where code_invitation = v_code);
  end loop;
  insert into foyers (nom, code_invitation) values (p_nom, v_code) returning id into v_id;
  insert into foyer_membres (foyer_id, user_id, email) values (v_id, auth.uid(), auth.jwt() ->> 'email');
  return v_id;
end $$;

create or replace function public.rejoindre_foyer(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select id into v_id from foyers where code_invitation = upper(trim(p_code));
  if v_id is null then raise exception 'Code invalide'; end if;
  insert into foyer_membres (foyer_id, user_id, email)
    values (v_id, auth.uid(), auth.jwt() ->> 'email')
    on conflict do nothing;
  return v_id;
end $$;

revoke all on function public.creer_foyer(text) from public, anon;
revoke all on function public.rejoindre_foyer(text) from public, anon;
grant execute on function public.creer_foyer(text) to authenticated;
grant execute on function public.rejoindre_foyer(text) to authenticated;

-- ── Droits d'accès ───────────────────────────────────────────────────
-- Les projets Supabase récents n'accordent plus ces droits automatiquement.
-- Les règles RLS ci-dessus restent appliquées : chacun ne voit que son foyer.
grant usage on schema public to authenticated;
grant select, update on public.foyers to authenticated;
grant select, delete on public.foyer_membres to authenticated;
grant select, insert, update, delete on
  public.organismes, public.beneficiaires, public.couvertures, public.soins, public.remboursements
  to authenticated;
grant execute on function public.est_membre(uuid) to authenticated;
