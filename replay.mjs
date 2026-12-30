import {readFileSync} from 'node:fs';
import {gate,checkPlan,parseUnits} from './policy.mjs';
import {decimal} from './candidate.mjs';
const read=name=>JSON.parse(readFileSync(new URL('./captures/'+name+'.json',import.meta.url)));
const fixed=read('final'),auto=read('adaptive'),status=read('status');
const repeat=JSON.parse(readFileSync(new URL('./evidence/repeat.json',import.meta.url)));
const component=status.components.find(x=>x.name==='USDC (USDC) - Base');
export const fixedCases=fixed.previews.filter(x=>['unsupported-pair','bnb-nominal','bnb-higher','nominal','expected-only','candidate'].includes(x.label))
 .map(q=>({test:q.label,observed:gate(q,Date.parse(q.at))}));
export function sample(lot='small'){
 const contractor=lot==='contractor';
 if(!contractor&&lot!=='invoice'&&lot!=='small')throw Error('Unknown fixture');
 const rows=structuredClone(contractor?repeat.previews:auto.previews.filter(p=>p.label.startsWith(lot+'-')));
 const [nominal,first,swap,last]=rows;
 const selection=contractor?{...repeat.selection}:{goalUSDC:nominal.amount,availability:component?.status,readAt:status.checkedUTC};
 const goal=parseUnits(nominal.amount,6),floor=2500000n;
 const cap=parseUnits(contractor?selection.capUSDT:lot==='small'?'2.60':'103',18);
 return {rows,selection,nominal,first,swap,last,goal,cap,floor,
   availability:selection.availability,feedTime:Date.parse(selection.readAt),t:Date.parse(last.at)};
}
export function replay(){
 return {scope:'Historical quote comparisons from 28 December 2026. No account-specific deposit instructions or funds. No payment approval.',fixedCases,adjustments:['small','invoice','contractor'].map(k=>{
  const s=sample(k);
  // Alter a copy of the last withdrawal only. Prices and the cap stay fixed.
  const wrongContract=structuredClone(s);
  wrongContract.last.verifyingContract='intents.near';
  return {goal:decimal(s.goal,6),initialMinimumUSDC:decimal(s.nominal.minAmountOut,6),
    withdrawalContracts:[s.nominal,s.first,s.last].map(q=>q.verifyingContract),
    wrongContract:checkPlan(wrongContract),
    grossUSDC:decimal(s.first.amountIn,6),minimumUSDC:decimal(s.last.minAmountOut,6),
    maxUpFrontUSDT:decimal(s.swap.maxAmountIn,18),exampleCapUSDT:decimal(s.cap,18),
    result:checkPlan(s),oneUnitUnderCost:checkPlan({...s,cap:BigInt(s.swap.maxAmountIn)-1n}),
    expired:checkPlan({...s,t:s.t+121000}),
    ...(k==='contractor'?{cap255:checkPlan({...s,cap:parseUnits('255',18)})}:{})};
 })};
}
if(process.argv[1]?.endsWith('replay.mjs'))console.log(JSON.stringify(replay(),null,2));
