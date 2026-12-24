\set ON_ERROR_STOP on
begin;
do $$
declare a uuid;b uuid;z uuid;paid_id uuid;r record;old_revision text;new_revision text;
begin
 insert into participants(first_name,email,country_code,primary_language_code)
 values('Wallet A','wallet-summary-a@example.test','US','en') returning id into a;
 insert into participants(first_name,email,country_code,primary_language_code)
 values('Wallet B','wallet-summary-b@example.test','US','en') returning id into b;
 insert into participants(first_name,email,country_code,primary_language_code)
 values('Wallet Zero','wallet-summary-z@example.test','US','en') returning id into z;
 -- More than the former 20-entry UI limit. Every earned cent still counts.
 insert into ledger_entries(participant_id,entry_type,amount_cents,currency,idempotency_key)
 select a,'CAMPAIGN_EARNING',100,'USD','wallet-summary-earning-'||i from generate_series(1,25) i;
 insert into ledger_entries(participant_id,entry_type,amount_cents,currency,idempotency_key) values
  (a,'REFERRAL_EARNING',500,'USD','wallet-summary-referral'),
  (a,'ADJUSTMENT',200,'USD','wallet-summary-adjustment'),
  (a,'REVERSAL',-100,'USD','wallet-summary-reversal'),
  (a,'CAMPAIGN_EARNING',900,'EUR','wallet-summary-eur'),
  (b,'CAMPAIGN_EARNING',9999,'USD','wallet-summary-other');
 insert into payouts(participant_id,amount_cents,currency,state,idempotency_key)
 values(a,1000,'USD','PAID','wallet-summary-paid') returning id into paid_id;
 insert into ledger_entries(participant_id,payout_id,entry_type,amount_cents,currency,idempotency_key)
 values(a,paid_id,'PAYOUT',-1000,'USD','wallet-summary-paid-ledger');
 insert into payouts(participant_id,amount_cents,currency,state,idempotency_key) values
  (a,400,'USD','REQUESTED','wallet-summary-reserved'),
  (a,300,'USD','FAILED','wallet-summary-failed'),
  (a,100,'EUR','PROCESSING','wallet-summary-eur-reserved'),
  (b,100,'USD','PAID','wallet-summary-other-paid');

 select * into r from public.participant_wallet_summary(a) s where s.currency='USD';
 if r.earned_cents is distinct from 3000::bigint or r.paid_cents is distinct from 1000::bigint or r.available_cents is distinct from 1700
 then raise exception 'wallet_usd_lifetime_totals_wrong:%',row_to_json(r); end if;
 if r.available_cents is distinct from public.participant_available_balance(a,'USD')
 then raise exception 'wallet_old_balance_rpc_mismatch'; end if;
 old_revision:=r.balance_revision;
 select * into r from public.participant_wallet_summary(a) s where s.currency='EUR';
 if r.earned_cents is distinct from 900::bigint or r.paid_cents is distinct from 0::bigint or r.available_cents is distinct from 800
 then raise exception 'wallet_currency_isolation_failed:%',row_to_json(r); end if;
 if (select count(*) from public.participant_wallet_summary(a))<>2
 then raise exception 'wallet_currency_count_wrong'; end if;
 select * into r from public.participant_wallet_summary(b) s where s.currency='USD';
 if r.earned_cents is distinct from 9999::bigint or r.paid_cents is distinct from 100::bigint
 then raise exception 'wallet_participant_scope_wrong'; end if;

 select * into r from public.participant_wallet_summary(z);
 if r.currency is distinct from 'USD' or r.earned_cents is distinct from 0::bigint or r.paid_cents is distinct from 0::bigint or r.available_cents is distinct from 0
 then raise exception 'wallet_empty_default_wrong'; end if;
 if exists(select 1 from public.participant_wallet_summary(gen_random_uuid()))
 then raise exception 'wallet_unrecognized_participant_should_be_empty'; end if;

 insert into ledger_entries(participant_id,entry_type,amount_cents,currency,idempotency_key)
 values(a,'CAMPAIGN_EARNING',400,'USD','wallet-summary-new-balance');
 select s.balance_revision into new_revision from public.participant_wallet_summary(a) s where s.currency='USD';
 if old_revision is not distinct from new_revision then raise exception 'wallet_revision_did_not_change'; end if;
 if new_revision is distinct from (select s.balance_revision from public.participant_wallet_summary(a) s where s.currency='USD')
 then raise exception 'wallet_snapshot_revision_unstable'; end if;

 if has_function_privilege('anon','public.participant_wallet_summary(uuid)','EXECUTE') or
    has_function_privilege('authenticated','public.participant_wallet_summary(uuid)','EXECUTE') or
    not has_function_privilege('service_role','public.participant_wallet_summary(uuid)','EXECUTE')
 then raise exception 'wallet_summary_permissions_wrong'; end if;
end $$;
rollback;
select 'wallet summary lifetime, currency, reservation, and permissions invariants passed';
