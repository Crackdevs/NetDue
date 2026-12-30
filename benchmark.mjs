import {readFileSync} from 'node:fs';
import {gate} from './policy.mjs';
const run=JSON.parse(readFileSync(new URL('./evidence/boundary.json',import.meta.url)));
if(!run.allExpected||run.authorizedPayment!==false||run.previews.length!==7)throw Error('Incomplete comparison');
const threshold=2500000n;
const rows=run.previews.map((p,i)=>{
 if(BigInt(p.amountIn)!==2490000n+BigInt(i)*10000n||!p.validated)throw Error('Unexpected amount');
 const verdict=gate(p,Date.parse(p.at),threshold);
 return {amount:p.amount,expected:p.amountOut,minimum:p.minAmountOut,
   nominalOK:BigInt(p.amountIn)>=threshold,estimateOK:BigInt(p.amountOut)>=threshold,
   minimumOK:verdict==='AMOUNT_ONLY',reason:verdict};
});
console.log(JSON.stringify({scope:'Deliberately selected historical cases using a 2.50 USDC example minimum. No payments or user outcomes.',rows,
 nominalOnly:rows.filter(r=>r.nominalOK&&!r.minimumOK).length,
 optimistic:rows.filter(r=>r.estimateOK&&!r.minimumOK).length},null,2));
