-- Customer login: an email address and a 6-digit code sent to it, no password.
--
-- Customers are kept apart from the admin's logins on purpose. Amplify's own accounts
-- (auth.users) stay for the shop's team only; a customer never gets the "authenticated" role.
-- Everything here is reached by the site's server alone (src/pages/api/account.ts), except that
-- admins may see who has a login and remove it.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  -- { name, phone, line1, line2, city, state, zip }, as on an order. Null until there is one.
  address jsonb,
  -- Option ids, newest first.
  wishlist text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_login_at timestamptz not null default now()
);

-- One row per code sent. Only a hash is kept, and rows are cleared after a day.
create table public.login_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  tries smallint not null default 0,
  used boolean not null default false,
  created_at timestamptz not null default now()
);
create index login_codes_email_idx on public.login_codes (email, created_at desc);
create index login_codes_created_idx on public.login_codes (created_at);

create table public.customer_sessions (
  token_hash text primary key,
  customer_id uuid not null references public.customers on delete cascade,
  expires_at timestamptz not null default now() + interval '90 days'
);
create index customer_sessions_customer_idx on public.customer_sessions (customer_id);

-- Notes a new code and returns its id. At most 5 an hour and 20 a day to one address, and 200 an
-- hour in all, so nobody's inbox can be flooded.
create function public.start_login(p_email text, p_code_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('login:' || p_email));
  delete from public.login_codes where created_at < now() - interval '1 day';
  if (select count(*) from public.login_codes where email = p_email and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.login_codes where email = p_email) >= 20
    or (select count(*) from public.login_codes where created_at > now() - interval '1 hour') >= 200
  then
    raise exception 'too_many_codes';
  end if;
  insert into public.login_codes (email, code_hash) values (p_email, p_code_hash) returning id into v_id;
  return v_id;
end;
$$;

-- Checks a code: it works once, for 15 minutes, with 5 tries. A right one makes the customer if
-- they're new, adds this browser's wishlist to theirs and starts a session.
-- { ok: true } or { ok: false, reason: wrong | ended }.
create function public.finish_login(p_id uuid, p_code_hash text, p_token_hash text, p_wishlist jsonb default '[]')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.login_codes;
  v_customer uuid;
begin
  update public.login_codes set tries = tries + 1
  where id = p_id and not used and tries < 5 and created_at > now() - interval '15 minutes'
  returning * into c;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  if c.code_hash <> p_code_hash then
    return jsonb_build_object('ok', false, 'reason', case when c.tries >= 5 then 'ended' else 'wrong' end);
  end if;
  update public.login_codes set used = true where id = c.id;

  insert into public.customers (email) values (c.email)
  on conflict (email) do update set last_login_at = now()
  returning id into v_customer;

  update public.customers set wishlist = (
    select coalesce(array_agg(w order by n), '{}') from (
      select w, min(n) as n
      from unnest((select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p_wishlist) x) || wishlist) with ordinality as t(w, n)
      group by w order by 2 limit 200
    ) merged
  )
  where id = v_customer;

  delete from public.customer_sessions where expires_at < now();
  insert into public.customer_sessions (token_hash, customer_id) values (p_token_hash, v_customer);
  return jsonb_build_object('ok', true);
end;
$$;

-- What a logged-in customer sees: their details, wishlist and every paid order with their email.
-- Null when the session has ended.
create function public.customer_account(p_token_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'email', c.email,
    'address', c.address,
    'wishlist', c.wishlist,
    'orders', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', o.id, 'number', o.number, 'status', o.status, 'date', coalesce(o.paid_at, o.created_at), 'total', o.total,
            'tracking_url', o.tracking_url, 'expected_delivery', o.expected_delivery,
            'items', (
              select jsonb_agg(jsonb_build_object('title', i.title, 'option', i.option, 'image', i.image, 'qty', i.qty) order by i.id)
              from public.order_items i where i.order_id = o.id
            )
          )
          order by o.created_at desc
        )
        from public.orders o
        where o.email = c.email and o.status <> 'pending'
      ),
      '[]'::jsonb
    )
  )
  from public.customer_sessions s
  join public.customers c on c.id = s.customer_id
  where s.token_hash = p_token_hash and s.expires_at > now();
$$;

-- Adds one light to a customer's wishlist, or takes it off.
create function public.set_wish(p_customer uuid, p_variant text, p_on boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.customers
  set wishlist = (case when p_on then array[p_variant] else '{}'::text[] end || array_remove(wishlist, p_variant))[1:200]
  where id = p_customer;
$$;

alter table public.customers enable row level security;
alter table public.login_codes enable row level security;
alter table public.customer_sessions enable row level security;

grant select, insert, update, delete on public.customers, public.login_codes, public.customer_sessions to service_role;
grant select, delete on public.customers to authenticated;

create policy "Admins read customers" on public.customers
  for select to authenticated using ((select public.is_admin()));
create policy "Admins remove customers" on public.customers
  for delete to authenticated using ((select public.is_admin()));

revoke execute on function public.start_login(text, text), public.finish_login(uuid, text, text, jsonb),
  public.customer_account(text), public.set_wish(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.start_login(text, text), public.finish_login(uuid, text, text, jsonb),
  public.customer_account(text), public.set_wish(uuid, text, boolean) to service_role;
