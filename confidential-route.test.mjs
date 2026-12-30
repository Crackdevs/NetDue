import test from 'node:test';
import assert from 'node:assert/strict';
import { confidentialPreview } from './confidential-route.mjs';

const t=Date.UTC(2026,11,30,5,56,11);
const now=()=>t;
const sample=()=>({
  kind:'confidential',goal:'250',expires:t+58000,
  rows:[['250000000000000000000','249737312','248488625'],
        ['251540000000000000000','251275708','250019329'],
        ['251540000000000000000','251275708','250019329']]
    .map(([amountIn,amountOut,minAmountOut],i)=>({
      amountIn,amountOut,minAmountOut,at:new Date(t-1800+i*600).toISOString()
    }))
});
test('the browser sends only the target and accepts matching rechecks', async()=>{
  const plan=sample(), calls=[];
  const value=await confidentialPreview('250',{now,request:async (url,init)=>{
    calls.push([url,init]);
    return Response.json(plan);
  }});
  assert.deepEqual(plan,value);
  assert.equal(calls.length,1);
  const [[url,init]]=calls;
  assert.match(url,/\/api\/preview$/);
  assert.equal(init.credentials,'omit');
  assert.equal(init.redirect,'error');
  assert.equal(init.body,'{"goal":"250"}');
  assert.deepEqual(init.headers,{'Content-Type':'application/json'});
});
test('no requests for invalid targets', async()=>{
  let count=0;
  for (const goal of ['0','2.499999','NaN','250.0000001','-4','250e2',250,'100000']) {
    await assert.rejects(confidentialPreview(goal,{now,request:()=>count++}),/INVALID_REQUEST/);
  }
  assert.equal(count,0);
});
test('ignore wrong modes, amounts, dates, missing bounds and stale data', async()=>{
  for (const edit of [
    p=>p.kind='public', p=>p.goal='251', p=>p.rows.pop(), p=>p.expires=t, p=>p.expires=t+90000,
    p=>p.rows[1].amountIn='251000000000000000000',p=>p.rows[2].amountIn='1',
    p=>p.rows[0].amountIn='1', p=>p.rows[0].minAmountOut='0', p=>p.rows[2].minAmountOut='310000000',
    p=>p.rows[2].at=p.rows[1].at,p=>p.rows[1].at='invalid',p=>p.rows[0].at=new Date(t-62000).toISOString()
  ]) {
    const plan=sample();
    edit(plan);
    await assert.rejects(confidentialPreview('250',{now,request:async()=>Response.json(plan)}),/UNVERIFIED_QUOTE|STALE_QUOTE/);
  }
});
test('provider errors never trigger a public route or expose diagnostics',async()=>{
  let n=0;
  for (const [status,code] of [[429,'RATE_LIMIT'],[503,'CONFIDENTIAL_UNAVAILABLE']]) {
    await assert.rejects(confidentialPreview('250',{now,request:async()=>{
      n++;
      return Response.json({error:'untrusted'},{status});
    }}),err=>err.message===code);
  }
  assert.equal(n,2);
});
