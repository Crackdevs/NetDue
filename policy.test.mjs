import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {gate,route,USDT,parseUnits,checkPlan,planExpiresAt} from './policy.mjs';
import {sample,fixedCases,replay} from './replay.mjs';
import {estimate,decimal} from './candidate.mjs';
for(const [i,reason] of ['PAIR_NOT_LISTED','EXPECTED_SHORT','AMOUNT_ONLY','EXPECTED_SHORT','MINIMUM_SHORT','AMOUNT_ONLY'].entries())
 test('captured '+fixedCases[i].test,()=>assert.equal(fixedCases[i].observed,reason));
for(const k of ['small','invoice'])test('adaptive '+k+' fits simulated budget',()=>assert.equal(route(sample(k)),'PREVIEW_CANDIDATE_ONLY'));
const scen=(name,change,expected)=>test(name,()=>{
 const s=structuredClone(sample());change(s);assert.equal(route(s),expected);
});
scen('cap just covers maximum',s=>s.cap=BigInt(s.swap.maxAmountIn),'PREVIEW_CANDIDATE_ONLY');
scen('one base unit over budget',s=>s.cap=BigInt(s.swap.maxAmountIn)-1n,'OVER_CAP');
scen('missing cap',s=>delete s.cap,'OVER_CAP');
scen('wrong source chain',s=>s.swap.from='USDT@eth','BAD_CONVERSION');
scen('wrong output token',s=>s.swap.to=USDT,'BAD_CONVERSION');
scen('wrong token version',s=>s.last.asset='bridged-usdc','TOKEN_CHANGED');
scen('memo or unknown route',s=>s.last.destinationChain='na','UNKNOWN_PAIR');
scen('wrong signer profile',s=>s.last.sameProfile=false,'STALE_OR_UNVERIFIED');
scen('recipient changed',s=>s.last.sameRecipient=false,'CHECK_DESTINATION');
scen('wrong contract',s=>s.last.verifyingContract='intents.near','CHECK_DESTINATION');
scen('base units as JS number rejected',s=>s.swap.maxAmountIn=1e18,'MALFORMED_INPUT');
scen('gross amount mismatch',s=>s.last.amountIn='2540001','QUANTITY_MISMATCH');
scen('last preview before conversion quote',s=>s.last.at=s.first.at,'NEW_PREVIEW_REQUIRED');
scen('rate worsens on repeat',s=>s.last.minAmountOut='2499999','MINIMUM_SHORT');
scen('final amount below floor',s=>{s.last.amountOut='2499999';s.last.minAmountOut='2499000'},'EXPECTED_SHORT');
scen('stale quote',s=>s.t+=120001,'STALE_OR_UNVERIFIED');
scen('quote expires within 15 seconds',s=>s.swap.deadline=new Date(s.t+10000).toISOString(),'STALE_OR_UNVERIFIED');
scen('min output greater than estimate',s=>s.last.minAmountOut='2600000','BAD_AMOUNT');
scen('no service health observation',s=>delete s.availability,'CHECK_VENUE');
scen('service suspended',s=>s.availability='major_outage','CHECK_VENUE');
scen('service check over five minutes old',s=>s.feedTime=s.t-300001,'CHECK_VENUE');
scen('malformed date',s=>s.first.at='bad','STALE_OR_UNVERIFIED');
scen('insufficient conversion',s=>s.swap.minAmountOut='2520000','QUANTITY_MISMATCH');
scen('account goal higher than minimum',s=>s.goal=2530000n,'MINIMUM_SHORT');
test('integer round up from two live scenarios',()=>{
 assert.equal(estimate(2500000n,2500000n,2470248n),2540000n);
 assert.equal(estimate(100000000n,100000000n,98995248n),101020000n);
});
test('estimate refuses implausible step',()=>assert.throws(()=>estimate(2500000n,2500000n,1000000n)));
test('unknown route is never approved',()=>assert.equal(gate(null,0),'BAD_AMOUNT'));

test('the seven deliberately selected observations reproduce the archived comparison exactly',()=>{
 const actual=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./benchmark.mjs',import.meta.url))]));
 const archived=JSON.parse(readFileSync(new URL('./evidence/comparison.json',import.meta.url)));
 assert.deepEqual(actual,archived);
 assert.deepEqual(actual.rows.filter(r=>r.estimateOK&&!r.minimumOK).map(r=>r.amount),['2.51','2.52','2.53']);
 assert.equal(actual.optimistic,3);
 assert.equal(actual.rows.length,7);
 const a=actual.rows[4],b=actual.rows[5];
 assert.deepEqual([a.amount,decimal(a.expected,6),decimal(a.minimum,6)],['2.53','2.525200','2.499948']);
 assert.equal(2500000n-BigInt(a.minimum),52n);
 assert.deepEqual([b.amount,decimal(b.minimum,6)],['2.54','2.509848']);
});

test('all three dated capture sets validate in order, fail one input unit below cost, and expire',()=>{
 const {adjustments}=replay();
 assert.equal(adjustments.length,3);
 for(const result of adjustments){
   assert.equal(result.result,'PREVIEW_CANDIDATE_ONLY');
   assert.deepEqual(result.withdrawalContracts,['intents.far','intents.far','intents.far']);
   assert.equal(result.wrongContract,'CHECK_DESTINATION');
   assert.equal(result.oneUnitUnderCost,'OVER_CAP');
   assert.equal(result.expired,'STALE_OR_UNVERIFIED');
 }
 assert.deepEqual(adjustments[2],{
   withdrawalContracts:['intents.far','intents.far','intents.far'],wrongContract:'CHECK_DESTINATION',
   goal:'250.000000',initialMinimumUSDC:'247.495248',grossUSDC:'252.540000',
   minimumUSDC:'250.009848',maxUpFrontUSDT:'255.330999768089775327',
   exampleCapUSDT:'256.000000000000000000',result:'PREVIEW_CANDIDATE_ONLY',
   cap255:'OVER_CAP',oneUnitUnderCost:'OVER_CAP',expired:'STALE_OR_UNVERIFIED'
 });
});

test('money parsing is exact and rejects missing, malformed, rounded or floating-point input',()=>{
 assert.equal(parseUnits('0',6),0n);
 assert.equal(parseUnits('0.000001',6),1n);
 assert.equal(parseUnits('0.000000000000000001',18),1n);
 assert.equal(parseUnits('255.330999768089775327',18),255330999768089775327n);
 for(const v of [1,1n,NaN,undefined,null,true,{},'', ' 1', '1\n', '1.', '.1', '-1','+1','1e3','1,000','0.0000001','1'.repeat(46)])
   assert.throws(()=>parseUnits(v,6));
 assert.throws(()=>parseUnits('0.0000000000000000001',18));
});

const planCase=(name,change,expected)=>test(name,()=>{
 const plan=sample('contractor');
 change(plan);
 assert.equal(checkPlan(plan),expected);
});
planCase('one micro-USDC short of the target',p=>p.last.minAmountOut='249999999','MINIMUM_SHORT');
planCase('one micro-USDC short of the recipient requirement',p=>p.floor=250009849n,'MINIMUM_SHORT');
planCase('equality at both exact limits passes',p=>{
 p.cap=BigInt(p.swap.maxAmountIn);p.floor=BigInt(p.last.minAmountOut);
},'PREVIEW_CANDIDATE_ONLY');
planCase('exchange minimum missing',p=>delete p.floor,'MISSING_TERMS');
planCase('private cap missing',p=>delete p.cap,'MISSING_TERMS');
planCase('missing nominal minimum',p=>delete p.nominal.minAmountOut,'MISSING_TERMS');
planCase('missing revised minimum',p=>delete p.first.minAmountOut,'MISSING_TERMS');
planCase('missing conversion minimum',p=>delete p.swap.minAmountOut,'MISSING_TERMS');
planCase('missing maximum input',p=>delete p.swap.maxAmountIn,'MISSING_TERMS');
planCase('blank maximum input',p=>p.swap.maxAmountIn='','MISSING_TERMS');
planCase('missing repeat minimum never falls back to expected',p=>p.last.minAmountOut=null,'MISSING_TERMS');
planCase('zero maximum input rejected',p=>p.swap.maxAmountIn='0','MALFORMED_INPUT');
planCase('quoted cost disagrees with maximum input',p=>p.swap.amountIn='1','BAD_CONVERSION');
planCase('the gross amount must match the new estimate',p=>p.nominal.minAmountOut='247700000','QUANTITY_MISMATCH');
planCase('nominal amount belongs to a different target',p=>p.goal+=1n,'QUANTITY_MISMATCH');
planCase('response echoes a different target',p=>p.selection.goalUSDC='250.000001','QUANTITY_MISMATCH');
planCase('response omits the requested target',p=>delete p.selection.goalUSDC,'MALFORMED_INPUT');
planCase('conversion trial declaration differs from actual amount',p=>p.swap.amount='250','QUANTITY_MISMATCH');
planCase('nominal uses another destination',p=>p.nominal.sameRecipient=false,'CHECK_DESTINATION');
planCase('nominal uses the wrong chain',p=>p.nominal.destinationChain='bsc','UNKNOWN_PAIR');
planCase('conversion uses a different profile',p=>p.swap.sameProfile=false,'STALE_OR_UNVERIFIED');
planCase('conversion must be exact output',p=>p.swap.swapType='EXACT_INPUT','BAD_CONVERSION');
planCase('a shortfall cannot mask an invalid route',p=>{
 p.last.minAmountOut='249999999';p.swap.from='USDT@eth';
},'BAD_CONVERSION');
planCase('all four previews are required',p=>p.rows.pop(),'MALFORMED_INPUT');
planCase('strict order between nominal and revised',p=>p.first.at=p.nominal.at,'NEW_PREVIEW_REQUIRED');
planCase('strict order between revised and conversion',p=>p.swap.at=p.first.at,'NEW_PREVIEW_REQUIRED');
planCase('strict order between conversion and repeat',p=>p.last.at=p.swap.at,'NEW_PREVIEW_REQUIRED');
planCase('future quote',p=>p.t--,'STALE_OR_UNVERIFIED');
planCase('time without a zone',p=>p.swap.deadline=p.swap.deadline.slice(0,-1),'STALE_OR_UNVERIFIED');
planCase('calendar overflow is not an acceptable date',p=>p.swap.deadline='2027-02-30T00:00:00Z','STALE_OR_UNVERIFIED');
planCase('exactly five minutes since public status check',p=>p.selection.readAt=new Date(p.t-300000).toISOString(),'CHECK_VENUE');
planCase('status postdates initial preview',p=>p.selection.readAt=p.first.at,'CHECK_VENUE');
planCase('status unavailable',p=>p.selection.availability='unknown','CHECK_VENUE');

test('usable window ends at the earliest age, deadline margin or status cutoff',()=>{
 const p=sample('contractor');
 const cutoff=Date.parse(p.nominal.at)+120000;
 assert.equal(planExpiresAt(p),cutoff);
 assert.equal(checkPlan({...p,t:cutoff-1}),'PREVIEW_CANDIDATE_ONLY');
 assert.equal(checkPlan({...p,t:cutoff}),'STALE_OR_UNVERIFIED');
 p.last.deadline=new Date(p.t+15001).toISOString();
 assert.equal(planExpiresAt(p),p.t+1);
 assert.equal(checkPlan(p),'PREVIEW_CANDIDATE_ONLY');
 assert.equal(checkPlan({...p,t:p.t+1}),'STALE_OR_UNVERIFIED');
 p.selection.readAt=new Date(p.t-300000).toISOString();
 assert.equal(planExpiresAt(p),p.t);
 assert.equal(checkPlan(p),'CHECK_VENUE');
 delete p.swap.deadline;
 assert.ok(Number.isNaN(planExpiresAt(p)));
});

test('missing or unstructured preview data fails closed',()=>{
 for(const value of [undefined,null,'',false,[],{}]){
   assert.equal(checkPlan(value),'MALFORMED_INPUT');
   assert.ok(Number.isNaN(planExpiresAt(value)));
 }
});

test('the 2.50 example is not a hidden floor when a different threshold is supplied',()=>{
 const q=sample().nominal,t=Date.parse(q.at);
 assert.equal(gate(q,t),'EXPECTED_SHORT');
 assert.equal(gate(q,t,2470248n),'AMOUNT_ONLY');
 assert.equal(gate(q,t,2470249n),'MINIMUM_SHORT');
});
