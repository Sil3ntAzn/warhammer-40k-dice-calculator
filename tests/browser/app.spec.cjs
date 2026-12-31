const { test, expect } = require('@playwright/test');

const rosterBundle = {
  format: 'w40k-11th-armies-bundle',
  version: 2,
  armies: [
    { name: 'North Watch', faction: 'Space Marines', entries: [{ unitId: 'sm-intercessor-squad', models: 5 }] },
    { name: 'Red Mob', faction: 'Orks', entries: [{ unitId: 'ork-boyz', models: 10 }] }
  ]
};

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => { throw error; });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test('cancels obsolete simulations and reuses odds for a live roll', async ({ page }) => {
    await page.addInitScript(() => {
      window.arenaWorkerLog = [];
      const BrowserWorker = window.Worker;
      window.Worker = class extends BrowserWorker {
        constructor(url, options) {
          super(url, options);
          this.arenaWorker = String(url).includes('simulation-worker.js');
          if (this.arenaWorker) this.addEventListener('message', (event) => {
            if (event.data.volley) window.arenaWorkerLog.push('result:' + event.data.volley.mode);
          });
        }
        postMessage(data) {
          if (this.arenaWorker) window.arenaWorkerLog.push('start:' + data.volley.mode);
          super.postMessage(data);
        }
        terminate() {
          if (this.arenaWorker) window.arenaWorkerLog.push('terminate');
          super.terminate();
        }
      };
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const odds = page.locator('#targetOddsResult');
    await expect(odds).toContainText('simulated trials');
    const quickSetup = page.getByRole('region', { name: 'Quick matchup' });
    await expect(quickSetup.getByLabel('Unit A')).toBeVisible();
    await expect(quickSetup.getByLabel('Unit B')).toBeVisible();
    const tools = page.locator('#commandTools');
    await tools.locator('summary').press('Space');
    await expect(tools.getByRole('button', { name: 'Cycle Theme' })).toBeVisible();
    await tools.locator('summary').press('Escape');
    await expect(tools).toHaveJSProperty('open', false);
    const matchupOptions = quickSetup.locator('#mobileArenaOptions');
    await matchupOptions.locator('summary').click();
    await expect(matchupOptions.getByRole('button', { name: /Swap/ })).toBeVisible();
    await matchupOptions.locator('summary').click();
    expect(await page.locator('#arenaCanvas').evaluate((canvas) => canvas.getBoundingClientRect().top)).toBeLessThan(500);
    const advanced = page.locator('#arenaAdvancedAnalysis');
    await expect(advanced).toHaveJSProperty('open', false);
    await advanced.locator('summary').click();
    await expect(page.locator('#analyticsDeckTabs')).toBeVisible();
    await advanced.locator('summary').click();

    await page.evaluate(() => {
      window.arenaWorkerLog.length = 0;
      const modes = document.getElementById('mobileArenaMode');
      for (const mode of ['fighting', 'shooting']) {
        modes.value = mode;
        modes.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await expect(odds).toContainText('simulated trials');
    expect(await page.evaluate(() => window.arenaWorkerLog)).toEqual([
      'start:fighting', 'terminate', 'start:shooting', 'result:shooting', 'terminate'
    ]);
    await expect(page.locator('#targetOddsContext')).toContainText('one shooting volley');
    await page.getByLabel('Amount').fill('999');
    await expect(odds).toContainText('0%');
    await page.getByLabel('Amount').fill('0');
    await expect(odds).toContainText('100%');
    await page.getByLabel('Goal').selectOption('remaining');
    await expect(odds).toContainText('includes a wipe');
    await quickSetup.getByRole('button', { name: /Watch Battle/ }).click();
    expect(await page.evaluate(() => window.arenaWorkerLog.filter((entry) => entry.startsWith('start:')))).toHaveLength(2);
    await page.locator('#quickCompare > summary').click();
    await page.getByRole('button', { name: 'Pin Unit A' }).click();
    const comparison = page.locator('#quickCompareResult table');
    await expect(comparison).toBeVisible();
    for (const row of await comparison.locator('tbody tr').all()) {
      const values = await row.getByRole('cell').allTextContents();
      expect(values[0]).toBe(values[1]);
    }
    expect(await page.evaluate(() => window.arenaWorkerLog.filter((entry) => entry.startsWith('start:')))).toHaveLength(2);
    await page.locator('#attackerPanel [data-atk-toggle="withinHalfRange"]').click();
    await expect(page.locator('#quickCompareStatus')).toContainText('Both columns use the same build');
    expect(await page.evaluate(() => window.arenaWorkerLog.filter((entry) => entry.startsWith('start:')))).toHaveLength(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });

  test('opens a shared Scoreboard link offline and still rolls dice', async ({ page, context }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.goto('/?v=scoreboard', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#scoreboardWorkspace')).toBeVisible();
    await page.locator('[data-sb-subview="roller"]').click();
    await page.locator('[data-fr-field="attacks"]').fill('2');
    await page.locator('[data-fr-field="damage"]').selectOption('D3');
    await page.locator('[data-fr-toggle="torrent"]').click();
    await page.evaluate(() => {
      const rolls = [0.99, 0.99, 0, 0, 0.4, 0.99];
      Math.random = () => rolls.shift() ?? 0.99;
    });
    await page.locator('#btnFrRollAll').click();
    await page.locator('[data-fr-rr-step="save"]').first().click();
    await expect(page.getByText(/1 Unsaved → 2 Damage/)).toBeVisible();
    await page.goto('/?v=arena&m=shooting', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    await expect(page.locator('#arenaPresets')).toHaveJSProperty('open', false);
    await expect(page.getByRole('combobox', { name: 'Battlefield biome' })).toBeVisible();
    await page.locator('#selArenaBiome').selectOption('ice');
    await page.waitForFunction(() => performance.getEntriesByType('resource').some((entry) =>
      entry.name.endsWith('/assets/battlefields/ice.webp') && entry.decodedBodySize > 0
    ));
  });
});

test('shows and fires the Hellblaster plasma profile, with misses passing above the target', async ({ page }) => {
  await page.goto('/?v=arena&a=sm-hellblasters&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  const targetWounds = page.getByRole('meter', { name: 'Unit B wounds' });
  const maxTargetWounds = await targetWounds.getAttribute('aria-valuemax');
  await page.evaluate(() => {
    Math.random = () => 0;
    const arena = window.W40K_ARENA.BattlefieldArena.prototype;
    const trigger = arena.triggerAttackVFX;
    arena.triggerAttackVFX = function (event) {
      trigger.call(this, event);
      if (event.rawWeaponName.includes('Plasma Incinerator')) {
        const shots = this.projectiles;
        const targetTop = Math.min(...this.getAliveSlots('B').map((slot) => slot.ny));
        window.plasmaVolley = {
          attacks: event.attacks,
          styles: [...new Set(shots.map((shot) => shot.style))],
          hit: shots.some((shot) => shot.hit),
          aboveTarget: shots.every((shot) => shot.endY < targetTop),
          shots: shots.length,
          firing: [...this.modelMarks.A.values()].filter((mark) => mark.kind === 'firing').length
        };
      }
    };
  });
  await page.locator('#btnRollDice').click();
  await expect(page.locator('[data-field-weapon]')).toContainText('Plasma Incinerator');
  await expect(page.locator('[data-field-effect]')).toHaveText('Plasma bolts');
  const volley = await page.evaluate(() => window.plasmaVolley);
  expect(volley.attacks).toBeGreaterThan(0);
  expect(volley).toMatchObject({
    styles: ['plasma'], hit: false, aboveTarget: true, shots: Math.min(volley.attacks, 12)
  });
  expect(volley.firing).toBeGreaterThan(0);
  await page.locator('#btnArenaSkip').click();
  await expect(page.locator('[data-field-phase]')).toHaveText('Result');
  await expect(page.locator('[data-field-weapon]')).toHaveText('0 damage dealt');
  await expect(targetWounds).toHaveAttribute('aria-valuenow', maxTargetWounds);
});

test('compares a pinned Broadside rail rifle against the current missile loadout', async ({ page }) => {
  await page.goto('/?a=tau-broadside&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  await page.locator('#quickCompare > summary').click();
  await page.getByRole('button', { name: 'Pin Unit A' }).click();
  const compare = page.locator('#quickCompareResult');
  await expect(compare).toContainText(/Heavy rail rifle/i);
  const attacker = page.locator('#attackerPanel');
  await attacker.locator('[data-arena-wg-toggle]').click();
  const gear = attacker.locator('[data-arena-wg-select]').filter({ has: page.locator('option', { hasText: /High-yield missile pods/i }) });
  const choice = gear.locator('option', { hasText: /High-yield missile pods/i });
  await gear.selectOption(await choice.getAttribute('value'));
  await expect(attacker.getByRole('checkbox', { name: /Toggle High-yield missile pods/i })).toBeChecked();
  await page.getByLabel('Goal').selectOption('slain');
  await page.getByLabel('Amount').fill('2');
  const goal = compare.getByRole('row', { name: /At least 2 models slain/ });
  await expect(goal.getByRole('cell')).toHaveCount(2);
  const [pinned, current] = (await goal.getByRole('cell').allTextContents()).map(parseFloat);
  expect(current).toBeGreaterThan(pinned);
  await expect(compare.getByRole('row', { name: 'Survives', exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Clear pin' }).click();
  await expect(compare.getByRole('table')).toHaveCount(0);
});

test('opens the same replay on a small phone from a link, browser history, or file', async ({ page, browser, baseURL }) => {
  await page.goto('/?a=sm-hellblasters&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.locator('#btnRollDice').click();
  await page.locator('#btnArenaSkip').click();
  const wounds = await page.getByRole('meter', { name: 'Unit B wounds' }).getAttribute('aria-valuenow');
  const originalDice = await page.locator('#arenaDiceConsole .hm-rows').innerHTML();
  await page.locator('#arenaPresets > summary').click();
  await page.getByRole('button', { name: 'Share replay' }).click();
  const link = page.getByRole('textbox', { name: 'Replay link' });
  await expect(link).toBeVisible();
  const target = new URL(baseURL);
  target.hash = new URL(await link.inputValue()).hash;
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download replay' }).click();
  const file = await (await downloaded).path();

  const viewer = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await viewer.addInitScript(() => {
    navigator.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  });
  try {
    await viewer.goto(target.href, { waitUntil: 'domcontentloaded' });
    await expect(viewer.locator('#arenaReplayBanner')).toContainText('11th Edition');
    await expect(viewer.locator('#arenaReplayBanner')).toContainText('7.4.1');
    await expect(viewer.locator('#arenaTitle')).toBeFocused();
    await expect(viewer.locator('#targetOddsContext')).toContainText('Live matchup');
    await viewer.locator('#btnArenaSkip').click();
    await expect(viewer.getByRole('meter', { name: 'Unit B wounds' })).toHaveAttribute('aria-valuenow', wounds);
    expect(await viewer.locator('#arenaDiceConsole .hm-rows').innerHTML()).toEqual(originalDice);
    await viewer.locator('#btnArenaPlay').click();
    await expect(viewer.locator('[data-field-weapon]')).toContainText('Plasma Incinerator');
    await viewer.getByRole('button', { name: 'Back to matchup' }).click();
    await expect(viewer.locator('#arenaReplayBanner')).toBeHidden();
    expect(new URL(viewer.url()).hash).toBe('');

    await viewer.goto('/?a=tau-broadside&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
    await viewer.evaluate((hash) => { location.hash = hash; }, target.hash);
    await expect(viewer.locator('#arenaReplayMatchup')).toContainText('Hellblaster Squad');
    await viewer.getByRole('link', { name: 'Target Odds' }).tap();
    await expect(viewer.locator('#targetOddsTitle')).toBeFocused();
    expect(new URL(viewer.url()).hash).toBe(target.hash);
    await viewer.goBack();
    await expect(viewer.locator('#arenaReplayBanner')).toBeHidden();
    await expect(viewer.locator('#mobileArenaAttacker')).toHaveValue('tau-broadside');
    await viewer.goForward();
    await expect(viewer.locator('#arenaReplayBanner')).toBeVisible();
    await viewer.locator('#arenaPresets > summary').tap();
    await viewer.getByRole('button', { name: 'Share replay' }).tap();
    const mobileLink = viewer.getByRole('textbox', { name: 'Replay link' });
    await expect(mobileLink).toBeVisible();
    const copyButton = viewer.getByRole('button', { name: 'Copy link' });
    expect((await copyButton.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await copyButton.tap();
    await expect(mobileLink).toBeFocused();
    expect(await mobileLink.evaluate((input) => input.selectionEnd - input.selectionStart)).toBe((await mobileLink.inputValue()).length);
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await viewer.getByRole('button', { name: 'Close', exact: true }).tap();

    const replayInput = viewer.locator('#inpArenaReplayFile');
    await replayInput.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"format":') });
    await expect(viewer.locator('#toast')).toContainText('Invalid or unsupported Arena replay');
    await expect(viewer.locator('#arenaReplayBanner')).toBeVisible();
    await replayInput.setInputFiles(file);
    await expect(viewer).toHaveURL(/m=shooting$/);
    await expect(viewer.locator('#arenaReplayBanner')).toBeVisible();
    await viewer.locator('#btnArenaSkip').click();
    await expect(viewer.getByRole('meter', { name: 'Unit B wounds' })).toHaveAttribute('aria-valuenow', wounds);
    await viewer.goto('/?a=ael-wraithguard&b=ork-boyz&m=shooting' + target.hash, { waitUntil: 'domcontentloaded' });
    await expect(viewer.locator('#arenaReplayBanner')).toBeVisible();
    await viewer.getByRole('button', { name: 'Back to matchup' }).tap();
    await expect(viewer.locator('#mobileArenaAttacker')).toHaveValue('ael-wraithguard');
  } finally {
    await viewer.close();
  }
});

test('redraws Wraithguard weapons on a wargear swap and fires from the fitted muzzles', async ({ page }) => {
  await page.goto('/?a=ael-wraithguard&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  await page.evaluate(() => {
    const sprites = window.W40K_WEAPON_SPRITES;
    const draw = sprites.getArmedSprite;
    sprites.getArmedSprite = (base, kit) => {
      const rendered = draw(base, kit);
      if (base.src.includes('ael-wraithguard.png')) {
        window.weaponArt = { style: kit[0]?.style, replaced: rendered instanceof HTMLCanvasElement };
      }
      return rendered;
    };
    const arena = window.W40K_ARENA.BattlefieldArena.prototype;
    const trigger = arena.triggerAttackVFX;
    arena.triggerAttackVFX = function (event) {
      trigger.call(this, event);
      if (event.weaponId === 'ael-d-scythe') {
        const muzzles = this.lastSlotsA.flatMap((slot) => slot.muzzles || [])
          .filter((muzzle) => muzzle.weaponId === event.weaponId);
        window.swappedVolley = this.projectiles.map(({ startX, startY }) =>
          muzzles.some(({ x, y }) => startX === x && startY === y));
        window.firstVolleyTargetAlive = this.lastSlotsB.filter((slot) => slot.alive).length;
      }
    };
  });
  await expect.poll(() => page.evaluate(() => window.weaponArt)).toEqual({ style: 'lance', replaced: false });
  await page.locator('[data-arena-wg-toggle="attacker"]').click();
  const gear = page.locator('[data-arena-wg-select][data-arena-wg-side="attacker"]');
  await expect(gear.locator('option[value="0"]')).toContainText(/D-scythe/i);
  await gear.selectOption('0');
  await expect.poll(() => page.evaluate(() => window.weaponArt)).toEqual({ style: 'warp', replaced: true });
  await page.locator('#btnRollDice').click();
  await expect(page.locator('[data-field-weapon]')).toContainText('D-Scythe');
  await expect(page.locator('[data-field-effect]')).toHaveText('Warp-energy torrent');
  const shots = await page.evaluate(() => window.swappedVolley);
  expect(shots.length).toBeGreaterThan(0);
  expect(shots.every(Boolean)).toBe(true);
  await page.locator('#btnArenaSkip').click();
  await page.locator('#arenaPresets summary').click();
  await page.locator('#btnArenaReplay').click();
  expect(await page.evaluate(() => window.firstVolleyTargetAlive)).toBe(10);
  expect(await page.evaluate(() => window.swappedVolley.every(Boolean))).toBe(true);

  await gear.selectOption('default');
  await expect.poll(() => page.evaluate(() => window.weaponArt)).toEqual({ style: 'lance', replaced: false });
});

test('retains wargear across a resize, side swap, saved matchup, and copied share link', async ({ page, context }) => {
  await page.goto('/?a=ork-boyz&b=ael-wraithguard&m=shoot-duel&fs=B&mb=10', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  const defender = page.locator('#defenderPanel');
  await defender.locator('[data-arena-wg-toggle]').click();
  const gearB = defender.locator('[data-arena-wg-select]');
  await gearB.selectOption('0');
  await page.locator('#btnRollDice').click();
  await expect(page.locator('[data-field-weapon]')).toHaveText('10× D-Scythe');
  await defender.locator('#btnDefModInc').click();
  await expect(gearB).toHaveValue('0');
  await page.locator('#btnRollDice').click();
  await expect(page.locator('[data-field-weapon]')).toHaveText('11× D-Scythe');

  const bookmark = await page.evaluate(() => window.W40K_APP_SHARE.captureCurrentMatchupSnapshot('Fitted loadout'));
  await page.locator('#btnSwapUnits').click();
  const attacker = page.locator('#attackerPanel');
  await expect(attacker.getByRole('checkbox', { name: 'Toggle D-Scythe' })).toBeChecked();
  await attacker.locator('[data-arena-wg-toggle]').click();
  await expect(attacker.locator('[data-arena-wg-select]')).toHaveValue('0');
  await page.evaluate((id) => window.W40K_APP_SHARE.applySavedMatchupBookmark(id), bookmark.id);
  await expect(gearB).toHaveValue('0');
  await expect(defender.getByRole('checkbox', { name: 'Toggle D-Scythe' })).toBeChecked();

  await page.locator('#btnShareApp').click();
  const shared = new URL(await page.locator('#inpQrShareUrl').inputValue());
  const recipient = await context.newPage();
  await recipient.goto('/' + shared.search, { waitUntil: 'domcontentloaded' });
  await expect(recipient.locator('[data-field-weapon]')).toHaveText('11× D-Scythe');
  await recipient.locator('#defenderPanel [data-arena-wg-toggle]').click();
  await expect(recipient.locator('#defenderPanel [data-arena-wg-select]')).toHaveValue('0');
  await recipient.close();
  await page.keyboard.press('Escape');

  await page.evaluate((saved) => {
    const share = window.W40K_APP_SHARE;
    const { defenderLoadout, ...legacy } = saved;
    legacy.id = 'legacy-loadout';
    legacy.defenderModels = 5;
    legacy.defenderWeapons = defenderLoadout.weapons.map((weapon) => ({
      ...weapon, count: weapon.id === 'ael-d-scythe' ? 5 : weapon.count
    }));
    share.getSavedMatchups().push(legacy);
    share.applySavedMatchupBookmark(legacy.id);
  }, bookmark);
  await expect(defender.getByRole('checkbox', { name: 'Toggle D-Scythe' })).toBeChecked();
});

test('uses the Arena volley for roll history and keeps goal amounts when switching metrics', async ({ page }) => {
  await page.goto('/?v=arena&m=shooting&deck=chart', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  await page.evaluate(() => {
    const engine = window.W40K_ENGINE;
    const originalTimeline = engine.rollLiveTimeline;
    const originalRoll = engine.rollLiveCombat;
    engine.rollLiveTimeline = (...args) => {
      const timeline = originalTimeline(...args);
      window.observedArenaDamage = timeline.maxHpB - timeline.remHpB;
      window.observedArenaSlain = timeline.startModelsB - timeline.remModelsB;
      return timeline;
    };
    engine.rollLiveCombat = (...args) => ({ ...originalRoll(...args), totalDmg: 999 });
  });
  await page.locator('#btnRollDice').click();
  const actual = await page.evaluate(() => `${window.observedArenaSlain} Slain · ${window.observedArenaDamage} Wounds`);
  await expect(page.locator('#liveDiceTray .luck-banner')).toContainText(actual);

  const amount = page.getByLabel('Amount');
  await amount.fill('11');
  await page.getByLabel('Goal').selectOption('slain');
  await amount.fill('4');
  await page.getByLabel('Goal').selectOption('damage');
  await expect(amount).toHaveValue('11');
  await page.getByLabel('Goal').selectOption('slain');
  await expect(amount).toHaveValue('4');
});

test('uses keyboard tabs, imports rosters, and restores a complete Game Day backup', async ({ page, browser, baseURL }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#navBtnArena').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#navBtnArmy')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#btnBfImportExport').click();
  await page.locator('#txtIoPaste').fill(JSON.stringify(rosterBundle));
  await page.locator('#btnIoRunImport').click();
  await expect(page.locator('#ioImportFeedback')).toContainText('Imported 2 armies');
  await expect(page.locator('#armyIoModal')).toBeHidden();
  await page.locator('#navBtnScore').click();
  await page.locator('[data-sb-subview="setup"]').click();
  const setup = page.locator('#sbGameDayForm');
  await setup.getByLabel('Player 1 army').selectOption({ label: 'North Watch · Space Marines' });
  await setup.getByLabel('Player 2 army').selectOption({ label: 'Red Mob · Orks' });
  await setup.getByLabel('Deployment').selectOption('dawn-of-war');
  await setup.getByLabel('Twist').selectOption('mirrored-world');
  await setup.getByLabel('Shared Primary Mission').selectOption('meatgrinder');
  await expect(setup.locator('output')).toContainText('Shared Primary: Meatgrinder');
  await page.locator('[data-sb-subview="score"]').click();
  await page.locator('[data-sb-subview="setup"]').click();
  await expect(setup.getByLabel('Player 1 army')).toHaveValue(/.+/);
  await expect(setup.locator('output')).toContainText('Shared Primary: Meatgrinder');
  await setup.getByRole('button', { name: 'Start New Match' }).click();
  await expect(page.locator('#selSbDeployment')).toHaveValue('dawn-of-war');
  const gameKey = 'w40k_11th_scoreboard_v2';
  await page.locator('#selSbDeployment').selectOption('hammer-and-anvil');
  const restaged = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).gameDay.mapTokens, gameKey);
  expect(restaged.find((token) => token.side === 'B').x).toBeGreaterThan(42);
  await page.locator('#btnSbUndo').click();
  await expect(page.locator('#selSbDeployment')).toHaveValue('dawn-of-war');

  await page.locator('[data-sb-subview="units"]').click();
  await expect(page.locator('.sb-lu-card')).toHaveCount(2);
  await expect(page.locator('.sb-lu-card').first()).toContainText('Player 1');
  await expect(page.locator('.sb-lu-card').last()).toContainText('Player 2');
  await page.locator('[data-sb-subview="map"]').click();
  await expect(page.locator('#selMapDeployment')).toHaveValue('dawn-of-war');
  await page.locator('#inpMapNewToken').fill('Staging Marker');
  await page.locator('[data-map-add-side="B"]').click();
  const tokens = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).gameDay.mapState.tokens, gameKey);
  expect(tokens.map((token) => token.side)).toEqual(['A', 'B', 'B']);
  expect(tokens[2].label).toBe('Staging Marker');
  await page.locator('#selMapDeployment').selectOption('hammer-and-anvil');
  await expect(page.locator('#selMapDeployment')).toHaveValue('hammer-and-anvil');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).gameDay.mapState.tokens, gameKey)).toEqual(tokens);
  await page.locator('#selMapDeployment').selectOption('dawn-of-war');

  await page.locator('[data-sb-subview="notes"]').click();
  await page.locator('#sbMatchNotesForm').getByLabel('Round 2').fill('Held the middle objective.');
  await page.locator('[data-sb-subview="score"]').click();
  await page.locator('[data-sb-subview="notes"]').click();
  await expect(page.locator('#sbMatchNotesForm').getByLabel('Round 2')).toHaveValue('Held the middle objective.');
  await expect(page.locator('#sbMatchNotesStatus')).toContainText('Unsaved changes');
  await page.getByRole('button', { name: 'Save Notes' }).click();
  await expect(page.locator('#sbMatchNotesStatus')).toContainText('1/5 rounds saved');
  await page.locator('[data-sb-subview="score"]').click();
  await page.locator('#btnSbSaveMatch').click();
  await page.locator('[data-sb-subview="history"]').click();
  const filter = page.locator('#sbHistoryFilter');
  await filter.getByLabel('Opponent faction').selectOption('Orks');
  await filter.getByRole('combobox', { name: 'Mission', exact: true }).selectOption('Meatgrinder');
  await filter.getByLabel('Search notes and matches').fill('middle objective');
  await filter.getByRole('button', { name: 'Filter History' }).click();
  await expect(page.locator('.sb-history-count')).toHaveText('1 of 1 matches');
  await page.locator('[data-sb-hist-notes]').click();
  await expect(page.locator('#sbArchiveNotes')).toContainText('Held the middle objective.');
  await expect(page.locator('#sbArchiveNotes summary').first()).toContainText('North Watch');

  await page.locator('#btnShareApp').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#btnDownloadFullBackup').click()
  ]);
  const restoredContext = await browser.newContext({ baseURL });
  try {
    const restored = await restoredContext.newPage();
    await restored.goto('/?v=scoreboard', { waitUntil: 'domcontentloaded' });
    await restored.locator('#btnShareApp').click();
    await restored.locator('#inpRestoreFullBackup').setInputFiles(await download.path());
    await expect(restored.locator('#qrBackupStatus')).toContainText(/Restored .*1 match/);
    await restored.locator('#qrShareModal').getByRole('button', { name: 'Done', exact: true }).click();
    await restored.reload({ waitUntil: 'domcontentloaded' });
    await restored.locator('[data-sb-subview="setup"]').click();
    await expect(restored.locator('.sb-game-day-current')).toContainText('North Watch vs Red Mob');
    await restored.getByRole('button', { name: 'Resume Match' }).click();
    await expect(restored.locator('#selSbDeployment')).toHaveValue('dawn-of-war');
    await restored.locator('[data-sb-subview="notes"]').click();
    await expect(restored.locator('#sbMatchNotesForm').getByLabel('Round 2')).toHaveValue('Held the middle objective.');
    const mapAfterRestore = await restored.evaluate((key) => JSON.parse(localStorage.getItem(key)).gameDay.mapState.tokens, gameKey);
    expect(mapAfterRestore).toEqual(tokens);
  } finally {
    await restoredContext.close();
  }
});
