#!/usr/bin/env bash
# Runs only against the disposable GitHub Actions Postgres service. Never use a
# shared/staging/production database for this multi-session fixture.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == "true" ]] || { echo "CI only"; exit 1; }
db=(psql -X -qAt -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1)
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
"${db[@]}" <<'SQL'
do $$
declare c uuid; v uuid; a uuid; b uuid; ea uuid; eb uuid; pa uuid; pb uuid;
begin
 insert into campaigns(slug,name,active) values('existing-concurrency-ci','Concurrency fixture',true) returning id into c;
 insert into campaign_versions(campaign_id,version,status,market_code,country_code,language_code,sessions_required,target_seconds_min,target_seconds_max,hard_seconds_min,hard_seconds_max,pair_compensation_cents,currency)
 values(c,1,'PUBLISHED','US','US','en',1,60,120,30,180,6000,'USD') returning id into v;
 insert into participants(first_name,email,country_code,primary_language_code) values('A','existing-concurrency-a@example.test','US','en') returning id into a;
 insert into participants(first_name,email,country_code,primary_language_code) values('B','existing-concurrency-b@example.test','US','en') returning id into b;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,a,'QUALIFIED') returning id into ea;
 insert into campaign_enrollments(campaign_id,campaign_version_id,participant_id,state) values(c,v,b,'QUALIFIED') returning id into eb;
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pa;
 insert into pair_members(pair_id,enrollment_id,role) values(pa,ea,'A');
 insert into pairs(campaign_id,campaign_version_id,state) values(c,v,'PARTNER_PENDING') returning id into pb;
 insert into pair_members(pair_id,enrollment_id,role) values(pb,eb,'A');
end $$;
SQL

# Wait for the first transaction's real advisory lock, not an arbitrary delay.
wait_for_lock() {
  local app="$1" i
  for i in $(seq 1 100); do
    if [[ "$("${db[@]}" -c "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where l.locktype='advisory' and l.granted and a.application_name='$app'")" != "0" ]]; then return 0; fi
    sleep 0.05
  done
  echo "First request did not acquire campaign lock" >&2
  return 1
}

# Two simultaneous duplicate requests must return one ID, not a unique violation.
request_sql="select request_existing_partner((select id from participants where email='existing-concurrency-a@example.test'),(select public_code from participants where email='existing-concurrency-b@example.test'),'existing-concurrency-ci');"
PGAPPNAME=pairvoice-concurrency-request-a "${db[@]}" >"$tmp/request-a" 2>&1 <<SQL &
begin;
set local lock_timeout='8s';
$request_sql
select pg_sleep(2);
commit;
SQL
first=$!
wait_for_lock pairvoice-concurrency-request-a
PGAPPNAME=pairvoice-concurrency-request-b "${db[@]}" >"$tmp/request-b" 2>&1 <<SQL &
begin;
set local lock_timeout='8s';
$request_sql
commit;
SQL
second=$!
wait "$first" || { cat "$tmp/request-a"; exit 1; }
wait "$second" || { cat "$tmp/request-b"; exit 1; }
id_a="$(grep -E '^[a-f0-9-]{36}$' "$tmp/request-a")"
id_b="$(grep -E '^[a-f0-9-]{36}$' "$tmp/request-b")"
[[ -n "$id_a" && "$id_a" == "$id_b" ]] || { echo "Duplicate requests returned different IDs"; exit 1; }

# Competing A->B and B->A acceptances hold the same campaign lock. The winner
# commits and atomically cancels the loser, which must return CANCELLED.
"${db[@]}" -c "select request_existing_partner((select id from participants where email='existing-concurrency-b@example.test'),(select public_code from participants where email='existing-concurrency-a@example.test'),'existing-concurrency-ci');" >/dev/null
PGAPPNAME=pairvoice-concurrency-accept-a "${db[@]}" >"$tmp/accept-a" 2>&1 <<'SQL' &
begin;
set local lock_timeout='8s';
select respond_existing_partner_request((select r.id from campaign_partner_requests r join participants p on p.id=r.requester_participant_id where p.email='existing-concurrency-a@example.test' and r.status='PENDING'),(select id from participants where email='existing-concurrency-b@example.test'),true);
select pg_sleep(2);
commit;
SQL
first=$!
wait_for_lock pairvoice-concurrency-accept-a
PGAPPNAME=pairvoice-concurrency-accept-b "${db[@]}" >"$tmp/accept-b" 2>&1 <<'SQL' &
begin;
set local lock_timeout='8s';
select respond_existing_partner_request((select r.id from campaign_partner_requests r join participants p on p.id=r.requester_participant_id where p.email='existing-concurrency-b@example.test'),(select id from participants where email='existing-concurrency-a@example.test'),true);
commit;
SQL
second=$!
wait "$first" || { cat "$tmp/accept-a"; exit 1; }
wait "$second" || { cat "$tmp/accept-b"; exit 1; }
grep -q '"status": "ACCEPTED"' "$tmp/accept-a"
grep -q '"status": "CANCELLED"' "$tmp/accept-b"
"${db[@]}" <<'SQL'
do $$
declare c uuid; canonical uuid; superseded uuid;
begin
 select id into c from campaigns where slug='existing-concurrency-ci';
 if (select count(*) from campaign_partner_requests where campaign_id=c and status='ACCEPTED')<>1
  then raise exception 'concurrent_accept_count_wrong'; end if;
 if (select count(*) from campaign_partner_requests where campaign_id=c and status='CANCELLED')<>1
  then raise exception 'competing_request_not_cancelled'; end if;
 select id into canonical from pairs where campaign_id=c and state='READINESS_PENDING';
 select id into superseded from pairs where campaign_id=c and state='CANCELLED';
 if canonical is null or superseded is null then raise exception 'pair_states_wrong'; end if;
 if (select count(*) from pair_members where pair_id=canonical and active=true)<>2 or
    exists(select 1 from pair_members where pair_id=superseded and active=true)
  then raise exception 'concurrent_membership_integrity_failed'; end if;
 if (select count(*) from pair_readiness_gates where pair_id=canonical and status in('PASSED','WAIVED'))<>1
  then raise exception 'concurrent_readiness_bypassed'; end if;
end $$;
select 'concurrent duplicate request and competing acceptance invariants passed';
SQL
