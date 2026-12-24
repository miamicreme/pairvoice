import {describe,it,expect} from 'vitest';
import {publicSignupResponse} from './signup-response';
describe('signup public response',()=>{
 it('drops unknown personal and internal fields',()=>expect(publicSignupResponse({ok:true,participantCode:'A',pairCode:'B',inviteCode:'C',referrerEmail:'private@example.test',internalId:'secret'},'PENDING')).toEqual({ok:true,participantCode:'A',pairCode:'B',inviteCode:'C',partnerLinkStatus:'PENDING'}));
 it('does not reflect non-string codes',()=>expect(publicSignupResponse({ok:true,inviteCode:{secret:'private'}}).inviteCode).toBeUndefined());
});
