/* Replace the exposed weapon area of the stock arena sprites with modular gun art. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W40K_WEAPON_SPRITES = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Bounds are left, bore height, width, receiver height in the original PNG.
  // The cutout covers the baked-in barrel, leaving the grip and armor behind it.
  const MOUNTS = {
    'redemptor-dreadnought': [
      { stock: 'plasma', bounds: [0.16, 0.528, 0.39, 0.17], tip: [0.44, 0.54],
        cut: [[0.19,0.44],[0.27,0.439],[0.42,0.474],[0.458,0.52],[0.442,0.578],[0.355,0.622],[0.17,0.585]],
        choices: [[/macro plasma/i, 'plasma'], [/heavy onslaught/i, 'rotary']] },
      { stock: 'rotary', bounds: [0.743, 0.64, 0.21, 0.087], tip: [0.85,0.656],
        choices: [[/^onslaught gatling/i, 'rotary'], [/heavy flamer/i, 'flame']] },
      { stock: null, bounds: [0.43,0.102,0.197,0.115], choices: [[/icarus rocket pod/i, 'pod']] },
      { stock: null, bounds: [0.508,0.478,0.14,0.074], choices: [[/fragstorm grenade/i, 'rocket'], [/storm bolter/i, 'bolt']] }
    ],
    'broadside-battlesuit': [
      { stock: 'rail', bounds: [0.46,0.548,0.51,0.16], tip: [0.965,0.565], trim: '#dd965b',
        cut: [[0.465,0.469],[0.958,0.481],[0.982,0.62],[0.848,0.658],[0.46,0.584]],
        choices: [[/heavy rail rifle/i,'rail'], [/high.yield missile/i,'pod']] },
      { stock: null, bounds: [0.36,0.30,0.19,0.085], trim: '#dd965b',
        choices: [[/twin smart missile/i,'pod'], [/twin plasma rifle/i,'plasma']] },
      { stock: null, bounds: [0.53,0.22,0.21,0.072], trim: '#dd965b',
        choices: [[/seeker missile/i,'rocket']] }
    ],
    'riptide-battlesuit': [
      { stock: 'plasma', bounds: [0.43,0.65,0.37,0.16], tip: [0.71,0.67], trim: '#d49362',
        cut: [[0.48,0.563],[0.685,0.563],[0.747,0.618],[0.74,0.727],[0.662,0.742],[0.478,0.696]],
        choices: [[/ion accelerator/i,'plasma'], [/heavy burst cannon/i,'rotary']] }
    ],
    eradicator: [
      { stock: 'melta', bounds: [0.585,0.464,0.406,0.146], tip: [0.956,0.47],
        cut: [[0.69,0.372],[0.815,0.368],[0.825,0.407],[0.96,0.408],[0.97,0.514],[0.825,0.53],[0.79,0.557],[0.72,0.546]],
        choices: [[/^melta rifle/i,'melta'], [/multi.melta/i,'twin-melta']] }
    ],
    'rubric-marine': [
      { stock: 'flame', bounds: [0.47,0.448,0.48,0.127], tip: [0.8,0.45], trim: '#b99453',
        cut: [[0.45,0.391],[0.765,0.393],[0.968,0.385],[0.968,0.50],[0.742,0.51],[0.618,0.56],[0.453,0.482]],
        choices: [[/^warpflamer/i,'flame'], [/soulreaper/i,'rotary'], [/inferno boltgun/i,'bolt']] }
    ],
    wraithguard: [
      { stock: 'lance', bounds: [0.52,0.499,0.467,0.155], tip: [0.955,0.545], trim: '#cdbe96',
        cut: [[0.54,0.422],[0.69,0.422],[0.74,0.467],[0.97,0.467],[0.982,0.57],[0.75,0.58],[0.65,0.54],[0.54,0.506]],
        choices: [[/wraithcannon/i,'lance'], [/d.scythe/i,'warp']] }
    ],
    'ork-boyz': [
      { stock: 'bolt', bounds: [0.716,0.499,0.281,0.18], tip: [0.967,0.548], trim: '#ae744f',
        cut: [[0.737,0.321],[0.925,0.377],[0.973,0.474],[0.98,0.597],[0.854,0.61],[0.857,0.713],[0.761,0.723],[0.749,0.56],[0.786,0.526]],
        choices: [[/(?:big|kustom) shoota/i,'heavy-bolt'], [/rokkit/i,'rocket'], [/burna|skorcha/i,'flame'], [/shoota/i,'bolt']] },
      { stock: null, bounds: [0.65,0.66,0.16,0.075], trim: '#ae744f', choices: [[/^slugga/i,'bolt']] }
    ],
    'ork-nob': [
      { stock: 'bolt', bounds: [0.726,0.505,0.268,0.166], tip: [0.966,0.548], trim: '#ae744f',
        cut: [[0.73,0.39],[0.969,0.426],[0.988,0.58],[0.85,0.62],[0.855,0.72],[0.775,0.729],[0.75,0.54]],
        choices: [[/rokkit/i,'rocket'], [/skorcha/i,'flame'], [/slugga|shoota/i,'bolt']] }
    ],
    terminator: [
      { stock: 'bolt', bounds: [0.704,0.277,0.282,0.169], tip: [0.965,0.26],
        cut: [[0.729,0.175],[0.979,0.148],[0.983,0.412],[0.749,0.414]],
        choices: [[/storm bolter/i,'bolt'], [/assault cannon/i,'rotary'], [/heavy flamer/i,'flame']] },
      { stock: null, bounds: [0.63,0.135,0.27,0.15], choices: [[/cyclone missile/i,'pod']] }
    ],
    'sm-sternguard': [
      { stock: 'bolt', bounds: [0.575,0.394,0.413,0.156], tip: [0.953,0.427],
        cut: [[0.59,0.317],[0.865,0.323],[0.965,0.375],[0.978,0.472],[0.789,0.483],[0.721,0.446],[0.59,0.417]],
        choices: [[/artificer firearm|sternguard bolt/i,'bolt'], [/heavy bolter/i,'heavy-bolt'], [/pyrecannon|heavy flamer/i,'flame']] }
    ],
    'am-kasrkin': [
      { stock: 'las', bounds: [0.54,0.45,0.44,0.158], tip: [0.956,0.491], trim: '#84916a',
        cut: [[0.56,0.363],[0.69,0.368],[0.961,0.454],[0.981,0.519],[0.918,0.542],[0.715,0.505],[0.67,0.462],[0.545,0.443]],
        choices: [[/volley gun/i,'rail'], [/marksman rifle/i,'sniper'], [/plasma gun/i,'plasma'], [/meltagun/i,'melta'], [/flamer/i,'flame'], [/grenade launcher/i,'rocket'], [/hot.shot lasgun/i,'las']] }
    ],
    'plague-marine': [
      { stock: 'bolt', bounds: [0.565,0.526,0.391,0.151], tip: [0.836,0.534], trim: '#a28a5a',
        cut: [[0.59,0.428],[0.814,0.456],[0.852,0.491],[0.99,0.596],[0.967,0.639],[0.832,0.622],[0.73,0.627],[0.593,0.587]],
        choices: [[/bolt pistol/i,'bolt-pistol'], [/plasma pistol/i,'plasma-pistol'], [/boltgun/i,'bolt'], [/blight launcher/i,'rocket'], [/plague spewer|plague belcher/i,'acid'], [/plasma gun/i,'plasma'], [/meltagun/i,'melta']] }
    ],
    'csm-helbrute': [
      { stock: 'twin-melta', bounds: [0.755,0.442,0.23,0.15], tip: [0.96,0.444], trim: '#a98956',
        cut: [[0.787,0.369],[0.976,0.365],[0.981,0.521],[0.81,0.533]],
        choices: [[/multi.melta/i,'twin-melta'], [/plasma cannon/i,'plasma'], [/twin lascannon/i,'rail'], [/twin.*heavy bolter/i,'heavy-bolt'], [/twin autocannon/i,'rotary'], [/missile launcher/i,'pod']] }
    ],
    hellblaster: [
      { stock: 'plasma', tip: [0.952,0.419], choices: [[/plasma incinerator/i,'plasma']] }
    ],
    intercessor: [
      { stock: 'bolt', tip: [0.959,0.407], choices: [[/bolt rifle/i,'bolt']] }
    ]
  };

  function getUnprofiledMountedWargear(unit) {
    const mounts = Object.hasOwn(MOUNTS, unit.modelKey) ? MOUNTS[unit.modelKey] : null;
    if (!mounts || !Array.isArray(unit.unprofiledWargear)) return [];
    return unit.unprofiledWargear.filter((item) => item.count > 0 &&
      mounts.some((mount) => mount.choices.some(([pattern]) => pattern.test(item.name))));
  }

  function mountedWidth(mount, style) {
    return mount.bounds[2] * (style.endsWith('-pistol') ? 0.62 : 1);
  }

  function planWeaponMounts(unit, startModels, aliveModels, allocate) {
    const mounts = Object.hasOwn(MOUNTS, unit.modelKey) ? MOUNTS[unit.modelKey] : null;
    if (!mounts) return null;
    const models = Array.from({ length: aliveModels }, () => []);
    const weapons = (unit.weapons || []).filter((weapon) =>
      weapon.phase === 'shooting' && weapon.active && weapon.count > 0 &&
      !weapon.isLeaderWeapon && !weapon.isFiringDeckWeapon
    );
    const allocations = allocate(weapons, unit.models, startModels, aliveModels, 0);
    const unprofiled = getUnprofiledMountedWargear(unit);
    for (const mount of mounts) {
      const entries = allocations.flatMap(({ weapon, count }) => {
        const choice = mount.choices.find(([pattern]) => pattern.test(weapon.name));
        return choice ? [{ weapon, count, style: choice[1] }] : [];
      });
      let openMounts = aliveModels - entries.reduce((sum, entry) => sum + entry.count, 0);
      for (const item of unprofiled) {
        if (openMounts <= 0) break;
        const choice = mount.choices.find(([pattern]) => pattern.test(item.name));
        if (choice) {
          const count = Math.min(openMounts, item.count);
          entries.push({ weapon: item, count, style: choice[1] });
          openMounts -= count;
        }
      }
      // Keep specialists on their own models when their weapons replace some of the rifles.
      // In a sandbox loadout with two main guns on one mount, prefer the stock profile.
      entries.sort((a, b) => aliveModels === 1 && mount.stock
        ? Number(b.style === mount.stock) - Number(a.style === mount.stock)
        : Number(a.style === mount.stock) - Number(b.style === mount.stock));
      let index = 0;
      for (const { weapon, count, style } of entries) {
        const x = mount.bounds ? mount.bounds[0] + mountedWidth(mount, style) * 0.955 : 0.95;
        const y = mount.bounds ? mount.bounds[1] : 0.44;
        const muzzle = style === mount.stock && mount.tip ? mount.tip : [x, y];
        for (let i = 0; i < count && index < models.length; i++, index++) {
          models[models.length - 1 - index].push({ mount, style, weaponId: weapon.id, name: weapon.name, muzzle });
        }
      }
    }
    return models;
  }

  function paintGun(ctx, mountStyle, trim) {
    const style = mountStyle.replace(/-pistol$/, '');
    const palette = {
      bolt: ['#dbb17b', '#615343'], 'heavy-bolt': ['#e4c99d', '#68584c'],
      plasma: ['#8beaff', '#1581ae'], rail: ['#b1eafc', '#527999'], sniper: ['#e4ebb5', '#8a9760'],
      las: ['#ffaba0', '#9a473e'], lance: ['#faf0c3', '#ad9454'], warp: ['#c7ffff', '#428fa1'],
      melta: ['#ffce9a', '#b26742'], 'twin-melta': ['#ffd3a0', '#ba7546'],
      flame: ['#ffba7d', '#b97547'], acid: ['#ddeb8e', '#849038'], rotary: ['#f0d9b0', '#8a735f'],
      rocket: ['#f3c19e', '#935345'], pod: ['#f0cc84', '#7b4f38']
    };
    const [light, shade] = palette[style];
    const steel = ctx.createLinearGradient(0, -19, 0, 21);
    steel.addColorStop(0, '#777e85');
    steel.addColorStop(0.45, '#384149');
    steel.addColorStop(1, '#22262b');
    const polygon = (points, fill) => {
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#131415';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    const barrel = (y, h, start = 41, end = 96) => {
      polygon([[start,y-h/2],[end-5,y-h/2],[end,y-h/3],[end,y+h/3],[end-5,y+h/2],[start,y+h/2]], steel);
      ctx.fillStyle = shade;
      ctx.fillRect(end-12, y-h/2+1, 9, h-2);
      ctx.fillStyle = light;
      ctx.fillRect(start+2, y-h/2+1, Math.max(0,end-start-14), 1.5);
      ctx.fillStyle = '#11151b';
      ctx.fillRect(end-3, y-h/3, 2.5, h*0.67);
    };
    const feed = (x,y,w,h) => {
      polygon([[x,y],[x+w,y],[x+w-3,y+h],[x+3,y+h]], steel);
      ctx.fillStyle = trim;
      ctx.fillRect(x+4,y+2,w-8,2);
    };

    if (style === 'pod') {
      polygon([[4,-16],[81,-21],[99,-15],[99,15],[81,21],[4,16]], steel);
      polygon([[77,-16],[98,-12],[98,12],[77,16]], shade);
      for (const y of [-7,0,7]) {
        for (const x of [82,91]) {
          ctx.fillStyle = '#171613';
          ctx.fillRect(x-2.5,y-2.5,5,5);
          ctx.fillStyle = light;
          ctx.fillRect(x-1.5,y-1.5,3,3);
        }
      }
      ctx.fillStyle = trim;
      ctx.fillRect(16,-13,47,2);
      return;
    }

    if (style === 'rotary') {
      for (const y of [-11,0,11]) barrel(y, 9, 37);
      polygon([[77,-15],[84,-15],[86,-12],[86,12],[84,15],[77,15]], steel);
      feed(17,7,29,14);
    } else if (style === 'twin-melta') {
      barrel(-7,13,35);
      barrel(7,13,35);
    } else if (style === 'warp') {
      polygon([[33,-11],[46,-19],[64,-17],[82,-9],[98,-6],[96,-2],[76,-2],[57,-7],[44,-2],[42,4]], '#cabd9c');
      polygon([[33,10],[46,18],[64,16],[82,8],[98,5],[96,1],[76,1],[58,7],[44,4],[42,-3]], '#a1957c');
      ctx.fillStyle = shade;
      ctx.fillRect(42,-3,34,6);
      ctx.fillStyle = light;
      ctx.fillRect(49,-2,36,2.6);
      ctx.fillRect(89,-5,8,1.4);
      ctx.fillRect(89,3,8,1.4);
    } else if (style === 'plasma') {
      barrel(0,18,32);
      polygon([[37,-15],[82,-15],[88,-9],[88,9],[82,15],[37,15]], shade);
      ctx.fillStyle = light;
      for (let rib = 43; rib < 84; rib += 6) ctx.fillRect(rib,-12,3,15);
    } else if (style === 'rocket') {
      barrel(0,25,32);
      polygon([[78,-14],[93,-14],[98,-8],[98,8],[93,14],[78,14]], shade);
      ctx.fillStyle = '#1a1715';
      ctx.fillRect(93,-7,4,14);
    } else if (style === 'flame' || style === 'acid') {
      barrel(2,16,37);
      feed(29,6,30,14);
      ctx.fillStyle = light;
      ctx.fillRect(86,2,8,2);
      ctx.fillStyle = shade;
      ctx.fillRect(62,7,24,4);
    } else if (style === 'rail' || style === 'sniper' || style === 'las' || style === 'lance') {
      barrel(0,style === 'rail' ? 13 : 10,35);
      if (style === 'rail' || style === 'lance') barrel(-7,6,43);
      ctx.fillStyle = light;
      ctx.fillRect(49,-2,31,2);
    } else {
      barrel(0,style === 'heavy-bolt' ? 18 : 11,40);
      feed(22,6,style === 'heavy-bolt' ? 29 : 20,14);
    }
    polygon([[1,-10],[11,-15],[42,-15],[48,-9],[45,11],[10,13],[1,7]], style === 'warp' ? '#b3a585' : steel);
    ctx.fillStyle = trim;
    ctx.fillRect(11,-11,29,2);
    ctx.fillStyle = light;
    ctx.fillRect(13,-5,6,2.5);
    polygon([[21,3],[26,-1],[37,0],[39,4],[35,7],[24,7]], '#252b2e');
  }

  const variants = new WeakMap();
  function getArmedSprite(base, weapons) {
    if (!base || !weapons?.length || !base.src?.includes('/assets/sprites/')) return base;
    const changes = weapons.filter(({ mount, style }) => mount.stock !== style && mount.bounds);
    if (!changes.length) return base;
    let cache = variants.get(base);
    if (!cache) variants.set(base, cache = new Map());
    const key = changes.map(({ mount, style }) => mount.bounds.join(',') + style).join('|');
    if (cache.has(key)) return cache.get(key);

    const canvas = document.createElement('canvas');
    const W = canvas.width = base.naturalWidth;
    const H = canvas.height = base.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !W || !H) return base;
    ctx.drawImage(base, 0, 0);
    for (const { mount, style } of changes) {
      if (mount.cut) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        for (const [x, y] of mount.cut) ctx.lineTo(x*W, y*H);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const [x, y, , h] = mount.bounds;
      ctx.save();
      ctx.translate(x*W, y*H);
      ctx.scale(mountedWidth(mount, style)*W/100, h*H/42);
      paintGun(ctx, style, mount.trim || '#a48b60');
      ctx.restore();
    }
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(key, canvas);
    return canvas;
  }

  return { planWeaponMounts, getArmedSprite, getUnprofiledMountedWargear };
}));
