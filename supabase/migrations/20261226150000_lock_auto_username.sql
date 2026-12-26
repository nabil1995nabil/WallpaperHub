-- Username is assigned automatically (user1, user2, ... by member order)
-- and locked once set. Only the display name stays editable.
create or replace function public.lock_profile_username()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.username is not null and btrim(old.username) <> ''
     and new.username is distinct from old.username then
    new.username := old.username;
  end if;
  return new;
end;
$$;

drop trigger if exists lock_username_user_profile_sync on public.user_profile_sync;
create trigger lock_username_user_profile_sync
before update on public.user_profile_sync
for each row execute function public.lock_profile_username();

do $$
begin
  if to_regclass('public.profiles') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'profiles' and column_name = 'username'
     ) then
    execute 'drop trigger if exists lock_username_profiles on public.profiles';
    execute 'create trigger lock_username_profiles before update on public.profiles for each row execute function public.lock_profile_username()';
  end if;
end;
$$;
