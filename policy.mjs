import {estimate} from './candidate.mjs';

// All comparisons use integer base units. No result authorizes a payment.
export const USDT='nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near';
export const USDC='nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near';
export const BNB='nep141:bnb.omdep.near';
const QUOTE_AGE_MS=120000, DEADLINE_MARGIN_MS=15000, STATUS_AGE_MS=300000;

// Zero is distinct from an omitted value. Callers apply the field's lower bound.
export function parseUnits(value,decimals){
  if(!Number.isInteger(decimals)||decimals<0||decimals>45||
     typeof value!=='string'||value.length>46||!/^\d+(?:\.\d+)?$/.test(value))
    throw Error('Invalid decimal amount');
  const [whole,fraction='']=value.split('.');
  if(fraction.length>decimals||whole.length+decimals>45)throw Error('Invalid amount precision');
  return BigInt(whole+fraction.padEnd(decimals,'0'));
}

function amount(value){
  const parsed=parseUnits(value,0);
  if(parsed<=0n)throw Error('Amount must be positive');
  return parsed;
}

// Require a full, zoned timestamp. Date.parse alone normalizes some invalid
// calendar dates and accepts ambiguous local times and numeric strings.
function timestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value))return NaN;
  const day=value.slice(0,10), parsed=Date.parse(day);
  if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==day)return NaN;
  return Date.parse(value);
}

function quoteCutoff(q){
  return Math.min(timestamp(q?.at)+QUOTE_AGE_MS,timestamp(q?.deadline)-DEADLINE_MARGIN_MS);
}

// At the cutoff, the preview is already unusable. Malformed plans have no usable deadline.
export function planExpiresAt(plan){
  const {rows,selection}=plan??{};
  if(!Array.isArray(rows)||rows.length!==4)return NaN;
  return Math.min(timestamp(selection?.readAt)+STATUS_AGE_MS,...rows.map(quoteCutoff));
}

function fresh(q,t){
  return q?.status==='preview'&&q.sameProfile===true&&q.validated===true&&
    Number.isSafeInteger(t)&&timestamp(q.at)<=t&&t<quoteCutoff(q);
}
const absent=value=>value===undefined||value===null||value==='';
const withdrawalChecks=['AMOUNT_ONLY','EXPECTED_SHORT','MINIMUM_SHORT'];

// The default cutoffs belong to the historical benchmark. Explicit targets
// use the caller's actual threshold, including their chosen deposit minimum.
export function gate(q,t,goal=0n){
  try{
    if(!q||typeof goal!=='bigint'||goal<0n)return 'BAD_AMOUNT';
    if(absent(q.minAmountOut))return 'MISSING_TERMS';
    if(!fresh(q,t))return 'STALE_OR_UNVERIFIED';
    if(q.kind!=='withdraw'||q.verifyingContract!=='intents.far'||q.sameRecipient!==true)return 'CHECK_DESTINATION';
    if(q.asset!==q.destinationAsset)return 'TOKEN_CHANGED';
    if(q.asset===USDT&&q.destinationChain==='bsc')return 'PAIR_NOT_LISTED';
    const base=q.asset===USDC&&q.destinationChain==='base'&&q.symbol==='USDC';
    const native=q.asset===BNB&&q.destinationChain==='bsc'&&q.symbol==='BNB';
    if(!base&&!native)return 'UNKNOWN_PAIR';
    const target=goal||(base?2500000n:10000000000000000n);
    const gross=amount(q.amountIn),expected=amount(q.amountOut),minimum=amount(q.minAmountOut);
    if(minimum>expected||expected>gross)return 'BAD_AMOUNT';
    if(expected<target)return 'EXPECTED_SHORT';
    if(minimum<target)return 'MINIMUM_SHORT';
    return 'AMOUNT_ONLY';
  }catch{return 'BAD_AMOUNT';}
}

// Validate both revised withdrawals and the intervening conversion before
// returning an amount verdict. A shortfall cannot mask invalid evidence.
export function route(plan){
  try{
    const {first,swap,last,goal,cap,t,availability,feedTime}=plan;
    if(availability!=='operational'||!Number.isSafeInteger(t)||!Number.isSafeInteger(feedTime)||
       feedTime>t||t-feedTime>=STATUS_AGE_MS)return 'CHECK_VENUE';
    if(typeof goal!=='bigint'||goal<=0n)return 'BAD_AMOUNT';
    let shortfall;
    for(const q of [first,last]){
      const state=gate(q,t,goal);
      if(!withdrawalChecks.includes(state))return state;
      if(q.asset!==USDC)return 'UNKNOWN_PAIR';
      if(state!=='AMOUNT_ONLY')shortfall=state;
    }
    if(absent(swap?.maxAmountIn)||absent(swap?.minAmountOut))return 'MISSING_TERMS';
    if(!fresh(swap,t))return 'STALE_OR_UNVERIFIED';
    if(timestamp(first.at)>=timestamp(swap.at)||timestamp(swap.at)>=timestamp(last.at))return 'NEW_PREVIEW_REQUIRED';
    if(swap.kind!=='swap'||swap.symbol!=='USDC'||swap.from!==USDT||swap.to!==USDC||
       swap.swapType!=='EXACT_OUTPUT')return 'BAD_CONVERSION';
    const gross=amount(first.amountIn);
    if(amount(last.amountIn)!==gross||amount(swap.amountOut)!==gross||
       amount(swap.minAmountOut)!==gross)return 'QUANTITY_MISMATCH';
    const required=amount(swap.maxAmountIn);
    if(amount(swap.amountIn)!==required)return 'BAD_CONVERSION';
    if(shortfall)return shortfall;
    if(typeof cap!=='bigint'||cap<required)return 'OVER_CAP';
    return 'PREVIEW_CANDIDATE_ONLY';
  }catch{return 'MALFORMED_INPUT';}
}

// Clock t is the time of the final observation for archived fixtures ONLY.
// The local service and browser pass current time for a fresh preview.
export function checkPlan(plan){
  try{
    const {rows,selection,goal,cap,floor,t}=plan;
    if(!Array.isArray(rows)||rows.length!==4||!selection)return 'MALFORMED_INPUT';
    if([goal,cap,floor].some(absent)||rows.some(q=>absent(q?.minAmountOut))||
       absent(rows[2]?.maxAmountIn))return 'MISSING_TERMS';
    if([goal,cap,floor].some(v=>typeof v!=='bigint')||goal<=0n||cap<=0n||floor<0n)return 'BAD_AMOUNT';
    const [nominal,first,swap,last]=rows;
    const initial=gate(nominal,t,goal);
    if(!withdrawalChecks.includes(initial))return initial;
    if(nominal.asset!==USDC)return 'UNKNOWN_PAIR';
    if(amount(nominal.amountIn)!==goal||parseUnits(nominal.amount,6)!==goal||
       parseUnits(selection.goalUSDC,6)!==goal)return 'QUANTITY_MISMATCH';
    const feedTime=timestamp(selection.readAt);
    if(feedTime>timestamp(nominal.at))return 'CHECK_VENUE';
    if(timestamp(nominal.at)>=timestamp(first.at))return 'NEW_PREVIEW_REQUIRED';
    const revised=estimate(goal,goal,amount(nominal.minAmountOut));
    if(amount(first.amountIn)!==revised||
       [first,swap,last].some(q=>parseUnits(q.amount,6)!==revised))return 'QUANTITY_MISMATCH';
    return route({first,swap,last,goal:goal>floor?goal:floor,cap,t,
      feedTime,availability:selection.availability});
  }catch{return 'MALFORMED_INPUT';}
}
