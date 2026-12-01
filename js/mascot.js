// Pip the Musical Songbird — Expressive SVG Mascot with Unlockable Shop Outfits

export function renderPip({ mood = 'happy', equipped = [], size = 84 } = {}) {
  const has = (id) => Array.isArray(equipped) && equipped.includes(id);

  const goldPhones = has('outfit-gold-phones');
  const phoneMain = goldPhones ? '#FFC800' : '#1CB0F6';
  const phoneDark = goldPhones ? '#D99B00' : '#1899D6';
  const phoneHi = goldPhones ? '#FFF2A8' : '#84D8FF';

  // Eyes by mood
  let eyesSvg = `
    <circle cx="80" cy="102" r="15" fill="#fff"/>
    <circle cx="120" cy="102" r="15" fill="#fff"/>
    <circle cx="83" cy="102" r="8" fill="#2b2b2b"/>
    <circle cx="117" cy="102" r="8" fill="#2b2b2b"/>
    <circle cx="86" cy="98" r="3" fill="#fff"/>
    <circle cx="120" cy="98" r="3" fill="#fff"/>
  `;

  if (mood === 'celebrate') {
    eyesSvg = `
      <circle cx="80" cy="102" r="15" fill="#fff"/>
      <circle cx="120" cy="102" r="15" fill="#fff"/>
      <path d="M72 104 Q80 94 88 104" fill="none" stroke="#2b2b2b" stroke-width="4" stroke-linecap="round"/>
      <path d="M112 104 Q120 94 128 104" fill="none" stroke="#2b2b2b" stroke-width="4" stroke-linecap="round"/>
    `;
  } else if (mood === 'thinking') {
    eyesSvg = `
      <circle cx="80" cy="102" r="15" fill="#fff"/>
      <circle cx="120" cy="102" r="15" fill="#fff"/>
      <circle cx="85" cy="97" r="7.5" fill="#2b2b2b"/>
      <circle cx="124" cy="97" r="7.5" fill="#2b2b2b"/>
      <circle cx="87" cy="94" r="2.5" fill="#fff"/>
      <circle cx="126" cy="94" r="2.5" fill="#fff"/>
    `;
  } else if (mood === 'encourage') {
    eyesSvg = `
      <circle cx="80" cy="103" r="15" fill="#fff"/>
      <circle cx="120" cy="103" r="15" fill="#fff"/>
      <circle cx="82" cy="104" r="8" fill="#2b2b2b"/>
      <circle cx="118" cy="104" r="8" fill="#2b2b2b"/>
      <circle cx="85" cy="100" r="3" fill="#fff"/>
      <circle cx="121" cy="100" r="3" fill="#fff"/>
      <path d="M68 88 Q80 84 90 90" fill="none" stroke="#46A302" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M110 90 Q120 84 132 88" fill="none" stroke="#46A302" stroke-width="3.5" stroke-linecap="round"/>
    `;
  }

  // Optional Outfit Overlays
  const capeSvg = has('outfit-cape')
    ? `<path d="M52 124 Q34 166 56 178 L144 178 Q166 166 148 124 Z" fill="#FF4B4B" stroke="#CC2929" stroke-width="3"/>`
    : '';

  const wigSvg = has('outfit-wig')
    ? `<g fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2.5">
         <circle cx="72" cy="64" r="14"/>
         <circle cx="100" cy="57" r="16"/>
         <circle cx="128" cy="64" r="14"/>
         <circle cx="56" cy="84" r="11"/>
         <circle cx="144" cy="84" r="11"/>
       </g>`
    : '';

  const crownSvg = has('outfit-crown')
    ? `<path d="M74 62 L78 36 L92 50 L100 32 L108 50 L122 36 L126 62 Z" fill="#FFC800" stroke="#D99B00" stroke-width="3" stroke-linejoin="round"/>
       <circle cx="100" cy="49" r="3.5" fill="#FF4B4B"/>`
    : '';

  const shadesSvg = has('outfit-shades')
    ? `<g>
         <rect x="64" y="92" width="32" height="19" rx="7" fill="#1F2937" stroke="#FFC800" stroke-width="2.5"/>
         <rect x="104" y="92" width="32" height="19" rx="7" fill="#1F2937" stroke="#FFC800" stroke-width="2.5"/>
         <line x1="96" y1="100" x2="104" y2="100" stroke="#FFC800" stroke-width="3"/>
         <line x1="70" y1="97" x2="77" y2="105" stroke="#fff" stroke-width="2" opacity="0.5"/>
         <line x1="110" y1="97" x2="117" y2="105" stroke="#fff" stroke-width="2" opacity="0.5"/>
       </g>`
    : '';

  const batonSvg = has('outfit-baton')
    ? `<g transform="translate(148, 80) rotate(22)">
         <rect x="0" y="18" width="5" height="58" rx="2.5" fill="#1CB0F6" stroke="#84D8FF" stroke-width="1.5"/>
         <circle cx="2.5" cy="14" r="7" fill="#FFC800"/>
         <circle cx="2.5" cy="14" r="12" fill="#FFC800" opacity="0.28"/>
       </g>`
    : '';

  const notesSvg = (mood === 'listening' || mood === 'celebrate')
    ? `<text x="156" y="54" font-size="22">🎵</text><text x="20" y="60" font-size="18">✨</text>`
    : `<text x="156" y="56" font-size="18">♪</text>`;

  const wingLeftRot = mood === 'celebrate' ? 'rotate(-36 52 124)' : 'rotate(14 52 124)';
  const wingRightRot = mood === 'celebrate' ? 'rotate(36 148 124)' : 'rotate(-14 148 124)';

  return `
    <svg viewBox="0 0 200 200" width="${size}" height="${size}" aria-hidden="true" style="display:block;overflow:visible;">
      ${notesSvg}
      ${capeSvg}
      <!-- Headphone arch -->
      <path d="M44 102 C44 52 156 52 156 102" fill="none" stroke="${phoneMain}" stroke-width="11" stroke-linecap="round"/>
      <path d="M49 102 C49 59 151 59 151 102" fill="none" stroke="${phoneHi}" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
      <!-- Body -->
      <ellipse cx="100" cy="118" rx="50" ry="51" fill="#89E219"/>
      <!-- Crest -->
      <path d="M92 69 C88 52 100 47 103 63 C108 50 119 55 112 70 Z" fill="#89E219"/>
      <!-- Belly -->
      <ellipse cx="100" cy="135" rx="32" ry="28" fill="#D7FFB8"/>
      <!-- Wings -->
      <ellipse cx="52" cy="124" rx="14" ry="23" transform="${wingLeftRot}" fill="#58CC02"/>
      <ellipse cx="148" cy="124" rx="14" ry="23" transform="${wingRightRot}" fill="#58CC02"/>
      <!-- Headphone cups -->
      <rect x="35" y="92" width="18" height="34" rx="9" fill="${phoneMain}" stroke="${phoneDark}" stroke-width="2.5"/>
      <rect x="147" y="92" width="18" height="34" rx="9" fill="${phoneMain}" stroke="${phoneDark}" stroke-width="2.5"/>
      ${wigSvg}
      ${crownSvg}
      ${eyesSvg}
      ${shadesSvg}
      <!-- Cheeks -->
      <ellipse cx="66" cy="116" rx="6.5" ry="4" fill="#FF86D0" opacity="0.65"/>
      <ellipse cx="134" cy="116" rx="6.5" ry="4" fill="#FF86D0" opacity="0.65"/>
      <!-- Beak -->
      <path d="M91 114 Q100 108 109 114 L100 128 Z" fill="#FF9600" stroke="#D97700" stroke-width="2" stroke-linejoin="round"/>
      <!-- Feet -->
      <path d="M82 166 L76 177 M82 166 L83 178 M82 166 L89 176" stroke="#FF9600" stroke-width="5" stroke-linecap="round"/>
      <path d="M118 166 L111 176 M118 166 L117 178 M118 166 L124 177" stroke="#FF9600" stroke-width="5" stroke-linecap="round"/>
      ${batonSvg}
    </svg>
  `;
}
