\set ON_ERROR_STOP on
begin;
do $$
declare p uuid; q uuid; m uuid; paypal_method uuid; a uuid; b uuid; c uuid; d uuid; attempt uuid; manual_attempt uuid; failed_attempt uuid; outcome jsonb;
begin
 insert into participants(first_name,email,country_code,primary_language_code) values('Routing QA','routing-qa@example.test','US','en') returning id into p;
 insert into participants(first_name,email,country_code,primary_language_code) values('Routing QA 2','routing-qa2@example.test','US','en') returning id into q;
 insert into participant_payout_methods(participant_id,provider,provider_recipient_reference,label,status,is_default) values(p,'PAYPAL','routing@example.test','Test PayPal','VERIFIED',true) returning id into paypal_method;
 insert into participant_payout_methods(participant_id,provider,provider_recipient_reference,label,status,is_default) values(q,'MANUAL','test-manual','Test manual','VERIFIED',true);
 insert into ledger_entries(participant_id,entry_type,amount_cents,currency,idempotency_key) values(p,'CAMPAIGN_EARNING',5000,'USD','routing:earn1'),(q,'CAMPAIGN_EARNING',5000,'USD','routing:earn2');
 a:=request_participant_payout(p,1000,' usd ','routing:req1');
 if a is distinct from request_participant_payout(p,1000,'USD','routing:req1') then raise exception 'retry_not_idempotent'; end if;
 begin perform request_participant_payout(p,1100,'USD','routing:req1'); raise exception 'changed_amount_accepted'; exception when others then if sqlerrm<>'payout_idempotency_conflict' then raise; end if; end;
 begin perform request_participant_payout(q,1000,'USD','routing:req1'); raise exception 'cross_owner_key_accepted'; exception when others then if sqlerrm<>'payout_idempotency_conflict' then raise; end if; end;
 b:=request_participant_payout(q,1000,'USD','routing:req2');
 attempt:=create_payout_attempt(a,'routing:attempt1',null,'TEST');
 if (select provider from provider_payout_attempts where id=attempt)<>'paypal-payouts' then raise exception 'paypal_not_routed'; end if;
 if attempt is distinct from create_payout_attempt(a,'routing:attempt1',null,'TEST') then raise exception 'attempt_retry_not_idempotent'; end if;
 begin perform create_payout_attempt(b,'routing:attempt1',null,'TEST'); raise exception 'cross_payout_key_accepted'; exception when others then if sqlerrm<>'payout_attempt_idempotency_conflict' then raise; end if; end;
 begin perform create_payout_attempt(a,'routing:duplicate',null,'TEST'); raise exception 'second_attempt_accepted'; exception when others then if sqlerrm<>'payout_not_ready_for_attempt' then raise; end if; end;
 manual_attempt:=create_payout_attempt(b,'routing:attempt2',null,'TEST');
 if (select provider from provider_payout_attempts where id=manual_attempt)<>'manual-payout' then raise exception 'manual_routed_to_paypal'; end if;
 c:=request_participant_payout(p,1000,'USD','routing:req3');
 update participant_payout_methods set status='DISABLED',is_default=false where id=paypal_method;
 begin perform create_payout_attempt(c,'routing:attempt3',null,'TEST'); raise exception 'disabled_method_accepted'; exception when others then if sqlerrm<>'frozen_verified_payout_method_required' then raise; end if; end;
 -- Unknown outcomes remain reserved; payment and retries cannot duplicate the debit.
 perform reconcile_payout_attempt(attempt,'UNKNOWN',null,'{}',null,null,'TEST','Timeout');
 if participant_available_balance(p,'USD')<>3000 then raise exception 'reservation_incorrect'; end if;
 update provider_payout_attempts set submit_claimed_at=now() where id=attempt;
 perform reconcile_verified_paypal_attempt(attempt,'SUCCEEDED','routing-test-provider-ref','{}',null,'TEST','Confirmed test');
 outcome:=reconcile_verified_paypal_attempt(attempt,'SUCCEEDED','routing-test-provider-ref','{}',null,'TEST','Repeated test');
 if outcome->>'duplicate'<>'true' then raise exception 'duplicate_not_detected'; end if;
 outcome:=reconcile_verified_paypal_attempt(attempt,'FAILED','routing-test-provider-ref','{}','contradiction','TEST','Contradictory callback');
 if outcome->>'conflict'<>'true' then raise exception 'contradictory_terminal_not_detected'; end if;
 if (select count(*) from ledger_entries where payout_id=a and entry_type='PAYOUT')<>1 then raise exception 'duplicate_debit'; end if;
 if participant_available_balance(p,'USD')<>3000 then raise exception 'settlement_balance_incorrect'; end if;
 insert into participant_payout_methods(participant_id,provider,provider_recipient_reference,label,status,is_default) values(p,'PAYPAL','routing-new@example.test','New test PayPal','VERIFIED',true) returning id into m;
 d:=request_participant_payout(p,1000,'USD','routing:req4');
 failed_attempt:=create_payout_attempt(d,'routing:attempt4',null,'TEST');
 update provider_payout_attempts set submit_claimed_at=now() where id=failed_attempt;
 perform reconcile_verified_paypal_attempt(failed_attempt,'FAILED','routing-failed-ref','{}','definite failure','TEST','Provider definitive failure');
 outcome:=reconcile_verified_paypal_attempt(failed_attempt,'SUCCEEDED','routing-failed-ref','{}',null,'TEST','Contradiction must require review');
 if outcome->>'conflict'<>'true' or (select state from payouts where id=d)<>'FAILED' or exists(select 1 from ledger_entries where payout_id=d and entry_type='PAYOUT') then raise exception 'failed_attempt_reopened'; end if;
 if has_function_privilege('anon','public.reconcile_verified_paypal_attempt(uuid,text,text,jsonb,text,text,text)','execute') or has_function_privilege('authenticated','public.reconcile_verified_paypal_attempt(uuid,text,text,jsonb,text,text,text)','execute') then raise exception 'public_verified_paypal_rpc'; end if;
 if has_function_privilege('anon','public.create_payout_attempt(uuid,text,uuid,text)','execute') or has_function_privilege('authenticated','public.request_participant_payout(uuid,integer,text,text)','execute') then raise exception 'public_payout_rpc'; end if;
end $$;
rollback;
select 'PAYOUT_ROUTING_PASS' result;
