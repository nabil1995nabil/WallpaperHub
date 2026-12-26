alter table public.community_rooms add column if not exists category text not null default 'other';
alter table public.community_rooms add column if not exists image_url text;
alter table public.community_rooms drop constraint if exists community_rooms_category_check;
alter table public.community_rooms add constraint community_rooms_category_check check (category in ('wallpapers','games','animals','tech','anime','movies','music','sports','football','cars','nature','travel','food','education','science','art','photography','fashion','health','business','religion','history','books','comedy','other'));
alter table public.community_rooms drop constraint if exists community_rooms_image_url_check;
alter table public.community_rooms add constraint community_rooms_image_url_check check (image_url is null or char_length(image_url) <= 460000);

drop function if exists public.create_community_room(text,text,boolean);
create function public.create_community_room(p_name text,p_description text default '',p_is_private boolean default true,p_category text default 'other',p_image_url text default null)
returns jsonb language plpgsql security definer set search_path to 'public','auth','pg_temp' as $$
declare v_uid uuid:=auth.uid(); v_room public.community_rooms%rowtype; v_code text:=replace(gen_random_uuid()::text,'-','');
begin
  if v_uid is null then raise exception 'يجب تسجيل الدخول لإنشاء منتدى'; end if;
  if char_length(btrim(coalesce(p_name,''))) not between 3 and 48 then raise exception 'اسم المنتدى يجب أن يكون بين 3 و48 حرفًا'; end if;
  if char_length(coalesce(p_description,''))>240 then raise exception 'الوصف طويل جدًا'; end if;
  insert into public.community_rooms(owner_id,name,description,is_private,category,image_url)
  values(v_uid,btrim(p_name),btrim(coalesce(p_description,'')),coalesce(p_is_private,true),
    case when p_category in ('wallpapers','games','animals','tech','anime','movies','music','sports','football','cars','nature','travel','food','education','science','art','photography','fashion','health','business','religion','history','books','comedy','other') then p_category else 'other' end,
    nullif(left(coalesce(p_image_url,''),460000),''))
  returning * into v_room;
  insert into public.community_room_members(room_id,user_id,role,status) values(v_room.id,v_uid,'owner','active');
  insert into public.community_room_invites(room_id,invite_code,created_by) values(v_room.id,v_code,v_uid);
  return jsonb_build_object('room',to_jsonb(v_room),'invite_code',v_code);
end $$;

drop function if exists public.update_community_room(uuid,text,text,boolean);
create function public.update_community_room(p_room_id uuid,p_name text,p_description text,p_is_private boolean,p_category text default 'other',p_image_url text default null)
returns jsonb language plpgsql security definer set search_path to 'public','auth','pg_temp' as $$
declare v_room public.community_rooms%rowtype;
begin
  if auth.uid() is null or public.get_community_room_role(p_room_id) is distinct from 'owner' then raise exception 'هذه الصلاحية للمالك فقط'; end if;
  if char_length(btrim(coalesce(p_name,''))) not between 3 and 48 then raise exception 'اسم المنتدى يجب أن يكون بين 3 و48 حرفًا'; end if;
  if char_length(coalesce(p_description,''))>240 then raise exception 'الوصف طويل جدًا'; end if;
  update public.community_rooms set name=btrim(p_name),description=btrim(coalesce(p_description,'')),is_private=coalesce(p_is_private,true),
    category=case when p_category in ('wallpapers','games','animals','tech','anime','movies','music','sports','football','cars','nature','travel','food','education','science','art','photography','fashion','health','business','religion','history','books','comedy','other') then p_category else category end,
    image_url=coalesce(nullif(left(coalesce(p_image_url,''),460000),''),image_url)
  where id=p_room_id returning * into v_room;
  return to_jsonb(v_room);
end $$;

create or replace function public.get_community_room_stats()
returns table(room_id uuid,member_count bigint) language sql security definer set search_path to 'public','auth','pg_temp' as $$
  select r.id,count(m.user_id) from public.community_rooms r
  left join public.community_room_members m on m.room_id=r.id and m.status='active'
  where r.is_private=false or public.is_community_room_member(r.id)
  group by r.id
$$;
grant execute on function public.create_community_room(text,text,boolean,text,text) to authenticated;
grant execute on function public.update_community_room(uuid,text,text,boolean,text,text) to authenticated;
grant execute on function public.get_community_room_stats() to authenticated, anon;
