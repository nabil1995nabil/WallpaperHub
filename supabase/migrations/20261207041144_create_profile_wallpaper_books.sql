
-- Personal wallpaper books shown on the owner's profile.
create table if not exists public.profile_wallpaper_books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 70),
  description text not null default '' check (char_length(description) <= 240),
  cover_wallpaper_id bigint null references public.wallpapers(id) on delete set null,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profile_wallpaper_books_owner_updated_idx
  on public.profile_wallpaper_books (owner_id, updated_at desc);
create index if not exists profile_wallpaper_books_public_updated_idx
  on public.profile_wallpaper_books (updated_at desc)
  where visibility = 'public';

create table if not exists public.profile_wallpaper_book_items (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.profile_wallpaper_books(id) on delete cascade,
  wallpaper_id bigint not null references public.wallpapers(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint profile_wallpaper_book_items_unique_wallpaper unique (book_id, wallpaper_id)
);
create index if not exists profile_wallpaper_book_items_order_idx
  on public.profile_wallpaper_book_items (book_id, sort_order, created_at);

alter table public.profile_wallpaper_books enable row level security;
alter table public.profile_wallpaper_book_items enable row level security;

revoke all on table public.profile_wallpaper_books from public, anon, authenticated;
revoke all on table public.profile_wallpaper_book_items from public, anon, authenticated;
grant select on table public.profile_wallpaper_books to anon, authenticated;
grant insert, update, delete on table public.profile_wallpaper_books to authenticated;
grant select on table public.profile_wallpaper_book_items to anon, authenticated;
grant insert, update, delete on table public.profile_wallpaper_book_items to authenticated;

drop policy if exists "Anyone can view public books and owners can view all their books" on public.profile_wallpaper_books;
create policy "Anyone can view public books and owners can view all their books"
on public.profile_wallpaper_books for select to anon, authenticated
using (visibility = 'public' or owner_id = (select auth.uid()));

drop policy if exists "Owners can create their own wallpaper books" on public.profile_wallpaper_books;
create policy "Owners can create their own wallpaper books"
on public.profile_wallpaper_books for insert to authenticated
with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can update their own wallpaper books" on public.profile_wallpaper_books;
create policy "Owners can update their own wallpaper books"
on public.profile_wallpaper_books for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can delete their own wallpaper books" on public.profile_wallpaper_books;
create policy "Owners can delete their own wallpaper books"
on public.profile_wallpaper_books for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists "Anyone can view items in public books and owners can view private items" on public.profile_wallpaper_book_items;
create policy "Anyone can view items in public books and owners can view private items"
on public.profile_wallpaper_book_items for select to anon, authenticated
using (
  exists (
    select 1 from public.profile_wallpaper_books as book
    where book.id = book_id and (book.visibility = 'public' or book.owner_id = (select auth.uid()))
  )
);

drop policy if exists "Book owners can add wallpapers" on public.profile_wallpaper_book_items;
create policy "Book owners can add wallpapers"
on public.profile_wallpaper_book_items for insert to authenticated
with check (
  exists (
    select 1 from public.profile_wallpaper_books as book
    where book.id = book_id and book.owner_id = (select auth.uid())
  )
);

drop policy if exists "Book owners can update item order" on public.profile_wallpaper_book_items;
create policy "Book owners can update item order"
on public.profile_wallpaper_book_items for update to authenticated
using (
  exists (
    select 1 from public.profile_wallpaper_books as book
    where book.id = book_id and book.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.profile_wallpaper_books as book
    where book.id = book_id and book.owner_id = (select auth.uid())
  )
);

drop policy if exists "Book owners can remove wallpapers" on public.profile_wallpaper_book_items;
create policy "Book owners can remove wallpapers"
on public.profile_wallpaper_book_items for delete to authenticated
using (
  exists (
    select 1 from public.profile_wallpaper_books as book
    where book.id = book_id and book.owner_id = (select auth.uid())
  )
);
