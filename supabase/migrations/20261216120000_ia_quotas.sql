-- Quota d'appels IA par utilisateur et par jour (brief §8 : limite d'appels par utilisateur et par jour).
-- Table privée : aucune policy RLS, seules les Edge Functions (service role) y accèdent.

create table if not exists public.ia_quotas (
  user_id    uuid not null references auth.users (id) on delete cascade,
  jour       date not null,
  appels     integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, jour)
);

alter table public.ia_quotas enable row level security;

-- Incrémente le compteur du jour et indique si l'appel est autorisé (atomique, concurrent-safe).
create or replace function public.consommer_quota(
  p_user uuid,
  p_limite integer,
  p_jour date default ((now() at time zone 'utc')::date)
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  insert into public.ia_quotas (user_id, jour, appels)
  values (p_user, p_jour, 1)
  on conflict (user_id, jour)
    do update set appels = public.ia_quotas.appels + 1, updated_at = now()
  returning appels into n;

  if n > p_limite then
    -- Appel refusé : on ne compte pas le dépassement.
    update public.ia_quotas set appels = appels - 1 where user_id = p_user and jour = p_jour;
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.consommer_quota(uuid, integer, date) from public, anon, authenticated;
grant execute on function public.consommer_quota(uuid, integer, date) to service_role;
