// Propose a new input from observed minimum, rounded up to the next cent.
// Only a NEW preview can validate this estimate. It need not be the smallest valid amount.
export function estimate(gross, floor, minimum) {
  if([gross,floor,minimum].some(x=>typeof x!=='bigint'||x<=0n))throw Error('Missing amounts');
  if(minimum>=floor)return gross;
  const cent=10000n;
  const guess=(gross*floor+minimum*cent-1n)/(minimum*cent)*cent;
  if(guess>gross*110n/100n)throw Error('Change exceeds demo bound');
  return guess;
}
export function decimal(value,n){
 value=BigInt(value);
 const power=10n**BigInt(n);
 return String(value/power)+'.'+String(value%power).padStart(n,'0');
}
