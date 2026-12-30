/**
 * Warhammer 40,000 — HD-2D Dawn of War Bespoke Miniature Model & Scale Engine
 * Every unit maps to an accurate, richly shaded, metallic-gradient 3/4 combat-posed miniature
 * facing RIGHT → (automatically mirrored on the Defender side), with real tabletop physical
 * dimensions (`heightMm`, `widthRatio`) for accurate relative sizing on the Battlefield Arena.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_MODELS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  function escXml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clampByte(n) { return Math.max(0, Math.min(255, Math.round(n))); }
  function hexToRgb(hex) {
    const h = String(hex || '#64748b').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(full, 16) || 0x64748b;
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('');
  }
  function lighten(hex, amt) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r + amt, g + amt, b + amt); }
  function darken(hex, amt) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r - amt, g - amt, b - amt); }

  function sharedDefs(uid, p, s, trim, glow) {
    return `<defs>
      <linearGradient id="${uid}-arm" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stop-color="${lighten(p, 40)}"/>
        <stop offset="32%" stop-color="${p}"/>
        <stop offset="76%" stop-color="${darken(p, 38)}"/>
        <stop offset="100%" stop-color="${darken(p, 64)}"/>
      </linearGradient>
      <linearGradient id="${uid}-sec" x1="10%" y1="0%" x2="90%" y2="100%">
        <stop offset="0%" stop-color="${lighten(s, 28)}"/>
        <stop offset="52%" stop-color="${s}"/>
        <stop offset="100%" stop-color="${darken(s, 52)}"/>
      </linearGradient>
      <linearGradient id="${uid}-trim" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${lighten(trim, 50)}"/>
        <stop offset="45%" stop-color="${trim}"/>
        <stop offset="100%" stop-color="${darken(trim, 50)}"/>
      </linearGradient>
      <linearGradient id="${uid}-steel" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#e2e8f0"/>
        <stop offset="38%" stop-color="#94a3b8"/>
        <stop offset="72%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <radialGradient id="${uid}-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="42%" stop-color="${glow}"/>
        <stop offset="100%" stop-color="${glow}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${uid}-base" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#475569"/>
        <stop offset="65%" stop-color="#1e293b"/>
        <stop offset="100%" stop-color="#090d16"/>
      </radialGradient>
    </defs>`;
  }

  // =========================================================================
  // BESPOKE HD-2D COMBAT-POSED MINIATURE ARTWORK (viewBox 0 0 180 180)
  // =========================================================================
  function drawPowerArmourMarine(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const horns = cfg.horned ? `
      <path d="M77 35 C65 26 62 12 71 8 C72 17 77 23 84 28 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.3"/>
      <path d="M97 33 C109 24 114 11 106 7 C104 16 99 22 92 27 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.3"/>
    ` : cfg.berzerker ? `
      <path d="M73 36 L65 10 L79 25 Z" fill="${tr}" stroke="#090d16" stroke-width="1.3"/>
      <path d="M101 35 L112 9 L96 24 Z" fill="${tr}" stroke="#090d16" stroke-width="1.3"/>
    ` : cfg.rubric ? `
      <path d="M75 33 L88 6 L101 33 Z" fill="${tr}" stroke="#090d16" stroke-width="1.3"/>
      <path d="M79 26 L97 26 M82 19 L94 19" stroke="#1d4ed8" stroke-width="2.4"/>
    ` : cfg.plague ? `
      <path d="M84 26 L88 10 L93 26 Z" fill="#d9f99d" stroke="#090d16" stroke-width="1.2"/>
      <circle cx="71" cy="70" r="6" fill="#84cc16" opacity="0.65"/>
    ` : '';

    const chosenTrophy = cfg.chosen ? `
      <line x1="56" y1="16" x2="62" y2="46" stroke="${tr}" stroke-width="3"/>
      <circle cx="56" cy="18" r="5" fill="#e2e8f0" stroke="#090d16" stroke-width="1"/>
      <line x1="74" y1="18" x2="74" y2="46" stroke="${tr}" stroke-width="3"/>
      <circle cx="74" cy="20" r="4.5" fill="#e2e8f0" stroke="#090d16" stroke-width="1"/>
    ` : '';

    const gravisCowl = cfg.gravis ? `
      <rect x="46" y="34" width="38" height="46" rx="6" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="52" y="24" width="12" height="14" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.2"/>
      <path d="M68 42 C68 24 114 24 114 42 L114 60 L68 60 Z" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
    ` : `
      <path d="M52 44 L78 44 L76 84 L54 84 Z" fill="${sec}" stroke="${tr}" stroke-width="1.5"/>
      <circle cx="52" cy="48" r="8" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <circle cx="77" cy="46" r="7" fill="${sec}" stroke="${tr}" stroke-width="1.4"/>
    `;

    const weaponArt = cfg.weapon === 'chainsword' ? `
      <path d="M68 72 L46 58 L38 42" fill="none" stroke="${arm}" stroke-width="11" stroke-linecap="round"/>
      <g transform="rotate(-32 38 42)">
        <rect x="30" y="-4" width="12" height="48" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.6"/>
        <path d="M42 0 L48 4 L42 9 L48 13 L42 18 L48 22 L42 27 L48 31 L42 36 L48 40 L42 44" fill="${st}" stroke="#090d16" stroke-width="0.8"/>
        <rect x="27" y="42" width="18" height="6" rx="1.5" fill="${tr}"/>
      </g>
      <path d="M105 68 L128 73" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
      <rect x="124" y="63" width="32" height="14" rx="2" fill="#1e293b" stroke="${st}" stroke-width="1.3"/>
      <rect x="155" y="66" width="8" height="6" fill="${st}"/>
      <rect x="132" y="77" width="8" height="10" rx="1" fill="#334155"/>
    ` : cfg.weapon === 'shield-sword' ? `
      <path d="M72 68 L52 54 L44 38" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
      <path d="M44 40 L34 -2 L47 4 L52 40 Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.5"/>
      <rect x="37" y="38" width="18" height="5" rx="1.5" fill="${tr}"/>
      <path d="M108 52 L144 56 L142 108 L124 128 L106 106 Z" fill="${sec}" stroke="${tr}" stroke-width="2.6"/>
      <path d="M125 65 L125 112 M113 84 L137 84" stroke="${tr}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="125" cy="84" r="5.5" fill="#f8fafc" stroke="#090d16" stroke-width="1.2"/>
    ` : cfg.weapon === 'plasma' ? `
      <path d="M70 72 L90 88 L112 82" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
      <rect x="86" y="66" width="68" height="18" rx="3" fill="#1e293b" stroke="${st}" stroke-width="1.4"/>
      <rect x="104" y="69" width="34" height="10" rx="3" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.3"/>
      <ellipse cx="121" cy="74" rx="20" ry="8" fill="${gl}" opacity="0.65"/>
      <line x1="112" y1="69" x2="112" y2="79" stroke="#0284c7" stroke-width="2"/>
      <line x1="121" y1="69" x2="121" y2="79" stroke="#0284c7" stroke-width="2"/>
      <line x1="130" y1="69" x2="130" y2="79" stroke="#0284c7" stroke-width="2"/>
      <rect x="154" y="70" width="12" height="9" rx="1.5" fill="${st}"/>
    ` : cfg.weapon === 'melta' ? `
      <!-- Gravis Cable-Fed Melta Rifle with Perforated Thermal Shroud -->
      <path d="M64 66 C48 86 64 98 88 86" fill="none" stroke="#f97316" stroke-width="3.2" stroke-dasharray="4 2"/>
      <path d="M70 74 L92 86 L112 80" fill="none" stroke="${arm}" stroke-width="11" stroke-linecap="round"/>
      <rect x="84" y="65" width="54" height="18" rx="2.5" fill="#1e293b" stroke="${st}" stroke-width="1.4"/>
      <rect x="138" y="67" width="28" height="14" rx="2" fill="#9a3412" stroke="#fb923c" stroke-width="1.4"/>
      <circle cx="145" cy="74" r="2.2" fill="#fef08a"/><circle cx="152" cy="74" r="2.2" fill="#fef08a"/><circle cx="159" cy="74" r="2.2" fill="#fef08a"/>
      <ellipse cx="168" cy="74" rx="8" ry="6" fill="${gl}" opacity="0.7"/>
      <rect x="106" y="83" width="18" height="10" rx="2" fill="#ea580c"/>
    ` : cfg.weapon === 'flamer' ? `
      <path d="M70 74 L92 86 L112 80" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
      <rect x="88" y="66" width="58" height="16" rx="2.5" fill="#1e293b" stroke="${tr}" stroke-width="1.3"/>
      <rect x="146" y="68" width="18" height="11" rx="2" fill="#b45309" stroke="${tr}" stroke-width="1.2"/>
      <ellipse cx="168" cy="73" rx="9" ry="6" fill="${gl}" opacity="0.8"/>
      <rect x="114" y="82" width="16" height="11" rx="3" fill="#dc2626" stroke="#090d16" stroke-width="1.2"/>
    ` : `
      <path d="M70 72 L92 86 L110 80" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
      <rect x="86" y="67" width="66" height="15" rx="2.5" fill="#1e293b" stroke="${st}" stroke-width="1.3"/>
      <rect x="108" y="61" width="22" height="6" rx="1.5" fill="#475569" stroke="#94a3b8" stroke-width="1"/>
      <path d="M116 82 L122 97 L131 95 L126 82 Z" fill="#334155" stroke="#090d16" stroke-width="1.2"/>
      <rect x="152" y="70" width="14" height="7" rx="1" fill="${st}"/>
      <rect x="92" y="70" width="12" height="8" rx="1" fill="${tr}" opacity="0.85"/>
    `;

    return `
      ${chosenTrophy}
      ${gravisCowl}
      <path d="M70 100 L54 146 L72 149 L84 114 L96 114 L112 149 L130 144 L106 100 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M53 141 L74 143 L73 151 L51 149 Z" fill="${sec}" stroke="#090d16" stroke-width="1.4"/>
      <path d="M110 142 L131 139 L133 148 L112 151 Z" fill="${sec}" stroke="#090d16" stroke-width="1.4"/>
      <ellipse cx="70" cy="122" rx="8" ry="6" fill="${arm}" stroke="${tr}" stroke-width="1.4"/>
      <ellipse cx="109" cy="121" rx="8" ry="6" fill="${arm}" stroke="${tr}" stroke-width="1.4"/>
      <path d="M66 56 L112 56 L105 102 L72 102 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <rect x="70" y="92" width="38" height="9" rx="2" fill="${sec}" stroke="${tr}" stroke-width="1.1"/>
      <path d="M76 68 L91 74 L106 68 L101 77 L91 81 L81 77 Z" fill="${tr}"/>
      <path d="M98 62 C98 46 118 46 122 60 L118 76 L98 74 Z" fill="${arm}" stroke="${tr}" stroke-width="2.2"/>
      <path d="M52 64 C52 46 76 44 82 60 L78 78 L54 76 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      ${horns}
      <path d="M78 36 C78 24 102 24 104 37 L106 52 C99 56 84 56 77 51 Z" fill="${arm}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M92 39 L103 40 L99 44 L91 42 Z" fill="${cfg.glowHex || '#ef4444'}"/>
      <ellipse cx="97" cy="41" rx="8" ry="4" fill="${gl}" opacity="0.6"/>
      <path d="M90 48 L103 47 L101 52 L90 52 Z" fill="#1e293b"/>
      ${weaponArt}
    `;
  }

  function drawTerminatorChassis(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const meleeRight = cfg.weapon === 'halberd' ? `
      <line x1="138" y1="22" x2="128" y2="152" stroke="${st}" stroke-width="4.2"/>
      <path d="M138 6 L154 28 L142 46 L132 42 L130 22 Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.5"/>
    ` : cfg.weapon === 'sword-claw' ? `
      <path d="M136 62 L166 12 L154 22 L144 64 Z" fill="#ef4444" stroke="#fde047" stroke-width="1.6"/>
      <path d="M40 84 L18 118 L34 110 L42 124 L52 104 Z" fill="${tr}" stroke="#090d16" stroke-width="1.5"/>
    ` : cfg.weapon === 'axe' ? `
      <!-- Allarus Custodian Castellan Axe + Wrist Balistus -->
      <line x1="138" y1="20" x2="128" y2="152" stroke="${sec}" stroke-width="4.5"/>
      <path d="M138 14 L164 20 L158 46 L134 40 Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.5"/>
      <rect x="34" y="76" width="28" height="14" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.4"/>
    ` : `
      <path d="M46 76 L32 106 L58 112 L68 82 Z" fill="${arm}" stroke="${tr}" stroke-width="2.2"/>
      <rect x="28" y="102" width="30" height="17" rx="4" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <line x1="36" y1="104" x2="36" y2="118" stroke="${tr}" stroke-width="1.6"/>
      <line x1="44" y1="104" x2="44" y2="118" stroke="${tr}" stroke-width="1.6"/>
      <line x1="52" y1="104" x2="52" y2="118" stroke="${tr}" stroke-width="1.6"/>
      <rect x="112" y="72" width="46" height="20" rx="3" fill="#1e293b" stroke="${st}" stroke-width="1.5"/>
      <rect x="157" y="74" width="10" height="5.5" fill="${st}"/>
      <rect x="157" y="83" width="10" height="5.5" fill="${st}"/>
      <rect x="128" y="92" width="14" height="13" rx="1.5" fill="#334155"/>
    `;
    const trophy = cfg.abaddon ? `
      <line x1="56" y1="12" x2="66" y2="46" stroke="${tr}" stroke-width="3.2"/>
      <line x1="118" y1="12" x2="108" y2="46" stroke="${tr}" stroke-width="3.2"/>
      <path d="M88 26 C96 8 114 14 106 32" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
    ` : cfg.allarus ? `
      <path d="M88 30 C102 12 118 16 116 32 C108 26 98 26 90 28 Z" fill="#dc2626"/>
    ` : '';
    return `
      ${trophy}
      <path d="M52 46 C52 20 128 20 128 46 L132 88 L48 88 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <path d="M62 34 L118 34 L114 48 L66 48 Z" fill="${sec}" stroke="${tr}" stroke-width="1.4"/>
      <path d="M62 100 L48 150 L74 152 L82 116 L98 116 L108 152 L134 148 L116 100 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <rect x="46" y="142" width="28" height="10" rx="2.5" fill="${sec}"/>
      <rect x="108" y="141" width="28" height="10" rx="2.5" fill="${sec}"/>
      <path d="M32 52 L68 46 L70 86 L30 82 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      <path d="M148 52 L112 46 L110 86 L150 82 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      <path d="M44 62 L56 62 M50 56 L50 74" stroke="#f8fafc" stroke-width="2.8"/>
      <rect x="66" y="60" width="48" height="42" rx="4" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M74 74 L90 80 L106 74 L100 83 L90 86 L80 83 Z" fill="${tr}"/>
      <path d="M78 46 C78 35 104 35 106 46 L108 62 L98 67 L84 67 L76 62 Z" fill="${cfg.helm || '#e2e8f0'}" stroke="#090d16" stroke-width="1.6"/>
      <rect x="86" y="49" width="7" height="3.5" rx="1" fill="${cfg.glowHex || '#22c55e'}"/>
      <rect x="97" y="49" width="7" height="3.5" rx="1" fill="${cfg.glowHex || '#22c55e'}"/>
      <ellipse cx="95" cy="51" rx="11" ry="4" fill="${gl}" opacity="0.5"/>
      <path d="M84 59 L101 59 L98 65 L87 65 Z" fill="#475569"/>
      ${meleeRight}
    `;
  }

  function drawDreadnoughtChassis(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const rightArm = cfg.ballistus ? `
      <rect x="128" y="48" width="28" height="28" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="148" y="51" width="28" height="8" rx="1.5" fill="${st}"/>
      <rect x="148" y="64" width="28" height="8" rx="1.5" fill="${st}"/>
      <ellipse cx="174" cy="55" rx="4" ry="4" fill="${gl}"/><ellipse cx="174" cy="68" rx="4" ry="4" fill="${gl}"/>
    ` : `
      <rect x="126" y="48" width="30" height="28" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="132" y="72" width="42" height="24" rx="3" fill="#1e293b" stroke="${st}" stroke-width="1.5"/>
      <rect x="138" y="76" width="28" height="14" rx="3" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.3"/>
      <ellipse cx="152" cy="83" rx="18" ry="10" fill="${gl}" opacity="0.7"/>
      <line x1="145" y1="76" x2="145" y2="90" stroke="#0284c7" stroke-width="2"/>
      <line x1="152" y1="76" x2="152" y2="90" stroke="#0284c7" stroke-width="2"/>
      <line x1="159" y1="76" x2="159" y2="90" stroke="#0284c7" stroke-width="2"/>
    `;
    const leftArm = cfg.ballistus ? `
      <rect x="18" y="44" width="32" height="36" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <circle cx="28" cy="54" r="4" fill="#ef4444"/><circle cx="40" cy="54" r="4" fill="#ef4444"/>
      <circle cx="28" cy="68" r="4" fill="#ef4444"/><circle cx="40" cy="68" r="4" fill="#ef4444"/>
    ` : `
      <rect x="18" y="48" width="30" height="28" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M18 76 L46 76 L44 106 L14 106 Z" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M18 106 L16 120 M26 106 L25 122 M34 106 L34 122 M42 106 L43 118" stroke="${st}" stroke-width="4.2" stroke-linecap="round"/>
      <rect x="44" y="88" width="16" height="22" rx="2" fill="#475569"/>
    `;
    return `
      <rect x="58" y="14" width="12" height="26" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.3"/>
      <rect x="110" y="14" width="12" height="26" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.3"/>
      <path d="M62 102 L48 126 L40 152 L68 154 L76 126 L82 104 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <path d="M118 102 L132 126 L140 152 L112 154 L104 126 L98 104 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <rect x="36" y="146" width="34" height="10" rx="2" fill="${st}"/><rect x="110" y="146" width="34" height="10" rx="2" fill="${st}"/>
      <path d="M46 36 L134 36 L128 104 L52 104 Z" fill="${arm}" stroke="${tr}" stroke-width="2.2"/>
      <rect x="66" y="44" width="48" height="36" rx="3" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="74" y="55" width="32" height="6" rx="1.5" fill="#090d16"/>
      <rect x="80" y="56.5" width="20" height="3" fill="#ef4444"/>
      <circle cx="56" cy="86" r="5" fill="#1e293b" stroke="${st}" stroke-width="1.4"/>
      <circle cx="124" cy="86" r="5" fill="#1e293b" stroke="${st}" stroke-width="1.4"/>
      ${leftArm}
      ${rightArm}
    `;
  }

  // Bespoke Ork Deff Dread (4-armed stompy scrap iron walker with jaw faceplate & saws!)
  function drawDeffDread(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Belching Scrap Exhaust Chimneys + Horned Bosspole -->
      <rect x="52" y="10" width="11" height="32" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.5"/>
      <rect x="117" y="10" width="11" height="32" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.5"/>
      <path d="M56 36 C38 26 36 12 48 10 M124 36 C142 26 144 12 132 10" fill="none" stroke="#f8fafc" stroke-width="5" stroke-linecap="round"/>
      <!-- Stompy Piston Legs -->
      <path d="M62 104 L46 130 L42 152 L68 152 L74 126 Z" fill="${st}" stroke="#090d16" stroke-width="2"/>
      <path d="M118 104 L134 130 L138 152 L112 152 L106 126 Z" fill="${st}" stroke="#090d16" stroke-width="2"/>
      <!-- Riveted Cylindrical Iron Barrel Hull -->
      <path d="M46 42 C54 28 126 28 134 42 L138 106 L42 106 Z" fill="${arm}" stroke="#090d16" stroke-width="2.2"/>
      <!-- Iconic Ork Skull-Jaw Faceplate -->
      <rect x="58" y="48" width="64" height="34" rx="4" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <circle cx="76" cy="60" r="4.5" fill="#ef4444"/><circle cx="104" cy="60" r="4.5" fill="#ef4444"/>
      <path d="M64 76 L72 68 L80 76 L88 68 L96 76 L104 68 L112 76" fill="#f8fafc" stroke="#090d16" stroke-width="1.3"/>
      <!-- 4 Brutal Articulated Arms: Buzzsaw, Dread Klaws, Skorcha -->
      <path d="M44 58 L16 44 L8 62 L24 66 Z" fill="${st}" stroke="${tr}" stroke-width="1.6"/>
      <circle cx="18" cy="96" r="14" fill="${st}" stroke="${tr}" stroke-width="2" stroke-dasharray="5 3"/>
      <path d="M136 58 L166 48 L174 64 L156 66 Z" fill="${st}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="134" y="84" width="38" height="14" rx="2" fill="#1e293b" stroke="#f97316" stroke-width="1.5"/>
      <ellipse cx="173" cy="91" rx="8" ry="6" fill="${gl}" opacity="0.8"/>
    `;
  }

  // Bespoke Grey Knights Nemesis Dreadknight (Exo-harness with Terminator pilot + Greathammer)
  function drawDreadknight(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Tall Exo-Frame Struts + Shoulder Shields -->
      <path d="M48 34 L132 34 L126 98 L54 98 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <path d="M36 44 L62 34 L62 72 L36 68 Z" fill="${arm}" stroke="${tr}" stroke-width="2.2"/>
      <path d="M144 44 L118 34 L118 72 L144 68 Z" fill="${arm}" stroke="${tr}" stroke-width="2.2"/>
      <!-- Long Hydraulic Exo-Walker Legs -->
      <path d="M62 96 L48 128 L44 154 L70 154 L78 124 L84 98 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <path d="M118 96 L132 128 L136 154 L110 154 L102 124 L96 98 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <!-- Grey Knight Pilot Strapped Inside Chest Harness -->
      <rect x="72" y="42" width="36" height="44" rx="4" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
      <circle cx="90" cy="48" r="9" fill="#e2e8f0" stroke="#090d16" stroke-width="1.4"/>
      <rect x="85" y="47" width="10" height="3" fill="#38bdf8"/>
      <!-- Left Arm: Heavy Psycannon -->
      <rect x="12" y="68" width="42" height="16" rx="2.5" fill="#1e293b" stroke="${tr}" stroke-width="1.5"/>
      <!-- Right Arm: Colossal Nemesis Daemon Greathammer -->
      <line x1="146" y1="24" x2="140" y2="144" stroke="${st}" stroke-width="5"/>
      <rect x="128" y="10" width="38" height="22" rx="3" fill="${arm}" stroke="#38bdf8" stroke-width="2"/>
      <ellipse cx="147" cy="21" rx="16" ry="12" fill="${gl}" opacity="0.5"/>
    `;
  }

  // Bespoke Chaos Forgefiend Daemon Engine (4-legged brass beast with triple glowing Ectoplasma Cannons)
  function drawForgefiend(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Four Clawed Mechanical Daemon Legs -->
      <path d="M46 104 L28 130 L34 150 M72 104 L62 132 L68 152 M108 104 L118 132 L112 152 M132 104 L150 130 L144 150" fill="none" stroke="${sec}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Horned Brass-Trimmed Daemon Engine Carapace -->
      <path d="M32 76 C44 46 124 44 142 74 L132 110 L40 110 Z" fill="${arm}" stroke="${tr}" stroke-width="2.6"/>
      <path d="M56 54 L46 32 L68 48 M84 50 L80 26 L96 46 M112 54 L120 30 L124 52" fill="${tr}" stroke="#090d16" stroke-width="1.2"/>
      <!-- Glowing Ectoplasma Cannon Maw + Twin Side Cannons -->
      <path d="M126 68 L156 62 L166 76 L154 94 L126 92 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <ellipse cx="162" cy="78" rx="9" ry="7" fill="#22c55e" stroke="#bbf7d0" stroke-width="1.5"/>
      <ellipse cx="162" cy="78" rx="14" ry="10" fill="${gl}" opacity="0.7"/>
      <rect x="92" y="84" width="54" height="16" rx="3" fill="#1e293b" stroke="${tr}" stroke-width="1.8"/>
      <rect x="118" y="88" width="24" height="8" rx="2" fill="#22c55e"/>
    `;
  }

  // Bespoke Adeptus Mechanicus Kataphron Breacher (Heavy Tank-Tread Cyborg Servitor)
  function drawKataphron(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Armored Mini-Tank Track Chassis -->
      <path d="M32 112 L46 98 L134 98 L148 112 L138 148 L42 148 Z" fill="#1e293b" stroke="#090d16" stroke-width="2"/>
      <path d="M40 114 L50 104 L130 104 L140 114 L132 142 L48 142 Z" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <circle cx="58" cy="132" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.5"/>
      <circle cx="90" cy="132" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.5"/>
      <circle cx="122" cy="132" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.5"/>
      <!-- Cyborg Servitor Upper Torso + Hooded Mechanicus Head -->
      <path d="M56 54 L118 54 L126 100 L48 100 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <circle cx="88" cy="40" r="14" fill="#cbd5e1" stroke="#090d16" stroke-width="1.6"/>
      <path d="M72 38 C74 22 102 22 104 38 Z" fill="${arm}" stroke="${tr}" stroke-width="1.4"/>
      <circle cx="94" cy="41" r="3.5" fill="#38bdf8"/>
      <!-- Heavy Arc Rifle (Right) + Hydraulic Claw (Left) -->
      <rect x="108" y="64" width="60" height="16" rx="2.5" fill="#1e293b" stroke="${st}" stroke-width="1.5"/>
      <rect x="132" y="68" width="32" height="8" rx="1.5" fill="#38bdf8"/>
      <ellipse cx="168" cy="72" rx="8" ry="7" fill="${gl}" opacity="0.75"/>
      <path d="M52 72 L24 72 L16 88 L34 86 Z" fill="${st}" stroke="${tr}" stroke-width="1.6"/>
    `;
  }

  // Bespoke Aeldari Wraithguard (Sleek 40mm Spirit-Helm Infantry holding Wraithcannon — NO Bright Lances!)
  function drawWraithguard(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, gl = `url(#${u}-glow)`;
    return `
      <path d="M74 96 L62 148 L76 150 L86 110 L94 110 L106 150 L120 146 L104 96 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M54 58 L76 66 L104 66 L124 58 L114 82 L102 98 L78 98 L64 82 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M50 48 C50 38 64 42 70 60 M128 48 C128 38 114 42 108 60" fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="90" cy="78" rx="4.5" ry="6.5" fill="#f43f5e" stroke="#f8fafc" stroke-width="1.2"/>
      <!-- Elongated Smooth Spirit-Helm -->
      <path d="M78 58 C76 28 84 12 91 12 C99 12 106 28 103 58 C97 64 84 64 78 58 Z" fill="#f8fafc" stroke="#090d16" stroke-width="1.8"/>
      <!-- Two-Handed Oversized Wraithcannon -->
      <path d="M68 74 L84 86 L102 82" fill="none" stroke="${arm}" stroke-width="8" stroke-linecap="round"/>
      <path d="M84 74 L158 64 L172 76 L156 88 L84 86 Z" fill="#f8fafc" stroke="${arm}" stroke-width="1.8"/>
      <line x1="104" y1="76" x2="162" y2="75" stroke="#38bdf8" stroke-width="3.5"/>
      <ellipse cx="168" cy="76" rx="8" ry="7" fill="${gl}" opacity="0.7"/>
    `;
  }

  // Bespoke Adepta Sororitas Paragon Warsuit (Open exo-suit with Battle Sister pilot + Multi-Melta & Mace)
  function drawParagonWarsuit(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Gothic Shoulder Grenade Pods + Fleur-de-Lis Crest -->
      <rect x="46" y="24" width="20" height="22" rx="2" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="114" y="24" width="20" height="22" rx="2" fill="${sec}" stroke="${tr}" stroke-width="1.6"/>
      <!-- Sleek Armored Walker Legs -->
      <path d="M68 96 L52 126 L56 152 L74 152 L82 124 L86 98 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M112 96 L128 126 L124 152 L106 152 L98 124 L94 98 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <!-- Exo-Suit Chest + Battle Sister Pilot -->
      <path d="M56 48 L124 48 L116 98 L64 98 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <circle cx="90" cy="40" r="11" fill="#f8fafc" stroke="#090d16" stroke-width="1.5"/>
      <path d="M78 36 C82 26 98 26 102 36" fill="none" stroke="#e2e8f0" stroke-width="4"/>
      <!-- Right Arm: Multi-Melta -->
      <rect x="122" y="64" width="44" height="16" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.5"/>
      <ellipse cx="168" cy="72" rx="7" ry="6" fill="${gl}" opacity="0.75"/>
      <!-- Left Arm: Heavy Paragon War Mace -->
      <line x1="46" y1="68" x2="22" y2="24" stroke="${st}" stroke-width="4.5"/>
      <circle cx="20" cy="22" r="10" fill="${tr}" stroke="#090d16" stroke-width="1.5"/>
    `;
  }

  // Bespoke Genestealer Cults Aberrant (Hunched purple mutant wielding giant industrial Power Hammer)
  function drawAberrant(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`;
    return `
      <path d="M66 100 L54 148 L74 150 L84 116 L96 116 L108 150 L126 146 L112 100 Z" fill="${sec}" stroke="#090d16" stroke-width="1.8"/>
      <!-- Hunched Asymmetric Muscular Mutant Torso -->
      <path d="M50 56 C56 38 118 40 124 62 L116 104 L60 104 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <!-- Ribbed Genestealer Hybrid Cranium -->
      <ellipse cx="94" cy="46" rx="15" ry="13" fill="${arm}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M84 36 C92 34 100 36 106 40" fill="none" stroke="${sec}" stroke-width="2.5"/>
      <circle cx="99" cy="47" r="2.5" fill="#facc15"/>
      <!-- Colossal Industrial Power Hammer held overhead -->
      <path d="M60 72 L118 76 L136 56" fill="none" stroke="${arm}" stroke-width="12" stroke-linecap="round"/>
      <line x1="126" y1="74" x2="148" y2="22" stroke="${st}" stroke-width="5"/>
      <rect x="130" y="10" width="38" height="20" rx="3" fill="${st}" stroke="${tr}" stroke-width="2"/>
    `;
  }

  // Bespoke Primaris Gladiator Lancer Hover Grav-Tank (Antigrav plates + long sleek Laser Destroyer!)
  function drawGladiatorHoverTank(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <!-- Floating Antigrav Hover Glow Shadow + Repulsor Plates -->
      <ellipse cx="90" cy="144" rx="68" ry="10" fill="#38bdf8" opacity="0.22"/>
      <path d="M22 104 L42 74 L144 74 L164 102 L152 128 L28 128 Z" fill="${arm}" stroke="#090d16" stroke-width="2.2"/>
      <path d="M30 124 L150 124 L144 134 L36 134 Z" fill="${st}" stroke="#38bdf8" stroke-width="1.4"/>
      <rect x="52" y="88" width="76" height="16" rx="2" fill="${sec}" stroke="${tr}" stroke-width="1.4"/>
      <!-- Sleek Angular Gladiator Turret + Long Lancer Laser Destroyer -->
      <path d="M46 48 L108 48 L118 74 L38 74 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="108" y="54" width="64" height="10" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.4"/>
      <rect x="128" y="57" width="38" height="4" fill="#38bdf8"/>
      <ellipse cx="173" cy="59" rx="7" ry="6" fill="${gl}" opacity="0.85"/>
    `;
  }

  function drawWraithlord(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <line x1="60" y1="54" x2="48" y2="10" stroke="${sec}" stroke-width="5.5" stroke-linecap="round"/>
      <line x1="116" y1="54" x2="132" y2="12" stroke="${sec}" stroke-width="5.5" stroke-linecap="round"/>
      <rect x="44" y="6" width="8" height="18" rx="2" fill="${st}"/>
      <rect x="128" y="8" width="8" height="18" rx="2" fill="${st}"/>
      <ellipse cx="132" cy="8" rx="8" ry="8" fill="${gl}" opacity="0.8"/>
      <path d="M76 92 L62 152 L74 154 L86 106 L94 106 L108 154 L120 151 L104 92 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M84 94 L98 94 L100 138 L91 146 L82 138 Z" fill="#f8fafc" stroke="${tr}" stroke-width="1.6"/>
      <path d="M91 106 L91 132 M86 116 L96 116" stroke="#dc2626" stroke-width="2.4"/>
      <path d="M52 54 L76 62 L106 62 L128 54 L118 78 L102 96 L78 96 L62 78 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <ellipse cx="90" cy="76" rx="5" ry="7.5" fill="#38bdf8" stroke="#f8fafc" stroke-width="1.3"/>
      <path d="M78 58 C75 26 83 8 92 8 C101 8 108 26 104 58 C97 64 84 64 78 58 Z" fill="#f8fafc" stroke="#090d16" stroke-width="1.8"/>
      <ellipse cx="92" cy="24" rx="4" ry="8" fill="#38bdf8" opacity="0.55"/>
      <path d="M58 68 L44 92 L58 98" fill="none" stroke="${arm}" stroke-width="7.5" stroke-linecap="round"/>
      <rect x="44" y="92" width="22" height="9" rx="2" fill="#1e293b" stroke="${st}" stroke-width="1.2"/>
      <path d="M122 68 L138 92 L148 86" fill="none" stroke="${arm}" stroke-width="7.5" stroke-linecap="round"/>
      <line x1="146" y1="88" x2="132" y2="152" stroke="${st}" stroke-width="3.5"/>
      <path d="M146 86 L166 18 L174 34 L154 90 Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.6"/>
      <ellipse cx="162" cy="46" rx="12" ry="26" fill="${gl}" opacity="0.45"/>
    `;
  }

  function drawArmigerWalker(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const rightWeapon = cfg.brigand ? `
      <rect x="128" y="64" width="44" height="22" rx="3" fill="#1e293b" stroke="${tr}" stroke-width="1.6"/>
      <line x1="142" y1="69" x2="176" y2="69" stroke="${st}" stroke-width="3"/>
      <line x1="142" y1="75" x2="176" y2="75" stroke="${st}" stroke-width="3"/>
      <line x1="142" y1="81" x2="176" y2="81" stroke="${st}" stroke-width="3"/>
    ` : `
      <rect x="124" y="64" width="48" height="18" rx="2.5" fill="#1e293b" stroke="${tr}" stroke-width="1.6"/>
      <rect x="150" y="67" width="24" height="12" rx="2" fill="#b45309" stroke="#fbbf24" stroke-width="1.3"/>
      <circle cx="157" cy="73" r="2.2" fill="#fef08a"/><circle cx="164" cy="73" r="2.2" fill="#fef08a"/>
      <ellipse cx="174" cy="73" rx="6" ry="6" fill="${gl}" opacity="0.75"/>
    `;
    const leftWeapon = cfg.brigand ? `
      <rect x="10" y="68" width="42" height="16" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.5"/>
    ` : `
      <g transform="rotate(14 36 88)">
        <rect x="22" y="54" width="18" height="62" rx="2.5" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
        <path d="M40 58 L48 64 L40 70 L48 76 L40 82 L48 88 L40 94 L48 100 L40 106 L48 112" fill="${st}" stroke="#090d16" stroke-width="1"/>
      </g>
    `;
    return `
      <rect x="78" y="18" width="24" height="14" rx="2" fill="${st}" stroke="${tr}" stroke-width="1.3"/>
      <rect x="102" y="21" width="16" height="6" fill="#334155"/>
      <path d="M68 96 L48 124 L56 150 L42 154 L70 154 L76 126 L84 100 Z" fill="${st}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M108 96 L128 124 L120 150 L136 154 L106 154 L100 126 L94 100 Z" fill="${st}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M52 122 L72 122 L68 148 L48 148 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M108 122 L128 122 L132 148 L112 148 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M44 48 C50 26 130 26 138 48 L130 88 L50 88 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      <path d="M64 46 L116 46 L112 96 L68 96 Z" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M84 52 L110 52 L106 74 L97 80 L86 74 Z" fill="${st}" stroke="#090d16" stroke-width="1.6"/>
      <rect x="92" y="60" width="14" height="4" rx="1" fill="${cfg.glowHex || '#38bdf8'}"/>
      <ellipse cx="99" cy="62" rx="10" ry="5" fill="${gl}" opacity="0.65"/>
      ${leftWeapon}
      ${rightWeapon}
    `;
  }

  function drawKnightPaladin(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <rect x="60" y="8" width="11" height="22" rx="2" fill="${st}" stroke="${tr}" stroke-width="1.3"/>
      <rect x="109" y="8" width="11" height="22" rx="2" fill="${st}" stroke="${tr}" stroke-width="1.3"/>
      <path d="M62 96 L44 126 L38 152 L68 154 L76 126 L84 100 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M118 96 L136 126 L142 152 L112 154 L104 126 L96 100 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M80 96 L100 96 L97 134 L90 144 L83 134 Z" fill="#dc2626" stroke="${tr}" stroke-width="1.8"/>
      <path d="M32 52 C38 20 142 20 148 52 L140 86 L40 86 Z" fill="${arm}" stroke="${tr}" stroke-width="2.6"/>
      <path d="M54 50 L126 50 L118 98 L62 98 Z" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M78 52 L106 52 L102 74 L92 80 L82 74 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.6"/>
      <rect x="85" y="60" width="14" height="4" fill="#38bdf8"/>
      <ellipse cx="92" cy="62" rx="10" ry="4" fill="${gl}" opacity="0.65"/>
      <path d="M52 58 L68 58 L68 74 L60 80 L52 74 Z" fill="#dc2626" stroke="${tr}" stroke-width="1.6"/>
      <rect x="134" y="58" width="38" height="20" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="148" y="64" width="30" height="11" rx="1.5" fill="${st}"/>
      <rect x="10" y="58" width="30" height="22" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="14" y="78" width="18" height="58" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.8"/>
      <path d="M32 82 L39 88 L32 94 L39 100 L32 106 L39 112 L32 118 L39 124 L32 130" fill="${st}"/>
    `;
  }

  function drawOrkModel(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const scale = cfg.ghaz ? 1.12 : (cfg.boss ? 1.05 : 1);
    const bosspole = (cfg.boss || cfg.ghaz) ? `
      <line x1="74" y1="6" x2="78" y2="50" stroke="${st}" stroke-width="4.2"/>
      <line x1="50" y1="18" x2="104" y2="18" stroke="${st}" stroke-width="3.2"/>
      <circle cx="58" cy="20" r="7" fill="#e2e8f0" stroke="#090d16" stroke-width="1.3"/>
      <circle cx="96" cy="20" r="7" fill="#e2e8f0" stroke="#090d16" stroke-width="1.3"/>
      <polygon points="71,6 85,6 88,26 68,26" fill="#991b1b" stroke="${tr}" stroke-width="1.5"/>
    ` : '';
    const horns = cfg.ghaz ? `
      <path d="M62 40 C38 34 32 14 44 8 C48 20 56 28 74 34 Z" fill="#f8fafc" stroke="#090d16" stroke-width="1.6"/>
      <path d="M114 40 C138 34 144 14 132 8 C128 20 120 28 102 34 Z" fill="#f8fafc" stroke="#090d16" stroke-width="1.6"/>
    ` : `
      <polygon points="74,40 62,24 80,34" fill="#f8fafc" stroke="#090d16" stroke-width="1.1"/>
      <polygon points="108,38 122,22 102,33" fill="#f8fafc" stroke="#090d16" stroke-width="1.1"/>
    `;
    const klawRight = (cfg.klaw || cfg.ghaz || cfg.boss) ? `
      <rect x="116" y="76" width="32" height="24" rx="3" fill="${st}" stroke="${tr}" stroke-width="2"/>
      <path d="M148 76 L174 66 L164 82 L148 84 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.4"/>
      <path d="M148 88 L178 90 L168 98 L148 96 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.4"/>
      <path d="M148 96 L172 112 L158 106 L146 100 Z" fill="#e2e8f0" stroke="#090d16" stroke-width="1.4"/>
    ` : `
      <path d="M114 78 L138 66 L142 46" fill="none" stroke="${arm}" stroke-width="11" stroke-linecap="round"/>
      <path d="M138 52 L134 12 L158 20 L152 30 L158 36 L148 54 Z" fill="${st}" stroke="#090d16" stroke-width="1.6"/>
    `;
    const gunLeft = cfg.ghaz ? `
      <rect x="10" y="64" width="38" height="32" rx="3" fill="#334155" stroke="${tr}" stroke-width="2"/>
      <rect x="2" y="68" width="14" height="5" fill="${st}"/><rect x="2" y="76" width="14" height="5" fill="${st}"/><rect x="2" y="84" width="14" height="5" fill="${st}"/>
    ` : cfg.snazz ? `
      <!-- Flash Git Giant Kustom Snazzgun -->
      <rect x="8" y="66" width="58" height="22" rx="3" fill="#1e293b" stroke="${tr}" stroke-width="1.8"/>
      <circle cx="34" cy="92" r="9" fill="#b45309" stroke="${tr}" stroke-width="1.5"/>
    ` : `
      <rect x="16" y="72" width="44" height="16" rx="2.5" fill="#334155" stroke="${st}" stroke-width="1.5"/>
      <circle cx="34" cy="92" r="8" fill="#1e293b" stroke="${tr}" stroke-width="1.4"/>
    `;
    return `<g transform="translate(90,90) scale(${scale}) translate(-90,-90)">
      ${bosspole}
      <path d="M64 102 L48 148 L72 150 L82 116 L98 116 L110 150 L132 146 L114 102 Z" fill="${sec}" stroke="#090d16" stroke-width="2"/>
      <rect x="46" y="140" width="26" height="10" rx="2.5" fill="${st}"/><rect x="108" y="138" width="26" height="10" rx="2.5" fill="${st}"/>
      <path d="M50 56 L130 56 L120 106 L60 106 Z" fill="${cfg.mega || cfg.ghaz ? sec : arm}" stroke="${tr}" stroke-width="2.2"/>
      <path d="M62 62 L118 96 M118 62 L62 96" stroke="#451a03" stroke-width="5.5" opacity="0.7"/>
      <rect x="64" y="84" width="52" height="11" fill="#090d16"/>
      <rect x="68" y="86" width="8" height="7" fill="#f8fafc"/><rect x="84" y="86" width="8" height="7" fill="#f8fafc"/><rect x="100" y="86" width="8" height="7" fill="#f8fafc"/>
      <path d="M36 70 L64 52 L66 84 L38 86 Z" fill="${st}" stroke="${tr}" stroke-width="2"/>
      <path d="M144 70 L116 52 L114 84 L142 86 Z" fill="${st}" stroke="${tr}" stroke-width="2"/>
      ${horns}
      <path d="M72 48 C72 32 112 32 112 48 L114 70 L70 70 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M70 46 C74 30 110 30 114 46 Z" fill="#334155" stroke="${st}" stroke-width="1.4"/>
      <circle cx="85" cy="52" r="3" fill="#ef4444"/><circle cx="101" cy="52" r="3" fill="#ef4444"/>
      <ellipse cx="93" cy="52" rx="14" ry="5" fill="${gl}" opacity="0.5"/>
      <rect x="72" y="61" width="40" height="11" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.4"/>
      <polygon points="78,62 82,53 86,62" fill="#fff"/><polygon points="98,62 102,53 106,62" fill="#fff"/>
      ${gunLeft}
      ${klawRight}
    </g>`;
  }

  function drawDaemonPrimarch(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    return `
      <path d="M84 58 C56 18 22 10 8 34 C14 42 20 44 12 56 C24 56 30 58 22 70 C38 66 52 70 64 82 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M82 54 C54 24 28 22 16 38 M78 60 C54 40 34 40 24 54 M74 66 C56 54 42 56 34 66" fill="none" stroke="${tr}" stroke-width="1.5" opacity="0.65"/>
      <path d="M96 58 C124 18 158 10 172 34 C166 42 160 44 168 56 C156 56 150 58 158 70 C142 66 128 70 116 82 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M98 54 C126 24 152 22 164 38 M102 60 C126 40 146 40 156 54 M106 66 C124 54 138 56 146 66" fill="none" stroke="${tr}" stroke-width="1.5" opacity="0.65"/>
      <path d="M80 98 L100 98 L104 142 L90 152 L76 142 Z" fill="#f8fafc" opacity="0.88" stroke="${tr}" stroke-width="1.2"/>
      <path d="M74 96 L58 122 L52 150 L70 152 L78 126 L86 106 L94 106 L104 126 L112 152 L130 148 L120 120 L106 96 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <ellipse cx="64" cy="124" rx="7" ry="5" fill="${tr}" stroke="#090d16" stroke-width="1.2"/>
      <ellipse cx="116" cy="124" rx="7" ry="5" fill="${tr}" stroke="#090d16" stroke-width="1.2"/>
      <path d="M68 52 L112 52 L106 100 L74 100 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <path d="M72 60 C82 70 98 70 108 60 L104 86 L76 86 Z" fill="${tr}" opacity="0.82" stroke="#090d16" stroke-width="1.2"/>
      <rect x="74" y="90" width="32" height="8" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.2"/>
      <path d="M48 64 C48 46 70 45 74 60 L70 80 L50 78 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <path d="M132 64 C132 46 110 45 106 60 L110 80 L130 78 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <path d="M79 36 C79 25 101 25 101 36 L102 52 L78 52 Z" fill="${arm}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M79 34 C66 24 62 12 72 8 C74 16 78 22 86 28 Z" fill="${tr}" stroke="#090d16" stroke-width="1.1"/>
      <path d="M101 34 C114 24 118 12 108 8 C106 16 102 22 94 28 Z" fill="${tr}" stroke="#090d16" stroke-width="1.1"/>
      <circle cx="86" cy="40" r="2.6" fill="${cfg.glowHex}"/><circle cx="95" cy="40" r="2.6" fill="${cfg.glowHex}"/>
      <ellipse cx="90" cy="40" rx="11" ry="4.5" fill="${gl}" opacity="0.7"/>
      <path d="M114 74 L132 82 L144 68" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/>
      <line x1="138" y1="78" x2="156" y2="26" stroke="${st}" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M152 34 C166 16 174 28 164 48 C158 58 148 56 144 48 Z" fill="${cfg.blade || '#ef4444'}" stroke="#f8fafc" stroke-width="1.4"/>
      <ellipse cx="160" cy="36" rx="14" ry="16" fill="${gl}" opacity="0.4"/>
      <path d="M64 74 L42 88 L30 78" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="28" cy="76" rx="12" ry="12" fill="${gl}" opacity="0.75"/>
    `;
  }

  function drawTankChassis(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`;
    if (cfg.dorn) {
      // Wider, rounder cast-steel Rogal Dorn Heavy Battle Tank (Oppressor Cannon + Hull Pulveriser)
      return `
        <path d="M10 104 L26 78 L154 78 L170 104 L158 144 L22 144 Z" fill="#1e293b" stroke="#090d16" stroke-width="2.2"/>
        <path d="M18 104 L32 84 L148 84 L162 104 L152 138 L28 138 Z" fill="${sec}" stroke="${arm}" stroke-width="2.2"/>
        <circle cx="42" cy="126" r="7.5" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
        <circle cx="66" cy="126" r="7.5" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
        <circle cx="90" cy="126" r="7.5" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
        <circle cx="114" cy="126" r="7.5" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
        <circle cx="138" cy="126" r="7.5" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
        <path d="M28 78 L150 78 L146 112 L32 112 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
        <!-- Hull Pulveriser Cannon -->
        <rect x="142" y="88" width="26" height="12" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.4"/>
        <!-- Rounded Cast-Steel Rogal Dorn Turret + Oppressor Cannon + Coax Autocannon -->
        <path d="M40 50 C46 34 114 34 124 50 L128 78 L36 78 Z" fill="${arm}" stroke="#090d16" stroke-width="2.2"/>
        <rect x="116" y="50" width="58" height="12" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.4"/>
        <rect x="118" y="64" width="38" height="6" rx="1" fill="#334155"/>
      `;
    }
    return `
      <path d="M16 98 L34 72 L144 72 L162 98 L148 142 L30 142 Z" fill="#1e293b" stroke="#090d16" stroke-width="2.2"/>
      <path d="M24 98 L38 78 L140 78 L154 98 L142 135 L36 135 Z" fill="${sec}" stroke="${arm}" stroke-width="2"/>
      <circle cx="48" cy="124" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
      <circle cx="69" cy="124" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
      <circle cx="90" cy="124" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
      <circle cx="111" cy="124" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
      <circle cx="132" cy="124" r="7" fill="#0f172a" stroke="${st}" stroke-width="1.6"/>
      <path d="M36 74 L142 74 L136 108 L42 108 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <rect x="68" y="86" width="36" height="20" rx="3" fill="${sec}" stroke="${tr}" stroke-width="1.4"/>
      <rect x="104" y="92" width="18" height="7" fill="#1e293b"/>
      <rect x="134" y="88" width="26" height="7" rx="1.5" fill="${st}"/>
      <path d="M48 44 L112 44 L120 74 L42 74 Z" fill="${arm}" stroke="#090d16" stroke-width="2"/>
      <rect x="56" y="34" width="26" height="10" rx="2.5" fill="${sec}" stroke="${tr}" stroke-width="1.4"/>
      <rect x="112" y="51" width="54" height="13" rx="2" fill="${st}" stroke="#090d16" stroke-width="1.5"/>
      <rect x="161" y="48" width="12" height="19" rx="2" fill="#334155" stroke="${tr}" stroke-width="1.4"/>
    `;
  }

  function drawTyranidMonster(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, gl = `url(#${u}-glow)`;
    if (cfg.exocrine) {
      return `
        <path d="M34 114 C16 118 10 134 26 142" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/>
        <path d="M56 104 L42 130 L50 152 M88 104 L76 130 L86 152 M120 104 L132 130 L124 152" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="86" cy="96" rx="46" ry="26" fill="${arm}" stroke="#3b0764" stroke-width="2"/>
        <path d="M38 86 C52 54 112 52 134 80 C112 88 64 94 38 86 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
        <!-- Iconic Giant Dorsal Bio-Plasmic Cannon -->
        <path d="M56 58 L156 42 L170 58 L156 72 L64 78 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
        <ellipse cx="166" cy="58" rx="10" ry="10" fill="${gl}" opacity="0.85"/>
        <path d="M122 86 L154 92 L144 106 L122 104 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
        <circle cx="140" cy="94" r="3" fill="#facc15"/>
      `;
    }
    if (cfg.tyrannofex) {
      return `
        <!-- Towering Armored Tyrannofex with Underslung Rupture Cannon -->
        <path d="M30 112 C12 118 8 136 24 146" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round"/>
        <path d="M56 100 L40 130 L48 154 M96 102 L116 130 L108 154" fill="none" stroke="${arm}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M40 52 C60 28 114 34 128 66 L116 108 L46 108 Z" fill="${sec}" stroke="${tr}" stroke-width="2.2"/>
        <path d="M108 46 L144 52 L134 68 L110 66 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
        <circle cx="128" cy="54" r="3" fill="#facc15"/>
        <!-- Colossal Long Two-Handed Rupture Cannon -->
        <path d="M74 84 L174 80 L176 96 L78 102 Z" fill="#4c1d95" stroke="${tr}" stroke-width="2"/>
        <ellipse cx="174" cy="88" rx="7" ry="7" fill="${gl}" opacity="0.85"/>
      `;
    }
    return `
      <path d="M62 110 C28 118 22 142 42 148" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/>
      <path d="M72 98 L54 124 L66 150 M108 98 L126 124 L114 150" fill="none" stroke="${arm}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M54 34 L66 58 M68 24 L78 54 M112 24 L102 54 M126 34 L114 58" stroke="${sec}" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M64 56 L116 56 L110 106 L70 106 Z" fill="${arm}" stroke="#3b0764" stroke-width="2"/>
      <path d="M56 54 C68 42 112 42 124 54 L114 78 L66 78 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <path d="M68 44 L90 10 L112 44 L102 64 L78 64 Z" fill="${sec}" stroke="${tr}" stroke-width="2.2"/>
      <circle cx="84" cy="52" r="3" fill="#facc15"/><circle cx="98" cy="52" r="3" fill="#facc15"/>
      <path d="M68 84 L38 96 L24 122 M112 84 L142 96 L156 122" fill="none" stroke="#dc2626" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M118 62 L148 48 L170 16 L154 24 L140 48 Z" fill="#f8fafc" stroke="#dc2626" stroke-width="2"/>
      <path d="M64 62 C36 52 18 36 26 18 C32 10 42 18 36 28" fill="none" stroke="#be123c" stroke-width="4.5" stroke-linecap="round"/>
    `;
  }

  function drawTauMecha(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const gunArt = cfg.railgun ? `
      <rect x="86" y="70" width="88" height="16" rx="2.5" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <rect x="116" y="74" width="54" height="6" fill="#38bdf8"/>
      <ellipse cx="172" cy="77" rx="7" ry="6" fill="${gl}" opacity="0.8"/>
    ` : cfg.riptide ? `
      <!-- Riptide Ion Accelerator + Nova Shield -->
      <rect x="114" y="58" width="60" height="24" rx="3" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="132" y="64" width="38" height="10" rx="2" fill="#38bdf8"/>
      <ellipse cx="172" cy="69" rx="9" ry="7" fill="${gl}" opacity="0.85"/>
      <path d="M18 52 L54 58 L50 112 L20 106 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
    ` : `
      <rect x="116" y="64" width="46" height="22" rx="3" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <rect x="158" y="68" width="16" height="5.5" fill="${st}"/><rect x="158" y="77" width="16" height="5.5" fill="${st}"/>
      <ellipse cx="174" cy="75" rx="6" ry="6" fill="${gl}" opacity="0.7"/>
      <rect x="26" y="66" width="32" height="20" rx="3" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
    `;
    return `
      <rect x="52" y="24" width="18" height="36" rx="3" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <rect x="110" y="24" width="18" height="36" rx="3" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
      <line x1="68" y1="26" x2="62" y2="8" stroke="${tr}" stroke-width="2.8"/>
      <line x1="112" y1="26" x2="118" y2="8" stroke="${tr}" stroke-width="2.8"/>
      <path d="M68 98 L54 122 L68 148 L54 152 L80 152 L84 116 L96 116 L100 152 L126 152 L112 148 L126 122 L112 98 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M58 52 L122 52 L114 100 L66 100 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <rect x="68" y="62" width="44" height="24" rx="3" fill="${sec}"/>
      <circle cx="90" cy="74" r="7" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="78" y="32" width="24" height="18" rx="3" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <circle cx="93" cy="41" r="5" fill="#38bdf8" stroke="#090d16" stroke-width="1.2"/>
      <ellipse cx="93" cy="41" rx="9" ry="6" fill="${gl}" opacity="0.65"/>
      ${gunArt}
    `;
  }

  function drawNecronChassis(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, gl = `url(#${u}-glow)`;
    if (cfg.ctan) {
      return `
        <path d="M56 152 C52 110 66 72 78 44 L104 44 C118 76 130 112 124 152 L106 142 L90 152 L74 142 Z" fill="${sec}" stroke="${tr}" stroke-width="1.8"/>
        <path d="M74 34 C74 18 106 18 106 34 L104 52 L76 52 Z" fill="#0f172a" stroke="${tr}" stroke-width="1.6"/>
        <circle cx="86" cy="38" r="2.6" fill="#34d399"/><circle cx="96" cy="38" r="2.6" fill="#34d399"/>
        <ellipse cx="91" cy="38" rx="12" ry="6" fill="${gl}" opacity="0.7"/>
        <line x1="118" y1="68" x2="148" y2="18" stroke="#cbd5e1" stroke-width="4"/>
        <path d="M148 18 C174 20 176 52 152 64 C162 46 158 32 142 26 Z" fill="#10b981" stroke="#d1fae5" stroke-width="1.6"/>
      `;
    }
    if (cfg.ark) {
      return `
        <path d="M16 96 L46 66 L154 66 L172 90 L150 118 L34 118 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
        <path d="M48 66 C56 44 74 44 82 66 M84 66 C92 44 110 44 118 66 M120 66 C128 44 144 44 150 66" fill="none" stroke="${arm}" stroke-width="5.5"/>
        <rect x="44" y="84" width="124" height="16" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
        <rect x="52" y="89" width="112" height="6" rx="2" fill="#10b981"/>
        <ellipse cx="168" cy="92" rx="12" ry="10" fill="${gl}" opacity="0.85"/>
      `;
    }
    return `
      <path d="${cfg.skorpekh ? 'M74 102 L48 134 L54 152 M90 102 L90 152 M106 102 L132 134 L126 152' : 'M74 102 L64 128 L68 150 M106 102 L116 128 L112 150'}" fill="none" stroke="${arm}" stroke-width="7" stroke-linecap="round"/>
      <line x1="90" y1="66" x2="90" y2="98" stroke="${arm}" stroke-width="5.5"/>
      <path d="M52 56 L128 56 L114 84 L66 84 Z" fill="${arm}" stroke="#090d16" stroke-width="1.8"/>
      <polygon points="90,60 100,70 90,82 80,70" fill="${sec}" stroke="#10b981" stroke-width="1.8"/>
      <path d="M78 36 C78 24 104 24 104 36 L101 54 L81 54 Z" fill="${tr}" stroke="#090d16" stroke-width="1.6"/>
      <rect x="84" y="38" width="5.5" height="3.2" fill="#10b981"/><rect x="94" y="38" width="5.5" height="3.2" fill="#10b981"/>
      <ellipse cx="92" cy="40" rx="11" ry="5" fill="${gl}" opacity="0.65"/>
      ${cfg.skorpekh ? `
        <path d="M120 66 L168 38 L160 66 L124 80 Z" fill="#10b981" stroke="#d1fae5" stroke-width="1.6"/>
        <path d="M58 66 L14 44 L22 72 L56 80 Z" fill="#10b981" stroke="#d1fae5" stroke-width="1.6"/>
      ` : `
        <rect x="66" y="78" width="90" height="13" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
        <rect x="82" y="82" width="60" height="5" rx="1.5" fill="#10b981"/>
        <path d="M132 91 L156 91 L150 108 L135 102 Z" fill="${tr}" stroke="#090d16" stroke-width="1.3"/>
      `}
    `;
  }

  function drawCustodian(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, gl = `url(#${u}-glow)`;
    return `
      <path d="M54 64 L36 146 L144 146 L126 64 Z" fill="#991b1b" stroke="#7f1d1d" stroke-width="1.8"/>
      <path d="M70 100 L58 148 L76 150 L84 116 L96 116 L104 150 L122 148 L110 100 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M64 58 L116 58 L110 102 L70 102 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M40 66 C40 44 66 44 72 60 L68 84 L42 80 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      <path d="M140 66 C140 44 114 44 108 60 L112 84 L138 80 Z" fill="${arm}" stroke="${tr}" stroke-width="2.4"/>
      <path d="M78 36 L90 12 L102 36 L104 54 L76 54 Z" fill="${arm}" stroke="${tr}" stroke-width="1.8"/>
      <path d="M90 12 C106 4 120 14 120 30 C110 24 100 24 92 22 Z" fill="#dc2626"/>
      <rect x="84" y="40" width="6" height="3" fill="#38bdf8"/><rect x="94" y="40" width="6" height="3" fill="#38bdf8"/>
      <line x1="138" y1="30" x2="132" y2="152" stroke="${sec}" stroke-width="4.2"/>
      <rect x="130" y="34" width="18" height="15" rx="2" fill="#1e293b" stroke="${tr}" stroke-width="1.3"/>
      <path d="M138 4 L152 24 L142 36 L132 36 L130 18 Z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.6"/>
      <ellipse cx="141" cy="20" rx="10" ry="14" fill="${gl}" opacity="0.5"/>
    `;
  }

  function drawAvatarKhaine(u) {
    const arm = `url(#${u}-arm)`, tr = `url(#${u}-trim)`, gl = `url(#${u}-glow)`;
    return `
      <path d="M70 36 C56 12 72 4 90 14 C108 4 124 12 110 36 Z" fill="#f97316"/>
      <ellipse cx="90" cy="24" rx="24" ry="18" fill="${gl}" opacity="0.5"/>
      <path d="M70 100 L56 150 L74 152 L85 114 L95 114 L106 152 L124 150 L110 100 Z" fill="${arm}" stroke="#fef08a" stroke-width="1.8"/>
      <path d="M60 54 L120 54 L112 104 L68 104 Z" fill="${arm}" stroke="${tr}" stroke-width="2"/>
      <path d="M76 34 L90 16 L104 34 L102 52 L78 52 Z" fill="#dc2626" stroke="${tr}" stroke-width="1.8"/>
      <rect x="83" y="40" width="5" height="3" fill="#fef08a"/><rect x="93" y="40" width="5" height="3" fill="#fef08a"/>
      <path d="M122 72 L168 12 L174 28 L134 80 Z" fill="#fb923c" stroke="#fef08a" stroke-width="1.8"/>
      <ellipse cx="152" cy="40" rx="14" ry="26" fill="${gl}" opacity="0.55"/>
    `;
  }

  function drawLightInfantry(u, cfg) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`, st = `url(#${u}-steel)`, gl = `url(#${u}-glow)`;
    const hood = cfg.skitarii ? `
      <path d="M74 36 C74 22 106 22 106 36 L108 56 L72 56 Z" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
      <circle cx="94" cy="42" r="3.5" fill="#38bdf8"/>
    ` : cfg.eldar ? `
      <path d="M78 50 L90 12 L102 50 Z" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
      <rect x="88" y="38" width="12" height="3.5" fill="#38bdf8"/>
    ` : `
      <path d="M76 38 C76 26 104 26 104 38 L104 52 L76 52 Z" fill="${arm}" stroke="#090d16" stroke-width="1.5"/>
      <rect x="88" y="40" width="12" height="3.5" fill="${cfg.glowHex || '#ef4444'}"/>
    `;
    return `
      ${cfg.cloak ? `<path d="M62 56 L48 140 L118 140 L108 56 Z" fill="${arm}" opacity="0.9"/>` : ''}
      <path d="M74 98 L62 148 L76 150 L86 114 L94 114 L106 150 L120 146 L106 98 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
      <path d="M68 56 L112 56 L106 100 L74 100 Z" fill="${arm}" stroke="${tr}" stroke-width="1.6"/>
      ${hood}
      ${cfg.meleeOnly ? `
        <path d="M114 72 L162 20 L166 36 L124 80 Z" fill="#c084fc" stroke="#f5d0fe" stroke-width="1.5"/>
      ` : `
        <rect x="84" y="72" width="76" height="10" rx="2" fill="#1e293b" stroke="${st}" stroke-width="1.3"/>
        <ellipse cx="162" cy="77" rx="5" ry="5" fill="${gl}" opacity="0.6"/>
      `}
    `;
  }

  function drawTermagant(u) {
    const arm = `url(#${u}-arm)`, sec = `url(#${u}-sec)`, tr = `url(#${u}-trim)`;
    return `
      <path d="M48 102 C22 102 12 80 24 64 C32 56 38 64 32 74" fill="none" stroke="${arm}" stroke-width="7" stroke-linecap="round"/>
      <path d="M64 100 L48 122 L62 146 L52 149 M86 100 L80 122 L94 146 L84 149" fill="none" stroke="${arm}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>
      <ellipse cx="86" cy="92" rx="34" ry="18" fill="${arm}" stroke="#3b0764" stroke-width="1.8"/>
      <path d="M48 86 C58 64 100 62 120 80 C104 84 68 90 48 86 Z" fill="${sec}" stroke="${tr}" stroke-width="2"/>
      <path d="M110 68 L152 72 L138 84 L154 90 L118 92 Z" fill="${sec}" stroke="#090d16" stroke-width="1.6"/>
      <circle cx="132" cy="76" r="3" fill="#facc15"/>
      <path d="M108 102 L162 98 L166 110 L114 116 Z" fill="#9333ea" stroke="${tr}" stroke-width="1.6"/>
    `;
  }

  // =========================================================================
  // 58 DEDICATED HD-2D PAINTED MINIATURE SPRITES + BESPOKE SVG FALLBACKS
  // WITH REAL TABLETOP PHYSICAL HEIGHTS (`heightMm`)
  // =========================================================================
  const MODEL_CATALOG = {
    // Space Marines
    'intercessor':          { label: 'Primaris Intercessor (Bolt Rifle)',       heightMm: 39,  sprite: 'assets/sprites/sm-intercessor-squad.png',     proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#ef4444' }) },
    'assault-intercessor':  { label: 'Assault Intercessor (Chainsword)',        heightMm: 39,  sprite: 'assets/sprites/sm-assault-intercessors.png',  proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'hellblaster':          { label: 'Hellblaster (Supercharged Plasma)',       heightMm: 39,  sprite: 'assets/sprites/sm-hellblasters.png',          proj: 'plasma',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'bladeguard':           { label: 'Bladeguard Veteran (Shield & Blade)',     heightMm: 44,  sprite: 'assets/sprites/sm-bladeguard.png',            proj: 'bolter',      p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'terminator':           { label: 'Indomitus Terminator',                    heightMm: 47,  sprite: 'assets/sprites/sm-terminator-squad.png',      proj: 'bolter',      p: '#1d4ed8', s: '#172554', t: '#f59e0b', g: '#22c55e', draw: (u) => drawTerminatorChassis(u, { glowHex: '#22c55e' }) },
    'eradicator':           { label: 'Gravis Eradicator (Melta Rifle)',         heightMm: 45,  sprite: 'assets/sprites/sm-eradicator-squad.png',      proj: 'melta',       p: '#2563eb', s: '#1e3a8a', t: '#f97316', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'melta', glowHex: '#38bdf8' }) },
    'redemptor-dreadnought':{ label: 'Redemptor Dreadnought',                   heightMm: 96,  sprite: 'assets/sprites/sm-redemptor-dreadnought.png', proj: 'plasma',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'ballistus-dreadnought':{ label: 'Ballistus Dreadnought',                   heightMm: 96,  sprite: 'assets/sprites/sm-ballistus-dreadnought.png', proj: 'lascannon',   p: '#1d4ed8', s: '#172554', t: '#eab308', g: '#ef4444', draw: (u) => drawDreadnoughtChassis(u, { ballistus: true }) },
    'gladiator-tank':       { label: 'Gladiator Lancer Hover Tank',             heightMm: 88,  sprite: 'assets/sprites/sm-gladiator-lancer.png',      proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },

    // Orks
    'ork-boyz':             { label: 'Ork Boy (Choppa & Shoota)',               heightMm: 35,  sprite: 'assets/sprites/ork-boyz.png',                 proj: 'dakka',       p: '#16a34a', s: '#713f12', t: '#d97706', g: '#ef4444', draw: (u) => drawOrkModel(u, {}) },
    'ork-nob':              { label: 'Ork Nob (Power Klaw)',                    heightMm: 42,  sprite: 'assets/sprites/ork-nobz.png',                 proj: 'dakka',       p: '#15803d', s: '#7f1d1d', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { klaw: true }) },
    'flash-git':            { label: 'Ork Flash Git (Kustom Snazzgun)',         heightMm: 42,  sprite: 'assets/sprites/ork-flash-gitz.png',           proj: 'dakka',       p: '#15803d', s: '#92400e', t: '#fbbf24', g: '#f97316', draw: (u) => drawOrkModel(u, { snazz: true }) },
    'meganob':              { label: 'Ork Meganob (Mega Armour)',               heightMm: 48,  sprite: 'assets/sprites/ork-meganobz.png',             proj: 'dakka',       p: '#15803d', s: '#334155', t: '#eab308', g: '#ef4444', draw: (u) => drawOrkModel(u, { mega: true, klaw: true }) },
    'deff-dread':           { label: 'Ork Deff Dread (4-Armed Walker)',         heightMm: 84,  sprite: 'assets/sprites/ork-deff-dread.png',           proj: 'flamer',      p: '#b91c1c', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-warboss':          { label: 'Ork Warboss (Bosspole & Power Klaw)',     heightMm: 56,  sprite: 'assets/sprites/ork-warboss.png',              proj: 'dakka',       p: '#15803d', s: '#7f1d1d', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true, klaw: true }) },
    'ghazghkull':           { label: 'Ghazghkull Thraka',                       heightMm: 85,  sprite: 'assets/sprites/ork-ghazghkull.png',           proj: 'dakka',       p: '#15803d', s: '#1e293b', t: '#eab308', g: '#ef4444', draw: (u) => drawOrkModel(u, { ghaz: true, mega: true }) },

    // Chaos Legions & Primarchs
    'csm-legionaries':      { label: 'Chaos Space Marine Legionary',            heightMm: 39,  sprite: 'assets/sprites/csm-legionaries.png',          proj: 'bolter',      p: '#991b1b', s: '#450a0a', t: '#d97706', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#22c55e' }) },
    'csm-chosen':           { label: 'Chaos Chosen (Trophy Rack & Accursed)',   heightMm: 42,  sprite: 'assets/sprites/csm-chosen.png',               proj: 'bolter',      p: '#7f1d1d', s: '#18181b', t: '#f59e0b', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { horned: true, chosen: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'forgefiend':           { label: 'Chaos Forgefiend Daemon Engine',          heightMm: 95,  sprite: 'assets/sprites/csm-forgefiend.png',           proj: 'plasma',      p: '#7f1d1d', s: '#1e293b', t: '#d97706', g: '#22c55e', draw: (u) => drawForgefiend(u) },
    'abaddon':              { label: 'Abaddon the Despoiler',                   heightMm: 62,  sprite: 'assets/sprites/csm-abaddon.png',              proj: 'bolter',      p: '#1e293b', s: '#7f1d1d', t: '#eab308', g: '#ef4444', draw: (u) => drawTerminatorChassis(u, { abaddon: true, weapon: 'sword-claw', helm: '#cbd5e1', glowHex: '#ef4444' }) },
    'berzerker':            { label: 'Khorne Berzerker',                        heightMm: 40,  sprite: 'assets/sprites/we-berzerkers.png',            proj: 'bolter',      p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#22c55e' }) },
    'daemon-primarch-red':  { label: 'Angron (Daemon Primarch of Khorne)',      heightMm: 142, sprite: 'assets/sprites/we-angron.png',                proj: 'melta',       p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#facc15', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#facc15', blade: '#ef4444' }) },
    'plague-marine':        { label: 'Death Guard Plague Marine',               heightMm: 40,  sprite: 'assets/sprites/dg-plague-marines.png',        proj: 'plasma',      p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, { plague: true, weapon: 'bolter', glowHex: '#a3e635' }) },
    'daemon-primarch-green':{ label: 'Mortarion (Daemon Primarch of Nurgle)',   heightMm: 148, sprite: 'assets/sprites/dg-mortarion.png',             proj: 'psychic',     p: '#4d7c0f', s: '#1e293b', t: '#b45309', g: '#a3e635', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#a3e635', blade: '#84cc16' }) },
    'rubric-marine':        { label: 'Thousand Sons Rubric Marine',             heightMm: 40,  sprite: 'assets/sprites/ts-rubric-marines.png',        proj: 'psychic',     p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { rubric: true, weapon: 'flamer', glowHex: '#38bdf8' }) },
    'daemon-primarch-blue': { label: 'Magnus the Red (Daemon Primarch)',        heightMm: 158, sprite: 'assets/sprites/ts-magnus.png',                proj: 'psychic',     p: '#be123c', s: '#1d4ed8', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },

    // Imperium Elite & Forces
    'custodian-guard':      { label: 'Adeptus Custodes Guardian',               heightMm: 49,  sprite: 'assets/sprites/custodes-guard.png',           proj: 'bolter',      p: '#d97706', s: '#92400e', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'allarus-custodian':    { label: 'Allarus Terminator Custodian',            heightMm: 52,  sprite: 'assets/sprites/custodes-allarus.png',         proj: 'bolter',      p: '#d97706', s: '#92400e', t: '#fef08a', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { allarus: true, weapon: 'axe', helm: '#d97706', glowHex: '#38bdf8' }) },
    'grey-knight-term':     { label: 'Grey Knights Terminator',                 heightMm: 47,  sprite: 'assets/sprites/gk-terminators.png',           proj: 'psychic',     p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { weapon: 'halberd', helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'dreadknight':          { label: 'Grey Knights Nemesis Dreadknight',        heightMm: 114, sprite: 'assets/sprites/gk-dreadknight.png',           proj: 'psychic',     p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadknight(u) },
    'guardsman':            { label: 'Cadian Shock Trooper',                    heightMm: 30,  sprite: 'assets/sprites/am-cadian-shock.png',          proj: 'lascannon',   p: '#4d7c0f', s: '#78716c', t: '#a3e635', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'leman-russ':           { label: 'Leman Russ Battle Tank',                  heightMm: 86,  sprite: 'assets/sprites/am-leman-russ.png',            proj: 'artillery',   p: '#4d7c0f', s: '#365314', t: '#bef264', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'rogal-dorn':           { label: 'Rogal Dorn Heavy Battle Tank',            heightMm: 100, sprite: 'assets/sprites/am-rogal-dorn.png',            proj: 'artillery',   p: '#3f6212', s: '#1e293b', t: '#d9f99d', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sister-of-battle':     { label: 'Battle Sister (Adepta Sororitas)',        heightMm: 32,  sprite: 'assets/sprites/as-battle-sisters.png',        proj: 'bolter',      p: '#1e293b', s: '#9f1239', t: '#f8fafc', g: '#fb7185', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'paragon-warsuit':      { label: 'Paragon Warsuit (Multi-Melta & Mace)',    heightMm: 68,  sprite: 'assets/sprites/as-paragon-warsuits.png',      proj: 'melta',       p: '#9f1239', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawParagonWarsuit(u) },
    'skitarii':             { label: 'Skitarii Ranger (AdMech)',                heightMm: 31,  sprite: 'assets/sprites/admech-skitarii.png',          proj: 'plasma',      p: '#c2410c', s: '#475569', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'kataphron':            { label: 'Kataphron Breacher (Tracked Cyborg)',     heightMm: 54,  sprite: 'assets/sprites/admech-kataphron.png',         proj: 'plasma',      p: '#c2410c', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawKataphron(u) },

    // Knights
    'armiger-warglaive':    { label: 'Armiger Warglaive (Thermal & Cleaver)',   heightMm: 112, sprite: 'assets/sprites/ik-armiger-warglaive.png',     proj: 'melta',       p: '#dc2626', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'knight-paladin':       { label: 'Imperial Knight Paladin (Titanic)',       heightMm: 175, sprite: 'assets/sprites/ik-knight-paladin.png',        proj: 'artillery',   p: '#6d28d9', s: '#1e1b4b', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'war-dog':              { label: 'Chaos Knights War Dog Brigand',           heightMm: 112, sprite: 'assets/sprites/ck-war-dog-brigand.png',       proj: 'melta',       p: '#7f1d1d', s: '#18181b', t: '#d97706', g: '#ef4444', draw: (u) => drawArmigerWalker(u, { brigand: true, glowHex: '#ef4444' }) },

    // Aeldari & Drukhari
    'wraithlord':           { label: 'Aeldari Wraithlord (Bright Lances)',      heightMm: 106, sprite: 'assets/sprites/ael-wraithlord.png',           proj: 'brightlance', p: '#dc2626', s: '#1e293b', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'wraithguard':          { label: 'Aeldari Wraithguard (Wraithcannon)',      heightMm: 47,  sprite: 'assets/sprites/ael-wraithguard.png',          proj: 'brightlance', p: '#0284c7', s: '#0f172a', t: '#f8fafc', g: '#f43f5e', draw: (u) => drawWraithguard(u) },
    'aeldari-guardian':     { label: 'Aeldari Guardian Defender',               heightMm: 33,  sprite: 'assets/sprites/ael-guardians.png',            proj: 'brightlance', p: '#e11d48', s: '#0f172a', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'avatar-khaine':        { label: 'Avatar of Khaine',                        heightMm: 118, sprite: 'assets/sprites/ael-avatar-khaine.png',        proj: 'melta',       p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#fb923c', draw: (u) => drawAvatarKhaine(u) },
    'incubi':               { label: 'Drukhari Incubi (Klaive)',                heightMm: 34,  sprite: 'assets/sprites/dru-incubi.png',               proj: 'brightlance', p: '#4c1d95', s: '#0f172a', t: '#c084fc', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },

    // Tyranids
    'termagant':            { label: 'Tyranid Termagant',                       heightMm: 28,  sprite: 'assets/sprites/tyr-termagants.png',           proj: 'psychic',     p: '#e2d9f3', s: '#7e22ce', t: '#c084fc', g: '#facc15', draw: (u) => drawTermagant(u) },
    'hive-tyrant':          { label: 'Tyranid Hive Tyrant',                     heightMm: 94,  sprite: 'assets/sprites/tyr-hive-tyrant.png',          proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#d8b4fe', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'exocrine':             { label: 'Tyranid Exocrine (Bio-Plasmic Cannon)',   heightMm: 98,  sprite: 'assets/sprites/tyr-exocrine.png',             proj: 'plasma',      p: '#e2d9f3', s: '#6b21a8', t: '#d8b4fe', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, { exocrine: true }) },
    'tyrannofex':           { label: 'Tyranid Tyrannofex (Rupture Cannon)',     heightMm: 115, sprite: 'assets/sprites/tyr-tyrannofex.png',           proj: 'lascannon',   p: '#e2d9f3', s: '#6b21a8', t: '#d8b4fe', g: '#f97316', draw: (u) => drawTyranidMonster(u, { tyrannofex: true }) },

    // Necrons
    'necron-warriors':      { label: 'Necron Warrior (Gauss Flayer)',           heightMm: 36,  sprite: 'assets/sprites/nec-warriors.png',             proj: 'gauss',       p: '#94a3b8', s: '#334155', t: '#cbd5e1', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'skorpekh':             { label: 'Necron Skorpekh Destroyer',               heightMm: 52,  sprite: 'assets/sprites/nec-skorpekh.png',             proj: 'gauss',       p: '#94a3b8', s: '#1e293b', t: '#cbd5e1', g: '#10b981', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'doomsday-ark':         { label: 'Necron Doomsday Ark',                     heightMm: 102, sprite: 'assets/sprites/nec-doomsday-ark.png',         proj: 'gauss',       p: '#64748b', s: '#1e293b', t: '#cbd5e1', g: '#10b981', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'ctan-nightbringer':    { label: 'C\'tan Shard of the Nightbringer',        heightMm: 90,  sprite: 'assets/sprites/nec-nightbringer.png',         proj: 'gauss',       p: '#475569', s: '#0f172a', t: '#34d399', g: '#10b981', draw: (u) => drawNecronChassis(u, { ctan: true }) },

    // T'au, Votann, GSC
    'crisis-battlesuit':    { label: 'T\'au XV8 Crisis Battlesuit',             heightMm: 64,  sprite: 'assets/sprites/tau-crisis-suits.png',         proj: 'plasma',      p: '#f8fafc', s: '#ea580c', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'broadside-battlesuit': { label: 'T\'au Broadside Railgun Suit',            heightMm: 72,  sprite: 'assets/sprites/tau-broadside.png',            proj: 'lascannon',   p: '#f8fafc', s: '#ea580c', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, { railgun: true }) },
    'riptide-battlesuit':   { label: 'T\'au XV104 Riptide Battlesuit',          heightMm: 124, sprite: 'assets/sprites/tau-riptide.png',              proj: 'plasma',      p: '#f8fafc', s: '#ea580c', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, { riptide: true }) },
    'votann-hearthguard':   { label: 'Leagues of Votann Einhyr Hearthguard',    heightMm: 42,  sprite: 'assets/sprites/lov-hearthguard.png',          proj: 'plasma',      p: '#0f766e', s: '#1e293b', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { helm: '#0f766e', glowHex: '#fbbf24' }) },
    'aberrant':             { label: 'Genestealer Cults Aberrant',              heightMm: 42,  sprite: 'assets/sprites/gsc-aberrants.png',            proj: 'dakka',       p: '#9333ea', s: '#3b0764', t: '#94a3b8', g: '#facc15', draw: (u) => drawAberrant(u) },

    // Chaos Daemons & Emperor's Children
    'daemon-bloodletter':      { label: 'Khorne Bloodletter',                   heightMm: 38,  sprite: 'assets/sprites/daemon-bloodletter.png',       proj: 'flamer',      p: '#dc2626', s: '#7f1d1d', t: '#f59e0b', g: '#f97316', draw: (u) => drawAvatarKhaine(u) },
    'daemon-bloodthirster':    { label: 'Khorne Bloodthirster',                 heightMm: 148, sprite: 'assets/sprites/daemon-bloodthirster.png',     proj: 'flamer',      p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#ef4444', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#ef4444' }) },
    'daemon-great-unclean':    { label: 'Nurgle Great Unclean One',             heightMm: 142, sprite: 'assets/sprites/daemon-great-unclean.png',     proj: 'psychic',     p: '#65a30d', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#a3e635', blade: '#84cc16' }) },
    'daemon-lord-of-change':   { label: 'Tzeentch Lord of Change',              heightMm: 152, sprite: 'assets/sprites/daemon-lord-of-change.png',    proj: 'psychic',     p: '#2563eb', s: '#4c1d95', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'daemon-keeper-of-secrets':{ label: 'Slaanesh Keeper of Secrets',           heightMm: 144, sprite: 'assets/sprites/daemon-keeper-of-secrets.png', proj: 'psychic',     p: '#a855f7', s: '#3b0764', t: '#e2e8f0', g: '#e879f9', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#e879f9', blade: '#f0abfc' }) },
    'daemon-pink-horror':      { label: 'Tzeentch Pink Horror',                 heightMm: 34,  sprite: 'assets/sprites/daemon-pink-horror.png',       proj: 'psychic',     p: '#ec4899', s: '#831843', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { glowHex: '#38bdf8' }) },
    'ec-noise-marine':         { label: 'Emperor\'s Children Noise Marine',     heightMm: 40,  sprite: 'assets/sprites/ec-noise-marine.png',          proj: 'psychic',     p: '#db2777', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'plasma', glowHex: '#f472b6' }) },
    'ec-flawless-blade':       { label: 'Emperor\'s Children Flawless Blade',   heightMm: 42,  sprite: 'assets/sprites/ec-flawless-blade.png',        proj: 'bolter',      p: '#ec4899', s: '#18181b', t: '#eab308', g: '#f472b6', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#f472b6' }) },
    'ec-fulgrim':              { label: 'Fulgrim (Daemon Primarch)',            heightMm: 156, sprite: 'assets/sprites/ec-fulgrim.png',               proj: 'psychic',     p: '#db2777', s: '#581c87', t: '#eab308', g: '#f472b6', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f472b6', blade: '#f0abfc' }) },

    // Imperial Agents, Titanicus, Space Marine Chapters & Iconic Vehicles
    'ia-inquisitor':           { label: 'Imperial Inquisitor',                  heightMm: 36,  sprite: 'assets/sprites/ia-inquisitor.png',            proj: 'bolter',      p: '#1e293b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-assassin':             { label: 'Officio Assassinorum Operative',       heightMm: 34,  sprite: 'assets/sprites/ia-assassin.png',              proj: 'lascannon',   p: '#0f172a', s: '#334155', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'warhound-titan':          { label: 'Adeptus Titanicus Warhound Titan',     heightMm: 215, sprite: 'assets/sprites/warhound-titan.png',           proj: 'plasma',      p: '#1d4ed8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ba-sanguinary-guard':     { label: 'Blood Angels Sanguinary Guard',        heightMm: 48,  sprite: 'assets/sprites/ba-sanguinary-guard.png',      proj: 'bolter',      p: '#d97706', s: '#dc2626', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'da-deathwing-knight':     { label: 'Dark Angels Deathwing Knight',         heightMm: 48,  sprite: 'assets/sprites/da-deathwing-knight.png',      proj: 'bolter',      p: '#e7e5e4', s: '#15803d', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { helm: '#e7e5e4', glowHex: '#38bdf8' }) },
    'sw-thunderwolf':          { label: 'Space Wolves Frost Warrior',           heightMm: 44,  sprite: 'assets/sprites/sw-thunderwolf.png',           proj: 'bolter',      p: '#475569', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-land-raider':          { label: 'Space Marine Land Raider',             heightMm: 102, sprite: 'assets/sprites/sm-land-raider.png',           proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#ef4444', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'dru-raider':              { label: 'Drukhari Raider Combat Skiff',         heightMm: 94,  sprite: 'assets/sprites/dru-raider.png',               proj: 'brightlance', p: '#581c87', s: '#0f172a', t: '#c084fc', g: '#a855f7', draw: (u) => drawGladiatorHoverTank(u) },
    'am-sentinel':             { label: 'Astra Militarum Armoured Sentinel',    heightMm: 78,  sprite: 'assets/sprites/am-sentinel.png',              proj: 'lascannon',   p: '#4d7c0f', s: '#334155', t: '#a3e635', g: '#f59e0b', draw: (u) => drawArmigerWalker(u, { glowHex: '#f59e0b' }) },

    // Sheet 10: Imperial Aircraft, Custodes Vehicles & Space Marine Specialists
    'custodes-dropship':       { label: 'Custodes Orion Assault Dropship',      heightMm: 135, sprite: 'assets/sprites/custodes-dropship.png',        proj: 'lascannon',   p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-grav-tank':      { label: 'Custodes Caladius Grav-Tank',          heightMm: 92,  sprite: 'assets/sprites/custodes-grav-tank.png',       proj: 'lascannon',   p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-dreadnought':    { label: 'Custodes Contemptor Dreadnought',      heightMm: 98,  sprite: 'assets/sprites/custodes-dreadnought.png',     proj: 'lascannon',   p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'custodes-jetbike':        { label: 'Custodes Vertus Praetor Jetbike',      heightMm: 62,  sprite: 'assets/sprites/custodes-jetbike.png',         proj: 'bolter',      p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'sm-gunship':              { label: 'Imperial Stormraven Gunship',          heightMm: 122, sprite: 'assets/sprites/sm-gunship.png',               proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-outrider-bike':        { label: 'Space Marine Outrider Bike',           heightMm: 54,  sprite: 'assets/sprites/sm-outrider-bike.png',         proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'sm-jump-marine':          { label: 'Space Marine Jump Pack Intercessor',   heightMm: 48,  sprite: 'assets/sprites/sm-jump-marine.png',           proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#f97316' }) },
    'am-valkyrie':             { label: 'Astra Militarum Valkyrie Gunship',     heightMm: 118, sprite: 'assets/sprites/am-valkyrie.png',              proj: 'lascannon',   p: '#4d7c0f', s: '#365314', t: '#bef264', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'sororitas-tank':          { label: 'Adepta Sororitas Exorcist Tank',       heightMm: 94,  sprite: 'assets/sprites/sororitas-tank.png',           proj: 'flamer',      p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },

    // Sheet 11: Chaos Aircraft, Tanks, Knights, Cavalry & AdMech Vehicles
    'chaos-heldrake':          { label: 'Chaos Heldrake Daemon Flyer',          heightMm: 125, sprite: 'assets/sprites/chaos-heldrake.png',           proj: 'flamer',      p: '#991b1b', s: '#450a0a', t: '#eab308', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'chaos-tank':              { label: 'Chaos Space Marine Battle Tank',       heightMm: 92,  sprite: 'assets/sprites/chaos-tank.png',               proj: 'lascannon',   p: '#1e293b', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawTankChassis(u, {}) },
    'dg-plagueburst':          { label: 'Death Guard Plagueburst Crawler',      heightMm: 92,  sprite: 'assets/sprites/dg-plagueburst.png',           proj: 'artillery',   p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawTankChassis(u, {}) },
    'chaos-knight':            { label: 'Chaos Knight Abominant (Titanic)',     heightMm: 175, sprite: 'assets/sprites/chaos-knight.png',             proj: 'psychic',     p: '#450a0a', s: '#18181b', t: '#d97706', g: '#c084fc', draw: (u) => drawKnightPaladin(u) },
    'chaos-juggernaut':        { label: 'Khorne Bloodcrusher on Juggernaut',    heightMm: 62,  sprite: 'assets/sprites/chaos-juggernaut.png',         proj: 'flamer',      p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'daemon-plaguebearer':     { label: 'Nurgle Plaguebearer Daemon',           heightMm: 36,  sprite: 'assets/sprites/daemon-plaguebearer.png',      proj: 'psychic',     p: '#65a30d', s: '#365314', t: '#a3e635', g: '#a3e635', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-daemonette':       { label: 'Slaanesh Daemonette',                  heightMm: 36,  sprite: 'assets/sprites/daemon-daemonette.png',        proj: 'psychic',     p: '#a855f7', s: '#3b0764', t: '#e879f9', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'admech-archaeopter':      { label: 'AdMech Archaeopter Ornithopter',       heightMm: 115, sprite: 'assets/sprites/admech-archaeopter.png',       proj: 'lascannon',   p: '#c2410c', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'admech-dunecrawler':      { label: 'AdMech Onager Dunecrawler',            heightMm: 94,  sprite: 'assets/sprites/admech-dunecrawler.png',       proj: 'lascannon',   p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawKataphron(u) },

    // Sheet 12: Ork, Aeldari & T'au Aircraft, Vehicles & Jetbikes
    'ork-dakkajet':            { label: 'Ork Dakkajet Fighter',                 heightMm: 112, sprite: 'assets/sprites/ork-dakkajet.png',             proj: 'dakka',       p: '#dc2626', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-battlewagon':         { label: 'Ork Battlewagon War-Truck',            heightMm: 98,  sprite: 'assets/sprites/ork-battlewagon.png',          proj: 'artillery',   p: '#b91c1c', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ork-stompa':              { label: 'Ork Stompa / Gorkanaut Mega-Walker',   heightMm: 185, sprite: 'assets/sprites/ork-stompa.png',               proj: 'artillery',   p: '#dc2626', s: '#1e293b', t: '#facc15', g: '#ef4444', draw: (u) => drawDeffDread(u) },
    'ork-warbiker':            { label: 'Ork Warbiker / Squighog Rider',        heightMm: 52,  sprite: 'assets/sprites/ork-warbiker.png',             proj: 'dakka',       p: '#16a34a', s: '#7f1d1d', t: '#f59e0b', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'aeldari-jetfighter':      { label: 'Aeldari Crimson Hunter Jetfighter',    heightMm: 116, sprite: 'assets/sprites/aeldari-jetfighter.png',       proj: 'brightlance', p: '#dc2626', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'aeldari-grav-tank':       { label: 'Aeldari Fire Prism / Falcon Grav-Tank',heightMm: 92,  sprite: 'assets/sprites/aeldari-grav-tank.png',        proj: 'brightlance', p: '#15803d', s: '#f8fafc', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'aeldari-jetbike':         { label: 'Aeldari Windrider Jetbike',            heightMm: 54,  sprite: 'assets/sprites/aeldari-jetbike.png',          proj: 'brightlance', p: '#dc2626', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'tau-hammerhead':          { label: 'T\'au Hammerhead Gunship Hover Tank',  heightMm: 96,  sprite: 'assets/sprites/tau-hammerhead.png',           proj: 'lascannon',   p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-aircraft':            { label: 'T\'au Razorshark / Sun Shark Flyer',   heightMm: 118, sprite: 'assets/sprites/tau-aircraft.png',             proj: 'plasma',      p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },

    // Sheet 13: T'au Infantry, Necron Structures/Aircraft, Tyranids & Votann
    'tau-fire-warrior':        { label: 'T\'au Fire Warrior Infantry',          heightMm: 32,  sprite: 'assets/sprites/tau-fire-warrior.png',         proj: 'plasma',      p: '#d97706', s: '#334155', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'tau-kroot':               { label: 'T\'au Kroot Carnivore',                heightMm: 35,  sprite: 'assets/sprites/tau-kroot.png',                proj: 'bolter',      p: '#65a30d', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'necron-monolith':         { label: 'Necron Monolith Floating Pyramid',     heightMm: 165, sprite: 'assets/sprites/necron-monolith.png',          proj: 'gauss',       p: '#334155', s: '#0f172a', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'necron-scythe':           { label: 'Necron Doom Scythe Aircraft',          heightMm: 118, sprite: 'assets/sprites/necron-scythe.png',            proj: 'gauss',       p: '#475569', s: '#0f172a', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'necron-doomstalker':      { label: 'Necron Canoptek Doomstalker',          heightMm: 112, sprite: 'assets/sprites/necron-doomstalker.png',       proj: 'gauss',       p: '#64748b', s: '#1e293b', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'necron-lokhust':          { label: 'Necron Lokhust Heavy Destroyer',       heightMm: 60,  sprite: 'assets/sprites/necron-lokhust.png',           proj: 'gauss',       p: '#64748b', s: '#1e293b', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'tyr-harpy':               { label: 'Tyranid Harpy Bio-Flyer',              heightMm: 118, sprite: 'assets/sprites/tyr-harpy.png',                proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#ef4444', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-carnifex':            { label: 'Tyranid Carnifex',                     heightMm: 86,  sprite: 'assets/sprites/tyr-carnifex.png',             proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'votann-hekaton':          { label: 'Leagues of Votann Hekaton Fortress',   heightMm: 96,  sprite: 'assets/sprites/votann-hekaton.png',           proj: 'lascannon',   p: '#0f766e', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },

    // Sheet 14: Cavalry, GSC Goliath, Outriders, Specialists & Primarch
    'am-cavalry':              { label: 'Astra Militarum Rough Rider Cavalry',  heightMm: 56,  sprite: 'assets/sprites/am-cavalry.png',               proj: 'lascannon',   p: '#4d7c0f', s: '#78716c', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-goliath':             { label: 'Genestealer Cults Goliath Rockgrinder',heightMm: 88,  sprite: 'assets/sprites/gsc-goliath.png',              proj: 'dakka',       p: '#c2410c', s: '#334155', t: '#f59e0b', g: '#facc15', draw: (u) => drawTankChassis(u, {}) },
    'outlaw-bike':             { label: 'Atalan Jackal / Hernkyn Pioneer Bike', heightMm: 48,  sprite: 'assets/sprites/outlaw-bike.png',              proj: 'dakka',       p: '#78716c', s: '#334155', t: '#f59e0b', g: '#facc15', draw: (u) => drawLightInfantry(u, {}) },
    'tyr-genestealer':         { label: 'Tyranid Genestealer / Lictor',         heightMm: 38,  sprite: 'assets/sprites/tyr-genestealer.png',          proj: 'psychic',     p: '#6b21a8', s: '#38bdf8', t: '#c084fc', g: '#facc15', draw: (u) => drawTermagant(u) },
    'aeldari-banshee':         { label: 'Aeldari Howling Banshee',              heightMm: 35,  sprite: 'assets/sprites/aeldari-banshee.png',          proj: 'brightlance', p: '#f8fafc', s: '#dc2626', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'sm-drop-pod':             { label: 'Space Marine Orbital Drop Pod',        heightMm: 105, sprite: 'assets/sprites/sm-drop-pod.png',              proj: 'bolter',      p: '#2563eb', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'sm-guilliman':            { label: 'Roboute Guilliman (Primarch)',         heightMm: 78,  sprite: 'assets/sprites/sm-guilliman.png',             proj: 'bolter',      p: '#1d4ed8', s: '#eab308', t: '#fef08a', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f97316' }) },
    'am-ogryn':                { label: 'Astra Militarum Bullgryn (Slabshield & Maul)', heightMm: 50,  sprite: 'assets/sprites/am-ogryn.png',                 proj: 'dakka',       p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawOrkModel(u, {}) },
    'ork-gretchin':            { label: 'Ork Gretchin',                         heightMm: 25,  sprite: 'assets/sprites/ork-gretchin.png',             proj: 'dakka',       p: '#22c55e', s: '#713f12', t: '#a3e635', g: '#ef4444', draw: (u) => drawOrkModel(u, {}) },

    // Sheet 15: Distinct Dreadnoughts (Achillus, Galatus, Telemon, Brutalis, Death Company, Wulfen, Grey Knights) & Heroes
    'custodes-achillus':       { label: 'Contemptor-Achillus Dreadnought',      heightMm: 94,  sprite: 'assets/sprites/custodes-achillus.png',        proj: 'brightlance', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'custodes-galatus':        { label: 'Contemptor-Galatus Dreadnought',       heightMm: 94,  sprite: 'assets/sprites/custodes-galatus.png',         proj: 'flamer',      p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#f59e0b', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'custodes-telemon':        { label: 'Telemon Heavy Dreadnought',            heightMm: 108, sprite: 'assets/sprites/custodes-telemon.png',         proj: 'lascannon',   p: '#eab308', s: '#7f1d1d', t: '#fef08a', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, { ballistus: true }) },
    'sm-brutalis-dread':       { label: 'Space Marines Brutalis Dreadnought',   heightMm: 94,  sprite: 'assets/sprites/sm-brutalis-dread.png',        proj: 'melta',       p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'ba-dc-dread':             { label: 'Blood Angels Death Company Dreadnought',heightMm: 94, sprite: 'assets/sprites/ba-dc-dread.png',              proj: 'melta',       p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'sw-wulfen-dread':         { label: 'Space Wolves Wulfen Dreadnought',      heightMm: 92,  sprite: 'assets/sprites/sw-wulfen-dread.png',          proj: 'plasma',      p: '#64748b', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'gk-venerable-dread':      { label: 'Grey Knights Venerable Dreadnought',   heightMm: 88,  sprite: 'assets/sprites/gk-venerable-dread.png',       proj: 'lascannon',   p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, { ballistus: true }) },
    'tyr-winged-prime':        { label: 'Winged Tyranid Prime',                 heightMm: 62,  sprite: 'assets/sprites/tyr-winged-prime.png',         proj: 'psychic',     p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'custodes-trajann':        { label: 'Trajann Valoris / Custodes Captain',   heightMm: 48,  sprite: 'assets/sprites/custodes-trajann.png',         proj: 'bolter',      p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },

    // Sheet 16: Dedicated Iconic 11th Edition Leaders & Support Characters
    'sm-captain':              { label: 'Space Marine Captain',                 heightMm: 45,  sprite: 'assets/sprites/sm-captain.png',               proj: 'plasma',      p: '#1d4ed8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-apothecary':           { label: 'Space Marine Apothecary (Support)',    heightMm: 44,  sprite: 'assets/sprites/sm-apothecary.png',            proj: 'bolter',      p: '#f1f5f9', s: '#dc2626', t: '#94a3b8', g: '#34d399', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#34d399' }) },
    'sm-chaplain':             { label: 'Space Marine Chaplain',                heightMm: 44,  sprite: 'assets/sprites/sm-chaplain.png',              proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'sm-librarian':            { label: 'Space Marine Librarian (Psyker)',      heightMm: 44,  sprite: 'assets/sprites/sm-librarian.png',             proj: 'psychic',     p: '#1e3a8a', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'sm-lieutenant':           { label: 'Space Marine Lieutenant (Support)',    heightMm: 43,  sprite: 'assets/sprites/sm-lieutenant.png',            proj: 'bolter',      p: '#2563eb', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ork-painboy':             { label: 'Ork Painboy / Mad Dok (Support)',      heightMm: 42,  sprite: 'assets/sprites/ork-painboy.png',              proj: 'dakka',       p: '#16a34a', s: '#f1f5f9', t: '#dc2626', g: '#22c55e', draw: (u) => drawOrkModel(u, {}) },
    'ork-weirdboy':            { label: 'Ork Weirdboy Psyker (Support)',        heightMm: 44,  sprite: 'assets/sprites/ork-weirdboy.png',             proj: 'psychic',     p: '#15803d', s: '#713f12', t: '#a3e635', g: '#4ade80', draw: (u) => drawOrkModel(u, {}) },
    'necron-cryptek':          { label: 'Necron Cryptek (Support)',             heightMm: 48,  sprite: 'assets/sprites/necron-cryptek.png',           proj: 'gauss',       p: '#64748b', s: '#78350f', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'as-hospitaller':          { label: 'Adepta Sororitas Hospitaller (Support)',heightMm: 38, sprite: 'assets/sprites/as-hospitaller.png',           proj: 'bolter',      p: '#f1f5f9', s: '#991b1b', t: '#eab308', g: '#fbbf24', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 17: Imperium Specialists, Sisters of Silence, Blade Champion, Seraphim, Commissar, Artillery & Tech-Priest
    'sm-techmarine':           { label: 'Space Marine Techmarine',              heightMm: 44,  sprite: 'assets/sprites/sm-techmarine.png',            proj: 'bolter',      p: '#dc2626', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-scout':                { label: 'Space Marine Scout / Phobos',          heightMm: 36,  sprite: 'assets/sprites/sm-scout.png',                 proj: 'bolter',      p: '#475569', s: '#1e293b', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-aggressor':            { label: 'Space Marine Gravis Aggressor',        heightMm: 48,  sprite: 'assets/sprites/sm-aggressor.png',             proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'melta', glowHex: '#f59e0b', heavy: true }) },
    'custodes-sister-silence': { label: 'Custodes Sister of Silence',           heightMm: 36,  sprite: 'assets/sprites/custodes-sister-silence.png',  proj: 'bolter',      p: '#b45309', s: '#991b1b', t: '#fde68a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'custodes-blade-champion': { label: 'Custodes Blade Champion',              heightMm: 45,  sprite: 'assets/sprites/custodes-blade-champion.png',  proj: 'brightlance', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'as-seraphim':             { label: 'Adepta Sororitas Seraphim / Celestine',heightMm: 48,  sprite: 'assets/sprites/as-seraphim.png',              proj: 'flamer',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'am-commissar':            { label: 'Astra Militarum Commissar / Officer',  heightMm: 36,  sprite: 'assets/sprites/am-commissar.png',             proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'am-artillery':            { label: 'Astra Militarum Basilisk Artillery',   heightMm: 66,  sprite: 'assets/sprites/am-artillery.png',             proj: 'artillery',   p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'admech-tech-priest':      { label: 'Adeptus Mechanicus Tech-Priest',       heightMm: 46,  sprite: 'assets/sprites/admech-tech-priest.png',       proj: 'plasma',      p: '#b91c1c', s: '#334155', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 18: Chaos Helbrute, Terminators, Raptors, Cultists, Death Guard Blightlords/Drone, TS Sorcerer, WE Eightbound & GK Strike
    'csm-helbrute':            { label: 'Chaos Helbrute Dreadnought',           heightMm: 84,  sprite: 'assets/sprites/csm-helbrute.png',             proj: 'artillery',   p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'csm-terminator':          { label: 'Chaos Terminator / Chaos Lord',        heightMm: 48,  sprite: 'assets/sprites/csm-terminator.png',           proj: 'bolter',      p: '#18181b', s: '#b45309', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8', heavy: true }) },
    'csm-raptor':              { label: 'Chaos Raptor / Warp Talon',            heightMm: 46,  sprite: 'assets/sprites/csm-raptor.png',               proj: 'plasma',      p: '#18181b', s: '#b45309', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'csm-cultist':             { label: 'Chaos Cultist Fanatic',                heightMm: 31,  sprite: 'assets/sprites/csm-cultist.png',              proj: 'dakka',       p: '#7f1d1d', s: '#334155', t: '#a8a29e', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'dg-blightlord':           { label: 'Death Guard Blightlord / Deathshroud', heightMm: 48,  sprite: 'assets/sprites/dg-blightlord.png',            proj: 'plague',      p: '#4d7c0f', s: '#713f12', t: '#a3e635', g: '#84cc16', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#84cc16', heavy: true }) },
    'dg-bloat-drone':          { label: 'Death Guard Foetid Bloat-Drone',       heightMm: 78,  sprite: 'assets/sprites/dg-bloat-drone.png',           proj: 'plague',      p: '#4d7c0f', s: '#78350f', t: '#a3e635', g: '#84cc16', draw: (u) => drawTankChassis(u, {}) },
    'ts-sorcerer':             { label: 'Thousand Sons Exalted Sorcerer',       heightMm: 52,  sprite: 'assets/sprites/ts-sorcerer.png',              proj: 'psychic',     p: '#1d4ed8', s: '#eab308', t: '#38bdf8', g: '#2dd4bf', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#2dd4bf' }) },
    'we-eightbound':           { label: 'World Eaters Eightbound',              heightMm: 50,  sprite: 'assets/sprites/we-eightbound.png',            proj: 'bolter',      p: '#b91c1c', s: '#b45309', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#ef4444', heavy: true }) },
    'gk-strike-marine':        { label: 'Grey Knights Strike Marine',           heightMm: 40,  sprite: 'assets/sprites/gk-strike-marine.png',         proj: 'psychic',     p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },

    // Sheet 19: Xenos Icons (Necron Overlord/Wraith, Aeldari Farseer/Autarch/Harlequin, Tyranid Lictor/Zoanthrope, Ork Trukk, T'au Commander)
    'necron-overlord':         { label: 'Necron Overlord / Imotekh',            heightMm: 48,  sprite: 'assets/sprites/necron-overlord.png',          proj: 'gauss',       p: '#ca8a04', s: '#334155', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'necron-wraith':           { label: 'Necron Canoptek Wraith',               heightMm: 54,  sprite: 'assets/sprites/necron-wraith.png',            proj: 'gauss',       p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'aeldari-farseer':         { label: 'Aeldari Farseer / Eldrad / Warlock',   heightMm: 40,  sprite: 'assets/sprites/aeldari-farseer.png',          proj: 'psychic',     p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'aeldari-autarch':         { label: 'Aeldari Autarch / Swooping Hawk',      heightMm: 46,  sprite: 'assets/sprites/aeldari-autarch.png',          proj: 'brightlance', p: '#dc2626', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'aeldari-harlequin':       { label: 'Aeldari Harlequin Troupe',             heightMm: 36,  sprite: 'assets/sprites/aeldari-harlequin.png',        proj: 'brightlance', p: '#0d9488', s: '#db2777', t: '#facc15', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'tyr-lictor':              { label: 'Tyranid Lictor / Deathleaper',         heightMm: 58,  sprite: 'assets/sprites/tyr-lictor.png',               proj: 'psychic',     p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-zoanthrope':          { label: 'Tyranid Zoanthrope / Neurotyrant',     heightMm: 56,  sprite: 'assets/sprites/tyr-zoanthrope.png',           proj: 'psychic',     p: '#6b21a8', s: '#22c55e', t: '#e2d9f3', g: '#4ade80', draw: (u) => drawTyranidMonster(u, {}) },
    'ork-trukk':               { label: 'Ork Trukk / Ramshackle Buggy',         heightMm: 74,  sprite: 'assets/sprites/ork-trukk.png',                proj: 'dakka',       p: '#dc2626', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'tau-commander':           { label: 'T\'au Coldstar / Enforcer Commander',  heightMm: 68,  sprite: 'assets/sprites/tau-commander.png',            proj: 'plasma',      p: '#f8fafc', s: '#dc2626', t: '#334155', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 20: Distinct Leman Russ Turret Variants (6) & Baneblade Super-Heavy Variants (3)
    'am-lr-demolisher':        { label: 'Leman Russ Demolisher (Siege Cannon)', heightMm: 86,  sprite: 'assets/sprites/am-lr-demolisher.png',         proj: 'artillery',   p: '#4d7c0f', s: '#71717a', t: '#d97706', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-lr-executioner':       { label: 'Leman Russ Executioner (Plasma)',      heightMm: 86,  sprite: 'assets/sprites/am-lr-executioner.png',        proj: 'plasma',      p: '#4d7c0f', s: '#0284c7', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'am-lr-punisher':          { label: 'Leman Russ Punisher (Gatling)',        heightMm: 86,  sprite: 'assets/sprites/am-lr-punisher.png',           proj: 'dakka',       p: '#4d7c0f', s: '#475569', t: '#f59e0b', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-lr-vanquisher':        { label: 'Leman Russ Vanquisher (Anti-Tank)',    heightMm: 86,  sprite: 'assets/sprites/am-lr-vanquisher.png',         proj: 'lascannon',   p: '#4d7c0f', s: '#475569', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-lr-exterminator':      { label: 'Leman Russ Exterminator (Twin AC)',    heightMm: 86,  sprite: 'assets/sprites/am-lr-exterminator.png',       proj: 'dakka',       p: '#4d7c0f', s: '#475569', t: '#a3e635', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-lr-eradicator':        { label: 'Leman Russ Eradicator (Nova Cannon)',  heightMm: 86,  sprite: 'assets/sprites/am-lr-eradicator.png',         proj: 'artillery',   p: '#4d7c0f', s: '#52525b', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-baneblade':            { label: 'Baneblade Super-Heavy Tank',           heightMm: 128, sprite: 'assets/sprites/am-baneblade.png',             proj: 'artillery',   p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-shadowsword':          { label: 'Shadowsword (Volcano Cannon)',         heightMm: 126, sprite: 'assets/sprites/am-shadowsword.png',           proj: 'lascannon',   p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-stormlord':            { label: 'Stormlord (Vulcan Mega-Bolter)',       heightMm: 126, sprite: 'assets/sprites/am-stormlord.png',             proj: 'dakka',       p: '#4d7c0f', s: '#a16207', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },

    // Sheet 21: Astra Militarum Vehicles, Regiments & Lord Solar Leontus
    'am-chimera':              { label: 'Astra Militarum Chimera APC',          heightMm: 78,  sprite: 'assets/sprites/am-chimera.png',               proj: 'bolter',      p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'am-hellhound':            { label: 'Astra Militarum Hellhound Flame Tank', heightMm: 78,  sprite: 'assets/sprites/am-hellhound.png',             proj: 'flamer',      p: '#4d7c0f', s: '#b91c1c', t: '#f97316', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-manticore':            { label: 'Astra Militarum Manticore Rockets',    heightMm: 86,  sprite: 'assets/sprites/am-manticore.png',             proj: 'artillery',   p: '#4d7c0f', s: '#dc2626', t: '#f8fafc', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-deathstrike':          { label: 'Astra Militarum Deathstrike ICBM',     heightMm: 90,  sprite: 'assets/sprites/am-deathstrike.png',           proj: 'artillery',   p: '#4d7c0f', s: '#e2e8f0', t: '#dc2626', g: '#ef4444', draw: (u) => drawTankChassis(u, {}) },
    'am-hydra':                { label: 'Astra Militarum Hydra AA Flak Tank',   heightMm: 84,  sprite: 'assets/sprites/am-hydra.png',                 proj: 'dakka',       p: '#4d7c0f', s: '#475569', t: '#a3e635', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-taurox':               { label: 'Astra Militarum Taurox Quad-Track',    heightMm: 78,  sprite: 'assets/sprites/am-taurox.png',                proj: 'dakka',       p: '#4d7c0f', s: '#334155', t: '#a3e635', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-lord-solar':           { label: 'Lord Solar Leontus (Cyber-Steed)',     heightMm: 76,  sprite: 'assets/sprites/am-lord-solar.png',            proj: 'brightlance', p: '#eab308', s: '#f8fafc', t: '#dc2626', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'am-krieg':                { label: 'Death Korps of Krieg Guardsman',       heightMm: 32,  sprite: 'assets/sprites/am-krieg.png',                 proj: 'bolter',      p: '#334155', s: '#1e293b', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'am-catachan':             { label: 'Catachan Jungle Fighter',              heightMm: 32,  sprite: 'assets/sprites/am-catachan.png',              proj: 'bolter',      p: '#3f6212', s: '#dc2626', t: '#a3e635', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 22: Space Marine Distinct Armored Vehicles & Weapon Variants
    'sm-gladiator-reaper':     { label: 'Gladiator Reaper (Twin Gatling)',      heightMm: 92,  sprite: 'assets/sprites/sm-gladiator-reaper.png',      proj: 'dakka',       p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f59e0b', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-gladiator-valiant':    { label: 'Gladiator Valiant (Las-Talon/Melta)',  heightMm: 92,  sprite: 'assets/sprites/sm-gladiator-valiant.png',     proj: 'melta',       p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-impulsor':             { label: 'Space Marine Impulsor Hover APC',      heightMm: 86,  sprite: 'assets/sprites/sm-impulsor.png',              proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-storm-speeder':        { label: 'Space Marine Storm Speeder',           heightMm: 78,  sprite: 'assets/sprites/sm-storm-speeder.png',         proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-lr-crusader':          { label: 'Land Raider Crusader (Bolters)',       heightMm: 102, sprite: 'assets/sprites/sm-lr-crusader.png',           proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sm-lr-redeemer':          { label: 'Land Raider Redeemer (Flamestorm)',    heightMm: 102, sprite: 'assets/sprites/sm-lr-redeemer.png',           proj: 'flamer',      p: '#2563eb', s: '#1e3a8a', t: '#f97316', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sm-repulsor-exec':        { label: 'Repulsor Executioner (Laser)',         heightMm: 100, sprite: 'assets/sprites/sm-repulsor-exec.png',         proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-vindicator':           { label: 'Space Marine Vindicator Siege Tank',   heightMm: 88,  sprite: 'assets/sprites/sm-vindicator.png',            proj: 'artillery',   p: '#2563eb', s: '#eab308', t: '#18181b', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'sm-whirlwind':            { label: 'Space Marine Whirlwind Artillery',     heightMm: 90,  sprite: 'assets/sprites/sm-whirlwind.png',             proj: 'artillery',   p: '#2563eb', s: '#dc2626', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },

    // Weapon-Accurate Kitbashed Variants & Lore Chapter Liveries (31)
    'am-hellhammer':           { label: 'Hellhammer Super-Heavy Siege Tank',    heightMm: 128, sprite: 'assets/sprites/am-hellhammer.png',            proj: 'artillery',   p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-stormsword':           { label: 'Stormsword (Siege Cannon)',            heightMm: 126, sprite: 'assets/sprites/am-stormsword.png',            proj: 'artillery',   p: '#3f6212', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-banesword':            { label: 'Banesword (Quake Cannon)',             heightMm: 126, sprite: 'assets/sprites/am-banesword.png',             proj: 'artillery',   p: '#a16207', s: '#57534e', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-doomhammer':           { label: 'Doomhammer (Magma Cannon)',            heightMm: 126, sprite: 'assets/sprites/am-doomhammer.png',            proj: 'melta',       p: '#4d7c0f', s: '#c2410c', t: '#f97316', g: '#fb923c', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-banehammer':           { label: 'Banehammer (Tremor Cannon)',           heightMm: 126, sprite: 'assets/sprites/am-banehammer.png',            proj: 'artillery',   p: '#365314', s: '#4d7c0f', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-lr-commander':         { label: 'Leman Russ Tank Commander',            heightMm: 90,  sprite: 'assets/sprites/am-lr-commander.png',          proj: 'artillery',   p: '#4d7c0f', s: '#b91c1c', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-wyvern':               { label: 'Astra Militarum Wyvern Quad Mortar',   heightMm: 84,  sprite: 'assets/sprites/am-wyvern.png',                proj: 'artillery',   p: '#4d7c0f', s: '#475569', t: '#a3e635', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'sm-rhino':                { label: 'Space Marine Rhino APC',               heightMm: 80,  sprite: 'assets/sprites/sm-rhino.png',                 proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'sm-predator':             { label: 'Space Marine Predator Battle Tank',    heightMm: 88,  sprite: 'assets/sprites/sm-predator.png',              proj: 'lascannon',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'sm-repulsor':             { label: 'Space Marine Repulsor Transport Tank', heightMm: 98,  sprite: 'assets/sprites/sm-repulsor.png',              proj: 'dakka',       p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ba-tank':                 { label: 'Blood Angels Baal / Crimson Tank',     heightMm: 92,  sprite: 'assets/sprites/ba-tank.png',                  proj: 'flamer',      p: '#dc2626', s: '#7f1d1d', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'da-tank':                 { label: 'Dark Angels Caliban Green Tank',       heightMm: 98,  sprite: 'assets/sprites/da-tank.png',                  proj: 'plasma',      p: '#15803d', s: '#14532d', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sw-tank':                 { label: 'Space Wolves Fenrisian Battle Tank',   heightMm: 92,  sprite: 'assets/sprites/sw-tank.png',                  proj: 'lascannon',   p: '#64748b', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'bt-tank':                 { label: 'Black Templars Crusader Land Raider',  heightMm: 102, sprite: 'assets/sprites/bt-tank.png',                  proj: 'melta',       p: '#18181b', s: '#f8fafc', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'ba-marine':               { label: 'Blood Angels Crimson Marine',          heightMm: 40,  sprite: 'assets/sprites/ba-marine.png',                proj: 'bolter',      p: '#dc2626', s: '#7f1d1d', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'da-marine':               { label: 'Dark Angels Greenwing Marine',         heightMm: 40,  sprite: 'assets/sprites/da-marine.png',                proj: 'plasma',      p: '#15803d', s: '#14532d', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sw-marine':               { label: 'Space Wolves Blood Claw / Grey Hunter',heightMm: 40,  sprite: 'assets/sprites/sw-marine.png',                proj: 'bolter',      p: '#64748b', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'bt-crusader':             { label: 'Black Templars Primaris Crusader',     heightMm: 42,  sprite: 'assets/sprites/bt-crusader.png',              proj: 'bolter',      p: '#18181b', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'dw-veteran':              { label: 'Deathwatch Kill Team Veteran',         heightMm: 42,  sprite: 'assets/sprites/dw-veteran.png',               proj: 'bolter',      p: '#18181b', s: '#cbd5e1', t: '#dc2626', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#ef4444' }) },
    'ik-canis-rex':            { label: 'Canis Rex (Freeblade Las-Impulsor)',   heightMm: 175, sprite: 'assets/sprites/ik-canis-rex.png',             proj: 'plasma',      p: '#f8fafc', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-castellan':            { label: 'Knight Castellan (Dominus Artillery)', heightMm: 185, sprite: 'assets/sprites/ik-castellan.png',             proj: 'plasma',      p: '#1d4ed8', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-valiant':              { label: 'Knight Valiant (Harpoon & Flamer)',    heightMm: 185, sprite: 'assets/sprites/ik-valiant.png',               proj: 'flamer',      p: '#b91c1c', s: '#7f1d1d', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ik-helverin':             { label: 'Armiger Helverin (Twin Autocannons)',  heightMm: 112, sprite: 'assets/sprites/ik-helverin.png',              proj: 'dakka',       p: '#ca8a04', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'ck-karnivore':            { label: 'War Dog Karnivore (Melee Hunter)',     heightMm: 112, sprite: 'assets/sprites/ck-karnivore.png',             proj: 'flamer',      p: '#991b1b', s: '#18181b', t: '#d97706', g: '#ef4444', draw: (u) => drawArmigerWalker(u, { glowHex: '#ef4444' }) },
    'ck-abominant':            { label: 'Knight Abominant (Electroscourge)',    heightMm: 175, sprite: 'assets/sprites/ck-abominant.png',             proj: 'psychic',     p: '#6b21a8', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ck-rampager':             { label: 'Knight Rampager (Khorne Melee)',       heightMm: 175, sprite: 'assets/sprites/ck-rampager.png',              proj: 'flamer',      p: '#991b1b', s: '#18181b', t: '#d97706', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'tau-devilfish':           { label: 'T\'au Devilfish Troop Transport',      heightMm: 88,  sprite: 'assets/sprites/tau-devilfish.png',            proj: 'plasma',      p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-sky-ray':             { label: 'T\'au Sky Ray Missile Gunship',        heightMm: 94,  sprite: 'assets/sprites/tau-sky-ray.png',              proj: 'artillery',   p: '#d97706', s: '#dc2626', t: '#334155', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-farsight':            { label: 'Commander Farsight (Dawn Blade)',      heightMm: 72,  sprite: 'assets/sprites/tau-farsight.png',             proj: 'plasma',      p: '#b91c1c', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tau-crisis-sunforge':     { label: 'Crisis Sunforge (Fusion & Shield)',    heightMm: 64,  sprite: 'assets/sprites/tau-crisis-sunforge.png',      proj: 'melta',       p: '#d97706', s: '#991b1b', t: '#38bdf8', g: '#f97316', draw: (u) => drawTauMecha(u, {}) },
    'tau-crisis-fireknife':    { label: 'Crisis Fireknife (Plasma & Missiles)', heightMm: 64,  sprite: 'assets/sprites/tau-crisis-fireknife.png',     proj: 'plasma',      p: '#475569', s: '#dc2626', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },

    // Sheet 23: Iconic Space Marine & Grey Knight Heroes (9)
    'sm-calgar':               { label: 'Marneus Calgar (Gauntlets of Ultramar)', heightMm: 50, sprite: 'assets/sprites/sm-calgar.png',              proj: 'bolter',      p: '#1d4ed8', s: '#eab308', t: '#fef08a', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8', heavy: true }) },
    'da-azrael':               { label: 'Azrael (Supreme Grand Master)',          heightMm: 46, sprite: 'assets/sprites/da-azrael.png',              proj: 'plasma',      p: '#15803d', s: '#f5f5f4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'ba-dante':                { label: 'Commander Dante (Axe Mortalis)',         heightMm: 48, sprite: 'assets/sprites/ba-dante.png',               proj: 'melta',       p: '#d97706', s: '#dc2626', t: '#fef08a', g: '#f97316', draw: (u) => drawCustodian(u) },
    'bt-helbrecht':            { label: 'High Marshal Helbrecht',                 heightMm: 48, sprite: 'assets/sprites/bt-helbrecht.png',           proj: 'melta',       p: '#18181b', s: '#dc2626', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f97316' }) },
    'sw-logan-grimnar':        { label: 'Logan Grimnar (Great Wolf)',             heightMm: 50, sprite: 'assets/sprites/sw-logan-grimnar.png',       proj: 'bolter',      p: '#64748b', s: '#78716c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { helm: '#94a3b8', glowHex: '#38bdf8' }) },
    'da-lion':                 { label: 'Lion El\'Jonson (Primarch)',             heightMm: 78, sprite: 'assets/sprites/da-lion.png',                proj: 'bolter',      p: '#14532d', s: '#f5f5f4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'gk-draigo':               { label: 'Kaldor Draigo (Supreme Grand Master)',   heightMm: 50, sprite: 'assets/sprites/gk-draigo.png',              proj: 'psychic',     p: '#94a3b8', s: '#1d4ed8', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'gk-crowe':                { label: 'Castellan Crowe (Black Blade)',          heightMm: 44, sprite: 'assets/sprites/gk-crowe.png',               proj: 'psychic',     p: '#cbd5e1', s: '#f8fafc', t: '#dc2626', g: '#a855f7', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#a855f7' }) },
    'ba-mephiston':            { label: 'Mephiston (Lord of Death)',              heightMm: 46, sprite: 'assets/sprites/ba-mephiston.png',           proj: 'psychic',     p: '#dc2626', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },

    // Sheet 24: Aeldari Aspect Warriors & Distinct Grav-Tanks (9)
    'ael-fire-dragon':         { label: 'Aeldari Fire Dragon (Fusion Gun)',       heightMm: 35, sprite: 'assets/sprites/ael-fire-dragon.png',        proj: 'melta',       p: '#ea580c', s: '#facc15', t: '#fef08a', g: '#f97316', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-dark-reaper':         { label: 'Aeldari Dark Reaper (Reaper Launcher)',  heightMm: 36, sprite: 'assets/sprites/ael-dark-reaper.png',        proj: 'artillery',   p: '#18181b', s: '#e7e5e4', t: '#64748b', g: '#f97316', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-striking-scorpion':   { label: 'Aeldari Striking Scorpion',              heightMm: 35, sprite: 'assets/sprites/ael-striking-scorpion.png',  proj: 'brightlance', p: '#15803d', s: '#facc15', t: '#22c55e', g: '#4ade80', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'ael-warp-spider':         { label: 'Aeldari Warp Spider (Death Spinners)',   heightMm: 36, sprite: 'assets/sprites/ael-warp-spider.png',        proj: 'brightlance', p: '#dc2626', s: '#18181b', t: '#f8fafc', g: '#f97316', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-swooping-hawk':       { label: 'Aeldari Swooping Hawk (Winged)',         heightMm: 46, sprite: 'assets/sprites/ael-swooping-hawk.png',      proj: 'brightlance', p: '#38bdf8', s: '#f8fafc', t: '#0284c7', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-dire-avenger':        { label: 'Aeldari Dire Avenger',                   heightMm: 36, sprite: 'assets/sprites/ael-dire-avenger.png',       proj: 'brightlance', p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-ranger':              { label: 'Aeldari Ranger Sniper',                  heightMm: 34, sprite: 'assets/sprites/ael-ranger.png',             proj: 'brightlance', p: '#3f6212', s: '#78350f', t: '#a3e635', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-fire-prism':          { label: 'Aeldari Fire Prism (Prism Cannon)',      heightMm: 94, sprite: 'assets/sprites/ael-fire-prism.png',         proj: 'brightlance', p: '#dc2626', s: '#f8fafc', t: '#38bdf8', g: '#2dd4bf', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-wave-serpent':        { label: 'Aeldari Wave Serpent Hover Transport',   heightMm: 92, sprite: 'assets/sprites/ael-wave-serpent.png',       proj: 'brightlance', p: '#2563eb', s: '#f8fafc', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },

    // Sheet 25: Adepta Sororitas & Imperial Agents Specialists (9)
    'as-morvenn-vahl':         { label: 'Morvenn Vahl (Abbess Sanctorum)',        heightMm: 78, sprite: 'assets/sprites/as-morvenn-vahl.png',        proj: 'bolter',      p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#f59e0b', draw: (u) => drawCustodian(u) },
    'as-celestine':            { label: 'Saint Celestine (Living Saint)',         heightMm: 56, sprite: 'assets/sprites/as-celestine.png',           proj: 'flamer',      p: '#eab308', s: '#f8fafc', t: '#fef08a', g: '#f97316', draw: (u) => drawCustodian(u) },
    'as-repentia':             { label: 'Adepta Sororitas Sister Repentia',       heightMm: 34, sprite: 'assets/sprites/as-repentia.png',            proj: 'bolter',      p: '#991b1b', s: '#e7e5e4', t: '#eab308', g: '#ef4444', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'as-arco-flagellant':      { label: 'Adepta Sororitas Arco-Flagellant',       heightMm: 34, sprite: 'assets/sprites/as-arco-flagellant.png',     proj: 'bolter',      p: '#78716c', s: '#334155', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'as-penitent-engine':      { label: 'Adepta Sororitas Penitent Engine',       heightMm: 78, sprite: 'assets/sprites/as-penitent-engine.png',     proj: 'flamer',      p: '#57534e', s: '#b45309', t: '#eab308', g: '#f97316', draw: (u) => drawArmigerWalker(u, { glowHex: '#f97316' }) },
    'as-exorcist':             { label: 'Adepta Sororitas Exorcist Organ Tank',   heightMm: 96, sprite: 'assets/sprites/as-exorcist.png',            proj: 'artillery',   p: '#18181b', s: '#9f1239', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'as-immolator':            { label: 'Adepta Sororitas Immolator Flame Tank',  heightMm: 92, sprite: 'assets/sprites/as-immolator.png',           proj: 'flamer',      p: '#18181b', s: '#9f1239', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ia-navy-breacher':        { label: 'Imperial Navy Breacher (Boarding)',      heightMm: 34, sprite: 'assets/sprites/ia-navy-breacher.png',       proj: 'bolter',      p: '#334155', s: '#1e293b', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'ia-arbites':              { label: 'Adeptus Arbites Exaction Squad',         heightMm: 34, sprite: 'assets/sprites/ia-arbites.png',             proj: 'bolter',      p: '#18181b', s: '#eab308', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 26: Genestealer Cults & Leagues of Votann Roster (9)
    'gsc-patriarch':           { label: 'Genestealer Cults Patriarch',            heightMm: 62, sprite: 'assets/sprites/gsc-patriarch.png',          proj: 'psychic',     p: '#6b21a8', s: '#3b0764', t: '#c084fc', g: '#e879f9', draw: (u) => drawTyranidMonster(u, {}) },
    'gsc-neophyte':            { label: 'Genestealer Cults Neophyte Hybrid',      heightMm: 32, sprite: 'assets/sprites/gsc-neophyte.png',           proj: 'dakka',       p: '#ea580c', s: '#334155', t: '#94a3b8', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-acolyte':             { label: 'Genestealer Cults Acolyte Hybrid',       heightMm: 34, sprite: 'assets/sprites/gsc-acolyte.png',            proj: 'dakka',       p: '#7e22ce', s: '#57534e', t: '#94a3b8', g: '#facc15', draw: (u) => drawAberrant(u) },
    'gsc-atalan-jackal':       { label: 'Genestealer Cults Atalan Jackal Bike',   heightMm: 48, sprite: 'assets/sprites/gsc-atalan-jackal.png',      proj: 'dakka',       p: '#a16207', s: '#334155', t: '#f59e0b', g: '#facc15', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-ridgerunner':         { label: 'Genestealer Cults Achilles Ridgerunner', heightMm: 72, sprite: 'assets/sprites/gsc-ridgerunner.png',        proj: 'lascannon',   p: '#78716c', s: '#ea580c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'lov-hearthkyn':           { label: 'Leagues of Votann Hearthkyn Warrior',    heightMm: 32, sprite: 'assets/sprites/lov-hearthkyn.png',          proj: 'plasma',      p: '#0f766e', s: '#1e293b', t: '#f59e0b', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'lov-thunderkyn':          { label: 'Leagues of Votann Brôkhyr Thunderkyn',   heightMm: 46, sprite: 'assets/sprites/lov-thunderkyn.png',         proj: 'plasma',      p: '#eab308', s: '#0f766e', t: '#334155', g: '#f97316', draw: (u) => drawTerminatorChassis(u, { helm: '#0f766e', glowHex: '#f97316' }) },
    'lov-beserk':              { label: 'Leagues of Votann Cthonian Beserk',      heightMm: 34, sprite: 'assets/sprites/lov-beserk.png',             proj: 'plasma',      p: '#475569', s: '#ea580c', t: '#94a3b8', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'lov-pioneer':             { label: 'Leagues of Votann Hernkyn Pioneer',      heightMm: 50, sprite: 'assets/sprites/lov-pioneer.png',            proj: 'dakka',       p: '#78350f', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 27: Chaos Champions, Daemon Engines & Distinct Chaos Tanks (9)
    'csm-vashtorr':            { label: 'Vashtorr the Arkifane',                  heightMm: 120, sprite: 'assets/sprites/csm-vashtorr.png',          proj: 'flamer',      p: '#57534e', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#f97316' }) },
    'csm-maulerfiend':         { label: 'Chaos Maulerfiend Daemon Engine',        heightMm: 94,  sprite: 'assets/sprites/csm-maulerfiend.png',       proj: 'flamer',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'csm-predator':            { label: 'Chaos Predator Battle Tank',             heightMm: 88,  sprite: 'assets/sprites/csm-predator.png',          proj: 'lascannon',   p: '#18181b', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawTankChassis(u, {}) },
    'csm-vindicator':          { label: 'Chaos Vindicator Siege Tank',            heightMm: 88,  sprite: 'assets/sprites/csm-vindicator.png',        proj: 'artillery',   p: '#18181b', s: '#57534e', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'csm-land-raider':         { label: 'Chaos Land Raider Assault Tank',         heightMm: 102, sprite: 'assets/sprites/csm-land-raider.png',       proj: 'lascannon',   p: '#18181b', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'csm-chaos-lord':          { label: 'Chaos Lord (Daemon Hammer)',             heightMm: 46,  sprite: 'assets/sprites/csm-chaos-lord.png',        proj: 'plasma',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'shield-sword', glowHex: '#f97316' }) },
    'csm-chaos-spawn':         { label: 'Chaos Spawn',                            heightMm: 52,  sprite: 'assets/sprites/csm-chaos-spawn.png',       proj: 'psychic',     p: '#9d174d', s: '#581c87', t: '#f472b6', g: '#f43f5e', draw: (u) => drawAberrant(u) },
    'csm-fabius-bile':         { label: 'Fabius Bile (Chirurgeon)',               heightMm: 46,  sprite: 'assets/sprites/csm-fabius-bile.png',       proj: 'psychic',     p: '#a8a29e', s: '#18181b', t: '#eab308', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#22c55e' }) },
    'csm-lord-of-skulls':      { label: 'Khorne Lord of Skulls (Titanic)',        heightMm: 165, sprite: 'assets/sprites/csm-lord-of-skulls.png',    proj: 'artillery',   p: '#b91c1c', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawForgefiend(u) },

    // Sheet 28: Drukhari, AdMech, Be'lakor, Nurglings & Norn Emissary (9)
    'dru-kabalite':            { label: 'Drukhari Kabalite Warrior',              heightMm: 34,  sprite: 'assets/sprites/dru-kabalite.png',          proj: 'brightlance', p: '#064e3b', s: '#0f172a', t: '#10b981', g: '#34d399', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-wych':                { label: 'Drukhari Wych Gladiator',                heightMm: 34,  sprite: 'assets/sprites/dru-wych.png',              proj: 'brightlance', p: '#581c87', s: '#dc2626', t: '#c084fc', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-scourge':             { label: 'Drukhari Scourge (Dark Lance)',          heightMm: 46,  sprite: 'assets/sprites/dru-scourge.png',           proj: 'brightlance', p: '#134e4a', s: '#1e293b', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'admech-sicarian':         { label: 'AdMech Sicarian Ruststalker',            heightMm: 44,  sprite: 'assets/sprites/admech-sicarian.png',       proj: 'plasma',      p: '#b91c1c', s: '#334155', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'admech-ironstrider':      { label: 'AdMech Ironstrider Ballistarius',        heightMm: 84,  sprite: 'assets/sprites/admech-ironstrider.png',    proj: 'dakka',       p: '#b91c1c', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawArmigerWalker(u, { glowHex: '#f59e0b' }) },
    'admech-kastelan':         { label: 'AdMech Kastelan Robot',                  heightMm: 64,  sprite: 'assets/sprites/admech-kastelan.png',       proj: 'plasma',      p: '#b91c1c', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawKataphron(u) },
    'daemon-belakor':          { label: 'Be\'lakor, the Dark Master',             heightMm: 148, sprite: 'assets/sprites/daemon-belakor.png',        proj: 'psychic',     p: '#18181b', s: '#334155', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#94a3b8' }) },
    'daemon-nurglings':        { label: 'Nurgle Nurglings Swarm',                 heightMm: 28,  sprite: 'assets/sprites/daemon-nurglings.png',      proj: 'plague',      p: '#65a30d', s: '#365314', t: '#a3e635', g: '#a3e635', draw: (u) => drawOrkModel(u, {}) },
    'tyr-norn-emissary':       { label: 'Tyranid Norn Emissary',                  heightMm: 124, sprite: 'assets/sprites/tyr-norn-emissary.png',     proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },

    // Sheet 29: Death Guard, Daemons, Orks & Tyranid Specialists (9)
    'dg-deathshroud':          { label: 'Death Guard Deathshroud Terminator',     heightMm: 48,  sprite: 'assets/sprites/dg-deathshroud.png',        proj: 'plague',      p: '#4d7c0f', s: '#991b1b', t: '#a3e635', g: '#84cc16', draw: (u) => drawTerminatorChassis(u, { helm: '#4d7c0f', glowHex: '#84cc16' }) },
    'dg-poxwalker':            { label: 'Death Guard Poxwalker',                  heightMm: 31,  sprite: 'assets/sprites/dg-poxwalker.png',          proj: 'plague',      p: '#84cc16', s: '#475569', t: '#a3e635', g: '#a3e635', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'daemon-beast-nurgle':     { label: 'Nurgle Beast of Nurgle',                 heightMm: 64,  sprite: 'assets/sprites/daemon-beast-nurgle.png',   proj: 'plague',      p: '#65a30d', s: '#365314', t: '#a3e635', g: '#a3e635', draw: (u) => drawAberrant(u) },
    'daemon-flamer':           { label: 'Tzeentch Flamer of Tzeentch',            heightMm: 42,  sprite: 'assets/sprites/daemon-flamer.png',         proj: 'flamer',      p: '#0284c7', s: '#ec4899', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { glowHex: '#38bdf8' }) },
    'daemon-flesh-hound':      { label: 'Khorne Flesh Hound',                     heightMm: 36,  sprite: 'assets/sprites/daemon-flesh-hound.png',    proj: 'flamer',      p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawAberrant(u) },
    'daemon-fiend':            { label: 'Slaanesh Fiend of Slaanesh',             heightMm: 54,  sprite: 'assets/sprites/daemon-fiend.png',          proj: 'psychic',     p: '#a855f7', s: '#3b0764', t: '#e879f9', g: '#e879f9', draw: (u) => drawAberrant(u) },
    'ork-squighog':            { label: 'Ork Squighog Boy',                       heightMm: 52,  sprite: 'assets/sprites/ork-squighog.png',          proj: 'dakka',       p: '#dc2626', s: '#16a34a', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, {}) },
    'ork-killa-kan':           { label: 'Ork Killa Kan Scrap-Walker',             heightMm: 64,  sprite: 'assets/sprites/ork-killa-kan.png',         proj: 'artillery',   p: '#dc2626', s: '#facc15', t: '#334155', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'tyr-biovore':             { label: 'Tyranid Biovore / Pyrovore',             heightMm: 62,  sprite: 'assets/sprites/tyr-biovore.png',           proj: 'artillery',   p: '#e2d9f3', s: '#6b21a8', t: '#f43f5e', g: '#facc15', draw: (u) => drawTyranidMonster(u, { exocrine: true }) },

    // Sheet 30: Necron Overlords/Specialists & T'au Heroes/Stealth/Auxiliaries (9)
    'necron-imotekh':          { label: 'Imotekh the Stormlord',                  heightMm: 50,  sprite: 'assets/sprites/necron-imotekh.png',        proj: 'gauss',       p: '#94a3b8', s: '#065f46', t: '#eab308', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'necron-szeras':           { label: 'Illuminor Szeras',                       heightMm: 78,  sprite: 'assets/sprites/necron-szeras.png',         proj: 'gauss',       p: '#94a3b8', s: '#1e293b', t: '#d97706', g: '#10b981', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'necron-trazyn':           { label: 'Trazyn the Infinite',                    heightMm: 46,  sprite: 'assets/sprites/necron-trazyn.png',         proj: 'gauss',       p: '#94a3b8', s: '#78350f', t: '#eab308', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'necron-deathmark':        { label: 'Necron Deathmark Sniper',                heightMm: 38,  sprite: 'assets/sprites/necron-deathmark.png',      proj: 'gauss',       p: '#64748b', s: '#1e293b', t: '#cbd5e1', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'tau-shadowsun':           { label: 'Commander Shadowsun (XV22 Stealth)',     heightMm: 54,  sprite: 'assets/sprites/tau-shadowsun.png',         proj: 'melta',       p: '#f8fafc', s: '#dc2626', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tau-ghostkeel':           { label: 'T\'au XV95 Ghostkeel Battlesuit',        heightMm: 108, sprite: 'assets/sprites/tau-ghostkeel.png',         proj: 'plasma',      p: '#d97706', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawTauMecha(u, { riptide: true }) },
    'tau-stealth-suit':        { label: 'T\'au XV25 Stealth Battlesuit',          heightMm: 44,  sprite: 'assets/sprites/tau-stealth-suit.png',      proj: 'dakka',       p: '#334155', s: '#0f172a', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tau-krootox':             { label: 'Krootox Rampager / Rider',               heightMm: 62,  sprite: 'assets/sprites/tau-krootox.png',           proj: 'dakka',       p: '#65a30d', s: '#78350f', t: '#a3e635', g: '#f59e0b', draw: (u) => drawOrkModel(u, {}) },
    'tau-vespid':              { label: 'Vespid Stingwing',                       heightMm: 42,  sprite: 'assets/sprites/tau-vespid.png',            proj: 'plasma',      p: '#0d9488', s: '#134e4a', t: '#5eead4', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 31: Votann, AdMech, Sororitas & All 4 Officio Assassinorum Temples (9)
    'lov-einhyr-champ':        { label: 'Leagues of Votann Einhyr Champion',      heightMm: 46,  sprite: 'assets/sprites/lov-einhyr-champ.png',      proj: 'plasma',      p: '#0f766e', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTerminatorChassis(u, { helm: '#0f766e', glowHex: '#fbbf24' }) },
    'lov-grimnyr':             { label: 'Leagues of Votann Grimnyr',              heightMm: 40,  sprite: 'assets/sprites/lov-grimnyr.png',           proj: 'psychic',     p: '#0f766e', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'admech-cawl':             { label: 'Belisarius Cawl (Archmagos Dominus)',    heightMm: 96,  sprite: 'assets/sprites/admech-cawl.png',           proj: 'melta',       p: '#b91c1c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawKataphron(u) },
    'admech-electro-priest':   { label: 'AdMech Electro-Priest',                  heightMm: 36,  sprite: 'assets/sprites/admech-electro-priest.png', proj: 'plasma',      p: '#b45309', s: '#7f1d1d', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'as-sacresants':           { label: 'Adepta Sororitas Celestian Sacresant',   heightMm: 36,  sprite: 'assets/sprites/as-sacresants.png',         proj: 'bolter',      p: '#18181b', s: '#9f1239', t: '#eab308', g: '#fb7185', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-culexus':              { label: 'Culexus Assassin (Animus Speculum)',     heightMm: 36,  sprite: 'assets/sprites/ia-culexus.png',            proj: 'psychic',     p: '#0f172a', s: '#334155', t: '#e2e8f0', g: '#22c55e', draw: (u) => drawLightInfantry(u, {}) },
    'ia-vindicare':            { label: 'Vindicare Assassin (Exitus Rifle)',      heightMm: 36,  sprite: 'assets/sprites/ia-vindicare.png',          proj: 'lascannon',   p: '#0f172a', s: '#334155', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'ia-eversor':              { label: 'Eversor Assassin (Neuro-Gauntlet)',      heightMm: 36,  sprite: 'assets/sprites/ia-eversor.png',            proj: 'bolter',      p: '#0f172a', s: '#991b1b', t: '#e2e8f0', g: '#ef4444', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'ia-callidus':             { label: 'Callidus Assassin (C\'tan Phase Blade)', heightMm: 36,  sprite: 'assets/sprites/ia-callidus.png',           proj: 'brightlance', p: '#0f172a', s: '#334155', t: '#22c55e', g: '#22c55e', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },

    // Sheet 32: Aeldari, Drukhari & Chaos Iconic Champions / Engines (9)
    'ael-yncarne':             { label: 'The Yncarne (Avatar of Ynnead)',         heightMm: 122, sprite: 'assets/sprites/ael-yncarne.png',           proj: 'psychic',     p: '#6366f1', s: '#312e81', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawAvatarKhaine(u) },
    'ael-shining-spears':      { label: 'Aeldari Shining Spear (Jetbike)',        heightMm: 56,  sprite: 'assets/sprites/ael-shining-spears.png',    proj: 'brightlance', p: '#f8fafc', s: '#1d4ed8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-drazhar':             { label: 'Drazhar, Master of Blades',              heightMm: 46,  sprite: 'assets/sprites/dru-drazhar.png',           proj: 'brightlance', p: '#18181b', s: '#78350f', t: '#eab308', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-talos':               { label: 'Drukhari Talos / Cronos Pain Engine',    heightMm: 86,  sprite: 'assets/sprites/dru-talos.png',             proj: 'brightlance', p: '#d6d3d1', s: '#18181b', t: '#94a3b8', g: '#a855f7', draw: (u) => drawForgefiend(u) },
    'ts-ahriman':              { label: 'Ahriman on Disc of Tzeentch',            heightMm: 62,  sprite: 'assets/sprites/ts-ahriman.png',            proj: 'psychic',     p: '#0284c7', s: '#7f1d1d', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { rubric: true, weapon: 'plasma', glowHex: '#38bdf8' }) },
    'dg-typhus':               { label: 'Typhus, Herald of Nurgle',               heightMm: 54,  sprite: 'assets/sprites/dg-typhus.png',             proj: 'plague',      p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawTerminatorChassis(u, { helm: '#4d7c0f', glowHex: '#a3e635' }) },
    'ec-lucius':               { label: 'Lucius the Eternal',                     heightMm: 48,  sprite: 'assets/sprites/ec-lucius.png',             proj: 'psychic',     p: '#9d174d', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'we-kharn':                { label: 'Khârn the Betrayer',                     heightMm: 46,  sprite: 'assets/sprites/we-kharn.png',              proj: 'plasma',      p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'csm-lord-discordant':     { label: 'Lord Discordant on Helstalker',          heightMm: 96,  sprite: 'assets/sprites/csm-lord-discordant.png',   proj: 'flamer',      p: '#18181b', s: '#450a0a', t: '#d97706', g: '#f97316', draw: (u) => drawForgefiend(u) },

    // Sheet 33: SM Chapter Legends, Daemons, Orks, Tyranids & Imperial Guard Icons (9)
    'ba-sanguinor':            { label: 'The Sanguinor',                          heightMm: 62,  sprite: 'assets/sprites/ba-sanguinor.png',          proj: 'bolter',      p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#facc15', draw: (u) => drawCustodian(u) },
    'sw-bjorn':                { label: 'Bjorn the Fell-Handed',                  heightMm: 86,  sprite: 'assets/sprites/sw-bjorn.png',              proj: 'dakka',       p: '#475569', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'bt-grimaldus':            { label: 'Chaplain Grimaldus',                     heightMm: 46,  sprite: 'assets/sprites/bt-grimaldus.png',          proj: 'plasma',      p: '#18181b', s: '#e7e5e4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'sm-ragnar':               { label: 'Ragnar Blackmane',                       heightMm: 48,  sprite: 'assets/sprites/sm-ragnar.png',             proj: 'bolter',      p: '#475569', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'ork-mozrog':              { label: 'Mozrog Skragbad (Big Chompa)',           heightMm: 82,  sprite: 'assets/sprites/ork-mozrog.png',            proj: 'dakka',       p: '#e2e8f0', s: '#16a34a', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true }) },
    'tyr-deathleaper':         { label: 'Deathleaper (Vanguard Lictor)',          heightMm: 74,  sprite: 'assets/sprites/tyr-deathleaper.png',       proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#c084fc', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'am-kasrkin':              { label: 'Cadian Kasrkin (Hot-shot Lasgun)',       heightMm: 34,  sprite: 'assets/sprites/am-kasrkin.png',            proj: 'lascannon',   p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'am-yarrick':              { label: 'Commissar Yarrick (Power Klaw)',         heightMm: 36,  sprite: 'assets/sprites/am-yarrick.png',            proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'daemon-skarbrand':        { label: 'Skarbrand (Exiled Bloodthirster)',       heightMm: 146, sprite: 'assets/sprites/daemon-skarbrand.png',      proj: 'flamer',      p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#ef4444' }) },

    // ---- SHEETS 34–40: 29 NEW BESPOKE HAND-INKED HD-2D TITANS, SQUIGGOTH, MONSTERS & HEROES (352 TOTAL!) ----
    'ork-squiggoth':           { label: 'Ork Gargantuan Squiggoth (Howdah)',      heightMm: 185, sprite: 'assets/sprites/ork-squiggoth.png',         proj: 'missile',     p: '#4d7c0f', s: '#78350f', t: '#d97706', g: '#f59e0b', draw: (u) => drawTyranidMonster(u, { boss: true }) },
    'ork-kill-rig':            { label: 'Ork Kill Rig (Tramplasquig Chariot)',    heightMm: 112, sprite: 'assets/sprites/ork-kill-rig.png',          proj: 'psychic',     p: '#b91c1c', s: '#78350f', t: '#f59e0b', g: '#22c55e', draw: (u) => drawTankChassis(u, {}) },
    'ork-gorkanaut':           { label: 'Ork Gorkanaut / Morkanaut Walker',       heightMm: 158, sprite: 'assets/sprites/ork-gorkanaut.png',         proj: 'gatling',     p: '#dc2626', s: '#3f3f46', t: '#eab308', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-deffkopta':           { label: 'Ork Deffkopta Rotor-Bike',               heightMm: 74,  sprite: 'assets/sprites/ork-deffkopta.png',         proj: 'missile',     p: '#dc2626', s: '#4d7c0f', t: '#facc15', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'tyr-hierophant':          { label: 'Tyranid Hierophant Bio-Titan',           heightMm: 245, sprite: 'assets/sprites/tyr-hierophant.png',        proj: 'acidplasma',  p: '#6d28d9', s: '#e7e5e4', t: '#be123c', g: '#a855f7', draw: (u) => drawTyranidMonster(u, { boss: true }) },
    'tyr-trygon':              { label: 'Tyranid Trygon / Mawloc Wyrm',           heightMm: 145, sprite: 'assets/sprites/tyr-trygon.png',            proj: 'arc',         p: '#6d28d9', s: '#e7e5e4', t: '#be123c', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-psychophage':         { label: 'Tyranid Psychophage / Haruspex',         heightMm: 98,  sprite: 'assets/sprites/tyr-psychophage.png',       proj: 'acidflamer',  p: '#6d28d9', s: '#e7e5e4', t: '#be123c', g: '#84cc16', draw: (u) => drawTyranidMonster(u, {}) },
    'nec-silent-king':         { label: 'The Silent King (Szarekh Dais)',         heightMm: 140, sprite: 'assets/sprites/nec-silent-king.png',       proj: 'gauss',       p: '#334155', s: '#0f172a', t: '#eab308', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-void-dragon':         { label: "C'tan Shard of the Void Dragon",         heightMm: 152, sprite: 'assets/sprites/nec-void-dragon.png',       proj: 'arc',         p: '#94a3b8', s: '#0f172a', t: '#22c55e', g: '#4ade80', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#22c55e', blade: '#4ade80' }) },
    'titan-warlord':           { label: 'Adeptus Titanicus Warlord Titan',        heightMm: 290, sprite: 'assets/sprites/titan-warlord.png',         proj: 'lascannon',   p: '#1d4ed8', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'titan-reaver':            { label: 'Adeptus Titanicus Reaver Titan',         heightMm: 235, sprite: 'assets/sprites/titan-reaver.png',          proj: 'gatling',     p: '#b91c1c', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ael-wraithknight':        { label: 'Aeldari Wraithknight / Eldar Titan',     heightMm: 225, sprite: 'assets/sprites/ael-wraithknight.png',      proj: 'brightlance', p: '#f5f5f4', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'tau-stormsurge':          { label: "T'au KV128 Stormsurge Ballistic Suit",   heightMm: 168, sprite: 'assets/sprites/tau-stormsurge.png',        proj: 'railgun',     p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, { heavy: true }) },
    'tau-taunar':              { label: "T'au KX139 Ta'unar Supremacy Armour",    heightMm: 240, sprite: 'assets/sprites/tau-taunar.png',            proj: 'railgun',     p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, { heavy: true }) },
    'sm-thunderhawk':          { label: 'Space Marine Thunderhawk Gunship',       heightMm: 210, sprite: 'assets/sprites/sm-thunderhawk.png',        proj: 'lascannon',   p: '#1d4ed8', s: '#0f172a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-astraeus':             { label: 'Space Marine Astraeus Super-Heavy',      heightMm: 145, sprite: 'assets/sprites/sm-astraeus.png',           proj: 'gatling',     p: '#1d4ed8', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'csm-defiler':             { label: 'Chaos Defiler (2026 Daemon Engine)',     heightMm: 150, sprite: 'assets/sprites/csm-defiler.png',           proj: 'missile',     p: '#18181b', s: '#450a0a', t: '#d97706', g: '#ef4444', draw: (u) => drawForgefiend(u) },
    'ts-mutalith':             { label: 'Thousand Sons Mutalith Vortex Beast',    heightMm: 132, sprite: 'assets/sprites/ts-mutalith.png',           proj: 'psychic',     p: '#4338ca', s: '#581c87', t: '#eab308', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'daemon-prince':           { label: 'Winged Chaos Daemon Prince',             heightMm: 108, sprite: 'assets/sprites/daemon-prince.png',         proj: 'psychic',     p: '#18181b', s: '#7f1d1d', t: '#d97706', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#ef4444' }) },
    'ts-tzaangor':             { label: 'Thousand Sons Tzaangor Mutant',          heightMm: 38,  sprite: 'assets/sprites/ts-tzaangor.png',           proj: 'psychic',     p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-plague-drone':     { label: 'Nurgle Plague Drone Rot-Fly',            heightMm: 86,  sprite: 'assets/sprites/daemon-plague-drone.png',   proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawTyranidMonster(u, {}) },
    'sw-fenrisian-wolf':       { label: 'Space Wolves Fenrisian Wolf',            heightMm: 34,  sprite: 'assets/sprites/sw-fenrisian-wolf.png',     proj: 'bolter',      p: '#64748b', s: '#334155', t: '#e2e8f0', g: '#38bdf8', draw: (u) => drawTermagant(u) },
    'as-triumph':              { label: 'Triumph of Saint Katherine Shrine',      heightMm: 82,  sprite: 'assets/sprites/as-triumph.png',            proj: 'flamer',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#fbbf24', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'admech-serberys':         { label: 'AdMech Serberys Cyber-Hound Raider',     heightMm: 56,  sprite: 'assets/sprites/admech-serberys.png',       proj: 'lasgun',      p: '#991b1b', s: '#78350f', t: '#d97706', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'dru-jetfighter':          { label: 'Drukhari Razorwing / Voidraven Jet',     heightMm: 108, sprite: 'assets/sprites/dru-jetfighter.png',        proj: 'lascannon',   p: '#1e1b4b', s: '#312e81', t: '#a855f7', g: '#c084fc', draw: (u) => drawGladiatorHoverTank(u) },
    'nec-seraptek':            { label: 'Necron Seraptek Heavy Construct',        heightMm: 195, sprite: 'assets/sprites/nec-seraptek.png',          proj: 'gauss',       p: '#78716c', s: '#1c1917', t: '#eab308', g: '#22c55e', draw: (u) => drawKnightPaladin(u) },
    'ael-yvraine':             { label: 'Yvraine & Gyrinx (Emissary of Ynnead)',  heightMm: 46,  sprite: 'assets/sprites/ael-yvraine.png',           proj: 'psychic',     p: '#9f1239', s: '#18181b', t: '#f59e0b', g: '#e879f9', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'tyr-harridan':            { label: 'Tyranid Harridan Bio-Dragon',            heightMm: 220, sprite: 'assets/sprites/tyr-harridan.png',          proj: 'bio',         p: '#6d28d9', s: '#991b1b', t: '#e7e5e4', g: '#f43f5e', draw: (u) => drawTyranidMonster(u, { boss: true }) },
    'tau-manta':               { label: "T'au Manta Super-Heavy Dropship",        heightMm: 260, sprite: 'assets/sprites/tau-manta.png',             proj: 'railgun',     p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },

    // ---- SHEETS 41–48: 69 NEW BESPOKE HAND-INKED HD-2D KNIGHTS (ALL 43 UNIQUE!), VEHICLES, MONSTERS & HEROES (421 TOTAL!) ----
    // Sheet 41: Imperial Knights Questoris & Mechanicum (9)
    'ik-errant':               { label: 'Imperial Knight Errant (Thermal Cannon)',heightMm: 174, sprite: 'assets/sprites/ik-errant.png',             proj: 'melta',       p: '#dc2626', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ik-gallant':              { label: 'Imperial Knight Gallant (Gauntlet)',     heightMm: 174, sprite: 'assets/sprites/ik-gallant.png',            proj: 'bolter',      p: '#1d4ed8', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-warden':               { label: 'Imperial Knight Warden (Gatling)',       heightMm: 174, sprite: 'assets/sprites/ik-warden.png',             proj: 'gatling',     p: '#f8fafc', s: '#dc2626', t: '#eab308', g: '#f59e0b', draw: (u) => drawKnightPaladin(u) },
    'ik-crusader':             { label: 'Imperial Knight Crusader (Dual Gun)',    heightMm: 174, sprite: 'assets/sprites/ik-crusader.png',           proj: 'artillery',   p: '#1e3a8a', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ik-defender':             { label: 'Imperial Knight Defender (Plasma/Shield)',heightMm: 174,sprite: 'assets/sprites/ik-defender.png',           proj: 'plasma',      p: '#e7e5e4', s: '#0f172a', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-destrier':             { label: 'Imperial Knight Destrier (Bellatus)',    heightMm: 174, sprite: 'assets/sprites/ik-destrier.png',           proj: 'lascannon',   p: '#15803d', s: '#1e293b', t: '#eab308', g: '#f59e0b', draw: (u) => drawKnightPaladin(u) },
    'ik-preceptor':            { label: 'Imperial Knight Preceptor (Las-Impulsor)',heightMm: 174,sprite: 'assets/sprites/ik-preceptor.png',          proj: 'plasma',      p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-magaera':              { label: 'Questoris Knight Magaera (Lightning)',   heightMm: 176, sprite: 'assets/sprites/ik-magaera.png',            proj: 'arc',         p: '#991b1b', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-styrix':               { label: 'Questoris Knight Styrix (Volkite)',      heightMm: 176, sprite: 'assets/sprites/ik-styrix.png',             proj: 'melta',       p: '#b45309', s: '#475569', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },

    // Sheet 42: Imperial Knights Cerastus, Acastus, Moirax, Sir Hekhtur + Chaos Knight Tyrant (9)
    'ik-cerastus-lancer':      { label: 'Cerastus Knight Lancer (Shock Lance)',   heightMm: 196, sprite: 'assets/sprites/ik-cerastus-lancer.png',    proj: 'arc',         p: '#1d4ed8', s: '#e2e8f0', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-cerastus-acheron':     { label: 'Cerastus Knight Acheron (Flame Cannon)', heightMm: 196, sprite: 'assets/sprites/ik-cerastus-acheron.png',   proj: 'flamer',      p: '#dc2626', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ik-cerastus-castigator':  { label: 'Cerastus Knight Castigator (Bolt Cannon)',heightMm: 196,sprite: 'assets/sprites/ik-cerastus-castigator.png',proj: 'gatling',     p: '#f5f5f4', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'ik-cerastus-atrapos':     { label: 'Cerastus Knight Atrapos (Graviton/Las)', heightMm: 196, sprite: 'assets/sprites/ik-cerastus-atrapos.png',   proj: 'plasma',      p: '#991b1b', s: '#334155', t: '#eab308', g: '#c084fc', draw: (u) => drawKnightPaladin(u) },
    'ik-acastus-porphyrion':   { label: 'Acastus Knight Porphyrion (Magna-Las)',  heightMm: 235, sprite: 'assets/sprites/ik-acastus-porphyrion.png', proj: 'lascannon',   p: '#dc2626', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ik-acastus-asterius':     { label: 'Acastus Knight Asterius (Conversion)',   heightMm: 235, sprite: 'assets/sprites/ik-acastus-asterius.png',   proj: 'plasma',      p: '#f5f5f4', s: '#475569', t: '#eab308', g: '#f59e0b', draw: (u) => drawKnightPaladin(u) },
    'ik-armiger-moirax':       { label: 'Armiger Moirax (Mechanicum Walker)',     heightMm: 112, sprite: 'assets/sprites/ik-armiger-moirax.png',     proj: 'arc',         p: '#991b1b', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'ik-sir-hekhtur':          { label: 'Sir Hekhtur (Noble Knight Pilot)',       heightMm: 36,  sprite: 'assets/sprites/ik-sir-hekhtur.png',        proj: 'bolter',      p: '#dc2626', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ck-tyrant':               { label: 'Chaos Knight Tyrant (Dominus)',          heightMm: 185, sprite: 'assets/sprites/ck-tyrant.png',             proj: 'plasma',      p: '#18181b', s: '#450a0a', t: '#d97706', g: '#22c55e', draw: (u) => drawKnightPaladin(u) },

    // Sheet 43: Chaos Knights Desecrator, Ruinator, War Dog Variants, Magaera, Styrix & Cerastus Lancer (9)
    'ck-desecrator':           { label: 'Chaos Knight Desecrator (Laser Dest.)',  heightMm: 175, sprite: 'assets/sprites/ck-desecrator.png',         proj: 'lascannon',   p: '#18181b', s: '#991b1b', t: '#d97706', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'ck-ruinator':             { label: 'Chaos Knight Ruinator (Darkflame/Drill)',heightMm: 176, sprite: 'assets/sprites/ck-ruinator.png',           proj: 'flamer',      p: '#3f6212', s: '#18181b', t: '#d97706', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ck-wardog-executioner':   { label: 'War Dog Executioner (Twin Autocannons)', heightMm: 112, sprite: 'assets/sprites/ck-wardog-executioner.png', proj: 'dakka',       p: '#450a0a', s: '#18181b', t: '#d97706', g: '#ef4444', draw: (u) => drawArmigerWalker(u, { brigand: true, glowHex: '#ef4444' }) },
    'ck-wardog-huntsman':      { label: 'War Dog Huntsman (Daemonbreath/Cleaver)',heightMm: 112, sprite: 'assets/sprites/ck-wardog-huntsman.png',    proj: 'melta',       p: '#7f1d1d', s: '#e7e5e4', t: '#d97706', g: '#f97316', draw: (u) => drawArmigerWalker(u, { glowHex: '#f97316' }) },
    'ck-wardog-stalker':       { label: 'War Dog Stalker (Chaincannon & Claw)',   heightMm: 112, sprite: 'assets/sprites/ck-wardog-stalker.png',     proj: 'gatling',     p: '#18181b', s: '#334155', t: '#d97706', g: '#f59e0b', draw: (u) => drawArmigerWalker(u, { glowHex: '#f59e0b' }) },
    'ck-wardog-moirax':        { label: 'War Dog Moirax (Dark Mechanicum)',       heightMm: 112, sprite: 'assets/sprites/ck-wardog-moirax.png',      proj: 'arc',         p: '#3b0764', s: '#18181b', t: '#d97706', g: '#c084fc', draw: (u) => drawArmigerWalker(u, { glowHex: '#c084fc' }) },
    'ck-magaera':              { label: 'Chaos Questoris Knight Magaera',         heightMm: 176, sprite: 'assets/sprites/ck-magaera.png',            proj: 'arc',         p: '#3b0764', s: '#18181b', t: '#d97706', g: '#c084fc', draw: (u) => drawKnightPaladin(u) },
    'ck-styrix':               { label: 'Chaos Questoris Knight Styrix',          heightMm: 176, sprite: 'assets/sprites/ck-styrix.png',             proj: 'melta',       p: '#7f1d1d', s: '#18181b', t: '#d97706', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ck-cerastus-lancer':      { label: 'Chaos Cerastus Knight Lancer',           heightMm: 196, sprite: 'assets/sprites/ck-cerastus-lancer.png',    proj: 'arc',         p: '#7f1d1d', s: '#18181b', t: '#d97706', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },

    // Sheet 44: Chaos Cerastus/Acastus, Soul Grinder & Tyranid Monsters (9)
    'ck-cerastus-acheron':     { label: 'Chaos Cerastus Knight Acheron',          heightMm: 196, sprite: 'assets/sprites/ck-cerastus-acheron.png',   proj: 'flamer',      p: '#991b1b', s: '#18181b', t: '#d97706', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ck-cerastus-castigator':  { label: 'Chaos Cerastus Knight Castigator',       heightMm: 196, sprite: 'assets/sprites/ck-cerastus-castigator.png',proj: 'gatling',     p: '#18181b', s: '#450a0a', t: '#d97706', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'ck-cerastus-atrapos':     { label: 'Chaos Cerastus Knight Atrapos',          heightMm: 196, sprite: 'assets/sprites/ck-cerastus-atrapos.png',   proj: 'plasma',      p: '#450a0a', s: '#18181b', t: '#d97706', g: '#c084fc', draw: (u) => drawKnightPaladin(u) },
    'ck-acastus-porphyrion':   { label: 'Chaos Acastus Knight Porphyrion',        heightMm: 235, sprite: 'assets/sprites/ck-acastus-porphyrion.png', proj: 'lascannon',   p: '#450a0a', s: '#18181b', t: '#d97706', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'ck-acastus-asterius':     { label: 'Chaos Acastus Knight Asterius',          heightMm: 235, sprite: 'assets/sprites/ck-acastus-asterius.png',   proj: 'plasma',      p: '#334155', s: '#18181b', t: '#d97706', g: '#38bdf8', draw: (u) => drawKnightPaladin(u) },
    'csm-soul-grinder':        { label: 'Chaos Daemons Soul Grinder',             heightMm: 148, sprite: 'assets/sprites/csm-soul-grinder.png',      proj: 'flamer',      p: '#b91c1c', s: '#18181b', t: '#d97706', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'tyr-screamer-killer':     { label: 'Tyranid Screamer-Killer',                heightMm: 108, sprite: 'assets/sprites/tyr-screamer-killer.png',   proj: 'plasma',      p: '#6d28d9', s: '#e7e5e4', t: '#dc2626', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-haruspex':            { label: 'Tyranid Haruspex (Ravenous Maw)',        heightMm: 116, sprite: 'assets/sprites/tyr-haruspex.png',          proj: 'bio',         p: '#6d28d9', s: '#e7e5e4', t: '#dc2626', g: '#f43f5e', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-norn-assimilator':    { label: 'Tyranid Norn Assimilator (Harpoons)',    heightMm: 152, sprite: 'assets/sprites/tyr-norn-assimilator.png',  proj: 'bio',         p: '#6d28d9', s: '#e7e5e4', t: '#be123c', g: '#f43f5e', draw: (u) => drawTyranidMonster(u, {}) },

    // Sheet 45: Space Marine Storm Speeders, Gunships, Razorback & Chapter Vehicles (8 new; ba-dc-dread upgraded in place)
    'sm-storm-speeder-hailstrike':   { label: 'Storm Speeder Hailstrike (Onslaught)',  heightMm: 78,  sprite: 'assets/sprites/sm-storm-speeder-hailstrike.png',   proj: 'gatling',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-storm-speeder-hammerstrike': { label: 'Storm Speeder Hammerstrike (Melta)',    heightMm: 78,  sprite: 'assets/sprites/sm-storm-speeder-hammerstrike.png', proj: 'melta',     p: '#2563eb', s: '#1e3a8a', t: '#f97316', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-storm-speeder-thunderstrike':{ label: 'Storm Speeder Thunderstrike (Las-Talon)',heightMm: 78, sprite: 'assets/sprites/sm-storm-speeder-thunderstrike.png',proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-stormhawk':                  { label: 'Stormhawk Interceptor',                 heightMm: 118, sprite: 'assets/sprites/sm-stormhawk.png',                  proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-stormtalon':                 { label: 'Stormtalon Gunship',                    heightMm: 116, sprite: 'assets/sprites/sm-stormtalon.png',                 proj: 'gatling',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f59e0b', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-razorback':                  { label: 'Space Marine Razorback APC',            heightMm: 76,  sprite: 'assets/sprites/sm-razorback.png',                  proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'da-darkshroud':                 { label: 'Ravenwing Darkshroud',                  heightMm: 76,  sprite: 'assets/sprites/da-darkshroud.png',                 proj: 'bolter',    p: '#18181b', s: '#15803d', t: '#e7e5e4', g: '#f59e0b', draw: (u) => drawGladiatorHoverTank(u) },
    'dw-corvus-blackstar':           { label: 'Deathwatch Corvus Blackstar',           heightMm: 124, sprite: 'assets/sprites/dw-corvus-blackstar.png',           proj: 'lascannon', p: '#18181b', s: '#475569', t: '#dc2626', g: '#ef4444', draw: (u) => drawGladiatorHoverTank(u) },

    // Sheet 46: Necrons, T'au, Aeldari, Drukhari & Death Guard Variants (9)
    'nec-ghost-ark':           { label: 'Necron Ghost Ark Transport',             heightMm: 104, sprite: 'assets/sprites/nec-ghost-ark.png',         proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-catacomb-barge':      { label: 'Necron Catacomb Command Barge',          heightMm: 88,  sprite: 'assets/sprites/nec-catacomb-barge.png',    proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#eab308', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-ctan-deceiver':       { label: "C'tan Shard of the Deceiver",            heightMm: 118, sprite: 'assets/sprites/nec-ctan-deceiver.png',     proj: 'psychic',     p: '#eab308', s: '#78350f', t: '#fef08a', g: '#facc15', draw: (u) => drawNecronChassis(u, { ctan: true }) },
    'nec-ctan-transcendent':   { label: "Transcendent C'tan",                     heightMm: 128, sprite: 'assets/sprites/nec-ctan-transcendent.png', proj: 'arc',         p: '#38bdf8', s: '#1e3a8a', t: '#e0f2fe', g: '#38bdf8', draw: (u) => drawNecronChassis(u, { ctan: true }) },
    'tau-piranha':             { label: "T'au TX4 Piranha Skimmer",               heightMm: 64,  sprite: 'assets/sprites/tau-piranha.png',           proj: 'melta',       p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-coldstar':            { label: "Commander in Coldstar Battlesuit",       heightMm: 88,  sprite: 'assets/sprites/tau-coldstar.png',          proj: 'plasma',      p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'ael-night-spinner':       { label: 'Aeldari Night Spinner (Doomweaver)',     heightMm: 90,  sprite: 'assets/sprites/ael-night-spinner.png',     proj: 'brightlance', p: '#f5f5f4', s: '#1e293b', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'dru-venom':               { label: 'Drukhari Venom Fast Skimmer',            heightMm: 68,  sprite: 'assets/sprites/dru-venom.png',             proj: 'brightlance', p: '#581c87', s: '#0f172a', t: '#c084fc', g: '#a855f7', draw: (u) => drawGladiatorHoverTank(u) },
    'dg-blight-hauler':        { label: 'Death Guard Myphitic Blight-Hauler',     heightMm: 66,  sprite: 'assets/sprites/dg-blight-hauler.png',      proj: 'melta',       p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawTankChassis(u, {}) },

    // Sheet 47: T'au Enforcer, Tyranids, Orks & Votann (7 new; Sunforge & Fireknife upgraded in place)
    'tau-enforcer':            { label: "Commander in Enforcer Battlesuit",       heightMm: 84,  sprite: 'assets/sprites/tau-enforcer.png',          proj: 'plasma',      p: '#d97706', s: '#334155', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tyr-maleceptor':          { label: 'Tyranid Maleceptor (Psychic Brain-Bug)', heightMm: 114, sprite: 'assets/sprites/tyr-maleceptor.png',        proj: 'psychic',     p: '#6d28d9', s: '#e7e5e4', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-mawloc':              { label: 'Tyranid Mawloc (Distensible Jaws)',      heightMm: 148, sprite: 'assets/sprites/tyr-mawloc.png',            proj: 'bio',         p: '#6d28d9', s: '#e7e5e4', t: '#be123c', g: '#f43f5e', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-hive-crone':          { label: 'Tyranid Hive Crone (Drool Cannon)',      heightMm: 138, sprite: 'assets/sprites/tyr-hive-crone.png',        proj: 'acidflamer',  p: '#be123c', s: '#6d28d9', t: '#facc15', g: '#84cc16', draw: (u) => drawTyranidMonster(u, {}) },
    'ork-morkanaut':           { label: 'Ork Morkanaut (Kustom Mega-Kannon)',     heightMm: 162, sprite: 'assets/sprites/ork-morkanaut.png',         proj: 'arc',         p: '#1d4ed8', s: '#3f3f46', t: '#eab308', g: '#38bdf8', draw: (u) => drawDeffDread(u) },
    'ork-hunta-rig':           { label: 'Ork Hunta Rig (Beast Snagga Wagon)',     heightMm: 112, sprite: 'assets/sprites/ork-hunta-rig.png',         proj: 'dakka',       p: '#dc2626', s: '#78350f', t: '#f59e0b', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'votann-sagitaur':         { label: 'Leagues of Votann Sagitaur ATV',         heightMm: 72,  sprite: 'assets/sprites/votann-sagitaur.png',       proj: 'lascannon',   p: '#0f766e', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },

    // Sheet 48: Named Greater Daemons & Space Marine Captains / Chapter Heroes (9)
    'daemon-kairos':           { label: 'Kairos Fateweaver (Two-Headed Oracle)',  heightMm: 154, sprite: 'assets/sprites/daemon-kairos.png',         proj: 'psychic',     p: '#2563eb', s: '#4c1d95', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'daemon-rotigus':          { label: 'Rotigus (Rainfather of Nurgle)',         heightMm: 144, sprite: 'assets/sprites/daemon-rotigus.png',        proj: 'plague',      p: '#65a30d', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#a3e635', blade: '#84cc16' }) },
    'daemon-shalaxi':          { label: 'Shalaxi Helbane (Monarch of the Hunt)',  heightMm: 146, sprite: 'assets/sprites/daemon-shalaxi.png',        proj: 'psychic',     p: '#a855f7', s: '#3b0764', t: '#eab308', g: '#e879f9', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#e879f9', blade: '#f0abfc' }) },
    'sm-captain-gravis':       { label: 'Captain in Gravis Armour',               heightMm: 48,  sprite: 'assets/sprites/sm-captain-gravis.png',     proj: 'bolter',      p: '#1d4ed8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-captain-terminator':   { label: 'Captain in Terminator Armour',           heightMm: 49,  sprite: 'assets/sprites/sm-captain-terminator.png', proj: 'bolter',      p: '#1d4ed8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'sm-captain-phobos':       { label: 'Captain in Phobos Armour',               heightMm: 44,  sprite: 'assets/sprites/sm-captain-phobos.png',     proj: 'bolter',      p: '#1d4ed8', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-vulkan-hestan':        { label: "Vulkan He'stan (Salamanders Forgefather)",heightMm: 46, sprite: 'assets/sprites/sm-vulkan-hestan.png',      proj: 'flamer',      p: '#15803d', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f97316' }) },
    'sm-korsarro-khan':        { label: "Kor'sarro Khan (White Scars Huntmaster)",heightMm: 45,  sprite: 'assets/sprites/sm-korsarro-khan.png',      proj: 'bolter',      p: '#f8fafc', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-tor-garadon':          { label: 'Tor Garadon (Imperial Fists Captain)',   heightMm: 48,  sprite: 'assets/sprites/sm-tor-garadon.png',        proj: 'plasma',      p: '#eab308', s: '#1e293b', t: '#dc2626', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'melta', glowHex: '#38bdf8' }) },

    // Sheet 49: Space Marine Named Captains & Chapter Heroes (9)
    'sm-pedro-kantor':         { label: 'Pedro Kantor / Crimson Fists Captain',   heightMm: 45,  sprite: 'assets/sprites/sm-pedro-kantor.png',       proj: 'bolter',      p: '#1e3a8a', s: '#dc2626', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-darnath-lysander':     { label: 'Darnath Lysander (Imperial Fists)',      heightMm: 49,  sprite: 'assets/sprites/sm-darnath-lysander.png',   proj: 'bolter',      p: '#eab308', s: '#1e293b', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'sm-kayvaan-shrike':       { label: 'Kayvaan Shrike (Raven Guard)',           heightMm: 52,  sprite: 'assets/sprites/sm-kayvaan-shrike.png',     proj: 'bolter',      p: '#18181b', s: '#f8fafc', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'sm-adrax-agatone':        { label: 'Adrax Agatone (Salamanders Captain)',    heightMm: 47,  sprite: 'assets/sprites/sm-adrax-agatone.png',      proj: 'flamer',      p: '#15803d', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'melta', glowHex: '#f97316' }) },
    'sm-uriel-ventris':        { label: 'Ultramarines Captain (Titus / Ventris)', heightMm: 45,  sprite: 'assets/sprites/sm-uriel-ventris.png',      proj: 'bolter',      p: '#1d4ed8', s: '#15803d', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-tigurius':             { label: 'Chief Librarian Tigurius',               heightMm: 48,  sprite: 'assets/sprites/sm-tigurius.png',           proj: 'psychic',     p: '#1d4ed8', s: '#f5f5f4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'da-belial':               { label: 'Belial (Grand Master of Deathwing)',     heightMm: 49,  sprite: 'assets/sprites/da-belial.png',             proj: 'bolter',      p: '#e7e5e4', s: '#166534', t: '#eab308', g: '#22c55e', draw: (u) => drawTerminatorChassis(u, { glowHex: '#22c55e' }) },
    'da-asmodai':              { label: 'Asmodai (Master of Repentance)',         heightMm: 46,  sprite: 'assets/sprites/da-asmodai.png',            proj: 'bolter',      p: '#18181b', s: '#166534', t: '#eab308', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#22c55e' }) },
    'ba-lemartes':             { label: 'Lemartes (Guardian of the Lost)',        heightMm: 52,  sprite: 'assets/sprites/ba-lemartes.png',           proj: 'bolter',      p: '#18181b', s: '#dc2626', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },

    // Sheet 50: Adepta Sororitas, Astra Militarum & Imperial Agents Heroes (9)
    'as-canoness':             { label: 'Adepta Sororitas Canoness',              heightMm: 40,  sprite: 'assets/sprites/as-canoness.png',           proj: 'flamer',      p: '#18181b', s: '#b91c1c', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'as-palatine':             { label: 'Adepta Sororitas Palatine',              heightMm: 39,  sprite: 'assets/sprites/as-palatine.png',           proj: 'plasma',      p: '#18181b', s: '#f5f5f4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'as-junith-eruita':        { label: 'Junith Eruita (Hovering Pulpit)',        heightMm: 72,  sprite: 'assets/sprites/as-junith-eruita.png',      proj: 'flamer',      p: '#d97706', s: '#991b1b', t: '#f8fafc', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'melta', glowHex: '#f97316' }) },
    'as-retributor':           { label: 'Retributor Squad (Multi-Melta)',         heightMm: 37,  sprite: 'assets/sprites/as-retributor.png',         proj: 'melta',       p: '#18181b', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'melta', glowHex: '#f97316' }) },
    'am-ursula-creed':         { label: 'Ursula Creed (Lord Castellan)',          heightMm: 38,  sprite: 'assets/sprites/am-ursula-creed.png',       proj: 'lasgun',      p: '#4d7c0f', s: '#a8a29e', t: '#eab308', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-gaunts-ghosts':        { label: "Gaunt's Ghosts (Tanith First & Only)",   heightMm: 38,  sprite: 'assets/sprites/am-gaunts-ghosts.png',      proj: 'lasgun',      p: '#1f2937', s: '#3f6212', t: '#dc2626', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-sly-marbo':            { label: 'Sly Marbo (Catachan One-Man Army)',      heightMm: 36,  sprite: 'assets/sprites/am-sly-marbo.png',          proj: 'lasgun',      p: '#3f6212', s: '#dc2626', t: '#d6d3d1', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'am-tempestus-scion':      { label: 'Tempestus Scions (Hot-Shot Lasgun)',     heightMm: 36,  sprite: 'assets/sprites/am-tempestus-scion.png',    proj: 'lasgun',      p: '#1e3a5f', s: '#eab308', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'ia-inquisitor-greyfax':   { label: 'Inquisitor Greyfax (Ordo Hereticus)',    heightMm: 40,  sprite: 'assets/sprites/ia-inquisitor-greyfax.png', proj: 'bolter',      p: '#334155', s: '#991b1b', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#f59e0b' }) },

    // Sheet 51: Aeldari Phoenix Lords, Chaos Daemons & Death Guard (9)
    'ael-eldrad':              { label: 'Eldrad Ulthran (Ulthwé High Farseer)',   heightMm: 45,  sprite: 'assets/sprites/ael-eldrad.png',            proj: 'psychic',     p: '#18181b', s: '#e7e5e4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ael-jain-zar':            { label: 'Jain Zar (Phoenix Lord of Banshees)',    heightMm: 50,  sprite: 'assets/sprites/ael-jain-zar.png',          proj: 'shuriken',    p: '#f5f5f4', s: '#dc2626', t: '#eab308', g: '#f43f5e', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f43f5e' }) },
    'ael-maugan-ra':           { label: 'Maugan Ra (Harvester of Souls)',         heightMm: 52,  sprite: 'assets/sprites/ael-maugan-ra.png',         proj: 'shuriken',    p: '#18181b', s: '#e7e5e4', t: '#64748b', g: '#c084fc', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#c084fc' }) },
    'ael-fuegan':              { label: 'Fuegan (The Burning Lance)',             heightMm: 47,  sprite: 'assets/sprites/ael-fuegan.png',            proj: 'melta',       p: '#ea580c', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'melta', glowHex: '#f97316' }) },
    'ael-baharroth':           { label: 'Baharroth (Cry of the Wind)',            heightMm: 54,  sprite: 'assets/sprites/ael-baharroth.png',         proj: 'lasgun',      p: '#e0f2fe', s: '#0284c7', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'daemon-changeling':       { label: 'The Changeling (Trickster of Tzeentch)', heightMm: 48,  sprite: 'assets/sprites/daemon-changeling.png',     proj: 'psychic',     p: '#4c1d95', s: '#2563eb', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'daemon-masque':           { label: 'The Masque of Slaanesh',                 heightMm: 46,  sprite: 'assets/sprites/daemon-masque.png',         proj: 'psychic',     p: '#c084fc', s: '#a21caf', t: '#eab308', g: '#e879f9', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#e879f9', blade: '#f0abfc' }) },
    'daemon-blue-horror':      { label: 'Blue Horrors & Brimstone Horrors',       heightMm: 32,  sprite: 'assets/sprites/daemon-blue-horror.png',    proj: 'warpflamer',  p: '#2563eb', s: '#f97316', t: '#fef08a', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#f97316' }) },
    'dg-foul-blightspawn':     { label: 'Foul Blightspawn (Plague Sprayer)',      heightMm: 44,  sprite: 'assets/sprites/dg-foul-blightspawn.png',   proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'melta', glowHex: '#84cc16' }) },

    // Sheet 52: Chaos, Leagues of Votann & Necrons Named Heroes (9)
    'csm-haarken':             { label: 'Haarken Worldclaimer (Herald of Chaos)', heightMm: 54,  sprite: 'assets/sprites/csm-haarken.png',           proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-cypher':              { label: 'Cypher (Lord of the Fallen)',            heightMm: 44,  sprite: 'assets/sprites/csm-cypher.png',            proj: 'plasma',      p: '#18181b', s: '#166534', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'csm-dark-apostle':        { label: 'Chaos Dark Apostle (Accursed Crozius)',  heightMm: 46,  sprite: 'assets/sprites/csm-dark-apostle.png',      proj: 'flamer',      p: '#7f1d1d', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#f97316' }) },
    'dg-biologus-putrifier':   { label: 'Biologus Putrifier (Blight Grenades)',   heightMm: 45,  sprite: 'assets/sprites/dg-biologus-putrifier.png', proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#84cc16' }) },
    'we-lord-invocatus':       { label: 'Lord Invocatus on Juggernaut',           heightMm: 78,  sprite: 'assets/sprites/we-lord-invocatus.png',     proj: 'bolter',      p: '#991b1b', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'lov-uthar':               { label: 'Ûthar the Destined (Blade of Ancestors)',heightMm: 37,  sprite: 'assets/sprites/lov-uthar.png',             proj: 'bolter',      p: '#0f766e', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#f97316' }) },
    'lov-iron-master':         { label: 'Brôkhyr Iron-Master & E-COG',            heightMm: 39,  sprite: 'assets/sprites/lov-iron-master.png',       proj: 'plasma',      p: '#ca8a04', s: '#334155', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'nec-orikan':              { label: 'Orikan the Diviner (Chronomancer)',      heightMm: 48,  sprite: 'assets/sprites/nec-orikan.png',            proj: 'gauss',       p: '#334155', s: '#eab308', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'nec-hexmark':             { label: 'Hexmark Destroyer (6× Enmitic Pistols)', heightMm: 56,  sprite: 'assets/sprites/nec-hexmark.png',           proj: 'gauss',       p: '#334155', s: '#1e293b', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },

    // Sheet 53: Chaos Daemon Princes (Winged & 4 Chaos Gods) + Chaos Specialists (9)
    'daemon-prince-wings':     { label: 'Winged Daemon Prince of Chaos',          heightMm: 108, sprite: 'assets/sprites/daemon-prince-wings.png',   proj: 'flamer',      p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#f59e0b' }) },
    'daemon-prince-nurgle':    { label: 'Daemon Prince of Nurgle',                heightMm: 104, sprite: 'assets/sprites/daemon-prince-nurgle.png',  proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#84cc16', blade: '#a3e635' }) },
    'daemon-prince-khorne':    { label: 'Daemon Prince of Khorne',                heightMm: 102, sprite: 'assets/sprites/daemon-prince-khorne.png',  proj: 'flamer',      p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#ef4444', blade: '#dc2626' }) },
    'daemon-prince-tzeentch':  { label: 'Daemon Prince of Tzeentch',              heightMm: 104, sprite: 'assets/sprites/daemon-prince-tzeentch.png',proj: 'psychic',     p: '#2563eb', s: '#4c1d95', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'daemon-prince-slaanesh':  { label: 'Daemon Prince of Slaanesh',              heightMm: 102, sprite: 'assets/sprites/daemon-prince-slaanesh.png',proj: 'psychic',     p: '#9333ea', s: '#3b0764', t: '#eab308', g: '#e879f9', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#e879f9', blade: '#f0abfc' }) },
    'csm-accursed-cultist':    { label: 'Accursed Cultist Torment',               heightMm: 46,  sprite: 'assets/sprites/csm-accursed-cultist.png',  proj: 'bio',         p: '#991b1b', s: '#450a0a', t: '#d6d3d1', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'csm-dark-commune':        { label: 'Dark Commune Cult Demagogue',            heightMm: 44,  sprite: 'assets/sprites/csm-dark-commune.png',      proj: 'psychic',     p: '#7f1d1d', s: '#18181b', t: '#eab308', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'csm-havoc':               { label: 'Chaos Havoc (Reaper Chaincannon)',       heightMm: 43,  sprite: 'assets/sprites/csm-havoc.png',             proj: 'gatling',     p: '#18181b', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { chaos: true, gravis: true, weapon: 'bolter', glowHex: '#f59e0b' }) },
    'dg-malignant-plaguecaster':{ label: 'Death Guard Malignant Plaguecaster',    heightMm: 45,  sprite: 'assets/sprites/dg-malignant-plaguecaster.png', proj: 'acidpsychic', p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#22c55e' }) },

    // Sheet 54: Aeldari & Drukhari Jetbikes, Corsairs, D-Cannon & Daemons (9)
    'ael-farseer-skyrunner':   { label: 'Aeldari Farseer Skyrunner',              heightMm: 56,  sprite: 'assets/sprites/ael-farseer-skyrunner.png', proj: 'psychic',     p: '#f5f5f4', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-shroud-runner':       { label: 'Aeldari Shroud Runner Sniper Bike',      heightMm: 54,  sprite: 'assets/sprites/ael-shroud-runner.png',     proj: 'sniper',      p: '#166534', s: '#3f6212', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-skyweaver':           { label: 'Harlequin Skyweaver Jetbike',            heightMm: 56,  sprite: 'assets/sprites/ael-skyweaver.png',         proj: 'arc',         p: '#dc2626', s: '#2563eb', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-reaver':              { label: 'Drukhari Reaver Jetbike',                heightMm: 54,  sprite: 'assets/sprites/dru-reaver.png',            proj: 'shuriken',    p: '#581c87', s: '#18181b', t: '#c084fc', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-corsair-voidscarred': { label: 'Aeldari Corsair Voidscarred',            heightMm: 40,  sprite: 'assets/sprites/ael-corsair-voidscarred.png',proj: 'shuriken',   p: '#0d9488', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-dcannon-platform':    { label: 'Aeldari Support Weapon D-Cannon',        heightMm: 52,  sprite: 'assets/sprites/ael-dcannon-platform.png',  proj: 'artillery',   p: '#e7e5e4', s: '#4c1d95', t: '#38bdf8', g: '#a855f7', draw: (u) => drawGladiatorHoverTank(u) },
    'daemon-burning-chariot':  { label: 'Burning Chariot of Tzeentch',            heightMm: 64,  sprite: 'assets/sprites/daemon-burning-chariot.png',proj: 'warpflamer',  p: '#2563eb', s: '#d97706', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#f97316' }) },
    'daemon-screamer':         { label: 'Screamers of Tzeentch',                  heightMm: 42,  sprite: 'assets/sprites/daemon-screamer.png',       proj: 'psychic',     p: '#1d4ed8', s: '#0f172a', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-seeker':           { label: 'Seekers of Slaanesh',                    heightMm: 56,  sprite: 'assets/sprites/daemon-seeker.png',         proj: 'psychic',     p: '#a855f7', s: '#581c87', t: '#e879f9', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true }) },

    // Sheet 55: Contorted Epitome, Inquisitors, Sororitas & SM Chapter Heroes (9)
    'daemon-contorted-epitome':{ label: 'Contorted Epitome of Slaanesh',          heightMm: 62,  sprite: 'assets/sprites/daemon-contorted-epitome.png', proj: 'psychic',  p: '#a855f7', s: '#eab308', t: '#f0abfc', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ia-inquisitor-draxus':    { label: 'Lord Inquisitor Kyria Draxus',           heightMm: 42,  sprite: 'assets/sprites/ia-inquisitor-draxus.png',  proj: 'shuriken',    p: '#334155', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'ia-inquisitor-coteaz':    { label: 'Inquisitor Coteaz (Ordo Malleus)',       heightMm: 45,  sprite: 'assets/sprites/ia-inquisitor-coteaz.png',  proj: 'bolter',      p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'as-daemonifuge':          { label: 'Daemonifuge (Ephrael Stern)',            heightMm: 46,  sprite: 'assets/sprites/as-daemonifuge.png',        proj: 'psychic',     p: '#18181b', s: '#b91c1c', t: '#eab308', g: '#facc15', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#facc15' }) },
    'as-aestred-thurga':       { label: 'Aestred Thurga (Reliquant Banner)',      heightMm: 48,  sprite: 'assets/sprites/as-aestred-thurga.png',     proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'bt-marshal':              { label: 'Black Templars Marshal',                 heightMm: 46,  sprite: 'assets/sprites/bt-marshal.png',            proj: 'flamer',      p: '#18181b', s: '#f5f5f4', t: '#dc2626', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#f97316' }) },
    'bt-execrator':            { label: 'Black Templars Execrator Chaplain',      heightMm: 45,  sprite: 'assets/sprites/bt-execrator.png',          proj: 'plasma',      p: '#18181b', s: '#e7e5e4', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'sw-wolf-priest':          { label: 'Space Wolves Wolf Priest / Ulrik',       heightMm: 46,  sprite: 'assets/sprites/sw-wolf-priest.png',        proj: 'plasma',      p: '#64748b', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'da-lazarus':              { label: 'Dark Angels Master Lazarus',             heightMm: 46,  sprite: 'assets/sprites/da-lazarus.png',            proj: 'bolter',      p: '#166534', s: '#e7e5e4', t: '#eab308', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#22c55e' }) },

    // Sheet 56: BA Captain, Chaos, Guard, AdMech, Votann & Necrons Specialists (9)
    'ba-captain':              { label: 'Blood Angels Captain',                   heightMm: 46,  sprite: 'assets/sprites/ba-captain.png',            proj: 'melta',       p: '#dc2626', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'csm-fellgor-beastman':    { label: 'Fellgor Beastmen Ravager',               heightMm: 38,  sprite: 'assets/sprites/csm-fellgor-beastman.png',  proj: 'bolter',      p: '#78350f', s: '#334155', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'dg-lord-of-poxes':        { label: 'Death Guard Lord of Poxes',              heightMm: 48,  sprite: 'assets/sprites/dg-lord-of-poxes.png',      proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'chainsword', glowHex: '#84cc16' }) },
    'am-cadian-command':       { label: 'Cadian Command Squad Standard',          heightMm: 42,  sprite: 'assets/sprites/am-cadian-command.png',     proj: 'lasgun',      p: '#4d7c0f', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'admech-skitarii-marshal': { label: 'Adeptus Mechanicus Skitarii Marshal',    heightMm: 40,  sprite: 'assets/sprites/admech-skitarii-marshal.png',proj: 'lasgun',     p: '#b91c1c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'lov-steeljack':           { label: 'Leagues of Votann Ironkin Steeljack',    heightMm: 46,  sprite: 'assets/sprites/lov-steeljack.png',         proj: 'melta',       p: '#0f766e', s: '#334155', t: '#f97316', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'melta', glowHex: '#f97316' }) },
    'lov-buri':                { label: 'Buri Aegnirssen (Darkstar Glaive)',      heightMm: 39,  sprite: 'assets/sprites/lov-buri.png',              proj: 'melta',       p: '#334155', s: '#581c87', t: '#f97316', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#f97316' }) },
    'nec-chronomancer':        { label: 'Necron Chronomancer (Chronometron)',     heightMm: 48,  sprite: 'assets/sprites/nec-chronomancer.png',      proj: 'gauss',       p: '#78350f', s: '#334155', t: '#10b981', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'nec-plasmancer':          { label: 'Necron Plasmancer (Plasmic Lance)',      heightMm: 48,  sprite: 'assets/sprites/nec-plasmancer.png',        proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },

    // Sheet 57: SM/DA Ravenwing Bikes, Invader ATV, Phobos & T'au Heroes (9)
    'da-sammael':              { label: 'Sammael on Corvex Jetbike',              heightMm: 62,  sprite: 'assets/sprites/da-sammael.png',            proj: 'plasma',      p: '#18181b', s: '#166534', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'da-ravenwing-knight':     { label: 'Dark Angels Ravenwing Black Knight',     heightMm: 56,  sprite: 'assets/sprites/da-ravenwing-knight.png',   proj: 'plasma',      p: '#18181b', s: '#166534', t: '#e2e8f0', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-chaplain-bike':        { label: 'Space Marine Chaplain on Bike',          heightMm: 58,  sprite: 'assets/sprites/sm-chaplain-bike.png',      proj: 'bolter',      p: '#18181b', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#f59e0b' }) },
    'sm-invader-atv':          { label: 'Space Marine Invader ATV',               heightMm: 58,  sprite: 'assets/sprites/sm-invader-atv.png',        proj: 'melta',       p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'sm-eliminator':           { label: 'Space Marine Eliminator Sniper',         heightMm: 40,  sprite: 'assets/sprites/sm-eliminator.png',         proj: 'sniper',      p: '#2563eb', s: '#475569', t: '#94a3b8', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#ef4444' }) },
    'sm-reiver':               { label: 'Space Marine Reiver Terror Squad',       heightMm: 41,  sprite: 'assets/sprites/sm-reiver.png',             proj: 'bolter',      p: '#334155', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'tau-cadre-fireblade':     { label: 'T\'au Empire Cadre Fireblade',           heightMm: 39,  sprite: 'assets/sprites/tau-cadre-fireblade.png',   proj: 'pulse',       p: '#d97706', s: '#991b1b', t: '#f5f5f4', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { tau: true }) },
    'tau-ethereal':            { label: 'T\'au Empire Ethereal on Hover Drone',   heightMm: 46,  sprite: 'assets/sprites/tau-ethereal.png',          proj: 'pulse',       p: '#e7e5e4', s: '#d97706', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { tau: true }) },
    'tau-darkstrider':         { label: 'T\'au Empire Darkstrider Pathfinder',    heightMm: 42,  sprite: 'assets/sprites/tau-darkstrider.png',       proj: 'pulse',       p: '#334155', s: '#1e293b', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { tau: true }) },

    // Sheet 58: T'au Kroot, Tyranids & Genestealer Cults Heroes (9)
    'tau-kroot-lonespear':     { label: 'Kroot Lone-Spear on Kalamandra',         heightMm: 58,  sprite: 'assets/sprites/tau-kroot-lonespear.png',   proj: 'sniper',      p: '#65a30d', s: '#78350f', t: '#d6d3d1', g: '#84cc16', draw: (u) => drawLightInfantry(u, {}) },
    'tau-kroot-hound':         { label: 'Kroot Hunting Hound',                    heightMm: 32,  sprite: 'assets/sprites/tau-kroot-hound.png',       proj: 'bio',         p: '#65a30d', s: '#4d7c0f', t: '#d6d3d1', g: '#84cc16', draw: (u) => drawLightInfantry(u, {}) },
    'tau-kroot-shaper':        { label: 'Kroot Flesh / War Shaper',               heightMm: 42,  sprite: 'assets/sprites/tau-kroot-shaper.png',      proj: 'bolter',      p: '#65a30d', s: '#78350f', t: '#d6d3d1', g: '#84cc16', draw: (u) => drawLightInfantry(u, {}) },
    'tyr-broodlord':           { label: 'Tyranids Broodlord Alpha',               heightMm: 62,  sprite: 'assets/sprites/tyr-broodlord.png',         proj: 'bio',         p: '#e7e5e4', s: '#581c87', t: '#c084fc', g: '#e879f9', draw: (u) => drawLightInfantry(u, {}) },
    'tyr-hormagaunt':          { label: 'Tyranids Hormagaunt',                    heightMm: 34,  sprite: 'assets/sprites/tyr-hormagaunt.png',        proj: 'bio',         p: '#e7e5e4', s: '#581c87', t: '#a855f7', g: '#f43f5e', draw: (u) => drawLightInfantry(u, {}) },
    'tyr-warrior':             { label: 'Tyranids Warrior Bio-Soldier',           heightMm: 54,  sprite: 'assets/sprites/tyr-warrior.png',           proj: 'bio',         p: '#e7e5e4', s: '#581c87', t: '#c084fc', g: '#f43f5e', draw: (u) => drawLightInfantry(u, {}) },
    'tyr-ravener':             { label: 'Tyranids Ravener Burrower',              heightMm: 56,  sprite: 'assets/sprites/tyr-ravener.png',           proj: 'bio',         p: '#e7e5e4', s: '#581c87', t: '#c084fc', g: '#f43f5e', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-kelermorph':          { label: 'Genestealer Cults Kelermorph',           heightMm: 42,  sprite: 'assets/sprites/gsc-kelermorph.png',        proj: 'bolter',      p: '#991b1b', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'gsc-magus':               { label: 'Genestealer Cults Magus / Primus',       heightMm: 44,  sprite: 'assets/sprites/gsc-magus.png',             proj: 'psychic',     p: '#6b21a8', s: '#334155', t: '#eab308', g: '#c084fc', draw: (u) => drawLightInfantry(u, { cloak: true }) },

    // Sheet 59: Drukhari, Chaos Daemons & CSM Bikers / Psyker (9)
    'dru-haemonculus':         { label: 'Drukhari Haemonculus',                   heightMm: 52,  sprite: 'assets/sprites/dru-haemonculus.png',       proj: 'acidflamer',  p: '#78350f', s: '#18181b', t: '#a855f7', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-mandrake':            { label: 'Drukhari Mandrake Shadow Assassin',      heightMm: 42,  sprite: 'assets/sprites/dru-mandrake.png',          proj: 'warpflamer',  p: '#0f172a', s: '#065f46', t: '#2dd4bf', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'daemon-skull-cannon':     { label: 'Khorne Skull Cannon / Blood Throne',     heightMm: 78,  sprite: 'assets/sprites/daemon-skull-cannon.png',   proj: 'artillery',   p: '#991b1b', s: '#78350f', t: '#eab308', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#ef4444', blade: '#f97316' }) },
    'csm-biker':               { label: 'Chaos Space Marines Biker',              heightMm: 54,  sprite: 'assets/sprites/csm-biker.png',             proj: 'bolter',      p: '#18181b', s: '#334155', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'daemon-syllesske':        { label: 'Syll\'Esske (Vengeful Allegiance)',      heightMm: 76,  sprite: 'assets/sprites/daemon-syllesske.png',      proj: 'psychic',     p: '#9333ea', s: '#db2777', t: '#eab308', g: '#e879f9', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#e879f9', blade: '#f0abfc' }) },
    'daemon-enrapturess':      { label: 'Infernal Enrapturess of Slaanesh',       heightMm: 52,  sprite: 'assets/sprites/daemon-enrapturess.png',    proj: 'sonic',       p: '#a855f7', s: '#581c87', t: '#f0abfc', g: '#e879f9', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'daemon-horticulous':      { label: 'Horticulous Slimux on Mulch',            heightMm: 64,  sprite: 'assets/sprites/daemon-horticulous.png',    proj: 'acidflamer',  p: '#4d7c0f', s: '#78350f', t: '#a3e635', g: '#84cc16', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-epidemius':        { label: 'Epidemius / Poxbringer Palanquin',       heightMm: 62,  sprite: 'assets/sprites/daemon-epidemius.png',      proj: 'acidflamer',  p: '#4d7c0f', s: '#78350f', t: '#eab308', g: '#84cc16', draw: (u) => drawLightInfantry(u, {}) },
    'csm-master-possession':   { label: 'Chaos Master of Possession Psyker',      heightMm: 50,  sprite: 'assets/sprites/csm-master-possession.png', proj: 'psychic',     p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'shield-sword', glowHex: '#f97316' }) },

    // Sheet 60: CSM Possessed/MoE/Nemesis Claw, Plague Surgeon, Priest, Servitor, Agents, Ancient & GK Librarian (9)
    'csm-possessed':           { label: 'Chaos Space Marines Possessed',          heightMm: 46,  sprite: 'assets/sprites/csm-possessed.png',         proj: 'bio',         p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-master-executions':   { label: 'Chaos Master of Executions',             heightMm: 48,  sprite: 'assets/sprites/csm-master-executions.png', proj: 'bolter',      p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'dg-plague-surgeon':       { label: 'Death Guard Plague Surgeon',             heightMm: 46,  sprite: 'assets/sprites/dg-plague-surgeon.png',     proj: 'acidflamer',  p: '#4d7c0f', s: '#365314', t: '#a3e635', g: '#84cc16', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#84cc16' }) },
    'as-ministorum-priest':    { label: 'Ministorum Priest (Eviscerator)',        heightMm: 40,  sprite: 'assets/sprites/as-ministorum-priest.png',  proj: 'flamer',      p: '#991b1b', s: '#e7e5e4', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'admech-servitor':         { label: 'Adeptus Mechanicus Combat Servitor',     heightMm: 42,  sprite: 'assets/sprites/admech-servitor.png',       proj: 'plasma',      p: '#b91c1c', s: '#334155', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'ia-inquisitorial-agents': { label: 'Inquisitorial Agents Retinue',           heightMm: 38,  sprite: 'assets/sprites/ia-inquisitorial-agents.png',proj: 'plasma',     p: '#334155', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'sm-ancient':              { label: 'Space Marine Chapter Ancient',           heightMm: 56,  sprite: 'assets/sprites/sm-ancient.png',            proj: 'bolter',      p: '#2563eb', s: '#991b1b', t: '#eab308', g: '#facc15', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#facc15' }) },
    'gk-brotherhood-librarian':{ label: 'Grey Knights Brotherhood Librarian',     heightMm: 48,  sprite: 'assets/sprites/gk-brotherhood-librarian.png',proj: 'psychic',   p: '#94a3b8', s: '#1d4ed8', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'csm-nemesis-claw':        { label: 'Night Lords Nemesis Claw',               heightMm: 44,  sprite: 'assets/sprites/csm-nemesis-claw.png',      proj: 'bolter',      p: '#1e3a8a', s: '#991b1b', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'chainsword', glowHex: '#38bdf8' }) },

    // Sheet 61: Imperium & AdMech Specialists (9)
    'ba-astorath':             { label: 'Astorath the Grim (Blood Angels)',       heightMm: 56,  sprite: 'assets/sprites/ba-astorath.png',           proj: 'bolter',      p: '#991b1b', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#38bdf8' }) },
    'sm-chaplain-term':        { label: 'Space Marine Chaplain in Terminator',    heightMm: 48,  sprite: 'assets/sprites/sm-chaplain-term.png',      proj: 'bolter',      p: '#18181b', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#f59e0b' }) },
    'sm-inceptor':             { label: 'Space Marine Gravis Inceptor',           heightMm: 54,  sprite: 'assets/sprites/sm-inceptor.png',           proj: 'plasma',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'plasma', glowHex: '#38bdf8' }) },
    'sm-captain-jump':         { label: 'Space Marine Captain with Jump Pack',    heightMm: 54,  sprite: 'assets/sprites/sm-captain-jump.png',       proj: 'bolter',      p: '#2563eb', s: '#991b1b', t: '#eab308', g: '#facc15', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#facc15' }) },
    'dw-watch-master':         { label: 'Deathwatch Watch Master (Vigil Spear)',  heightMm: 46,  sprite: 'assets/sprites/dw-watch-master.png',       proj: 'bolter',      p: '#18181b', s: '#991b1b', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'admech-skatros':          { label: 'Adeptus Mechanicus Sydonian Skatros',    heightMm: 78,  sprite: 'assets/sprites/admech-skatros.png',        proj: 'sniper',      p: '#b91c1c', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'admech-dominus':          { label: 'Adeptus Mechanicus Tech-Priest Dominus', heightMm: 58,  sprite: 'assets/sprites/admech-dominus.png',        proj: 'melta',       p: '#b91c1c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'admech-manipulus':        { label: 'Adeptus Mechanicus Tech-Priest Manipulus',heightMm: 56, sprite: 'assets/sprites/admech-manipulus.png',      proj: 'arc',         p: '#b91c1c', s: '#78350f', t: '#22c55e', g: '#22c55e', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'sm-terminator-ancient':   { label: 'Space Marine Ancient in Terminator',     heightMm: 58,  sprite: 'assets/sprites/sm-terminator-ancient.png', proj: 'bolter',      p: '#2563eb', s: '#991b1b', t: '#eab308', g: '#facc15', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#facc15' }) },

    // Sheet 62: Chaos, Necrons, GSC & Chaos Predator Destructor (9)
    'csm-obliterator':         { label: 'Chaos Space Marines Obliterator',        heightMm: 62,  sprite: 'assets/sprites/csm-obliterator.png',       proj: 'melta',       p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { chaos: true, gravis: true, weapon: 'melta', glowHex: '#f97316' }) },
    'csm-chaos-lord-term':     { label: 'Chaos Lord in Terminator Armour',        heightMm: 50,  sprite: 'assets/sprites/csm-chaos-lord-term.png',   proj: 'bolter',      p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { chaos: true, gravis: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-traitor-guard':       { label: 'Chaos Traitor Guardsmen Squad',          heightMm: 36,  sprite: 'assets/sprites/csm-traitor-guard.png',     proj: 'lasgun',      p: '#7f1d1d', s: '#334155', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'csm-cultist-firebrand':   { label: 'Chaos Cultist Firebrand (Hellfire)',     heightMm: 39,  sprite: 'assets/sprites/csm-cultist-firebrand.png', proj: 'flamer',      p: '#991b1b', s: '#18181b', t: '#f97316', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'nec-immortal':            { label: 'Necron Immortals (Gauss Blaster)',       heightMm: 42,  sprite: 'assets/sprites/nec-immortal.png',          proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-cryptothrall':        { label: 'Necron Cryptothralls (Scouring Claws)',  heightMm: 40,  sprite: 'assets/sprites/nec-cryptothrall.png',      proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'gsc-metamorph':           { label: 'Genestealer Cults Hybrid Metamorph',     heightMm: 40,  sprite: 'assets/sprites/gsc-metamorph.png',         proj: 'bio',         p: '#581c87', s: '#334155', t: '#c084fc', g: '#e879f9', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-biophagus':           { label: 'Genestealer Cults Biophagus',            heightMm: 42,  sprite: 'assets/sprites/gsc-biophagus.png',         proj: 'acidflamer',  p: '#d6d3d1', s: '#334155', t: '#22c55e', g: '#22c55e', draw: (u) => drawLightInfantry(u, {}) },
    'csm-predator-destructor': { label: 'Chaos Predator Destructor (Autocannon)', heightMm: 78,  sprite: 'assets/sprites/csm-predator-destructor.png',proj: 'autocannon', p: '#18181b', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, { hull: '#18181b' }) },

    // Sheet 63: Custodes Venatari, BA Death Company Jump, SM Assault Term / Arjac / Victrix & Ork Specialists (9)
    'custodes-venatari':       { label: 'Adeptus Custodes Venatari Custodian',    heightMm: 56,  sprite: 'assets/sprites/custodes-venatari.png',     proj: 'bolter',      p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#facc15', draw: (u) => drawCustodian(u) },
    'ba-death-company-jump':   { label: 'Blood Angels Death Company Jump Marine', heightMm: 54,  sprite: 'assets/sprites/ba-death-company-jump.png', proj: 'bolter',      p: '#18181b', s: '#dc2626', t: '#e2e8f0', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'sm-assault-terminator':   { label: 'Space Marine Assault Terminator',        heightMm: 50,  sprite: 'assets/sprites/sm-assault-terminator.png', proj: 'bolter',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sw-arjac-rockfist':       { label: 'Space Wolves Arjac Rockfist',            heightMm: 52,  sprite: 'assets/sprites/sw-arjac-rockfist.png',     proj: 'bolter',      p: '#64748b', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-victrix-guard':        { label: 'Ultramarines Victrix Honour Guard',      heightMm: 48,  sprite: 'assets/sprites/sm-victrix-guard.png',      proj: 'bolter',      p: '#2563eb', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ork-big-mek-sag':         { label: 'Ork Big Mek with Shokk Attack Gun',      heightMm: 54,  sprite: 'assets/sprites/ork-big-mek-sag.png',       proj: 'psychic',     p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#a855f7', draw: (u) => drawOrkModel(u, { boss: true }) },
    'ork-beastboss':           { label: 'Ork Beastboss Warlord',                  heightMm: 58,  sprite: 'assets/sprites/ork-beastboss.png',         proj: 'bolter',      p: '#4d7c0f', s: '#78350f', t: '#e7e5e4', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true }) },
    'ork-snikrot':             { label: 'Ork Boss Snikrot (Kommando)',            heightMm: 46,  sprite: 'assets/sprites/ork-snikrot.png',           proj: 'bolter',      p: '#4d7c0f', s: '#1e293b', t: '#dc2626', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true }) },
    'ork-tankbustas':          { label: 'Ork Tankbusta (Rokkit Launcha)',         heightMm: 44,  sprite: 'assets/sprites/ork-tankbustas.png',        proj: 'artillery',   p: '#4d7c0f', s: '#334155', t: '#dc2626', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },

    // Sheet 64: Chaos Venomcrawler/Warpsmith, TS Sekhetar, Harlequins, Drukhari Lelith & Votann Kahl (9)
    'csm-venomcrawler':        { label: 'Chaos Space Marines Venomcrawler',       heightMm: 95,  sprite: 'assets/sprites/csm-venomcrawler.png',      proj: 'autocannon',  p: '#18181b', s: '#7f1d1d', t: '#d97706', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f97316', blade: '#ef4444' }) },
    'csm-warpsmith':           { label: 'Chaos Space Marines Warpsmith',          heightMm: 50,  sprite: 'assets/sprites/csm-warpsmith.png',         proj: 'melta',       p: '#18181b', s: '#334155', t: '#d97706', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { chaos: true, weapon: 'melta', glowHex: '#f97316' }) },
    'ts-sekhetar-robot':       { label: 'Thousand Sons Sekhetar Robot',           heightMm: 78,  sprite: 'assets/sprites/ts-sekhetar-robot.png',     proj: 'warpflamer',  p: '#1d4ed8', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'ael-harlequin-solitaire': { label: 'Aeldari Harlequin Solitaire',            heightMm: 46,  sprite: 'assets/sprites/ael-harlequin-solitaire.png',proj: 'psychic',    p: '#b91c1c', s: '#18181b', t: '#c084fc', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-death-jester':        { label: 'Aeldari Harlequin Death Jester',         heightMm: 46,  sprite: 'assets/sprites/ael-death-jester.png',      proj: 'shuriken',    p: '#18181b', s: '#581c87', t: '#e7e5e4', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-shadowseer':          { label: 'Aeldari Harlequin Shadowseer',           heightMm: 48,  sprite: 'assets/sprites/ael-shadowseer.png',        proj: 'psychic',     p: '#4338ca', s: '#1e1b4b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-starweaver':          { label: 'Aeldari Harlequin Starweaver Skiff',     heightMm: 76,  sprite: 'assets/sprites/ael-starweaver.png',        proj: 'shuriken',    p: '#dc2626', s: '#18181b', t: '#eab308', g: '#facc15', draw: (u) => drawGladiatorHoverTank(u) },
    'dru-lelith-hesperax':     { label: 'Drukhari Lelith Hesperax',               heightMm: 44,  sprite: 'assets/sprites/dru-lelith-hesperax.png',   proj: 'shuriken',    p: '#18181b', s: '#991b1b', t: '#d97706', g: '#ef4444', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'lov-kahl':                { label: 'Leagues of Votann Kâhl',                 heightMm: 42,  sprite: 'assets/sprites/lov-kahl.png',              proj: 'plasma',      p: '#0f766e', s: '#334155', t: '#f97316', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'plasma', glowHex: '#f97316' }) },

    // Sheet 65: Astra Militarum Ogryns (3 distinct), Ratlings, Primaris Psyker, Basilisk, Death Riders, Dreir & Aquilons (9)
    'am-ogryn-squad':          { label: 'Astra Militarum Ogryn Squad (Ripper Gun)', heightMm: 50, sprite: 'assets/sprites/am-ogryn-squad.png',      proj: 'dakka',       p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawOrkModel(u, {}) },
    'am-ogryn-bodyguard':      { label: 'Astra Militarum Ogryn Bodyguard',        heightMm: 52,  sprite: 'assets/sprites/am-ogryn-bodyguard.png',    proj: 'dakka',       p: '#4d7c0f', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawOrkModel(u, { boss: true }) },
    'am-nork-deddog':          { label: 'Astra Militarum Nork Deddog',            heightMm: 54,  sprite: 'assets/sprites/am-nork-deddog.png',        proj: 'dakka',       p: '#4d7c0f', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true }) },
    'am-ratlings':             { label: 'Astra Militarum Ratling Snipers',        heightMm: 26,  sprite: 'assets/sprites/am-ratlings.png',           proj: 'sniper',      p: '#4d7c0f', s: '#78350f', t: '#a3e635', g: '#facc15', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-primaris-psyker':      { label: 'Astra Militarum Primaris Psyker',        heightMm: 40,  sprite: 'assets/sprites/am-primaris-psyker.png',    proj: 'psychic',     p: '#475569', s: '#1e3a8a', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-basilisk':             { label: 'Astra Militarum Basilisk Artillery',     heightMm: 92,  sprite: 'assets/sprites/am-basilisk.png',           proj: 'artillery',   p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { hull: '#4d7c0f' }) },
    'am-death-riders':         { label: 'Death Korps of Krieg Death Riders',      heightMm: 62,  sprite: 'assets/sprites/am-death-riders.png',       proj: 'lasgun',      p: '#475569', s: '#1e293b', t: '#cbd5e1', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-lord-marshal-dreir':   { label: 'Astra Militarum Lord Marshal Dreir',     heightMm: 66,  sprite: 'assets/sprites/am-lord-marshal-dreir.png', proj: 'lasgun',      p: '#334155', s: '#7f1d1d', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-tempestus-aquilons':   { label: 'Astra Militarum Tempestus Aquilons',     heightMm: 48,  sprite: 'assets/sprites/am-tempestus-aquilons.png', proj: 'lasgun',      p: '#334155', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // Sheet 66: Orks Stormboyz, Kommandos, Beast Snaggas, Breaka Boyz, Runtherd, Wartrike, Squigbuggy, Mek Gunz & Bossbunka (9)
    'ork-stormboyz':           { label: 'Ork Stormboyz (Rokkit Pack)',            heightMm: 46,  sprite: 'assets/sprites/ork-stormboyz.png',         proj: 'dakka',       p: '#15803d', s: '#7f1d1d', t: '#f97316', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'ork-kommandos':           { label: 'Ork Kommandos (Stealth)',                heightMm: 38,  sprite: 'assets/sprites/ork-kommandos.png',         proj: 'dakka',       p: '#15803d', s: '#1e293b', t: '#84cc16', g: '#22c55e', draw: (u) => drawOrkModel(u, {}) },
    'ork-beast-snagga-boyz':   { label: 'Ork Beast Snagga Boyz',                  heightMm: 40,  sprite: 'assets/sprites/ork-beast-snagga-boyz.png', proj: 'dakka',       p: '#15803d', s: '#78350f', t: '#e7e5e4', g: '#ef4444', draw: (u) => drawOrkModel(u, {}) },
    'ork-breaka-boyz':         { label: 'Ork Breaka Boyz (Smash Hammer)',         heightMm: 44,  sprite: 'assets/sprites/ork-breaka-boyz.png',       proj: 'artillery',   p: '#15803d', s: '#334155', t: '#f97316', g: '#ef4444', draw: (u) => drawOrkModel(u, { klaw: true }) },
    'ork-runtherd':            { label: 'Ork Runtherd & Squig Hound',             heightMm: 42,  sprite: 'assets/sprites/ork-runtherd.png',          proj: 'arc',         p: '#15803d', s: '#78350f', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawOrkModel(u, {}) },
    'ork-deffkilla-wartrike':  { label: 'Ork Deffkilla Wartrike',                 heightMm: 66,  sprite: 'assets/sprites/ork-deffkilla-wartrike.png',proj: 'dakka',       p: '#991b1b', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { hull: '#991b1b' }) },
    'ork-squigbuggy':          { label: 'Ork Rukkatrukk Squigbuggy',              heightMm: 64,  sprite: 'assets/sprites/ork-squigbuggy.png',        proj: 'artillery',   p: '#78350f', s: '#991b1b', t: '#f59e0b', g: '#ef4444', draw: (u) => drawTankChassis(u, { hull: '#78350f' }) },
    'ork-mek-gunz':            { label: 'Ork Mek Gunz Field Artillery',           heightMm: 58,  sprite: 'assets/sprites/ork-mek-gunz.png',          proj: 'plasma',      p: '#334155', s: '#78350f', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTankChassis(u, { hull: '#334155' }) },
    'ork-bossbunka':           { label: "Ork Big'ed Bossbunka Fortification",     heightMm: 108, sprite: 'assets/sprites/ork-bossbunka.png',         proj: 'dakka',       p: '#78350f', s: '#334155', t: '#ef4444', g: '#ef4444', draw: (u) => drawTankChassis(u, { hull: '#78350f' }) },

    // Sheet 67: Tyranids Gargoyles, Ripper Swarms, Barbgaunts, Neurogaunts, Swarmlord, Winged Hive Tyrant, Old One Eye, Neurotyrant & Pyrovore (9)
    'tyr-gargoyles':           { label: 'Tyranid Gargoyles (Winged Bio-Gaunt)',   heightMm: 46,  sprite: 'assets/sprites/tyr-gargoyles.png',         proj: 'bio',         p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-ripper-swarms':       { label: 'Tyranid Ripper Swarms',                  heightMm: 24,  sprite: 'assets/sprites/tyr-ripper-swarms.png',     proj: 'bio',         p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-barbgaunts':          { label: 'Tyranid Barbgaunts (Barblauncher)',      heightMm: 42,  sprite: 'assets/sprites/tyr-barbgaunts.png',        proj: 'bio',         p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-neurogaunts':         { label: 'Tyranid Neurogaunts (Synaptic Node)',    heightMm: 30,  sprite: 'assets/sprites/tyr-neurogaunts.png',       proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-swarmlord':           { label: 'Tyranid The Swarmlord (4 Bone Sabres)',  heightMm: 108, sprite: 'assets/sprites/tyr-swarmlord.png',         proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-winged-hive-tyrant':  { label: 'Tyranid Winged Hive Tyrant',             heightMm: 118, sprite: 'assets/sprites/tyr-winged-hive-tyrant.png',proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-old-one-eye':         { label: 'Tyranid Old One Eye (Carnifex Hero)',    heightMm: 88,  sprite: 'assets/sprites/tyr-old-one-eye.png',       proj: 'bio',         p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#ef4444', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-neurotyrant':         { label: 'Tyranid Neurotyrant (Psychic Horror)',   heightMm: 98,  sprite: 'assets/sprites/tyr-neurotyrant.png',       proj: 'psychic',     p: '#e2d9f3', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-pyrovore':            { label: 'Tyranid Pyrovores (Flamespurt)',         heightMm: 60,  sprite: 'assets/sprites/tyr-pyrovore.png',          proj: 'acidflamer',  p: '#e2d9f3', s: '#6b21a8', t: '#dc2626', g: '#22c55e', draw: (u) => drawTyranidMonster(u, {}) },

    // Sheet 68: SM Infernus/Desolation/Sternguard/Firestrike, Chaos Fortifications, Necron Scarabs/Spyders & T'au Breachers (9)
    'sm-infernus-squad':       { label: 'Space Marine Infernus Squad (Pyreblaster)', heightMm: 40, sprite: 'assets/sprites/sm-infernus-squad.png',   proj: 'flamer',      p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#f97316' }) },
    'sm-desolation-squad':     { label: 'Space Marine Desolation Squad',          heightMm: 42,  sprite: 'assets/sprites/sm-desolation-squad.png',   proj: 'artillery',   p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#f59e0b' }) },
    'sm-sternguard':           { label: 'Space Marine Sternguard Veteran',        heightMm: 42,  sprite: 'assets/sprites/sm-sternguard.png',         proj: 'bolter',      p: '#2563eb', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-firestrike-turret':    { label: 'Space Marine Firestrike Servo-Turret',   heightMm: 56,  sprite: 'assets/sprites/sm-firestrike-turret.png',  proj: 'lascannon',   p: '#2563eb', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, { hull: '#2563eb' }) },
    'csm-noctilith-crown':     { label: 'Chaos Noctilith Crown Fortification',    heightMm: 118, sprite: 'assets/sprites/csm-noctilith-crown.png',   proj: 'psychic',     p: '#18181b', s: '#b45309', t: '#22c55e', g: '#22c55e', draw: (u) => drawTankChassis(u, { hull: '#18181b' }) },
    'dg-miasmic-malignifier':  { label: 'Death Guard Miasmic Malignifier',        heightMm: 112, sprite: 'assets/sprites/dg-miasmic-malignifier.png',proj: 'acidflamer',  p: '#4d7c0f', s: '#3f6212', t: '#a3e635', g: '#84cc16', draw: (u) => drawTankChassis(u, { hull: '#4d7c0f' }) },
    'nec-scarab-swarms':       { label: 'Necron Canoptek Scarab Swarms',          heightMm: 24,  sprite: 'assets/sprites/nec-scarab-swarms.png',     proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-canoptek-spyder':     { label: 'Necron Canoptek Spyders',                heightMm: 64,  sprite: 'assets/sprites/nec-canoptek-spyder.png',   proj: 'gauss',       p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'tau-breacher-team':       { label: "T'au Empire Breacher Team",              heightMm: 38,  sprite: 'assets/sprites/tau-breacher-team.png',     proj: 'plasma',      p: '#d97706', s: '#f8fafc', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },

    // v5.0.0 Complete Zero-Duplicate Roster Overhaul — Sheets 69-102 (302 bespoke sprites -> 903 total!)
    'bt-emperors-champion':         { label: "Black Templars Emperor's Champion", heightMm: 44, sprite: 'assets/sprites/bt-emperors-champion.png', proj: 'bolter', p: '#18181b', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'bt-sword-brethren':            { label: "Black Templars Sword Brethren", heightMm: 42, sprite: 'assets/sprites/bt-sword-brethren.png', proj: 'bolter', p: '#18181b', s: '#991b1b', t: '#f8fafc', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ba-dc-captain':                { label: "Blood Angels Death Company Captain", heightMm: 44, sprite: 'assets/sprites/ba-dc-captain.png', proj: 'plasma', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ba-dc-captain-jump':           { label: "Death Company Captain with Jump Pack", heightMm: 48, sprite: 'assets/sprites/ba-dc-captain-jump.png', proj: 'plasma', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'da-dw-terminators':            { label: "Dark Angels Deathwing Terminator Squad", heightMm: 48, sprite: 'assets/sprites/da-dw-terminators.png', proj: 'bolter', p: '#e7e5e4', s: '#15803d', t: '#eab308', g: '#ef4444', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'da-nephilim':                  { label: "Dark Angels Nephilim Jetfighter", heightMm: 118, sprite: 'assets/sprites/da-nephilim.png', proj: 'lascannon', p: '#18181b', s: '#15803d', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'da-rw-command':                { label: "Dark Angels Ravenwing Command Squad", heightMm: 56, sprite: 'assets/sprites/da-rw-command.png', proj: 'plasma', p: '#18181b', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'dw-watch-artemis':             { label: "Deathwatch Watch Captain Artemis", heightMm: 44, sprite: 'assets/sprites/dw-watch-artemis.png', proj: 'flamer', p: '#18181b', s: '#94a3b8', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'dw-fortis-kt':                 { label: "Deathwatch Fortis Kill Team", heightMm: 41, sprite: 'assets/sprites/dw-fortis-kt.png', proj: 'plasma', p: '#18181b', s: '#94a3b8', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'dw-decimus-kt':                { label: "Deathwatch Decimus Kill Team", heightMm: 43, sprite: 'assets/sprites/dw-decimus-kt.png', proj: 'bolter', p: '#18181b', s: '#94a3b8', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sw-grey-hunters':              { label: "Space Wolves Grey Hunters", heightMm: 40, sprite: 'assets/sprites/sw-grey-hunters.png', proj: 'bolter', p: '#64748b', s: '#eab308', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sw-wulfen':                    { label: "Space Wolves Wulfen", heightMm: 44, sprite: 'assets/sprites/sw-wulfen.png', proj: 'bolter', p: '#64748b', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'sw-wulfen-shields':            { label: "Space Wolves Wulfen with Storm Shields", heightMm: 44, sprite: 'assets/sprites/sw-wulfen-shields.png', proj: 'bolter', p: '#64748b', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sw-venerable-dread':           { label: "Space Wolves Venerable Dreadnought", heightMm: 92, sprite: 'assets/sprites/sw-venerable-dread.png', proj: 'plasma', p: '#64748b', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'sw-wg-headtakers':             { label: "Space Wolves Wolf Guard Headtakers", heightMm: 44, sprite: 'assets/sprites/sw-wg-headtakers.png', proj: 'bolter', p: '#64748b', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'titan-warbringer':             { label: "Adeptus Titanicus Warbringer Nemesis Titan", heightMm: 220, sprite: 'assets/sprites/titan-warbringer.png', proj: 'artillery', p: '#1e3a8a', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawKnightPaladin(u) },
    'we-lord-juggernaut':           { label: "World Eaters Lord on Juggernaut", heightMm: 68, sprite: 'assets/sprites/we-lord-juggernaut.png', proj: 'flamer', p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'we-dp-wings':                  { label: "Daemon Prince of Khorne with Wings", heightMm: 118, sprite: 'assets/sprites/we-dp-wings.png', proj: 'flamer', p: '#b91c1c', s: '#450a0a', t: '#f59e0b', g: '#f97316', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#facc15', blade: '#ef4444' }) },
    'we-exalted-eightbound':        { label: "World Eaters Exalted Eightbound", heightMm: 52, sprite: 'assets/sprites/we-exalted-eightbound.png', proj: 'flamer', p: '#991b1b', s: '#450a0a', t: '#f59e0b', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'we-slaughterbound':            { label: "World Eaters Slaughterbound", heightMm: 54, sprite: 'assets/sprites/we-slaughterbound.png', proj: 'flamer', p: '#991b1b', s: '#450a0a', t: '#f59e0b', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { berzerker: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'we-goremongers':               { label: "World Eaters Goremongers", heightMm: 38, sprite: 'assets/sprites/we-goremongers.png', proj: 'bolter', p: '#7f1d1d', s: '#334155', t: '#b45309', g: '#ef4444', draw: (u) => drawLightInfantry(u, {}) },
    'dg-icon-bearer':               { label: "Death Guard Icon Bearer", heightMm: 42, sprite: 'assets/sprites/dg-icon-bearer.png', proj: 'psychic', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, { plague: true, weapon: 'bolter', glowHex: '#a3e635' }) },
    'dg-tallyman':                  { label: "Death Guard Tallyman", heightMm: 42, sprite: 'assets/sprites/dg-tallyman.png', proj: 'plasma', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, { plague: true, weapon: 'bolter', glowHex: '#a3e635' }) },
    'dg-lord-contagion':            { label: "Death Guard Lord of Contagion", heightMm: 54, sprite: 'assets/sprites/dg-lord-contagion.png', proj: 'psychic', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'dg-lord-virulence':            { label: "Death Guard Lord of Virulence", heightMm: 54, sprite: 'assets/sprites/dg-lord-virulence.png', proj: 'flamer', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'dg-dp-wings':                  { label: "Daemon Prince of Nurgle with Wings", heightMm: 118, sprite: 'assets/sprites/dg-dp-wings.png', proj: 'psychic', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#a3e635', blade: '#84cc16' }) },
    'dg-bloat-drone-hbl':           { label: "Foetid Bloat-Drone (Heavy Blight Launcher)", heightMm: 76, sprite: 'assets/sprites/dg-bloat-drone-hbl.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawForgefiend(u) },
    'dg-noxious-blightbringer':     { label: "Death Guard Noxious Blightbringer", heightMm: 48, sprite: 'assets/sprites/dg-noxious-blightbringer.png', proj: 'psychic', p: '#4d7c0f', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, { plague: true, weapon: 'bolter', glowHex: '#a3e635' }) },
    'ec-dp-wings':                  { label: "Daemon Prince of Slaanesh with Wings", heightMm: 118, sprite: 'assets/sprites/ec-dp-wings.png', proj: 'psychic', p: '#db2777', s: '#18181b', t: '#eab308', g: '#f472b6', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#f472b6', blade: '#f0abfc' }) },
    'ec-infractors':                { label: "Emperor's Children Infractors", heightMm: 40, sprite: 'assets/sprites/ec-infractors.png', proj: 'bolter', p: '#db2777', s: '#18181b', t: '#eab308', g: '#f472b6', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ec-lord-exultant':             { label: "Emperor's Children Lord Exultant", heightMm: 46, sprite: 'assets/sprites/ec-lord-exultant.png', proj: 'plasma', p: '#db2777', s: '#18181b', t: '#eab308', g: '#f472b6', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ec-sorcerer':                  { label: "Emperor's Children Sorcerer", heightMm: 44, sprite: 'assets/sprites/ec-sorcerer.png', proj: 'psychic', p: '#db2777', s: '#581c87', t: '#eab308', g: '#e879f9', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ec-lord-kakophonist':          { label: "Emperor's Children Lord Kakophonist", heightMm: 48, sprite: 'assets/sprites/ec-lord-kakophonist.png', proj: 'psychic', p: '#db2777', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ec-tormentors':                { label: "Emperor's Children Tormentors", heightMm: 40, sprite: 'assets/sprites/ec-tormentors.png', proj: 'plasma', p: '#db2777', s: '#18181b', t: '#eab308', g: '#f472b6', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'ts-scarab-occult':             { label: "Thousand Sons Scarab Occult Terminators", heightMm: 49, sprite: 'assets/sprites/ts-scarab-occult.png', proj: 'psychic', p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'ts-dp-wings':                  { label: "Daemon Prince of Tzeentch with Wings", heightMm: 118, sprite: 'assets/sprites/ts-dp-wings.png', proj: 'psychic', p: '#0284c7', s: '#4c1d95', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'ts-exalted-disc':              { label: "Exalted Sorcerer on Disc of Tzeentch", heightMm: 58, sprite: 'assets/sprites/ts-exalted-disc.png', proj: 'psychic', p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { rubric: true, weapon: 'flamer', glowHex: '#38bdf8' }) },
    'ts-infernal-master':           { label: "Thousand Sons Infernal Master", heightMm: 46, sprite: 'assets/sprites/ts-infernal-master.png', proj: 'psychic', p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { rubric: true, weapon: 'flamer', glowHex: '#38bdf8' }) },
    'ts-sorcerer-foot':             { label: "Thousand Sons Sorcerer", heightMm: 44, sprite: 'assets/sprites/ts-sorcerer-foot.png', proj: 'psychic', p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { rubric: true, weapon: 'flamer', glowHex: '#38bdf8' }) },
    'ts-sorcerer-term':             { label: "Thousand Sons Sorcerer in Terminator Armour", heightMm: 50, sprite: 'assets/sprites/ts-sorcerer-term.png', proj: 'psychic', p: '#0284c7', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'ts-tzaangors':                 { label: "Thousand Sons Tzaangors", heightMm: 36, sprite: 'assets/sprites/ts-tzaangors.png', proj: 'bolter', p: '#0284c7', s: '#38bdf8', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'ts-tzaangor-bows':             { label: "Tzaangor Enlightened (Fatecaster Greatbows)", heightMm: 52, sprite: 'assets/sprites/ts-tzaangor-bows.png', proj: 'psychic', p: '#0284c7', s: '#38bdf8', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'ts-tzaangor-shaman':           { label: "Thousand Sons Tzaangor Shaman", heightMm: 54, sprite: 'assets/sprites/ts-tzaangor-shaman.png', proj: 'psychic', p: '#0284c7', s: '#38bdf8', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'gk-brother-captain':           { label: "Grey Knights Brother-Captain", heightMm: 48, sprite: 'assets/sprites/gk-brother-captain.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { weapon: 'halberd', helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'gk-chaplain':                  { label: "Grey Knights Brotherhood Chaplain", heightMm: 48, sprite: 'assets/sprites/gk-chaplain.png', proj: 'psychic', p: '#18181b', s: '#94a3b8', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { weapon: 'halberd', helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'gk-paladin':                   { label: "Grey Knights Paladin Squad", heightMm: 49, sprite: 'assets/sprites/gk-paladin.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { weapon: 'halberd', helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'gk-gm-dreadknight':            { label: "Grand Master in Nemesis Dreadknight", heightMm: 118, sprite: 'assets/sprites/gk-gm-dreadknight.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawDreadknight(u) },
    'gk-champion':                  { label: "Grey Knights Brotherhood Champion", heightMm: 43, sprite: 'assets/sprites/gk-champion.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'gk-techmarine':                { label: "Grey Knights Brotherhood Techmarine", heightMm: 44, sprite: 'assets/sprites/gk-techmarine.png', proj: 'plasma', p: '#991b1b', s: '#94a3b8', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'gk-interceptor':               { label: "Grey Knights Interceptor Squad", heightMm: 44, sprite: 'assets/sprites/gk-interceptor.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'gk-purgation':                 { label: "Grey Knights Purgation Squad", heightMm: 42, sprite: 'assets/sprites/gk-purgation.png', proj: 'psychic', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'gk-purifier':                  { label: "Grey Knights Purifier Squad", heightMm: 42, sprite: 'assets/sprites/gk-purifier.png', proj: 'psychic', p: '#f8fafc', s: '#94a3b8', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'gk-grand-master':              { label: "Grey Knights Grand Master", heightMm: 49, sprite: 'assets/sprites/gk-grand-master.png', proj: 'psychic', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { weapon: 'halberd', helm: '#cbd5e1', glowHex: '#38bdf8' }) },
    'lov-earthshakers':             { label: "Leagues of Votann Cthonian Earthshakers", heightMm: 48, sprite: 'assets/sprites/lov-earthshakers.png', proj: 'artillery', p: '#c2410c', s: '#334155', t: '#f59e0b', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'lov-arkanyst':                 { label: "Leagues of Votann Arkanyst Evaluator", heightMm: 38, sprite: 'assets/sprites/lov-arkanyst.png', proj: 'plasma', p: '#0f766e', s: '#c2410c', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'lov-berehk':                   { label: "Leagues of Votann Berehk Stornbröw", heightMm: 40, sprite: 'assets/sprites/lov-berehk.png', proj: 'plasma', p: '#c2410c', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'lov-memnyr':                   { label: "Leagues of Votann Memnyr Strategist", heightMm: 38, sprite: 'assets/sprites/lov-memnyr.png', proj: 'plasma', p: '#0f766e', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'lov-yaegirs':                  { label: "Leagues of Votann Hernkyn Yaegirs", heightMm: 34, sprite: 'assets/sprites/lov-yaegirs.png', proj: 'bolter', p: '#78350f', s: '#0f766e', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'lov-kapricus-carrier':         { label: "Leagues of Votann Kapricus Carrier", heightMm: 74, sprite: 'assets/sprites/lov-kapricus-carrier.png', proj: 'plasma', p: '#c2410c', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'lov-kapricus-defenders':       { label: "Leagues of Votann Kapricus Defenders", heightMm: 74, sprite: 'assets/sprites/lov-kapricus-defenders.png', proj: 'lascannon', p: '#0f766e', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'lov-steeljack-melee':          { label: "Ironkin Steeljacks (Melee Weapons)", heightMm: 46, sprite: 'assets/sprites/lov-steeljack-melee.png', proj: 'plasma', p: '#0f766e', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'ia-aquila-kt':                 { label: "Imperial Agents Aquila Kill Team", heightMm: 42, sprite: 'assets/sprites/ia-aquila-kt.png', proj: 'bolter', p: '#18181b', s: '#94a3b8', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ia-kroyle':                    { label: "Imperial Agents Inquisitor Kroyle", heightMm: 38, sprite: 'assets/sprites/ia-kroyle.png', proj: 'plasma', p: '#7f1d1d', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-navigator':                 { label: "Imperial Agents Navigator", heightMm: 36, sprite: 'assets/sprites/ia-navigator.png', proj: 'psychic', p: '#991b1b', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-sanctifiers':               { label: "Imperial Sanctifiers (Missionary Zealots)", heightMm: 34, sprite: 'assets/sprites/ia-sanctifiers.png', proj: 'flamer', p: '#78350f', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-subductor':                 { label: "Adeptus Arbites Subductor Squad", heightMm: 34, sprite: 'assets/sprites/ia-subductor.png', proj: 'bolter', p: '#1e293b', s: '#0f172a', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'ia-vigilant':                  { label: "Adeptus Arbites Vigilant Squad", heightMm: 34, sprite: 'assets/sprites/ia-vigilant.png', proj: 'bolter', p: '#1e293b', s: '#0f172a', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'ia-rogue-trader':              { label: "Imperial Agents Rogue Trader Entourage", heightMm: 36, sprite: 'assets/sprites/ia-rogue-trader.png', proj: 'plasma', p: '#991b1b', s: '#1e293b', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'ia-voidsmen':                  { label: "Imperial Agents Voidsmen-at-Arms", heightMm: 34, sprite: 'assets/sprites/ia-voidsmen.png', proj: 'dakka', p: '#334155', s: '#1e293b', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'dru-lady-malys':               { label: "Drukhari Lady Malys", heightMm: 38, sprite: 'assets/sprites/dru-lady-malys.png', proj: 'brightlance', p: '#581c87', s: '#0f172a', t: '#c084fc', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-wracks':                   { label: "Drukhari Haemonculus Wracks", heightMm: 35, sprite: 'assets/sprites/dru-wracks.png', proj: 'acidflamer', p: '#4c1d95', s: '#334155', t: '#a3e635', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-archon':                   { label: "Drukhari Archon", heightMm: 38, sprite: 'assets/sprites/dru-archon.png', proj: 'brightlance', p: '#1e293b', s: '#0f766e', t: '#eab308', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-hand-archon':              { label: "Drukhari Hand of the Archon", heightMm: 35, sprite: 'assets/sprites/dru-hand-archon.png', proj: 'brightlance', p: '#0f766e', s: '#0f172a', t: '#c084fc', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-cronos':                   { label: "Drukhari Cronos Parasite Engine", heightMm: 80, sprite: 'assets/sprites/dru-cronos.png', proj: 'psychic', p: '#581c87', s: '#334155', t: '#c084fc', g: '#38bdf8', draw: (u) => drawForgefiend(u) },
    'dru-hellions':                 { label: "Drukhari Hellions (Skyboard)", heightMm: 48, sprite: 'assets/sprites/dru-hellions.png', proj: 'brightlance', p: '#1e293b', s: '#0f766e', t: '#c084fc', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-ravager':                  { label: "Drukhari Ravager Heavy Gunboat", heightMm: 96, sprite: 'assets/sprites/dru-ravager.png', proj: 'brightlance', p: '#0f766e', s: '#0f172a', t: '#c084fc', g: '#a855f7', draw: (u) => drawGladiatorHoverTank(u) },
    'dru-voidraven':                { label: "Drukhari Voidraven Bomber", heightMm: 118, sprite: 'assets/sprites/dru-voidraven.png', proj: 'brightlance', p: '#1e293b', s: '#4c1d95', t: '#c084fc', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'dru-scourges-carbine':         { label: "Drukhari Scourges (Shardcarbines)", heightMm: 46, sprite: 'assets/sprites/dru-scourges-carbine.png', proj: 'brightlance', p: '#581c87', s: '#1e293b', t: '#c084fc', g: '#a855f7', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'dru-succubus':                 { label: "Drukhari / Ynnari Succubus", heightMm: 36, sprite: 'assets/sprites/dru-succubus.png', proj: 'brightlance', p: '#991b1b', s: '#18181b', t: '#f43f5e', g: '#ef4444', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'csm-rc-raiders':               { label: "Red Corsairs Raiders", heightMm: 40, sprite: 'assets/sprites/csm-rc-raiders.png', proj: 'bolter', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-rc-reave-cap':             { label: "Red Corsairs Reave-Captain", heightMm: 44, sprite: 'assets/sprites/csm-rc-reave-cap.png', proj: 'plasma', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-maelstrom-masters':        { label: "Masters of the Maelstrom", heightMm: 44, sprite: 'assets/sprites/csm-maelstrom-masters.png', proj: 'bolter', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-huron':                    { label: "Huron Blackheart (Tyrant of Badab)", heightMm: 48, sprite: 'assets/sprites/csm-huron.png', proj: 'flamer', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-sorcerer-term':            { label: "CSM Sorcerer in Terminator Armour", heightMm: 50, sprite: 'assets/sprites/csm-sorcerer-term.png', proj: 'psychic', p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'csm-lord-jump':                { label: "Chaos Lord with Jump Pack", heightMm: 50, sprite: 'assets/sprites/csm-lord-jump.png', proj: 'bolter', p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-warp-talons':              { label: "Chaos Warp Talons", heightMm: 46, sprite: 'assets/sprites/csm-warp-talons.png', proj: 'psychic', p: '#18181b', s: '#4c1d95', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-kravek-morne':             { label: "Chaos Space Marines Kravek Morne", heightMm: 50, sprite: 'assets/sprites/csm-kravek-morne.png', proj: 'bolter', p: '#18181b', s: '#7f1d1d', t: '#eab308', g: '#ef4444', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'csm-sorcerer':                 { label: "Chaos Space Marines Sorcerer", heightMm: 44, sprite: 'assets/sprites/csm-sorcerer.png', proj: 'psychic', p: '#18181b', s: '#4c1d95', t: '#eab308', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { horned: true, weapon: 'chainsword', glowHex: '#ef4444' }) },
    'csm-mutilators':               { label: "Chaos Mutilators", heightMm: 54, sprite: 'assets/sprites/csm-mutilators.png', proj: 'bolter', p: '#7f1d1d', s: '#334155', t: '#d97706', g: '#ef4444', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'csm-traitor-enforcer':         { label: "Chaos Traitor Enforcer", heightMm: 36, sprite: 'assets/sprites/csm-traitor-enforcer.png', proj: 'bolter', p: '#1e293b', s: '#7f1d1d', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-celestian-insidiants':      { label: "Adepta Sororitas Celestian Insidiants", heightMm: 35, sprite: 'assets/sprites/as-celestian-insidiants.png', proj: 'bolter', p: '#1e293b', s: '#9f1239', t: '#f8fafc', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-dominion':                  { label: "Adepta Sororitas Dominion Squad", heightMm: 34, sprite: 'assets/sprites/as-dominion.png', proj: 'melta', p: '#1e293b', s: '#9f1239', t: '#f8fafc', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-novitiates':                { label: "Adepta Sororitas Sisters Novitiate Squad", heightMm: 32, sprite: 'assets/sprites/as-novitiates.png', proj: 'bolter', p: '#1e293b', s: '#f8fafc', t: '#9f1239', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-intranzia':                 { label: "Adepta Sororitas Intranzia Fraye", heightMm: 70, sprite: 'assets/sprites/as-intranzia.png', proj: 'melta', p: '#d97706', s: '#9f1239', t: '#fef08a', g: '#f59e0b', draw: (u) => drawParagonWarsuit(u) },
    'as-canoness-jump':             { label: "Sororitas Canoness with Jump Pack", heightMm: 46, sprite: 'assets/sprites/as-canoness-jump.png', proj: 'flamer', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-zephyrim':                  { label: "Adepta Sororitas Zephyrim Squad", heightMm: 44, sprite: 'assets/sprites/as-zephyrim.png', proj: 'bolter', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-rhino':                     { label: "Adepta Sororitas Rhino", heightMm: 86, sprite: 'assets/sprites/as-rhino.png', proj: 'bolter', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'as-dialogus':                  { label: "Adepta Sororitas Dialogus", heightMm: 40, sprite: 'assets/sprites/as-dialogus.png', proj: 'psychic', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-dogmata':                   { label: "Adepta Sororitas Dogmata", heightMm: 36, sprite: 'assets/sprites/as-dogmata.png', proj: 'bolter', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-imagifier':                 { label: "Adepta Sororitas Imagifier", heightMm: 44, sprite: 'assets/sprites/as-imagifier.png', proj: 'bolter', p: '#1e293b', s: '#9f1239', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'as-mortifiers':                { label: "Adepta Sororitas Mortifiers", heightMm: 74, sprite: 'assets/sprites/as-mortifiers.png', proj: 'flamer', p: '#78350f', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawParagonWarsuit(u) },
    'tau-crisis-starscythe':        { label: "T'au Crisis Starscythe Battlesuits", heightMm: 64, sprite: 'assets/sprites/tau-crisis-starscythe.png', proj: 'flamer', p: '#f8fafc', s: '#ea580c', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tau-twin-lance':               { label: "T'au Empire The Twin Lance", heightMm: 68, sprite: 'assets/sprites/tau-twin-lance.png', proj: 'plasma', p: '#f8fafc', s: '#dc2626', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'tau-ax10-tigershark':          { label: "T'au AX-1-0 Tiger Shark (Railguns)", heightMm: 132, sprite: 'assets/sprites/tau-ax10-tigershark.png', proj: 'lascannon', p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-sun-shark':                { label: "T'au Sun Shark Bomber", heightMm: 118, sprite: 'assets/sprites/tau-sun-shark.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-tigershark':               { label: "T'au Tiger Shark Fighter-Bomber", heightMm: 128, sprite: 'assets/sprites/tau-tigershark.png', proj: 'plasma', p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-tidewall-droneport':       { label: "T'au Tidewall Droneport", heightMm: 84, sprite: 'assets/sprites/tau-tidewall-droneport.png', proj: 'plasma', p: '#f8fafc', s: '#d97706', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-tidewall-gunrig':          { label: "T'au Tidewall Gunrig (Railgun)", heightMm: 90, sprite: 'assets/sprites/tau-tidewall-gunrig.png', proj: 'lascannon', p: '#f8fafc', s: '#d97706', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tau-firesight-team':           { label: "T'au Firesight Team & Sniper Drones", heightMm: 36, sprite: 'assets/sprites/tau-firesight-team.png', proj: 'lascannon', p: '#d97706', s: '#334155', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'tau-pathfinders':              { label: "T'au Pathfinder Team (Rail Rifle)", heightMm: 34, sprite: 'assets/sprites/tau-pathfinders.png', proj: 'lascannon', p: '#f8fafc', s: '#334155', t: '#d97706', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'tau-kroot-farstalkers':        { label: "T'au Kroot Farstalkers", heightMm: 36, sprite: 'assets/sprites/tau-kroot-farstalkers.png', proj: 'bolter', p: '#65a30d', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'tau-kroot-trail-shaper':       { label: "T'au Kroot Trail Shaper", heightMm: 38, sprite: 'assets/sprites/tau-kroot-trail-shaper.png', proj: 'bolter', p: '#65a30d', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'tau-kroot-war-shaper':         { label: "T'au Kroot War Shaper", heightMm: 40, sprite: 'assets/sprites/tau-kroot-war-shaper.png', proj: 'bolter', p: '#65a30d', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'tau-krootox-riders':           { label: "T'au Krootox Riders", heightMm: 66, sprite: 'assets/sprites/tau-krootox-riders.png', proj: 'artillery', p: '#65a30d', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawTyranidMonster(u, {}) },
    'daemon-skullmaster':           { label: "Khorne Skullmaster (Herald on Juggernaut)", heightMm: 66, sprite: 'assets/sprites/daemon-skullmaster.png', proj: 'flamer', p: '#dc2626', s: '#450a0a', t: '#f59e0b', g: '#f97316', draw: (u) => drawAvatarKhaine(u) },
    'daemon-bloodmaster':           { label: "Khorne Bloodmaster (Herald)", heightMm: 44, sprite: 'assets/sprites/daemon-bloodmaster.png', proj: 'flamer', p: '#dc2626', s: '#7f1d1d', t: '#f59e0b', g: '#ef4444', draw: (u) => drawAvatarKhaine(u) },
    'daemon-skulltaker':            { label: "Khorne Skulltaker (Champion)", heightMm: 46, sprite: 'assets/sprites/daemon-skulltaker.png', proj: 'flamer', p: '#dc2626', s: '#450a0a', t: '#f59e0b', g: '#f97316', draw: (u) => drawAvatarKhaine(u) },
    'gsc-abominant':                { label: "Genestealer Cults Abominant", heightMm: 54, sprite: 'assets/sprites/gsc-abominant.png', proj: 'dakka', p: '#9333ea', s: '#3b0764', t: '#94a3b8', g: '#facc15', draw: (u) => drawAberrant(u) },
    'gsc-benefictus':               { label: "Genestealer Cults Benefictus", heightMm: 42, sprite: 'assets/sprites/gsc-benefictus.png', proj: 'psychic', p: '#9333ea', s: '#3b0764', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'gsc-clamavus':                 { label: "Genestealer Cults Clamavus", heightMm: 36, sprite: 'assets/sprites/gsc-clamavus.png', proj: 'dakka', p: '#c2410c', s: '#334155', t: '#9333ea', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-acolyte-flamers':          { label: "GSC Acolyte Hybrids (Hand Flamers)", heightMm: 35, sprite: 'assets/sprites/gsc-acolyte-flamers.png', proj: 'flamer', p: '#c2410c', s: '#6b21a8', t: '#94a3b8', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-locus':                    { label: "Genestealer Cults Locus", heightMm: 38, sprite: 'assets/sprites/gsc-locus.png', proj: 'bolter', p: '#334155', s: '#6b21a8', t: '#94a3b8', g: '#c084fc', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'gsc-acolyte-iconward':         { label: "Genestealer Cults Acolyte Iconward", heightMm: 44, sprite: 'assets/sprites/gsc-acolyte-iconward.png', proj: 'dakka', p: '#6b21a8', s: '#c2410c', t: '#eab308', g: '#f59e0b', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-jackal-alphus':            { label: "Genestealer Cults Jackal Alphus", heightMm: 48, sprite: 'assets/sprites/gsc-jackal-alphus.png', proj: 'lascannon', p: '#78716c', s: '#c2410c', t: '#eab308', g: '#facc15', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-goliath-truck':            { label: "Genestealer Cults Goliath Truck", heightMm: 84, sprite: 'assets/sprites/gsc-goliath-truck.png', proj: 'dakka', p: '#475569', s: '#c2410c', t: '#f59e0b', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'gsc-primus':                   { label: "Genestealer Cults Primus", heightMm: 38, sprite: 'assets/sprites/gsc-primus.png', proj: 'bolter', p: '#6b21a8', s: '#334155', t: '#eab308', g: '#c084fc', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'gsc-nexos':                    { label: "Genestealer Cults Nexos", heightMm: 38, sprite: 'assets/sprites/gsc-nexos.png', proj: 'dakka', p: '#475569', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-reductus-saboteur':        { label: "Genestealer Cults Reductus Saboteur", heightMm: 36, sprite: 'assets/sprites/gsc-reductus-saboteur.png', proj: 'artillery', p: '#c2410c', s: '#334155', t: '#ef4444', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'gsc-sanctus':                  { label: "Genestealer Cults Sanctus", heightMm: 36, sprite: 'assets/sprites/gsc-sanctus.png', proj: 'lascannon', p: '#334155', s: '#6b21a8', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'gsc-purestrains':              { label: "GSC Purestrain Genestealers", heightMm: 40, sprite: 'assets/sprites/gsc-purestrains.png', proj: 'psychic', p: '#4c1d95', s: '#1e3a8a', t: '#c084fc', g: '#38bdf8', draw: (u) => drawTermagant(u) },
    'tyr-red-terror':               { label: "Tyranid The Red Terror", heightMm: 86, sprite: 'assets/sprites/tyr-red-terror.png', proj: 'bio', p: '#b91c1c', s: '#450a0a', t: '#facc15', g: '#ef4444', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-sporocyst':                { label: "Tyranid Sporocyst (Bio-Fortress)", heightMm: 108, sprite: 'assets/sprites/tyr-sporocyst.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#a3e635', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-toxicrene':                { label: "Tyranid Toxicrene", heightMm: 106, sprite: 'assets/sprites/tyr-toxicrene.png', proj: 'acidflamer', p: '#6b21a8', s: '#e2d9f3', t: '#22c55e', g: '#a3e635', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-tyrannocyte':              { label: "Tyranid Tyrannocyte (Drop Spore)", heightMm: 124, sprite: 'assets/sprites/tyr-tyrannocyte.png', proj: 'bio', p: '#9f1239', s: '#6b21a8', t: '#e2d9f3', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-tervigon':                 { label: "Tyranid Tervigon (Brood Mother)", heightMm: 116, sprite: 'assets/sprites/tyr-tervigon.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-hive-guard':               { label: "Tyranid Hive Guard (Impaler Cannon)", heightMm: 56, sprite: 'assets/sprites/tyr-hive-guard.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-tyrant-guard':             { label: "Tyranid Tyrant Guard", heightMm: 56, sprite: 'assets/sprites/tyr-tyrant-guard.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-hyperadapted-raveners':    { label: "Tyranid Hyperadapted Raveners", heightMm: 58, sprite: 'assets/sprites/tyr-hyperadapted-raveners.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-neurolictor':              { label: "Tyranid Neurolictor", heightMm: 64, sprite: 'assets/sprites/tyr-neurolictor.png', proj: 'psychic', p: '#6b21a8', s: '#e2d9f3', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-parasite-mortrex':         { label: "Tyranid Parasite of Mortrex", heightMm: 72, sprite: 'assets/sprites/tyr-parasite-mortrex.png', proj: 'bio', p: '#6b21a8', s: '#9f1239', t: '#e2d9f3', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-von-ryans':                { label: "Tyranid Von Ryan's Leapers", heightMm: 48, sprite: 'assets/sprites/tyr-von-ryans.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTermagant(u) },
    'tyr-prime-foot':               { label: "Tyranid Prime with Lash Whip", heightMm: 56, sprite: 'assets/sprites/tyr-prime-foot.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#facc15', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-warriors-ranged':          { label: "Tyranid Warriors (Ranged Bio-Weapons)", heightMm: 54, sprite: 'assets/sprites/tyr-warriors-ranged.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#f97316', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-venomthropes':             { label: "Tyranid Venomthropes", heightMm: 60, sprite: 'assets/sprites/tyr-venomthropes.png', proj: 'acidflamer', p: '#6b21a8', s: '#22c55e', t: '#e2d9f3', g: '#a3e635', draw: (u) => drawTyranidMonster(u, {}) },
    'daemon-fateskimmer':           { label: "Tzeentch Fateskimmer (Burning Chariot)", heightMm: 76, sprite: 'assets/sprites/daemon-fateskimmer.png', proj: 'psychic', p: '#2563eb', s: '#ec4899', t: '#eab308', g: '#38bdf8', draw: (u) => drawDaemonPrimarch(u, { glowHex: '#38bdf8', blade: '#38bdf8' }) },
    'daemon-changecaster':          { label: "Tzeentch Changecaster (Herald)", heightMm: 40, sprite: 'assets/sprites/daemon-changecaster.png', proj: 'psychic', p: '#ec4899', s: '#2563eb', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-fluxmaster':            { label: "Tzeentch Fluxmaster on Disc", heightMm: 52, sprite: 'assets/sprites/daemon-fluxmaster.png', proj: 'psychic', p: '#ec4899', s: '#2563eb', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-blue-scribes':          { label: "Tzeentch The Blue Scribes", heightMm: 48, sprite: 'assets/sprites/daemon-blue-scribes.png', proj: 'psychic', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-hellflayers':           { label: "Slaanesh Hellflayers Chariot", heightMm: 66, sprite: 'assets/sprites/daemon-hellflayers.png', proj: 'psychic', p: '#a855f7', s: '#3b0764', t: '#cbd5e1', g: '#e879f9', draw: (u) => drawGladiatorHoverTank(u) },
    'daemon-tormentbringer':        { label: "Slaanesh Tormentbringer on Exalted Chariot", heightMm: 78, sprite: 'assets/sprites/daemon-tormentbringer.png', proj: 'psychic', p: '#a855f7', s: '#3b0764', t: '#eab308', g: '#e879f9', draw: (u) => drawGladiatorHoverTank(u) },
    'daemon-tranceweaver':          { label: "Slaanesh Tranceweaver (Herald)", heightMm: 40, sprite: 'assets/sprites/daemon-tranceweaver.png', proj: 'psychic', p: '#a855f7', s: '#3b0764', t: '#e879f9', g: '#f0abfc', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'daemon-exalted-flamer':        { label: "Tzeentch Exalted Flamer", heightMm: 56, sprite: 'assets/sprites/daemon-exalted-flamer.png', proj: 'flamer', p: '#2563eb', s: '#ec4899', t: '#f97316', g: '#38bdf8', draw: (u) => drawAvatarKhaine(u) },
    'daemon-karanak':               { label: "Khorne Karanak (Three-Headed Hound)", heightMm: 48, sprite: 'assets/sprites/daemon-karanak.png', proj: 'flamer', p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#f97316', draw: (u) => drawTyranidMonster(u, {}) },
    'daemon-poxbringer':            { label: "Nurgle Poxbringer (Herald)", heightMm: 42, sprite: 'assets/sprites/daemon-poxbringer.png', proj: 'psychic', p: '#65a30d', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-sloppity-bilepiper':    { label: "Nurgle Sloppity Bilepiper", heightMm: 42, sprite: 'assets/sprites/daemon-sloppity-bilepiper.png', proj: 'psychic', p: '#65a30d', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-spoilpox-scrivener':    { label: "Nurgle Spoilpox Scrivener", heightMm: 42, sprite: 'assets/sprites/daemon-spoilpox-scrivener.png', proj: 'psychic', p: '#65a30d', s: '#365314', t: '#b45309', g: '#a3e635', draw: (u) => drawLightInfantry(u, {}) },
    'daemon-rendmaster':            { label: "Khorne Rendmaster on Blood Throne", heightMm: 88, sprite: 'assets/sprites/daemon-rendmaster.png', proj: 'flamer', p: '#b91c1c', s: '#450a0a', t: '#eab308', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'custodes-sentinel-guard':      { label: "Custodes Sentinel Guard Sodality", heightMm: 50, sprite: 'assets/sprites/custodes-sentinel-guard.png', proj: 'bolter', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-aquilon-gauntlet':    { label: "Custodes Aquilon (Solarite Gauntlets)", heightMm: 54, sprite: 'assets/sprites/custodes-aquilon-gauntlet.png', proj: 'plasma', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { allarus: true, weapon: 'axe', helm: '#d97706', glowHex: '#38bdf8' }) },
    'custodes-aquilon-talons':      { label: "Custodes Aquilon (Solarite Talons)", heightMm: 54, sprite: 'assets/sprites/custodes-aquilon-talons.png', proj: 'flamer', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { allarus: true, weapon: 'axe', helm: '#d97706', glowHex: '#38bdf8' }) },
    'custodes-wardens':             { label: "Adeptus Custodes Wardens", heightMm: 50, sprite: 'assets/sprites/custodes-wardens.png', proj: 'bolter', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-ares-gunship':        { label: "Adeptus Custodes Ares Gunship", heightMm: 142, sprite: 'assets/sprites/custodes-ares-gunship.png', proj: 'lascannon', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-caladius-annihilator':{ label: "Caladius Annihilator Grav-Tank", heightMm: 94, sprite: 'assets/sprites/custodes-caladius-annihilator.png', proj: 'lascannon', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-coronus':             { label: "Adeptus Custodes Coronus Grav-Carrier", heightMm: 102, sprite: 'assets/sprites/custodes-coronus.png', proj: 'lascannon', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-pallas':              { label: "Adeptus Custodes Pallas Grav-Attack", heightMm: 76, sprite: 'assets/sprites/custodes-pallas.png', proj: 'lascannon', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'custodes-gyrfalcon':           { label: "Custodes Gyrfalcon Jetbike Sodality", heightMm: 62, sprite: 'assets/sprites/custodes-gyrfalcon.png', proj: 'lascannon', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-sc-jetbike':          { label: "Shield-Captain on Dawneagle Jetbike", heightMm: 64, sprite: 'assets/sprites/custodes-sc-jetbike.png', proj: 'bolter', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-knight-centura':      { label: "Sisters of Silence Knight-Centura", heightMm: 38, sprite: 'assets/sprites/custodes-knight-centura.png', proj: 'bolter', p: '#b45309', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'custodes-vigilators':          { label: "Sisters of Silence Vigilator Squad", heightMm: 36, sprite: 'assets/sprites/custodes-vigilators.png', proj: 'bolter', p: '#b45309', s: '#334155', t: '#fef08a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'custodes-witchseekers':        { label: "Sisters of Silence Witchseeker Squad", heightMm: 36, sprite: 'assets/sprites/custodes-witchseekers.png', proj: 'flamer', p: '#b45309', s: '#334155', t: '#fef08a', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'custodes-shield-captain':      { label: "Adeptus Custodes Shield-Captain", heightMm: 52, sprite: 'assets/sprites/custodes-shield-captain.png', proj: 'melta', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-sc-allarus':          { label: "Shield-Captain in Allarus Terminator", heightMm: 56, sprite: 'assets/sprites/custodes-sc-allarus.png', proj: 'bolter', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { allarus: true, weapon: 'axe', helm: '#d97706', glowHex: '#38bdf8' }) },
    'custodes-venatari-lances':     { label: "Custodes Venatari (Verutum Lances)", heightMm: 56, sprite: 'assets/sprites/custodes-venatari-lances.png', proj: 'bolter', p: '#d97706', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'admech-hastarii-exterm':       { label: "AdMech Hastarii Exterminators", heightMm: 38, sprite: 'assets/sprites/admech-hastarii-exterm.png', proj: 'plasma', p: '#c2410c', s: '#475569', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-hastarii-fusil':        { label: "AdMech Hastarii Fusiliers", heightMm: 36, sprite: 'assets/sprites/admech-hastarii-fusil.png', proj: 'lascannon', p: '#c2410c', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-vanguard':              { label: "AdMech Skitarii Vanguard", heightMm: 32, sprite: 'assets/sprites/admech-vanguard.png', proj: 'plasma', p: '#c2410c', s: '#475569', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-thulia-ghuld':          { label: "AdMech Tech-Priest Thulia Ghuld", heightMm: 72, sprite: 'assets/sprites/admech-thulia-ghuld.png', proj: 'arc', p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-kataphron-dest':        { label: "AdMech Kataphron Destroyers", heightMm: 56, sprite: 'assets/sprites/admech-kataphron-dest.png', proj: 'plasma', p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawKataphron(u) },
    'admech-archaeopter-fusilave':  { label: "AdMech Archaeopter Fusilave Bomber", heightMm: 116, sprite: 'assets/sprites/admech-archaeopter-fusilave.png', proj: 'artillery', p: '#c2410c', s: '#475569', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'admech-archaeopter-transvector':{ label: "AdMech Archaeopter Transvector", heightMm: 116, sprite: 'assets/sprites/admech-archaeopter-transvector.png', proj: 'bolter', p: '#c2410c', s: '#475569', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'admech-fulgurite':             { label: "AdMech Fulgurite Electro-Priests", heightMm: 35, sprite: 'assets/sprites/admech-fulgurite.png', proj: 'arc', p: '#c2410c', s: '#475569', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'admech-datasmith':             { label: "AdMech Cybernetica Datasmith", heightMm: 38, sprite: 'assets/sprites/admech-datasmith.png', proj: 'plasma', p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-technoarcheologist':    { label: "AdMech Technoarcheologist", heightMm: 36, sprite: 'assets/sprites/admech-technoarcheologist.png', proj: 'arc', p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-dragoon-jezzail':       { label: "Sydonian Dragoons (Radium Jezzails)", heightMm: 78, sprite: 'assets/sprites/admech-dragoon-jezzail.png', proj: 'lascannon', p: '#c2410c', s: '#334155', t: '#eab308', g: '#22c55e', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'admech-dragoon-lance':         { label: "Sydonian Dragoons (Taser Lances)", heightMm: 78, sprite: 'assets/sprites/admech-dragoon-lance.png', proj: 'arc', p: '#c2410c', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'admech-skorpius-disint':       { label: "AdMech Skorpius Disintegrator", heightMm: 90, sprite: 'assets/sprites/admech-skorpius-disint.png', proj: 'artillery', p: '#c2410c', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'admech-skorpius-dunerider':    { label: "AdMech Skorpius Dunerider", heightMm: 84, sprite: 'assets/sprites/admech-skorpius-dunerider.png', proj: 'dakka', p: '#c2410c', s: '#334155', t: '#eab308', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'admech-pteraxii-sky':          { label: "AdMech Pteraxii Skystalkers", heightMm: 46, sprite: 'assets/sprites/admech-pteraxii-sky.png', proj: 'bolter', p: '#c2410c', s: '#78350f', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-pteraxii-steryl':       { label: "AdMech Pteraxii Sterylizors", heightMm: 46, sprite: 'assets/sprites/admech-pteraxii-steryl.png', proj: 'flamer', p: '#c2410c', s: '#78350f', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-sicarian-infilt':       { label: "AdMech Sicarian Infiltrators", heightMm: 42, sprite: 'assets/sprites/admech-sicarian-infilt.png', proj: 'arc', p: '#c2410c', s: '#334155', t: '#cbd5e1', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'admech-sulphurhounds':         { label: "AdMech Serberys Sulphurhounds", heightMm: 54, sprite: 'assets/sprites/admech-sulphurhounds.png', proj: 'flamer', p: '#c2410c', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, { skitarii: true, cloak: true }) },
    'am-cadian-hwt':                { label: "Astra Militarum Cadian Heavy Weapons Squad", heightMm: 34, sprite: 'assets/sprites/am-cadian-hwt.png', proj: 'lascannon', p: '#4d7c0f', s: '#78716c', t: '#a3e635', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'am-cadian-recon':              { label: "Astra Militarum Cadian Recon Squad", heightMm: 32, sprite: 'assets/sprites/am-cadian-recon.png', proj: 'lascannon', p: '#4d7c0f', s: '#78716c', t: '#a3e635', g: '#22c55e', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-rogal-dorn-cmd':            { label: "Astra Militarum Rogal Dorn Commander", heightMm: 102, sprite: 'assets/sprites/am-rogal-dorn-cmd.png', proj: 'artillery', p: '#3f6212', s: '#1e293b', t: '#d9f99d', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-scout-sentinel':            { label: "Astra Militarum Scout Sentinel", heightMm: 74, sprite: 'assets/sprites/am-scout-sentinel.png', proj: 'lascannon', p: '#4d7c0f', s: '#334155', t: '#a3e635', g: '#f59e0b', draw: (u) => drawArmigerWalker(u, { glowHex: '#38bdf8' }) },
    'am-fob':                       { label: "Astra Militarum Field Ordnance Battery", heightMm: 54, sprite: 'assets/sprites/am-fob.png', proj: 'artillery', p: '#4d7c0f', s: '#78716c', t: '#a3e635', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-avenger':                   { label: "Astra Militarum Avenger Strike Fighter", heightMm: 116, sprite: 'assets/sprites/am-avenger.png', proj: 'dakka', p: '#475569', s: '#334155', t: '#94a3b8', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'am-castellan':                 { label: "Astra Militarum Cadian Castellan", heightMm: 35, sprite: 'assets/sprites/am-castellan.png', proj: 'plasma', p: '#4d7c0f', s: '#78716c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-commissar-graves-foot':     { label: "Commissar Graves on Foot", heightMm: 36, sprite: 'assets/sprites/am-commissar-graves-foot.png', proj: 'bolter', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-catachan-cmd':              { label: "Catachan Command Squad", heightMm: 34, sprite: 'assets/sprites/am-catachan-cmd.png', proj: 'bolter', p: '#4d7c0f', s: '#78350f', t: '#ef4444', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'am-krieg-cmd':                 { label: "Death Korps of Krieg Command Squad", heightMm: 34, sprite: 'assets/sprites/am-krieg-cmd.png', proj: 'bolter', p: '#475569', s: '#1e293b', t: '#94a3b8', g: '#ef4444', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-catachan-hwt':              { label: "Catachan Heavy Weapons Squad", heightMm: 34, sprite: 'assets/sprites/am-catachan-hwt.png', proj: 'dakka', p: '#4d7c0f', s: '#78350f', t: '#ef4444', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'am-centaur':                   { label: "Astra Militarum Centaur RSV", heightMm: 66, sprite: 'assets/sprites/am-centaur.png', proj: 'dakka', p: '#4d7c0f', s: '#334155', t: '#a3e635', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-hippogriff':                { label: "Astra Militarum Hippogriff AFV", heightMm: 76, sprite: 'assets/sprites/am-hippogriff.png', proj: 'lascannon', p: '#4d7c0f', s: '#334155', t: '#a3e635', g: '#f59e0b', draw: (u) => drawTankChassis(u, {}) },
    'am-commissar-graves-tank':     { label: "Commissar Graves Command Tank", heightMm: 90, sprite: 'assets/sprites/am-commissar-graves-tank.png', proj: 'artillery', p: '#3f6212', s: '#18181b', t: '#ef4444', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-krieg-engineers':           { label: "Death Korps Krieg Combat Engineers", heightMm: 33, sprite: 'assets/sprites/am-krieg-engineers.png', proj: 'artillery', p: '#475569', s: '#1e293b', t: '#94a3b8', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-krieg-hwt':                 { label: "Death Korps Krieg Heavy Weapons Squad", heightMm: 34, sprite: 'assets/sprites/am-krieg-hwt.png', proj: 'flamer', p: '#475569', s: '#1e293b', t: '#94a3b8', g: '#f97316', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-tempestus-cmd':             { label: "Militarum Tempestus Command Squad", heightMm: 36, sprite: 'assets/sprites/am-tempestus-cmd.png', proj: 'plasma', p: '#1e3a8a', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { cloak: true }) },
    'am-taurox-prime':              { label: "Astra Militarum Taurox Prime", heightMm: 82, sprite: 'assets/sprites/am-taurox-prime.png', proj: 'dakka', p: '#1e3a8a', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ork-bannernob':                { label: "Ork Bannernob (Waaagh! Banner)", heightMm: 48, sprite: 'assets/sprites/ork-bannernob.png', proj: 'dakka', p: '#15803d', s: '#991b1b', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { klaw: true }) },
    'ork-nazdreg':                  { label: "Ork Warlord Nazdreg Ug Urdgrub", heightMm: 56, sprite: 'assets/sprites/ork-nazdreg.png', proj: 'plasma', p: '#eab308', s: '#18181b', t: '#16a34a', g: '#38bdf8', draw: (u) => drawOrkModel(u, { mega: true, klaw: true }) },
    'ork-big-mek-mega':             { label: "Ork Big Mek in Mega Armour", heightMm: 52, sprite: 'assets/sprites/ork-big-mek-mega.png', proj: 'plasma', p: '#15803d', s: '#334155', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawOrkModel(u, { mega: true, klaw: true }) },
    'ork-warboss-mega':             { label: "Ork Warboss in Mega Armour", heightMm: 58, sprite: 'assets/sprites/ork-warboss-mega.png', proj: 'dakka', p: '#b91c1c', s: '#15803d', t: '#eab308', g: '#ef4444', draw: (u) => drawOrkModel(u, { mega: true, klaw: true }) },
    'ork-mek':                      { label: "Ork Mek (Kustom Mega-Slugga)", heightMm: 40, sprite: 'assets/sprites/ork-mek.png', proj: 'plasma', p: '#15803d', s: '#334155', t: '#f59e0b', g: '#38bdf8', draw: (u) => drawOrkModel(u, {}) },
    'ork-dakkarig':                 { label: "Ork Big Mek Dakkarig", heightMm: 86, sprite: 'assets/sprites/ork-dakkarig.png', proj: 'dakka', p: '#b91c1c', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-bigboss':                  { label: "Ork Bigboss", heightMm: 54, sprite: 'assets/sprites/ork-bigboss.png', proj: 'flamer', p: '#15803d', s: '#991b1b', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true, klaw: true }) },
    'ork-zodgrod':                  { label: "Ork Zodgrod Wortsnagga", heightMm: 46, sprite: 'assets/sprites/ork-zodgrod.png', proj: 'arc', p: '#15803d', s: '#78350f', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawOrkModel(u, { boss: true, klaw: true }) },
    'ork-gunwagon':                 { label: "Ork Gunwagon", heightMm: 96, sprite: 'assets/sprites/ork-gunwagon.png', proj: 'artillery', p: '#b91c1c', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ork-warbuggy':                 { label: "Ork Warbuggies", heightMm: 64, sprite: 'assets/sprites/ork-warbuggy.png', proj: 'dakka', p: '#b91c1c', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ork-beastboss-squig':          { label: "Ork Beastboss on Squigosaur", heightMm: 84, sprite: 'assets/sprites/ork-beastboss-squig.png', proj: 'dakka', p: '#b91c1c', s: '#15803d', t: '#f59e0b', g: '#ef4444', draw: (u) => drawOrkModel(u, { boss: true, klaw: true }) },
    'ork-big-mek':                  { label: "Ork Big Mek (Shokk-Boosta)", heightMm: 48, sprite: 'assets/sprites/ork-big-mek.png', proj: 'plasma', p: '#15803d', s: '#334155', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawOrkModel(u, { klaw: true }) },
    'ork-blitza-bommer':            { label: "Ork Blitza-Bommer", heightMm: 112, sprite: 'assets/sprites/ork-blitza-bommer.png', proj: 'artillery', p: '#dc2626', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-burna-bommer':             { label: "Ork Burna-Bommer", heightMm: 112, sprite: 'assets/sprites/ork-burna-bommer.png', proj: 'flamer', p: '#dc2626', s: '#ea580c', t: '#facc15', g: '#f97316', draw: (u) => drawDeffDread(u) },
    'ork-wazbom-blastajet':         { label: "Ork Wazbom Blastajet", heightMm: 114, sprite: 'assets/sprites/ork-wazbom-blastajet.png', proj: 'plasma', p: '#2563eb', s: '#334155', t: '#facc15', g: '#38bdf8', draw: (u) => drawDeffDread(u) },
    'ork-red-gobbo-squigmobile':    { label: "Da Red Gobbo's Squigmobile", heightMm: 48, sprite: 'assets/sprites/ork-red-gobbo-squigmobile.png', proj: 'artillery', p: '#dc2626', s: '#15803d', t: '#facc15', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'ork-wartrakk':                 { label: "Ork Wartrakks", heightMm: 62, sprite: 'assets/sprites/ork-wartrakk.png', proj: 'artillery', p: '#b91c1c', s: '#334155', t: '#facc15', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'ork-wazdakka':                 { label: "Ork Wazdakka Gutsmek", heightMm: 64, sprite: 'assets/sprites/ork-wazdakka.png', proj: 'dakka', p: '#dc2626', s: '#15803d', t: '#facc15', g: '#f97316', draw: (u) => drawOrkModel(u, { boss: true, klaw: true }) },
    'ork-painboss':                 { label: "Ork Painboss (Beast Snagga)", heightMm: 48, sprite: 'assets/sprites/ork-painboss.png', proj: 'dakka', p: '#15803d', s: '#78350f', t: '#f8fafc', g: '#ef4444', draw: (u) => drawOrkModel(u, { klaw: true }) },
    'nec-macrocytes':               { label: "Necron Canoptek Macrocytes", heightMm: 38, sprite: 'assets/sprites/nec-macrocytes.png', proj: 'gauss', p: '#64748b', s: '#334155', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-tomb-crawlers':            { label: "Necron Canoptek Tomb Crawlers", heightMm: 48, sprite: 'assets/sprites/nec-tomb-crawlers.png', proj: 'gauss', p: '#64748b', s: '#78350f', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-nekrosor-ammentar':        { label: "Necron Nekrosor Ammentar", heightMm: 68, sprite: 'assets/sprites/nec-nekrosor-ammentar.png', proj: 'gauss', p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-flayed-ones':              { label: "Necron Flayed Ones", heightMm: 38, sprite: 'assets/sprites/nec-flayed-ones.png', proj: 'gauss', p: '#64748b', s: '#78350f', t: '#cbd5e1', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'nec-skorpekh-lord':            { label: "Necron Skorpekh Lord", heightMm: 68, sprite: 'assets/sprites/nec-skorpekh-lord.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-annihilation-barge':       { label: "Necron Annihilation Barge", heightMm: 86, sprite: 'assets/sprites/nec-annihilation-barge.png', proj: 'gauss', p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-reanimator':               { label: "Necron Canoptek Reanimator", heightMm: 96, sprite: 'assets/sprites/nec-reanimator.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-triarch-stalker':          { label: "Necron Triarch Stalker", heightMm: 88, sprite: 'assets/sprites/nec-triarch-stalker.png', proj: 'melta', p: '#475569', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-ophydian':                 { label: "Necron Ophydian Destroyers", heightMm: 56, sprite: 'assets/sprites/nec-ophydian.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-convergence':              { label: "Necron Convergence of Dominion", heightMm: 108, sprite: 'assets/sprites/nec-convergence.png', proj: 'gauss', p: '#1e293b', s: '#0f172a', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-obelisk':                  { label: "Necron Obelisk", heightMm: 158, sprite: 'assets/sprites/nec-obelisk.png', proj: 'gauss', p: '#1e293b', s: '#0f172a', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-tesseract-vault':          { label: "Necron Tesseract Vault", heightMm: 172, sprite: 'assets/sprites/nec-tesseract-vault.png', proj: 'gauss', p: '#1e293b', s: '#0f172a', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-night-scythe':             { label: "Necron Night Scythe", heightMm: 118, sprite: 'assets/sprites/nec-night-scythe.png', proj: 'gauss', p: '#475569', s: '#0f172a', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-geomancer':                { label: "Necron Geomancer (Cryptek)", heightMm: 48, sprite: 'assets/sprites/nec-geomancer.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-psychomancer':             { label: "Necron Psychomancer (Cryptek)", heightMm: 50, sprite: 'assets/sprites/nec-psychomancer.png', proj: 'psychic', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-lokhust-dest':             { label: "Necron Lokhust Destroyers", heightMm: 54, sprite: 'assets/sprites/nec-lokhust-dest.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-lokhust-lord':             { label: "Necron Lokhust Lord", heightMm: 60, sprite: 'assets/sprites/nec-lokhust-lord.png', proj: 'gauss', p: '#eab308', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'nec-tomb-blades':              { label: "Necron Tomb Blades", heightMm: 48, sprite: 'assets/sprites/nec-tomb-blades.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { ark: true }) },
    'nec-lychguard':                { label: "Necron Lychguard (Dispersion Shield)", heightMm: 44, sprite: 'assets/sprites/nec-lychguard.png', proj: 'gauss', p: '#eab308', s: '#334155', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-overlord-shroud':          { label: "Necron Overlord (Translocation Shroud)", heightMm: 50, sprite: 'assets/sprites/nec-overlord-shroud.png', proj: 'gauss', p: '#eab308', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'nec-royal-warden':             { label: "Necron Royal Warden", heightMm: 42, sprite: 'assets/sprites/nec-royal-warden.png', proj: 'gauss', p: '#94a3b8', s: '#334155', t: '#eab308', g: '#10b981', draw: (u) => drawNecronChassis(u, {}) },
    'nec-praetorians':              { label: "Necron Triarch Praetorians", heightMm: 48, sprite: 'assets/sprites/nec-praetorians.png', proj: 'gauss', p: '#94a3b8', s: '#334155', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, {}) },
    'sm-company-heroes':            { label: "Space Marine Company Heroes", heightMm: 44, sprite: 'assets/sprites/sm-company-heroes.png', proj: 'bolter', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-damned-legion':             { label: "Space Marine Damned Legionnaires", heightMm: 42, sprite: 'assets/sprites/sm-damned-legion.png', proj: 'flamer', p: '#18181b', s: '#f8fafc', t: '#f97316', g: '#facc15', draw: (u) => drawPowerArmourMarine(u, { weapon: 'flamer', glowHex: '#f97316' }) },
    'sm-wardens-ultramar':          { label: "Space Marine Wardens of Ultramar", heightMm: 46, sprite: 'assets/sprites/sm-wardens-ultramar.png', proj: 'bolter', p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-eradicator-hb':             { label: "Eradicator Squad with Heavy Bolters", heightMm: 45, sprite: 'assets/sprites/sm-eradicator-hb.png', proj: 'bolter', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-invictor':                  { label: "Space Marine Invictor Tactical Warsuit", heightMm: 92, sprite: 'assets/sprites/sm-invictor.png', proj: 'flamer', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawDreadnoughtChassis(u, {}) },
    'sm-aethon-shaan':              { label: "Raven Guard Chapter Master Aethon Shaan", heightMm: 48, sprite: 'assets/sprites/sm-aethon-shaan.png', proj: 'bolter', p: '#18181b', s: '#f8fafc', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'chainsword', glowHex: '#ef4444' }) },
    'sm-heavy-intercessor':         { label: "Space Marine Heavy Intercessor Squad", heightMm: 45, sprite: 'assets/sprites/sm-heavy-intercessor.png', proj: 'bolter', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-bladeguard-ancient':        { label: "Space Marine Bladeguard Ancient", heightMm: 48, sprite: 'assets/sprites/sm-bladeguard-ancient.png', proj: 'bolter', p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-caanok-var':                { label: "Iron Hands Captain Caanok Var", heightMm: 50, sprite: 'assets/sprites/sm-caanok-var.png', proj: 'bolter', p: '#18181b', s: '#94a3b8', t: '#cbd5e1', g: '#ef4444', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'sm-apothecary-biologis':       { label: "Space Marine Apothecary Biologis", heightMm: 46, sprite: 'assets/sprites/sm-apothecary-biologis.png', proj: 'bolter', p: '#f8fafc', s: '#dc2626', t: '#94a3b8', g: '#22c55e', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-vanguard-vets':             { label: "Vanguard Veteran Squad with Jump Packs", heightMm: 48, sprite: 'assets/sprites/sm-vanguard-vets.png', proj: 'bolter', p: '#2563eb', s: '#eab308', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-cato-sicarius':             { label: "Ultramarines Captain Cato Sicarius", heightMm: 46, sprite: 'assets/sprites/sm-cato-sicarius.png', proj: 'plasma', p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-captain-bike':              { label: "Space Marine Captain on Bike", heightMm: 58, sprite: 'assets/sprites/sm-captain-bike.png', proj: 'bolter', p: '#1d4ed8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-chaplain-jump':             { label: "Space Marine Chaplain with Jump Pack", heightMm: 48, sprite: 'assets/sprites/sm-chaplain-jump.png', proj: 'melta', p: '#18181b', s: '#f8fafc', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-judiciar':                  { label: "Space Marine Judiciar", heightMm: 44, sprite: 'assets/sprites/sm-judiciar.png', proj: 'bolter', p: '#18181b', s: '#78350f', t: '#eab308', g: '#f59e0b', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'sm-incursors':                 { label: "Space Marine Incursor Squad", heightMm: 40, sprite: 'assets/sprites/sm-incursors.png', proj: 'bolter', p: '#2563eb', s: '#1e3a8a', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-infiltrators':              { label: "Space Marine Infiltrator Squad", heightMm: 40, sprite: 'assets/sprites/sm-infiltrators.png', proj: 'bolter', p: '#2563eb', s: '#1e3a8a', t: '#94a3b8', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-feirros':                   { label: "Iron Hands Iron Father Feirros", heightMm: 48, sprite: 'assets/sprites/sm-feirros.png', proj: 'bolter', p: '#18181b', s: '#94a3b8', t: '#cbd5e1', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { gravis: true, weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-librarian-phobos':          { label: "Space Marine Librarian in Phobos Armour", heightMm: 44, sprite: 'assets/sprites/sm-librarian-phobos.png', proj: 'psychic', p: '#1e3a8a', s: '#334155', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'plasma', glowHex: '#38bdf8' }) },
    'sm-librarian-term':            { label: "Space Marine Librarian in Terminator Armour", heightMm: 50, sprite: 'assets/sprites/sm-librarian-term.png', proj: 'psychic', p: '#1e3a8a', s: '#172554', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, { glowHex: '#38bdf8' }) },
    'sm-lieutenant-phobos':         { label: "Space Marine Lieutenant in Phobos Armour", heightMm: 42, sprite: 'assets/sprites/sm-lieutenant-phobos.png', proj: 'bolter', p: '#2563eb', s: '#991b1b', t: '#f8fafc', g: '#ef4444', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-lieutenant-combi':          { label: "Space Marine Lieutenant with Combi-Weapon", heightMm: 42, sprite: 'assets/sprites/sm-lieutenant-combi.png', proj: 'flamer', p: '#2563eb', s: '#334155', t: '#e7e5e4', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, { weapon: 'bolter', glowHex: '#38bdf8' }) },
    'sm-suboden-khan':              { label: "White Scars Captain Suboden Khan", heightMm: 58, sprite: 'assets/sprites/sm-suboden-khan.png', proj: 'dakka', p: '#f8fafc', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, { weapon: 'shield-sword', glowHex: '#38bdf8' }) },
    'ael-war-walker':               { label: "Aeldari War Walkers", heightMm: 88, sprite: 'assets/sprites/ael-war-walker.png', proj: 'brightlance', p: '#e7e5e4', s: '#dc2626', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'ael-wraithblades':             { label: "Aeldari Wraithblades (Ghostaxe & Shield)", heightMm: 50, sprite: 'assets/sprites/ael-wraithblades.png', proj: 'brightlance', p: '#e7e5e4', s: '#dc2626', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawWraithguard(u) },
    'ael-kharseth':                 { label: "Aeldari Corsair Void-Psyker Kharseth", heightMm: 42, sprite: 'assets/sprites/ael-kharseth.png', proj: 'psychic', p: '#0f766e', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-prince-yriel':             { label: "Aeldari Prince Yriel of Iyanden", heightMm: 44, sprite: 'assets/sprites/ael-prince-yriel.png', proj: 'brightlance', p: '#eab308', s: '#1d4ed8', t: '#dc2626', g: '#facc15', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-storm-guardians':          { label: "Aeldari Storm Guardians", heightMm: 34, sprite: 'assets/sprites/ael-storm-guardians.png', proj: 'flamer', p: '#dc2626', s: '#18181b', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'ael-visarch':                  { label: "Aeldari The Visarch (Sword of Ynnead)", heightMm: 44, sprite: 'assets/sprites/ael-visarch.png', proj: 'brightlance', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'ael-asurmen':                  { label: "Aeldari Phoenix Lord Asurmen", heightMm: 46, sprite: 'assets/sprites/ael-asurmen.png', proj: 'brightlance', p: '#1d4ed8', s: '#f8fafc', t: '#eab308', g: '#facc15', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-autarch-wayleaper':        { label: "Aeldari Autarch Wayleaper", heightMm: 48, sprite: 'assets/sprites/ael-autarch-wayleaper.png', proj: 'melta', p: '#dc2626', s: '#f8fafc', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-skyreavers':               { label: "Aeldari Corsair Skyreavers", heightMm: 46, sprite: 'assets/sprites/ael-skyreavers.png', proj: 'brightlance', p: '#0f766e', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-clanblade':                { label: "Aeldari Exodite Clanblade (Drakesteed)", heightMm: 58, sprite: 'assets/sprites/ael-clanblade.png', proj: 'brightlance', p: '#15803d', s: '#e7e5e4', t: '#eab308', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-dragon-knights':           { label: "Aeldari Exodite Dragon Knights", heightMm: 60, sprite: 'assets/sprites/ael-dragon-knights.png', proj: 'lascannon', p: '#15803d', s: '#eab308', t: '#dc2626', g: '#f97316', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-leystalker':               { label: "Aeldari Exodite Leystalker (Drakesteed)", heightMm: 58, sprite: 'assets/sprites/ael-leystalker.png', proj: 'lascannon', p: '#15803d', s: '#78350f', t: '#e7e5e4', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-stonesinger':              { label: "Aeldari Exodite Stonesinger (Drakesteed)", heightMm: 58, sprite: 'assets/sprites/ael-stonesinger.png', proj: 'psychic', p: '#e7e5e4', s: '#15803d', t: '#eab308', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-voidreavers':              { label: "Aeldari Corsair Voidreavers", heightMm: 35, sprite: 'assets/sprites/ael-voidreavers.png', proj: 'brightlance', p: '#0f766e', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-hemlock':                  { label: "Aeldari Hemlock Wraithfighter", heightMm: 116, sprite: 'assets/sprites/ael-hemlock.png', proj: 'psychic', p: '#18181b', s: '#e7e5e4', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-shadow-weaver':            { label: "Aeldari Shadow Weaver Platform", heightMm: 54, sprite: 'assets/sprites/ael-shadow-weaver.png', proj: 'artillery', p: '#e7e5e4', s: '#dc2626', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-vibro-cannon':             { label: "Aeldari Vibro Cannon Platform", heightMm: 54, sprite: 'assets/sprites/ael-vibro-cannon.png', proj: 'brightlance', p: '#e7e5e4', s: '#1d4ed8', t: '#a855f7', g: '#c084fc', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-starfangs':                { label: "Aeldari Corsair Starfangs", heightMm: 64, sprite: 'assets/sprites/ael-starfangs.png', proj: 'brightlance', p: '#0f766e', s: '#1e293b', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-vyper':                    { label: "Aeldari Vypers", heightMm: 64, sprite: 'assets/sprites/ael-vyper.png', proj: 'brightlance', p: '#dc2626', s: '#18181b', t: '#f8fafc', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-spiritseer':               { label: "Aeldari Spiritseer", heightMm: 38, sprite: 'assets/sprites/ael-spiritseer.png', proj: 'psychic', p: '#e7e5e4', s: '#eab308', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-warlock':                  { label: "Aeldari Warlock", heightMm: 38, sprite: 'assets/sprites/ael-warlock.png', proj: 'psychic', p: '#dc2626', s: '#e7e5e4', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-warlock-conclave':         { label: "Aeldari Warlock Conclave", heightMm: 40, sprite: 'assets/sprites/ael-warlock-conclave.png', proj: 'psychic', p: '#18181b', s: '#e7e5e4', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-warlock-skyrunner':        { label: "Aeldari Warlock Skyrunners", heightMm: 56, sprite: 'assets/sprites/ael-warlock-skyrunner.png', proj: 'psychic', p: '#18181b', s: '#e7e5e4', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { eldar: true }) },
    'ael-lhykhis':                  { label: "Aeldari Phoenix Lord Lhykhis", heightMm: 46, sprite: 'assets/sprites/ael-lhykhis.png', proj: 'brightlance', p: '#dc2626', s: '#18181b', t: '#f8fafc', g: '#ef4444', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'ael-phantom-titan':            { label: "Aeldari Phantom Titan", heightMm: 235, sprite: 'assets/sprites/ael-phantom-titan.png', proj: 'brightlance', p: '#e7e5e4', s: '#1d4ed8', t: '#eab308', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'ael-revenant-titan':           { label: "Aeldari Revenant Titan", heightMm: 195, sprite: 'assets/sprites/ael-revenant-titan.png', proj: 'brightlance', p: '#f8fafc', s: '#dc2626', t: '#eab308', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'ael-wraithknight-glaive':      { label: "Aeldari Wraithknight with Ghostglaive", heightMm: 175, sprite: 'assets/sprites/ael-wraithknight-glaive.png', proj: 'brightlance', p: '#e7e5e4', s: '#dc2626', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawWraithlord(u) },
    'ael-voidweaver':               { label: "Harlequins Voidweaver", heightMm: 76, sprite: 'assets/sprites/ael-voidweaver.png', proj: 'brightlance', p: '#1d4ed8', s: '#db2777', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-troupe-master':            { label: "Harlequins Troupe Master", heightMm: 38, sprite: 'assets/sprites/ael-troupe-master.png', proj: 'melta', p: '#1d4ed8', s: '#db2777', t: '#eab308', g: '#f472b6', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },

    // v5.1.0 Sheet 103: Seraptek Heavy Construct (Synaptic Obliterators), 7 Restored Matched Play Units & Kratos Tank (9 -> 912 total!)
    'nec-seraptek-synaptic':        { label: "Necron Seraptek Heavy Construct (Synaptic Obliterators)", heightMm: 210, sprite: 'assets/sprites/nec-seraptek-synaptic.png', proj: 'gauss', p: '#64748b', s: '#1e293b', t: '#10b981', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'am-aegis-defence-line':        { label: "Astra Militarum Aegis Defence Line", heightMm: 46, sprite: 'assets/sprites/am-aegis-defence-line.png', proj: 'lasgun', p: '#4d7c0f', s: '#78716c', t: '#eab308', g: '#a3e635', draw: (u) => drawTankChassis(u, {}) },
    'am-cyclops':                   { label: "Astra Militarum Cyclops Demolition Vehicle", heightMm: 38, sprite: 'assets/sprites/am-cyclops.png', proj: 'artillery', p: '#4d7c0f', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'daemon-feculent-gnarlmaw':     { label: "Chaos Daemons Feculent Gnarlmaw", heightMm: 105, sprite: 'assets/sprites/daemon-feculent-gnarlmaw.png', proj: 'acidpsychic', p: '#4d7c0f', s: '#78350f', t: '#a3e635', g: '#84cc16', draw: (u) => drawTyranidMonster(u, {}) },
    'daemon-skull-altar':           { label: "Chaos Daemons Skull Altar", heightMm: 112, sprite: 'assets/sprites/daemon-skull-altar.png', proj: 'flamer', p: '#991b1b', s: '#18181b', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'tau-tidewall-shieldline':      { label: "T'au Empire Tidewall Shieldline", heightMm: 62, sprite: 'assets/sprites/tau-tidewall-shieldline.png', proj: 'pulse', p: '#f8fafc', s: '#d97706', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'tyr-mucolid-spores':           { label: "Tyranid Mucolid Spores", heightMm: 66, sprite: 'assets/sprites/tyr-mucolid-spores.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#22c55e', g: '#a3e635', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-spore-mines':              { label: "Tyranid Spore Mines", heightMm: 36, sprite: 'assets/sprites/tyr-spore-mines.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#22c55e', g: '#a3e635', draw: (u) => drawTermagant(u) },
    'sm-kratos':                    { label: "Space Marine Kratos Heavy Assault Tank", heightMm: 110, sprite: 'assets/sprites/sm-kratos.png', proj: 'artillery', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, { dorn: true }) },

    // v5.2.0 Official GW Chaos Titan Legions (4 Legio Mortis / Black Legion God-Machines -> 916 total!)
    'chaos-warhound-titan':         { label: "Chaos Warhound Titan (Legio Mortis)", heightMm: 215, sprite: 'assets/sprites/chaos-warhound-titan.png', proj: 'plasma', p: '#7f1d1d', s: '#18181b', t: '#b45309', g: '#22c55e', draw: (u) => drawKnightPaladin(u) },
    'chaos-reaver-titan':           { label: "Chaos Reaver Titan (Black Legion)", heightMm: 255, sprite: 'assets/sprites/chaos-reaver-titan.png', proj: 'lascannon', p: '#27272a', s: '#3b0764', t: '#b45309', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'chaos-warbringer-titan':       { label: "Chaos Warbringer Nemesis Titan", heightMm: 275, sprite: 'assets/sprites/chaos-warbringer-titan.png', proj: 'artillery', p: '#7f1d1d', s: '#18181b', t: '#b45309', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'chaos-warlord-titan':          { label: "Chaos Warlord Titan (Legio Mortis)", heightMm: 290, sprite: 'assets/sprites/chaos-warlord-titan.png', proj: 'lascannon', p: '#991b1b', s: '#18181b', t: '#ca8a04', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },

    // v5.3.0 Sheets 105-106: 18 Iconic Warhammer Legends Bespoke HD-2D Sprites (916 -> 934 total!)
    'sm-centurion-assault':         { label: "Space Marine Centurion Assault Squad", heightMm: 52, sprite: 'assets/sprites/sm-centurion-assault.png', proj: 'melta', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawTerminatorChassis(u, {}) },
    'sm-centurion-devastator':      { label: "Space Marine Centurion Devastator Squad", heightMm: 52, sprite: 'assets/sprites/sm-centurion-devastator.png', proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTerminatorChassis(u, {}) },
    'custodes-valerian':            { label: "Shield-Captain Valerian", heightMm: 46, sprite: 'assets/sprites/custodes-valerian.png', proj: 'bolt', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'custodes-aleya':               { label: "Knight-Centura Aleya", heightMm: 38, sprite: 'assets/sprites/custodes-aleya.png', proj: 'bolt', p: '#b45309', s: '#991b1b', t: '#fde047', g: '#38bdf8', draw: (u) => drawLightInfantry(u, { meleeOnly: true }) },
    'ael-karandras':                { label: "Phoenix Lord Karandras", heightMm: 42, sprite: 'assets/sprites/ael-karandras.png', proj: 'shuriken', p: '#15803d', s: '#ca8a04', t: '#fef08a', g: '#22c55e', draw: (u) => drawLightInfantry(u, { eldar: true, meleeOnly: true }) },
    'dru-tantalus':                 { label: "Drukhari Tantalus", heightMm: 120, sprite: 'assets/sprites/dru-tantalus.png', proj: 'darklance', p: '#18181b', s: '#581c87', t: '#c084fc', g: '#a855f7', draw: (u) => drawGladiatorHoverTank(u) },
    'am-malcador':                  { label: "Astra Militarum Malcador Heavy Tank", heightMm: 92, sprite: 'assets/sprites/am-malcador.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'am-macharius':                 { label: "Astra Militarum Macharius Super-Heavy Tank", heightMm: 112, sprite: 'assets/sprites/am-macharius.png', proj: 'artillery', p: '#475569', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sm-sicaran':                   { label: "Space Marine Sicaran Battle Tank", heightMm: 86, sprite: 'assets/sprites/sm-sicaran.png', proj: 'autocannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'tau-yvahra':                   { label: "T'au Y'vahra Battlesuit", heightMm: 118, sprite: 'assets/sprites/tau-yvahra.png', proj: 'plasma', p: '#f8fafc', s: '#d97706', t: '#38bdf8', g: '#38bdf8', draw: (u) => drawTauMecha(u, { riptide: true }) },
    'tau-rvarna':                   { label: "T'au R'varna Battlesuit", heightMm: 118, sprite: 'assets/sprites/tau-rvarna.png', proj: 'pulse', p: '#f8fafc', s: '#d97706', t: '#f97316', g: '#38bdf8', draw: (u) => drawTauMecha(u, { riptide: true }) },
    'necron-tesseract-ark':         { label: "Necron Tesseract Ark", heightMm: 105, sprite: 'assets/sprites/necron-tesseract-ark.png', proj: 'gauss', p: '#18181b', s: '#78716c', t: '#22c55e', g: '#4ade80', draw: (u) => drawGladiatorHoverTank(u) },
    'necron-tomb-stalker':          { label: "Necron Canoptek Tomb Stalker", heightMm: 88, sprite: 'assets/sprites/necron-tomb-stalker.png', proj: 'gauss', p: '#64748b', s: '#334155', t: '#ca8a04', g: '#22c55e', draw: (u) => drawNecronChassis(u, { skorpekh: true }) },
    'tyr-barbed-hierodule':         { label: "Tyranid Barbed Hierodule", heightMm: 145, sprite: 'assets/sprites/tyr-barbed-hierodule.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#22c55e', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-scythed-hierodule':        { label: "Tyranid Scythed Hierodule", heightMm: 145, sprite: 'assets/sprites/tyr-scythed-hierodule.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#84cc16', draw: (u) => drawTyranidMonster(u, {}) },
    'csm-brass-scorpion':           { label: "Greater Brass Scorpion of Khorne", heightMm: 150, sprite: 'assets/sprites/csm-brass-scorpion.png', proj: 'artillery', p: '#991b1b', s: '#b45309', t: '#eab308', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'ork-burna-boyz':               { label: "Ork Burna Boyz", heightMm: 36, sprite: 'assets/sprites/ork-burna-boyz.png', proj: 'flamer', p: '#16a34a', s: '#78350f', t: '#f97316', g: '#fb923c', draw: (u) => drawOrkModel(u, {}) },
    'ork-lootas':                   { label: "Ork Lootas", heightMm: 38, sprite: 'assets/sprites/ork-lootas.png', proj: 'dakkalas', p: '#16a34a', s: '#52525b', t: '#eab308', g: '#fbbf24', draw: (u) => drawOrkModel(u, { nob: true }) },

    // v5.4.0 Sheets 107-108: 18 More Iconic Warhammer Legends Bespoke HD-2D Sprites (934 -> 952 total!)
    'sm-mastodon':                  { label: "Space Marine Mastodon", heightMm: 145, sprite: 'assets/sprites/sm-mastodon.png', proj: 'melta', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sm-falchion':                  { label: "Space Marine Falchion", heightMm: 125, sprite: 'assets/sprites/sm-falchion.png', proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, { dorn: true }) },
    'sm-cerberus':                  { label: "Space Marine Cerberus", heightMm: 105, sprite: 'assets/sprites/sm-cerberus.png', proj: 'lascannon', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#22d3ee', draw: (u) => drawTankChassis(u, {}) },
    'sm-typhon':                    { label: "Space Marine Typhon", heightMm: 105, sprite: 'assets/sprites/sm-typhon.png', proj: 'artillery', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'sm-terrax-termite':            { label: "Terrax-Pattern Termite Assault Drill", heightMm: 88, sprite: 'assets/sprites/sm-terrax-termite.png', proj: 'melta', p: '#64748b', s: '#7c2d12', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'as-repressor':                 { label: "Adepta Sororitas Repressor", heightMm: 78, sprite: 'assets/sprites/as-repressor.png', proj: 'flamer', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'cust-sagittarum':              { label: "Sagittarum Custodians", heightMm: 42, sprite: 'assets/sprites/cust-sagittarum.png', proj: 'bolt', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'am-earthshaker-carriage':      { label: "Earthshaker Carriage Battery", heightMm: 72, sprite: 'assets/sprites/am-earthshaker-carriage.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'am-marauder-bomber':           { label: "Imperial Navy Marauder Bomber", heightMm: 140, sprite: 'assets/sprites/am-marauder-bomber.png', proj: 'autocannon', p: '#475569', s: '#334155', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'csm-kytan-ravager':            { label: "Kytan Ravager of Khorne", heightMm: 185, sprite: 'assets/sprites/csm-kytan-ravager.png', proj: 'autocannon', p: '#991b1b', s: '#b45309', t: '#eab308', g: '#ef4444', draw: (u) => drawKnightPaladin(u) },
    'csm-decimator':                { label: "Chaos Decimator Daemon Engine", heightMm: 112, sprite: 'assets/sprites/csm-decimator.png', proj: 'plasma', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawForgefiend(u) },
    'csm-blood-slaughterer':        { label: "Khorne Blood Slaughterer", heightMm: 96, sprite: 'assets/sprites/csm-blood-slaughterer.png', proj: 'bolt', p: '#991b1b', s: '#b45309', t: '#eab308', g: '#ef4444', draw: (u) => drawForgefiend(u) },
    'nec-gauss-pylon':              { label: "Necron Gauss Pylon", heightMm: 165, sprite: 'assets/sprites/nec-gauss-pylon.png', proj: 'gauss', p: '#18181b', s: '#475569', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'ork-grot-megatank':            { label: "Ork Grot Mega-Tank", heightMm: 94, sprite: 'assets/sprites/ork-grot-megatank.png', proj: 'artillery', p: '#b91c1c', s: '#52525b', t: '#16a34a', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'tyr-dimachaeron':              { label: "Tyranid Dimachaeron", heightMm: 148, sprite: 'assets/sprites/tyr-dimachaeron.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#c084fc', draw: (u) => drawTyranidMonster(u, {}) },
    'tyr-malanthrope':              { label: "Tyranid Malanthrope", heightMm: 96, sprite: 'assets/sprites/tyr-malanthrope.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#84cc16', g: '#a3e635', draw: (u) => drawTyranidMonster(u, {}) },
    'ael-scorpion':                 { label: "Aeldari Scorpion Super-Heavy Tank", heightMm: 130, sprite: 'assets/sprites/ael-scorpion.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'ael-cobra':                    { label: "Aeldari Cobra Super-Heavy Tank", heightMm: 130, sprite: 'assets/sprites/ael-cobra.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#22d3ee', draw: (u) => drawGladiatorHoverTank(u) },

    // v5.5.0 Sheets 109-132: ALL 210 Remaining Warhammer Legends Bespoke HD-2D Sprites (952 -> 1,162 total!)
    'leg-as-battle-sanctum':            { label: "Battle Sanctum", heightMm: 135, sprite: 'assets/sprites/leg-as-battle-sanctum.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-as-celestian-sacresant-aveline':{ label: "Celestian Sacresant Aveline", heightMm: 44, sprite: 'assets/sprites/leg-as-celestian-sacresant-aveline.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-as-crusaders':                 { label: "Crusaders", heightMm: 38, sprite: 'assets/sprites/leg-as-crusaders.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-as-death-cult-assassins':      { label: "Death Cult Assassins", heightMm: 38, sprite: 'assets/sprites/leg-as-death-cult-assassins.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-cust-custodian-guard-sodality-with-adr':{ label: "Custodian Guard Sodality with Adrasite Spears", heightMm: 38, sprite: 'assets/sprites/leg-cust-custodian-guard-sodality-with-adr.png', proj: 'bolt', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'leg-cust-custodian-guard-sodality-with-pyr':{ label: "Custodian Guard Sodality with Pyrithite Spears", heightMm: 38, sprite: 'assets/sprites/leg-cust-custodian-guard-sodality-with-pyr.png', proj: 'bolt', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawCustodian(u) },
    'leg-cust-venerable-land-raider':   { label: "Venerable Land Raider", heightMm: 102, sprite: 'assets/sprites/leg-cust-venerable-land-raider.png', proj: 'bolt', p: '#eab308', s: '#991b1b', t: '#fef08a', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-adm-secutarii-hoplites':       { label: "Secutarii Hoplites", heightMm: 38, sprite: 'assets/sprites/leg-adm-secutarii-hoplites.png', proj: 'plasma', p: '#b91c1c', s: '#71717a', t: '#d4a64a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-adm-secutarii-peltasts':       { label: "Secutarii Peltasts", heightMm: 38, sprite: 'assets/sprites/leg-adm-secutarii-peltasts.png', proj: 'plasma', p: '#b91c1c', s: '#71717a', t: '#d4a64a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-adm-x-101':                    { label: "X-101", heightMm: 44, sprite: 'assets/sprites/leg-adm-x-101.png', proj: 'plasma', p: '#b91c1c', s: '#71717a', t: '#d4a64a', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-amallyn-shadowguide':      { label: "Amallyn Shadowguide", heightMm: 44, sprite: 'assets/sprites/leg-ael-amallyn-shadowguide.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-autarch-skyrunner':        { label: "Autarch Skyrunner", heightMm: 58, sprite: 'assets/sprites/leg-ael-autarch-skyrunner.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-bonesinger':               { label: "Bonesinger", heightMm: 44, sprite: 'assets/sprites/leg-ael-bonesinger.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-corsair-cloud-dancer-band':{ label: "Corsair Cloud Dancer Band", heightMm: 58, sprite: 'assets/sprites/leg-ael-corsair-cloud-dancer-band.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-corsair-reaver-band':      { label: "Corsair Reaver Band", heightMm: 38, sprite: 'assets/sprites/leg-ael-corsair-reaver-band.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-firestorm':                { label: "Firestorm", heightMm: 92, sprite: 'assets/sprites/leg-ael-firestorm.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-hornet':                   { label: "Hornet", heightMm: 92, sprite: 'assets/sprites/leg-ael-hornet.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-illic-nightspear':         { label: "Illic Nightspear", heightMm: 44, sprite: 'assets/sprites/leg-ael-illic-nightspear.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-irillyth':                 { label: "Irillyth", heightMm: 44, sprite: 'assets/sprites/leg-ael-irillyth.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-nightwing':                { label: "Nightwing", heightMm: 92, sprite: 'assets/sprites/leg-ael-nightwing.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-phoenix':                  { label: "Phoenix", heightMm: 92, sprite: 'assets/sprites/leg-ael-phoenix.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-lynx':                     { label: "Lynx", heightMm: 135, sprite: 'assets/sprites/leg-ael-lynx.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ael-shadow-spectres':          { label: "Shadow Spectres", heightMm: 38, sprite: 'assets/sprites/leg-ael-shadow-spectres.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ael-skathach-wraithknight':    { label: "Skathach Wraithknight", heightMm: 165, sprite: 'assets/sprites/leg-ael-skathach-wraithknight.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ael-vampire-hunter':           { label: "Vampire Hunter", heightMm: 165, sprite: 'assets/sprites/leg-ael-vampire-hunter.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ael-vampire-raider':           { label: "Vampire Raider", heightMm: 165, sprite: 'assets/sprites/leg-ael-vampire-raider.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ael-warp-hunter':              { label: "Warp Hunter", heightMm: 92, sprite: 'assets/sprites/leg-ael-warp-hunter.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-wasp-assault-walker':      { label: "Wasp Assault Walker", heightMm: 92, sprite: 'assets/sprites/leg-ael-wasp-assault-walker.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-ael-webway-gate':              { label: "Webway Gate", heightMm: 82, sprite: 'assets/sprites/leg-ael-webway-gate.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ael-wraithseer':               { label: "Wraithseer", heightMm: 102, sprite: 'assets/sprites/leg-ael-wraithseer.png', proj: 'brightlance', p: '#f5f0e1', s: '#b91c1c', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-aquila-lander':             { label: "Aquila Lander", heightMm: 92, sprite: 'assets/sprites/leg-am-aquila-lander.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-arkurian-stormhammer':      { label: "Arkurian Stormhammer", heightMm: 165, sprite: 'assets/sprites/leg-am-arkurian-stormhammer.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-armageddon-pattern-medusa': { label: "Armageddon-Pattern Medusa", heightMm: 82, sprite: 'assets/sprites/leg-am-armageddon-pattern-medusa.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-arvus-lighter':             { label: "Arvus Lighter", heightMm: 92, sprite: 'assets/sprites/leg-am-arvus-lighter.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-atlas-recovery-vehicle':    { label: "Atlas Recovery Vehicle", heightMm: 82, sprite: 'assets/sprites/leg-am-atlas-recovery-vehicle.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-carnodon':                  { label: "Carnodon", heightMm: 82, sprite: 'assets/sprites/leg-am-carnodon.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-centaur-light-carrier':     { label: "Centaur Light Carrier", heightMm: 82, sprite: 'assets/sprites/leg-am-centaur-light-carrier.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-ciaphas-cain':              { label: "Ciaphas Cain", heightMm: 44, sprite: 'assets/sprites/leg-am-ciaphas-cain.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-colossus':                  { label: "Colossus", heightMm: 102, sprite: 'assets/sprites/leg-am-colossus.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-crassus':                   { label: "Crassus", heightMm: 102, sprite: 'assets/sprites/leg-am-crassus.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-death-korps-grenadier-squad':{ label: "Death Korps Grenadier Squad", heightMm: 38, sprite: 'assets/sprites/leg-am-death-korps-grenadier-squad.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-death-rider-commissar':     { label: "Death Rider Commissar", heightMm: 58, sprite: 'assets/sprites/leg-am-death-rider-commissar.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-dominus-armoured-siege-bombard':{ label: "Dominus Armoured Siege Bombard", heightMm: 165, sprite: 'assets/sprites/leg-am-dominus-armoured-siege-bombard.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-earthshaker-platform':      { label: "Earthshaker Platform", heightMm: 82, sprite: 'assets/sprites/leg-am-earthshaker-platform.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-elysian-drop-sentinel':     { label: "Elysian Drop Sentinel", heightMm: 82, sprite: 'assets/sprites/leg-am-elysian-drop-sentinel.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-elysian-sniper-squad':      { label: "Elysian Sniper Squad", heightMm: 38, sprite: 'assets/sprites/leg-am-elysian-sniper-squad.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-gorgon-heavy-transport':    { label: "Gorgon Heavy Transport", heightMm: 165, sprite: 'assets/sprites/leg-am-gorgon-heavy-transport.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-griffon-mortar-carrier':    { label: "Griffon Mortar Carrier", heightMm: 82, sprite: 'assets/sprites/leg-am-griffon-mortar-carrier.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-hades-breaching-drill':     { label: "Hades Breaching Drill", heightMm: 82, sprite: 'assets/sprites/leg-am-hades-breaching-drill.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-heavy-mortar-team':         { label: "Heavy Mortar Team", heightMm: 38, sprite: 'assets/sprites/leg-am-heavy-mortar-team.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-heavy-quad-launcher-team':  { label: "Heavy Quad Launcher Team", heightMm: 38, sprite: 'assets/sprites/leg-am-heavy-quad-launcher-team.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-hells-last':                { label: "Hell's Last", heightMm: 44, sprite: 'assets/sprites/leg-am-hells-last.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-hydra-platform':            { label: "Hydra Platform", heightMm: 82, sprite: 'assets/sprites/leg-am-hydra-platform.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-macharius-omega':           { label: "Macharius Omega", heightMm: 135, sprite: 'assets/sprites/leg-am-macharius-omega.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-macharius-vanquisher':      { label: "Macharius Vanquisher", heightMm: 135, sprite: 'assets/sprites/leg-am-macharius-vanquisher.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-macharius-vulcan':          { label: "Macharius Vulcan", heightMm: 135, sprite: 'assets/sprites/leg-am-macharius-vulcan.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-malcador-annihilator':      { label: "Malcador Annihilator", heightMm: 102, sprite: 'assets/sprites/leg-am-malcador-annihilator.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-malcador-defender':         { label: "Malcador Defender", heightMm: 102, sprite: 'assets/sprites/leg-am-malcador-defender.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-malcador-infernus':         { label: "Malcador Infernus", heightMm: 102, sprite: 'assets/sprites/leg-am-malcador-infernus.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-manticore-platform':        { label: "Manticore Platform", heightMm: 82, sprite: 'assets/sprites/leg-am-manticore-platform.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-marauder-destroyer':        { label: "Marauder Destroyer", heightMm: 165, sprite: 'assets/sprites/leg-am-marauder-destroyer.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-medusa-carriage-battery':   { label: "Medusa Carriage Battery", heightMm: 38, sprite: 'assets/sprites/leg-am-medusa-carriage-battery.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-minotaur':                  { label: "Minotaur", heightMm: 102, sprite: 'assets/sprites/leg-am-minotaur.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-mukaali-riders':            { label: "Mukaali Riders", heightMm: 58, sprite: 'assets/sprites/leg-am-mukaali-riders.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-munitorum-servitors':       { label: "Munitorum Servitors", heightMm: 38, sprite: 'assets/sprites/leg-am-munitorum-servitors.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-praetor':                   { label: "Praetor", heightMm: 102, sprite: 'assets/sprites/leg-am-praetor.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-provisionally-prepared':    { label: "Provisionally Prepared", heightMm: 44, sprite: 'assets/sprites/leg-am-provisionally-prepared.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-quartermaster-cadre-squad': { label: "Quartermaster Cadre Squad", heightMm: 44, sprite: 'assets/sprites/leg-am-quartermaster-cadre-squad.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-rapier-laser-destroyer-battery':{ label: "Rapier Laser Destroyer Battery", heightMm: 38, sprite: 'assets/sprites/leg-am-rapier-laser-destroyer-battery.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-regimental-attach-s':       { label: "Regimental Attachés", heightMm: 38, sprite: 'assets/sprites/leg-am-regimental-attach-s.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-rein-and-raus':             { label: "Rein and Raus", heightMm: 44, sprite: 'assets/sprites/leg-am-rein-and-raus.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-sabre-weapons-battery':     { label: "Sabre Weapons Battery", heightMm: 82, sprite: 'assets/sprites/leg-am-sabre-weapons-battery.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-salamander-command-vehicle':{ label: "Salamander Command Vehicle", heightMm: 82, sprite: 'assets/sprites/leg-am-salamander-command-vehicle.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-salamander-scout-vehicle':  { label: "Salamander Scout Vehicle", heightMm: 82, sprite: 'assets/sprites/leg-am-salamander-scout-vehicle.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-sentinel-powerlifter':      { label: "Sentinel Powerlifter", heightMm: 82, sprite: 'assets/sprites/leg-am-sentinel-powerlifter.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-sergeant-harker':           { label: "Sergeant Harker", heightMm: 44, sprite: 'assets/sprites/leg-am-sergeant-harker.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-storm-chimera':             { label: "Storm Chimera", heightMm: 82, sprite: 'assets/sprites/leg-am-storm-chimera.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-stormblade':                { label: "Stormblade", heightMm: 165, sprite: 'assets/sprites/leg-am-stormblade.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-stygies-destroyer-tank-hunter':{ label: "Stygies Destroyer Tank Hunter", heightMm: 82, sprite: 'assets/sprites/leg-am-stygies-destroyer-tank-hunter.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-tarantula-battery':         { label: "Tarantula Battery", heightMm: 82, sprite: 'assets/sprites/leg-am-tarantula-battery.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-tauros-assault-vehicle':    { label: "Tauros Assault Vehicle", heightMm: 58, sprite: 'assets/sprites/leg-am-tauros-assault-vehicle.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-tauros-venator':            { label: "Tauros Venator", heightMm: 58, sprite: 'assets/sprites/leg-am-tauros-venator.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-am-trojan-support-vehicle':    { label: "Trojan Support Vehicle", heightMm: 82, sprite: 'assets/sprites/leg-am-trojan-support-vehicle.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-valdor':                    { label: "Valdor", heightMm: 135, sprite: 'assets/sprites/leg-am-valdor.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-am-valkyrie-sky-talon':        { label: "Valkyrie Sky Talon", heightMm: 120, sprite: 'assets/sprites/leg-am-valkyrie-sky-talon.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-vendetta-gunship':          { label: "Vendetta Gunship", heightMm: 120, sprite: 'assets/sprites/leg-am-vendetta-gunship.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-voss-pattern-lightning':    { label: "Voss-Pattern Lightning", heightMm: 92, sprite: 'assets/sprites/leg-am-voss-pattern-lightning.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-vulture-gunship':           { label: "Vulture Gunship", heightMm: 120, sprite: 'assets/sprites/leg-am-vulture-gunship.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-am-iron-hand-straken':         { label: "‘Iron Hand' Straken", heightMm: 44, sprite: 'assets/sprites/leg-am-iron-hand-straken.png', proj: 'artillery', p: '#4d7c0f', s: '#365314', t: '#eab308', g: '#f97316', draw: (u) => drawLightInfantry(u, {}) },
    'leg-cd-aetaosraukeres':            { label: "Aetaos'rau'keres", heightMm: 165, sprite: 'assets/sprites/leg-cd-aetaosraukeres.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-anggrath-the-unbound':      { label: "An'ggrath the Unbound", heightMm: 135, sprite: 'assets/sprites/leg-cd-anggrath-the-unbound.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-furies':                    { label: "Furies", heightMm: 38, sprite: 'assets/sprites/leg-cd-furies.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-giant-chaos-spawn':         { label: "Giant Chaos Spawn", heightMm: 82, sprite: 'assets/sprites/leg-cd-giant-chaos-spawn.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-herald-of-slaanesh-on-steed-of-slaa':{ label: "Herald of Slaanesh on Steed of Slaanesh", heightMm: 58, sprite: 'assets/sprites/leg-cd-herald-of-slaanesh-on-steed-of-slaa.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-plague-toads':              { label: "Plague Toads", heightMm: 58, sprite: 'assets/sprites/leg-cd-plague-toads.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-pox-riders':                { label: "Pox Riders", heightMm: 58, sprite: 'assets/sprites/leg-cd-pox-riders.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-scabeiathrax-the-bloated':  { label: "Scabeiathrax the Bloated", heightMm: 82, sprite: 'assets/sprites/leg-cd-scabeiathrax-the-bloated.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-spined-chaos-beast':        { label: "Spined Chaos Beast", heightMm: 82, sprite: 'assets/sprites/leg-cd-spined-chaos-beast.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-cd-zarakynel':                 { label: "Zarakynel", heightMm: 82, sprite: 'assets/sprites/leg-cd-zarakynel.png', proj: 'warp', p: '#991b1b', s: '#4c1d95', t: '#eab308', g: '#c084fc', draw: (u) => drawForgefiend(u) },
    'leg-csm-chaos-deimos-predator':    { label: "Chaos Deimos Predator", heightMm: 82, sprite: 'assets/sprites/leg-csm-chaos-deimos-predator.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-csm-chaos-lord-on-bike':       { label: "Chaos Lord on Bike", heightMm: 58, sprite: 'assets/sprites/leg-csm-chaos-lord-on-bike.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-chaos-lord-on-disc-of-tzeentch':{ label: "Chaos Lord on Disc of Tzeentch", heightMm: 44, sprite: 'assets/sprites/leg-csm-chaos-lord-on-disc-of-tzeentch.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-chaos-lord-on-juggernaut': { label: "Chaos Lord on Juggernaut", heightMm: 58, sprite: 'assets/sprites/leg-csm-chaos-lord-on-juggernaut.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-chaos-lord-on-palanquin-of-nurgle':{ label: "Chaos Lord on Palanquin of Nurgle", heightMm: 44, sprite: 'assets/sprites/leg-csm-chaos-lord-on-palanquin-of-nurgle.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-chaos-lord-on-steed-of-slaanesh':{ label: "Chaos Lord on Steed of Slaanesh", heightMm: 58, sprite: 'assets/sprites/leg-csm-chaos-lord-on-steed-of-slaanesh.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-chaos-thunderhawk':        { label: "Chaos Thunderhawk", heightMm: 165, sprite: 'assets/sprites/leg-csm-chaos-thunderhawk.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-csm-cultist-mob-with-firearms':{ label: "Cultist Mob with Firearms", heightMm: 38, sprite: 'assets/sprites/leg-csm-cultist-mob-with-firearms.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-dreadclaw-drop-pod':       { label: "Dreadclaw Drop Pod", heightMm: 92, sprite: 'assets/sprites/leg-csm-dreadclaw-drop-pod.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-csm-exalted-champion':         { label: "Exalted Champion", heightMm: 44, sprite: 'assets/sprites/leg-csm-exalted-champion.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-gellerpox-infected':       { label: "Gellerpox Infected", heightMm: 38, sprite: 'assets/sprites/leg-csm-gellerpox-infected.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-greater-blight-drone':     { label: "Greater Blight Drone", heightMm: 92, sprite: 'assets/sprites/leg-csm-greater-blight-drone.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-csm-hell-blade':               { label: "Hell Blade", heightMm: 92, sprite: 'assets/sprites/leg-csm-hell-blade.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-csm-hell-talon':               { label: "Hell Talon", heightMm: 92, sprite: 'assets/sprites/leg-csm-hell-talon.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-csm-kharybdis-assault-claw':   { label: "Kharybdis Assault Claw", heightMm: 135, sprite: 'assets/sprites/leg-csm-kharybdis-assault-claw.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-csm-mutoid-vermin':            { label: "Mutoid Vermin", heightMm: 38, sprite: 'assets/sprites/leg-csm-mutoid-vermin.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-negavolt-cultists':        { label: "Negavolt Cultists", heightMm: 38, sprite: 'assets/sprites/leg-csm-negavolt-cultists.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-renegade-enforcer':        { label: "Renegade Enforcer", heightMm: 44, sprite: 'assets/sprites/leg-csm-renegade-enforcer.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-renegade-heavy-weapons-squad':{ label: "Renegade Heavy Weapons Squad", heightMm: 38, sprite: 'assets/sprites/leg-csm-renegade-heavy-weapons-squad.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-renegade-ogryn-beast-handler':{ label: "Renegade Ogryn Beast Handler", heightMm: 38, sprite: 'assets/sprites/leg-csm-renegade-ogryn-beast-handler.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-renegade-ogryn-brutes':    { label: "Renegade Ogryn Brutes", heightMm: 38, sprite: 'assets/sprites/leg-csm-renegade-ogryn-brutes.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-renegade-plague-ogryns':   { label: "Renegade Plague Ogryns", heightMm: 38, sprite: 'assets/sprites/leg-csm-renegade-plague-ogryns.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-rogue-psyker':             { label: "Rogue Psyker", heightMm: 44, sprite: 'assets/sprites/leg-csm-rogue-psyker.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-sorcerer-on-bike':         { label: "Sorcerer on Bike", heightMm: 58, sprite: 'assets/sprites/leg-csm-sorcerer-on-bike.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-sorcerer-on-disc-of-tzeentch':{ label: "Sorcerer on Disc of Tzeentch", heightMm: 44, sprite: 'assets/sprites/leg-csm-sorcerer-on-disc-of-tzeentch.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-sorcerer-on-palanquin-of-nurgle':{ label: "Sorcerer on Palanquin of Nurgle", heightMm: 44, sprite: 'assets/sprites/leg-csm-sorcerer-on-palanquin-of-nurgle.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-csm-sorcerer-on-steed-of-slaanesh':{ label: "Sorcerer on Steed of Slaanesh", heightMm: 58, sprite: 'assets/sprites/leg-csm-sorcerer-on-steed-of-slaanesh.png', proj: 'bolt', p: '#27272a', s: '#991b1b', t: '#b45309', g: '#f97316', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dg-death-guard-chaos-lord':    { label: "Death Guard Chaos Lord", heightMm: 44, sprite: 'assets/sprites/leg-dg-death-guard-chaos-lord.png', proj: 'bio', p: '#65a30d', s: '#78350f', t: '#d4a64a', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dg-death-guard-chaos-lord-in-terminato':{ label: "Death Guard Chaos Lord in Terminator Armour", heightMm: 44, sprite: 'assets/sprites/leg-dg-death-guard-chaos-lord-in-terminato.png', proj: 'bio', p: '#65a30d', s: '#78350f', t: '#d4a64a', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dg-death-guard-cultists':      { label: "Death Guard Cultists", heightMm: 38, sprite: 'assets/sprites/leg-dg-death-guard-cultists.png', proj: 'bio', p: '#65a30d', s: '#78350f', t: '#d4a64a', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dg-death-guard-possessed':     { label: "Death Guard Possessed", heightMm: 38, sprite: 'assets/sprites/leg-dg-death-guard-possessed.png', proj: 'bio', p: '#65a30d', s: '#78350f', t: '#d4a64a', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dg-death-guard-sorcerer-in-terminator':{ label: "Death Guard Sorcerer in Terminator Armour", heightMm: 44, sprite: 'assets/sprites/leg-dg-death-guard-sorcerer-in-terminator.png', proj: 'bio', p: '#65a30d', s: '#78350f', t: '#d4a64a', g: '#a3e635', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-dru-beastmaster':              { label: "Beastmaster", heightMm: 58, sprite: 'assets/sprites/leg-dru-beastmaster.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, {}) },
    'leg-dru-court-of-the-archon':      { label: "Court of the Archon", heightMm: 38, sprite: 'assets/sprites/leg-dru-court-of-the-archon.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, {}) },
    'leg-dru-grotesques':               { label: "Grotesques", heightMm: 38, sprite: 'assets/sprites/leg-dru-grotesques.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, {}) },
    'leg-dru-raven-strike-fighter':     { label: "Raven Strike Fighter", heightMm: 92, sprite: 'assets/sprites/leg-dru-raven-strike-fighter.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-dru-reaper':                   { label: "Reaper", heightMm: 92, sprite: 'assets/sprites/leg-dru-reaper.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-dru-urien-rakarth':            { label: "Urien Rakarth", heightMm: 44, sprite: 'assets/sprites/leg-dru-urien-rakarth.png', proj: 'brightlance', p: '#0f766e', s: '#1e1b4b', t: '#eab308', g: '#2dd4bf', draw: (u) => drawLightInfantry(u, {}) },
    'leg-gsc-tectonic-fragdrill':       { label: "Tectonic Fragdrill", heightMm: 82, sprite: 'assets/sprites/leg-gsc-tectonic-fragdrill.png', proj: 'autocannon', p: '#6b21a8', s: '#475569', t: '#f59e0b', g: '#c084fc', draw: (u) => drawTankChassis(u, {}) },
    'leg-gk-brother-captain-stern':     { label: "Brother-Captain Stern", heightMm: 44, sprite: 'assets/sprites/leg-gk-brother-captain-stern.png', proj: 'bolt', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-gk-grey-knights-dreadnought':  { label: "Grey Knights Dreadnought", heightMm: 102, sprite: 'assets/sprites/leg-gk-grey-knights-dreadnought.png', proj: 'bolt', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-gk-grey-knights-relic-razorback':{ label: "Grey Knights Relic Razorback", heightMm: 82, sprite: 'assets/sprites/leg-gk-grey-knights-relic-razorback.png', proj: 'bolt', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-gk-kaldor-draigo':             { label: "Kaldor Draigo", heightMm: 44, sprite: 'assets/sprites/leg-gk-kaldor-draigo.png', proj: 'bolt', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-gk-servitors':                 { label: "Servitors", heightMm: 38, sprite: 'assets/sprites/leg-gk-servitors.png', proj: 'bolt', p: '#94a3b8', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-ia-daemonhost':                { label: "Daemonhost", heightMm: 38, sprite: 'assets/sprites/leg-ia-daemonhost.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-damned-legionnaires':       { label: "Damned Legionnaires", heightMm: 38, sprite: 'assets/sprites/leg-ia-damned-legionnaires.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-deathwatch-terminator-squad':{ label: "Deathwatch Terminator Squad", heightMm: 38, sprite: 'assets/sprites/leg-ia-deathwatch-terminator-squad.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-fortis-kill-team':          { label: "Fortis Kill Team", heightMm: 38, sprite: 'assets/sprites/leg-ia-fortis-kill-team.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-indomitor-kill-team':       { label: "Indomitor Kill Team", heightMm: 38, sprite: 'assets/sprites/leg-ia-indomitor-kill-team.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-inquisitor-eisenhorn':      { label: "Inquisitor Eisenhorn", heightMm: 44, sprite: 'assets/sprites/leg-ia-inquisitor-eisenhorn.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-inquisitor-karamazov':      { label: "Inquisitor Karamazov", heightMm: 102, sprite: 'assets/sprites/leg-ia-inquisitor-karamazov.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-ia-inquisitor-ostromandeus':   { label: "Inquisitor Ostromandeus", heightMm: 44, sprite: 'assets/sprites/leg-ia-inquisitor-ostromandeus.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-inquisitor-in-terminator-armour':{ label: "Inquisitor in Terminator Armour", heightMm: 44, sprite: 'assets/sprites/leg-ia-inquisitor-in-terminator-armour.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-janus-draik':               { label: "Janus Draik", heightMm: 44, sprite: 'assets/sprites/leg-ia-janus-draik.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-jokaero-weaponsmith':       { label: "Jokaero Weaponsmith", heightMm: 44, sprite: 'assets/sprites/leg-ia-jokaero-weaponsmith.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-kill-team-cassius':         { label: "Kill Team Cassius", heightMm: 44, sprite: 'assets/sprites/leg-ia-kill-team-cassius.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-neyam-shai-murad':          { label: "Neyam Shai Murad", heightMm: 44, sprite: 'assets/sprites/leg-ia-neyam-shai-murad.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-proteus-kill-team':         { label: "Proteus Kill Team", heightMm: 38, sprite: 'assets/sprites/leg-ia-proteus-kill-team.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-spectrus-kill-team':        { label: "Spectrus Kill Team", heightMm: 38, sprite: 'assets/sprites/leg-ia-spectrus-kill-team.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-ur-025':                    { label: "UR-025", heightMm: 44, sprite: 'assets/sprites/leg-ia-ur-025.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-ia-veteran-bike-squad':        { label: "Veteran Bike Squad", heightMm: 58, sprite: 'assets/sprites/leg-ia-veteran-bike-squad.png', proj: 'bolt', p: '#18181b', s: '#991b1b', t: '#eab308', g: '#38bdf8', draw: (u) => drawLightInfantry(u, {}) },
    'leg-nec-anrakyr-the-traveller':    { label: "Anrakyr the Traveller", heightMm: 44, sprite: 'assets/sprites/leg-nec-anrakyr-the-traveller.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-canoptek-acanthrites':     { label: "Canoptek Acanthrites", heightMm: 38, sprite: 'assets/sprites/leg-nec-canoptek-acanthrites.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-canoptek-tomb-stalker':    { label: "Canoptek Tomb Stalker", heightMm: 82, sprite: 'assets/sprites/leg-nec-canoptek-tomb-stalker.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-lord':                     { label: "Lord", heightMm: 44, sprite: 'assets/sprites/leg-nec-lord.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-nemesor-zahndrekh':        { label: "Nemesor Zahndrekh", heightMm: 44, sprite: 'assets/sprites/leg-nec-nemesor-zahndrekh.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-night-shroud':             { label: "Night Shroud", heightMm: 120, sprite: 'assets/sprites/leg-nec-night-shroud.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-sentry-pylon':             { label: "Sentry Pylon", heightMm: 82, sprite: 'assets/sprites/leg-nec-sentry-pylon.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-tomb-citadel-walls':       { label: "Tomb Citadel Walls", heightMm: 165, sprite: 'assets/sprites/leg-nec-tomb-citadel-walls.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-nec-vargard-obyron':           { label: "Vargard Obyron", heightMm: 44, sprite: 'assets/sprites/leg-nec-vargard-obyron.png', proj: 'gauss', p: '#475569', s: '#18181b', t: '#22c55e', g: '#4ade80', draw: (u) => drawNecronChassis(u, {}) },
    'leg-ork-big-trakk':                { label: "Big Trakk", heightMm: 82, sprite: 'assets/sprites/leg-ork-big-trakk.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-ork-boss-zagstruk':            { label: "Boss Zagstruk", heightMm: 44, sprite: 'assets/sprites/leg-ork-boss-zagstruk.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'leg-ork-grot-tanks':               { label: "Grot Tanks", heightMm: 82, sprite: 'assets/sprites/leg-ork-grot-tanks.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-ork-kaptin-badrukk':           { label: "Kaptin Badrukk", heightMm: 44, sprite: 'assets/sprites/leg-ork-kaptin-badrukk.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'leg-ork-kill-tank':                { label: "Kill Tank", heightMm: 102, sprite: 'assets/sprites/leg-ork-kill-tank.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-ork-lifta-wagon':              { label: "Lifta Wagon", heightMm: 102, sprite: 'assets/sprites/leg-ork-lifta-wagon.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-ork-mad-dok-grotsnik':         { label: "Mad Dok Grotsnik", heightMm: 44, sprite: 'assets/sprites/leg-ork-mad-dok-grotsnik.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'leg-ork-mekboy-workshop':          { label: "Mekboy Workshop", heightMm: 82, sprite: 'assets/sprites/leg-ork-mekboy-workshop.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawTankChassis(u, {}) },
    'leg-ork-warboss-on-warbike':       { label: "Warboss on Warbike", heightMm: 58, sprite: 'assets/sprites/leg-ork-warboss-on-warbike.png', proj: 'dakkalas', p: '#16a34a', s: '#b91c1c', t: '#eab308', g: '#f97316', draw: (u) => drawOrkModel(u, {}) },
    'leg-sm-dreadnought':               { label: "Dreadnought", heightMm: 102, sprite: 'assets/sprites/leg-sm-dreadnought.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-hammerfall-bunker':         { label: "Hammerfall Bunker", heightMm: 82, sprite: 'assets/sprites/leg-sm-hammerfall-bunker.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-land-raider-excelsior':     { label: "Land Raider Excelsior", heightMm: 102, sprite: 'assets/sprites/leg-sm-land-raider-excelsior.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-predator-destructor':       { label: "Predator Destructor", heightMm: 82, sprite: 'assets/sprites/leg-sm-predator-destructor.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-rapier-carrier':            { label: "Rapier Carrier", heightMm: 82, sprite: 'assets/sprites/leg-sm-rapier-carrier.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-razorback':                 { label: "Razorback", heightMm: 82, sprite: 'assets/sprites/leg-sm-razorback.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-relic-razorback':           { label: "Relic Razorback", heightMm: 82, sprite: 'assets/sprites/leg-sm-relic-razorback.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-rhino-primaris':            { label: "Rhino Primaris", heightMm: 82, sprite: 'assets/sprites/leg-sm-rhino-primaris.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-scout-bike-squad':          { label: "Scout Bike Squad", heightMm: 58, sprite: 'assets/sprites/leg-sm-scout-bike-squad.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-sm-stormhawk-interceptor':     { label: "Stormhawk Interceptor", heightMm: 92, sprite: 'assets/sprites/leg-sm-stormhawk-interceptor.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-sm-stormraven-gunship':        { label: "Stormraven Gunship", heightMm: 120, sprite: 'assets/sprites/leg-sm-stormraven-gunship.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-sm-stormtalon-gunship':        { label: "Stormtalon Gunship", heightMm: 120, sprite: 'assets/sprites/leg-sm-stormtalon-gunship.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-sm-tarantula-air-defence-battery':{ label: "Tarantula Air Defence Battery", heightMm: 82, sprite: 'assets/sprites/leg-sm-tarantula-air-defence-battery.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-tarantula-sentry-battery':  { label: "Tarantula Sentry Battery", heightMm: 82, sprite: 'assets/sprites/leg-sm-tarantula-sentry-battery.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-sm-vanguard-veteran-squad':    { label: "Vanguard Veteran Squad", heightMm: 38, sprite: 'assets/sprites/leg-sm-vanguard-veteran-squad.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawPowerArmourMarine(u, {}) },
    'leg-sm-venerable-dreadnought':     { label: "Venerable Dreadnought", heightMm: 102, sprite: 'assets/sprites/leg-sm-venerable-dreadnought.png', proj: 'bolt', p: '#2563eb', s: '#1e3a8a', t: '#eab308', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-tau-aunshi':                   { label: "Aun'shi", heightMm: 44, sprite: 'assets/sprites/leg-tau-aunshi.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'leg-tau-aunva':                    { label: "Aun'va", heightMm: 44, sprite: 'assets/sprites/leg-tau-aunva.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'leg-tau-barracuda':                { label: "Barracuda", heightMm: 120, sprite: 'assets/sprites/leg-tau-barracuda.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-drone-sentry-turret':      { label: "Drone Sentry Turret", heightMm: 82, sprite: 'assets/sprites/leg-tau-drone-sentry-turret.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-tau-great-knarloc':            { label: "Great Knarloc", heightMm: 82, sprite: 'assets/sprites/leg-tau-great-knarloc.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-tau-heavy-gun-drones':         { label: "Heavy Gun Drones", heightMm: 92, sprite: 'assets/sprites/leg-tau-heavy-gun-drones.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-knarloc-riders':           { label: "Knarloc Riders", heightMm: 58, sprite: 'assets/sprites/leg-tau-knarloc-riders.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTauMecha(u, {}) },
    'leg-tau-longstrike':               { label: "Longstrike", heightMm: 92, sprite: 'assets/sprites/leg-tau-longstrike.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-orca-dropship':            { label: "Orca Dropship", heightMm: 165, sprite: 'assets/sprites/leg-tau-orca-dropship.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-tau-remora-stealth-drones':    { label: "Remora Stealth Drones", heightMm: 92, sprite: 'assets/sprites/leg-tau-remora-stealth-drones.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-remote-sensor-tower':      { label: "Remote Sensor Tower", heightMm: 82, sprite: 'assets/sprites/leg-tau-remote-sensor-tower.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawTankChassis(u, {}) },
    'leg-tau-shaso-ralai':              { label: "Shas'o R'alai", heightMm: 92, sprite: 'assets/sprites/leg-tau-shaso-ralai.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-tx42-piranha':             { label: "TX42 Piranha", heightMm: 92, sprite: 'assets/sprites/leg-tau-tx42-piranha.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-tetras':                   { label: "Tetras", heightMm: 92, sprite: 'assets/sprites/leg-tau-tetras.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tau-xv9-hazard-battlesuits':   { label: "XV9 Hazard Battlesuits", heightMm: 92, sprite: 'assets/sprites/leg-tau-xv9-hazard-battlesuits.png', proj: 'plasma', p: '#d97706', s: '#f8fafc', t: '#334155', g: '#38bdf8', draw: (u) => drawGladiatorHoverTank(u) },
    'leg-tyr-sky-slasher-swarms':       { label: "Sky-Slasher Swarms", heightMm: 38, sprite: 'assets/sprites/leg-tyr-sky-slasher-swarms.png', proj: 'bio', p: '#6b21a8', s: '#e2d9f3', t: '#dc2626', g: '#c084fc', draw: (u) => drawTyranidMonster(u, {}) }
  };

  const SPRITE_ASSET_VER = '3.5.0';
  const CUSTOM_PHOTOS_KEY = 'w40k_11th_custom_photos_v1';

  function getAllCustomPhotos() {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(CUSTOM_PHOTOS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  }

  function getCustomPhoto(unitId) {
    if (!unitId) return null;
    const all = getAllCustomPhotos();
    return all[unitId] || null;
  }

  function setCustomPhoto(unitId, dataUrl) {
    if (!unitId) return false;
    try {
      const all = getAllCustomPhotos();
      if (dataUrl) all[unitId] = dataUrl;
      else delete all[unitId];
      localStorage.setItem(CUSTOM_PHOTOS_KEY, JSON.stringify(all));
      return true;
    } catch { return false; }
  }

  function clearCustomPhoto(unitId) {
    return setCustomPhoto(unitId, null);
  }

  let svgCounter = 0;

  function getSpriteUrl(modelKey, customPhotoUrl, unitId) {
    if (customPhotoUrl) return customPhotoUrl;
    if (unitId) {
      const saved = getCustomPhoto(unitId);
      if (saved) return saved;
    }
    const m = MODEL_CATALOG[modelKey] || MODEL_CATALOG['intercessor'];
    return m.sprite ? `${m.sprite}?v=${SPRITE_ASSET_VER}` : null;
  }

  /**
   * Renders the inline bespoke vector SVG fallback model (always valid standalone XML).
   */
  function renderUnitModelVectorSVG(modelKey, opts) {
    const o = opts || {};
    const m = MODEL_CATALOG[modelKey] || MODEL_CATALOG['intercessor'];
    const uid = 'm' + (++svgCounter);
    const status = o.status || 'intact';
    const showBase = o.showBase !== false;
    const cls = o.className || '';
    const flip = o.facing === 'left' ? 'transform="translate(180,0) scale(-1,1)"' : '';

    const isSlain = status === 'slain-shooting' || status === 'slain-fighting';
    const isWounded = status === 'wounded';
    const filterStyle = isSlain
      ? 'opacity: 0.36; filter: grayscale(0.92);'
      : isWounded
        ? 'filter: drop-shadow(0 0 6px rgba(245,158,11,0.65));'
        : 'filter: drop-shadow(0 5px 7px rgba(0,0,0,0.45));';

    const baseSvg = showBase ? `
      <ellipse cx="90" cy="156" rx="64" ry="15" fill="#020617" opacity="0.58"/>
      <ellipse cx="90" cy="153" rx="60" ry="13.5" fill="url(#${uid}-base)" stroke="${isWounded ? '#f59e0b' : isSlain ? '#ef4444' : m.g}" stroke-opacity="${isSlain || isWounded ? '0.9' : '0.45'}" stroke-width="2.5"/>
      <ellipse cx="90" cy="151" rx="50" ry="9" fill="#334155" opacity="0.5"/>
    ` : '';

    const statusOverlay = isSlain ? `
      <g opacity="0.9">
        <line x1="36" y1="32" x2="144" y2="140" stroke="${status === 'slain-shooting' ? '#ef4444' : '#fb7185'}" stroke-width="9" stroke-linecap="round"/>
        <line x1="144" y1="32" x2="36" y2="140" stroke="${status === 'slain-shooting' ? '#ef4444' : '#fb7185'}" stroke-width="9" stroke-linecap="round"/>
      </g>
    ` : '';

    return `<svg viewBox="0 0 180 174" class="${cls}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escXml(m.label)}">
      ${sharedDefs(uid, m.p, m.s, m.t, m.g)}
      ${baseSvg}
      <g ${flip} style="${filterStyle}">${m.draw(uid)}</g>
      ${statusOverlay}
    </svg>`;
  }

  /**
   * Renders the HD-2D painted pixel-art PNG miniature inside a base-ringed showcase container
   * (with automatic graceful fallback to the bespoke vector SVG if a PNG fails to load).
   */
  function renderUnitModelSVG(modelKey, opts) {
    const o = opts || {};
    if (o.vectorOnly) return renderUnitModelVectorSVG(modelKey, o);

    const m = MODEL_CATALOG[modelKey] || MODEL_CATALOG['intercessor'];
    const imgSrc = getSpriteUrl(modelKey, o.customPhotoUrl, o.unitId);
    if (!imgSrc) return renderUnitModelVectorSVG(modelKey, o);

    const status = o.status || 'intact';
    const showBase = o.showBase !== false;
    const isSlain = status === 'slain-shooting' || status === 'slain-fighting';
    const isWounded = status === 'wounded';
    const flipCss = o.facing === 'left' ? 'transform:scaleX(-1);' : '';
    const statusCls = isSlain ? ' is-slain' : (isWounded ? ' is-wounded' : '');
    const ringCol = isWounded ? '#f59e0b' : (isSlain ? '#ef4444' : m.g);

    const fallbackDataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      renderUnitModelVectorSVG(modelKey, { showBase: false })
    );

    const baseHtml = showBase
      ? `<span class="hd2d-base-pedestal" style="border-color:${ringCol};box-shadow:0 0 8px ${ringCol}55;"></span>`
      : '';

    const slainHtml = isSlain
      ? `<span class="hd2d-slain-x" style="color:${status === 'slain-shooting' ? '#ef4444' : '#fb7185'};" aria-hidden="true">✕</span>`
      : '';

    return `<div class="hd2d-sprite-box${statusCls} ${o.className || ''}" role="img" aria-label="${escXml(m.label)}">
      ${baseHtml}
      <img class="hd2d-sprite-img" src="${escXml(imgSrc)}" alt="${escXml(m.label)}" style="${flipCss}" loading="eager" decoding="async" onerror="this.onerror=null;this.src='${fallbackDataUri}';" />
      ${slainHtml}
    </div>`;
  }

  const spriteCache = new Map();

  function getModelSprite(modelKey, customPhotoUrl, onReady, unitId) {
    const m = MODEL_CATALOG[modelKey] || MODEL_CATALOG['intercessor'];
    const savedPhoto = !customPhotoUrl && unitId ? getCustomPhoto(unitId) : null;
    const effectivePhoto = customPhotoUrl || savedPhoto || null;
    const versionedSprite = m.sprite ? `${m.sprite}?v=${SPRITE_ASSET_VER}` : null;
    const srcUrl = effectivePhoto || versionedSprite || null;
    const cacheKey = effectivePhoto
      ? 'photo:' + effectivePhoto.slice(0, 64) + ':' + effectivePhoto.length
      : (srcUrl ? `png:${modelKey}:${SPRITE_ASSET_VER}` : 'svg:' + modelKey);

    const cached = spriteCache.get(cacheKey);
    if (cached && cached.loaded) return cached.img;
    if (cached) {
      if (onReady) cached.waiters.push(onReady);
      return null;
    }

    const entry = { img: new Image(), loaded: false, waiters: onReady ? [onReady] : [], fellBack: false };
    spriteCache.set(cacheKey, entry);

    entry.img.onload = () => {
      entry.loaded = true;
      entry.waiters.forEach((fn) => fn(entry.img));
      entry.waiters = [];
    };

    entry.img.onerror = () => {
      if (entry.fellBack) return;
      entry.fellBack = true;
      const svgStr = renderUnitModelVectorSVG(modelKey, { showBase: false });
      entry.img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    };

    if (srcUrl) {
      entry.img.src = srcUrl;
    } else {
      entry.fellBack = true;
      const svgStr = renderUnitModelVectorSVG(modelKey, { showBase: false });
      entry.img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    }
    return null;
  }

  return {
    MODEL_CATALOG,
    getSpriteUrl,
    getAllCustomPhotos,
    getCustomPhoto,
    setCustomPhoto,
    clearCustomPhoto,
    renderUnitModelVectorSVG,
    renderUnitModelSVG,
    getModelSprite
  };
}));
