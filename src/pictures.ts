// One quiet drawn picture: a path climbing toward the horizon, in whispers of blue.
const H = new Date().getHours();
export const NIGHT = H >= 19 || H < 4;
export const DZ = H >= 4 && H < 16 ? 'اللهم بك أصبحنا' : 'اللهم بك أمسينا';

export function scene() {
  const sky = NIGHT ? '#E9EEF3' : '#F4F8FB';
  const orb = NIGHT
    ? `<circle cx="96" cy="150" r="30" fill="#FFFFFF"/><circle cx="109" cy="140" r="27" fill="${sky}"/>`
    : `<circle cx="96" cy="170" r="86" fill="#FFFFFF" opacity=".7"/><circle cx="96" cy="170" r="46" fill="#FFFFFF"/>`;
  return `<svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <rect width="400" height="500" fill="${sky}"/>${orb}
  <path d="M0 300 L70 248 L130 282 L205 226 L270 272 L330 238 L400 276 V500 H0Z" fill="#E3EEF5"/>
  <path d="M0 352 C70 318 140 340 210 326 S330 296 400 322 V500 H0Z" fill="#CFE3EE"/>
  <path d="M0 412 C90 384 190 404 270 392 S360 378 400 390 V500 H0Z" fill="#B8D8E8"/>
  <path d="M206 500 C160 474 250 456 214 432 S170 404 222 386 S240 366 228 356" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round"/>
  <g fill="#080B0F"><circle cx="226" cy="341" r="3"/><path d="M223 345 h6 l1.6 9 h-2.4 l-.9 7 h-2 l-.9 -7 h-2.4Z"/></g>
  <g fill="none" stroke="#080B0F" stroke-width="1.4" stroke-linecap="round" opacity=".35"><path d="M250 200 q6 -6 12 0 q6 -6 12 0"/><path d="M280 178 q4 -4 8 0 q4 -4 8 0"/></g>
</svg>`;
}
