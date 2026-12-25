#!/usr/bin/env bash
# Destructive only to freshly created local CI databases; never accepts a production host.
set -euo pipefail
[[ "${CI:-}" == "true" ]] || { echo 'CI only'; exit 1; }
export PGHOST=localhost PGUSER=postgres
baseline=pairvoice_rehearsal_baseline
work=pairvoice_rehearsal_upgrade
backup="$(mktemp)"
trap 'dropdb --if-exists "$work"; dropdb --if-exists "$baseline"; rm -f "$backup"' EXIT
createdb "$baseline"
psql -d "$baseline" -v ON_ERROR_STOP=1 <<'SQL'
create schema auth;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
SQL
for migration in supabase/migrations/*.sql; do
  prefix="$(basename "$migration" | cut -c1-4)"
  if [[ "$prefix" < "0043" ]]; then psql -d "$baseline" -v ON_ERROR_STOP=1 -f "$migration"; fi
done
psql -d "$baseline" -v ON_ERROR_STOP=1 <<'SQL'
insert into participants(first_name,email,country_code,primary_language_code) values('Upgrade probe','upgrade-probe@example.test','US','en');
insert into ledger_entries(participant_id,entry_type,amount_cents,currency,idempotency_key) select id,'ADJUSTMENT',1234,'USD','upgrade-rehearsal-probe' from participants where email='upgrade-probe@example.test';
update subsystem_controls set enabled=false where subsystem='PAYOUT';
SQL
pg_dump -d "$baseline" --format=custom --no-owner -f "$backup"
for cycle in 1 2 3; do
  echo "0042 baseline restore / forward migration / rollback rehearsal $cycle"
  createdb "$work"
  pg_restore -d "$work" --no-owner --exit-on-error "$backup"
  for migration in supabase/migrations/*.sql; do
    prefix="$(basename "$migration" | cut -c1-4)"
    if [[ "$prefix" > "0042" ]]; then psql -d "$work" -v ON_ERROR_STOP=1 -f "$migration"; fi
  done
  psql -d "$work" -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from ledger_entries where idempotency_key='upgrade-rehearsal-probe' and amount_cents=1234)<>1 then raise exception 'upgrade_ledger_probe_changed'; end if;
 if (select enabled from subsystem_controls where subsystem='PAYOUT') is distinct from false then raise exception 'upgrade_unpaused_payouts'; end if;
 if to_regclass('public.funcrowd_guidance_progress') is null or to_regclass('public.funcrowd_rework_instructions') is null then raise exception 'guided_schema_absent'; end if;
end $$;
SQL
  psql -d "$work" -v ON_ERROR_STOP=1 -f supabase/tests/funcrowd_guidance.sql
  psql -d "$work" -v ON_ERROR_STOP=1 -f supabase/tests/payout_routing_invariants.sql
  # Roll back the release by restoring the verified 0042 backup into a fresh DB.
  dropdb "$work"; createdb "$work"; pg_restore -d "$work" --no-owner --exit-on-error "$backup"
  psql -d "$work" -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from ledger_entries where idempotency_key='upgrade-rehearsal-probe' and amount_cents=1234)<>1 then raise exception 'rollback_probe_changed'; end if;
 if (select enabled from subsystem_controls where subsystem='PAYOUT') is distinct from false then raise exception 'rollback_unpaused_payouts'; end if;
 if to_regclass('public.funcrowd_guidance_progress') is not null then raise exception 'rollback_schema_not_restored'; end if;
end $$;
SQL
  dropdb "$work"
  echo "PRODUCTION_UPGRADE_REHEARSAL_PASS cycle=$cycle"
done
