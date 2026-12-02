/** Public, display-only plans. Account activation remains strictly manual. */
export const SUPPORT_WHATSAPP = '918789703395';
export const DISPLAY_PLANS = Object.freeze([
  Object.freeze({id:'6-month',title:'6 Months',months:6,price:6000}),
  Object.freeze({id:'12-month',title:'12 Months',months:12,price:8000})
]);
export function planEnquiryUrl(plan){
  if(!DISPLAY_PLANS.includes(plan))throw new Error('Invalid pricing plan');
  const amount=Number(plan.price).toLocaleString('en-IN');
  const text=`Namaste MLM BILL SOFTWARE Team, mujhe ${plan.title} ka plan (₹${amount}) lena hai. Kripya manual activation aur payment details batayein.`;
  return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;
}
