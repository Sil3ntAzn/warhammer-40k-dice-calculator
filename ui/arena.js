/**
 * Warhammer 40,000 — HD-2D Dawn of War Battlefield Arena & Hivemind Live Dice Console
 * Synchronizes 60 FPS 2.5D Dawn of War squad combat animations with real-time step-by-step
 * Hivemind-style 2D D6 dice rows and segmented wound bars for BOTH units.
 *
 * Visual Accuracy Features:
 *  - Exact 1-to-1 unit model counts (1 to 30+ models, zero artificial cap) in centered staggered
 *    battlefield formations with live per-model casualty tracking.
 *  - Weapon-accurate ranged animations across all 114 weapons (bolters, dakka/gatling hail,
 *    lasguns, lascannons, hypersonic railguns, bright lances, plasma/ion orbs, melta heat lances,
 *    arc lightning bolts, Necron gauss flayers, flamers/warpflamers/acid sprays, psychic warp,
 *    parabolic arcing missiles/grenades/artillery with blast shockwaves, shuriken discs, bio-barbs)
 *    firing directly from alive attacking models with muzzle flashes.
 *  - Weapon-accurate melee & charge animations across all 69 weapons (chainsaw saw-tooth tears,
 *    leaping overhead hammer/axe slams with crater shockwaves, power fist/klaw haymakers, sweeping
 *    reaper scythe arcs, feral claw rakes/lash whip, tank/monster rams, and faction-colored energy
 *    blades) + smooth Charge Rush sprints with dust clouds, speed-lines, and failed-charge skids.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_ARENA = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const PIP_COORDS = {
    1: [[12, 12]],
    2: [[7, 7], [17, 17]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]]
  };

  function dieSvg(face) {
    const pips = PIP_COORDS[face] || PIP_COORDS[1];
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${pips.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.3" fill="#ffffff"/>`).join('')}</svg>`;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function clamp01(t) {
    return t <= 0 ? 0 : (t >= 1 ? 1 : t);
  }
  function easeOutCubic(t) {
    const u = 1 - clamp01(t);
    return 1 - u * u * u;
  }
  function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  function easeOutBack(t) {
    const x = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  /**
   * Computes balanced, centered battlefield formation row counts summing to EXACTLY `n` models.
   * Examples: 1->[1], 3->[3], 5->[3,2], 10->[5,5], 15->[5,5,5], 20->[7,7,6], 30->[8,8,7,7].
   */
  function buildFormationRows(n) {
    const count = Math.max(1, Math.round(n || 1));
    if (count <= 3) return [count];
    const numRows = count <= 10 ? 2 : (count <= 21 ? 3 : 4);
    const base = Math.floor(count / numRows);
    const rem = count % numRows;
    const rows = [];
    for (let r = 0; r < numRows; r++) {
      rows.push(base + (r < rem ? 1 : 0));
    }
    return rows;
  }

  /**
   * Classifies every ranged weapon across all 1,006 datasheets into its exact HD-2D animation profile
   * using weapon name, Torrent/Blast/Indirect/Melta/Precision/Psychic keywords, and Strength caliber.
   */
  function classifyRangedWeapon(weaponName, isTorrent, modelProj, abilities, weaponS) {
    const n = String(weaponName || '').toLowerCase();
    const abs = Array.isArray(abilities) ? abilities : [];

    if (/^kombi[- ](?:rokkit|skorcha)\s+[—–-]\s+shoota$/.test(n)) return 'gatling';

    // 1. Sonic / Noise / Screaming Shockwave Weapons (Emperor's Children, Daemons, Tyranids)
    if (!n.includes("mork's roar") && (
      n.includes('blastmaster') || n.includes('sonic') || n.includes('doom siren') ||
      n.includes('cacophon') || n.includes('bio-scream') || n.includes('psychic scream') ||
      n.includes('screamer') || n.includes('warp-scream') || n.includes('siren')
    )) return 'sonic';

    // 2. Torrent / Flamers / Warpflamers / Acid Sprays
    if (n.includes('warpflamer') || n.includes('baleflamer') || n.includes('warpfire') || n.includes('flames of tzeentch')) return 'warpflamer';
    if (n.includes('plague spewer') || n.includes('acid spray') || n.includes('plaguespurt') ||
        n.includes('plaguesprayer') || n.includes('liquefier') || n.includes('chem cannon') ||
        n.includes('plague belcher') || n.includes('foul blight') || n.includes('bile')) return 'acidflamer';
    if (/\bd[ -]scythe/.test(n)) return 'warpjet';
    if (n.includes('flamer') || n.includes('skorcha') || n === 'burna' || (n.includes('incinerator') && !n.includes('plasma')) ||
        n.includes('pyreblaster') || n.includes('pyrecannon') || n.includes('pyre pistol') ||
        n.includes('inferno cannon') || n.includes('immolation') || n.includes('flame')) return 'flamer';

    // 3. Titanic & Super-Heavy Hyper-Beams (Titans, Shadowsword, Ta'unar, Manta, Seraptek, Wraithknight)
    if (n.includes('volcano') || n.includes('belicosa') || n.includes('turbolaser') ||
        n.includes('turbo-laser') || n.includes('heavy pulsar') || n.includes('conversion beam') ||
        n.includes('neutron laser') || n.includes('eradication beamer') || n.includes('laser blaster') ||
        n.includes('volkite destructor') || n.includes('synaptic obliterator') ||
        n.includes('transdimensional projector')) return 'titanicbeam';

    // 4. Melta / Thermal / Fusion / Magma / Volkite superheated beams
    if (n.includes('melta') || n.includes('thermal') || n.includes('fusion') || n.includes('daemonbreath') ||
        n.includes('wailing doom') || n.includes('magma') || n.includes('heat lance') || n.includes('firepike') ||
        n.includes('volkite') || abs.includes('MELTA')) return 'melta';

    // 5. Electric Arc / Tesla / Haywire Lightning
    if (n.includes('arc rifle') || n.includes('arc cannon') || n.includes('arc pistol') || n.includes('arc blaster') ||
        n.includes('tesla') || n.includes('haywire') || n.includes('lightning') || n.includes('shokk') ||
        n.includes('zzap') || n.includes('electro')) return 'arc';

    // 6. Necron Gauss, Doomsday, Death Ray & Enmitic Emerald Beams
    if (n.includes('gauss') || n.includes('doomsday') || n.includes('gaze of death') ||
        n.includes('death ray') || n.includes('enmitic') || n.includes('staff of light') ||
        n.includes('tachyon')) return 'gauss';

    // 7. Precision Sniper Rifles (Vindicare Exitus, Eliminators, Rangers, Deathmarks)
    if (n.includes('exitus') || n.includes('sniper') || n.includes('arquebus')) return 'sniper';

    // 8. Hypersonic Railgun & High-Powered Beam Lances
    if (n.includes('rail rifle') || n.includes('railgun') || n.includes('rail cannon') || n.includes('magna-rail')) return 'railgun';
    if (n.includes('bright lance') || n.includes('wraithcannon') || n.includes('volkanite') ||
        n.includes('dark lance') || n.includes('prism cannon') ||
        n.includes('pulse laser') || n.includes('disintegrator')) return 'brightlance';
    if (n.includes('lascannon') || n.includes('laser') || n.includes('las-talon') || n.includes('las fusil') ||
        n.includes('the lantern')) return 'lascannon';
    if (n.includes('lasgun') || n.includes('laspistol') || n.includes('lascarbine') ||
        n.includes('hot-shot') || n.includes('hellgun') || n.includes('long-las') || n.includes('long las')) return 'lasgun';

    // 9. Psychic / Warp / Nurgle Miasma
    if (n.includes('rotwind') || n.includes('plague wind') || n.includes('pestilent')) return 'acidpsychic';
    if (n.includes('gaze of magnus') || n.includes('firestorm') || n.includes('malefic') ||
        n.includes('witchfire') || n.includes('doombolt') || n.includes('eldritch')) return 'psychic';

    // 10. Heavy Siege Artillery & Indirect Ordnance (Supa-Kannon, Earthshaker, Demolisher, Whirlwind, Plagueburst, Mortars)
    if (n.includes('supa-kannon') || n.includes('earthshaker') || n.includes('medusa') || n.includes('mortar') ||
        n.includes('tremor') || n.includes('quake') ||
        n.includes('lobba') || n.includes('plagueburst') || n.includes('defiler cannon') || n.includes('whirlwind') ||
        n.includes('stormshard') || n.includes('siege cannon') || n.includes('bombard') ||
        n.includes('d-cannon') || n.includes('night spinner') || n.includes('shadow weaver') ||
        n.includes('spore mine')) {
      return 'artillery';
    }

    // 11. Plasma / Ion / Ectoplasma / Bio-Plasmic / Venom Cannon orbs
    if (n.includes('heavy venom') || n.includes('venom cannon') || n.includes('stranglethorn') || n.includes('barbed strangler')) return 'acidplasma';
    if (n.includes('ectoplasma') || n.includes('bio-plasmic') || n.includes('bio-plasma') || n.includes('graviton') || n.includes('grav-')) return 'violetplasma';
    if (n.includes('plasma') || n.includes('sunfury') || n.includes('starcannon') || n.includes('suncannon') || /\bion\b/.test(n) ||
        n.includes('mega-blasta') || n.includes('kustom mega')) return 'plasma';
    if (n.includes('pulse rifle') || n.includes('pulse carbine') || n.includes('pulse blaster') ||
        n.includes('pulse pistol') || n.includes('pulse blastcannon') || n.includes('pulse ordnance') ||
        n.includes('burst cannon')) return 'pulse';

    // 12. Parabolic Arcing Ordnance: Missiles, Rokkits, Grenades, Battle Cannons, Blight Launchers
    if (n.includes('missile') || n.includes('rokkit') || n.includes('grenade') || n.includes('blight launcher') ||
        n.includes('multi-launcher') || n.includes('havoc launcher') || n.includes('seeker') ||
        n.includes('hunter-killer') || /\brocket/.test(n) || /\blauncher\b/.test(n) ||
        /\b(?:frag|krak)\b/.test(n)) return 'missile';
    if (n.includes('battle cannon') || n.includes('vanquisher') || n.includes('demolisher') ||
        n.includes('hellhammer') || n.includes('stormsword') || n.includes('banesword') ||
        n.includes('oppressor') || n.includes('pulveriser') || n.includes('killkannon')) return 'shell';

    // 13. Shuriken Discs / Splinters & Tyranid Organic Bio-Barbs
    if (n.includes('shuriken') || n.includes('splinter') || n.includes('shredder') || n.includes('death spinner')) return 'shuriken';
    if (n.includes('fleshborer') || n.includes('spinefist') || n.includes('strangleweb') ||
        n.includes('devourer') || n.includes('deathspitter') || n.includes('impaler') ||
        n.includes('spike rifle') || n.includes('rupture cannon') || n.includes('borer') || n.includes('stinger')) return 'bio';

    // 14. Rapid-Fire Gatling / Autocannon / Dakka / Storm Bolter hails
    if (n.includes('gatling') || n.includes('assault cannon') || n.includes('chaincannon') ||
        n.includes('soulreaper') || n.includes('autocannon') || n.includes('snazzgun') || n.includes("mork's roar") ||
        n.includes('storm bolter') || n.includes('shoota') || n.includes('slugga') || n.includes('stubber') ||
        n.includes('defensive array') || n.includes('punisher') || n.includes('exterminator') || n.includes('hurricane') ||
        n.includes('rotary') || n.includes('dakka') || n.includes('deffgun') || n.includes('mega-bolter') ||
        n.includes('heavy bolter') || n.includes('supa-gatler') || n.includes('hydra') ||
        n.includes('grot blasta') || n.includes('autogun') || n.includes('shotgun')) return 'gatling';

    // 15. Classic Bolter / Gyrojet shells
    if (n.includes('bolt') || n.includes('combi') || n.includes('kombi') || n.includes('guardian spear') ||
        n.includes('psycannon') || n.includes('psilencer') || n.includes('talon of horus')) return 'bolter';
    if (n.includes('synaptic disintegrator') || n.includes('ranger long') || n.includes('marksman')) return 'sniper';

    // Profile abilities inform ambiguous names after recognizable weapon families.
    if (abs.includes('PSYCHIC')) return 'psychic';
    if (isTorrent) return 'spray';
    if (abs.includes('INDIRECT FIRE')) return 'artillery';
    if (abs.includes('BLAST')) return 'shell';
    if (abs.includes('PRECISION')) return 'sniper';
    if (Number(weaponS) >= 12) return modelProj || 'shell';

    return modelProj || 'bolter';
  }

  function planRangedShots(event, limit) {
    const attacks = Math.max(0, Number(event.attacks) || 0);
    const count = Math.min(attacks, limit);
    if (!count) return [];
    if (count === attacks && event.hitTrace?.length === count) return event.hitTrace;
    const hits = Math.max(0, Math.min(attacks, event.attackHits ?? event.totalHits ?? attacks));
    let shownHits = Math.round(count * hits / attacks);
    if (count > 1 && hits > 0 && hits < attacks) shownHits = Math.max(1, Math.min(count - 1, shownHits));
    return Array.from({ length: count }, (_, index) =>
      Math.floor((index + 1) * shownHits / count) > Math.floor(index * shownHits / count)
    );
  }

  /**
   * Classifies every melee weapon across all 1,006 datasheets into its exact Dawn of War HD-2D
   * animation archetype (visual slash/jaw/lance/shockwave + unit body motion + faction color).
   */
  function classifyMeleeWeapon(weaponName, isDevastating, abilities, weaponS) {
    const n = String(weaponName || '').toLowerCase();
    const abs = Array.isArray(abilities) ? abilities : [];

    // 1. Chainsaw / Chainblade / Chain-Cleaver / Chainaxe / Eviscerator / Killsaw
    if (n.includes('chainsword') || n.includes('chainblade') || n.includes('chain-cleaver') || n.includes('chainaxe') ||
        n.includes('chain-axe') || n.includes('chainfist') || n.includes('eviscerator') || n.includes('killsaw') ||
        n.includes('spinegrinder') || n.includes('buzzsaw') || (n.includes('saw blade') && !n.includes('jaw') && !n.includes('squig')) || n.includes('drill')) {
      return { style: 'chainsaw', color: n.includes('spinegrinder') ? '#ef4444' : '#f97316', core: '#fef08a' };
    }

    // 2. Scythes & Wide Sweep Profiles
    if (n.includes('silence')) return { style: 'scythe', color: '#84cc16', core: '#ecfccb' };
    if (n.includes('scythe of the nightbringer')) return { style: 'scythe', color: '#10b981', core: '#d1fae5' };
    if (n.includes('— sweep') || n.includes('sweep') || n.includes('warscythe') || n.includes('manreaper')) {
      const col = n.includes('wailing doom') ? '#f97316'
        : (n.includes('warscythe') ? '#10b981'
          : (n.includes('manreaper') ? '#84cc16'
            : (n.includes('magnus') || n.includes('ghostglaive') || n.includes('nemesis')) ? '#38bdf8'
              : '#fb7185'));
      return { style: 'scythe', color: col, core: '#ffffff' };
    }

    // 3. Monster Bite / Tusks / Jaws / Fangs / Maw / Squig Chomp (Gargantuan Squiggoth, Kill Rig, Carnifex, Psychophage)
    if (n.includes('tusk') || n.includes('jaw') || n.includes('fang') || n.includes('maw') || n.includes('bite') ||
        n.includes('chomp') || n.includes('gnaw') || n.includes('horn') || n.includes('gore') || n.includes('squig') ||
        n.includes('mandible') || n.includes('beak')) {
      const col = (n.includes('tyranid') || n.includes('maw') || n.includes('mandible')) ? '#f43f5e' : '#f97316';
      return { style: 'bite', color: col, core: '#fef08a' };
    }

    // 4. Heavy Overhead Leaping Slam (Hammers, Maces, Crozius, Great Axes, Big Choppas, Heavy Plague Weapons)
    if (n.includes('hammer') || n.includes('mace') || n.includes('crozius') || n.includes('maul') ||
        n.includes('castellan axe') || n.includes('heavy plague') || n.includes('big choppa') ||
        n.includes('kustom choppa') || n.includes('heavy melee') || n.includes('greataxe') ||
        n.includes('great axe') || n.includes('power axe') || n.includes('daemon axe') ||
        n.includes('wrecking') || n.includes('crushing club')) {
      const col = n.includes('plague') ? '#84cc16'
        : (n.includes('nemesis') || n.includes('castellan')) ? '#38bdf8'
          : (n.includes('mace') || n.includes('crozius') ? '#f59e0b' : '#f97316');
      return { style: 'hammer', color: col, core: '#fef08a' };
    }

    // 5. Power Fist / Power Klaw / Dread Klaw / Talon / Hydraulic Claw / Gauntlet
    if (n.includes('fist') || n.includes('klaw') || n.includes('talon of horus') ||
        n.includes('hydraulic claw') || n.includes('gauntlet') || n.includes('dreadnought combat') ||
        n.includes('seismic') || n.includes('siege') || n.includes('thunderstrike')) {
      const col = n.includes('klaw') ? '#f59e0b'
        : (n.includes('talon') ? '#ef4444' : '#38bdf8');
      return { style: 'fist', color: col, core: '#e0f2fe' };
    }

    // 6. Vehicle / Titanic / Monster Ram & Stomp ('Eadbutt, Tracks, Hull, Bulk, Armoured Feet, Trample)
    if (n.includes('tracks') || n.includes('hull') || n.includes('bulk') || n.includes('feet') ||
        n.includes('eadbutt') || n.includes('trample') || n.includes('stomp') || n.includes('treads') ||
        n.includes('dozer') || n.includes('spiked wheels') || n.includes('hooves')) {
      return { style: 'ram', color: '#f59e0b', core: '#fef3c7' };
    }

    // 7. Piercing Spears, Lances & Halberds (Guardian Spear, Hunting Lance, Shining Spear, Nemesis Halberd, [LANCE])
    if (!n.includes('ghostglaive') && (
      n.includes('spear') || n.includes('lance') || n.includes('halberd') || n.includes('pike') ||
      n.includes('trident') || n.includes('glaive') || n.includes('bayonet') || abs.includes('LANCE')
    )) {
      const col = (n.includes('guardian') || n.includes('sentinel') || n.includes('castellan') || n.includes('paragon') || n.includes('sanguinary')) ? '#fbbf24'
        : (n.includes('necron') || n.includes('hyperphase')) ? '#10b981'
          : (n.includes('chaos') || n.includes('hell') || n.includes('khorne')) ? '#ef4444'
            : '#38bdf8';
      return { style: 'thrust', color: col, core: '#ffffff' };
    }

    // 8. Feral Claws / Talons / Teeth / Lash Whip / Tentacles / Limbs / Ork Choppa
    if (n.includes('lash whip') || n.includes('whip') || n.includes('tentacle') || n.includes('tendril') || n.includes('flail')) {
      return { style: 'whip', color: '#e879f9', core: '#fdf4ff' };
    }
    if (n.includes('claw') || n.includes('talon') || n.includes('teeth') || n.includes('limbs') || n.includes('choppa') || n.includes('rending')) {
      const col = n.includes('choppa') ? '#fb923c' : '#f43f5e';
      return { style: 'claws', color: col, core: '#ffe4e6' };
    }

    // 9. Energy Blades / Force Weapons / Hyperphase / Daemon Swords / Close Combat
    let col = '#38bdf8';
    let core = '#e0f2fe';
    if (n.includes('hyperphase')) { col = '#10b981'; core = '#d1fae5'; }
    else if (n.includes('wailing doom')) { col = '#f97316'; core = '#fef08a'; }
    else if (n.includes("drach'nyen") || n.includes('klaive') || n.includes('accursed') || n.includes('daemon')) { col = '#c084fc'; core = '#f5d0fe'; }
    else if (n.includes('bubotic') || n.includes('plague')) { col = '#84cc16'; core = '#ecfccb'; }
    else if (n.includes('paragon war blade') || n.includes('fealty') || n.includes('emperor')) { col = '#fbbf24'; core = '#fef9c3'; }
    else if (n.includes('knives') || n.includes('close combat')) { col = '#cbd5e1'; core = '#ffffff'; }
    if (isDevastating) { col = '#c084fc'; }
    if (Number(weaponS) >= 12 && n.includes('close combat')) {
      return { style: 'ram', color: '#f59e0b', core: '#fef3c7' };
    }
    return { style: 'powerblade', color: col, core };
  }

  const PROJ_COLORS = {
    bolter:       { core: '#fef08a', glow: '#f59e0b' },
    gatling:      { core: '#fef9c3', glow: '#f97316' },
    dakka:        { core: '#fde047', glow: '#ea580c' },
    lasgun:       { core: '#fecaca', glow: '#ef4444' },
    lascannon:    { core: '#fff1f2', glow: '#ef4444' },
    titanicbeam:  { core: '#ffffff', glow: '#f97316' },
    railgun:      { core: '#ffffff', glow: '#38bdf8' },
    brightlance:  { core: '#f0f9ff', glow: '#38bdf8' },
    plasma:       { core: '#e0f2fe', glow: '#38bdf8' },
    pulse:        { core: '#e0f2fe', glow: '#38bdf8' },
    violetplasma: { core: '#f3e8ff', glow: '#a855f7' },
    acidplasma:   { core: '#ecfccb', glow: '#84cc16' },
    melta:        { core: '#fff7ed', glow: '#f97316' },
    arc:          { core: '#ffffff', glow: '#38bdf8' },
    flamer:       { core: '#fef08a', glow: '#ef4444' },
    warpflamer:   { core: '#e0f2fe', glow: '#a855f7' },
    acidflamer:   { core: '#ecfccb', glow: '#22c55e' },
    gauss:        { core: '#d1fae5', glow: '#10b981' },
    psychic:      { core: '#f5d0fe', glow: '#c084fc' },
    acidpsychic:  { core: '#ecfccb', glow: '#84cc16' },
    missile:      { core: '#fef08a', glow: '#f97316' },
    shell:        { core: '#ffefcf', glow: '#d18b43' },
    artillery:    { core: '#fef08a', glow: '#ef4444' },
    spray:        { core: '#f5f4ed', glow: '#9ebdbf' },
    warpjet:      { core: '#e1fff9', glow: '#77e2d8' },
    sonic:        { core: '#fdf4ff', glow: '#ec4899' },
    sniper:       { core: '#fff1f2', glow: '#f43f5e' },
    shuriken:     { core: '#f8fafc', glow: '#38bdf8' },
    bio:          { core: '#fbcfe8', glow: '#a855f7' }
  };
  const RANGED_LABELS = {
    bolter: 'Bolt rounds', dakka: 'Kinetic burst', gatling: 'Rapid kinetic fire',
    lasgun: 'Las pulses', lascannon: 'Laser beam', titanicbeam: 'Heavy energy beam', railgun: 'Rail shot',
    brightlance: 'Lance beam', plasma: 'Plasma bolts', pulse: 'Pulse fire', violetplasma: 'Energy bolts',
    acidplasma: 'Corrosive projectiles', melta: 'Melta beam', arc: 'Electrical arc', gauss: 'Gauss beam',
    flamer: 'Flame jet', warpflamer: 'Warpshaped flame', acidflamer: 'Corrosive spray', spray: 'Continuous spray',
    warpjet: 'Warp-energy torrent',
    psychic: 'Warp energy', acidpsychic: 'Corrosive warp energy', missile: 'Rockets / ordnance',
    shell: 'Cannon shells', artillery: 'Artillery shells', sonic: 'Sonic shockwave',
    sniper: 'Precision fire', shuriken: 'Shuriken discs', bio: 'Bio-projectiles'
  };

  const BIOME_STORAGE_KEY = 'w40k_11th_arena_biome_v1';
  const BIOMES = {
    hive: { id: 'hive', name: 'Hive City Ruins', icon: '🌆', ambient: '#e2b471', fallback: '#211e1a' },
    mars: { id: 'mars', name: 'Mars Forge World', icon: '🔴', ambient: '#ff9f69', fallback: '#291712' },
    ice: { id: 'ice', name: 'Fenris Ice World', icon: '❄️', ambient: '#eef7ff', fallback: '#1d262f' },
    tomb: { id: 'tomb', name: 'Necron Tomb World', icon: '💚', ambient: '#a5dbae', fallback: '#19251d' }
  };
  const battlefieldImages = new Map();

  function drawBattlefield(ctx, biome, W, H) {
    if (typeof Image === 'undefined') return;
    if (!battlefieldImages.has(biome.id)) {
      const image = new Image();
      image.src = `assets/battlefields/${biome.id}.webp`;
      battlefieldImages.set(biome.id, image);
    }
    const image = battlefieldImages.get(biome.id);
    if (!image.naturalWidth) {
      ctx.fillStyle = biome.fallback;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    // Crop around the horizon so the painted floor stays under both formations.
    const scale = Math.max((W + 24) / image.naturalWidth, (H + 24) / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, (W - width) / 2, (H - height) / 2, width, height);

    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(10, 10, 9, 0)');
    shade.addColorStop(0.56, 'rgba(10, 10, 9, 0.12)');
    shade.addColorStop(1, 'rgba(8, 8, 7, 0.38)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }

  class BattlefieldArena {
    constructor(opts) {
      this.canvas = opts.canvas;
      this.hudEl = opts.hudEl;
      this.consoleEl = opts.consoleEl;
      this.fieldEl = opts.fieldEl;
      this.onTimelineChange = opts.onTimelineChange;
      this.onPlaybackChange = opts.onPlaybackChange;
      this.motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.ctx = this.canvas.getContext('2d');
      this.MODELS = window.W40K_MODELS;
      this.WEAPON_SPRITES = window.W40K_WEAPON_SPRITES;
      this.DATA = window.W40K_DATASHEETS;
      this.SFX = window.W40K_SFX || null;
      this.biome = (() => {
        try {
          const b = localStorage.getItem(BIOME_STORAGE_KEY);
          return b && BIOMES[b] ? b : 'hive';
        } catch { return 'hive'; }
      })();

      this.unitA = null;
      this.unitB = null;
      this.options = null;
      this.mode = 'duel';
      this.timeline = null;
      this.duelSim = null;

      // Live playback cursor
      this.eventIndex = -1;
      this.stepIndex = -1;
      this.playing = false;
      this.finished = false;
      this.speed = 1; // 1 | 2 | 4
      this.stepTimer = null;

      // Smooth engagement & charge animation state (0 = ranged lines, 1 = locked in melee!)
      this.engageTarget = 0;
      this.engageLerp = 0;
      this.chargeAnim = null; // { side, succeeded, t, duration }
      this.meleeAnim = null;  // { side, style, t, duration, jump, heavy }

      // Displayed HP & Model snapshots (exact 1-to-1 sync with unit size!)
      this.dispA = { hp: 10, maxHp: 10, models: 1, maxModels: 1, unitW: 10 };
      this.dispB = { hp: 14, maxHp: 14, models: 1, maxModels: 1, unitW: 14 };

      // Last rendered exact model screen positions (normalized 0..1) so weapons fire from & hit real models!
      this.lastSlotsA = [];
      this.lastSlotsB = [];
      this.lastCanvasW = 900;
      this.lastCanvasH = 300;

      // 60 FPS HD-2D Visual Effects Particles
      this.projectiles = [];
      this.muzzleFlashes = [];
      this.slashes = [];
      this.shockwaves = [];
      this.dustClouds = [];
      this.speedLines = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];
      this.casings = [];
      this.embers = [];
      this.pendingMeleeStrike = null;
      this.hitStopTimer = 0;
      this.screenFlash = 0;
      this.screenFlashColor = '#fef08a';

      // Chronological Battle Dice Log & Persistent Session Roll History
      this.history = [];
      this.historySeq = 0;
      this.historyTab = 'battle'; // 'battle' | 'sessions'
      this.historyExpanded = false; // Compact 1-line bar by default so Plain-English Takeaway sits above the fold!
      this.expandedHistoryIds = new Set();

      this.shakeTime = 0;
      this.shakeIntensity = 7;
      this.recoilA = 0;
      this.recoilB = 0;
      this.knockbackA = 0;
      this.knockbackB = 0;
      this.hitFlashA = 0;
      this.hitFlashB = 0;

      // Seed ambient drifting battlefield embers
      for (let i = 0; i < 36; i++) {
        this.embers.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.35) * 0.00045,
          vy: -0.00035 - Math.random() * 0.0007,
          r: 1 + Math.random() * 2.2,
          alpha: 0.25 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2
        });
      }

      this._bindConsoleEvents();

      this._raf = null;
      this._lastTs = 0;
      this.startRenderLoop();
    }

    _bindConsoleEvents() {
      if (!this.consoleEl || typeof this.consoleEl.addEventListener !== 'function') return;
      this.consoleEl.addEventListener('click', (e) => {
        const dice = e.target.closest('.hm-step-dice > summary')?.parentElement;
        if (dice) {
          this.stopPlayback();
          const step = Number(dice.dataset.diceStep);
          if (dice.open) this.expandedDiceSteps.delete(step);
          else this.expandedDiceSteps.add(step);
          return;
        }
        if (e.target.closest('.hm-more-dice > summary')) {
          this.stopPlayback();
          return;
        }
        const panelToggle = e.target.closest('[data-toggle-history-panel]');
        if (panelToggle) {
          this.historyExpanded = !this.historyExpanded;
          this.renderDiceConsole();
          return;
        }
        const tabBtn = e.target.closest('[data-hist-tab]');
        if (tabBtn) {
          const nextTab = tabBtn.dataset.histTab;
          if (this.historyTab === nextTab && this.historyExpanded) {
            this.historyExpanded = false;
          } else {
            this.historyTab = nextTab;
            this.historyExpanded = true;
          }
          this.renderDiceConsole();
          return;
        }
        const jumpBtn = e.target.closest('[data-jump-ev]');
        if (jumpBtn && this.timeline && this.timeline.events) {
          const idx = parseInt(jumpBtn.dataset.jumpEv, 10);
          if (!Number.isNaN(idx) && idx >= 0 && idx < this.timeline.events.length) {
            this.jumpToEvent(idx);
          }
          return;
        }
        const toggleHist = e.target.closest('[data-toggle-hist]');
        if (toggleHist) {
          const id = Number(toggleHist.dataset.toggleHist);
          if (this.expandedHistoryIds.has(id)) this.expandedHistoryIds.delete(id);
          else this.expandedHistoryIds.add(id);
          this.renderDiceConsole();
          return;
        }
        const replayBtn = e.target.closest('[data-replay-hist]');
        if (replayBtn) {
          const id = Number(replayBtn.dataset.replayHist);
          this.replayHistoryEntry(id);
          return;
        }
        const clearBtn = e.target.closest('[data-clear-hist]');
        if (clearBtn) {
          this.history = [];
          this.expandedHistoryIds.clear();
          this.renderDiceConsole();
        }
      });
    }

    jumpToEvent(idx, step = null, { revealDice = false } = {}) {
      if (!this.timeline || !this.timeline.events.length) return;
      this.stopPlayback();
      this.timelineInspected = true;
      const clamped = Math.max(0, Math.min(this.timeline.events.length - 1, idx));
      this.eventIndex = clamped;
      const ev = this.timeline.events[clamped];
      this.stepIndex = step == null ? ev.steps.length : Math.max(0, Math.min(ev.steps.length, step));
      if (revealDice) {
        if (this.diceDetailEvent !== ev) this.expandedDiceSteps = new Set();
        this.diceDetailEvent = ev;
        this.expandedDiceSteps.add(this.stepIndex);
      }
      const resolved = this.stepIndex === ev.steps.length;
      this.finished = resolved && clamped === this.timeline.events.length - 1;
      this.clearCombatEffects();
      const resolvedIndex = resolved ? clamped : clamped - 1;
      this.engageTarget = this.engagedAfterEvent(resolvedIndex) ? 1 : 0;
      this.engageLerp = this.engageTarget;
      this.revealedEventCount = Math.max(this.revealedEventCount || 0, clamped + 1);
      const snapshot = this.timeline.events[resolvedIndex];
      if (snapshot) {
        this.dispA = { ...snapshot.snapshotA };
        this.dispB = { ...snapshot.snapshotB };
      } else {
        this.restoreStartingWounds();
      }
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    replayHistoryEntry(id) {
      const entry = this.history.find((h) => h.id === id);
      if (!entry) return;
      if (this.SFX) this.SFX.unlock();
      this.historyTab = 'battle';
      this.setMatchup({
        unitA: entry.unitA,
        unitB: entry.unitB,
        options: entry.options,
        mode: entry.mode,
        timeline: entry.timeline,
        duelSim: entry.duelSim,
        autoPlay: true,
        recordHistory: false
      });
    }

    _recordHistoryEntry() {
      if (!this.timeline || !this.timeline.events.length || !this.unitA || !this.unitB) return;
      const firstSide = this.timeline.firstSide === 'B' ? 'B' : 'A';
      const firstName = firstSide === 'B' ? this.unitB.name : this.unitA.name;
      let outcomeText = '';
      if (this.timeline.clipStart) {
        outcomeText = `Segment · Events ${this.timeline.clipStart}–${this.timeline.clipStart + this.timeline.events.length - 1}`;
      } else if (this.mode === 'shoot-wipe') {
        const dmg = this.timeline.totalDmgToB != null ? this.timeline.totalDmgToB : (this.timeline.maxHpB - this.timeline.remHpB);
        if (this.timeline.eliminatedB) {
          outcomeText = `🎯☠️ Wiped in ${this.timeline.rounds} Volley${this.timeline.rounds === 1 ? '' : 's'} (${dmg} DMG)`;
        } else {
          outcomeText = `🎯 ${dmg} DMG · ${this.timeline.remHpB}/${this.timeline.maxHpB}W Left (${this.timeline.rounds} Rds)`;
        }
      } else if (this.mode === 'duel' || this.mode === 'melee-duel' || this.mode === 'shoot-duel') {
        const tag = this.mode === 'melee-duel' ? 'Melee · ' : (this.mode === 'shoot-duel' ? 'Shoot · ' : '');
        if (this.timeline.winner === 'A') outcomeText = `🏆 ${tag}${this.unitA.name} Wins (R${this.timeline.rounds})`;
        else if (this.timeline.winner === 'B') outcomeText = `🏆 ${tag}${this.unitB.name} Wins (R${this.timeline.rounds})`;
        else outcomeText = `⚔️ ${tag}Draw (R${this.timeline.rounds})`;
      } else {
        const dmg = this.timeline.maxHpB - this.timeline.remHpB;
        const slain = this.timeline.startModelsB - this.timeline.remModelsB;
        outcomeText = `${dmg} DMG${this.timeline.startModelsB > 1 ? ` · ${slain}/${this.timeline.startModelsB} Slain` : ''}`;
      }
      const now = new Date();
      const ts = [now.getHours(), now.getMinutes(), now.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':');
      const entry = {
        id: ++this.historySeq,
        timestamp: ts,
        unitA: JSON.parse(JSON.stringify(this.unitA)),
        unitB: JSON.parse(JSON.stringify(this.unitB)),
        options: JSON.parse(JSON.stringify(this.options || {})),
        mode: this.mode,
        firstSide,
        firstName,
        outcomeText,
        timeline: this.timeline,
        duelSim: this.duelSim
      };
      this.history.unshift(entry);
      if (this.history.length > 25) this.history.length = 25;
    }

    setMatchup({ unitA, unitB, options, mode, timeline, duelSim, autoPlay, recordHistory = true }) {
      this.stopPlayback();
      this.unitA = unitA;
      this.unitB = unitB;
      this.options = options || {};
      this.mode = mode || 'duel';
      this.timeline = timeline;
      this.timelineInspected = false;
      this.revealedEventCount = 0;
      this.duelSim = duelSim || null;
      this.weaponPlans = { A: new Map(), B: new Map() };
      this.lastSlotsA = [];
      this.lastSlotsB = [];

      if (recordHistory) {
        this._recordHistoryEntry();
      }

      // Preload HD-2D sprite bitmaps
      this.MODELS.getModelSprite(unitA.modelKey, unitA.customPhotoUrl, null, unitA.id);
      this.MODELS.getModelSprite(unitB.modelKey, unitB.customPhotoUrl, null, unitB.id);

      this.resetToStart();
      this.onTimelineChange?.(timeline);
      if (autoPlay && timeline && timeline.events.length > 0) {
        this.play();
      }
    }

    updateDuelOdds(duelSim) {
      this.duelSim = duelSim;
      const entry = this.history.find((item) => item.timeline === this.timeline);
      if (entry) entry.duelSim = duelSim;
      this.renderDiceConsole();
    }

    _startsEngaged() {
      const opt = this.options || {};
      const d = (opt.combatDistance != null && opt.combatDistance !== '') ? Number(opt.combatDistance) : null;
      return this.mode === 'fighting' || this.mode === 'melee-duel'
        || Boolean(opt.attacker && opt.attacker.engaged)
        || Boolean(opt.defender && opt.defender.engaged)
        || (Number.isFinite(d) && d > 0 && d <= 1);
    }

    engagedAfterEvent(index) {
      return this._startsEngaged() || this.timeline.events.slice(0, index + 1).some((event) =>
        event.phase === 'fighting' || (event.phase === 'charge' && event.chargeSucceeded));
    }

    clearCombatEffects() {
      this.chargeAnim = null;
      this.meleeAnim = null;
      this.pendingMeleeStrike = null;
      this.projectiles = [];
      this.muzzleFlashes = [];
      this.slashes = [];
      this.shockwaves = [];
      this.dustClouds = [];
      this.speedLines = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];
      this.casings = [];
      this.hitStopTimer = 0;
      this.screenFlash = 0;
      this.shakeTime = 0;
      this.recoilA = 0;
      this.recoilB = 0;
      this.knockbackA = 0;
      this.knockbackB = 0;
      this.hitFlashA = 0;
      this.hitFlashB = 0;
      this.modelMarks = { A: new Map(), B: new Map() };
    }

    resetToStart() {
      this.stopPlayback();
      this.eventIndex = -1;
      this.stepIndex = -1;
      this.finished = false;
      this.engageTarget = this._startsEngaged() ? 1 : 0;
      this.engageLerp = this.engageTarget;
      this.clearCombatEffects();

      this.restoreStartingWounds();
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    restoreStartingWounds() {
      if (this.timeline) {
        const buildInitialChars = (unit, snapChars) => {
          const ldrs = (unit && Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
            ? unit.attachedLeaders
            : (unit && unit.attachedLeader ? [unit.attachedLeader] : []);
          if (!ldrs.length) return [];
          return ldrs.map((c, idx) => {
            const sc = (Array.isArray(snapChars) && snapChars[idx]) || null;
            const m = Math.max(1, Number(c.models) || 1);
            const maxW = Math.max(1, Number((sc && sc.maxW) || (c.stats && c.stats.W)) || 4);
            const maxHp = sc && sc.maxHp ? sc.maxHp : (m * maxW);
            const isSup = Boolean(c.isSupport || c.role === 'support');
            return {
              id: c.id || `char-${idx}`,
              name: c.name || (isSup ? 'Support' : 'Leader'),
              role: isSup ? 'support' : 'leader',
              isSupport: isSup,
              hp: maxHp,
              maxHp,
              models: m,
              maxModels: m,
              maxW
            };
          });
        };
        const initCharsA = buildInitialChars(this.unitA, this.timeline.attachedCharsA);
        const initCharsB = buildInitialChars(this.unitB, this.timeline.attachedCharsB);
        const ldrMaxHpA = this.timeline.leaderMaxHpA !== undefined
          ? this.timeline.leaderMaxHpA
          : initCharsA.reduce((s, c) => s + c.maxHp, 0);
        const ldrMaxHpB = this.timeline.leaderMaxHpB !== undefined
          ? this.timeline.leaderMaxHpB
          : initCharsB.reduce((s, c) => s + c.maxHp, 0);
        const bodyMaxHpA = this.timeline.bodyMaxHpA !== undefined
          ? this.timeline.bodyMaxHpA
          : Math.max(0, this.timeline.maxHpA - ldrMaxHpA);
        const bodyMaxHpB = this.timeline.bodyMaxHpB !== undefined
          ? this.timeline.bodyMaxHpB
          : Math.max(0, this.timeline.maxHpB - ldrMaxHpB);

        this.dispA = {
          hp: this.timeline.maxHpA, maxHp: this.timeline.maxHpA,
          bodyHp: bodyMaxHpA, bodyMaxHp: bodyMaxHpA,
          models: this.timeline.startModelsA, maxModels: this.timeline.startModelsA,
          bodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
          maxBodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
          leaderModels: this.timeline.startLeaderA || 0,
          maxLeaderModels: this.timeline.startLeaderA || 0,
          leaderHp: ldrMaxHpA,
          leaderMaxHp: ldrMaxHpA,
          attachedChars: initCharsA,
          unitW: this.timeline.unitWA
        };
        this.dispB = {
          hp: this.timeline.maxHpB, maxHp: this.timeline.maxHpB,
          bodyHp: bodyMaxHpB, bodyMaxHp: bodyMaxHpB,
          models: this.timeline.startModelsB, maxModels: this.timeline.startModelsB,
          bodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
          maxBodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
          leaderModels: this.timeline.startLeaderB || 0,
          maxLeaderModels: this.timeline.startLeaderB || 0,
          leaderHp: ldrMaxHpB,
          leaderMaxHp: ldrMaxHpB,
          attachedChars: initCharsB,
          unitW: this.timeline.unitWB
        };
        if (this.timeline.initialA) this.dispA = { ...this.timeline.initialA };
        if (this.timeline.initialB) this.dispB = { ...this.timeline.initialB };
      }
    }

    stopPlayback() {
      this.playing = false;
      if (this.stepTimer) {
        clearTimeout(this.stepTimer);
        this.stepTimer = null;
      }
    }

    setSpeed(mult) {
      this.speed = mult;
    }

    play() {
      if (this.SFX) this.SFX.unlock();
      if (!this.timeline || !this.timeline.events.length) return;
      if (this.finished) this.resetToStart();
      this.playing = true;
      this.advanceStep();
    }

    stepOnce() {
      if (this.SFX) this.SFX.unlock();
      this.stopPlayback();
      if (!this.timeline || !this.timeline.events.length) return;
      if (this.finished) this.resetToStart();
      this._doAdvance(false);
    }

    stepBackward() {
      if (this.eventIndex < 0) return;
      if (this.stepIndex > 0) this.jumpToEvent(this.eventIndex, this.stepIndex - 1);
      else if (this.eventIndex > 0) this.jumpToEvent(this.eventIndex - 1);
      else this.resetToStart();
    }

    skipToEnd() {
      this.stopPlayback();
      if (!this.timeline || !this.timeline.events.length) return;
      this.eventIndex = this.timeline.events.length - 1;
      const lastEv = this.timeline.events[this.eventIndex];
      this.stepIndex = lastEv ? lastEv.steps.length : 0;
      this.finished = true;
      this.revealedEventCount = this.timeline.events.length;
      this.clearCombatEffects();
      this.engageTarget = this.engagedAfterEvent(this.eventIndex) ? 1 : 0;
      this.engageLerp = this.engageTarget;
      const lastSnapA = lastEv && lastEv.snapshotA;
      const lastSnapB = lastEv && lastEv.snapshotB;
      this.dispA = lastSnapA ? { ...lastSnapA } : {
        hp: this.timeline.remHpA, maxHp: this.timeline.maxHpA,
        bodyHp: this.timeline.remBodyHpA !== undefined ? this.timeline.remBodyHpA : this.timeline.remHpA,
        bodyMaxHp: this.timeline.bodyMaxHpA !== undefined ? this.timeline.bodyMaxHpA : this.timeline.maxHpA,
        models: this.timeline.remModelsA, maxModels: this.timeline.startModelsA,
        bodyguardModels: this.timeline.remBodyA !== undefined ? this.timeline.remBodyA : this.timeline.remModelsA,
        maxBodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
        leaderModels: this.timeline.remLeaderA || 0,
        maxLeaderModels: this.timeline.startLeaderA || 0,
        leaderHp: this.timeline.remLeaderHpA || 0,
        leaderMaxHp: this.timeline.leaderMaxHpA || 0,
        attachedChars: this.timeline.attachedCharsA || [],
        unitW: this.timeline.unitWA
      };
      this.dispB = lastSnapB ? { ...lastSnapB } : {
        hp: this.timeline.remHpB, maxHp: this.timeline.maxHpB,
        bodyHp: this.timeline.remBodyHpB !== undefined ? this.timeline.remBodyHpB : this.timeline.remHpB,
        bodyMaxHp: this.timeline.bodyMaxHpB !== undefined ? this.timeline.bodyMaxHpB : this.timeline.maxHpB,
        models: this.timeline.remModelsB, maxModels: this.timeline.startModelsB,
        bodyguardModels: this.timeline.remBodyB !== undefined ? this.timeline.remBodyB : this.timeline.remModelsB,
        maxBodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
        leaderModels: this.timeline.remLeaderB || 0,
        maxLeaderModels: this.timeline.startLeaderB || 0,
        leaderHp: this.timeline.remLeaderHpB || 0,
        leaderMaxHp: this.timeline.leaderMaxHpB || 0,
        attachedChars: this.timeline.attachedCharsB || [],
        unitW: this.timeline.unitWB
      };
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    advanceStep() {
      if (!this.playing) return;
      this._doAdvance(true);
    }

    _doAdvance(scheduleNext) {
      const events = this.timeline.events;
      if (!events.length) {
        this.finished = true;
        this.playing = false;
        this.renderDiceConsole();
        return;
      }

      if (this.eventIndex < 0) {
        this.eventIndex = 0;
        this.stepIndex = 0;
      } else {
        const curEv = events[this.eventIndex];
        if (this.stepIndex < curEv.steps.length) {
          this.stepIndex++;
        } else {
          this.eventIndex++;
          this.stepIndex = 0;
        }
      }

      if (this.eventIndex >= events.length) {
        this.eventIndex = events.length - 1;
        this.stepIndex = events[this.eventIndex].steps.length;
        this.finished = true;
        this.playing = false;
        this.renderWoundsHUD();
        this.renderDiceConsole();
        return;
      }

      const ev = events[this.eventIndex];
      const showBattlefield = Boolean(this.canvas && this.canvas.offsetParent !== null);
      this.revealedEventCount = Math.max(this.revealedEventCount || 0, this.eventIndex + 1);

      // Trigger Dawn of War HD-2D Weapon / Charge / Melee Animations & SFX at exact dice steps!
      if (this.stepIndex === 0) {
        for (const marks of Object.values(this.modelMarks)) {
          for (const [index, mark] of marks) {
            if (mark.kind === 'firing') marks.delete(index);
          }
        }
        // Replays and rapid steps can change the formation before the next canvas frame.
        if (showBattlefield) {
          if (this.WEAPON_SPRITES) this.drawArena(performance.now() / 1000);
          this.triggerAttackVFX(ev);
        }
      }
      if (this.stepIndex >= 0 && this.stepIndex < ev.steps.length) {
        const curStep = ev.steps[this.stepIndex];
        if (this.SFX && curStep && curStep.dice && curStep.dice.length > 0) {
          this.SFX.playDiceRoll(curStep.dice.length);
        }
      }
      // When reaching final step (damage callout / event completion), apply live wound bar update + impact burst!
      if (this.stepIndex >= ev.steps.length) {
        this.applyEventImpact(ev, showBattlefield);
        if (this.eventIndex === events.length - 1) {
          this.finished = true;
          this.playing = false;
        }
      }

      this.renderWoundsHUD();
      this.renderDiceConsole();

      if (scheduleNext && this.playing) {
        const isDamagePause = this.stepIndex >= ev.steps.length;
        const baseDelay = ev.phase === 'charge' ? 760 : (isDamagePause ? 920 : 540);
        this.stepTimer = setTimeout(() => this.advanceStep(), Math.max(120, Math.round(baseDelay / this.speed)));
      }
    }

    // ---------- LIVE MODEL POSITION HELPERS ----------
    getAliveSlots(side) {
      const arr = side === 'A' ? this.lastSlotsA : this.lastSlotsB;
      const alive = arr.filter((s) => s.alive);
      if (alive.length > 0) return alive;
      if (arr.length > 0) return arr;
      // Fallback before first frame
      return [{
        nx: side === 'A' ? 0.24 : 0.76,
        ny: 0.62,
        nGroundY: 0.86,
        nW: 0.10,
        nH: 0.36,
        alive: true
      }];
    }

    getSideCentroid(side) {
      const alive = this.getAliveSlots(side);
      let sx = 0, sy = 0, sgy = 0;
      for (const s of alive) {
        sx += s.nx;
        sy += s.ny;
        sgy += s.nGroundY;
      }
      return {
        x: sx / alive.length,
        y: sy / alive.length,
        groundY: sgy / alive.length
      };
    }

    // ---------- CHARGE RUSH CHOREOGRAPHY ----------
    triggerChargeRush(side, succeeded) {
      const fromA = side === 'A';
      if (this.SFX) this.SFX.playCharge(succeeded);
      this.chargeAnim = {
        side,
        succeeded,
        t: 0,
        duration: succeeded ? 0.52 : 0.62
      };
      if (succeeded) {
        this.engageTarget = 1;
      }

      // Kick up dust puffs behind every alive charging model's boots/treads!
      const slots = this.getAliveSlots(side);
      const dustSlots = slots.slice(0, Math.min(slots.length, 16));
      for (const sl of dustSlots) {
        for (let k = 0; k < 3; k++) {
          this.dustClouds.push({
            x: sl.nx + (fromA ? -0.015 : 0.015) + (Math.random() - 0.5) * 0.02,
            y: sl.nGroundY - 0.01 + (Math.random() - 0.5) * 0.02,
            vx: (fromA ? -0.07 : 0.07) * (0.6 + Math.random() * 0.8),
            vy: -0.03 - Math.random() * 0.04,
            r: 5 + Math.random() * 8,
            life: k * 0.06,
            maxLife: 0.55 + Math.random() * 0.22
          });
        }
      }

      // Dynamic Dawn of War horizontal speed-lines behind the charging squad
      for (let i = 0; i < 10; i++) {
        this.speedLines.push({
          x: fromA ? 0.12 + Math.random() * 0.28 : 0.60 + Math.random() * 0.28,
          y: 0.42 + Math.random() * 0.40,
          len: 0.07 + Math.random() * 0.10,
          dir: fromA ? 1 : -1,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.15,
          color: succeeded ? '#fbbf24' : '#f87171'
        });
      }

      this.spawnFloatText(
        0.5,
        0.30,
        succeeded ? '⚡ CHARGE!' : '✕ CHARGE FAILED!',
        succeeded ? '#22c55e' : '#ef4444'
      );

      if (succeeded) {
        this.shakeTime = Math.max(this.shakeTime, 0.20);
        this.shakeIntensity = 6;
        this.shockwaves.push({
          x: 0.50,
          y: 0.72,
          life: 0,
          maxLife: 0.45,
          maxRx: 0.11,
          color: '#fbbf24',
          ground: true
        });
      }
    }

    // ---------- WEAPON-ACCURATE MELEE STRIKE VFX ----------
    launchMeleeStrike(ev) {
      if (!ev.attacks) return;
      const fromA = ev.side === 'A';
      const abs = Array.isArray(ev.abilities) ? ev.abilities : [];
      const S = Number(ev.weaponS) || 4;
      const isSweep = /sweep/i.test(ev.rawWeaponName || '');
      const isStrike = /strike/i.test(ev.rawWeaponName || '');
      const meleeInfo = classifyMeleeWeapon(ev.rawWeaponName, (ev.devWounds || 0) > 0, abs, S);
      const style = meleeInfo.style;
      if (this.SFX) this.SFX.playMelee(style, ev.weaponCount || 1);

      const powerScale = Math.max(0.82, Math.min(1.85, 0.78 + (S / 12) * 0.72 + (isStrike ? 0.18 : 0)));
      const isHeavyStyle = style === 'hammer' || style === 'fist' || style === 'ram' || style === 'bite' || S >= 10 || isStrike;

      this.meleeAnim = {
        side: ev.side,
        style,
        t: 0,
        duration: style === 'hammer' || style === 'ram' || style === 'bite' ? 0.58 : (style === 'thrust' ? 0.44 : 0.48),
        jump: style === 'hammer' || style === 'claws',
        heavy: isHeavyStyle,
        thrust: style === 'thrust',
        bite: style === 'bite'
      };

      const targets = this.getAliveSlots(fromA ? 'B' : 'A');
      const targetCenter = this.getSideCentroid(fromA ? 'B' : 'A');
      const strokes = planRangedShots(ev, style === 'scythe' || isSweep ? 3 : (style === 'bite' ? 2 : (style === 'claws' ? 4 : 5)));

      for (let i = 0; i < strokes.length; i++) {
        const tgt = targets[i % targets.length];
        const tx = tgt.nx + (strokes[i] ? (Math.random() - 0.5) * 0.04 : (fromA ? -1 : 1) * tgt.nW * 0.67);
        const ty = tgt.ny + (Math.random() - 0.5) * 0.07;
        this.slashes.push({
          style,
          fromA,
          x: tx,
          y: ty,
          groundY: tgt.nGroundY,
          angle: (fromA ? -0.55 : 0.55) + (Math.random() - 0.5) * 0.48,
          delay: i * (isSweep ? 0.045 : 0.06),
          life: 0,
          maxLife: style === 'hammer' || style === 'scythe' || style === 'bite' ? 0.54 : 0.44,
          color: meleeInfo.color,
          core: meleeInfo.core,
          scale: Math.max(0.85, Math.min(1.85, tgt.nH * 2.55 * powerScale))
        });
      }

      // Lance / Thrust speed streaks!
      if (style === 'thrust' || abs.includes('LANCE')) {
        for (let i = 0; i < 6; i++) {
          this.speedLines.push({
            x: targetCenter.x + (fromA ? -0.10 : 0.10) + (Math.random() - 0.5) * 0.04,
            y: targetCenter.y + (Math.random() - 0.5) * 0.14,
            len: 0.08 + Math.random() * 0.08,
            dir: fromA ? 1 : -1,
            life: 0,
            maxLife: 0.28 + Math.random() * 0.12,
            color: meleeInfo.color
          });
        }
      }

      // Weapon-specific secondary impact choreography (hammer crater, fist/bite/ram shockwave, chainsaw sparks, hit-stop!)
      if (isHeavyStyle && ev.totalHits > 0) {
        this.shockwaves.push({
          x: targetCenter.x,
          y: (style === 'fist' || style === 'bite') ? targetCenter.y : targetCenter.groundY,
          life: 0,
          maxLife: 0.50,
          maxRx: (style === 'hammer' || style === 'ram' || style === 'bite') ? Math.min(0.16, 0.11 * powerScale) : 0.095,
          color: meleeInfo.color,
          ground: style !== 'fist' && style !== 'bite'
        });
        this.shakeTime = Math.max(this.shakeTime, 0.25);
        this.shakeIntensity = Math.min(12, (style === 'hammer' || style === 'ram' || style === 'bite' ? 8.5 : 6.5) * Math.min(1.3, powerScale));
        this.hitStopTimer = Math.max(this.hitStopTimer, style === 'hammer' || style === 'bite' || S >= 12 ? 0.05 : 0.03);
        this.screenFlash = Math.max(this.screenFlash, 0.14);
        this.screenFlashColor = meleeInfo.color;
      }

      if (style === 'chainsaw' || style === 'ram' || style === 'bite' || style === 'hammer') {
        const scnt = style === 'chainsaw' ? 18 : 12;
        for (let i = 0; i < scnt; i++) {
          const ang = (fromA ? -0.8 : Math.PI + 0.8) + (Math.random() - 0.5) * 1.6;
          const spd = 0.10 + Math.random() * 0.24;
          this.sparks.push({
            x: targetCenter.x + (Math.random() - 0.5) * 0.04,
            y: targetCenter.y + (Math.random() - 0.5) * 0.04,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.09,
            life: 0,
            maxLife: 0.38 + Math.random() * 0.22,
            color: i % 2 === 0 ? meleeInfo.core : meleeInfo.color
          });
        }
      }

      // Target flinches back proportionally to weapon Strength!
      const kb = Math.min(1.15, 0.65 + (S / 16) * 0.45);
      if (ev.totalHits > 0) {
        if (fromA) this.knockbackB = Math.max(this.knockbackB, kb);
        else this.knockbackA = Math.max(this.knockbackA, kb);
      }
    }

    // ---------- DAWN OF WAR HD-2D COMBAT VFX TRIGGERS ----------
    triggerAttackVFX(ev) {
      const fromA = ev.side === 'A';
      if (ev.phase === 'charge') {
        this.triggerChargeRush(ev.side, ev.chargeSucceeded);
        return;
      }

      // Special Combat Events (Regeneration, Deadly Demise Explosion, Grenades, Tank Shock!)
      const mods = Array.isArray(ev.modifiers) ? ev.modifiers : [];
      if (mods.some((m) => String(m).includes('REGENERATED'))) {
        const sc = this.getSideCentroid(ev.side);
        this.shockwaves.push({ x: sc.x, y: sc.y, life: 0, maxLife: 0.50, maxRx: 0.10, color: '#22c55e', ground: false });
        const regenTag = mods.find((m) => String(m).startsWith('+')) || '+HEALED';
        this.spawnFloatText(sc.x, Math.max(0.18, sc.y - 0.16), `💚 ${regenTag}`, '#22c55e');
        return;
      }
      if (mods.some((m) => String(m).includes('DEADLY DEMISE'))) {
        const sc = this.getSideCentroid(ev.side);
        this.shockwaves.push({ x: sc.x, y: sc.y, life: 0, maxLife: 0.62, maxRx: 0.22, color: '#f97316', ground: false });
        this.shockwaves.push({ x: sc.x, y: sc.y, life: 0, maxLife: 0.44, maxRx: 0.14, color: '#facc15', ground: true });
        this.shakeTime = Math.max(this.shakeTime, 0.38);
        this.shakeIntensity = Math.max(this.shakeIntensity, 12);
        this.screenFlash = Math.max(this.screenFlash, 0.26);
        this.screenFlashColor = '#f97316';
        this.spawnFloatText(sc.x, Math.max(0.18, sc.y - 0.18), '💥 DEADLY DEMISE!', '#fb923c');
        return;
      }
      if (mods.some((m) => /GRENADES|TANK SHOCK|CRUSHING IMPACT/.test(String(m)))) {
        const isTs = mods.some((m) => /TANK SHOCK|CRUSHING IMPACT/.test(String(m)));
        const tc = this.getSideCentroid(fromA ? 'B' : 'A');
        this.shockwaves.push({ x: tc.x, y: tc.y, life: 0, maxLife: 0.45, maxRx: 0.13, color: isTs ? '#f59e0b' : '#ef4444', ground: false });
        this.shakeTime = Math.max(this.shakeTime, 0.22);
        this.spawnFloatText(tc.x, Math.max(0.18, tc.y - 0.18), isTs ? '🚜 TANK SHOCK!' : '💣 GRENADES!', isTs ? '#fbbf24' : '#f87171');
        return;
      }
      if (mods.some((m) => /BLOCKED|LONE OPERATIVE|OUT OF RANGE|ENGAGED LOCK/i.test(String(m))) || /^🚫/.test(String(ev.weaponName || ''))) {
        const sc = this.getSideCentroid(ev.side);
        const isBlastBlk = mods.some((m) => /BLAST/i.test(String(m))) || /\[BLAST\]/i.test(String(ev.weaponName || ''));
        const isLoBlk = mods.some((m) => /LONE OPERATIVE/i.test(String(m))) || /lone operative/i.test(String(ev.weaponName || ''));
        const isOorBlk = mods.some((m) => /OUT OF RANGE/i.test(String(m))) || /out of range/i.test(String(ev.weaponName || ''));
        const lbl = isBlastBlk ? '🚫 [BLAST] BLOCKED!' : (isLoBlk ? '👁️ LONE OPERATIVE!' : (isOorBlk ? '📏 OUT OF RANGE!' : '🚫 ENGAGED LOCK!'));
        this.shockwaves.push({ x: sc.x, y: sc.y, life: 0, maxLife: 0.42, maxRx: 0.09, color: '#f87171', ground: false });
        this.spawnFloatText(sc.x, Math.max(0.18, sc.y - 0.17), lbl, '#fca5a5');
        return;
      }

      if (ev.phase === 'fighting') {
        // If units are still at ranged distance, execute a real Charge Rush into melee first!
        if (this.engageTarget < 1) {
          this.triggerChargeRush(ev.side, true);
          this.pendingMeleeStrike = { ev, delay: 0.28 };
        } else {
          this.launchMeleeStrike(ev);
        }
        return;
      }

      // RANGED SHOOTING — Weapon-profile-accurate projectiles fired from LIVE attacking models!
      const abs = Array.isArray(ev.abilities) ? ev.abilities : [];
      const S = Number(ev.weaponS) || 4;
      const caliber = Math.max(0.76, Math.min(2.05, 0.72 + (S / 12) * 0.85));
      const isBlast = abs.includes('BLAST');
      const isIndirect = abs.includes('INDIRECT FIRE');
      const isHazardous = abs.includes('HAZARDOUS');
      const isPrecision = ev.targetsLeader ?? abs.includes('PRECISION');

      const style = this.getRangedStyle(ev);
      const colors = PROJ_COLORS[style] || PROJ_COLORS.bolter;
      const isCone = ['flamer', 'warpflamer', 'acidflamer', 'spray', 'warpjet'].includes(style);
      const isBeam = ['lascannon', 'titanicbeam', 'brightlance', 'melta', 'gauss', 'arc'].includes(style);
      const isOrdnance = ['missile', 'shell', 'artillery'].includes(style);
      const isArcing = style === 'artillery' || isIndirect;
      const cap = isCone ? 3 : (isBeam || isOrdnance ? 6 : (style === 'gatling' ? 18 : 12));
      const shotPlan = planRangedShots(ev, this.motionPreference?.matches ? Math.min(4, cap) : cap);
      if (!shotPlan.length) return;

      const recoilAmt = Math.min(1.45, 0.72 + (S / 14) * 0.65);
      if (fromA) this.recoilA = Math.max(this.recoilA, recoilAmt);
      else this.recoilB = Math.max(this.recoilB, recoilAmt);

      const allShooters = this.getAliveSlots(ev.side);
      const matchedShooters = allShooters.filter((slot) => ev.isLeaderWeapon
        ? slot.isLeaderSlot && (ev.leaderIndex == null || slot.leaderIndex === ev.leaderIndex)
        : !slot.isLeaderSlot);
      const getMuzzle = (slot) => slot.muzzles?.find((muzzle) => ev.weaponId
        ? muzzle.weaponId === ev.weaponId
        : muzzle.name === ev.rawWeaponName);
      const equippedShooters = matchedShooters.filter(getMuzzle);
      const shooters = equippedShooters.length ? equippedShooters : (matchedShooters.length ? matchedShooters : allShooters);
      const allTargets = this.getAliveSlots(fromA ? 'B' : 'A');
      const leaderTargets = isPrecision ? allTargets.filter((s) => s.isLeaderSlot) : [];
      const targets = leaderTargets.length ? leaderTargets : allTargets;

      const activeGuns = Math.min(shooters.length, shotPlan.length, ev.weaponCount || 1);
      if (this.SFX) this.SFX.playRanged(style, activeGuns);
      for (const slot of shooters.slice(0, ev.weaponCount || 1)) {
        if (slot.modelIndex != null) this.markModel(ev.side, slot.modelIndex, 'firing');
      }

      const ejectsBrass = style === 'bolter' || style === 'gatling' || style === 'dakka' || style === 'sniper';

      if (style === 'titanicbeam' || style === 'artillery' || S >= 14) {
        this.shakeTime = Math.max(this.shakeTime, 0.24);
        this.shakeIntensity = Math.max(this.shakeIntensity, style === 'titanicbeam' ? 9.5 : 7);
        this.screenFlash = Math.max(this.screenFlash, style === 'titanicbeam' ? 0.20 : 0.12);
        this.screenFlashColor = colors.glow;
      }

      const direction = fromA ? 1 : -1;
      const shoulderMounted = /\b(?:carapace|missile pod|ironstorm|shoulder)\b/i.test(ev.rawWeaponName || '') || isArcing;
      const caster = style === 'psychic' || style === 'acidpsychic';
      for (let i = 0; i < shotPlan.length; i++) {
        const sh = shooters[i % activeGuns];
        const tg = targets[i % targets.length];
        const hit = shotPlan[i];
        const muzzle = getMuzzle(sh);
        const muzzleX = muzzle?.x ?? sh.nx + direction * sh.nW * (shoulderMounted ? 0.23 : (caster ? 0.16 : 0.38));
        const muzzleY = muzzle?.y ?? sh.ny - sh.nH * (shoulderMounted ? 0.29 : (caster ? 0.23 : 0.05));
        const aimX = hit ? tg.nx + (Math.random() - 0.5) * tg.nW * 0.36
          : clamp01(tg.nx + direction * (isOrdnance ? 0.08 : 0.10 + tg.nW * 0.45));
        const aimY = hit ? tg.ny + (Math.random() - 0.5) * tg.nH * 0.36
          : (isOrdnance ? Math.min(0.96, tg.nGroundY + 0.07) : Math.max(0.10, tg.ny - tg.nH * 0.58));
        const spacing = Math.min(0.065, 0.24 / Math.max(1, shotPlan.length - 1));
        const delay = i * spacing;

        // Muzzle flash directly on the firing model scaled to weapon Strength!
        if (i < Math.max(activeGuns, 6)) {
          this.muzzleFlashes.push({
            x: muzzleX,
            y: muzzleY,
            fromA,
            delay,
            life: 0,
            maxLife: style === 'titanicbeam' ? 0.34 : (isBeam ? 0.24 : 0.16),
            r: (style === 'titanicbeam' ? 24 : (isBeam || isArcing ? 15 : (style === 'gatling' ? 10 : 8.5))) * Math.min(1.45, caliber),
            core: colors.core,
            glow: colors.glow
          });
        }

        // Eject spinning HD-2D brass shell casings from kinetic guns!
        if (ejectsBrass && i < 12) {
          this.casings.push({
            x: muzzleX - (fromA ? 0.012 : -0.012),
            y: muzzleY,
            groundY: sh.nGroundY,
            vx: (fromA ? -1 : 1) * (0.045 + Math.random() * 0.06),
            vy: -0.14 - Math.random() * 0.11,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 14),
            delay,
            life: 0,
            maxLife: 0.72 + Math.random() * 0.25,
            bounced: false
          });
        }

        // Hazardous overheated plasma vent sparks on firing model!
        if (isHazardous && i < 3) {
          for (let h = 0; h < 4; h++) {
            this.sparks.push({
              x: muzzleX,
              y: muzzleY,
              vx: (Math.random() - 0.5) * 0.08,
              vy: -0.09 - Math.random() * 0.10,
              life: -delay,
              maxLife: 0.35 + Math.random() * 0.15,
              color: colors.glow
            });
          }
        }

        // Precision sniper targeting reticle lock-on!
        if ((isPrecision || style === 'sniper') && hit && i === shotPlan.indexOf(true)) {
          this.reticles.push({ x: aimX, y: aimY, life: 0, maxLife: 0.52, color: '#f43f5e' });
        }

        const arcH = isArcing
          ? (0.24 + Math.random() * 0.10)
          : (style === 'missile' ? 0.035 : 0);
        this.projectiles.push({
            style,
            fromA,
            startX: muzzleX,
            startY: muzzleY,
            endX: aimX,
            endY: aimY,
            arcHeight: arcH,
            delay,
            t: 0,
            duration: isCone ? 0.50 : (isArcing ? 0.50 : (isOrdnance ? 0.36 : (isBeam ? 0.30 : 0.29))),
            core: colors.core,
            glow: colors.glow,
            caliber,
            hit,
            isBlast: isBlast || isOrdnance,
            seed: Math.random() * 100,
            exploded: false
        });
      }
    }

    getRangedStyle(event) {
      const unit = event.side === 'A' ? this.unitA : this.unitB;
      const gunner = event.isLeaderWeapon && unit.attachedLeaders?.[event.leaderIndex] || unit;
      const modelStyle = this.MODELS.MODEL_CATALOG[gunner.modelKey]?.proj;
      return classifyRangedWeapon(event.rawWeaponName, event.isTorrent, modelStyle, event.abilities, event.weaponS);
    }

    markModel(side, index, kind) {
      this.modelMarks[side].set(index, { kind, until: performance.now() + 1250 });
    }

    markModelDamage(side, before, after) {
      const bodyBefore = before.bodyguardModels ?? before.models;
      const bodyAfter = after.bodyguardModels ?? after.models;
      for (let index = bodyAfter; index < bodyBefore; index++) this.markModel(side, index, 'slain');
      if (bodyAfter > 0 && after.woundedHp > 0 && after.woundedHp < after.unitW &&
          (bodyAfter < bodyBefore || after.woundedHp < (before.woundedHp ?? after.unitW))) {
        this.markModel(side, bodyAfter - 1, 'wounded');
      }
      const bodySlots = Math.max(1, after.maxBodyguardModels ?? after.maxModels);
      (after.attachedChars || []).forEach((pool, index) => {
        const previous = before.attachedChars?.[index];
        if (previous && pool.hp < previous.hp) {
          this.markModel(side, bodySlots + index, pool.hp > 0 ? 'wounded' : 'slain');
        }
      });
    }

    applyEventImpact(ev, showBattlefield) {
      const prevHpTarget = ev.side === 'A' ? this.dispB.hp : this.dispA.hp;
      if (showBattlefield) {
        this.markModelDamage('A', this.dispA, ev.snapshotA);
        this.markModelDamage('B', this.dispB, ev.snapshotB);
      }
      this.dispA = { ...ev.snapshotA };
      this.dispB = { ...ev.snapshotB };
      const newHpTarget = ev.side === 'A' ? this.dispB.hp : this.dispA.hp;
      const targetUnit = ev.side === 'A' ? this.unitB : this.unitA;
      const deflected = ev.totalHits > 0 && (ev.normalWounds || ev.devWounds);
      if (ev.phase === 'fighting' || (ev.phase === 'charge' && ev.chargeSucceeded)) this.engageTarget = 1;
      if (this.SFX && ev.damageDealt > 0) {
        this.SFX.playDamageHit(ev.damageDealt, ev.devWounds > 0);
        if (ev.modelsSlain > 0) this.SFX.playModelDeath(targetUnit, ev.modelsSlain);
        if (prevHpTarget > 0 && newHpTarget <= 0) this.SFX.playEliminated();
      } else if (this.SFX && deflected) {
        this.SFX.playDeflect();
      }
      if (!showBattlefield) {
        this.engageLerp = this.engageTarget;
        return;
      }

      const targetSide = ev.side === 'A' ? 'B' : 'A';
      const tc = this.getSideCentroid(targetSide);
      const targetX = tc.x;
      const targetY = tc.y;

      if (ev.damageDealt > 0) {
        if (ev.side === 'A') {
          this.hitFlashB = 1.0;
          this.knockbackB = Math.max(this.knockbackB, Math.min(1.25, 0.85 + ev.damageDealt * 0.04));
        } else {
          this.hitFlashA = 1.0;
          this.knockbackA = Math.max(this.knockbackA, Math.min(1.25, 0.85 + ev.damageDealt * 0.04));
        }
        if (ev.damageDealt >= 3 || ev.modelsSlain >= 2 || ev.devWounds > 0) {
          this.shakeTime = Math.max(this.shakeTime, 0.30);
          this.shakeIntensity = Math.min(12.5, 6 + ev.damageDealt * 0.45);
          if (ev.damageDealt >= 6 || ev.devWounds > 0 || (prevHpTarget > 0 && newHpTarget <= 0)) {
            this.hitStopTimer = Math.max(this.hitStopTimer, 0.045);
            this.screenFlash = Math.max(this.screenFlash, 0.16);
            this.screenFlashColor = ev.devWounds > 0 ? '#c084fc' : '#f97316';
          }
        }

        if (ev.damageDealt >= 4 || ev.devWounds > 0) {
          this.shockwaves.push({
            x: targetX, y: targetY, life: 0, maxLife: 0.42,
            maxRx: Math.min(0.14, 0.065 + ev.damageDealt * 0.005),
            color: ev.devWounds > 0 ? '#c084fc' : '#f97316',
            ground: false
          });
        }

        // Floating damage popup
        const txt = ev.modelsSlain > 0 && (ev.side === 'A' ? this.dispB.maxModels > 1 : this.dispA.maxModels > 1)
          ? `-${ev.damageDealt}W (${ev.modelsSlain} SLAIN!)`
          : `-${ev.damageDealt} DAMAGE`;
        this.spawnFloatText(targetX, Math.max(0.20, targetY - 0.16), txt, ev.devWounds > 0 ? '#e879f9' : '#f87171');

        // Burst hit sparks
        const sparkCount = Math.min(32, 14 + ev.damageDealt * 2);
        for (let i = 0; i < sparkCount; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 0.08 + Math.random() * 0.25;
          this.sparks.push({
            x: targetX + (Math.random() - 0.5) * 0.05,
            y: targetY + (Math.random() - 0.5) * 0.05,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.09,
            life: 0, maxLife: 0.45 + Math.random() * 0.25,
            color: ev.devWounds > 0 ? '#c084fc' : (i % 2 === 0 ? '#fbbf24' : '#ef4444')
          });
        }
      } else if (deflected) {
        // Saved / deflected shield flash!
        this.reticles.push({ x: targetX, y: targetY, life: 0, maxLife: 0.45, color: '#38bdf8' });
        this.shockwaves.push({ x: targetX, y: targetY, life: 0, maxLife: 0.34, maxRx: 0.065, color: '#38bdf8', ground: false });
        this.spawnFloatText(targetX, Math.max(0.20, targetY - 0.14), 'DEFLECTED!', '#38bdf8');
      } else if (ev.attacks > 0) {
        this.spawnFloatText(targetX, Math.max(0.20, targetY - 0.14), ev.totalHits > 0 ? 'NO WOUNDS' : 'MISSED', '#c8c5b8');
      }
    }

    spawnFloatText(x, y, text, color) {
      this.floatTexts.push({ x, y, text, color, life: 0, maxLife: 1.25 });
    }

    // ---------- 60 FPS HD-2D DAWN OF WAR RENDER LOOP ----------
    startRenderLoop() {
      const tick = (ts) => {
        // Save phone battery & CPU when tab is backgrounded or Arena workspace is hidden (Scoreboard / Map / Battle Forge / Meta)
        const isHidden = (typeof document !== 'undefined' && document.hidden)
          || (this.canvas && this.canvas.offsetParent === null);
        if (isHidden) {
          this._lastTs = ts;
          this._raf = requestAnimationFrame(tick);
          return;
        }
        const dt = Math.min(0.05, (ts - (this._lastTs || ts)) / 1000);
        this._lastTs = ts;
        this.updateVFX(dt * (this.playing ? this.speed : 1));
        this.drawArena(ts / 1000);
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    }

    updateVFX(dt) {
      // Brief arcade HD-2D hit-stop micro-freeze on massive slams / devastating hits!
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        this.shakeTime = Math.max(0, this.shakeTime - dt * 0.4);
        this.screenFlash = Math.max(0, this.screenFlash - dt * 0.6);
        return;
      }

      this.recoilA = Math.max(0, this.recoilA - dt * 4.2);
      this.recoilB = Math.max(0, this.recoilB - dt * 4.2);
      this.knockbackA = Math.max(0, this.knockbackA - dt * 3.6);
      this.knockbackB = Math.max(0, this.knockbackB - dt * 3.6);
      this.hitFlashA = Math.max(0, this.hitFlashA - dt * 2.8);
      this.hitFlashB = Math.max(0, this.hitFlashB - dt * 2.8);
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.screenFlash = Math.max(0, this.screenFlash - dt * 1.15);

      // Smooth melee engagement sprint interpolation
      const lerpSpeed = 3.8;
      if (this.engageLerp < this.engageTarget) {
        this.engageLerp = Math.min(this.engageTarget, this.engageLerp + dt * lerpSpeed);
      } else if (this.engageLerp > this.engageTarget) {
        this.engageLerp = Math.max(this.engageTarget, this.engageLerp - dt * lerpSpeed);
      }

      if (this.chargeAnim) {
        this.chargeAnim.t += dt / this.chargeAnim.duration;
        if (this.chargeAnim.t >= 1) this.chargeAnim = null;
      }

      if (this.pendingMeleeStrike) {
        this.pendingMeleeStrike.delay -= dt;
        if (this.pendingMeleeStrike.delay <= 0) {
          const ev = this.pendingMeleeStrike.ev;
          this.pendingMeleeStrike = null;
          this.launchMeleeStrike(ev);
        }
      }

      if (this.meleeAnim) {
        this.meleeAnim.t += dt / this.meleeAnim.duration;
        if (this.meleeAnim.t >= 1) this.meleeAnim = null;
      }

      for (const e of this.embers) {
        e.x += e.vx; e.y += e.vy;
        if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
        if (e.x < -0.05) e.x = 1.05;
        if (e.x > 1.05) e.x = -0.05;
      }

      this.muzzleFlashes = this.muzzleFlashes.filter((m) => {
        if (m.delay > 0) { m.delay -= dt; return true; }
        m.life += dt;
        return m.life < m.maxLife;
      });

      this.projectiles = this.projectiles.filter((p) => {
        if (p.delay > 0) { p.delay -= dt; return true; }
        p.t += dt / p.duration;
        // Trigger cel-shaded blast shockwave + fiery debris when BLAST / missiles / artillery land!
        if (p.t >= 1 && p.isBlast && !p.exploded) {
          p.exploded = true;
          const isArt = p.style === 'artillery';
          this.shockwaves.push({
            x: p.endX, y: p.endY, life: 0,
            maxLife: isArt ? 0.52 : 0.42,
            maxRx: (isArt ? 0.125 : 0.085) * Math.min(1.4, p.caliber || 1),
            color: p.glow || '#f97316',
            ground: false
          });
          if (isArt) {
            this.dustClouds.push({
              x: p.endX, y: p.endY + 0.02, vx: 0, vy: -0.05, r: 10, life: 0, maxLife: 0.65
            });
          }
          const sparkN = isArt ? 16 : 10;
          for (let k = 0; k < sparkN; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.06 + Math.random() * (isArt ? 0.22 : 0.16);
            this.sparks.push({
              x: p.endX, y: p.endY,
              vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - (isArt ? 0.10 : 0.06),
              life: 0, maxLife: 0.36 + Math.random() * 0.22,
              color: k % 2 === 0 ? '#fef08a' : (p.glow || '#ef4444')
            });
          }
        }
        if (p.t >= 1 && p.hit && !p.isBlast) {
          this.sparks.push({ x: p.endX, y: p.endY, vx: p.fromA ? 0.10 : -0.10, vy: -0.08,
            life: 0, maxLife: 0.24, color: p.core });
        }
        return p.t < 1;
      });

      this.slashes = this.slashes.filter((s) => {
        if (s.delay > 0) { s.delay -= dt; return true; }
        s.life += dt;
        return s.life < s.maxLife;
      });

      this.shockwaves = this.shockwaves.filter((sw) => { sw.life += dt; return sw.life < sw.maxLife; });
      this.dustClouds = this.dustClouds.filter((d) => {
        d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.r += dt * 14;
        return d.life < d.maxLife;
      });
      this.speedLines = this.speedLines.filter((sl) => {
        sl.life += dt; sl.x += sl.dir * dt * 0.45;
        return sl.life < sl.maxLife;
      });
      this.reticles = this.reticles.filter((r) => { r.life += dt; return r.life < r.maxLife; });
      this.floatTexts = this.floatTexts.filter((f) => { f.life += dt; f.y -= dt * 0.075; return f.life < f.maxLife; });
      this.sparks = this.sparks.filter((s) => {
        s.life += dt;
        if (s.life < 0) return true;
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.48 * dt;
        return s.life < s.maxLife;
      });
      this.casings = this.casings.filter((c) => {
        if (c.delay > 0) { c.delay -= dt; return true; }
        c.life += dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 0.65 * dt;
        c.rot += c.vrot * dt;
        if (c.y >= c.groundY && !c.bounced) {
          c.y = c.groundY;
          c.vy = -Math.abs(c.vy) * 0.42;
          c.vx *= 0.6;
          c.vrot *= 0.5;
          c.bounced = true;
        }
        return c.life < c.maxLife;
      });
    }

    drawArena(time) {
      if (!this.canvas || !this.unitA || !this.unitB) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const rect = this.canvas.parentElement.getBoundingClientRect();
      // Skip invisible offscreen frames (e.g. while Battle Forge tab is open) to save mobile battery & GPU
      if (rect.width < 20 || rect.height < 20) return;
      const W = Math.max(280, Math.floor(rect.width));
      const H = Math.max(200, Math.floor(rect.height));
      this.lastCanvasW = W;
      this.lastCanvasH = H;
      if (this.canvas.width !== W * dpr || this.canvas.height !== H * dpr) {
        this.canvas.width = W * dpr;
        this.canvas.height = H * dpr;
      }

      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const allowShake = this.shakeTime > 0 && !this.motionPreference?.matches;
      const shakeX = allowShake ? (Math.random() - 0.5) * this.shakeIntensity : 0;
      const shakeY = allowShake ? (Math.random() - 0.5) * (this.shakeIntensity * 0.7) : 0;
      ctx.save();
      ctx.translate(shakeX, shakeY);

      const fColA = (this.DATA.FACTION_META[this.unitA.faction] && this.DATA.FACTION_META[this.unitA.faction].color) || '#38bdf8';
      const fColB = (this.DATA.FACTION_META[this.unitB.faction] && this.DATA.FACTION_META[this.unitB.faction].color) || '#f59e0b';

      const bm = BIOMES[this.biome] || BIOMES.hive;

      drawBattlefield(ctx, bm, W, H);

      // Stealth haze and cover labels mark the units receiving those effects.
      const drawStealthMist = (isLeft) => {
        ctx.save();
        const cx = isLeft ? W * 0.23 : W * 0.77;
        for (let k = 0; k < 3; k++) {
          const mx = cx + Math.sin(time * 0.7 + k * 2.1) * 18;
          const my = H * (0.68 + k * 0.06);
          const mg = ctx.createRadialGradient(mx, my, 4, mx, my, W * 0.11);
          mg.addColorStop(0, 'rgba(167, 139, 250, 0.22)');
          mg.addColorStop(1, 'rgba(167, 139, 250, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.ellipse(mx, my, W * 0.11, H * 0.08, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };
      const atkHasCover = this.options && this.options.attacker && (this.options.attacker.inCover || this.options.attacker.stealth);
      const defHasCover = this.options && this.options.defender && (this.options.defender.inCover || this.options.defender.stealth);
      if (this.options && this.options.attacker && this.options.attacker.stealth) drawStealthMist(true);
      if (this.options && this.options.defender && this.options.defender.stealth) drawStealthMist(false);

      // 3b. Ground Shockwaves & Charge Dust Clouds behind/beneath squads
      this.drawShockwaves(ctx, W, H, true);
      this.drawDustAndSpeedLines(ctx, W, H);

      // 4. Draw Squad Formations (EXACT 1-to-1 Model Counts + Charge/Melee Body Motion!)
      this.drawSquadSide(ctx, W, H, time, 'A', this.unitA, this.dispA, fColA);
      this.drawSquadSide(ctx, W, H, time, 'B', this.unitB, this.dispB, fColB);

      // 5. Draw Ejected Brass Casings, Muzzle Flashes & Weapon-Accurate HD-2D Projectiles
      this.drawCasings(ctx, W, H);
      this.drawMuzzleFlashes(ctx, W, H);
      this.drawProjectiles(ctx, W, H, time);

      // 6. Draw Weapon-Accurate Dawn of War Melee Slashes & Aerial Shockwaves
      this.drawMeleeSlashes(ctx, W, H);
      this.drawShockwaves(ctx, W, H, false);

      // 6b. Subtle HD-2D Impact Screen Lighting Flash (titanic beams, heavy slams, devastating wounds)
      if (this.screenFlash > 0.01 && !this.motionPreference?.matches) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.22, this.screenFlash);
        ctx.fillStyle = this.screenFlashColor || '#fef08a';
        ctx.fillRect(-16, -16, W + 32, H + 32);
        ctx.restore();
      }

      // 7. Draw Hivemind Targeting Reticles & Impact Rings
      for (const r of this.reticles) {
        const prog = r.life / r.maxLife;
        const rx = r.x * W, ry = r.y * H;
        const rad = 18 + prog * 48;
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 1 - prog;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(rx, ry, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(rx, ry, rad * 0.55, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx - rad - 8, ry); ctx.lineTo(rx - rad + 6, ry);
        ctx.moveTo(rx + rad - 6, ry); ctx.lineTo(rx + rad + 8, ry);
        ctx.moveTo(rx, ry - rad - 8); ctx.lineTo(rx, ry - rad + 6);
        ctx.moveTo(rx, ry + rad - 6); ctx.lineTo(rx, ry + rad + 8);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Draw Sparks & Ambient Drifting Embers
      for (const sp of this.sparks) {
        if (sp.life < 0) continue;
        const a = 1 - sp.life / sp.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = '#090d16';
        ctx.fillRect(sp.x * W - 3, sp.y * H - 3, 6, 6);
        ctx.fillStyle = sp.color;
        ctx.fillRect(sp.x * W - 2, sp.y * H - 2, 4, 4);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.save();
      for (const e of this.embers) {
        const flicker = 0.6 + 0.4 * Math.sin(time * 3.5 + e.phase);
        ctx.globalAlpha = e.alpha * flicker * 0.67;
        ctx.fillStyle = bm.ambient;
        ctx.beginPath();
        ctx.arc(e.x * W, e.y * H, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 9. Floating Combat Damage & Charge Popups
      for (const f of this.floatTexts) {
        const alpha = Math.min(1, (1 - f.life / f.maxLife) * 1.6);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 16px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(7, 11, 20, 0.9)';
        ctx.strokeText(f.text, f.x * W, f.y * H);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x * W, f.y * H);
        ctx.restore();
      }

      const drawCoverBadge = (isLeft, isStealth) => {
        const label = isStealth ? 'STEALTH COVER' : 'COVER (BS -1)';
        const color = isStealth ? '#c4b5fd' : '#98d5bf';
        ctx.save();
        ctx.globalAlpha = 1 - this.engageLerp * 0.40;
        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        const width = ctx.measureText(label).width + 14;
        const x = isLeft ? 10 : W - width - 10;
        ctx.fillStyle = 'rgba(17, 18, 15, 0.9)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.fillRect(x, 10, width, 18);
        ctx.strokeRect(x, 10, width, 18);
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(label, x + width / 2, 22);
        ctx.restore();
      };
      if (atkHasCover) drawCoverBadge(true, Boolean(this.options.attacker.stealth));
      if (defHasCover) drawCoverBadge(false, Boolean(this.options.defender.stealth));

      ctx.restore();
    }

    drawDustAndSpeedLines(ctx, W, H) {
      for (const d of this.dustClouds) {
        if (d.life < 0) continue;
        const prog = d.life / d.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.45;
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(d.x * W, d.y * H, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (const sl of this.speedLines) {
        const prog = sl.life / sl.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.65;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sl.x * W, sl.y * H);
        ctx.lineTo((sl.x - sl.dir * sl.len) * W, sl.y * H);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawCasings(ctx, W, H) {
      for (const c of this.casings) {
        if (c.delay > 0) continue;
        const alpha = Math.min(1, (1 - c.life / c.maxLife) * 2.2);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x * W, c.y * H);
        ctx.rotate(c.rot);
        ctx.fillStyle = '#090d16';
        ctx.fillRect(-3.5, -2.1, 7, 4.2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-2.5, -1.2, 5, 2.4);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(-1.8, -0.9, 2.2, 1.0);
        ctx.restore();
      }
    }

    drawMuzzleFlashes(ctx, W, H) {
      for (const m of this.muzzleFlashes) {
        if (m.delay > 0) continue;
        const prog = easeOutCubic(m.life / m.maxLife);
        const alpha = 1 - prog;
        const mx = m.x * W, my = m.y * H;
        const rad = m.r * (0.75 + (1 - prog) * 0.65);
        ctx.save();
        ctx.globalAlpha = alpha;
        const g = ctx.createRadialGradient(mx, my, 1, mx, my, rad * 1.7);
        g.addColorStop(0, m.core);
        g.addColorStop(0.45, m.glow);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, rad * 1.7, 0, Math.PI * 2);
        ctx.fill();

        // Hand-inked HD-2D 6-point comic starburst muzzle cone!
        ctx.translate(mx, my);
        const dir = m.fromA ? 1 : -1;
        ctx.fillStyle = m.glow;
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-dir * rad * 0.3, 0);
        ctx.lineTo(dir * rad * 1.45, -rad * 0.28);
        ctx.lineTo(dir * rad * 0.72, 0);
        ctx.lineTo(dir * rad * 1.45, rad * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = m.core;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-rad * 0.9, 0); ctx.lineTo(rad * 1.15, 0);
        ctx.moveTo(0, -rad * 0.8); ctx.lineTo(0, rad * 0.8);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawProjectiles(ctx, W, H, time) {
      for (const p of this.projectiles) {
        if (p.delay > 0) continue;
        const sx = p.startX * W, sy = p.startY * H;
        const ex = p.endX * W, ey = p.endY * H;
        const cal = p.caliber || 1;
        const easedT = (p.style === 'missile' || p.style === 'artillery') ? p.t : easeOutCubic(Math.min(1, p.t * 1.05));
        const cx = sx + (ex - sx) * easedT;
        const cy = sy + (ey - sy) * easedT;

        ctx.save();
        if (p.style === 'warpjet') {
          const angle = Math.atan2(ey - sy, ex - sx);
          const spread = (17 + cal * 8) * Math.min(1, p.t * 1.48);
          const nx = -Math.sin(angle) * spread;
          const ny = Math.cos(angle) * spread;
          const light = ctx.createLinearGradient(sx, sy, cx, cy);
          light.addColorStop(0, p.core);
          light.addColorStop(0.56, p.glow + 'bc');
          light.addColorStop(1, p.glow + '27');
          ctx.strokeStyle = light;
          ctx.lineCap = 'round';
          ctx.globalAlpha = Math.min(1, (1 - p.t) * 2.7);
          for (let ray = -2; ray <= 2; ray++) {
            const fork = ray / 2;
            const bend = Math.sin(time * 18 + p.seed + ray) * 0.22;
            ctx.lineWidth = ray === 0 ? 3 : 1.5;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(
              (sx + cx) * 0.5 + nx * bend, (sy + cy) * 0.5 + ny * bend,
              cx + nx * fork, cy + ny * fork
            );
            ctx.stroke();
          }
        } else if (['flamer', 'warpflamer', 'acidflamer', 'spray'].includes(p.style)) {
          // Hand-inked billowing HD-2D flame / warpfire / acid spray stream!
          const grad = ctx.createLinearGradient(sx, sy, cx, cy);
          if (p.style === 'warpflamer') {
            grad.addColorStop(0, 'rgba(224, 242, 254, 0.96)');
            grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.82)');
            grad.addColorStop(0.8, 'rgba(168, 85, 247, 0.58)');
            grad.addColorStop(1, 'rgba(168, 85, 247, 0.06)');
          } else if (p.style === 'acidflamer') {
            grad.addColorStop(0, 'rgba(236, 252, 203, 0.96)');
            grad.addColorStop(0.5, 'rgba(132, 204, 22, 0.82)');
            grad.addColorStop(1, 'rgba(22, 163, 74, 0.08)');
          } else if (p.style === 'spray') {
            grad.addColorStop(0, '#f5f4ed');
            grad.addColorStop(0.5, 'rgba(158, 189, 191, 0.55)');
            grad.addColorStop(1, 'rgba(158, 189, 191, 0)');
          } else {
            grad.addColorStop(0, 'rgba(254, 240, 138, 0.96)');
            grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.82)');
            grad.addColorStop(1, 'rgba(220, 38, 38, 0.08)');
          }
          const spread = (18 + cal * 7) * Math.min(1, p.t * 1.4);
          const heading = Math.atan2(ey - sy, ex - sx);
          const nx = -Math.sin(heading) * spread;
          const ny = Math.cos(heading) * spread;
          ctx.fillStyle = grad;
          ctx.globalAlpha = Math.min(1, (1 - p.t) * 2.5);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + (cx - sx) * 0.60, sy + (cy - sy) * 0.60, cx - nx, cy - ny);
          ctx.quadraticCurveTo(cx + (cx - sx) * 0.10, cy + (cy - sy) * 0.10, cx + nx, cy + ny);
          ctx.closePath();
          ctx.fill();

          // Cel-shaded dark-inked billowing flame puffs along stream
          for (let k = 1; k <= 5; k++) {
            const ft = (k / 5) * p.t;
            const px = sx + (ex - sx) * ft;
            const py = sy + (ey - sy) * ft + Math.sin(time * 24 + k * 1.4 + p.seed) * 7;
            const pr = (6 + ft * 13) * Math.min(1.3, cal);
            ctx.globalAlpha = (1 - p.t) * 0.78;
            ctx.fillStyle = k % 2 === 0 ? p.core : p.glow;
            ctx.strokeStyle = 'rgba(9, 13, 22, 0.72)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        } else if (p.style === 'sonic') {
          // Concentric pulsating Slaanesh / Noise Marine sonic shock-rings!
          const ang = Math.atan2(ey - sy, ex - sx);
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const alpha = 1 - p.t * 0.75;
          for (let r = 0; r < 3; r++) {
            const offX = -r * 16;
            const ry = (10 + p.t * 20 - r * 3) * Math.min(1.4, cal);
            const rx = Math.max(3, ry * 0.34);
            ctx.globalAlpha = alpha * (1 - r * 0.22);
            ctx.strokeStyle = '#090d16';
            ctx.lineWidth = 6.5 - r;
            ctx.beginPath(); ctx.ellipse(offX, 0, rx, ry, 0, -1.25, 1.25); ctx.stroke();
            ctx.strokeStyle = p.glow;
            ctx.lineWidth = 4.0 - r * 0.6;
            ctx.beginPath(); ctx.ellipse(offX, 0, rx, ry, 0, -1.25, 1.25); ctx.stroke();
            ctx.strokeStyle = p.core;
            ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.ellipse(offX, 0, rx, ry, 0, -1.1, 1.1); ctx.stroke();
          }
        } else if (p.style === 'arc' || p.style === 'gauss' || p.style === 'psychic' || p.style === 'acidpsychic') {
          // Jagged crackling lightning / Necron gauss flayer / warp energy arcs with dark cel-outline!
          const alpha = 1 - p.t * 0.82;
          const segs = 9;
          const jitter = p.style === 'arc' ? 15 : (p.style === 'gauss' ? 7 : 12);
          const drawBolt = (width, color, op, phaseShift) => {
            ctx.strokeStyle = color;
            ctx.globalAlpha = alpha * op;
            ctx.lineWidth = width;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            for (let s = 1; s < segs; s++) {
              const f = s / segs;
              const bx = sx + (ex - sx) * f;
              const by = sy + (ey - sy) * f + Math.sin(f * 18 + time * 42 + p.seed + phaseShift) * jitter;
              ctx.lineTo(bx, by);
            }
            ctx.lineTo(ex, ey);
            ctx.stroke();
          };
          drawBolt((p.style === 'gauss' ? 11 : 10) * Math.min(1.3, cal), '#090d16', 0.55, 0);
          drawBolt((p.style === 'gauss' ? 8 : 7) * Math.min(1.3, cal), p.glow, 0.72, 0);
          drawBolt(2.8, p.core, 1.0, 0.3);
          if (p.style === 'gauss' || p.style === 'psychic' || p.style === 'arc') {
            drawBolt(1.9, p.glow, 0.78, 2.2);
          }
        } else if (p.style === 'titanicbeam') {
          // Cataclysmic Titan / Super-Heavy Hyper-Beam (Volcano Cannon, Sunfury, Heavy Rail Cannon)!
          const alpha = 1 - p.t * 0.88;
          const pulse = 1 + Math.sin(time * 55 + p.seed) * 0.14;
          const beamW = (20 + cal * 7) * pulse * (1 - p.t * 0.35);
          ctx.lineCap = 'round';
          // Dark ink framing border
          ctx.strokeStyle = '#090d16';
          ctx.globalAlpha = alpha * 0.72;
          ctx.lineWidth = beamW + 7;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
          // Outer searing energy bloom
          ctx.strokeStyle = p.glow;
          ctx.globalAlpha = alpha * 0.85;
          ctx.lineWidth = beamW;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
          // Blinding white core
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = alpha;
          ctx.lineWidth = beamW * 0.42;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
          // Expanding energy collar rings along hyper-beam!
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2.2;
          for (let k = 1; k <= 4; k++) {
            const f = (k * 0.20 + p.t * 0.25) % 0.95;
            const rx = sx + (ex - sx) * f;
            const ry = sy + (ey - sy) * f;
            ctx.beginPath();
            ctx.ellipse(rx, ry, 5, 16 + p.t * 10, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (p.style === 'sniper') {
          // Razor-sharp crimson laser sightline + hypersonic precision tracer!
          const alpha = 1 - p.t * 0.85;
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([6, 4]);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
          ctx.setLineDash([]);
          const tailT = Math.max(0, easedT - 0.30);
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 5.5;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 3.2;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
        } else if (p.style === 'railgun') {
          const tail = Math.max(0, p.t - 0.42);
          const tx = sx + (ex - sx) * tail;
          const ty = sy + (ey - sy) * tail;
          const trail = ctx.createLinearGradient(tx, ty, cx, cy);
          trail.addColorStop(0, 'rgba(99, 190, 255, 0)');
          trail.addColorStop(0.8, p.glow);
          trail.addColorStop(1, p.core);
          ctx.strokeStyle = trail;
          ctx.lineWidth = 3.8 * Math.min(1.4, cal);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(cx, cy);
          ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath();
          ctx.arc(cx, cy, 2.6 * Math.min(1.4, cal), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.style === 'lascannon' || p.style === 'brightlance' || p.style === 'melta') {
          // High-energy beam weapons with cel-shaded dark-ink halo!
          const alpha = 1 - p.t;
          const bw = (p.style === 'melta' ? 14 : 9) * Math.min(1.4, cal);
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#090d16';
          ctx.globalAlpha = alpha * 0.55;
          ctx.lineWidth = bw + 4.5;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          ctx.strokeStyle = p.glow;
          ctx.globalAlpha = alpha * 0.78;
          ctx.lineWidth = bw;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          ctx.strokeStyle = p.core;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(3, bw * 0.36);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          if (p.style === 'melta') {
            ctx.strokeStyle = '#fed7aa';
            ctx.lineWidth = 1.8;
            ctx.globalAlpha = alpha * 0.88;
            for (let k = 1; k <= 3; k++) {
              const f = k * 0.25;
              const rx = sx + (ex - sx) * f;
              const ry = sy + (ey - sy) * f;
              ctx.beginPath();
              ctx.ellipse(rx, ry, 4.5, 11 + p.t * 7, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        } else if (p.style === 'missile' || p.style === 'artillery' || p.style === 'shell' || p.arcHeight > 0) {
          // Parabolic arcing siege shell / rocket / mortar with billowing dark-inked smoke trail!
          const isArt = p.style === 'artillery';
          const rocket = p.style === 'missile';
          const arcY = (t) => (sy + (ey - sy) * t) - Math.sin(t * Math.PI) * (p.arcHeight * H);
          const curX = sx + (ex - sx) * p.t;
          const curY = arcY(p.t);
          const prevT = Math.max(0, p.t - 0.03);
          const heading = Math.atan2(curY - arcY(prevT), curX - (sx + (ex - sx) * prevT));

          // Smoke ribbon
          ctx.strokeStyle = isArt ? 'rgba(148, 163, 184, 0.70)' : 'rgba(203, 213, 225, 0.62)';
          ctx.lineWidth = isArt ? 5.2 : 3.8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          const trailStart = Math.max(0, p.t - (rocket || isArt ? 0.36 : 0.24));
          for (let s = 0; s <= 7; s++) {
            const ft = trailStart + (p.t - trailStart) * (s / 7);
            const fx = sx + (ex - sx) * ft;
            const fy = arcY(ft);
            if (s === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
          }
          ctx.stroke();

          // Oriented HD-2D dark-inked shell / rocket warhead
          ctx.translate(curX, curY);
          ctx.rotate(heading);
          const rx = (isArt ? 9.5 : 7.5) * Math.min(1.35, cal);
          const ry = (isArt ? 5.2 : 4.0) * Math.min(1.35, cal);
          if (rocket) {
            ctx.fillStyle = '#ff9a40';
            ctx.beginPath();
            ctx.moveTo(-rx * 0.65, -ry * 0.65);
            ctx.lineTo(-rx * (1.8 + p.t * 0.6), 0);
            ctx.lineTo(-rx * 0.65, ry * 0.65);
            ctx.fill();
          }
          ctx.fillStyle = p.glow;
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (rocket) {
            ctx.moveTo(-rx, -ry);
            ctx.lineTo(rx * 0.5, -ry);
            ctx.lineTo(rx, 0);
            ctx.lineTo(rx * 0.5, ry);
            ctx.lineTo(-rx, ry);
            ctx.closePath();
          } else {
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath();
          ctx.ellipse(rx * 0.25, 0, rx * 0.45, ry * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.style === 'plasma' || p.style === 'pulse' || p.style === 'violetplasma' || p.style === 'acidplasma') {
          const pulse = p.style === 'pulse';
          const tailT = Math.max(0, easedT - (pulse ? 0.17 : 0.10));
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          const rOrb = (pulse ? 3.0 : 6.6 + Math.sin(time * 31 + p.seed) * 0.9) * Math.min(1.4, cal);
          const angle = Math.atan2(ey - sy, ex - sx);
          const crossX = -Math.sin(angle) * rOrb * 0.63;
          const crossY = Math.cos(angle) * rOrb * 0.63;
          const trail = ctx.createLinearGradient(tx, ty, cx, cy);
          trail.addColorStop(0, p.glow + '00');
          trail.addColorStop(1, p.glow + 'd9');
          ctx.fillStyle = trail;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(cx + crossX, cy + crossY);
          ctx.lineTo(cx - crossX, cy - crossY);
          ctx.fill();
          const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, rOrb * 2.2);
          bloom.addColorStop(0, p.core);
          bloom.addColorStop(0.28, p.core);
          bloom.addColorStop(0.48, p.glow);
          bloom.addColorStop(1, p.glow + '00');
          ctx.fillStyle = bloom;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rOrb * (pulse ? 3.1 : 2.2), rOrb * 2.2, angle, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.style === 'shuriken') {
          // Spinning razor-sharp Aeldari shuriken star discs with dark ink rim!
          ctx.translate(cx, cy);
          ctx.rotate(time * 30 + p.seed);
          ctx.fillStyle = p.core;
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const r = k % 2 === 0 ? 7.2 : 2.5;
            const a = (k * Math.PI) / 4;
            if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (p.style === 'bio') {
          // Swarming Tyranid bio-barbs / fleshborer beetles
          const tailT = Math.max(0, easedT - 0.16);
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 3.8;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.ellipse(cx, cy, 5.5, 2.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else {
          // Bolter / Gatling / Dakka / Lasgun streaks with crisp HD-2D cel-outline!
          const isThin = p.style === 'lasgun' || p.style === 'gatling';
          const tailT = Math.max(0, easedT - (p.style === 'lasgun' ? 0.25 : 0.18));
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          const wCore = (isThin ? 3.2 : 5.2) * Math.min(1.4, cal);
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = wCore + 2.8;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = wCore;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.2, wCore * 0.58), 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    drawMeleeSlashes(ctx, W, H) {
      for (const s of this.slashes) {
        if (s.delay > 0) continue;
        const prog = easeOutCubic(s.life / s.maxLife);
        const sx = s.x * W, sy = s.y * H;
        const sc = s.scale || 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(s.life / s.maxLife, 1.4));

        if (s.style === 'chainsaw') {
          // Jagged roaring saw-tooth chain-tear arc with dark-ink HD-2D outline!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle);
          const rad = (28 + prog * 20) * sc;
          const buildSaw = () => {
            ctx.beginPath();
            for (let i = 0; i <= 12; i++) {
              const a = -1.15 + (2.3 * i) / 12;
              const r = rad + (i % 2 === 0 ? 6 : -4.5);
              const px = Math.cos(a) * r, py = Math.sin(a) * r;
              if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
          };
          buildSaw();
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 10 * (1 - prog * 0.35);
          ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 6.5 * (1 - prog * 0.35);
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        } else if (s.style === 'bite') {
          // Massive HD-2D snapping monster jaws / serrated tusks clamping shut!
          ctx.translate(sx, sy);
          const snap = Math.sin(Math.min(1, prog * 1.5) * Math.PI * 0.5);
          const gap = (34 * (1 - snap * 0.78) + 4) * sc;
          const span = 30 * sc;
          const drawJaw = (flipY) => {
            ctx.save();
            ctx.scale(1, flipY);
            ctx.translate(0, -gap * 0.55);
            ctx.fillStyle = s.core;
            ctx.strokeStyle = '#090d16';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(-span, -6 * sc);
            ctx.lineTo(-span * 0.65, 16 * sc);
            ctx.lineTo(-span * 0.32, -2 * sc);
            ctx.lineTo(0, 19 * sc);
            ctx.lineTo(span * 0.32, -2 * sc);
            ctx.lineTo(span * 0.65, 16 * sc);
            ctx.lineTo(span, -6 * sc);
            ctx.quadraticCurveTo(0, -16 * sc, -span, -6 * sc);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = 2.2;
            ctx.stroke();
            ctx.restore();
          };
          drawJaw(1);
          drawJaw(-1);
        } else if (s.style === 'thrust') {
          // Blazing piercing spear / halberd / lance thrust + shock-cone rings!
          ctx.translate(sx, sy);
          const dir = s.fromA ? 1 : -1;
          const len = (54 + prog * 36) * sc;
          ctx.lineCap = 'round';
          // Dark ink framing
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 11 * (1 - prog * 0.45);
          ctx.beginPath(); ctx.moveTo(-dir * len * 0.55, 0); ctx.lineTo(dir * len * 0.55, 0); ctx.stroke();
          // Main lance streak
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 7.5 * (1 - prog * 0.45);
          ctx.beginPath(); ctx.moveTo(-dir * len * 0.55, 0); ctx.lineTo(dir * len * 0.55, 0); ctx.stroke();
          // White-hot piercing tip
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(-dir * len * 0.35, 0); ctx.lineTo(dir * len * 0.62, 0); ctx.stroke();
          // Kinetic shock ring at point of penetration
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(dir * len * 0.18, 0, 5, (14 + prog * 18) * sc, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (s.style === 'hammer') {
          // Heavy vertical overhead cleave flash down to ground + dark-inked crater burst
          const topY = sy - 62 * sc;
          const botY = s.groundY * H;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx + (s.fromA ? -24 : 24), topY);
          ctx.quadraticCurveTo(sx + (s.fromA ? 28 : -28), sy - 10, sx, botY);
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 15 * (1 - prog * 0.45);
          ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 10.5 * (1 - prog * 0.45);
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 3.8;
          ctx.stroke();
        } else if (s.style === 'fist' || s.style === 'ram') {
          // Blistering blunt impact star burst + shock rings!
          const rad = (14 + prog * 38) * sc;
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 7.5 * (1 - prog * 0.45);
          ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 4.5 * (1 - prog * 0.45);
          ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.6;
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 + prog * 0.4;
            ctx.beginPath();
            ctx.moveTo(sx + Math.cos(a) * rad * 0.35, sy + Math.sin(a) * rad * 0.35);
            ctx.lineTo(sx + Math.cos(a) * rad * 1.28, sy + Math.sin(a) * rad * 1.28);
            ctx.stroke();
          }
        } else if (s.style === 'scythe') {
          // Huge wide twin-arc sweeping reaper crescent with HD-2D ink rim!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle * 0.5);
          const rad = (44 + prog * 30) * sc;
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 13.5 * (1 - prog * 0.42);
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.35, 1.35); ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 9.5 * (1 - prog * 0.42);
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.35, 1.35); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 3.2;
          ctx.beginPath(); ctx.arc(0, 0, rad * 0.86, -1.15, 1.15); ctx.stroke();
        } else if (s.style === 'claws') {
          // Three parallel dark-inked feral claw rake marks!
          ctx.translate(sx, sy);
          ctx.rotate(s.fromA ? -0.65 : 0.65);
          const len = (32 + prog * 24) * sc;
          ctx.lineCap = 'round';
          for (let c = -1; c <= 1; c++) {
            ctx.beginPath();
            ctx.moveTo(-len * 0.5, c * 10.5);
            ctx.lineTo(len * 0.5, c * 10.5);
            ctx.strokeStyle = '#090d16';
            ctx.lineWidth = 7.2 * (1 - prog * 0.38);
            ctx.stroke();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = 4.4 * (1 - prog * 0.38);
            ctx.stroke();
            ctx.strokeStyle = s.core;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        } else if (s.style === 'whip') {
          // Coiling glowing lash-whip S-curve snap!
          ctx.translate(sx, sy);
          const span = (42 + prog * 22) * sc;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.fromA ? -span : span, 14);
          ctx.bezierCurveTo(s.fromA ? -span * 0.3 : span * 0.3, -30, s.fromA ? span * 0.2 : -span * 0.2, 28, s.fromA ? span * 0.55 : -span * 0.55, -10);
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 8.5 * (1 - prog * 0.4);
          ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 5.2 * (1 - prog * 0.4);
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.1;
          ctx.stroke();
        } else {
          // Luminous energy power-blade crescent arc with dark cel-outline!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle);
          const rad = (32 + prog * 20) * sc;
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 11 * (1 - prog * 0.42);
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.18, 1.18); ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 7.2 * (1 - prog * 0.42);
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.18, 1.18); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(0, 0, rad, -0.95, 0.95); ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawShockwaves(ctx, W, H, groundOnly) {
      for (const sw of this.shockwaves) {
        if (Boolean(sw.ground) !== groundOnly) continue;
        const prog = easeOutCubic(sw.life / sw.maxLife);
        const rx = (0.015 + prog * sw.maxRx) * W;
        const ry = sw.ground ? rx * 0.28 : rx;
        ctx.save();
        ctx.globalAlpha = Math.max(0, (1 - sw.life / sw.maxLife) * 0.88);
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 6.2 * (1 - prog * 0.45);
        ctx.beginPath();
        ctx.ellipse(sw.x * W, sw.y * H, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5 * (1 - prog * 0.45);
        ctx.beginPath();
        ctx.ellipse(sw.x * W, sw.y * H, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    getWeaponPlan(side, unit, startModels, aliveModels) {
      if (!this.WEAPON_SPRITES) return null;
      const plans = this.weaponPlans[side];
      const key = startModels + '/' + aliveModels;
      if (!plans.has(key)) {
        plans.set(key, this.WEAPON_SPRITES.planWeaponMounts(
          unit, startModels, aliveModels, window.W40K_ENGINE.allocateWeaponsForSurvivors
        ));
      }
      return plans.get(key);
    }

    drawSquadSide(ctx, W, H, time, side, unit, disp, factionColor) {
      const isA = side === 'A';
      const sprite = this.MODELS.getModelSprite(unit.modelKey, unit.customPhotoUrl, null, unit.id);
      const meta = this.MODELS.MODEL_CATALOG[unit.modelKey] || { heightMm: 39 };
      const otherUnit = isA ? this.unitB : this.unitA;
      const otherMeta = this.MODELS.MODEL_CATALOG[otherUnit.modelKey] || { heightMm: 39 };

      // EXACT 1-to-1 MODEL COUNT (Bodyguard models + optional 11th Ed Attached Leader & Support Characters!)
      const attachedChars = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
        ? unit.attachedLeaders
        : (unit.attachedLeader ? [unit.attachedLeader] : []);
      const attachedLdr = attachedChars[0] || null;
      const totalLdrModels = attachedChars.reduce((s, c) => s + Math.max(1, Number(c.models) || 1), 0);
      const totalModels = Math.max(1, Math.round(disp.maxModels || unit.models || 1));
      const aliveModels = Math.max(0, Math.min(totalModels, Math.round(disp.models || 0)));
      const bodyTotal = disp.maxBodyguardModels !== undefined
        ? Math.max(1, Math.round(disp.maxBodyguardModels))
        : (attachedLdr ? Math.max(1, totalModels - totalLdrModels) : totalModels);
      const bodyAlive = disp.bodyguardModels !== undefined
        ? Math.max(0, Math.min(bodyTotal, Math.round(disp.bodyguardModels)))
        : Math.min(bodyTotal, aliveModels);
      const aliveKit = this.getWeaponPlan(side, unit, bodyTotal, bodyAlive);
      const startKit = bodyAlive === bodyTotal ? aliveKit : this.getWeaponPlan(side, unit, bodyTotal, bodyTotal);
      const aliveLeaderCount = disp.leaderModels !== undefined
        ? Math.max(0, Math.round(disp.leaderModels))
        : (attachedLdr && disp.hp > 0 ? totalLdrModels : 0);
      const isEliminated = disp.hp <= 0;

      // Preload every attached Leader / Support character's dedicated HD-2D sprite & proportional size!
      const charRenderList = attachedChars.map((c) => {
        const spr = this.MODELS.getModelSprite(c.modelKey, c.customPhotoUrl, null, c.id);
        const cMeta = this.MODELS.MODEL_CATALOG[c.modelKey] || { heightMm: 42 };
        return { char: c, sprite: spr, heightMm: c.heightMm || cMeta.heightMm || 44 };
      });

      // TRUE PROPORTIONAL TABLETOP SIZING using authentic miniature height in mm!
      const hA = unit.heightMm || meta.heightMm || 39;
      const hOther = otherUnit.heightMm || otherMeta.heightMm || 39;
      const hLdrMax = charRenderList.reduce((mx, x) => Math.max(mx, x.heightMm), 0);
      const maxPairMm = Math.max(hA, hOther, hLdrMax, 58);
      const maxPixelHeight = Math.min(H * 0.72, W * 0.42, 206);
      const relRatio = Math.pow(hA / maxPairMm, 0.78);
      const squadCrowdFactor = totalModels === 1 ? 1.0
        : totalModels <= 3 ? 0.93
          : totalModels <= 6 ? 0.85
            : totalModels <= 10 ? 0.75
              : totalModels <= 15 ? 0.65
                : totalModels <= 21 ? 0.56
                  : 0.48;
      const minH = totalModels > 15 ? 32 : (totalModels > 10 ? 36 : 44);
      const spriteH = Math.max(minH, Math.min(maxPixelHeight, maxPixelHeight * relRatio * squadCrowdFactor));
      const aspect = (sprite && sprite.naturalWidth && sprite.naturalHeight)
        ? (sprite.naturalWidth / sprite.naturalHeight)
        : 1.0;
      const spriteW = Math.min(spriteH * aspect, W * 0.36);

      for (const cr of charRenderList) {
        const cRatio = Math.pow(cr.heightMm / maxPairMm, 0.78);
        cr.h = Math.max(minH + 5, Math.min(maxPixelHeight, maxPixelHeight * cRatio * Math.min(1, squadCrowdFactor + 0.08)));
        const cAsp = (cr.sprite && cr.sprite.naturalWidth && cr.sprite.naturalHeight)
          ? (cr.sprite.naturalWidth / cr.sprite.naturalHeight)
          : 1.0;
        cr.w = Math.min(cr.h * cAsp, W * 0.30);
      }

      // Compute smooth eased Charge Rush, Melee Lunge, Squash-and-Stretch, Recoil & Knockback offsets!
      const engageSpan = totalModels >= 10 ? 0.095 : (totalModels >= 4 ? 0.115 : 0.13);
      const smoothEngage = easeInOutCubic(this.engageLerp);
      let engageOffset = smoothEngage * (isA ? W * engageSpan : -W * engageSpan);
      let chargeBounceX = 0;
      let chargeHop = 0;
      let leanAngle = 0;
      let squashX = 1;
      let squashY = 1;
      let motionTrailDx = 0;

      if (this.chargeAnim && this.chargeAnim.side === side) {
        const t = this.chargeAnim.t;
        if (!this.chargeAnim.succeeded) {
          // Failed charge: sprint partway out then skid/stumble back!
          const rush = Math.sin(t * Math.PI);
          chargeBounceX = (isA ? 1 : -1) * rush * W * 0.11;
          leanAngle = (isA ? 1 : -1) * (t < 0.55 ? 0.17 : -0.11) * rush;
          chargeHop = Math.abs(Math.sin(t * Math.PI * 5)) * 7.5 * (1 - t);
          squashX = 1 + 0.06 * rush;
          squashY = 1 - 0.04 * rush;
          motionTrailDx = -(isA ? 1 : -1) * 14 * rush;
        } else {
          // Successful charge: leaning forward sprint with kinetic afterimage trails!
          const sprint = 1 - easeOutCubic(t);
          leanAngle = (isA ? 1 : -1) * 0.17 * sprint;
          chargeHop = Math.abs(Math.sin(t * Math.PI * 6)) * 8.5 * sprint;
          squashX = 1 + 0.07 * sprint;
          squashY = 1 - 0.05 * sprint;
          motionTrailDx = -(isA ? 1 : -1) * 18 * sprint;
        }
      }

      let meleeX = 0;
      let meleeY = 0;
      if (this.meleeAnim && this.meleeAnim.side === side) {
        const t = this.meleeAnim.t;
        const dir = isA ? 1 : -1;
        const strikeDist = this.meleeAnim.thrust ? 62 : (this.meleeAnim.heavy ? 54 : 42);
        if (t < 0.22) {
          // Coiled wind-up pullback + anticipation squash!
          const p = easeOutCubic(t / 0.22);
          meleeX = -dir * 14 * p;
          leanAngle += -dir * 0.12 * p;
          squashX = 1 - 0.07 * p;
          squashY = 1 + 0.06 * p;
        } else if (t < 0.54) {
          // Explosive forward strike lunge with smooth easeOutBack + kinetic stretch + afterimage!
          const p = (t - 0.22) / 0.32;
          const swing = easeOutBack(p);
          meleeX = dir * strikeDist * swing;
          leanAngle += dir * (this.meleeAnim.heavy ? 0.22 : 0.15) * Math.min(1.1, swing);
          squashX = 1 + 0.10 * Math.sin(p * Math.PI);
          squashY = 1 - 0.07 * Math.sin(p * Math.PI);
          motionTrailDx = -dir * 20 * (1 - p * 0.5);
          if (this.meleeAnim.jump) {
            meleeY = -Math.sin(p * Math.PI) * 28;
          } else if (this.meleeAnim.bite) {
            meleeY = -Math.sin(p * Math.PI) * 10;
          }
        } else {
          // Smooth eased recovery back into combat stance
          const p = 1 - easeInOutCubic((t - 0.54) / 0.46);
          meleeX = dir * strikeDist * p;
          leanAngle += dir * 0.12 * p;
        }
      }

      const sideRecoil = isA ? this.recoilA : this.recoilB;
      const sideKnock = isA ? this.knockbackA : this.knockbackB;
      if (sideRecoil > 0.02) {
        const rEase = easeOutCubic(Math.min(1, sideRecoil));
        squashX *= (1 - 0.055 * rEase);
        squashY *= (1 + 0.045 * rEase);
        leanAngle += (isA ? -0.06 : 0.06) * rEase;
      }
      const recoilPx = isA ? -easeOutCubic(Math.min(1, this.recoilA)) * 11 : easeOutCubic(Math.min(1, this.recoilB)) * 11;
      const knockPx = isA ? -easeOutCubic(Math.min(1, this.knockbackA)) * 15 : easeOutCubic(Math.min(1, this.knockbackB)) * 15;
      const hitFlash = isA ? this.hitFlashA : this.hitFlashB;
      if (hitFlash > 0.12) {
        leanAngle += (isA ? -0.11 : 0.11) * hitFlash;
      }

      const baseCenterX = (isA ? W * 0.23 : W * 0.77) + engageOffset + chargeBounceX + meleeX + recoilPx + knockPx;
      const groundLineY = H * 0.87;

      // Build centered, balanced, staggered formation rows for Bodyguard + ZERO-OVERLAP Commander Vanguard slots for Attached Leader & Support!
      const leadDir = isA ? 1 : -1;
      // When Leader/Support characters are attached, shift the Bodyguard block slightly rearwards to open a clean vanguard lane!
      const bodyShiftBack = charRenderList.length
        ? Math.min(W * 0.055, (charRenderList[0].w * 0.42) + (charRenderList.length > 1 ? 10 : 0))
        : 0;
      const bodyCenterX = baseCenterX - leadDir * bodyShiftBack;

      const slots = [];
      if (bodyTotal === 1) {
        slots.push({ x: bodyCenterX, groundY: groundLineY, idx: 0, isLeaderSlot: false });
      } else {
        const rowCounts = buildFormationRows(bodyTotal);
        const numRows = rowCounts.length;
        const maxCols = Math.max(...rowCounts);
        const maxSpanRatio = charRenderList.length ? (bodyTotal > 12 ? 0.30 : 0.27) : (bodyTotal > 12 ? 0.38 : 0.34);
        const maxSpanX = Math.max(36, W * maxSpanRatio - spriteW * 0.65);
        const stepX = Math.min(spriteW * 0.74, maxCols > 1 ? maxSpanX / (maxCols - 1) : 0);
        const maxDepthY = Math.min(H * 0.30, 84);
        const stepY = numRows > 1 ? Math.min(Math.max(16, spriteH * 0.28), maxDepthY / (numRows - 1)) : 0;

        let idx = 0;
        for (let r = 0; r < numRows; r++) {
          const colsInRow = rowCounts[r];
          const stagger = (numRows > 1 && colsInRow === rowCounts[0]) ? ((r % 2 === 0 ? -0.11 : 0.11) * stepX) : 0;
          const rowGroundY = groundLineY - (numRows - 1 - r) * stepY;
          for (let c = 0; c < colsInRow; c++) {
            const offsetX = (c - (colsInRow - 1) / 2) * stepX + stagger;
            slots.push({
              x: bodyCenterX + offsetX,
              groundY: rowGroundY,
              idx: idx++,
              isLeaderSlot: false
            });
          }
        }
      }

      if (charRenderList.length) {
        // Compute exact vanguard edge of the Bodyguard formation so Leaders NEVER collide or ghost-overlap a Bodyguard model!
        const frontBodyX = isA
          ? Math.max(...slots.map((s) => s.x))
          : Math.min(...slots.map((s) => s.x));
        const laneLimitX = isA ? (W * 0.445) : (W * 0.555);
        const clampLaneX = (val) => (isA ? Math.min(laneLimitX, val) : Math.max(laneLimitX, val));

        // Slot 0 (Primary Leader or Solo Support): Heroic front vanguard clearly separated from front-most Bodyguard
        const cr0 = charRenderList[0];
        const clearGap0 = Math.max(34, (spriteW * 0.52) + (cr0.w * 0.46));
        const ldr0X = clampLaneX(frontBodyX + leadDir * clearGap0);
        slots.push({
          x: ldr0X,
          groundY: groundLineY + 6,
          idx: bodyTotal,
          isLeaderSlot: true,
          leaderIdx: 0,
          charRender: cr0
        });

        // Slot 1 (2nd Co-Leader / Support Character like Apothecary or Painboy): Dedicated upper-flank slot clearly separated from BOTH Bodyguard & Leader 0!
        if (charRenderList.length > 1) {
          const cr1 = charRenderList[1];
          const flankY = Math.max(H * 0.56, groundLineY - Math.max(24, cr0.h * 0.34));
          const flankX = clampLaneX(frontBodyX + leadDir * Math.max(30, (spriteW * 0.48) + (cr1.w * 0.38)));
          slots.push({
            x: flankX,
            groundY: flankY,
            idx: bodyTotal + 1,
            isLeaderSlot: true,
            leaderIdx: 1,
            charRender: cr1
          });
        }
      }

      // Draw back-to-front by groundY for authentic HD-2D depth sorting!
      slots.sort((a, b) => a.groundY - b.groundY);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const recordedSlots = [];
      const now = performance.now();
      for (const sl of slots) {
        const isLdr = Boolean(sl.isLeaderSlot);
        const cr = sl.charRender || null;
        const isSupChar = Boolean(cr && cr.char && (cr.char.isSupport || cr.char.role === 'support'));
        const charSnap = isLdr && Array.isArray(disp.attachedChars) ? disp.attachedChars[sl.leaderIdx || 0] : null;
        const alive = isLdr
          ? (!isEliminated && (charSnap ? charSnap.hp > 0 : aliveLeaderCount > (sl.leaderIdx || 0)))
          : (sl.idx < bodyAlive && !isEliminated);
        const kit = !isLdr && sprite?.src?.includes('/assets/sprites/') ? (alive ? aliveKit : startKit)?.[sl.idx] : null;
        const curSpr = isLdr ? ((cr && cr.sprite) || sprite) : (kit ? this.WEAPON_SPRITES.getArmedSprite(sprite, kit) : sprite);
        const curW = isLdr ? (cr ? cr.w : spriteW) : spriteW;
        const curH = isLdr ? (cr ? cr.h : spriteH) : spriteH;
        const bob = alive ? Math.sin(time * 3.2 + sl.idx * 0.9) * 1.6 : 0;
        const modelHop = alive ? (chargeHop > 0 ? Math.abs(Math.sin(time * 22 + sl.idx * 1.1)) * chargeHop : 0) : 0;
        const modelMeleeY = alive ? meleeY : 0;
        const ringRx = Math.max(curW * 0.38, curH * 0.26);
        const ringRy = Math.max(4, Math.min(18, curH * 0.085));
        const muzzles = kit?.map(({ muzzle, weaponId, name }) => {
          const x = (muzzle[0] - 0.5) * curW * (isA ? 1 : -1) * squashX;
          const y = (muzzle[1] - 0.965) * curH * squashY;
          const sin = Math.sin(leanAngle);
          const cos = Math.cos(leanAngle);
          return {
            weaponId, name,
            x: (sl.x + x * cos - y * sin) / W,
            y: (sl.groundY + bob - modelHop + modelMeleeY + x * sin + y * cos) / H
          };
        });

        recordedSlots.push({
          modelIndex: sl.idx,
          nx: sl.x / W,
          ny: (sl.groundY - curH * 0.50) / H,
          nGroundY: sl.groundY / H,
          nW: curW / W,
          nH: curH / H,
          alive,
          isLeaderSlot: isLdr,
          leaderIndex: sl.leaderIdx,
          muzzles
        });

        // Tactical Dawn of War Ground Selection Ring (Gold for Leader, Emerald/Teal for Support!)
        const ringCol = isLdr ? (isSupChar ? '#10b981' : '#eab308') : factionColor;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(sl.x, sl.groundY, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fillStyle = isLdr && alive
          ? (isSupChar ? 'rgba(16, 185, 129, 0.18)' : 'rgba(149, 107, 40, 0.31)')
          : 'rgba(8, 7, 6, 0.48)';
        ctx.fill();
        ctx.globalAlpha = isLdr ? 0.85 : 0.52;
        ctx.strokeStyle = alive ? ringCol : 'rgba(239, 68, 68, 0.38)';
        ctx.lineWidth = isLdr ? 1.8 : (totalModels === 1 ? 1.8 : 1.1);
        ctx.stroke();
        ctx.restore();

        if (curSpr) {
          // HD-2D kinetic afterimage ghost trails during Charge Rush & Melee Lunge!
          if (alive && Math.abs(motionTrailDx) > 3 && totalModels <= 12) {
            for (let g = 2; g >= 1; g--) {
              ctx.save();
              ctx.translate(sl.x + motionTrailDx * (g * 0.52), sl.groundY + bob - modelHop + modelMeleeY);
              if (leanAngle !== 0) ctx.rotate(leanAngle * 0.85);
              ctx.scale((isA ? 1 : -1) * squashX, squashY);
              ctx.globalAlpha = g === 1 ? 0.24 : 0.11;
              ctx.filter = `brightness(1.35) drop-shadow(0 0 6px ${factionColor})`;
              ctx.drawImage(curSpr, -curW / 2, -curH * 0.965, curW, curH);
              ctx.restore();
            }
          }

          ctx.save();
          ctx.translate(sl.x, sl.groundY + bob - modelHop + modelMeleeY);
          if (alive && leanAngle !== 0) {
            ctx.rotate(leanAngle);
          }
          if (alive) {
            ctx.scale((isA ? 1 : -1) * squashX, squashY);
          } else if (!isA) {
            ctx.scale(-1, 1);
          }
          if (!alive) {
            ctx.filter = 'grayscale(100%) brightness(0.55)';
            ctx.globalAlpha = 0.36;
          } else if (hitFlash > 0.1 && this.modelMarks[side].get(sl.idx)?.kind === 'wounded') {
            ctx.filter = `brightness(${1 + hitFlash * 0.95}) drop-shadow(0 0 10px #ef4444)`;
          } else if (isLdr) {
            const glowRgba = isSupChar ? 'rgba(16, 185, 129, 0.52)' : 'rgba(234, 179, 8, 0.52)';
            ctx.filter = `drop-shadow(0 0 6px ${glowRgba}) drop-shadow(0 4px 5px rgba(0, 0, 0, 0.55))`;
          } else {
            ctx.filter = 'drop-shadow(0 4px 5px rgba(0, 0, 0, 0.55))';
          }
          ctx.drawImage(curSpr, -curW / 2, -curH * 0.965, curW, curH);
          ctx.restore();
        }

        const mark = this.modelMarks[side].get(sl.idx);
        if (mark && mark.until > now) {
          const color = { firing: '#82edff', wounded: '#ffd477', slain: '#ff8c89' }[mark.kind];
          const glyph = { firing: isA ? '›' : '‹', wounded: '!', slain: '×' }[mark.kind];
          const x = sl.x;
          const y = sl.groundY + ringRy * 0.4;
          ctx.save();
          ctx.globalAlpha = this.motionPreference?.matches ? 1 : Math.min(1, (mark.until - now) / 300);
          ctx.beginPath();
          ctx.ellipse(x, sl.groundY, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#131a20';
          ctx.fillRect(x - 7, y - 7, 14, 14);
          ctx.fillStyle = color;
          ctx.font = 'bold 13px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(glyph, x, y);
          ctx.restore();
        }

        // Crisp overhead commander marker pill for attached Leader (👑) / Support (✚) so players spot them instantly!
        if (isLdr && alive) {
          ctx.save();
          const tagY = Math.max(18, sl.groundY - curH - 7 + bob - modelHop + modelMeleeY);
          const tagTxt = isSupChar ? '✚ SUPPORT' : '👑 LEADER';
          ctx.font = '800 9px ui-monospace, SFMono-Regular, monospace';
          const tw = ctx.measureText(tagTxt).width + 10;
          ctx.fillStyle = isSupChar ? 'rgba(6, 78, 59, 0.88)' : 'rgba(69, 44, 6, 0.88)';
          ctx.strokeStyle = ringCol;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(sl.x - tw / 2, tagY - 8, tw, 14, 4) : ctx.rect(sl.x - tw / 2, tagY - 8, tw, 14);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isSupChar ? '#a7f3d0' : '#fef08a';
          ctx.textAlign = 'center';
          ctx.fillText(tagTxt, sl.x, tagY + 2);
          ctx.restore();
        }
      }

      if (isA) this.lastSlotsA = recordedSlots;
      else this.lastSlotsB = recordedSlots;

      // Hivemind Dice "ELIMINATED" stamp across defeated unit!
      if (isEliminated) {
        ctx.save();
        const bx = isA ? W * 0.25 : W * 0.75;
        const by = H * 0.67;
        ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx - 66, by - 14, 132, 28, 6) : ctx.rect(bx - 66, by - 14, 132, 28);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fecaca';
        ctx.font = '900 13px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ELIMINATED', bx, by + 5);
        ctx.restore();
      }
    }

    // ---------- HIVEMIND-STYLE SEGMENTED WOUNDS HUD ON BOTH UNITS ----------
    renderWoundsHUD() {
      if (!this.hudEl || !this.unitA || !this.unitB) return;
      const firstSide = (this.timeline && this.timeline.firstSide) || (this.options && this.options.firstSide) || 'A';

      const buildUnitHud = (unit, disp, side) => {
        const colorblind = typeof document !== 'undefined' && document.documentElement.dataset.cb === '1';
        const fCol = colorblind ? (side === 'A' ? '#56b4e9' : '#e69f00')
          : (this.DATA.FACTION_META[unit.faction]?.accent || '#7bb6a7');
        const isDead = disp.hp <= 0;
        const ldrs = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
          ? unit.attachedLeaders
          : (unit.attachedLeader ? [unit.attachedLeader] : []);
        const ldr = ldrs[0] || null;

        const renderSegBar = (curHp, maxHpVal, barCol, capSegs) => {
          const safeMax = Math.max(1, Number(maxHpVal) || 1);
          const safeCur = Math.max(0, Math.min(safeMax, Number(curHp) || 0));
          const nSeg = Math.max(1, Math.min(safeMax, capSegs || 22));
          const filled = (safeCur / safeMax) * nSeg;
          let out = '';
          for (let i = 0; i < nSeg; i++) {
            const fill = Math.round(clamp01(filled - i) * 100);
            out += `<span class="arena-wp-seg ${fill ? 'on' : ''}" style="--segment-color:${barCol};--segment-fill:${fill}%"></span>`;
          }
          return out;
        };

        const defLine = `T${unit.stats.T} / ${unit.stats.Sv}+${unit.stats.Inv ? ` / ${unit.stats.Inv}++${unit.stats.invRangedOnly ? ' RANGED' : ''}` : ''}`;
        const firstBadge = side === firstSide
          ? `<span class="first-strike-pill" title="Shoots &amp; strikes first">⚡ 1ST</span>`
          : '';
        const leaderBadge = ldrs.map((c) => {
          const isSup = Boolean(c.isSupport || c.role === 'support');
          return `<span class="leader-hud-pill ${isSup ? 'support-pill' : ''}" title="${isSup ? 'Attached Support Character (11th Ed Rule 24.34 · Separate Wound Pool)' : 'Attached Leader (11th Ed Rule 24.22 · Separate Wound Pool)'}">${isSup ? '✚' : '👑'} +${esc(c.name)}</span>`;
        }).join('');
        const sideOpts = side === 'A'
          ? ((this.options && this.options.attacker) || {})
          : ((this.options && this.options.defender) || {});
        const coverBadge = sideOpts.stealth
          ? `<span class="cover-hud-pill stealth" title="11th Ed Stealth: Benefit of Cover (BS -1) &amp; blocks [IGNORES COVER]">👁 STEALTH</span>`
          : (sideOpts.inCover
            ? `<span class="cover-hud-pill" title="11th Ed Benefit of Cover (Sec. 13.08): Worsens incoming ranged BS by 1">🛡️ COVER</span>`
            : '');
        let fodVal = sideOpts.fightOnDeathOn ? Number(sideOpts.fightOnDeathOn) : null;
        const abMap = sideOpts.activeAbilities || {};
        for (const ab of (unit.abilities || [])) {
          const v = ab && ab.effect && ab.effect.fightOnDeathOn;
          if (!v) continue;
          const isOn = ab.id in abMap ? Boolean(abMap[ab.id]) : Boolean(ab.defaultActive);
          if (isOn && (fodVal === null || v < fodVal)) fodVal = v;
        }
        for (const list of [sideOpts.enhancements || [], sideOpts.detachmentRules || [], sideOpts.stratagems || []]) {
          for (const it of list) {
            const v = it && (it.combatEffect || it.effect) && (it.combatEffect || it.effect).fightOnDeathOn;
            if (v && (fodVal === null || v < fodVal)) fodVal = v;
          }
        }
        const fodBadge = fodVal
          ? `<span class="fod-hud-pill" title="Fight on Death active: Slain models that have not fought strike back in melee (${fodVal === 1 ? 'Always' : `${fodVal}+`})">☠️ FOD ${fodVal === 1 ? 'ALWAYS' : `${fodVal}+`}</span>`
          : '';
        const activeRegen = (typeof window !== 'undefined' && window.W40K_ENGINE && window.W40K_ENGINE.getBetweenRoundRegenInfo)
          ? window.W40K_ENGINE.getBetweenRoundRegenInfo(unit, sideOpts)
          : ((sideOpts.regenMode && sideOpts.regenMode !== 'off' && sideOpts.regenMode !== 'auto') ? { label: sideOpts.regenMode } : null);
        const hasStFx = (fxKey) => !sideOpts.battleShocked && (sideOpts.stratagems || []).some((s) => s && (s.combatEffect || s.effect) && (s.combatEffect || s.effect)[fxKey]);
        const loneOpRng = (typeof window !== 'undefined' && window.W40K_ENGINE && window.W40K_ENGINE.getLoneOperativeRange)
          ? window.W40K_ENGINE.getLoneOperativeRange(unit)
          : 0;
        const combatDist = (this.options && this.options.combatDistance != null && Number(this.options.combatDistance) > 0)
          ? Number(this.options.combatDistance)
          : null;
        const tacticsBadges = [
          (side === 'A' && combatDist) ? `<span class="tactic-hud-pill dist" title="Engagement Distance set to ${combatDist}&quot; — auto-enforces Weapon Range, Half-Range (Rapid Fire/Melta), and Lone Operative!">📏 ${combatDist}"</span>` : '',
          loneOpRng > 0 ? `<span class="tactic-hud-pill loneop" title="Lone Operative (${loneOpRng}&quot;): Cannot be targeted by ranged attacks outside ${loneOpRng}&quot;">👁️ LONE OP ${loneOpRng}"</span>` : '',
          sideOpts.battleShocked ? `<span class="tactic-hud-pill bshock" title="Battle-shocked: Cannot be targeted by Stratagems &amp; OC is 0!">😱 BATTLE-SHOCK</span>` : '',
          (!sideOpts.battleShocked && (sideOpts.useOverwatch || hasStFx('useOverwatch'))) ? `<span class="tactic-hud-pill ow" title="Fire Overwatch (1 CP): Fires on unmodified 6+ before incoming Charge (Torrent auto-hits)">🔥 OW 6+</span>` : '',
          (!sideOpts.battleShocked && (sideOpts.useGrenades || hasStFx('useGrenades'))) ? `<span class="tactic-hud-pill gren" title="Explosives / Grenades (1 CP): 6D6 on 4+ Mortal Wounds in Shooting Phase">💣 GREN</span>` : '',
          (!sideOpts.battleShocked && (sideOpts.useTankShock || hasStFx('useTankShock'))) ? `<span class="tactic-hud-pill ts" title="Crushing Impact / Tank Shock (1 CP): Roll Toughness D6 on 5+ Mortal Wounds (max 6) on Charge">🚜 TS</span>` : '',
          (!sideOpts.battleShocked && (sideOpts.useCommandReroll || hasStFx('commandReroll'))) ? `<span class="tactic-hud-pill cprr" title="Command Re-roll (1 CP): 1 free Save / Wound / Charge / Damage re-roll per phase">🎲 CP RR</span>` : '',
          activeRegen ? `<span class="tactic-hud-pill regen" title="Between-Round Regeneration active: ${esc(activeRegen.label)}">💚 ${activeRegen.kind === 'narthecium' ? 'NARTHECIUM' : (activeRegen.kind === 'reanimation' ? 'REANIM' : 'REGEN')}</span>` : ''
        ].filter(Boolean).join('');

        let woundPoolsHtml = '';
        if (ldr) {
          const charSnaps = (Array.isArray(disp.attachedChars) && disp.attachedChars.length)
            ? disp.attachedChars
            : ldrs.map((c, idx) => {
                const maxHpC = (Number(c.models) || 1) * (Number(c.stats && c.stats.W) || 4);
                const isSup = Boolean(c.isSupport || c.role === 'support');
                return {
                  name: c.name,
                  role: isSup ? 'support' : 'leader',
                  isSupport: isSup,
                  hp: disp.leaderModels > idx ? maxHpC : 0,
                  maxHp: maxHpC,
                  models: disp.leaderModels > idx ? (Number(c.models) || 1) : 0,
                  maxModels: Number(c.models) || 1
                };
              });
          const ldrMaxTotal = charSnaps.reduce((s, c) => s + (Number(c.maxHp) || 0), 0);
          const ldrCurTotal = charSnaps.reduce((s, c) => s + (Number(c.hp) || 0), 0);
          const bodyMaxHp = disp.bodyMaxHp !== undefined ? disp.bodyMaxHp : Math.max(0, disp.maxHp - ldrMaxTotal);
          const bodyHp = disp.bodyHp !== undefined ? disp.bodyHp : Math.max(0, disp.hp - ldrCurTotal);
          const bodyAliveCnt = disp.bodyguardModels !== undefined ? disp.bodyguardModels : Math.max(0, disp.models - (disp.leaderModels || 0));
          const bodyMaxCnt = disp.maxBodyguardModels || Math.max(1, disp.maxModels - ldrs.reduce((s, c) => s + (Number(c.models) || 1), 0));
          const bodyDead = bodyHp <= 0;

          woundPoolsHtml = `
            <div class="arena-separate-pools" aria-label="Separate Bodyguard and Attached Character Wound Pools">
              <div class="arena-wp-pool-row ${bodyDead ? 'pool-dead' : ''}">
                <div class="arena-wp-pool-head">
                  <span class="arena-wp-pool-tag body-tag">🛡️ BODYGUARD · ${esc(unit.baseName || unit.name)} (${bodyAliveCnt}/${bodyMaxCnt}m)</span>
                  <span class="arena-wp-pool-num ${bodyDead ? 'is-dead' : ''}">${bodyDead ? '☠️ WIPED' : `${bodyHp} / ${bodyMaxHp} W`}</span>
                </div>
                <div class="arena-wp-bar">${renderSegBar(bodyHp, bodyMaxHp, fCol, 20)}</div>
              </div>
              ${charSnaps.map((ch) => {
                const isSup = Boolean(ch.isSupport || ch.role === 'support');
                const chCol = isSup ? '#10b981' : '#eab308';
                const chDead = (ch.hp || 0) <= 0;
                return `
                  <div class="arena-wp-pool-row ${chDead ? 'pool-dead' : ''}">
                    <div class="arena-wp-pool-head">
                      <span class="arena-wp-pool-tag ${isSup ? 'sup-tag' : 'ldr-tag'}">${isSup ? '✚ SUPPORT' : '👑 LEADER'} · ${esc(ch.name)}</span>
                      <span class="arena-wp-pool-num ${chDead ? 'is-dead' : (isSup ? 'is-sup' : 'is-ldr')}">${chDead ? '☠️ SLAIN' : `${ch.hp} / ${ch.maxHp} W`}</span>
                    </div>
                    <div class="arena-wp-bar arena-wp-bar-sm">${renderSegBar(ch.hp, ch.maxHp, chCol, 14)}</div>
                  </div>
                `;
              }).join('')}
              <div class="arena-hud-bottom arena-hud-bottom-total">
                <span class="arena-wp-lbl">Total wounds</span>
                <span class="arena-wp-num">${disp.hp}/${disp.maxHp} <small>W</small></span>
              </div>
            </div>
          `;
        } else {
          const modelSummary = `${disp.models}/${disp.maxModels} ${disp.maxModels === 1 ? 'model' : 'models'}`;
          woundPoolsHtml = `
            <div class="arena-hud-bottom">
              <span class="arena-wp-lbl">${isDead ? 'Eliminated' : modelSummary}</span>
              <span class="arena-wp-num ${isDead ? 'is-dead' : ''}">${disp.hp}/${disp.maxHp} <small>W</small></span>
            </div>
            <div class="arena-wp-bar" role="meter" aria-label="Unit ${side} wounds" aria-valuemin="0"
              aria-valuemax="${disp.maxHp}" aria-valuenow="${disp.hp}">${renderSegBar(disp.hp, disp.maxHp, fCol, 22)}</div>
          `;
        }

        const fColLight = (() => {
          const m = /^#([0-9a-f]{6})$/i.exec(String(fCol || '').trim());
          if (!m) return '#92400e';
          let r = parseInt(m[1].slice(0, 2), 16);
          let g = parseInt(m[1].slice(2, 4), 16);
          let b = parseInt(m[1].slice(4, 6), 16);
          const lum = (rr, gg, bb) => {
            const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
            return 0.2126 * f(rr) + 0.7152 * f(gg) + 0.0722 * f(bb);
          };
          // Darken smoothly until WCAG contrast against #fcf9f2 cream-white (lum ~0.95) is >= 5.2
          for (let step = 0; step < 12 && (0.95 + 0.05) / (lum(r, g, b) + 0.05) < 5.2; step++) {
            r = Math.round(r * 0.84);
            g = Math.round(g * 0.84);
            b = Math.round(b * 0.84);
          }
          return `rgb(${r},${g},${b})`;
        })();

        return `
          <div class="arena-unit-hud ${isDead ? 'dead' : ''} ${ldr ? 'has-separate-pools' : ''}" data-side="${side}" style="--fac-dark:${fCol};--fac-light:${fColLight}">
            <div class="arena-hud-top">
              <span class="arena-hud-side" aria-label="Unit ${side}">${side}</span>
              <div class="arena-hud-identity">
                <div class="arena-hud-faction">${esc(unit.faction)}</div>
                <div class="arena-hud-name">${esc(unit.baseName || unit.name)}</div>
              </div>
              <div class="arena-hud-def">${esc(defLine)}</div>
            </div>
            ${woundPoolsHtml}
            ${leaderBadge || firstBadge || coverBadge || fodBadge || tacticsBadges
              ? `<div class="arena-hud-tags">${leaderBadge}${firstBadge}${coverBadge}${fodBadge}${tacticsBadges}</div>`
              : ''}
          </div>
        `;
      };

      this.hudEl.innerHTML = buildUnitHud(this.unitA, this.dispA, 'A') + buildUnitHud(this.unitB, this.dispB, 'B');
    }

    _renderCompactEventRow(ev, idx, isCurrent, clickable) {
      const isRegenEv = Array.isArray(ev.modifiers) && ev.modifiers.some((m) => String(m).includes('REGENERATED'));
      const outcomeCls = isRegenEv
        ? 'charge-ok'
        : (ev.phase === 'charge'
          ? (ev.chargeSucceeded ? 'charge-ok' : 'hit')
          : (ev.damageDealt > 0 ? 'hit' : 'miss'));
      const outcomeTxt = isRegenEv
        ? `💚 ${ev.modifiers.find((m) => String(m).startsWith('+')) || 'RESTORED'}`
        : (ev.phase === 'charge'
          ? (ev.chargeSucceeded ? '⚡ CHARGED' : '✕ FAILED')
          : (ev.damageDealt > 0
            ? `💥 ${ev.damageDealt} DMG${ev.modelsSlain > 0 ? ` · ${ev.modelsSlain} SLAIN` : ''}`
            : '🛡️ 0 DMG'));

      const stepsHtml = (ev.steps || []).map((st) => {
        const diceChips = (st.dice || []).slice(0, 14).map((d) => {
          if (d.torrent) return `<span class="hm-mini-die hm-success">AUTO</span>`;
          if (d.noSave) return `<span class="hm-mini-die hm-fail">NO SV</span>`;
          let cls = 'hm-neutral';
          if (st.kind === 'save' || st.kind === 'fnp') cls = d.outcome === 'saved' ? 'hm-success' : 'hm-fail';
          else if (st.kind === 'damage') cls = d.outcome === 'dev' ? 'hm-dev' : 'hm-damage';
          else if (st.kind !== 'attacks') {
            if (d.outcome === 'dev') cls = 'hm-dev';
            else if (d.outcome === 'crit') cls = 'hm-crit';
            else if (d.outcome === 'success') cls = 'hm-success';
            else cls = 'hm-fail';
          }
          const txt = d.displayVal !== undefined && d.displayVal !== null ? String(d.displayVal) : String(d.face || '?');
          return `<span class="hm-mini-die ${cls}">${esc(txt)}</span>`;
        }).join('');
        const extra = (st.totalDice || st.dice?.length || 0) - 14;
        return `<span class="hm-mini-step"><span>${esc(st.label)}:</span>${diceChips}${extra > 0 ? `<span>+${extra}</span>` : ''}</span>`;
      }).join('');

      return `
        <div class="hm-log-entry ${isCurrent ? 'is-current' : ''}" ${clickable ? `data-jump-ev="${idx}" style="cursor:pointer;" title="Click to inspect this roll"` : ''}>
          <div class="hm-log-top">
            <div class="hm-log-meta">
              <span class="hm-round-tag">R${ev.round} ${ev.phase.toUpperCase()}</span>
              <strong>${esc(ev.attackerName)}</strong>
              <span style="color:var(--muted);">— ${esc(ev.weaponName)}</span>
            </div>
            <span class="hm-log-outcome ${outcomeCls}">${esc(outcomeTxt)}</span>
          </div>
          <div class="hm-log-steps">${stepsHtml}</div>
          ${ev.modifiers?.length ? `<div class="hm-log-steps hm-log-modifiers">${ev.modifiers.map((m) => `<span class="hm-mod-pill">${esc(m)}</span>`).join('')}</div>` : ''}
        </div>
      `;
    }

    // ---------- HIVEMIND-STYLE STEP-BY-STEP DICE CONSOLE + FULL ROLL HISTORY ----------
    renderDiceConsole() {
      this.renderFieldStatus();
      this.onPlaybackChange?.(this);
      if (!this.consoleEl) return;
      if (!this.timeline || !this.timeline.events.length) {
        this.consoleEl.innerHTML = this.mode === 'shoot-wipe'
          ? `<div class="empty-note"><strong>${esc(this.unitA ? this.unitA.name : 'Unit A')}</strong> currently has no active <strong>SHOOT</strong> weapon enabled for Shoot to Wipe. Enable a ranged weapon or click <strong>⇄ Swap</strong>!</div>`
          : (this.mode === 'shoot-duel'
            ? `<div class="empty-note">Neither unit currently has an active <strong>SHOOT</strong> weapon enabled for Shoot Duel. Enable a ranged weapon or switch to <strong>Full Duel</strong> / <strong>Fight Duel</strong>.</div>`
            : `<div class="empty-note">Select active weapons and click <strong>▶ Watch Battle</strong> to roll live dice in the arena.</div>`);
        return;
      }

      const ev = this.eventIndex >= 0 ? this.timeline.events[this.eventIndex] : null;
      if (this.diceDetailEvent !== ev) {
        this.diceDetailEvent = ev;
        this.expandedDiceSteps = new Set();
      }
      const showSummaryBar = (this.mode === 'duel' || this.mode === 'melee-duel' || this.mode === 'shoot-duel' || this.mode === 'shoot-wipe') && this.duelSim;

      let consoleHtml = '';

      if (ev) {
        const visibleSteps = ev.steps.slice(0, this.stepIndex + 1);
        const showDamageFooter = this.stepIndex >= ev.steps.length;

        consoleHtml += `
          <div class="hm-card">
            <div class="hm-card-head">
              <div>
                <span class="hm-round-tag">ROUND 0${ev.round} / ${ev.phase.toUpperCase()}</span>
                <strong class="hm-weapon-title">${esc(ev.attackerName)} — ${esc(ev.weaponName)}</strong>
              </div>
              <div class="hm-mods">
                <span class="hm-step-counter">${this.timeline.clipStart
                  ? `Event ${this.timeline.clipStart + this.eventIndex} · Segment`
                  : `Event ${this.eventIndex + 1}/${this.timeline.events.length}`}</span>
                ${ev.modifiers.length ? `<details class="hm-event-modifiers"><summary>${ev.modifiers.length} modifier${ev.modifiers.length === 1 ? '' : 's'}</summary><div class="hm-mods">${ev.modifiers.map((m) => `<span class="hm-mod-pill">${esc(m)}</span>`).join('')}</div></details>` : ''}
              </div>
            </div>

            <div class="hm-rows">
              ${visibleSteps.map((st, sIdx) => {
                const isLatest = sIdx === this.stepIndex && !showDamageFooter;
                const total = Math.max(st.totalDice || 0, st.dice.length);
                const outcomes = {};
                for (const die of st.dice) outcomes[die.outcome] = (outcomes[die.outcome] || 0) + 1;
                const counts = (ev.phase === 'charge' || st.kind === 'attacks' || st.kind === 'damage')
                  ? [st.summary || `${total} ${total === 1 ? 'roll' : 'rolls'}`]
                  : [
                    outcomes.success && `${outcomes.success} passed`,
                    outcomes.crit && `${outcomes.crit} critical`,
                    outcomes.dev && `${outcomes.dev} devastating`,
                    outcomes.saved && `${outcomes.saved} ${st.kind === 'fnp' ? 'ignored' : 'saved'}`,
                    outcomes.fail && `${outcomes.fail} ${st.kind === 'save' ? 'unsaved' : 'failed'}`,
                    total > st.dice.length && `${total - st.dice.length} unlisted`
                  ].filter(Boolean);
                const renderDie = (d) => {
                  if (d.torrent) return `<span class="hm-die hm-success">AUTO</span>`;
                  if (d.noSave) return `<span class="hm-die hm-fail">NO SV</span>`;
                  let cls = 'hm-neutral';
                  if (st.kind === 'save' || st.kind === 'fnp') {
                    cls = d.outcome === 'saved' ? 'hm-success' : 'hm-fail';
                  } else if (st.kind === 'damage') {
                    cls = d.outcome === 'dev' ? 'hm-dev' : 'hm-damage';
                  } else if (st.kind !== 'attacks') {
                    if (d.outcome === 'dev') cls = 'hm-dev';
                    else if (d.outcome === 'crit') cls = 'hm-crit';
                    else if (d.outcome === 'success') cls = 'hm-success';
                    else cls = 'hm-fail';
                  }
                  const badge = d.badges?.length ? `<span class="hm-die-tag">${esc(d.badges[0])}</span>` : '';
                  const inner = d.face ? dieSvg(d.face) : `<span>${esc(d.displayVal)}</span>`;
                  const title = d.displayVal != null ? d.displayVal + 'W' : 'Rolled ' + d.face;
                  return `<span class="hm-die ${cls} ${isLatest ? 'hm-spin' : ''}" title="${esc(title)}">
                    ${inner}${badge}
                  </span>`;
                };
                return `
                  <div class="hm-row ${isLatest ? 'hm-row-new' : ''}">
                    <div class="hm-row-label">${esc(st.label)}</div>
                    ${st.dice.length ? `<details class="hm-step-dice" data-dice-step="${sIdx}" ${this.expandedDiceSteps.has(sIdx) ? 'open' : ''}>
                      <summary>${esc(counts.join(' · ') || `${total} dice`)}</summary>
                      <div class="hm-dice-line">
                      ${st.dice.slice(0, 24).map(renderDie).join('')}
                      ${st.dice.length > 24 ? `<details class="hm-more-dice"><summary>+${st.dice.length - 24} dice</summary><div class="hm-dice-line">${st.dice.slice(24).map(renderDie).join('')}</div></details>` : ''}
                      ${st.totalDice > st.dice.length ? `<span class="hm-more">+${st.totalDice - st.dice.length} more</span>` : ''}
                      </div>
                    </details>` : `<span>${esc(st.summary || 'No dice')}</span>`}
                  </div>
                `;
              }).join('')}
            </div>

            ${showDamageFooter ? `
              <div class="hm-damage-banner ${(Array.isArray(ev.modifiers) && ev.modifiers.some((m) => String(m).includes('REGENERATED'))) ? 'regen' : (ev.damageDealt > 0 ? 'hit' : 'miss')}">
                ${(Array.isArray(ev.modifiers) && ev.modifiers.some((m) => String(m).includes('REGENERATED')))
                  ? `💚 ${esc(ev.weaponName)} — ${esc(ev.modifiers.find((m) => String(m).startsWith('+')) || 'WOUNDS RESTORED')}`
                  : (ev.phase === 'charge'
                    ? (ev.chargeSucceeded ? '⚡ CHARGE SUCCEEDED — ENGAGED IN MELEE!' : '✕ CHARGE FAILED')
                    : ev.damageDealt > 0
                      ? `💥 ${ev.damageDealt} DAMAGE${ev.modelsSlain > 0 ? ` · ${ev.modelsSlain} MODEL${ev.modelsSlain > 1 ? 'S' : ''} SLAIN` : ''}`
                      : '🛡️ 0 DAMAGE')}
              </div>
            ` : ''}
          </div>
        `;
      } else {
        consoleHtml += `
          <div class="hm-card" style="text-align:center;padding:18px;">
            <div style="font-size:13.5px;font-weight:800;margin-bottom:4px;">Ready in the Battlefield Arena</div>
            <div style="font-size:12.5px;color:var(--muted);">
              Click <strong>▶ Play</strong> to watch the HD-2D units shoot, charge &amp; clash while every D6 dice roll resolves step-by-step.
            </div>
          </div>
        `;
      }

      // Hivemind Dice "SIMULATED DUELS" Win-Rate / "SHOOT TO WIPE" Probability Card
      if (showSummaryBar) {
        const ds = this.duelSim;
        const fColA = (this.DATA.FACTION_META[this.unitA.faction] && this.DATA.FACTION_META[this.unitA.faction].accent) || '#fb7185';
        const fColB = (this.DATA.FACTION_META[this.unitB.faction] && this.DATA.FACTION_META[this.unitB.faction].accent) || '#fbbf24';
        if (this.mode === 'shoot-wipe' || ds.oneWayShoot) {
          const avgVolleysTxt = ds.avgRoundsToWipe != null ? `${ds.avgRoundsToWipe.toFixed(2)} VOLLEYS` : `>${ds.maxRounds || 20} VOLLEYS`;
          const medTxt = ds.medianRoundsToWipe != null ? `MEDIAN ${ds.medianRoundsToWipe}` : `NOT WIPED IN ${ds.maxRounds || 20}`;
          const p90Txt = ds.p90RoundsToWipe != null ? ` · 90% BY V${ds.p90RoundsToWipe}` : '';
          const regenTag = ds.avgRegenB > 0.05 ? ` (+${ds.avgRegenB.toFixed(1)}W REGEN)` : '';
          const rows = (ds.wipeByRound || []).map((r) => {
            const p = (r.cumProb * 100).toFixed(1);
            return `
              <div class="hm-bar-row">
                <div class="hm-bar-head"><span>WIPED BY ${esc(r.label.toUpperCase())}</span><strong style="color:${fColA}">${p}%</strong></div>
                <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${p}%;background:${fColA};"></div></div>
              </div>
            `;
          }).join('');
          consoleHtml += `
            <div class="hm-duel-summary">
              <div class="hm-duel-title">🎯☠️ ${ds.trials.toLocaleString()} ONE-WAY SHOOTING RUNS — ${esc(this.unitA.name.toUpperCase())} ONLY (NO RETURN FIRE)</div>
              <div class="hm-bar-row" style="margin-bottom:8px;">
                <div class="hm-bar-head">
                  <span>AVG TO ELIMINATE: <strong style="color:${fColA}">${avgVolleysTxt}</strong> (${medTxt}${p90Txt})</span>
                  <strong style="color:${fColB}">TOTAL DMG: ${(ds.avgTotalDmgToB || 0).toFixed(1)} W / ${ds.maxHpB || this.dispB.maxHp} W${regenTag}</strong>
                </div>
              </div>
              ${rows}
            </div>
          `;
        } else {
          const firstUnitLabel = ds.firstSide === 'B' ? this.unitB.name.toUpperCase() : this.unitA.name.toUpperCase();
          const duelKindLabel = ds.meleeOnly ? 'SIMULATED MELEE DUELS' : (ds.shootOnly ? 'SIMULATED SHOOT DUELS' : 'SIMULATED DUELS');
          consoleHtml += `
            <div class="hm-duel-summary">
              <div class="hm-duel-title">${ds.trials.toLocaleString()} ${duelKindLabel} (AVG ${ds.avgRounds.toFixed(1)} ROUNDS · FIRST: ${esc(firstUnitLabel)})</div>
              <div class="hm-bar-row">
                <div class="hm-bar-head"><span>${esc(this.unitA.name.toUpperCase())}</span><strong style="color:${fColA}">${(ds.winAProb * 100).toFixed(2)}%</strong></div>
                <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.winAProb * 100).toFixed(1)}%;background:${fColA};"></div></div>
              </div>
              <div class="hm-bar-row">
                <div class="hm-bar-head"><span>${esc(this.unitB.name.toUpperCase())}</span><strong style="color:${fColB}">${(ds.winBProb * 100).toFixed(2)}%</strong></div>
                <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.winBProb * 100).toFixed(1)}%;background:${fColB};"></div></div>
              </div>
              <div class="hm-bar-row">
                <div class="hm-bar-head"><span>DOUBLE KILL / DRAW</span><strong style="color:#cbd5e1">${(ds.drawProb * 100).toFixed(2)}%</strong></div>
                <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.drawProb * 100).toFixed(1)}%;background:#64748b;"></div></div>
              </div>
            </div>
          `;
        }
      }

      // Chronological Battle Dice Log + Persistent Session Roll History
      const resolvedCount = Math.max(this.revealedEventCount || 0, this.eventIndex + 1);
      const oldBattleLog = this.consoleEl.querySelector?.('[data-battle-log]');
      const logPosition = oldBattleLog?.scrollTop || 0;

      let historyBodyHtml = '';
      if (this.historyExpanded && this.historyTab === 'battle') {
        const battleLogEvents = this.timeline.events.slice(0, resolvedCount);
        if (!battleLogEvents.length) {
          historyBodyHtml = `<div style="font-size:12px;color:var(--dim);padding:6px 2px;">Dice roll history for this battle will log here step-by-step as weapons fire and clash.</div>`;
        } else {
          // Show newest resolved roll at the top for immediate visibility, with original index clickable!
          historyBodyHtml = `<div class="hm-log-list" data-battle-log>${battleLogEvents
            .map((eObj, idx) => ({ eObj, idx }))
            .reverse()
            .map(({ eObj, idx }) => this._renderCompactEventRow(eObj, idx, idx === this.eventIndex, true))
            .join('')}</div>`;
        }
      } else if (this.historyExpanded) {
        if (!this.history.length) {
          historyBodyHtml = `<div style="font-size:12px;color:var(--dim);padding:6px 2px;">No past battles recorded yet.</div>`;
        } else {
          historyBodyHtml = `<div class="hm-log-list">${this.history.map((h) => {
            const isOpen = this.expandedHistoryIds.has(h.id);
            const evCount = (h.timeline && h.timeline.events) ? h.timeline.events.length : 0;
            return `
              <div class="hm-past-card">
                <div class="hm-past-head">
                  <div class="hm-log-meta">
                    <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--dim);">${esc(h.timestamp)}</span>
                    <strong>${esc(h.unitA.name)} vs ${esc(h.unitB.name)}</strong>
                    <span class="hm-mod-pill">⚡ 1st: ${esc(h.firstName)}</span>
                    <span class="hm-log-outcome hit">${esc(h.outcomeText)}</span>
                  </div>
                  <div class="hm-past-actions">
                    <button type="button" class="btn btn-sm" data-toggle-hist="${h.id}">${isOpen ? 'Hide Dice' : `Show Dice (${evCount})`}</button>
                    <button type="button" class="btn btn-sm" data-replay-hist="${h.id}" title="Replay this exact historical roll in the Arena">↺ Replay</button>
                  </div>
                </div>
                ${isOpen ? `
                  <div class="hm-past-details">
                    ${(h.timeline.events || []).map((pe, pIdx) => this._renderCompactEventRow(pe, pIdx, false, false)).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}</div>`;
        }
      }

      consoleHtml += `
        <div class="hm-history-panel ${this.historyExpanded ? 'is-expanded' : 'is-collapsed'}">
          <div class="hm-history-head">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${this.historyTab === 'battle' && this.historyExpanded ? 'active' : ''}" data-hist-tab="battle">📜 Battle Dice Log (${resolvedCount}/${this.timeline.events.length})</button>
              <button type="button" class="tab-btn ${this.historyTab === 'sessions' && this.historyExpanded ? 'active' : ''}" data-hist-tab="sessions">🗂️ Past Battles (${this.history.length})</button>
            </div>
            <div class="hm-history-head-right">
              ${this.historyExpanded && this.historyTab === 'sessions' && this.history.length ? `<button type="button" class="btn btn-sm" data-clear-hist="1" style="color:var(--danger);">🗑 Clear History</button>` : `<span class="hm-history-hint">${this.historyExpanded ? 'Click any roll to inspect board state' : 'Click to expand step-by-step roll log'}</span>`}
              <button type="button" class="btn btn-sm hm-history-toggle-btn" data-toggle-history-panel="1" aria-expanded="${this.historyExpanded ? 'true' : 'false'}">${this.historyExpanded ? '▴ Hide Log' : '▾ Show Log'}</button>
            </div>
          </div>
          ${this.historyExpanded ? historyBodyHtml : ''}
        </div>
      `;

      this.consoleEl.innerHTML = consoleHtml;
      const battleLog = this.consoleEl.querySelector?.('[data-battle-log]');
      if (battleLog && logPosition) battleLog.scrollTop = logPosition;
    }

    renderFieldStatus() {
      if (!this.fieldEl) return;
      const phase = this.fieldEl.querySelector('[data-field-phase]');
      const weapon = this.fieldEl.querySelector('[data-field-weapon]');
      const effect = this.fieldEl.querySelector('[data-field-effect]');
      const event = this.timeline?.events[this.eventIndex];
      const side = event && !this.finished ? event.side : '';
      this.fieldEl.dataset.side = side;
      if (this.hudEl) this.hudEl.dataset.activeSide = side;
      if (this.finished && this.timeline) {
        const timeline = this.timeline;
        const victor = timeline.winner === 'A' ? this.unitA : (timeline.winner === 'B' ? this.unitB : null);
        phase.textContent = 'Result';
        weapon.textContent = timeline.clipStart ? 'End of segment' : this.mode === 'shoot-wipe'
          ? (timeline.eliminatedB ? 'Target eliminated' : `${timeline.remHpB} target wounds left`)
          : (['duel', 'shoot-duel', 'melee-duel'].includes(this.mode) ? (victor ? `${victor.name} wins` : 'Draw')
            : `${timeline.maxHpB - timeline.remHpB} damage dealt`);
        effect.textContent = timeline.clipStart ? '' : timeline.rounds > 1 ? `${timeline.rounds} ${this.mode === 'shoot-wipe' ? 'volleys' : 'rounds'}` : '';
      } else if (event) {
        phase.textContent = `R${event.round} · ${event.phase === 'fighting' ? 'Fight' : (event.phase === 'charge' ? 'Charge' : 'Shoot')}`;
        weapon.textContent = event.weaponName;
        effect.textContent = event.phase === 'shooting' && event.attacks > 0 ? RANGED_LABELS[this.getRangedStyle(event)] || '' : '';
      } else {
        phase.textContent = 'Ready';
        weapon.textContent = this.timeline?.events.length ? 'Battle configured' : 'No active attacks';
        effect.textContent = '';
      }
    }

    setBiome(biomeId) {
      if (!BIOMES[biomeId]) return;
      this.biome = biomeId;
      try { localStorage.setItem(BIOME_STORAGE_KEY, biomeId); } catch { /* ignore */ }
      this.drawArena(performance.now() / 1000);
    }
  }

  return {
    BattlefieldArena,
    BIOMES,
    buildFormationRows,
    planRangedShots,
    classifyRangedWeapon,
    classifyMeleeWeapon
  };
}));
