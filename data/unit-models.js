/**
 * Warhammer 40,000 — Accurate Bespoke Miniature SVG Models (17 Iconic Units)
 * Every datasheet has its own distinct, faction-authentic vector silhouette mounted on an
 * authentic tabletop base with armor plates, iconic weapons, and live status indicators.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_MODELS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const MODEL_CATALOG = {
    'intercessor': {
      label: 'Primaris Intercessor (Mk X Tacticus)',
      base: '32mm',
      primary: '#2563eb',
      secondary: '#1e3a8a',
      trim: '#eab308',
      glow: '#ef4444',
      // Primaris Marine holding Cawl Bolt Rifle across chest with Mk X helm, wide pauldrons, backpack vents
      artwork: (c) => `
        <!-- Power pack + twin vents -->
        <rect x="44" y="25" width="32" height="22" rx="4" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="43" cy="27" r="5" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="77" cy="27" r="5" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Heavy Mk X Greaves / Legs -->
        <path d="M47 68 L41 96 L52 98 L56 76 L64 76 L68 98 L79 96 L73 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="41" y="92" width="12" height="6" rx="2" fill="${c.secondary}"/>
        <rect x="67" y="92" width="12" height="6" rx="2" fill="${c.secondary}"/>
        <!-- Knee rims -->
        <ellipse cx="48" cy="81" rx="4.5" ry="3.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1"/>
        <ellipse cx="72" cy="81" rx="4.5" ry="3.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1"/>
        <!-- Torso & Belt -->
        <path d="M44 38 L76 38 L72 68 L48 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="47" y="61" width="26" height="6" rx="1.5" fill="${c.secondary}"/>
        <!-- Imperialis Chest Wings -->
        <path d="M51 47 L60 51 L69 47 L66 53 L60 55 L54 53 Z" fill="${c.trim}"/>
        <!-- Wide Mk X Pauldrons -->
        <path d="M31 44 C31 32 45 31 48 41 L46 53 L32 51 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <path d="M89 44 C89 32 75 31 72 41 L74 53 L88 51 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <!-- Mk X Helmet + Visor -->
        <path d="M52 24 C52 16 68 16 68 24 L69 34 C65 37 55 37 51 34 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.4"/>
        <path d="M55 26 L59 27.5 L55 28.5 Z M65 26 L61 27.5 L65 28.5 Z" fill="${c.glow}"/>
        <line x1="57" y1="31.5" x2="63" y2="31.5" stroke="#0f172a" stroke-width="1.3"/>
        <line x1="58" y1="33.5" x2="62" y2="33.5" stroke="#0f172a" stroke-width="1.2"/>
        <!-- Arms & Bolt Rifle -->
        <path d="M36 50 L44 60 L54 57" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round"/>
        <path d="M84 50 L74 58 L64 56" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round"/>
        <!-- Cawl Pattern Bolt Rifle -->
        <rect x="44" y="51" width="46" height="8" rx="1.5" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
        <rect x="61" y="47" width="13" height="4" rx="1" fill="#475569"/>
        <path d="M62 59 L66 68 L71 67 L68 59 Z" fill="#334155"/>
        <rect x="90" y="53" width="8" height="4" rx="0.8" fill="#64748b"/>
        <rect x="46" y="53" width="6" height="4" fill="${c.trim}" opacity="0.8"/>
      `
    },

    'assault-intercessor': {
      label: 'Assault Intercessor (Chainsword & Pistol)',
      base: '32mm',
      primary: '#2563eb',
      secondary: '#1e3a8a',
      trim: '#eab308',
      glow: '#ef4444',
      artwork: (c) => `
        <!-- Power Pack -->
        <rect x="42" y="27" width="28" height="21" rx="4" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="40" cy="29" r="4.5" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="71" cy="28" r="4.5" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Dynamic Striding Legs -->
        <path d="M48 67 L34 95 L45 97 L56 76 L66 77 L77 97 L87 93 L72 67 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <ellipse cx="44" cy="82" rx="4.5" ry="3.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1"/>
        <ellipse cx="75" cy="82" rx="4.5" ry="3.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1"/>
        <!-- Torso leaning forward -->
        <path d="M44 40 L74 39 L71 68 L47 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M51 47 L60 51 L68 47 L65 53 L60 55 L54 53 Z" fill="${c.trim}"/>
        <!-- Pauldrons -->
        <path d="M30 46 C30 34 45 33 48 43 L45 54 L31 52 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <path d="M88 43 C88 31 73 31 70 41 L73 52 L87 50 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <!-- Helmet -->
        <path d="M51 24 C51 16 67 16 67 24 L68 34 C64 37 54 37 50 34 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.4"/>
        <path d="M54 26 L58 27.5 L54 28.5 Z M64 26 L60 27.5 L64 28.5 Z" fill="${c.glow}"/>
        <!-- Raised Right Arm + Roaring Astartes Chainsword -->
        <path d="M35 49 L25 41 L29 33" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round"/>
        <g transform="rotate(-24 28 34)">
          <rect x="24" y="6" width="8" height="29" rx="1.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1"/>
          <path d="M32 8 L36 10 L32 13 L36 15 L32 18 L36 20 L32 23 L36 25 L32 28 L36 30 L32 33" fill="#cbd5e1" stroke="#475569" stroke-width="0.7"/>
          <rect x="22" y="33" width="12" height="4" rx="1" fill="${c.trim}"/>
        </g>
        <!-- Left Arm + Heavy Bolt Pistol -->
        <path d="M82 48 L93 52" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round"/>
        <rect x="90" y="46" width="19" height="8" rx="1.2" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
        <rect x="94" y="54" width="5" height="6" fill="#334155"/>
        <rect x="108" y="48" width="4" height="4" fill="#64748b"/>
      `
    },

    'terminator': {
      label: 'Indomitus Terminator (Power Fist & Storm Bolter)',
      base: '40mm',
      primary: '#1d4ed8',
      secondary: '#172554',
      trim: '#f59e0b',
      glow: '#22c55e',
      artwork: (c) => `
        <!-- Towering Indomitus Hooded Cowl -->
        <path d="M34 32 C34 15 86 15 86 32 L89 58 L31 58 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <path d="M40 24 L80 24 L76 34 L44 34 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Massive Flat-Topped Terminator Pauldrons + Crux Terminatus -->
        <path d="M21 36 L44 32 L45 58 L20 55 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <path d="M99 36 L76 32 L75 58 L100 55 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <path d="M29 41 L35 41 M32 38 L32 48" stroke="#e2e8f0" stroke-width="2.2"/>
        <!-- Heavy Squatting Terminator Legs -->
        <path d="M40 66 L33 98 L51 99 L55 76 L65 76 L69 99 L87 98 L80 66 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="33" y="92" width="18" height="7" rx="2" fill="${c.secondary}"/>
        <rect x="69" y="92" width="18" height="7" rx="2" fill="${c.secondary}"/>
        <!-- Bulky Torso -->
        <rect x="43" y="42" width="34" height="27" rx="3" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M49 51 L60 55 L71 51 L67 57 L60 59 L53 57 Z" fill="${c.trim}"/>
        <!-- Recessed Tusked Terminator Helmet -->
        <path d="M51 32 C51 25 69 25 69 32 L70 43 L64 46 L56 46 L50 43 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.4"/>
        <rect x="53" y="34" width="5" height="2.6" rx="1" fill="${c.glow}"/>
        <rect x="62" y="34" width="5" height="2.6" rx="1" fill="${c.glow}"/>
        <path d="M55 41 L65 41 L63 45 L57 45 Z" fill="#475569"/>
        <!-- Oversized Power Fist (Left side of image / model's right) -->
        <path d="M22 54 L16 74 L33 78 L39 58 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <rect x="15" y="72" width="19" height="11" rx="3" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.6"/>
        <line x1="20" y1="73" x2="20" y2="83" stroke="${c.trim}" stroke-width="1.3"/>
        <line x1="25" y1="73" x2="25" y2="83" stroke="${c.trim}" stroke-width="1.3"/>
        <line x1="30" y1="73" x2="30" y2="83" stroke="${c.trim}" stroke-width="1.3"/>
        <!-- Twin-Barrel Storm Bolter (Right) -->
        <rect x="78" y="54" width="29" height="12" rx="2" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="106" y="55.5" width="6" height="3.5" fill="#64748b"/>
        <rect x="106" y="61" width="6" height="3.5" fill="#64748b"/>
        <rect x="86" y="66" width="9" height="8" rx="1" fill="#334155"/>
      `
    },

    'eradicator': {
      label: 'Gravis Eradicator (Heavy Melta Rifle)',
      base: '40mm',
      primary: '#2563eb',
      secondary: '#1e3a8a',
      trim: '#f97316',
      glow: '#38bdf8',
      artwork: (c) => `
        <!-- Gravis Rear Melta Canister Pack -->
        <rect x="40" y="20" width="40" height="26" rx="5" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.4"/>
        <rect x="44" y="16" width="9" height="10" rx="2" fill="#475569" stroke="${c.trim}" stroke-width="1"/>
        <rect x="67" y="16" width="9" height="10" rx="2" fill="#475569" stroke="${c.trim}" stroke-width="1"/>
        <!-- Gravis Armored Cowl & Thick Legs -->
        <path d="M44 66 L37 97 L52 99 L56 76 L64 76 L68 99 L83 97 L76 66 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.7"/>
        <rect x="37" y="92" width="15" height="7" rx="2" fill="${c.secondary}"/>
        <rect x="68" y="92" width="15" height="7" rx="2" fill="${c.secondary}"/>
        <!-- Gravis Hood & Torso -->
        <path d="M41 36 L79 36 L75 68 L45 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.6"/>
        <path d="M47 26 C47 17 73 17 73 26 L73 37 L47 37 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.4"/>
        <!-- Heavy Rounded Gravis Pauldrons -->
        <path d="M24 46 C24 30 43 29 47 41 L45 55 L26 53 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <path d="M96 46 C96 30 77 29 73 41 L75 55 L94 53 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <!-- Helmet -->
        <path d="M52 27 C52 21 68 21 68 27 L68 35 L52 35 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.3"/>
        <path d="M55 28 L59 29.5 L55 30.5 Z M65 28 L61 29.5 L65 30.5 Z" fill="${c.glow}"/>
        <!-- Massive Melta Rifle with Perforated Heat Shroud & Thermal Cable -->
        <path d="M41 44 C30 58 38 66 50 61" fill="none" stroke="#f97316" stroke-width="2.6" stroke-dasharray="3 1.5"/>
        <rect x="46" y="49" width="44" height="12" rx="2" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="90" y="50" width="21" height="10" rx="1.5" fill="#92400e" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="95" cy="55" r="1.6" fill="#fef08a"/>
        <circle cx="100" cy="55" r="1.6" fill="#fef08a"/>
        <circle cx="105" cy="55" r="1.6" fill="#fef08a"/>
        <rect x="58" y="61" width="12" height="6" rx="2" fill="#ea580c"/>
      `
    },

    'redemptor-dreadnought': {
      label: 'Redemptor Dreadnought (Macro Plasma & Fist)',
      base: '90mm',
      primary: '#2563eb',
      secondary: '#1e3a8a',
      trim: '#eab308',
      glow: '#38bdf8',
      artwork: (c) => `
        <!-- Top Exhaust Stacks -->
        <rect x="38" y="10" width="8" height="17" rx="1.5" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
        <rect x="74" y="10" width="8" height="17" rx="1.5" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
        <!-- Heavy Articulated Walker Legs -->
        <path d="M40 66 L32 82 L27 97 L46 99 L51 81 L54 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <path d="M80 66 L88 82 L93 97 L74 99 L69 81 L66 68 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="25" y="94" width="22" height="6" rx="1.5" fill="#334155"/>
        <rect x="73" y="94" width="22" height="6" rx="1.5" fill="#334155"/>
        <!-- Massive Boxy Sarcophagus Chassis -->
        <path d="M31 24 L89 24 L85 68 L35 68 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <rect x="44" y="29" width="32" height="24" rx="2" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.5"/>
        <!-- Viewing Slit -->
        <rect x="50" y="36" width="20" height="4" rx="1" fill="#0f172a"/>
        <rect x="54" y="37" width="12" height="2" fill="#ef4444"/>
        <!-- Chest Storm Bolter Ports -->
        <circle cx="38" cy="56" r="3.5" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
        <circle cx="82" cy="56" r="3.5" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
        <!-- Right Arm: Macro Plasma Incinerator (Glowing Blue Coils) -->
        <rect x="8" y="32" width="23" height="20" rx="2.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.6"/>
        <rect x="5" y="50" width="26" height="19" rx="2" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="9" y="53" width="18" height="10" rx="2" fill="${c.glow}" stroke="#e0f2fe" stroke-width="1"/>
        <line x1="13" y1="53" x2="13" y2="63" stroke="#0284c7" stroke-width="1.5"/>
        <line x1="18" y1="53" x2="18" y2="63" stroke="#0284c7" stroke-width="1.5"/>
        <line x1="23" y1="53" x2="23" y2="63" stroke="#0284c7" stroke-width="1.5"/>
        <!-- Left Arm: Redemptor Fist + Underslung Onslaught Gatling -->
        <rect x="89" y="32" width="23" height="20" rx="2.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.6"/>
        <path d="M91 52 L112 52 L114 74 L92 74 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.5"/>
        <path d="M94 74 L94 82 M100 74 L100 83 M106 74 L106 83 M111 74 L111 81" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/>
        <rect x="86" y="62" width="10" height="14" rx="1" fill="#475569"/>
      `
    },

    'ork-boyz': {
      label: 'Ork Boy (Choppa & Shoota)',
      base: '32mm',
      primary: '#16a34a',
      secondary: '#713f12',
      trim: '#d97706',
      glow: '#ef4444',
      artwork: (c) => `
        <!-- Hunched Ork Legs & Iron Boots -->
        <path d="M46 68 L38 96 L51 98 L56 77 L64 77 L69 98 L82 96 L74 68 Z" fill="${c.secondary}" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="38" y="91" width="14" height="7" rx="2" fill="#334155"/>
        <rect x="68" y="91" width="14" height="7" rx="2" fill="#334155"/>
        <!-- Broad Hunched Muscular Torso & Leather Harness -->
        <path d="M39 40 L81 40 L76 70 L44 70 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.6"/>
        <path d="M44 42 L76 66 M76 42 L44 66" stroke="#78350f" stroke-width="5"/>
        <rect x="44" y="63" width="32" height="6" fill="#451a03"/>
        <polygon points="55,63 65,63 62,70 58,70" fill="#cbd5e1"/>
        <!-- Ramshackle Iron Shoulder Pad -->
        <path d="M27 46 L44 37 L44 54 L28 56 Z" fill="#475569" stroke="#cbd5e1" stroke-width="1.5"/>
        <path d="M76 39 L92 46 L89 58 L76 54 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.4"/>
        <!-- Forward-Jutting Ork Head, Horned Cap, Tusks -->
        <path d="M48 31 C48 20 72 20 72 31 L73 45 L47 45 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M46 30 C48 18 72 18 74 30 Z" fill="#334155" stroke="#94a3b8" stroke-width="1.2"/>
        <polygon points="48,25 40,16 52,22" fill="#e2e8f0"/>
        <polygon points="72,25 80,16 68,22" fill="#e2e8f0"/>
        <circle cx="55" cy="34" r="2" fill="${c.glow}"/>
        <circle cx="65" cy="34" r="2" fill="${c.glow}"/>
        <!-- Lower Jaw & Tusks -->
        <rect x="50" y="40" width="20" height="6" rx="1.5" fill="#15803d"/>
        <polygon points="52,41 55,36 57,41" fill="#f8fafc"/>
        <polygon points="63,41 65,36 68,41" fill="#f8fafc"/>
        <!-- Raised Notched Cleaver Choppa -->
        <path d="M32 52 L21 44 L23 33" fill="none" stroke="${c.primary}" stroke-width="7" stroke-linecap="round"/>
        <path d="M18 35 L15 9 L29 14 L26 21 L29 24 L25 35 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.4"/>
        <!-- Boxy Drum-Mag Shoota -->
        <path d="M84 52 L94 58" fill="none" stroke="${c.primary}" stroke-width="7" stroke-linecap="round"/>
        <rect x="85" y="51" width="26" height="10" rx="1.5" fill="#334155" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="97" cy="64" r="5" fill="#1e293b" stroke="#64748b" stroke-width="1.2"/>
        <rect x="111" y="54" width="5" height="4" fill="#64748b"/>
      `
    },

    'ork-warboss': {
      label: 'Ork Warboss (Bosspole & Power Klaw)',
      base: '40mm',
      primary: '#15803d',
      secondary: '#7f1d1d',
      trim: '#f59e0b',
      glow: '#ef4444',
      artwork: (c) => `
        <!-- Towering Trophy Bosspole -->
        <line x1="60" y1="6" x2="60" y2="34" stroke="#94a3b8" stroke-width="3.2"/>
        <line x1="42" y1="13" x2="78" y2="13" stroke="#94a3b8" stroke-width="2.5"/>
        <circle cx="48" cy="14" r="4.5" fill="#e2e8f0" stroke="#0f172a" stroke-width="1"/>
        <circle cx="72" cy="14" r="4.5" fill="#e2e8f0" stroke="#0f172a" stroke-width="1"/>
        <polygon points="56,6 64,6 66,18 54,18" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Heavy Armoured Legs -->
        <path d="M41 66 L33 98 L51 99 L56 76 L64 76 L69 99 L87 98 L79 66 Z" fill="#334155" stroke="#0f172a" stroke-width="1.8"/>
        <!-- Hulking Boss Torso + Scrap Ironjaw Plates -->
        <path d="M32 37 L88 37 L81 70 L39 70 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <path d="M36 42 L84 42 L80 62 L40 62 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.8"/>
        <!-- Giant Spiked Pauldrons -->
        <path d="M18 46 L40 34 L42 56 L21 57 Z" fill="#475569" stroke="${c.trim}" stroke-width="2"/>
        <path d="M102 46 L80 34 L78 56 L99 57 Z" fill="#475569" stroke="${c.trim}" stroke-width="2"/>
        <polygon points="24,38 17,28 31,35" fill="#e2e8f0"/>
        <polygon points="96,38 103,28 89,35" fill="#e2e8f0"/>
        <!-- Snarling Warboss Head + Iron Jaw -->
        <path d="M47 34 C47 22 73 22 73 34 L74 48 L46 48 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.6"/>
        <rect x="46" y="42" width="28" height="8" rx="1.5" fill="#64748b" stroke="#0f172a" stroke-width="1.2"/>
        <polygon points="50,43 53,36 56,43" fill="#f8fafc"/>
        <polygon points="64,43 67,36 70,43" fill="#f8fafc"/>
        <circle cx="54" cy="34" r="2.2" fill="${c.glow}"/>
        <circle cx="66" cy="34" r="2.2" fill="${c.glow}"/>
        <!-- Colossal Hydraulic Power Klaw (Left) -->
        <rect x="10" y="54" width="22" height="16" rx="2" fill="#334155" stroke="${c.trim}" stroke-width="1.8"/>
        <path d="M11 70 L4 86 L15 80 L17 70 Z" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.3"/>
        <path d="M20 70 L20 90 L26 84 L25 70 Z" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.3"/>
        <path d="M29 70 L36 86 L26 81 L26 70 Z" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.3"/>
        <!-- Kustom Kombi-Weapon (Right) -->
        <rect x="85" y="52" width="28" height="14" rx="2" fill="#1e293b" stroke="${c.trim}" stroke-width="1.4"/>
        <rect x="112" y="54" width="5" height="4" fill="#94a3b8"/>
        <rect x="112" y="60" width="5" height="4" fill="#f97316"/>
      `
    },

    'ghazghkull': {
      label: 'Ghazghkull Thraka (Prophet of the Waaagh!)',
      base: '80mm',
      primary: '#1e293b',
      secondary: '#15803d',
      trim: '#eab308',
      glow: '#ef4444',
      artwork: (c) => `
        <!-- Twin Smoking Mega-Exhaust Stacks -->
        <rect x="33" y="8" width="9" height="22" rx="1.5" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <rect x="78" y="8" width="9" height="22" rx="1.5" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <!-- Colossal Stomping Mega-Armour Legs -->
        <path d="M36 66 L26 98 L49 100 L55 76 L65 76 L71 100 L94 98 L84 66 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.8"/>
        <rect x="25" y="92" width="24" height="8" rx="2" fill="#334155"/>
        <rect x="71" y="92" width="24" height="8" rx="2" fill="#334155"/>
        <!-- Towering Horned Bull-Skull Mega-Cowl & Torso -->
        <path d="M26 24 L94 24 L90 70 L30 70 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <!-- Iconic Giant Horns -->
        <path d="M34 26 C18 22 14 10 22 6 C25 14 31 18 42 22 Z" fill="#f1f5f9" stroke="#0f172a" stroke-width="1.4"/>
        <path d="M86 26 C102 22 106 10 98 6 C95 14 89 18 78 22 Z" fill="#f1f5f9" stroke="#0f172a" stroke-width="1.4"/>
        <!-- Recessed Ghazghkull Head + Adamantine Skull Plate -->
        <path d="M47 30 C47 20 73 20 73 30 L74 47 L46 47 Z" fill="${c.secondary}" stroke="#0f172a" stroke-width="1.5"/>
        <path d="M49 23 L71 23 L68 31 L52 31 Z" fill="#94a3b8"/>
        <circle cx="54" cy="34" r="2.5" fill="${c.glow}"/>
        <circle cx="66" cy="34" r="2.5" fill="${c.glow}"/>
        <rect x="46" y="40" width="28" height="9" fill="#64748b" stroke="#0f172a" stroke-width="1.2"/>
        <polygon points="50,41 54,35 57,41" fill="#fff"/>
        <polygon points="63,41 66,35 70,41" fill="#fff"/>
        <!-- Checkered Goff Shoulder Strip -->
        <rect x="33" y="54" width="54" height="8" fill="#0f172a"/>
        <rect x="36" y="55" width="7" height="6" fill="#f8fafc"/>
        <rect x="50" y="55" width="7" height="6" fill="#f8fafc"/>
        <rect x="64" y="55" width="7" height="6" fill="#f8fafc"/>
        <rect x="78" y="55" width="7" height="6" fill="#f8fafc"/>
        <!-- Gork's Klaw (Massive 4-Pronged Hydraulic Claw, Left) -->
        <rect x="4" y="42" width="24" height="22" rx="3" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <path d="M6 64 L2 84 L12 78 L13 64 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.2"/>
        <path d="M13 64 L14 88 L21 82 L20 64 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.2"/>
        <path d="M21 64 L29 84 L22 79 L24 64 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.2"/>
        <!-- Mork's Roar (Quad-Barrel Dakka Rotary Cannon, Right) -->
        <rect x="92" y="42" width="23" height="22" rx="2.5" fill="#334155" stroke="${c.trim}" stroke-width="1.8"/>
        <rect x="108" y="45" width="10" height="3.5" fill="#94a3b8"/>
        <rect x="108" y="50" width="10" height="3.5" fill="#94a3b8"/>
        <rect x="108" y="55" width="10" height="3.5" fill="#94a3b8"/>
        <rect x="108" y="60" width="10" height="3.5" fill="#94a3b8"/>
      `
    },

    'csm-legionaries': {
      label: 'Chaos Legionary (Horned Helm & Chainsword)',
      base: '32mm',
      primary: '#991b1b',
      secondary: '#450a0a',
      trim: '#d97706',
      glow: '#22c55e',
      artwork: (c) => `
        <!-- Splayed Chaos Anvilus Backpack Thrusters -->
        <path d="M35 20 L48 30 L72 30 L85 20 L82 40 L38 40 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.4"/>
        <circle cx="34" cy="21" r="4.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1.4"/>
        <circle cx="86" cy="21" r="4.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1.4"/>
        <!-- Greaves with Jagged Trim -->
        <path d="M46 68 L39 97 L52 98 L56 76 L64 76 L68 98 L81 97 L74 68 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <!-- Torso + Chaos Star -->
        <path d="M43 39 L77 39 L72 68 L48 68 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.6"/>
        <circle cx="60" cy="52" r="5" fill="none" stroke="${c.trim}" stroke-width="1.6"/>
        <path d="M60 44 L60 60 M52 52 L68 52 M55 47 L65 57 M65 47 L55 57" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Spiked Chaos Pauldrons -->
        <path d="M29 45 C29 33 44 32 48 42 L45 54 L31 52 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <path d="M91 45 C91 33 76 32 72 42 L75 54 L89 52 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2"/>
        <polygon points="33,35 26,27 38,33" fill="${c.trim}"/>
        <polygon points="87,35 94,27 82,33" fill="${c.trim}"/>
        <!-- Iconic Horned Chaos Helmet -->
        <path d="M51 25 C51 17 69 17 69 25 L69 35 L51 35 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.4"/>
        <path d="M51 23 C42 20 39 11 45 7 C46 14 49 17 55 20 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.1"/>
        <path d="M69 23 C78 20 81 11 75 7 C74 14 71 17 65 20 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.1"/>
        <path d="M54 27 L58 29 L54 30 Z M66 27 L62 29 L66 30 Z" fill="${c.glow}"/>
        <!-- Chaos Chainsword (Left) & Boltgun (Right) -->
        <g transform="rotate(-18 26 42)">
          <rect x="22" y="14" width="7.5" height="32" rx="1.2" fill="#1e293b" stroke="${c.trim}" stroke-width="1.2"/>
          <path d="M29.5 16 L33 19 L29.5 22 L33 25 L29.5 28 L33 31 L29.5 34 L33 37 L29.5 40" fill="#cbd5e1"/>
        </g>
        <rect x="82" y="50" width="26" height="9" rx="1.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1.2"/>
        <path d="M96 59 L99 67 L104 66 L101 59 Z" fill="#334155"/>
      `
    },

    'custodian-guard': {
      label: 'Custodian Guard (Auramite & Guardian Spear)',
      base: '40mm',
      primary: '#d97706',
      secondary: '#92400e',
      trim: '#fef08a',
      glow: '#38bdf8',
      artwork: (c) => `
        <!-- Flowing Crimson Cloak behind -->
        <path d="M36 42 L26 95 L94 95 L84 42 Z" fill="#991b1b" stroke="#7f1d1d" stroke-width="1.5"/>
        <!-- Auramite Greaves -->
        <path d="M47 67 L40 97 L52 98 L56 76 L64 76 L68 98 L80 97 L73 67 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <!-- Sculpted Auramite Cuirass & Pteruges -->
        <path d="M43 39 L77 39 L73 68 L47 68 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.8"/>
        <path d="M47 66 L44 77 M53 66 L52 78 M60 66 L60 79 M67 66 L68 78 M73 66 L76 77" stroke="#991b1b" stroke-width="3.2"/>
        <!-- Ornate Eagle-Wing Pauldrons -->
        <path d="M26 45 C26 31 44 30 48 41 L46 56 L28 54 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <path d="M94 45 C94 31 76 30 72 41 L74 56 L92 54 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <!-- Tall Conical Plumed Custodian Helm -->
        <path d="M52 24 L60 9 L68 24 L69 36 L51 36 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <path d="M60 9 C70 4 78 10 79 20 C73 16 67 16 61 15 Z" fill="#dc2626"/>
        <rect x="54" y="27" width="4.5" height="2" fill="${c.glow}"/>
        <rect x="61.5" y="27" width="4.5" height="2" fill="${c.glow}"/>
        <!-- Towering Guardian Spear (Halberd Polearm + Energy Blade + Integrated Bolter) -->
        <line x1="92" y1="22" x2="88" y2="98" stroke="#92400e" stroke-width="3.2"/>
        <rect x="86" y="24" width="12" height="10" rx="1.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1"/>
        <path d="M92 4 L100 17 L94 25 L88 25 L87 14 Z" fill="${c.glow}" stroke="#e0f2fe" stroke-width="1.3"/>
      `
    },

    'leman-russ': {
      label: 'Leman Russ Battle Tank (Turret & Sponsons)',
      base: 'Hull',
      primary: '#4d7c0f',
      secondary: '#365314',
      trim: '#bef264',
      glow: '#f97316',
      artwork: (c) => `
        <!-- Iconic Rhomboid Side Track Units -->
        <path d="M12 64 L24 48 L96 48 L108 64 L98 92 L22 92 Z" fill="#334155" stroke="#0f172a" stroke-width="2"/>
        <path d="M18 65 L27 53 L93 53 L102 65 L94 87 L26 87 Z" fill="${c.secondary}" stroke="${c.primary}" stroke-width="2"/>
        <!-- Track Road Wheels & Links -->
        <circle cx="32" cy="80" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="46" cy="80" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="60" cy="80" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="74" cy="80" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="88" cy="80" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <!-- Armoured Hull Body & Side Sponson -->
        <path d="M26 50 L94 50 L90 72 L30 72 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="46" y="58" width="22" height="14" rx="2" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <rect x="68" y="62" width="12" height="5" fill="#1e293b"/>
        <!-- Hull Lascannon -->
        <rect x="88" y="58" width="19" height="5" rx="1" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
        <!-- Angular Leman Russ Turret + Commander Cupola -->
        <path d="M35 30 L76 30 L82 50 L30 50 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.8"/>
        <rect x="40" y="23" width="16" height="7" rx="2" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.1"/>
        <!-- Thick Battle Cannon Barrel + Muzzle Brake -->
        <rect x="76" y="34" width="35" height="9" rx="1.5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.3"/>
        <rect x="107" y="32" width="8" height="13" rx="1.5" fill="#334155" stroke="#cbd5e1" stroke-width="1.2"/>
        <rect x="33" y="42" width="14" height="3" fill="${c.trim}" opacity="0.7"/>
      `
    },

    'termagant': {
      label: 'Tyranid Termagant (Fleshborer Bio-Form)',
      base: '28.5mm',
      primary: '#e2d9f3',
      secondary: '#7e22ce',
      trim: '#c084fc',
      glow: '#facc15',
      artwork: (c) => `
        <!-- Whipping Barbed Tail -->
        <path d="M35 66 C16 66 10 52 18 42 C22 37 26 43 22 48" fill="none" stroke="${c.primary}" stroke-width="5" stroke-linecap="round"/>
        <!-- Digitigrade Hooved Hind Legs -->
        <path d="M44 64 L33 78 L42 94 L35 96" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M58 64 L54 78 L63 94 L57 96" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Crouched Organic Ribbed Body -->
        <ellipse cx="56" cy="60" rx="22" ry="12" fill="${c.primary}" stroke="#4c1d95" stroke-width="1.5"/>
        <!-- Segmented Chitin Dorsal Carapace -->
        <path d="M32 56 C38 42 66 40 78 52 C68 55 44 59 32 56 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.6"/>
        <path d="M44 46 L48 55 M56 44 L59 54 M68 46 L69 53" stroke="${c.trim}" stroke-width="1.3"/>
        <!-- Crested Alien Head & Fanged Maw -->
        <path d="M72 44 L98 46 L90 54 L100 58 L78 59 Z" fill="${c.secondary}" stroke="#0f172a" stroke-width="1.4"/>
        <circle cx="86" cy="49" r="2" fill="${c.glow}"/>
        <!-- Symbiotic Fleshborer Rifle -->
        <path d="M62 64 L78 73 L96 71" fill="none" stroke="${c.primary}" stroke-width="5" stroke-linecap="round"/>
        <path d="M72 67 L105 64 L108 72 L75 76 Z" fill="#9333ea" stroke="${c.trim}" stroke-width="1.3"/>
        <circle cx="84" cy="71" r="2.2" fill="#f43f5e"/>
        <circle cx="94" cy="70" r="2.2" fill="#f43f5e"/>
      `
    },

    'hive-tyrant': {
      label: 'Tyranid Hive Tyrant (Bonesword & Talons)',
      base: '60mm',
      primary: '#e2d9f3',
      secondary: '#6b21a8',
      trim: '#d8b4fe',
      glow: '#facc15',
      artwork: (c) => `
        <!-- Long Spiked Tail -->
        <path d="M44 72 C20 76 14 92 28 96" fill="none" stroke="${c.primary}" stroke-width="6" stroke-linecap="round"/>
        <!-- Massive Hooved Monstrous Legs -->
        <path d="M48 64 L36 81 L44 97" fill="none" stroke="${c.primary}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M72 64 L84 81 L76 97" fill="none" stroke="${c.primary}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Dorsal Chimney Spore Vents & Ribbed Torso -->
        <path d="M36 22 L44 38 M46 16 L52 35 M74 16 L68 35 M84 22 L76 38" stroke="${c.secondary}" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M42 36 L78 36 L74 70 L46 70 Z" fill="${c.primary}" stroke="#4c1d95" stroke-width="1.6"/>
        <path d="M38 35 C45 27 75 27 82 35 L76 52 L44 52 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.6"/>
        <!-- Iconic Triple-Horned Crown Crest Head -->
        <path d="M46 28 L60 7 L74 28 L68 42 L52 42 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.8"/>
        <path d="M51 22 L43 10 L56 20 M69 22 L77 10 L64 20" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.2"/>
        <circle cx="55" cy="34" r="2.2" fill="${c.glow}"/>
        <circle cx="65" cy="34" r="2.2" fill="${c.glow}"/>
        <!-- Lower Pair: Curved Scything Talons -->
        <path d="M45 55 L26 62 L18 79" fill="none" stroke="#dc2626" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M75 55 L94 62 L102 79" fill="none" stroke="#dc2626" stroke-width="4.5" stroke-linecap="round"/>
        <!-- Upper Right Arm: Monstrous Bonesword -->
        <path d="M42 42 L26 36 L14 14 L24 18 L30 34 Z" fill="#f8fafc" stroke="#dc2626" stroke-width="1.5"/>
        <!-- Upper Left Arm: Barbed Lash Whip -->
        <path d="M78 42 C96 36 108 26 104 14 C100 8 92 14 96 20" fill="none" stroke="#be123c" stroke-width="3.5" stroke-linecap="round"/>
      `
    },

    'necron-warriors': {
      label: 'Necron Warrior (Living Metal & Gauss Flayer)',
      base: '32mm',
      primary: '#94a3b8',
      secondary: '#334155',
      trim: '#cbd5e1',
      glow: '#10b981',
      artwork: (c) => `
        <!-- Gaunt Skeletal Legs -->
        <path d="M50 66 L44 82 L47 97 M70 66 L76 82 L73 97" fill="none" stroke="${c.primary}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="44" cy="82" r="3" fill="${c.secondary}"/>
        <circle cx="76" cy="82" r="3" fill="${c.secondary}"/>
        <!-- Ribbed Spine & Pelvis -->
        <path d="M48 62 L72 62 L66 70 L54 70 Z" fill="${c.secondary}" stroke="${c.primary}" stroke-width="1.2"/>
        <line x1="60" y1="44" x2="60" y2="63" stroke="${c.primary}" stroke-width="4"/>
        <!-- Hunched Angular Shoulders & Cartouche Chest -->
        <path d="M35 38 L85 38 L76 55 L44 55 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <polygon points="60,41 66,47 60,54 54,47" fill="${c.secondary}" stroke="${c.glow}" stroke-width="1.3"/>
        <circle cx="60" cy="47.5" r="2" fill="${c.glow}"/>
        <!-- Necron Death-Mask Metallic Skull -->
        <path d="M52 24 C52 16 68 16 68 24 L66 36 L54 36 Z" fill="${c.trim}" stroke="#0f172a" stroke-width="1.4"/>
        <rect x="54.5" y="25" width="4" height="2.4" rx="0.8" fill="${c.glow}"/>
        <rect x="61.5" y="25" width="4" height="2.4" rx="0.8" fill="${c.glow}"/>
        <line x1="56" y1="32" x2="64" y2="32" stroke="#0f172a" stroke-width="1.3"/>
        <!-- Gauss Flayer with Glowing Green Energy Rod & Axe Bayonet -->
        <path d="M38 45 L47 58 M82 45 L72 58" stroke="${c.primary}" stroke-width="4.5" stroke-linecap="round"/>
        <rect x="42" y="53" width="56" height="8" rx="1.5" fill="#1e293b" stroke="#64748b" stroke-width="1.1"/>
        <rect x="52" y="55.5" width="38" height="3" rx="1" fill="${c.glow}"/>
        <path d="M84 61 L99 61 L96 71 L86 67 Z" fill="${c.trim}" stroke="#0f172a" stroke-width="1.1"/>
      `
    },

    'wraithguard': {
      label: 'Aeldari Wraithguard (Spirit-Helm & Wraithcannon)',
      base: '40mm',
      primary: '#f8fafc',
      secondary: '#0369a1',
      trim: '#38bdf8',
      glow: '#f43f5e',
      artwork: (c) => `
        <!-- Tall Elegant Wraith Legs -->
        <path d="M51 64 L43 97 L51 98 L58 72 L62 72 L69 98 L77 97 L69 64 Z" fill="${c.secondary}" stroke="#0f172a" stroke-width="1.4"/>
        <!-- Narrow Wasp-Waist & High-Collared Curved Shoulder Vanes -->
        <path d="M32 34 L46 42 L74 42 L88 34 L82 52 L67 65 L53 65 L38 52 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.5"/>
        <path d="M30 28 C30 20 40 24 44 38 M90 28 C90 20 80 24 76 38" fill="none" stroke="${c.primary}" stroke-width="5" stroke-linecap="round"/>
        <!-- Spirit Stone Chest Gem -->
        <ellipse cx="60" cy="50" rx="3.5" ry="5" fill="${c.glow}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Unmistakable Elongated Smooth Domed Spirit-Helm -->
        <path d="M52 38 C50 18 55 7 60 7 C65 7 70 18 68 38 C64 42 56 42 52 38 Z" fill="${c.primary}" stroke="#0f172a" stroke-width="1.5"/>
        <ellipse cx="60" cy="18" rx="2.5" ry="4" fill="${c.trim}" opacity="0.7"/>
        <!-- Oversized Sweeping Wraithcannon -->
        <path d="M40 48 L50 57 M80 48 L68 57" stroke="${c.secondary}" stroke-width="5" stroke-linecap="round"/>
        <path d="M46 54 L96 47 L106 54 L96 62 L46 60 Z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="1.5"/>
        <line x1="60" y1="55" x2="98" y2="54" stroke="${c.trim}" stroke-width="2.5"/>
        <circle cx="64" cy="55" r="2.6" fill="${c.glow}"/>
      `
    },

    'crisis-battlesuit': {
      label: 'T\'au XV8 Crisis Battlesuit (Jetpack & Twin Cannons)',
      base: '50mm',
      primary: '#f8fafc',
      secondary: '#ea580c',
      trim: '#334155',
      glow: '#38bdf8',
      artwork: (c) => `
        <!-- Twin Dorsal Jetpack Thrusters + Sweeping Antenna Fins -->
        <rect x="33" y="16" width="12" height="24" rx="2" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.4"/>
        <rect x="75" y="16" width="12" height="24" rx="2" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.4"/>
        <line x1="45" y1="18" x2="41" y2="6" stroke="${c.trim}" stroke-width="2"/>
        <line x1="75" y1="18" x2="79" y2="6" stroke="${c.trim}" stroke-width="2"/>
        <!-- Angular Mecha Reverse-Knee Legs -->
        <path d="M46 64 L36 80 L45 96 L36 98 L53 98 L56 76 L64 76 L67 98 L84 98 L75 96 L84 80 L74 64 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <!-- Geometric Boxy XV8 Torso -->
        <path d="M39 34 L81 34 L76 66 L44 66 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.8"/>
        <rect x="46" y="40" width="28" height="16" rx="2" fill="${c.secondary}"/>
        <circle cx="60" cy="48" r="4.5" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.2"/>
        <!-- Rectangular T'au Sensor Head -->
        <rect x="52" y="21" width="16" height="12" rx="2" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.4"/>
        <circle cx="60" cy="27" r="3.2" fill="${c.glow}" stroke="#0f172a" stroke-width="1"/>
        <!-- Twin Arm-Mounted Burst Cannons -->
        <rect x="16" y="40" width="22" height="14" rx="2" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <rect x="6" y="43" width="14" height="3" fill="#475569"/>
        <rect x="6" y="48" width="14" height="3" fill="#475569"/>
        <rect x="82" y="40" width="22" height="14" rx="2" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.5"/>
        <rect x="100" y="43" width="14" height="3" fill="#475569"/>
        <rect x="100" y="48" width="14" height="3" fill="#475569"/>
      `
    },

    'knight-paladin': {
      label: 'Imperial Knight Paladin (Battle Cannon & Chainsword)',
      base: '170×105mm',
      primary: '#6d28d9',
      secondary: '#1e1b4b',
      trim: '#eab308',
      glow: '#38bdf8',
      artwork: (c) => `
        <!-- Top Exhaust Chimneys & Carapace Mount -->
        <rect x="40" y="7" width="7" height="14" rx="1" fill="#475569" stroke="${c.trim}" stroke-width="1"/>
        <rect x="73" y="7" width="7" height="14" rx="1" fill="#475569" stroke="${c.trim}" stroke-width="1"/>
        <!-- Towering Armoured Walker Legs -->
        <path d="M40 62 L29 82 L26 98 L45 99 L49 81 L54 66 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.7"/>
        <path d="M80 62 L91 82 L94 98 L75 99 L71 81 L66 66 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.7"/>
        <!-- Hanging Heraldic Banner Tabard -->
        <path d="M53 63 L67 63 L65 86 L60 92 L55 86 Z" fill="#dc2626" stroke="${c.trim}" stroke-width="1.4"/>
        <!-- Massive Arched Cathedral Carapace -->
        <path d="M23 36 C25 14 95 14 97 36 L92 54 L28 54 Z" fill="${c.primary}" stroke="${c.trim}" stroke-width="2.2"/>
        <path d="M35 34 L85 34 L79 64 L41 64 Z" fill="${c.secondary}" stroke="${c.trim}" stroke-width="1.6"/>
        <!-- Recessed Knightly Faceplate Mask + Tilting Shield -->
        <path d="M52 33 L68 33 L66 47 L60 51 L54 47 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.4"/>
        <rect x="54.5" y="38" width="4" height="2.4" fill="${c.glow}"/>
        <rect x="61.5" y="38" width="4" height="2.4" fill="${c.glow}"/>
        <path d="M34 38 L44 38 L44 49 L39 53 L34 49 Z" fill="#dc2626" stroke="${c.trim}" stroke-width="1.3"/>
        <!-- Right Arm: Rapid-Fire Battle Cannon -->
        <rect x="6" y="40" width="22" height="14" rx="2" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.6"/>
        <rect x="2" y="54" width="12" height="28" rx="1.5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="4" y="79" width="8" height="6" fill="#475569"/>
        <!-- Left Arm: Colossal Reaper Chainsword -->
        <rect x="92" y="40" width="22" height="14" rx="2" fill="${c.primary}" stroke="${c.trim}" stroke-width="1.6"/>
        <rect x="99" y="54" width="11" height="36" rx="1.5" fill="#1e293b" stroke="${c.trim}" stroke-width="1.4"/>
        <path d="M110 56 L115 60 L110 64 L115 68 L110 72 L115 76 L110 80 L115 84 L110 88" fill="#e2e8f0"/>
      `
    }
  };

  /**
   * Renders a crisp inline SVG for any Warhammer 40K unit model.
   * @param {string} modelKey - key in MODEL_CATALOG
   * @param {object} opts - { width, height, status: 'intact'|'wounded'|'slain-shooting'|'slain-fighting', showBase: true, accentOverride }
   */
  function renderUnitModelSVG(modelKey, opts) {
    const o = opts || {};
    const m = MODEL_CATALOG[modelKey] || MODEL_CATALOG['intercessor'];
    const status = o.status || 'intact';
    const showBase = o.showBase !== false;
    const cls = o.className || '';
    const c = {
      primary: o.accentOverride || m.primary,
      secondary: m.secondary,
      trim: m.trim,
      glow: m.glow
    };

    const isSlain = status === 'slain-shooting' || status === 'slain-fighting';
    const isWounded = status === 'wounded';
    const filterStyle = isSlain
      ? 'opacity: 0.34; filter: grayscale(0.85);'
      : isWounded
        ? 'filter: drop-shadow(0 0 4px rgba(245,158,11,0.55));'
        : 'filter: drop-shadow(0 2px 4px rgba(0,0,0,0.28));';

    const baseSvg = showBase ? `
      <ellipse cx="60" cy="102" rx="44" ry="11" fill="#0f172a" opacity="0.45"/>
      <ellipse cx="60" cy="100" rx="42" ry="9.5" fill="#1e293b" stroke="${isWounded ? '#f59e0b' : isSlain ? '#ef4444' : '#475569'}" stroke-width="2"/>
      <ellipse cx="60" cy="99" rx="35" ry="6.5" fill="#334155" opacity="0.65"/>
    ` : '';

    const statusOverlay = isSlain ? `
      <g opacity="0.92">
        <line x1="24" y1="22" x2="96" y2="94" stroke="${status === 'slain-shooting' ? '#ef4444' : '#f97316'}" stroke-width="7" stroke-linecap="round"/>
        <line x1="96" y1="22" x2="24" y2="94" stroke="${status === 'slain-shooting' ? '#ef4444' : '#f97316'}" stroke-width="7" stroke-linecap="round"/>
      </g>
    ` : isWounded ? `
      <g opacity="0.88">
        <circle cx="96" cy="24" r="11" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5"/>
        <text x="96" y="29" text-anchor="middle" font-size="14" font-weight="800" fill="#0f172a">!</text>
      </g>
    ` : '';

    return `<svg viewBox="0 0 120 116" class="${cls}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${m.label}">
      ${baseSvg}
      <g style="${filterStyle}">${m.artwork(c)}</g>
      ${statusOverlay}
    </svg>`;
  }

  return {
    MODEL_CATALOG,
    renderUnitModelSVG
  };
}));
