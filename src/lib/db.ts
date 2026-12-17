import { Pool, types } from "pg";
types.setTypeParser(1082, (v: string) => v);
const g = globalThis as any;
export const pool: Pool = g.__pool ??= new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL ? { rejectUnauthorized: false } : undefined });
const schema = `
create table if not exists families(id serial primary key, email text unique not null, name text, square_customer_id text, square_card_id text, created_at timestamptz default now());
create table if not exists students(id serial primary key, family_id int references families(id), name text not null);
create table if not exists menu_items(id serial primary key, name text not null, description text, price_cents int not null, active bool default true);
create table if not exists orders(id serial primary key, family_id int references families(id), student_id int references students(id), menu_item_id int references menu_items(id), item_name text not null, price_cents int not null, lunch_date date not null, created_at timestamptz default now(), billed_at timestamptz);
alter table orders add column if not exists refunded_cents int not null default 0;
alter table orders add column if not exists refunded_at timestamptz;
create table if not exists invoices(id serial primary key, family_id int references families(id), month text, total_cents int, status text, square_payment_id text, created_at timestamptz default now(), unique(family_id, month));
alter table invoices add column if not exists school text not null default 'hemingway';
do $$ begin if exists (select 1 from pg_constraint where conname='invoices_family_id_month_key') then alter table invoices drop constraint invoices_family_id_month_key; end if; end $$;
create unique index if not exists invoices_family_month_school on invoices(family_id, month, school);
alter table orders add column if not exists square_payment_id text;
alter table invoices add column if not exists lines jsonb;
alter table students add column if not exists school text not null default 'hemingway';
alter table students add column if not exists grade text;
alter table orders add column if not exists school text not null default 'hemingway';
create table if not exists login_tokens(token text primary key, email text not null, expires_at timestamptz not null);
create table if not exists report_log(lunch_date date primary key, sent_at timestamptz default now());
create table if not exists reminder_subscribers(email text primary key, token text not null, confirmed_at timestamptz, unsubscribed_at timestamptz, created_at timestamptz default now());
alter table reminder_subscribers add column if not exists schools text not null default 'hemingway';
create table if not exists reminder_log(lunch_date date primary key, sent_at timestamptz default now(), recipients int);
alter table families add column if not exists location text;
alter table families add column if not exists jackson_company_id int;
alter table login_tokens add column if not exists location text;
create table if not exists jackson_companies(id serial primary key, name text not null, contact_name text, contact_email text, phone text, notes text, active bool not null default true);
create table if not exists jackson_events(id serial primary key, company_id int not null references jackson_companies(id), pickup_date date not null, note text, unique(company_id, pickup_date));
alter table jackson_events add column if not exists pickup_time text not null default '08:00';
create table if not exists jackson_orders(id serial primary key, event_id int not null references jackson_events(id), family_id int references families(id), person text not null, option text not null, meat text, pickup_time text not null, price_cents int not null, created_at timestamptz default now());
create table if not exists jackson_invoices(id serial primary key, event_id int unique not null references jackson_events(id), total_cents int not null, status text not null default 'unpaid', created_at timestamptz default now(), paid_at timestamptz);
`;
export async function db() {
  if (!g.__init) g.__init = (async () => {
    await pool.query(schema);
    const { rows } = await pool.query("select count(*)::int c from menu_items");
    if (!rows[0].c) await pool.query("insert into menu_items(name,description,price_cents) values ('Lunch A','Chicken sandwich, chips, and a piece of fruit',1200),('Lunch B','Sandwich, mac and cheese, and fruit',1500),('Lunch C','Sandwich, mac and cheese, candy, fruit, and a juice box',2000)");
    await pool.query("update menu_items set description='Sandwich, mac and cheese, candy, fruit, and a juice box' where name='Lunch C' and description='Sandwich, mac and cheese, candy, and fruit'");
    await pool.query("insert into menu_items(name,description,price_cents) select 'Chicken Strips','Chicken strips and a piece of fruit',price_cents from menu_items where name='Lunch A' and not exists (select 1 from menu_items where name='Chicken Strips')");
  })();
  await g.__init;
  return pool;
}
