const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');

async function applyDetachment(page, id) {
  await page.locator('#selBfDetachment').selectOption(id);
  await page.getByRole('dialog', { name: 'Detachment switch preview' }).getByRole('button', { name: 'Apply switch' }).tap();
}

const rosterBundle = {
  format: 'w40k-11th-armies-bundle',
  version: 2,
  armies: [
    { name: 'North Watch', faction: 'Space Marines', entries: [{ unitId: 'sm-intercessor-squad', models: 5 }] },
    { name: 'Red Mob', faction: 'Orks', entries: [{ unitId: 'ork-boyz', models: 10 }] }
  ]
};

test('shows Army Builder keywords, Angron choices, and Khorne dice requirements on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Legion of Blood', faction: 'World Eaters', entries: [{ unitId: 'we-angron', models: 1 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const roster = page.locator('.bf-roster-card').filter({ has: page.locator('.bf-rc-name', { hasText: /^Angron$/ }) });
    await expect(roster.getByRole('list', { name: 'Angron keywords' })).toContainText('PRIMARCH');
    await expect(roster.getByRole('list', { name: 'Angron keywords' })).toContainText('WORLD EATERS');
    await roster.locator('[data-bf-expand]').tap();
    const presence = roster.locator('.w40k-ab-row').filter({ hasText: 'Wrathful Presence' });
    await expect(presence.locator('dt')).toHaveCount(3);
    await expect(presence).toContainText('The Blood God’s Favour');
    await expect(presence).toContainText('reroll up to six dice');
    await expect(presence).toContainText('Overwhelming Wrath');
    await expect(presence).toContainText('Driven by Ultimate Rage');
    await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
    const blessings = page.locator('.bf-rule-block').filter({ has: page.locator('.bf-rule-name', { hasText: 'Blessings of Khorne' }) });
    await expect(blessings.locator('dt')).toHaveCount(6);
    await expect(blessings.locator('dt').filter({ hasText: 'Warp Blades' })).toContainText('Double 5+ or triple 2+');
    await expect(blessings.locator('dt').filter({ hasText: 'Decapitating Strikes' })).toContainText('Double 6 or triple 3+');
    await expect(blessings).toContainText('every die must show the same face');
    await expect(blessings).toContainText('two 6s or three 3s');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('groups related datasheet choices and formats detachment roll tables on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Triarch', faction: 'Necrons', entries: [{ unitId: 'necron-the-silent-king', models: 1 }] },
      { name: 'Shadow', faction: 'Chaos Daemons', entries: [{ unitId: 'chaos--belakor', models: 1 }] },
      { name: 'Legion', faction: 'Chaos Space Marines', entries: [{ unitId: 'chaos--heretic-astartes-daemon-prince-with-wings', models: 1 }] },
      { name: 'Dread Yard', faction: 'Orks', detachmentId: 'det-orks-dread-mob', entries: [] },
      { name: 'Workshop', faction: 'Orks', detachmentId: 'det-orks-madcap-meks', entries: [] },
      { name: 'North Watch', faction: 'Space Marines', entries: [{ unitId: 'sm-intercessor-squad', models: 5 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const army = page.locator('#selBfArmySwitch');
    for (const [label, parent, names] of [
      ['Triarch (Necrons)', 'Triarch Abilities', ['Phaeron of the Stars', 'Phaeron of the Blades', 'Relentless March']],
      ['Shadow (Chaos Daemons)', 'Shadow Form Abilities', ['Wreathed in Shadows', 'Pall of Despair', 'Shadow Lord']],
      ['Legion (Chaos Space Marines)', 'Daemonic Allegiance', ['Khorne', 'Tzeentch', 'Nurgle', 'Slaanesh']]
    ]) {
      await army.selectOption({ label });
      const card = page.locator('.bf-roster-card').filter({ has: page.locator('.bf-rc-name') });
      await card.locator('[data-bf-expand]').tap();
      const row = card.locator('.w40k-ab-row').filter({ has: page.locator('.w40k-ab-row-title strong', { hasText: parent }) });
      await expect(row.locator('dt')).toHaveCount(names.length);
      for (const name of names) await expect(row.locator('dt').filter({ hasText: name })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }

    for (const [label, title, dice] of [
      ['Dread Yard (Orks)', 'Try Dat Button!', ['1–2', '3–4', '5–6']],
      ['Workshop (Orks)', 'Unpredictable Genius', ['1', '2–3', '4', '5', '6']],
      ['North Watch (Space Marines)', 'Combat Doctrines', []]
    ]) {
      await army.selectOption({ label });
      await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
      const rule = page.locator('.bf-rule-block').filter({ has: page.locator('.bf-rule-name', { hasText: title }) }).first();
      if (dice.length) await expect(rule.locator('dt span')).toHaveText(dice);
      else await expect(rule.locator('dt')).toHaveText(['Assault Doctrine', 'Devastator Doctrine', 'Tactical Doctrine']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
  } finally {
    await page.close();
  }
});

test('shows the current Harbingers of Dread dice table on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Dread Lance', faction: 'Chaos Knights', detachmentId: 'det-chaos-infernal-lance',
        entries: [{ unitId: 'chaos--chaos-cerastus-knight-lancer', models: 1 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const roster = page.locator('.bf-roster-card').filter({ hasText: 'Chaos Cerastus Knight Lancer' });
    await roster.locator('[data-bf-expand]').tap();
    await roster.getByRole('button', { name: 'Harbingers of Dread', exact: true }).tap();
    await expect(page.locator('#rulesModalBody')).toContainText('Darkness — 3');
    await page.locator('#rulesModal').getByRole('button', { name: 'Close', exact: true }).tap();
    await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
    const rule = page.locator('.bf-rule-block').filter({ has: page.locator('.bf-rule-name', { hasText: 'Harbingers of Dread' }) });
    await page.getByRole('button', { name: 'Harbingers of Dread dice table' }).tap();
    await expect(rule).toBeFocused();
    await expect(rule.locator('dt strong')).toHaveText(['Deathly Terror (Aura)', 'Despair', 'Doom', 'Darkness', 'Dismay (Aura)', 'Delirium (Aura)', 'Dominion']);
    await expect(rule.locator('dt span')).toHaveText(['Automatic', '1', '2', '3', '4', '5', '6']);
    await expect(rule).toContainText('battle rounds 1, 2 and 4');
    await expect(rule.locator('.bf-rule-choices > div').filter({ has: page.locator('dt', { hasText: 'Darkness' }) }).locator('dd')).toContainText('more than 12″');
    await applyDetachment(page, 'det-chaos-traitoris-lance');
    await expect(rule).toContainText('activates every Dread ability');
    await expect(rule).toContainText('Standard D6 results for reference');
    await applyDetachment(page, 'det-chaos-infernal-lance');
    await expect(rule).toContainText('battle rounds 1, 2 and 4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('hides ineligible Chapter and allied units in the mobile Army Builder catalogue', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Inner Circle', faction: 'Dark Angels', detachmentIds: ['det-dark-a-inner-circle-task-force', 'det-deathw-deathwatch-support'],
        entries: [{ unitId: 'space--adrax-agatone', models: 1 }] },
      { name: 'Forgefather', faction: 'Space Marines', detachmentId: 'det-space-forgefathers-seekers', entries: [] },
      { name: 'Shadow Legion', faction: 'Chaos Daemons', detachmentId: 'det-chaos-shadow-legion', entries: [] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const army = page.locator('#selBfArmySwitch');
    const search = page.locator('#inpBfUnitSearch');
    await army.selectOption({ label: 'Inner Circle (Dark Angels)' });
    for (const scope of ['faction', 'all']) {
      await page.locator(`[data-bf-scope="${scope}"]`).tap();
      await search.fill('Adrax Agatone');
      await expect(page.getByText('No eligible units match this view.')).toBeVisible();
      await expect(page.locator('.bf-cat-name').filter({ hasText: 'Adrax Agatone' })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Show unavailable' }).tap();
    await expect(page.locator('[data-bf-add-unit="space--adrax-agatone"]')).toBeDisabled();
    await expect(page.locator('#bf-add-issue-space--adrax-agatone')).toContainText(/Inner Circle Task Force.*Salamanders/);
    await page.getByRole('button', { name: 'Show unavailable' }).tap();
    await expect(page.locator('.bf-roster-card').filter({ hasText: 'Adrax Agatone' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Adrax Agatone is from Salamanders' })).toBeVisible();
    await search.fill('Intercessor Squad');
    await expect(page.locator('.bf-cat-name > span').filter({ hasText: /^Intercessor Squad$/ })).toBeVisible();
    await page.locator('.bf-cat-filters [data-bf-scope="allies"]').tap();
    await search.fill('Watch Master');
    const deathwatch = page.locator('.bf-cat-name').filter({ has: page.locator('.bf-chap-pill', { hasText: /^Deathwatch$/ }) });
    await expect(deathwatch.filter({ hasText: 'Watch Master' })).toBeVisible();
    await search.fill('Corvus Blackstar');
    await expect(page.locator('[data-bf-add-unit="imperi-corvus-blackstar"]')).toBeVisible();
    await expect(page.locator('[data-bf-add-unit="deathw-corvus-blackstar"]')).toHaveCount(0);
    await applyDetachment(page, 'det-dark-a-inner-circle-task-force');
    await search.fill('Watch Master');
    await expect(page.locator('[data-bf-add-unit="imperi-watch-master"]')).toBeVisible();
    await expect(page.locator('[data-bf-add-unit="deathw-watch-master"]')).toHaveCount(0);
    await applyDetachment(page, 'ADD:det-deathw-deathwatch-support');
    await page.locator('[data-bf-add-unit="deathw-watch-master"]').tap();
    await search.fill('Fortis Kill Team');
    await page.locator('[data-bf-add-unit="deathw-fortis-kill-team"]').tap();
    await expect(page.getByText('At most 1 allied Deathwatch Kill Team unit allowed', { exact: false })).toHaveCount(0);
    await expect(page.locator('[data-bf-add-unit="deathw-fortis-kill-team"]')).toBeDisabled();
    await expect(page.getByText('No Kill Team slots left under', { exact: false })).toBeVisible();
    await search.fill('Watch Master');
    await expect(page.locator('[data-bf-add-unit="deathw-watch-master"]')).toBeDisabled();
    await expect(page.locator('#bf-add-issue-deathw-watch-master')).toContainText('No Character slots left under');

    await army.selectOption({ label: 'Forgefather (Space Marines)' });
    await page.locator('.bf-cat-filters [data-bf-scope="faction"]').tap();
    await search.fill('Adrax Agatone');
    await page.locator('[data-bf-add-unit="space--adrax-agatone"]').tap();
    await expect(page.locator('.bf-roster-card').filter({ hasText: 'Adrax Agatone' })).toBeVisible();

    await army.selectOption({ label: 'Shadow Legion (Chaos Daemons)' });
    await page.locator('.bf-cat-filters [data-bf-scope="faction"]').tap();
    await search.fill('Daemon Prince of Chaos');
    await expect(page.getByText('No eligible units match this view.')).toBeVisible();
    await search.fill("Be'lakor");
    await expect(page.locator('.bf-cat-name').filter({ hasText: "Be'lakor" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('refreshes eligible allies and preserves roster entries when switching detachments on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Uprising', faction: 'Genestealer Cults', detachmentId: 'det-genest-host-of-ascension', entries: [] },
      { name: 'Daemonkin', faction: 'World Eaters', detachmentId: 'det-world-khorne-daemonkin',
        entries: [{ unitId: 'chaos--bloodletters', models: 10 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const switcher = page.locator('#selBfDetachment');
    const search = page.locator('#inpBfUnitSearch');
    const alliedScope = page.locator('.bf-cat-filters [data-bf-scope="allies"]');
    const allScope = page.locator('.bf-cat-filters [data-bf-scope="all"]');
    const allyAdd = page.locator('[data-bf-add-unit="astra--cadian-castellan"]');
    const allyCard = page.locator('.bf-roster-card').filter({ hasText: 'Cadian Castellan' });
    await allScope.tap();
    await search.fill('Cadian Castellan');
    await expect(page.getByText('No eligible units match this view.')).toBeVisible();
    await switcher.focus();
    await applyDetachment(page, 'det-genest-brood-brother-auxilia');
    await expect(switcher).toBeFocused();
    await expect(allyAdd).toBeVisible();
    await alliedScope.tap();
    await allyAdd.tap();
    await expect(allyCard).toBeVisible();
    await expect(allyCard.locator('[data-bf-warlord]')).toHaveCount(0);
    await expect(page.getByText('No Warlord selected', { exact: false })).toBeVisible();

    await applyDetachment(page, 'det-genest-host-of-ascension');
    await expect(alliedScope).toHaveCount(0);
    await expect(page.locator('.bf-cat-filters [data-bf-scope="faction"]')).toHaveClass(/active-pill/);
    await expect(allyCard).toBeVisible();
    await expect(page.locator('.bf-switch-review')).toContainText('Cadian Castellan requires an active detachment');
    await page.getByRole('button', { name: 'Allied roster ↓' }).tap();
    const allyRoster = page.locator('#bfAllyRoster');
    await expect(allyRoster).toBeFocused();
    await expect(allyRoster).toContainText('Allies needing review');
    await expect(allyRoster).toContainText('Cadian Castellan requires an active detachment');
    await expect(allyRoster.getByRole('button', { name: 'Browse all allies' })).toHaveCount(0);
    await allScope.tap();
    await expect(allyAdd).toHaveCount(0);

    await applyDetachment(page, 'det-genest-brood-brother-auxilia');
    await expect(allyAdd).toBeVisible();
    await expect(page.getByText('Cadian Castellan requires an active detachment', { exact: false })).toHaveCount(0);
    await search.fill('Patriarch');
    await page.locator('[data-bf-add-unit="genest-patriarch"]').tap();
    const patriarch = page.locator('.bf-roster-card').filter({ hasText: 'Patriarch' });
    await expect(patriarch.locator('[data-bf-warlord]')).toHaveText(/Warlord/);
    await expect(patriarch).toHaveClass(/is-warlord/);

    await page.locator('#selBfArmySwitch').selectOption({ label: 'Daemonkin (World Eaters)' });
    await alliedScope.tap();
    await search.fill('Bloodletters');
    await expect(page.locator('[data-bf-add-unit="world--bloodletters"]')).toBeVisible();
    await expect(page.locator('[data-bf-add-unit="chaos--bloodletters"]')).toHaveCount(0);
    await expect(page.locator('.bf-roster-card').filter({ hasText: 'Bloodletters' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('previews and undoes detachment changes, reviews affected units, and explains unavailable allies on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Insurrection', faction: 'Genestealer Cults', battleSize: 'incursion', detachmentId: 'det-genest-brood-brother-auxilia',
        entries: [{ unitId: 'genest-patriarch', models: 1, isWarlord: true, enhancementId: 'waha-enh-gc-firepoint-commander' },
          { unitId: 'astra--cadian-castellan', models: 1 }, { unitId: 'astra--baneblade', models: 1 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const switcher = page.locator('#selBfDetachment');
    const preview = page.getByRole('dialog', { name: 'Detachment switch preview' });
    await switcher.selectOption('det-genest-host-of-ascension');
    await expect(preview).toContainText('Firepoint Commander will be removed');
    await expect(preview).toContainText('Cadian Castellan requires an active detachment');
    await expect(preview).toContainText('lone detachment exception');
    await preview.getByRole('button', { name: /Review .* roster changes/ }).tap();
    await expect(preview.locator('.bf-preview-roster-changes').first()).toBeFocused();
    expect(await preview.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(320);
    await preview.locator('#selBfCompareDetachment').selectOption('det-genest-final-day');
    await expect(preview).toContainText('Tyranids Vanguard Invader Allies');
    await preview.getByRole('button', { name: 'Make alternative the proposed switch' }).tap();
    await expect(preview.locator('.bf-preview-column').last()).toContainText('Final Day');
    await preview.getByRole('button', { name: 'Cancel' }).tap();
    await expect(switcher).toHaveValue('det-genest-brood-brother-auxilia');
    const leader = page.locator('.bf-roster-card').filter({ has: page.locator('.bf-rc-name', { hasText: /^Patriarch$/ }) });
    await expect(leader.locator('[data-bf-enh]')).toHaveValue('waha-enh-gc-firepoint-commander');
    await applyDetachment(page, 'det-genest-host-of-ascension');
    const notice = page.locator('.bf-switch-review');
    await expect(notice).toContainText('Firepoint Commander was removed');
    await notice.getByRole('button', { name: 'Patriarch' }).tap();
    await expect(leader.locator('[data-bf-enh]')).toBeFocused();
    await notice.getByRole('button', { name: 'Cadian Castellan' }).tap();
    const castellan = page.locator('.bf-roster-card').filter({ hasText: 'Cadian Castellan' });
    await expect(castellan).toBeFocused();

    const search = page.locator('#inpBfUnitSearch');
    await page.locator('[data-bf-scope="all"]').tap();
    await search.fill('Cadian Castellan');
    await expect(page.locator('[data-bf-add-unit="astra--cadian-castellan"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show unavailable' }).tap();
    const unavailable = page.locator('[data-bf-add-unit="astra--cadian-castellan"]');
    await expect(unavailable).toBeDisabled();
    await expect(page.locator('#bf-add-issue-astra--cadian-castellan')).toContainText('requires an active detachment');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'Insurrection (Genestealer Cults)' });
    await page.locator('[data-bf-tab="roster"][role="tab"]').tap();
    await notice.getByRole('button', { name: 'Undo switch' }).tap();
    await expect(switcher).toHaveValue('det-genest-brood-brother-auxilia');
    await expect(leader.locator('[data-bf-enh]')).toHaveValue('waha-enh-gc-firepoint-commander');
    await expect(castellan).toBeVisible();
    await page.locator('.bf-cat-filters [data-bf-scope="allies"]').tap();
    await search.fill('Cadian Castellan');
    await expect(unavailable).toBeDisabled();
    await expect(page.locator('#bf-add-issue-astra--cadian-castellan')).toContainText(/allied pts left/);
    await page.locator('.bf-roster-card').filter({ has: page.locator('.bf-rc-name', { hasText: /^Baneblade$/ }) }).locator('[data-bf-remove]').tap();
    await expect(unavailable).toBeEnabled();
    await expect(page.locator('.bf-cat-row').filter({ has: unavailable })).toContainText(/of 500 allied pts left/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('keeps stacked lineups in the comparison and protects undo after a battle-size change', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'First Company', faction: 'Dark Angels', battleSize: 'onslaught',
        detachmentId: 'det-space-gladius-task-force', entries: [] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const switcher = page.locator('#selBfDetachment');
    const dialog = page.getByRole('dialog', { name: 'Detachment switch preview' });
    const proposed = dialog.locator('.bf-preview-column').last();
    const swap = dialog.getByRole('button', { name: 'Make alternative the proposed switch' });
    await switcher.selectOption('ADD:det-deathw-deathwatch-support');
    await dialog.locator('#selBfCompareDetachment').selectOption('det-dark-a-inner-circle-task-force');
    await swap.tap();
    await expect(proposed).toContainText('Inner Circle Task Force');
    await expect(dialog.locator('#selBfCompareDetachment')).toHaveValue('det-space-gladius-task-force,det-deathw-deathwatch-support');
    await swap.tap();
    await expect(proposed).toContainText('Gladius Task Force');
    await expect(proposed).toContainText('Deathwatch Support');
    await dialog.getByRole('button', { name: 'Apply switch' }).tap();
    await expect(switcher).toBeFocused();
    await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
    const removeSupport = page.getByRole('button', { name: 'Remove Deathwatch Support', exact: true });
    await removeSupport.tap();
    await dialog.locator('#selBfCompareDetachment').selectOption('det-dark-a-inner-circle-task-force');
    await swap.tap();
    await swap.tap();
    await expect(proposed).toContainText('Gladius Task Force');
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await expect(removeSupport).toBeFocused();
    await applyDetachment(page, 'det-dark-a-inner-circle-task-force');
    await page.locator('#selBfBattleSize').selectOption('strike-force');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'First Company (Dark Angels)' });
    const undo = page.getByRole('button', { name: 'Undo switch' });
    await expect(undo).toBeDisabled();
    await expect(page.locator('#bf-undo-budget')).toContainText('over the current Detachment Point budget');
    await page.locator('#selBfBattleSize').selectOption('onslaught');
    await undo.tap();
    await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
    await expect(removeSupport).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('updates Daemonic Pact ally slots as matching Battleline units are added or removed', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Pact', faction: 'Chaos Knights', entries: [] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    await page.locator('.bf-cat-filters [data-bf-scope="allies"]').tap();
    const search = page.locator('#inpBfUnitSearch');
    const skulltaker = page.locator('[data-bf-add-unit="chaos--skulltaker"]');
    await search.fill('Skulltaker');
    await expect(skulltaker).toBeDisabled();
    await expect(page.locator('#bf-add-issue-chaos--skulltaker')).toContainText('Add a Khorne Battleline ally');
    await search.fill('Bloodletters');
    await page.locator('[data-bf-add-unit="chaos--bloodletters"]').tap();
    await search.fill('Skulltaker');
    await expect(skulltaker).toBeEnabled();
    await skulltaker.tap();
    await search.fill('Flesh Hounds');
    await expect(page.locator('[data-bf-add-unit="chaos--flesh-hounds"]')).toBeDisabled();
    const battleline = page.locator('.bf-roster-card').filter({ has: page.locator('.bf-rc-name', { hasText: /^Bloodletters$/ }) });
    await battleline.locator('[data-bf-remove]').tap();
    await expect(page.getByText(/Daemonic Pact needs at least 1 Khorne Battleline ally/)).toBeVisible();
  } finally {
    await page.close();
  }
});

test('saves A/B detachment stacks, compares differences at another battle size and applies a lineup on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Lion’s Watch', faction: 'Dark Angels', battleSize: 'strike-force', detachmentId: 'det-dark-a-inner-circle-task-force',
        entries: [{ unitId: 'sm-intercessor-squad', models: 5 }] },
      { name: 'Twilight Host', faction: 'Aeldari', battleSize: 'incursion', detachmentId: 'det-aeldar-fateful-performance', entries: [],
        detachmentLineups: { A: ['det-aeldar-fateful-performance'], B: ['det-aeldar-fateful-performance', 'det-aeldar-twilight-flickers'] } }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const open = page.getByRole('button', { name: 'Saved A/B lineups' });
    await open.tap();
    const planner = page.getByRole('dialog', { name: 'Saved A/B detachment lineups' });
    await planner.getByRole('button', { name: 'Save lineup A' }).tap();
    await planner.getByLabel('Edit lineup').selectOption('B');
    const add = planner.getByLabel('Add to lineup B');
    await add.selectOption('det-space-gladius-task-force');
    await add.selectOption('det-deathw-deathwatch-support');
    await planner.getByRole('button', { name: 'Remove Inner Circle Task Force from lineup B' }).tap();
    await planner.getByRole('button', { name: 'Save lineup B' }).tap();
    const [left, right] = [planner.locator('.bf-preview-column').first(), planner.locator('.bf-preview-column').last()];
    await expect(left).toContainText('A · saved');
    await expect(right).toContainText('B · saved');
    await expect(planner.getByLabel('Edit lineup')).toBeHidden();
    await expect(right).toContainText('Over the detachment budget');
    await expect(planner.getByLabel('Compare at').locator('option').filter({ hasText: 'Strike Force' })).toHaveCount(1);
    await planner.getByLabel('Compare at').selectOption('onslaught');
    await expect(right).toContainText('4/4 DP');
    await expect(right).toContainText('/ 3,000 pts');
    await expect(right).toContainText('0/4 enhancements');
    await planner.getByLabel('Differences only').check();
    const vowedTarget = left.locator('details').filter({ has: page.locator('summary').filter({ hasText: 'Vowed Target' }) });
    await vowedTarget.locator('summary').tap();
    await expect(right.locator('summary').filter({ hasText: 'Deathwatch Allies' })).toBeVisible();
    await expect(right.locator('summary').filter({ hasText: 'Vowed Target' })).toHaveCount(0);
    const comparisonBody = planner.locator('.bf-switch-content');
    const offset = await comparisonBody.evaluate((el) => { el.scrollTop = 200; return el.scrollTop; });
    await planner.getByRole('button', { name: 'Review applying B' }).tap();
    const review = page.getByRole('dialog', { name: 'Detachment switch preview' });
    await expect(review.getByLabel('Compare at')).toHaveValue('');
    await expect(review.getByRole('button', { name: 'Apply switch' })).toBeDisabled();
    await review.getByRole('button', { name: 'Cancel' }).tap();
    await expect(planner).toBeVisible();
    await expect(planner.getByLabel('Compare at')).toHaveValue('onslaught');
    await expect(vowedTarget).toHaveAttribute('open', '');
    await expect(planner.getByRole('button', { name: 'Review applying B' })).toBeFocused();
    expect(await comparisonBody.evaluate((el) => el.scrollTop)).toBe(offset);
    await planner.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(page.locator('#selBfBattleSize')).toHaveValue('strike-force');
    await expect(page.locator('#selBfDetachment')).toHaveValue('det-dark-a-inner-circle-task-force');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'Lion’s Watch (Dark Angels)' });
    await page.locator('#selBfBattleSize').selectOption('onslaught');
    await open.tap();
    await expect(left).toContainText('Inner Circle Task Force');
    await expect(right).toContainText('Gladius Task Force');
    await expect(right).toContainText('Deathwatch Support');
    await expect(planner.getByLabel('Edit lineup')).toBeHidden();
    await planner.getByRole('button', { name: 'Edit lineups' }).tap();
    await expect(planner.getByLabel('Edit lineup')).toBeVisible();
    await planner.getByRole('button', { name: 'Review applying B' }).tap();
    await review.getByRole('button', { name: 'Apply switch' }).tap();
    await page.locator('[data-bf-tab="detachment"][role="tab"]').tap();
    await expect(page.getByRole('button', { name: 'Remove Deathwatch Support', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo switch' })).toBeVisible();

    await page.locator('#selBfArmySwitch').selectOption({ label: 'Twilight Host (Aeldari)' });
    await open.tap();
    await expect(right).toContainText('2/2 DP');
    await planner.getByRole('button', { name: 'Review applying B' }).tap();
    await expect(review).toContainText('share an exclusive tag');
    await expect(review.getByRole('button', { name: 'Apply switch' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('previews atomic ally swaps against slot and points limits on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Watch Allies', faction: 'Dark Angels', detachmentIds: ['det-dark-a-inner-circle-task-force', 'det-deathw-deathwatch-support'],
        entries: [{ unitId: 'deathw-fortis-kill-team', models: 5 }, { unitId: 'deathw-watch-master', models: 1 }] },
      { name: 'Armoured Uprising', faction: 'Genestealer Cults', battleSize: 'incursion', detachmentId: 'det-genest-brood-brother-auxilia',
        entries: [{ unitId: 'astra--cadian-castellan', models: 1 }, { unitId: 'astra--baneblade', models: 1 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    await expect(page.locator('#armyIoModal')).toBeHidden();
    const roster = page.locator('#bfAllyRoster');
    await expect(roster).toContainText('1/1 Character');
    await expect(roster).toContainText('1/1 Kill Team');
    await roster.getByRole('button', { name: 'Browse pool' }).tap();
    const search = page.locator('#inpBfUnitSearch');
    await search.fill('Indomitor Kill Team');
    const swapButton = page.getByRole('button', { name: 'Preview swap for Indomitor Kill Team' });
    await swapButton.tap();
    const preview = page.getByRole('dialog', { name: 'Ally swap preview' });
    await expect(preview.getByLabel('Replace ally').locator('option:checked')).toContainText('Fortis Kill Team');
    await expect(preview.getByRole('button', { name: 'Confirm swap' })).toBeEnabled();
    const watch = await preview.getByLabel('Replace ally').locator('option').filter({ hasText: 'Watch Master' }).getAttribute('value');
    await preview.getByLabel('Replace ally').selectOption(watch);
    await expect(preview).toContainText('would exceed its Kill Team slots');
    await expect(preview.getByRole('button', { name: 'Confirm swap' })).toBeDisabled();
    await preview.getByRole('button', { name: 'Cancel' }).tap();
    await expect(swapButton).toBeFocused();
    await expect(roster.getByRole('button', { name: 'Fortis Kill Team', exact: true })).toBeVisible();
    await expect(roster.getByRole('button', { name: 'Indomitor Kill Team', exact: true })).toHaveCount(0);
    await roster.getByRole('button', { name: 'Find replacements for Fortis Kill Team' }).tap();
    await search.fill('Indomitor Kill Team');
    await swapButton.tap();
    await expect(preview).toContainText('Replaces Fortis Kill Team');
    await expect(preview.getByLabel('Replace ally')).toHaveCount(0);
    await expect(preview).toContainText('/ 2,000 pts');
    await preview.getByRole('button', { name: 'Confirm swap' }).tap();
    await expect(roster.getByRole('button', { name: 'Indomitor Kill Team', exact: true })).toBeVisible();
    await expect(roster.getByRole('button', { name: 'Watch Master', exact: true })).toBeVisible();
    await expect(roster.getByRole('button', { name: 'Fortis Kill Team', exact: true })).toHaveCount(0);

    await page.locator('#selBfArmySwitch').selectOption({ label: 'Armoured Uprising (Genestealer Cults)' });
    await roster.getByRole('button', { name: 'Browse pool' }).tap();
    await search.fill('Leman Russ Battle Tank');
    await expect(page.locator('[data-bf-add-unit="am-leman-russ"]')).toBeDisabled();
    await page.getByRole('button', { name: 'Preview swap for Leman Russ Battle Tank' }).tap();
    await expect(preview.getByLabel('Replace ally').locator('option:checked')).toContainText('Baneblade');
    await expect(preview).toContainText('470/500 pts → 215/500 pts');
    await preview.getByRole('button', { name: 'Confirm swap' }).tap();
    await expect(roster).toContainText('215/500 pts');
    await expect(roster.getByRole('button', { name: 'Leman Russ Battle Tank', exact: true })).toBeVisible();
    await expect(roster.getByRole('button', { name: 'Baneblade', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('saves named lineup copies and compares roster impact across battle sizes on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [{ name: 'Planning Cell', faction: 'Genestealer Cults',
      battleSize: 'strike-force', detachmentId: 'det-genest-brood-brother-auxilia',
      entries: [{ unitId: 'astra--baneblade', models: 1 }],
      lineupLibrary: { presets: [{ id: 'host', name: 'Pure cult', note: 'Deploy without Guard', ids: ['det-genest-host-of-ascension'] }] }
    }] }));
    await page.locator('#btnIoRunImport').tap();
    const open = page.getByRole('button', { name: 'Saved A/B lineups' });
    await open.tap();
    const planner = page.getByRole('dialog', { name: 'Saved A/B detachment lineups' });
    await planner.getByText('Name or duplicate lineup A').tap();
    await planner.getByLabel('Lineup name').fill('Mechanized');
    await planner.getByLabel('Note (optional)').fill('Take the Guard');
    await planner.getByRole('button', { name: 'Save named lineup' }).tap();
    await planner.getByRole('button', { name: 'Save lineup A' }).tap();
    await planner.getByLabel('Load named lineup into A').selectOption('host');
    await planner.getByLabel('Edit lineup').selectOption('B');
    await planner.getByLabel('Load named lineup into B').selectOption('host');
    await expect(planner.getByLabel('Note (optional)')).toHaveValue('Deploy without Guard');
    await planner.getByLabel('Note (optional)').fill('Keep infantry only');
    await planner.getByRole('button', { name: 'Update named lineup' }).tap();
    await planner.getByLabel('Edit lineup').selectOption('A');
    await expect(planner.getByLabel('Note (optional)')).toHaveValue('Keep infantry only');
    await planner.getByLabel('Load named lineup into A').selectOption({ label: 'Mechanized' });
    await planner.getByLabel('Edit lineup').selectOption('B');
    await planner.getByRole('button', { name: 'Save as copy' }).tap();
    await planner.getByRole('button', { name: 'Save lineup B' }).tap();
    await planner.getByText('Battle size matrix', { exact: true }).tap();
    const matrix = planner.getByRole('table');
    await expect(matrix.getByRole('row')).toHaveCount(4);
    expect(await planner.locator('.bf-switch-content').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(matrix.getByRole('row').filter({ hasText: 'Incursion' })).toContainText('/ 1,000 pts');
    await matrix.getByRole('button', { name: 'Incursion' }).tap();
    await expect(planner.getByLabel('Compare at')).toHaveValue('incursion');
    await expect(matrix.getByRole('button', { name: 'Incursion' })).toHaveAttribute('aria-pressed', 'true');
    await expect(matrix.getByRole('row').filter({ hasText: 'Incursion' })).toContainText('Comparing');
    await planner.getByText('Roster impact at Incursion', { exact: true }).tap();
    await planner.getByRole('button', { name: 'Baneblade ↘' }).tap();
    await expect(planner).toBeHidden();
    await expect(page.locator('.bf-roster-card').filter({ hasText: 'Baneblade' })).toBeFocused();
    await page.getByRole('button', { name: 'Back to comparison' }).tap();
    await expect(planner.getByLabel('Compare at')).toHaveValue('incursion');
    await expect(planner.getByRole('button', { name: 'Baneblade ↘' })).toBeFocused();
    await planner.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(page.locator('#selBfBattleSize')).toHaveValue('strike-force');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'Planning Cell (Genestealer Cults)' });
    await open.tap();
    await expect(planner.getByRole('heading', { name: 'A · Mechanized · saved' })).toBeVisible();
    await expect(planner.getByRole('heading', { name: 'B · Pure cult copy · saved' })).toBeVisible();
    await planner.getByRole('button', { name: 'Edit lineups' }).tap();
    await expect(planner.getByLabel('Load named lineup into A').locator('option').filter({ hasText: /^Pure cult$/ })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('filters allied replacements and previews, applies, and undoes a batch ally repair on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#btnBfImportExport').tap();
    await page.locator('#txtIoPaste').fill(JSON.stringify({ ...rosterBundle, armies: [
      { name: 'Guard Cell', faction: 'Genestealer Cults', battleSize: 'incursion', detachmentId: 'det-genest-brood-brother-auxilia',
        entries: [{ unitId: 'astra--cadian-castellan', models: 1 }, { unitId: 'astra--baneblade', models: 1 }] },
      { name: 'Hobby Shelf', faction: 'Astra Militarum', entries: [{ unitId: 'am-leman-russ', models: 1, owned: true }] },
      { name: 'Over Cap', faction: 'Genestealer Cults', battleSize: 'incursion', detachmentId: 'det-genest-brood-brother-auxilia',
        entries: [{ unitId: 'astra--baneblade', models: 1 }, { unitId: 'astra--baneblade', models: 1 }] }
    ] }));
    await page.locator('#btnIoRunImport').tap();
    const roster = page.locator('#bfAllyRoster');
    await roster.getByRole('button', { name: 'Find replacements for Baneblade' }).tap();
    const filters = page.getByRole('group', { name: 'Replacement filters' });
    for (const name of ['Only swaps that fit', 'Same slot', 'Same or lower points', 'Marked owned']) await filters.getByLabel(name).check();
    const catalog = page.locator('#bfCatalogList');
    await expect(catalog.getByRole('button', { name: 'Preview swap for Leman Russ Battle Tank' })).toBeVisible();
    await expect(catalog.getByRole('button', { name: /Preview swap for/ })).toHaveCount(1);
    await filters.getByRole('button', { name: 'Reset filters' }).tap();
    await expect(filters.locator('input:checked')).toHaveCount(0);
    await expect(catalog.getByRole('button', { name: 'Preview swap for Cadian Castellan' })).toBeVisible();
    await roster.getByRole('button', { name: 'Plan ally repair' }).tap();
    const repair = page.getByRole('dialog', { name: 'Ally repair preview' });
    const row = repair.getByLabel('Plan a change for');
    await row.selectOption({ label: 'Cadian Castellan · 1 model' });
    await repair.getByLabel('Action', { exact: true }).selectOption('am-leman-russ');
    await expect(repair).toContainText('would exceed its points cap');
    await expect(repair.getByRole('button', { name: 'Apply ally changes' })).toBeDisabled();
    await repair.getByLabel('Action', { exact: true }).selectOption('remove');
    await row.selectOption({ label: 'Baneblade · 1 model' });
    await repair.getByLabel('Find a replacement').fill('Leman Russ Battle Tank');
    await repair.getByLabel('Action', { exact: true }).selectOption('am-leman-russ');
    await expect(repair).toContainText('Planned changes (2)');
    await expect(repair).toContainText('470/500 pts → 160/500 pts');
    await repair.getByRole('button', { name: 'Clear change for Cadian Castellan' }).tap();
    await expect(repair).toContainText('Planned changes (1)');
    await repair.getByRole('button', { name: 'Cancel', exact: true }).tap();
    await expect(roster).toContainText('470/500 pts');

    await roster.getByRole('button', { name: 'Plan ally repair' }).tap();
    await repair.getByLabel('Action', { exact: true }).selectOption('remove');
    await row.selectOption({ label: 'Baneblade · 1 model' });
    await repair.getByLabel('Action', { exact: true }).selectOption('am-leman-russ');
    await repair.getByRole('button', { name: 'Apply ally changes' }).tap();
    await expect(roster).toContainText('160/500 pts');
    await expect(roster.getByRole('button', { name: 'Leman Russ Battle Tank', exact: true })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#navBtnArmy').tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'Guard Cell (Genestealer Cults)' });
    await page.locator('[data-bf-tab="roster"][role="tab"]').tap();
    await page.locator('#inpBfUnitSearch').fill('Patriarch');
    await page.locator('[data-bf-add-unit="genest-patriarch"]').tap();
    await roster.getByRole('button', { name: 'Undo ally repair' }).tap();
    await expect(roster).toContainText('470/500 pts');
    await expect(roster.getByRole('button', { name: 'Cadian Castellan', exact: true })).toBeVisible();
    await expect(roster.getByRole('button', { name: 'Baneblade', exact: true })).toBeVisible();
    await expect(page.locator('.bf-roster-card').filter({ hasText: 'Patriarch' })).toHaveClass(/is-warlord/);
    await applyDetachment(page, 'det-genest-host-of-ascension');
    await expect(roster).toContainText('Allies needing review');
    await roster.getByRole('button', { name: 'Plan ally repair' }).tap();
    await expect(repair).toContainText('Remaining ally issues (2)');
    await expect(repair.getByLabel('Action', { exact: true }).locator('option')).toHaveCount(2);
    await repair.getByRole('button', { name: 'Cancel', exact: true }).tap();
    await page.locator('#selBfArmySwitch').selectOption({ label: 'Over Cap (Genestealer Cults)' });
    const replaceFirst = roster.getByRole('button', { name: 'Find replacements for Baneblade · Unit 1' });
    await expect(roster.getByRole('button', { name: 'Find replacements for Baneblade · Unit 2' })).toBeVisible();
    await replaceFirst.tap();
    await page.locator('#inpBfUnitSearch').fill('Leman Russ Battle Tank');
    await expect(catalog).toContainText('Limit still exceeded');
    await filters.getByLabel('Only swaps that fit').check();
    await expect(catalog.getByRole('button', { name: 'Preview swap for Leman Russ Battle Tank' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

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
          if (this.arenaWorker && window.holdArenaWorker) {
            const receive = this.onmessage;
            this.onmessage = (event) => { window.deliverArenaWorker = () => receive(event); };
          }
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
    await page.getByLabel('Amount', { exact: true }).fill('999');
    await expect(odds).toContainText('0%');
    await page.getByLabel('Amount', { exact: true }).fill('0');
    await expect(odds).toContainText('100%');
    await page.getByLabel('Goal', { exact: true }).selectOption('remaining');
    await expect(odds).toContainText('includes a wipe');
    await quickSetup.getByRole('button', { name: /Watch Battle/ }).click();
    expect(await page.evaluate(() => window.arenaWorkerLog.filter((entry) => entry.startsWith('start:')))).toHaveLength(2);
    await page.locator('#quickCompare > summary').click();
    await page.getByRole('button', { name: 'Pin Unit A' }).click();
    const comparison = page.getByRole('table', { name: 'Builds against current Unit B' });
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
    await page.locator('#quickCompare > summary').click();
    await page.evaluate(() => {
      window.holdArenaWorker = true;
      const mode = document.getElementById('mobileArenaMode');
      mode.value = 'fighting';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
      for (let roll = 0; roll < 2; roll++) document.getElementById('btnRollDice').click();
    });
    await page.locator('#btnArenaSkip').click();
    await page.getByRole('button', { name: /Past Battles/ }).click();
    await page.locator('[data-replay-hist]').nth(1).click();
    await page.locator('#arenaTimeline > summary').click();
    await page.locator('#arenaReplayExpected > summary').click();
    const benchmark = page.locator('#arenaReplayExpectedResult');
    await expect(benchmark).toContainText('Waiting for the matchup simulation');
    await page.waitForFunction(() => typeof window.deliverArenaWorker === 'function');
    await page.evaluate(() => window.deliverArenaWorker());
    await expect(benchmark).toContainText('16,000 simulations');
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

test('compares range and restores a saved Broadside loadout offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 });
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
  await page.getByLabel('Goal', { exact: true }).selectOption('slain');
  await page.getByLabel('Amount', { exact: true }).fill('2');
  const goal = compare.getByRole('row', { name: /At least 2 models slain/ });
  await expect(goal.getByRole('cell')).toHaveCount(3);
  const [pinned, current] = (await goal.getByRole('cell').allTextContents()).map(parseFloat);
  expect(current).toBeGreaterThan(pinned);
  await expect(compare.getByRole('row', { name: 'Survives', exact: false })).toBeVisible();
  await expect(goal.getByRole('cell').last()).toContainText('pp');
  await compare.getByText('What changed', { exact: false }).click();
  await expect(compare.getByText('High-yield missile pods 0 → 1')).toBeVisible();
  const liveOdds = await page.locator('#targetOddsResult').innerText();
  await page.getByLabel('Range preview').selectOption('36');
  await expect(compare.locator('.target-compare-loadouts').getByText(/High-yield missile pods · Out of range/i)).toHaveCount(1);
  await expect(goal.getByRole('cell').nth(1)).toHaveText('0%');
  await expect(page.locator('#targetOddsResult')).toHaveText(liveOdds);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole('button', { name: 'Pin current' }).click();
  await page.getByRole('button', { name: 'Saved builds' }).click();
  const library = page.getByRole('dialog', { name: 'Saved builds' });
  await library.getByLabel('Name').fill('Missile team');
  await library.getByRole('button', { name: 'Save build', exact: true }).click();
  await expect(library.getByText('Missile team', { exact: true })).toBeVisible();
  await library.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Clear pin' }).click();
  await expect(compare.getByRole('table')).toHaveCount(0);

  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#quickCompare > summary').click();
  await page.getByRole('button', { name: 'Saved builds' }).click();
  await library.getByRole('button', { name: 'Use as pin' }).click();
  await expect(compare.locator('.target-compare-loadouts > div').first()).toContainText('High-yield missile pods');
  await page.getByRole('button', { name: 'Saved builds' }).click();
  await library.getByRole('button', { name: 'Load Unit A' }).click();
  await expect(attacker.getByRole('checkbox', { name: /Toggle High-yield missile pods/i })).toBeChecked();
  await expect(page.locator('#mobileArenaDefender')).toHaveValue('ork-boyz');
  await expect(page.locator('#quickCompareStatus')).toContainText('Both columns use the same build');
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
  const savedReplay = JSON.parse(await readFile(file, 'utf8'));
  expect(savedReplay.benchmark).toMatchObject({ trials: 16000 });
  expect(savedReplay.benchmark.less + savedReplay.benchmark.more).toBeLessThanOrEqual(16000);

  const viewer = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await viewer.addInitScript(() => {
    navigator.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  });
  try {
    await viewer.goto(target.href, { waitUntil: 'domcontentloaded' });
    await expect(viewer.locator('#arenaReplayBanner')).toContainText('11th Edition');
    await expect(viewer.locator('#arenaReplayBanner')).toContainText('7.17.1');
    await expect(viewer.locator('#arenaTitle')).toBeFocused();
    await expect(viewer.locator('#targetOddsContext')).toContainText('Live matchup');
    await viewer.locator('#arenaTimeline > summary').tap();
    await viewer.getByLabel('Highlights').selectOption('casualties');
    const events = viewer.getByLabel('Jump to event');
    await expect(events.locator('option', { hasText: /slain/i }).first()).toBeAttached();
    const casualty = await events.locator('option', { hasText: /slain/i }).first().getAttribute('value');
    await events.selectOption(casualty);
    await expect(viewer.locator('#arenaDiceConsole .hm-rows')).toBeVisible();
    const expected = await viewer.evaluate(async (idx) => {
      const replay = await window.W40K_ARENA_REPLAY.decode(location.hash.slice('#replay='.length));
      return replay.timeline.events[idx].snapshotB.hp;
    }, Number(casualty));
    await expect(viewer.getByRole('meter', { name: 'Unit B wounds' })).toHaveAttribute('aria-valuenow', String(expected));
    await viewer.getByLabel('Highlights').selectOption('charges');
    await expect(events).toBeDisabled();
    const scrubber = viewer.getByLabel('Scrub all events');
    await expect(scrubber).toBeEnabled();
    await expect(scrubber).toHaveValue(String(Number(casualty) + 1));
    await viewer.getByLabel('Highlights').selectOption('all');
    await scrubber.evaluate((input) => { input.value = '0'; input.dispatchEvent(new Event('change')); });
    await expect(viewer.locator('#arenaTimelinePosition')).toContainText(/^0 \/ /);
    await viewer.locator('#btnArenaSkip').click();
    await expect(viewer.getByRole('meter', { name: 'Unit B wounds' })).toHaveAttribute('aria-valuenow', wounds);
    expect(await viewer.locator('#arenaDiceConsole .hm-rows').innerHTML()).toEqual(originalDice);
    await viewer.locator('#arenaDiceConsole').evaluate((element) => element.scrollIntoView({ block: 'start' }));
    const dock = viewer.getByRole('group', { name: 'Replay playback' });
    await expect(dock).toBeVisible();
    await dock.getByRole('button', { name: 'Timeline' }).tap();
    await expect(viewer.locator('#arenaTimeline')).toHaveJSProperty('open', true);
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
    if (!await viewer.locator('#arenaPresets').evaluate((details) => details.open)) await viewer.locator('#arenaPresets > summary').tap();
    await viewer.getByRole('button', { name: 'Replay library' }).tap();
    const library = viewer.getByRole('dialog', { name: 'Replay library' });
    await library.getByLabel('Name').fill('Plasma volley');
    await library.getByRole('button', { name: 'Save replay', exact: true }).tap();
    const saved = library.getByRole('listitem').filter({ hasText: 'Plasma volley' });
    await expect(saved).toContainText('target wounds left');
    await expect(saved.locator('time')).toBeVisible();
    await library.getByRole('button', { name: 'Close' }).tap();
    await viewer.goto('/?a=ael-wraithguard&b=ork-boyz&m=shooting' + target.hash, { waitUntil: 'domcontentloaded' });
    await expect(viewer.locator('#arenaReplayBanner')).toBeVisible();
    await viewer.getByRole('button', { name: 'Back to matchup' }).tap();
    await expect(viewer.locator('#mobileArenaAttacker')).toHaveValue('ael-wraithguard');
    await viewer.waitForFunction(() => navigator.serviceWorker.controller);
    await viewer.context().setOffline(true);
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await viewer.locator('#arenaPresets > summary').tap();
    await viewer.getByRole('button', { name: 'Replay library' }).tap();
    await saved.getByRole('button', { name: 'Start over', exact: true }).tap();
    await viewer.locator('#btnArenaSkip').tap();
    await expect(viewer.getByRole('meter', { name: 'Unit B wounds' })).toHaveAttribute('aria-valuenow', wounds);
  } finally {
    await viewer.close();
  }
});

test('range previews model engagement and charge distance while preserving live odds', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    const postMessage = Worker.prototype.postMessage;
    window.pendingSweepUpdates = [];
    Worker.prototype.postMessage = function (data, ...args) {
      if (data.sweep) {
        const receive = this.onmessage;
        this.onmessage = (event) => {
          if (window.releaseSweepUpdates) receive(event);
          else window.pendingSweepUpdates.push(() => receive(event));
        };
      }
      return postMessage.call(this, data, ...args);
    };
  });
  await page.goto('/?a=we-angron&b=ork-boyz&m=both', { waitUntil: 'domcontentloaded' });
  const live = page.locator('#targetOddsResult');
  await expect(live).toContainText('simulated trials');
  await page.getByLabel('Amount', { exact: true }).fill('1');
  const liveOdds = await live.innerText();
  expect(parseFloat(liveOdds)).toBeGreaterThan(90);
  await page.locator('#quickCompare > summary').click();
  await page.getByRole('button', { name: 'Pin Unit A' }).click();
  const range = page.getByLabel('Range preview');
  const previewOdds = page.locator('#quickCompareResult tbody tr').first().getByRole('cell').nth(1);
  await range.selectOption('48');
  await expect(page.locator('#quickCompareRangeNote')).toContainText('Too far to charge');
  await expect(previewOdds).toHaveText('0%');
  await range.selectOption('9');
  await expect(page.locator('#quickCompareRangeNote')).toContainText('8+ charge');
  await expect.poll(async () => parseFloat(await previewOdds.innerText())).toBeGreaterThan(25);
  expect(parseFloat(await previewOdds.innerText())).toBeLessThan(55);
  await range.selectOption('1');
  await expect(page.locator('#quickCompareRangeNote')).toContainText('Starts engaged');
  await expect.poll(async () => parseFloat(await previewOdds.innerText())).toBeGreaterThan(90);
  await expect(live).toHaveText(liveOdds);
  await page.getByRole('button', { name: 'Reset range' }).click();
  await expect(range).toHaveValue('');
  await expect(range).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.locator('#quickCompareSweep > summary').click();
  const sweep = page.getByRole('table', { name: 'Range sweep target odds' });
  const preview = sweep.getByRole('button', { name: 'Preview 9 inches' });
  const originalButton = await preview.elementHandle();
  await page.waitForFunction(() => window.pendingSweepUpdates.length > 0);
  await page.evaluate(() => window.pendingSweepUpdates.shift()());
  const chart = page.locator('#quickCompareRangeChart');
  await expect(chart).toBeVisible();
  const bounds = await chart.boundingBox();
  await chart.click({ position: { x: Math.round(bounds.width * 618 / 640), y: 35 } });
  await expect(range).toHaveValue('48');
  await expect(page.locator('#quickCompareChartSelection')).toContainText('48″ · Calculating range odds');
  await preview.focus();
  await page.evaluate(() => {
    window.releaseSweepUpdates = true;
    window.pendingSweepUpdates.splice(0).forEach((deliver) => deliver());
  });
  const outsideCharge = sweep.getByRole('row').filter({ has: page.getByRole('button', { name: 'Preview 48 inches' }) });
  await expect(outsideCharge.getByRole('cell').last()).toHaveText('0%');
  await expect(preview).toBeFocused();
  expect(await originalButton.evaluate((button) => button.isConnected)).toBe(true);
  await page.getByLabel('Amount', { exact: true }).fill('0');
  await expect(outsideCharge.getByRole('cell').last()).toHaveText('100%');
  await page.getByLabel('Amount', { exact: true }).fill('1');
  await expect(outsideCharge.getByRole('cell').last()).toHaveText('0%');
  await preview.click();
  await expect(range).toHaveValue('9');
  await expect(preview).toHaveAttribute('aria-pressed', 'true');
  expect(await originalButton.evaluate((button) => button.isConnected)).toBe(true);
  await page.getByText('Damage and efficiency', { exact: true }).click();
  const metrics = page.locator('[data-compare-detail="metrics"]');
  await expect(metrics).toContainText('Damage / 100 pts');
  await expect(metrics).toContainText('Models slain');
  await page.getByRole('button', { name: 'Run more trials' }).click();
  await expect(page.locator('#quickCompareStatus')).toContainText('Higher precision');
  await expect(page.locator('#quickCompareStatus')).toContainText('64,000 trials per build');
  await expect(live).toHaveText(liveOdds);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a replay moment link restores the selected dice step and can move backward and forward', async ({ page, baseURL, browser }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?a=sm-hellblasters&b=ork-boyz&m=shooting', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.locator('#btnRollDice').click();
  await page.locator('#btnArenaSkip').click();
  const meter = page.getByRole('meter', { name: 'Unit B wounds' });
  const finalWounds = await meter.getAttribute('aria-valuenow');
  const initialWounds = await meter.getAttribute('aria-valuemax');
  expect(Number(finalWounds)).toBeLessThan(Number(initialWounds));
  await page.locator('#btnArenaBackStep').click();
  await expect(meter).toHaveAttribute('aria-valuenow', initialWounds);
  const diceRows = await page.locator('#arenaDiceConsole .hm-rows').innerHTML();
  await page.locator('#arenaTimeline > summary').click();
  await page.locator('#arenaReplayRecap > summary').click();
  await expect(page.getByRole('table', { name: 'Casualties by round' })).toBeVisible();
  await expect(page.locator('#arenaReplayRecapBody')).toContainText(`${initialWounds} → ${finalWounds} wounds`);
  await page.getByRole('button', { name: 'Share this moment' }).click();
  await expect(page.locator('#arenaReplayShareNote')).toContainText('The link opens at event');
  const link = page.getByRole('textbox', { name: 'Replay link' });
  await expect(link).toBeVisible();
  const destination = new URL(baseURL);
  destination.hash = new URL(await link.inputValue()).hash;

  const viewer = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await viewer.goto(destination.href, { waitUntil: 'domcontentloaded' });
    await expect(viewer.locator('#arenaReplayBanner')).toContainText('Hellblaster Squad');
    expect(await viewer.locator('#arenaDiceConsole .hm-rows').innerHTML()).toEqual(diceRows);
    const target = viewer.getByRole('meter', { name: 'Unit B wounds' });
    await expect(target).toHaveAttribute('aria-valuenow', initialWounds);
    await viewer.locator('#btnArenaStep').tap();
    await expect(target).toHaveAttribute('aria-valuenow', finalWounds);
    await viewer.locator('#btnArenaBackStep').tap();
    await expect(target).toHaveAttribute('aria-valuenow', initialWounds);
    await viewer.locator('#btnArenaStep').tap();
    const bookmark = viewer.getByRole('button', { name: 'Jump to bookmarked moment' });
    await bookmark.tap();
    await expect(target).toHaveAttribute('aria-valuenow', initialWounds);
    expect(await viewer.locator('#arenaDiceConsole .hm-rows').innerHTML()).toEqual(diceRows);

    await viewer.locator('#btnArenaStep').tap();
    await viewer.context().setOffline(true);
    await viewer.locator('#arenaPresets > summary').tap();
    await viewer.getByRole('button', { name: 'Replay library' }).tap();
    const library = viewer.getByRole('dialog', { name: 'Replay library' });
    await expect(library).toContainText('This replay will open at its bookmarked moment.');
    await library.getByLabel('Name').fill('Bookmarked impact');
    await library.getByRole('button', { name: 'Save replay', exact: true }).tap();
    await library.getByRole('listitem').filter({ hasText: 'Bookmarked impact' }).getByRole('button', { name: 'Open', exact: true }).tap();
    await expect(bookmark).toBeVisible();
    await expect(target).toHaveAttribute('aria-valuenow', initialWounds);
    expect(await viewer.locator('#arenaDiceConsole .hm-rows').innerHTML()).toEqual(diceRows);
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await viewer.close();
  }
});

test('filters key replay moments and keeps private bookmarks through profile backup on a phone', async ({ browser, baseURL }) => {
  const touch = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true };
  const page = await browser.newPage(touch);
  const restored = await browser.newPage(touch);
  try {
    await page.goto(`${baseURL}/?a=sm-hellblasters&b=ork-boyz&m=both`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    const charge = page.locator('#btnToggleCharge');
    if (!(await charge.getAttribute('class')).split(' ').includes('on')) await charge.tap();
    const filter = page.getByLabel('Highlights');
    const console = page.locator('#arenaDiceConsole');
    await page.evaluate(() => { Math.random = () => 0.99; });
    await page.locator('#btnRollDice').tap();
    await page.locator('#btnArenaSkip').tap();
    await page.locator('#arenaTimeline > summary').tap();
    await filter.selectOption('criticals');
    await page.getByLabel('Jump to event').selectOption({ index: 1 });
    await expect(console.locator('.hm-row-new')).toContainText('critical');
    await page.evaluate(() => { Math.random = () => 0; });
    await page.locator('#btnRollDice').tap();
    await page.locator('#btnArenaSkip').tap();
    await filter.selectOption('hazardous');
    await page.getByRole('button', { name: 'Previous match' }).tap();
    await expect(console.locator('.hm-row-new')).toContainText('HAZARD');
    const detail = console.locator('.hm-row-new .hm-step-dice');
    await expect(detail.locator('summary')).toContainText('failed');
    await expect(detail.locator('.hm-die').first()).toBeHidden();
    await detail.locator('summary').tap();
    await expect(detail.locator('.hm-die').first()).toBeVisible();

    await page.locator('#arenaReplayBookmarks > summary').tap();
    const bookmarkList = page.getByRole('list', { name: 'Replay bookmarks' });
    const saveBookmark = async (name, note) => {
      await page.getByLabel('Bookmark name').fill(name);
      await page.getByLabel('Note', { exact: true }).fill(note);
      await page.getByRole('button', { name: 'Save current moment' }).tap();
      await expect(bookmarkList.getByText(name, { exact: true })).toBeVisible();
    };
    await saveBookmark('Plasma overheats', 'Keep this tournament note private.');
    const firstBackup = await page.evaluate(() => window.W40K_APP_SHARE.exportFullProfileBackup());
    delete firstBackup.arenaLibrary[0].bookmarksUpdatedAt;
    await page.locator('#btnArenaStep').tap();
    await page.getByRole('button', { name: 'Previous match' }).tap();
    await expect(console.locator('.hm-row-new')).toContainText('HAZARD');
    await filter.selectOption('failed-charges');
    await page.getByRole('button', { name: 'Next match' }).tap();
    await expect(console.locator('.hm-damage-banner')).toContainText('CHARGE FAILED');
    await saveBookmark('Charge falls short', 'Needed a longer roll.');
    await filter.selectOption('result');
    await expect(page.getByLabel('Jump to event').locator('option')).toHaveCount(2);

    const firstBookmark = bookmarkList.getByRole('listitem').filter({ hasText: 'Plasma overheats' });
    await firstBookmark.getByRole('button', { name: 'Share moment' }).tap();
    const link = page.getByRole('textbox', { name: 'Replay link' });
    await expect(link).toBeVisible();
    const hash = new URL(await link.inputValue()).hash;
    const shared = await page.evaluate((token) => window.W40K_ARENA_REPLAY.decode(token), hash.slice('#replay='.length));
    expect(shared.bookmarks).toBeUndefined();
    expect(shared.timeline.events[shared.startAt.eventIndex].steps[shared.startAt.stepIndex].kind).toBe('hazard');
    const backup = await page.evaluate(() => window.W40K_APP_SHARE.exportFullProfileBackup());
    expect(backup.summary.replays).toBe(1);

    await restored.goto(baseURL, { waitUntil: 'domcontentloaded' });
    await restored.evaluate((value) => window.W40K_APP_SHARE.restoreFullProfileBackup(value), firstBackup);
    await restored.locator('#btnShareApp').tap();
    await restored.locator('#inpRestoreFullBackup').setInputFiles({
      name: 'new-bookmarks.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup))
    });
    await restored.getByRole('button', { name: 'Apply backup' }).tap();
    await expect(restored.locator('#qrBackupStatus')).toContainText('Updated bookmarks in 1 saved replay');
    await restored.locator('#qrShareModal').getByRole('button', { name: 'Done', exact: true }).tap();
    await restored.context().setOffline(true);
    await restored.locator('#arenaPresets > summary').tap();
    await restored.getByRole('button', { name: 'Replay library' }).tap();
    await restored.getByRole('dialog', { name: 'Replay library' }).getByRole('button', { name: 'Open', exact: true }).tap();
    await restored.locator('#arenaTimeline > summary').tap();
    await restored.locator('#arenaReplayBookmarks > summary').tap();
    const restoredBookmarks = restored.getByRole('list', { name: 'Replay bookmarks' });
    await expect(restoredBookmarks).toContainText('Keep this tournament note private.');
    await expect(restoredBookmarks).toContainText('Charge falls short');
    await restoredBookmarks.getByRole('listitem').filter({ hasText: 'Plasma overheats' }).getByRole('button', { name: 'Jump', exact: true }).tap();
    await expect(restored.locator('#arenaDiceConsole .hm-row-new')).toContainText('HAZARD');
    await restored.getByLabel('Bookmark name').fill('Unfinished draft');
    await restoredBookmarks.getByRole('button', { name: 'Delete bookmark Charge falls short' }).tap();
    await expect(restoredBookmarks.getByText('Charge falls short')).toHaveCount(0);
    await expect(restored.getByLabel('Bookmark name')).toHaveValue('Unfinished draft');
    const result = await restored.evaluate(async (value) => {
      const { arena } = await window.W40K_APP_SHARE.restoreFullProfileBackup(value);
      const { records } = await window.W40K_ARENA_LIBRARY.snapshot();
      return { updated: arena.updatedBookmarks, replays: records.map((entry) => JSON.parse(entry.value).bookmarks.map((item) => item.name)) };
    }, backup);
    expect(result).toEqual({ updated: 0, replays: [['Plasma overheats']] });
    expect(await restored.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
    await restored.close();
  }
});

test('compares two saved builds without changing Unit A and previews rule and odds breakpoints', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const library = page.getByRole('dialog', { name: 'Saved builds' });
    const openLibrary = () => page.getByRole('button', { name: 'Saved builds' }).tap();
    const openComparison = async (unit) => {
      await page.goto(`${baseURL}/?a=${unit}&b=ork-boyz&m=both&dist=10.5`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
      await page.locator('#quickCompare > summary').tap();
      await expect(page.locator('#quickCompare')).toHaveJSProperty('open', true);
    };
    for (const [unit, name] of [['we-angron', 'Melee pressure'], ['sm-eradicator-squad', 'Melta team'], ['sm-intercessor-squad', 'Intercessor mirror']]) {
      await openComparison(unit);
      await page.getByRole('button', { name: 'Pin Unit A' }).tap();
      await openLibrary();
      await library.getByLabel('Name').fill(name);
      await library.getByRole('button', { name: 'Save build', exact: true }).tap();
      await expect(library.getByText(name, { exact: true })).toBeVisible();
      await library.getByRole('button', { name: 'Close' }).tap();
    }
    await openComparison('sm-intercessor-squad');
    await page.getByLabel('Amount', { exact: true }).fill('2');
    const liveOdds = await page.locator('#targetOddsResult').innerText();
    await openLibrary();
    await library.getByRole('listitem').filter({ hasText: 'Melee pressure' }).getByRole('button', { name: 'Use as pin' }).tap();
    await openLibrary();
    await library.getByRole('listitem').filter({ hasText: 'Melta team' }).getByRole('button', { name: 'Use as second build' }).tap();
    const output = page.locator('#quickCompareResult');
    await expect(output).toContainText('Melee pressure');
    await expect(output).toContainText('Melta team');
    await output.getByText('What changed', { exact: false }).tap();
    await expect(output).toContainText('Models 1 → 3');
    await expect(output).toContainText(/Points \d+ → \d+/);
    await output.getByText('Damage distribution', { exact: true }).tap();
    const distribution = output.getByRole('table', { name: 'Damage distribution by outcome' });
    await expect(distribution.getByRole('row', { name: 'Zero damage' })).toBeVisible();

    await page.locator('#quickCompareSweep > summary').tap();
    const matchupRange = page.getByRole('button', { name: 'Preview 10.5 inches', exact: true });
    await expect(matchupRange.locator('..')).toContainText('Matchup distance');
    const lead = page.locator('#quickCompareLeadChanges').getByRole('button', { name: /Second leads/ }).first();
    await expect(lead).toBeVisible();
    const leadRange = await lead.getAttribute('data-sweep-range');
    await lead.tap();
    await expect(page.getByLabel('Range preview')).toHaveValue(leadRange);
    await page.locator('#quickCompareBreakpoints > summary').tap();
    const breakpoints = page.locator('#quickCompareBreakpointList');
    await expect(breakpoints).toContainText('Melta Rifle loses Melta past 9″');
    await breakpoints.getByRole('button', { name: 'Preview breakpoint at 10 inches' }).tap();
    await expect(page.getByLabel('Range preview')).toHaveValue('10');
    await breakpoints.getByRole('button', { name: 'Preview breakpoint at 19 inches' }).tap();
    await expect(distribution.getByRole('row', { name: 'Zero damage' }).getByRole('cell').last()).toHaveText('100%');
    await expect(page.locator('#mobileArenaAttacker')).toHaveValue('sm-intercessor-squad');
    await expect(page.locator('#targetOddsResult')).toHaveText(liveOdds);
    await page.getByRole('button', { name: 'Use live Unit A' }).tap();
    await expect(output).toContainText('Intercessor Squad');
    await expect(breakpoints).toContainText('Rapid Fire past 12″');
    await page.getByRole('button', { name: 'Reset range' }).tap();
    await expect(page.getByLabel('Range preview').locator('option[value="19"]')).toHaveCount(0);
    const oddsTable = output.getByRole('table', { name: 'Builds against current Unit B' });
    await expect(oddsTable.getByRole('columnheader', { name: 'Current' })).toBeVisible();
    await openLibrary();
    await expect(library.getByRole('listitem').filter({ hasText: 'Melee pressure' }).getByRole('button', { name: 'Use as pin' }))
      .toHaveAttribute('aria-pressed', 'true');
    await library.getByRole('listitem').filter({ hasText: 'Intercessor mirror' }).getByRole('button', { name: 'Use as second build' }).tap();
    await expect(oddsTable.getByRole('columnheader', { name: 'Second' })).toBeVisible();
    await expect(output).toContainText('Intercessor mirror');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('resumes saved replays offline and edits sorted bookmarks with combined filters', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/?a=sm-hellblasters&b=ork-boyz&m=both`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    const charge = page.locator('#btnToggleCharge');
    if (!(await charge.getAttribute('class')).split(' ').includes('on')) await charge.tap();
    await page.evaluate(() => { Math.random = () => 0; });
    await page.locator('#btnRollDice').tap();
    await page.locator('#btnArenaSkip').tap();
    await page.locator('#arenaTimeline > summary').tap();
    await page.locator('#arenaReplayBookmarks > summary').tap();
    const bookmarks = page.getByRole('list', { name: 'Replay bookmarks' });
    const save = async (name) => {
      await page.getByLabel('Bookmark name').fill(name);
      await page.getByRole('button', { name: 'Save current moment' }).tap();
      await expect(bookmarks.getByText(name, { exact: true })).toBeVisible();
    };
    await save('Later charge');
    await page.getByLabel('Highlights').selectOption('hazardous');
    const side = page.getByLabel('Replay side');
    const weapon = page.getByLabel('Replay weapon');
    const event = page.getByLabel('Jump to event');
    await side.selectOption('B');
    await expect(event).toBeDisabled();
    await side.selectOption('A');
    const plasma = weapon.locator('option').filter({ hasText: /Plasma Incinerator.*Supercharge/i });
    await weapon.selectOption(await plasma.getAttribute('value'));
    const selectedWeapon = await weapon.inputValue();
    await side.selectOption('B');
    await expect(weapon).toHaveValue(selectedWeapon);
    await expect(event).toBeDisabled();
    await side.selectOption('A');
    await event.selectOption({ index: 1 });
    await expect(page.locator('#arenaDiceConsole .hm-row-new')).toContainText('HAZARD');
    await save('Earlier plasma');
    await expect(bookmarks.getByRole('listitem').first()).toContainText('Earlier plasma');
    await page.getByLabel('Bookmark order').selectOption('added');
    await expect(bookmarks.getByRole('listitem').first()).toContainText('Later charge');

    await bookmarks.getByRole('button', { name: 'Edit bookmark Earlier plasma' }).tap();
    await page.getByLabel('Bookmark name').fill('Edited plasma');
    await page.getByLabel('Note', { exact: true }).fill('Track the Hazardous dice.');
    await page.getByRole('button', { name: 'Save changes' }).tap();
    await expect(bookmarks).toContainText('Track the Hazardous dice.');
    const position = await page.locator('#arenaTimelineCurrent').innerText();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const library = page.getByRole('dialog', { name: 'Replay library' });
    const openLibrary = async () => {
      const presets = page.locator('#arenaPresets');
      if (!await presets.evaluate((details) => details.open)) await presets.locator('summary').tap();
      await page.getByRole('button', { name: 'Replay library' }).tap();
    };
    await openLibrary();
    await library.getByRole('button', { name: 'Resume', exact: true }).tap();
    await expect(page.locator('#arenaTimelineCurrent')).toHaveText(position);
    await expect(page.locator('#arenaDiceConsole .hm-row-new')).toContainText('HAZARD');
    await page.locator('#arenaTimeline > summary').tap();
    await page.getByLabel('Highlights').selectOption('result');
    await page.getByRole('button', { name: 'Clear filters' }).tap();
    await expect(page.getByLabel('Highlights')).toHaveValue('all');
    await expect(page.getByLabel('Replay weapon')).toHaveValue('');
    await expect(page.locator('#arenaTimelineCurrent')).toHaveText(position);
    await page.locator('#arenaReplayBookmarks > summary').tap();
    await expect(bookmarks).toContainText('Edited plasma');
    await openLibrary();
    await library.getByRole('button', { name: 'Start over', exact: true }).tap();
    await expect(page.locator('#arenaTimelineCurrent')).toHaveText('Start of battle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
  }
});

test('saves a complete mobile comparison with chart range, goal, and defender shortlist', async ({ browser, baseURL }) => {
  const touch = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true };
  const page = await browser.newPage(touch);
  const restored = await browser.newPage(touch);
  try {
    await page.goto(`${baseURL}/?a=sm-eradicator-squad&b=ork-boyz&m=both&dist=9`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    await page.locator('#quickCompare > summary').tap();
    await page.getByRole('button', { name: 'Pin Unit A' }).tap();
    await page.locator('#mobileArenaAttacker').selectOption('sm-hellblasters');
    await page.getByLabel('Goal', { exact: true }).selectOption('slain');
    await page.getByLabel('Amount', { exact: true }).fill('2');
    await page.locator('#quickCompareTargets > summary').tap();
    await page.getByRole('button', { name: 'Add live Unit B' }).tap();
    await page.getByLabel('Find a defender').fill('Redemptor');
    await page.getByLabel('Catalog defender').selectOption('sm-redemptor-dreadnought');
    await page.getByRole('button', { name: 'Add defender', exact: true }).tap();
    const shortlist = page.getByRole('table', { name: 'Defender shortlist odds' });
    await expect(shortlist.getByRole('columnheader', { name: 'Lead' })).toBeVisible();
    await expect(shortlist.locator('caption')).toContainText('At least 2 models slain');
    await expect(shortlist.getByRole('row', { name: /Redemptor/ }).getByRole('cell').first()).toHaveText(/%/);
    const ranks = page.locator('#quickCompareTargetRanking');
    await expect(ranks.getByRole('listitem')).toHaveCount(2);
    await page.getByLabel('Amount', { exact: true }).fill('0');
    await expect(ranks).toContainText('Both builds tied');
    await expect(ranks.getByText('2 defenders tied for weakest')).toHaveCount(2);
    await page.getByLabel('Amount', { exact: true }).fill('2');
    const weakest = ranks.getByRole('button', { name: /^Pinned weakest/ });
    const weakestName = (await weakest.innerText()).split(' · ')[1];
    await weakest.tap();
    await expect(page.locator('#quickCompareTargetName')).toContainText(weakestName);
    const defenderOdds = page.getByRole('table', { name: 'Selected defender odds' });
    await expect(defenderOdds.getByRole('row', { name: /At least 2 models slain/ })).toBeVisible();
    await page.getByLabel('Damage benchmark').fill('0');
    const guaranteed = defenderOdds.getByRole('row', { name: /At least 0 damage/ });
    await expect(guaranteed.getByRole('cell').first()).toHaveText('100%');
    await expect(guaranteed).toContainText('Both meet the benchmark');
    const originalDefender = shortlist.locator('button[data-comparison-target][aria-pressed="true"]');
    await expect(shortlist.locator('tr[data-selected-defender]')).toHaveCount(1);
    const originalIndex = await originalDefender.getAttribute('data-comparison-target');
    const otherDefender = shortlist.locator(`button[data-comparison-target]:not([data-comparison-target="${originalIndex}"])`);
    await otherDefender.tap();
    await expect(page.getByLabel('Damage benchmark')).toHaveValue('');
    await page.getByLabel('Damage benchmark').fill('4');
    await shortlist.locator(`button[data-comparison-target="${originalIndex}"]`).tap();
    await expect(page.getByLabel('Damage benchmark')).toHaveValue('0');
    await expect(page.locator('#quickCompareContext')).toContainText('At least 2 models slain');
    await expect(shortlist.getByRole('row', { name: /Redemptor/ })).toContainText('Catalog');
    await expect(shortlist.getByRole('row', { name: /Boyz/ })).toContainText('Unit B snapshot');
    await shortlist.getByRole('button', { name: /Redemptor/, exact: false }).first().tap();
    await expect(page.locator('#quickCompareTargetName')).toContainText('Redemptor Dreadnought');
    await expect(page.locator('#mobileArenaDefender')).toHaveValue('ork-boyz');

    await page.locator('#quickCompareSweep > summary').tap();
    await expect(page.locator('#quickCompareSweepStatus')).toContainText('trials per build');
    const chart = page.locator('#quickCompareRangeChart');
    await expect(chart).toBeVisible();
    const bounds = await chart.boundingBox();
    await chart.tap({ position: { x: Math.floor(bounds.width * 0.45), y: 36 } });
    const chosenRange = await page.getByLabel('Range preview').inputValue();
    expect(Number(chosenRange)).toBeGreaterThan(0);
    await expect(page.locator('#quickCompareChartSelection')).toContainText(`${chosenRange}″ · Pinned`);
    await page.locator('#quickCompareSweepResult table').evaluate((table) => table.scrollIntoView({ block: 'start' }));
    const comparisonContext = page.locator('#quickCompareContext');
    await expect(comparisonContext).toBeInViewport();
    expect((await comparisonContext.boundingBox()).y).toBeLessThan(5);
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(comparisonContext).toHaveCSS('position', 'static');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(568);
    await expect(page.locator('#quickCompareChartSelection')).toContainText(`${chosenRange}″ · Pinned`);
    await page.setViewportSize(touch.viewport);
    await page.getByLabel('Damage benchmark').fill('7');
    await page.getByText('Damage and efficiency', { exact: true }).tap();
    await expect(page.getByText('Models slain / 100 pts', { exact: true })).toBeVisible();
    await expect(page.locator('details[data-compare-detail="metrics"]')).toContainText('Redemptor Dreadnought');
    await page.evaluate(() => window.W40K_ENGINE.setCoreRuleOverrides({ coverMode: 'save+1' }));
    await page.getByRole('button', { name: 'Saved comparisons', exact: true }).tap();
    const library = page.getByRole('dialog', { name: 'Saved comparisons' });
    await library.getByLabel('Name').fill('Tournament rounds');
    await library.getByRole('button', { name: 'Save comparison', exact: true }).tap();
    await expect(library.getByText('Tournament rounds', { exact: true })).toBeVisible();
    const backup = await page.evaluate(() => window.W40K_APP_SHARE.exportFullProfileBackup());
    expect(backup.summary.comparisons).toBe(1);
    expect(backup.arenaComparisons[0].value.targets).toHaveLength(2);
    expect(backup.arenaComparisons[0].value.ruleOverrides.coverMode).toBe('save+1');
    expect(backup.arenaLibrary.some((item) => item.kind === 'comparison')).toBe(false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#quickCompareSweep')).toHaveJSProperty('open', true);
    await expect(page.getByLabel('Range preview')).toHaveValue(chosenRange);
    await expect(page.getByLabel('Damage benchmark')).toHaveValue('7');
    await expect(page.getByText('Models slain / 100 pts', { exact: true })).toBeVisible();

    await restored.goto(`${baseURL}/?a=we-angron&b=tau-broadside&m=shooting`, { waitUntil: 'domcontentloaded' });
    const invalidBackup = structuredClone(backup);
    invalidBackup.arenaComparisons[0].value.targets[0].options = [];
    await expect(restored.evaluate((data) => window.W40K_APP_SHARE.restoreFullProfileBackup(data), invalidBackup))
      .rejects.toThrow('The backup has an invalid saved comparison.');
    await restored.evaluate((data) => window.W40K_APP_SHARE.restoreFullProfileBackup(data), backup);
    const liveRules = await restored.evaluate(() => window.W40K_ENGINE.getActiveCoreRuleOverrides());
    await restored.evaluate(() => {
      const post = Worker.prototype.postMessage;
      window.comparisonRuleRequests = [];
      Worker.prototype.postMessage = function (data, ...args) {
        if (data?.comparisonVolley || data?.sweep) window.comparisonRuleRequests.push(data.ruleOverrides?.coverMode);
        return post.call(this, data, ...args);
      };
    });
    await restored.waitForFunction(() => navigator.serviceWorker.controller);
    await restored.context().setOffline(true);
    await restored.locator('#quickCompare > summary').tap();
    await restored.getByRole('button', { name: 'Saved comparisons', exact: true }).tap();
    await restored.getByRole('dialog', { name: 'Saved comparisons' }).getByRole('button', { name: 'Open', exact: true }).tap();
    await expect(restored.locator('#quickCompareSetupName')).toHaveText('Tournament rounds');
    await expect(restored.locator('#quickCompareSavedRules')).toBeVisible();
    await expect(restored.locator('#quickCompareTargetName')).toContainText('Redemptor Dreadnought');
    await expect(restored.getByLabel('Comparison goal')).toHaveValue('slain');
    await expect(restored.getByLabel('Comparison amount')).toHaveValue('2');
    await expect(restored.getByLabel('Range preview')).toHaveValue(chosenRange);
    await expect(restored.locator('#quickCompareResult')).toContainText('Eradicator Squad');
    await expect(restored.locator('#quickCompareResult')).toContainText('Hellblaster Squad');
    expect(await restored.evaluate(() => window.comparisonRuleRequests)).toContain('save+1');
    expect(await restored.evaluate(() => window.W40K_ENGINE.getActiveCoreRuleOverrides())).toEqual(liveRules);
    await expect(restored.locator('#mobileArenaDefender')).toHaveValue('tau-broadside');
    const liveAmount = await restored.getByLabel('Amount', { exact: true }).inputValue();
    await restored.getByLabel('Comparison amount').fill('3');
    await expect(restored.getByRole('row', { name: /At least 3 models slain/ })).toBeVisible();
    await expect(restored.getByLabel('Amount', { exact: true })).toHaveValue(liveAmount);
    await restored.locator('#quickCompareTargets > summary').tap();
    await restored.getByRole('button', { name: 'Use matchup defender' }).tap();
    await expect(restored.locator('#quickCompareTargetName')).toContainText('Boyz');
    expect(await restored.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
    await restored.close();
  }
});

test('saves the first bookmarked position, edits the right duplicate, and resumes the final result', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(`${baseURL}/?a=we-angron&b=ork-boyz&m=fighting`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    await page.evaluate(() => {
      Math.random = () => 0.99;
      const arena = window.W40K_ARENA.BattlefieldArena.prototype;
      const play = arena.play;
      arena.play = function () { this.setSpeed(100); return play.call(this); };
      const advance = arena._doAdvance;
      arena._doAdvance = function (...args) {
        advance.apply(this, args);
        if (this.finished) window.finalReplayStep = [this.stepIndex, this.timeline.events.at(-1).steps.length];
      };
    });
    await page.locator('#btnRollDice').tap();
    await page.locator('#btnArenaSkip').tap();
    await page.locator('#arenaTimeline > summary').tap();
    await page.locator('#arenaReplayBookmarks > summary').tap();
    const list = page.getByRole('list', { name: 'Replay bookmarks' });
    const save = async (name) => {
      await page.getByLabel('Bookmark name').fill(name);
      await page.getByRole('button', { name: 'Save current moment' }).tap();
      await expect(page.getByLabel('Bookmark name')).toHaveValue('');
    };
    await save('Duplicate');
    await page.locator('#arenaPresets > summary').tap();
    const library = page.getByRole('dialog', { name: 'Replay library' });
    await page.getByRole('button', { name: 'Replay library' }).tap();
    await expect(library.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
    await library.getByRole('button', { name: 'Close' }).tap();

    await save('Between');
    await save('Duplicate');
    await list.getByRole('button', { name: 'Edit bookmark Duplicate' }).last().tap();
    await page.getByLabel('Bookmark name').fill('Last edited');
    await page.getByRole('button', { name: 'Save changes' }).tap();
    await expect(list.locator('li strong')).toHaveText(['Duplicate', 'Between', 'Last edited']);
    await expect(list.getByRole('button', { name: 'Edit bookmark Last edited' })).toBeFocused();

    await page.locator('#btnArenaPlay').tap();
    const result = await page.waitForFunction(() => window.finalReplayStep);
    const [step, expected] = await result.jsonValue();
    expect(step).toBe(expected);
    await page.getByRole('button', { name: 'Replay library' }).tap();
    await library.getByRole('button', { name: 'Resume', exact: true }).tap();
    await expect(page.locator('#arenaTimelineCurrent')).toContainText('Resolved');
  } finally {
    await page.close();
  }
});

test('uses dice-only view, inspects event results, and shares a replay segment on a phone', async ({ browser, baseURL }) => {
  const touch = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true };
  const page = await browser.newPage(touch);
  const viewer = await browser.newPage(touch);
  try {
    await page.goto(`${baseURL}/?a=sm-hellblasters&b=ik-knight-paladin&m=both`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#targetOddsResult')).toContainText('simulated trials');
    await page.evaluate(() => {
      let seed = 20261231;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const arena = window.W40K_ARENA.BattlefieldArena.prototype;
      const setMatchup = arena.setMatchup;
      arena.setMatchup = function (matchup) {
        window.rolledTimeline = matchup.timeline;
        window.rolledArena = this;
        return setMatchup.call(this, matchup);
      };
    });
    await page.locator('#btnDiceOnly').tap();
    await expect(page.locator('#btnDiceOnly')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#arenaCanvas')).toBeHidden();
    await expect(page.getByRole('meter', { name: 'Unit B wounds' })).toBeVisible();
    await page.locator('#btnRollDice').tap();
    const fight = await page.evaluate(() => {
      const arena = window.rolledArena;
      const index = arena.timeline.events.findIndex((event) => event.phase === 'fighting');
      if (index >= 0) arena.jumpToEvent(index, arena.timeline.events[index].steps.length - 1);
      return index;
    });
    expect(fight).toBeGreaterThanOrEqual(0);
    await page.locator('#btnArenaStep').tap();
    expect(await page.evaluate(() => [
      window.rolledArena.engageLerp, window.rolledArena.sparks.length, window.rolledArena.floatTexts.length
    ])).toEqual([1, 0, 0]);
    await page.locator('#btnArenaSkip').tap();
    const { before, after } = await page.evaluate(() => ({
      before: window.rolledTimeline.events[0].snapshotB,
      after: window.rolledTimeline.events[1].snapshotB
    }));
    await page.locator('#arenaTimeline > summary').tap();
    await page.locator('#arenaEventResults > summary').tap();
    const inspect = page.getByRole('button', { name: 'Inspect dice for event 2', exact: true });
    await expect(inspect.locator('..')).toContainText(
      `B · ${before.hp} → ${after.hp} wounds · ${before.models} → ${after.models} models`
    );
    await inspect.tap();
    const inspector = page.getByRole('dialog', { name: 'Dice inspector' });
    await expect(inspector.getByRole('heading', { name: /Event 2 ·/ })).toBeVisible();
    await expect(inspector.getByRole('term').filter({ hasText: 'Attacks' })).toBeVisible();
    await expect(inspector.locator('.arena-inspector-dice li').first()).toBeVisible();
    await inspector.getByText('Attack bottleneck', { exact: true }).tap();
    const woundRolls = await page.evaluate(() => window.rolledTimeline.events[1].steps.find((step) => step.kind === 'wound')?.totalDice);
    if (woundRolls) await expect(inspector.getByRole('button', { name: 'Inspect hits that failed to wound' })).toContainText(`of ${woundRolls}`);
    await inspector.getByRole('button', { name: 'Inspect missed attacks' }).tap();
    const rollPhase = inspector.locator('[data-inspector-step] > summary:focus');
    await expect(rollPhase).toContainText('HIT');
    await rollPhase.locator('..').getByRole('button', { name: /^Explain HIT/ }).first().tap();
    await expect(inspector.locator('.arena-inspector-reason:visible')).toContainText('Passing faces after rules and modifiers');
    await inspector.getByText('Rolls vs expected by phase', { exact: true }).tap();
    await expect(inspector.locator('.arena-phase-odds dd').first()).toContainText('expected');
    await page.evaluate(() => {
      window.eventCardLines = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        if (this.canvas.width === 720 && this.canvas.height === 620) window.eventCardLines.push(value);
        return fill.call(this, value, ...args);
      };
    });
    const [eventCard] = await Promise.all([
      page.waitForEvent('download'), inspector.getByRole('button', { name: 'Download event card' }).tap()
    ]);
    const eventPng = await readFile(await eventCard.path());
    expect([eventPng.readUInt32BE(16), eventPng.readUInt32BE(20)]).toEqual([720, 620]);
    expect(await page.evaluate(() => window.eventCardLines.join(' '))).toContain('Passing faces after rules and modifiers');
    await inspector.getByLabel('Show dice').selectOption('hazardous');
    await expect(inspector.getByRole('status').filter({ hasText: /of \d+ recorded dice match/ })).toBeVisible();
    await inspector.getByLabel('Show dice').selectOption('all');
    await inspector.getByRole('button', { name: 'Previous event' }).tap();
    await expect(inspector.getByRole('heading', { name: /Event 1 ·/ })).toBeVisible();
    await inspector.getByRole('button', { name: 'Close inspector' }).tap();
    await expect(inspect).toBeInViewport();
    await expect(inspect).toBeFocused();
    await inspect.tap();
    await inspector.getByRole('button', { name: 'Jump to playback' }).tap();
    await expect(page.locator('#arenaTimelineCurrent')).toContainText('Event 2');
    const dice = page.locator('#arenaDiceConsole .hm-row-new details[open]');
    await expect(dice.locator('.hm-die').first()).toBeVisible();
    await expect(dice.locator('summary').first()).toBeFocused();
    await page.locator('#arenaReplayMoments > summary').tap();
    const moments = page.locator('#arenaMomentDifference');
    await page.getByLabel('Earlier moment').selectOption('event-0');
    await page.getByLabel('Later moment').selectOption('event-1');
    await expect(moments.locator('div').last()).toContainText(`${before.hp} → ${after.hp} wounds`);
    const phases = page.getByRole('table', { name: 'Replay phase comparison' });
    await expect(phases).toBeVisible();
    const phaseJump = phases.getByRole('button', { name: 'Inspect later hits rolls' });
    await phaseJump.tap();
    await expect(inspector.locator('[data-inspector-step] > summary:focus')).toContainText('HIT');
    await page.setViewportSize({ width: 568, height: 320 });
    expect((await inspector.locator('.arena-inspector-body').boundingBox()).height).toBeGreaterThan(80);
    await expect(inspector.locator('#arenaInspectorPosition')).toContainText('Event 2');
    await inspector.getByRole('button', { name: 'Close inspector' }).tap();
    await expect(phaseJump).toBeFocused();
    await page.setViewportSize(touch.viewport);
    await phaseJump.tap();
    const phaseStep = Number(await inspector.locator('[data-inspector-step] > summary:focus').locator('..').getAttribute('data-inspector-step'));
    await inspector.getByRole('button', { name: 'Jump to playback' }).tap();
    expect(await page.evaluate(() => window.rolledArena.stepIndex)).toBe(phaseStep);
    await page.locator('#arenaReplayBookmarks > summary').tap();
    await page.getByLabel('Bookmark name').fill('Hit phase');
    await page.getByRole('button', { name: 'Save current moment' }).tap();
    const hitBookmark = page.getByLabel('Later moment').locator('option').filter({ hasText: /Bookmark · Hit phase/ });
    await expect(hitBookmark).toHaveCount(1);
    await page.getByLabel('Later moment').selectOption(await hitBookmark.getAttribute('value'));
    await expect(phases.getByRole('row', { name: /^Attacks/ }).getByRole('cell').last()).toHaveText(/[1-9]/);
    await expect(phases.getByRole('button', { name: 'Inspect later damage dealt rolls' })).toHaveCount(0);
    await page.getByLabel('Earlier moment').selectOption('event-1');
    await page.getByLabel('Later moment').selectOption('event-0');
    await expect(moments).toContainText('Choose an earlier moment');
    await page.getByRole('button', { name: 'Swap moments' }).tap();
    await expect(page.getByLabel('Earlier moment')).toHaveValue('event-0');
    await expect(moments.locator('div').last()).toContainText(`${before.hp} → ${after.hp} wounds`);
    await page.locator('#arenaReplayExpected > summary').tap();
    await expect(page.locator('#arenaReplayExpectedResult')).toContainText('damage dealt');
    await expect(page.locator('#arenaReplayExpectedResult')).toContainText('16,000 simulations');

    const damageEvent = await page.evaluate(() => window.rolledTimeline.events.findIndex((event) => event.damageDealt > 0 &&
      event.steps.some((step) => step.kind === 'damage' && step.dice.length)));
    expect(damageEvent).toBeGreaterThanOrEqual(0);
    await page.locator('#arenaReplayStretches > summary').tap();
    await page.getByLabel('End of stretch A').selectOption(String(damageEvent));
    await page.getByLabel('Start of stretch A').selectOption(String(damageEvent));
    const stretch = page.getByRole('table', { name: 'Replay stretch comparison' });
    const otherSide = await page.evaluate((index) => window.rolledTimeline.events[index].side === 'A' ? 'B' : 'A', damageEvent);
    await page.getByLabel('Acting unit').selectOption(otherSide);
    await expect(stretch.getByRole('row', { name: /Events included/ }).getByRole('cell').first()).toHaveText('None match');
    await page.getByLabel('Acting unit').selectOption('');
    await stretch.getByRole('button', { name: 'Show stretch A damage dealt events' }).tap();
    await expect(page.getByLabel('Contributing event')).toHaveValue(String(damageEvent));
    await page.getByRole('button', { name: 'Inspect contributing event' }).tap();
    await inspector.locator('[data-inspector-step] > summary').filter({ hasText: /^DAMAGE/ }).tap();
    await inspector.getByRole('button', { name: /^Explain DAMAGE/ }).first().tap();
    const trace = inspector.getByRole('region', { name: 'Attack trace' });
    await expect(trace).toContainText('damage applied');
    await trace.getByRole('button', { name: /^Hit/ }).tap();
    await expect(inspector.locator('.arena-inspector-die:focus')).toHaveAccessibleName(/^Explain (HIT|TORRENT)/);
    await inspector.getByRole('button', { name: 'Back to damage trace' }).tap();
    await expect(trace).toBeVisible();
    await expect(inspector.locator('.arena-inspector-die:focus')).toHaveAccessibleName(/^Explain DAMAGE/);
    await inspector.getByRole('button', { name: 'Close inspector' }).tap();
    await inspect.tap();
    await inspector.getByLabel('Show dice').selectOption('rerolls');
    await expect(inspector.getByRole('button', { name: 'Previous event' })).toBeEnabled();
    await inspector.getByRole('button', { name: 'Close inspector' }).tap();

    await page.locator('#arenaReplayClip > summary').tap();
    await page.getByLabel('Last event').selectOption('1');
    const mainPosition = await page.locator('#arenaTimelineCurrent').innerText();
    await page.getByRole('button', { name: 'Preview segment', exact: true }).tap();
    const preview = page.getByRole('dialog', { name: 'Segment preview' });
    await expect(preview).toContainText('Segment start → end');
    await preview.getByRole('button', { name: 'Play preview' }).tap();
    await expect(preview.getByRole('heading', { name: /Event 2 ·/ })).toBeVisible();
    await expect(preview.getByRole('button', { name: 'Next event' })).toBeDisabled();
    await preview.getByRole('button', { name: 'Close inspector' }).tap();
    await expect(page.locator('#arenaTimelineCurrent')).toHaveText(mainPosition);
    await page.getByLabel('First event').selectOption('1');
    await page.getByLabel('Last event').selectOption('0');
    const prepare = page.getByRole('button', { name: 'Prepare segment' });
    await prepare.tap();
    await expect(page.locator('#arenaReplayClipStatus')).toContainText('at or after the first event');
    await page.getByLabel('Last event').selectOption('1');
    await expect(page.locator('#arenaReplayClipCount')).toHaveText('1 event selected');
    await expect(page.locator('#arenaReplayClipStatus')).toBeEmpty();
    await page.getByRole('button', { name: 'Preview segment', exact: true }).tap();
    await preview.getByRole('button', { name: 'Prepare segment' }).tap();
    await expect(page.locator('#arenaReplayShareNote')).toContainText('events 2–2');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download replay' }).tap()
    ]);
    const file = await download.path();
    const payload = JSON.parse(await readFile(file, 'utf8'));
    expect(payload.timeline.events).toHaveLength(1);
    expect(payload.timeline.clipStart).toBe(2);
    expect(payload.timeline.initialB.hp).toBe(before.hp);
    expect(payload.timeline.remHpB).toBe(after.hp);
    expect(payload.benchmark).toBeUndefined();
    expect(payload.bookmarks ?? []).toEqual([]);

    const link = page.getByRole('textbox', { name: 'Replay link' });
    if (await link.isVisible()) {
      const target = new URL(`${baseURL}/`);
      target.hash = new URL(await link.inputValue()).hash;
      await viewer.goto(target.href, { waitUntil: 'domcontentloaded' });
      await expect(viewer.locator('#arenaReplayVersion')).toContainText('Segment · Events 2–2');
    } else {
      await viewer.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    }
    await viewer.locator('#inpArenaReplayFile').setInputFiles(file);
    await expect(viewer.locator('#arenaReplayVersion')).toContainText('Segment · Events 2–2');
    await expect(viewer.locator('.hm-step-counter')).toHaveText('Event 2 · Segment');
    const meter = viewer.getByRole('meter', { name: 'Unit B wounds' });
    await expect(meter).toHaveAttribute('aria-valuenow', String(before.hp));
    await viewer.locator('#btnArenaSkip').tap();
    await expect(meter).toHaveAttribute('aria-valuenow', String(after.hp));
    await expect(viewer.locator('[data-field-weapon]')).toHaveText('End of segment');
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#btnDiceOnly')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#arenaPresets > summary').tap();
    await page.getByRole('button', { name: 'Replay library' }).tap();
    await page.getByRole('button', { name: 'Resume dice inspector', exact: true }).tap();
    await expect(inspector.getByLabel('Show dice')).toHaveValue('rerolls');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(inspector.getByLabel('Show dice')).toHaveValue('rerolls');
    await expect(inspector.getByRole('button', { name: 'Previous event' })).toBeEnabled();
  } finally {
    await page.close();
    await viewer.close();
  }
});

test('previews what-if conditions, marks threshold ranges, and exchanges one comparison', async ({ browser, baseURL }) => {
  const touch = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true };
  const page = await browser.newPage(touch);
  const restored = await browser.newPage(touch);
  try {
    await page.goto(`${baseURL}/?a=sm-eradicator-squad&b=ik-knight-paladin&m=both&dist=12.5`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage;
      window.whatIfRequests = [];
      window.rangeRefinements = [];
      window.rangeBatch = [];
      Worker.prototype.postMessage = function (data, ...args) {
        const options = data?.comparisonVolley?.options;
        if (options) window.whatIfRequests.push([
          options.defender.inCover, options.charge.reroll, options.charge.enabled, options.defender.woundedFirstModelHp
        ]);
        if (data.sweep?.length === 2 && data.sweep[0].volley.trials === 12000) {
          window.rangeBatch.push(data.sweep.map(({ volley }) => volley.options.combatDistance));
          const receive = this.onmessage;
          const pending = [];
          let released = false;
          window.finishRangeBatch = () => {
            released = true;
            pending.splice(0).forEach(receive);
          };
          this.onmessage = (event) => {
            if (event.data.sweepRow) event.data.sweepRow.pinned.distributions.damage.cdfAtLeast[1] = 0.8;
            if (released || event.data.sweepRow?.index === 0) receive(event);
            else pending.push(event);
          };
        } else if (data.sweep?.length > 2) {
          const receive = this.onmessage;
          this.onmessage = (event) => {
            if (event.data.sweepRow) {
              const { index, pinned, current } = event.data.sweepRow;
              pinned.distributions.damage.cdfAtLeast[1] = index === data.sweep.length - 1 ? 1 : [1, 2].includes(index) ? 0.75 : 0.5;
              current.distributions.damage.cdfAtLeast[1] = index === 1 ? 0.9 : index === 2 ? 0.74975 : 0.5;
            }
            receive(event);
          };
        } else if (data.sweep?.length === 1 && data.sweep[0].volley.trials > 4000) {
          window.rangeRefinements.push(data.sweep[0].volley.trials);
          if (window.rangeBatch.length) window.resumedRange = data.sweep[0].volley.options.combatDistance;
          const receive = this.onmessage;
          this.onmessage = (event) => {
            if (event.data.sweepRow) event.data.sweepRow.pinned.distributions.damage.cdfAtLeast[1] = window.rangeBatch.length ? 0.8 : 0.99;
            receive(event);
          };
        }
        return post.call(this, data, ...args);
      };
    });
    const liveOdds = page.locator('#targetOddsResult');
    await expect(liveOdds).toContainText('simulated trials');
    await page.locator('#quickCompare > summary').tap();
    await expect(page.locator('#quickCompare')).toHaveJSProperty('open', true);
    await page.getByRole('button', { name: 'Pin Unit A' }).tap();
    await page.locator('#mobileArenaAttacker').selectOption('sm-hellblasters');
    await page.getByLabel('Amount', { exact: true }).fill('2');
    await expect(liveOdds).toContainText('simulated trials');
    const liveText = await liveOdds.innerText();
    await page.locator('#quickCompareWhatIf > summary').tap();
    await page.locator('#quickCompareCover').selectOption('on');
    await page.locator('#quickCompareReroll').selectOption('on');
    await page.locator('#quickCompareWounds').fill('0');
    await expect(page.locator('#quickCompareWoundsError')).toBeVisible();
    await expect(page.locator('#btnDownloadComparison')).toBeDisabled();
    await page.locator('#quickCompareWounds').fill('999');
    await expect(page.locator('#quickCompareWhatIfStatus')).toContainText('Limited to the defender’s wounds per model');
    await page.locator('#quickCompareWounds').fill('5');
    await expect(page.locator('#quickCompareWhatIfStatus')).toContainText('Select a range with a charge roll');
    await page.getByLabel('Range preview').selectOption('9');
    await page.waitForFunction(() => window.whatIfRequests.some(
      ([cover, reroll, charge, wounds]) => cover && reroll && charge && wounds === 5
    ));
    await expect(page.locator('#quickCompareWhatIfStatus')).toContainText('Charge reroll on');
    await expect(liveOdds).toHaveText(liveText, { useInnerText: true });

    await page.locator('#quickCompareSweep > summary').tap();
    await expect(page.locator('#quickCompareSweepStatus')).toContainText('trials per build');
    await expect(page.getByRole('region', { name: 'Range finder' })).toContainText('Set an odds threshold');
    await page.getByRole('button', { name: 'Preview pinned best sample' }).tap();
    const threshold = page.locator('#quickCompareThreshold');
    await threshold.fill('101');
    await expect(page.locator('#quickCompareThresholdError')).toBeVisible();
    await expect(page.locator('#btnDownloadComparisonCard')).toBeDisabled();
    await threshold.fill('0');
    const sweep = page.locator('#quickCompareSweepResult');
    const rows = await sweep.locator('tbody tr').count();
    expect(rows).toBeGreaterThan(1);
    await expect(sweep.locator('.range-threshold-met')).toHaveCount(rows * 2);
    const farthest = await sweep.locator('tbody tr').last().getByRole('button').getAttribute('data-sweep-range');
    await page.getByRole('button', { name: 'Preview pinned farthest qualifying range' }).tap();
    await expect(page.getByLabel('Range preview')).toHaveValue(farthest);
    await page.getByLabel('Amount', { exact: true }).fill('1');
    await threshold.fill('100');
    await expect(page.locator('#quickCompareThresholdReach')).toContainText('Borderline');
    await expect(page.locator('#quickCompareThresholdReach')).toContainText('No sample meets the threshold at its lower bound');
    await expect(page.locator('#quickCompareBorderlineLegend')).toBeVisible();
    await page.getByRole('button', { name: 'Run more trials at selected range' }).tap();
    await expect(page.locator('#quickCompareRangeConfidenceStatus')).toContainText('16,000 trials per build');
    await expect(page.locator('#quickCompareSweepStatus')).toContainText('1 refined');
    expect(await page.evaluate(() => window.rangeRefinements)).toEqual([12000]);
    await expect(sweep.locator('tbody tr').last().getByRole('cell').first()).toHaveText('99.25%');
    await threshold.fill('75');
    await expect(page.getByRole('button', { name: 'Preview current farthest qualifying range' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Preview current farthest borderline range' })).toBeVisible();
    await page.getByLabel('Refine recommendation ranges first').check();
    await page.getByRole('button', { name: 'Refine 2 borderline ranges' }).tap();
    await expect(page.locator('#quickCompareBatchStatus')).toContainText('1 of 2 distances complete');
    await expect(page.locator('#quickCompareBatchStatus')).toContainText('Now checking');
    await expect(sweep.locator('tbody tr').nth(2).getByRole('cell').first()).toHaveText('78.75%');
    await expect(sweep.locator('tbody tr').nth(1).getByRole('cell').first()).toHaveText('75%');
    await page.getByLabel('Range preview').selectOption('9');
    await threshold.fill('80');
    await expect(page.locator('#quickCompareBatchStatus')).toContainText('75% odds');
    await page.getByRole('button', { name: 'Stop batch' }).tap();
    await page.evaluate(() => window.finishRangeBatch());
    await expect(page.locator('#quickCompareBatchStatus')).toContainText('Stopped after 1 of 2');
    await expect(sweep.locator('tbody tr').nth(1).getByRole('cell').first()).toHaveText('75%');
    await page.getByRole('button', { name: 'Resume 1 unfinished range' }).tap();
    await expect(page.locator('#quickCompareBatchStatus')).toContainText('Refined 1 distance');
    await expect(sweep.locator('tbody tr').nth(1).getByRole('cell').first()).toHaveText('78.75%');
    const resumed = await page.evaluate(() => ({ original: window.rangeBatch[0], range: window.resumedRange }));
    expect(resumed.original).toHaveLength(2);
    expect(resumed.original[0]).toBeGreaterThan(resumed.original[1]);
    expect(resumed.range).toBe(resumed.original[1]);
    await page.getByLabel('Amount', { exact: true }).fill('2');
    await threshold.fill('75');
    await expect(page.locator('#quickCompareThresholdSummary')).toContainText('75% threshold');
    await page.locator('#quickCompareWounds').fill('0');
    await expect(page.locator('#quickCompareThresholdReach')).toBeHidden();
    await expect(page.locator('#quickCompareSweepStatus')).toContainText('Correct the starting wounds');
    await page.locator('#quickCompareWounds').fill('5');
    await page.getByLabel('Range preview').selectOption('12.5');
    await expect(page.locator('#quickCompareRangeExplanation')).toContainText('Outside charge range');
    await page.getByLabel('Range preview').selectOption('9');
    await page.locator('#quickCompareReliable > summary').tap();
    await page.getByLabel('Minimum chance').fill('85');
    const reliable = page.getByRole('table', { name: 'Reliable outcomes' });
    await expect(reliable.locator('caption')).toContainText('85%');
    await expect(reliable.locator('tbody tr')).toHaveCount(2);
    const [chart] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download range chart' }).tap()
    ]);
    const chartPng = await readFile(await chart.path());
    expect([chartPng.readUInt32BE(16), chartPng.readUInt32BE(20)]).toEqual([720, 560]);
    await page.locator('#quickCompareScenarios > summary').tap();
    await page.getByLabel('Range preview').selectOption('48');
    await page.getByLabel('Scenario B charge reroll').selectOption('off');
    await expect(page.locator('#quickCompareScenariosStatus')).toHaveText('Both scenarios use the same conditions.');
    await expect(page.locator('#btnScenarioPrecision')).toBeHidden();
    await page.getByLabel('Range preview').selectOption('9');
    await page.getByLabel('Scenario B distance').fill('241');
    await expect(page.locator('#quickCompareScenariosStatus')).toContainText('1 to 240 inches');
    await expect(page.locator('#btnDownloadComparison')).toBeDisabled();
    await page.getByLabel('Scenario B distance').fill('12');
    await page.getByLabel('Scenario B cover').selectOption('off');
    await page.getByLabel('Scenario B charge reroll').selectOption('off');
    await page.getByLabel('Scenario B first model wounds').fill('2');
    await expect(page.locator('#quickCompareScenariosResult')).toContainText('12″ · Out of cover · 2 W on first model · 11+ charge');
    const scenarioOdds = page.getByRole('table', { name: 'What-if scenario odds' });
    await expect(scenarioOdds.locator('tbody tr')).toHaveCount(2);
    await expect(scenarioOdds.locator('tbody tr').first()).toContainText('pp');
    await expect(scenarioOdds.locator('tbody tr').first()).toContainText('95% interval');
    await page.getByRole('button', { name: 'Run more scenario trials' }).tap();
    await expect(page.locator('#quickCompareScenariosStatus')).toContainText('16,000 trials per build and scenario');
    await page.locator('#scenarioPresets > summary').tap();
    await page.getByLabel('Preset name', { exact: true }).fill('Twelve-inch flank');
    await page.getByRole('button', { name: 'Save Scenario B as preset' }).tap();
    await expect(page.locator('#scenarioPresetStatus')).toContainText('Saved Twelve-inch flank');
    await expect(page.locator('#scenarioPresetDetails')).toContainText('12″ · Out of cover · No charge reroll');
    await page.getByLabel('Scenario B cover').selectOption('on');
    await page.getByRole('button', { name: 'Apply to Scenario B' }).tap();
    await expect(page.getByLabel('Scenario B cover')).toHaveValue('off');
    await expect(liveOdds).toHaveText(liveText, { useInnerText: true });
    await page.setViewportSize({ width: 568, height: 320 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(568);
    await expect(threshold).toHaveValue('75');
    await page.setViewportSize(touch.viewport);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnDownloadComparison').tap()
    ]);
    const file = await download.path();
    const payload = JSON.parse(await readFile(file, 'utf8'));
    expect(payload).toMatchObject({
      format: 'w40k-arena-comparison', schema: 1,
      setup: { whatIf: { cover: 'on', reroll: 'on', wounds: 5 }, range: 9, threshold: 75, reliableChance: 85,
        scenario: { range: 12, cover: 'off', reroll: 'off', wounds: 2 } }
    });
    const [card] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnDownloadComparisonCard').tap()
    ]);
    const png = await readFile(await card.path());
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([880, 540]);

    await restored.goto(`${baseURL}/?a=we-angron&b=tau-broadside&m=shooting`, { waitUntil: 'domcontentloaded' });
    await restored.locator('#quickCompare > summary').tap();
    const comparisonFile = restored.locator('#inpComparisonFile');
    await comparisonFile.setInputFiles({
      name: 'malformed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...payload, schema: 2 }))
    });
    await expect(restored.locator('#comparisonFileStatus')).toContainText('Choose a valid');
    const corrupt = structuredClone(payload);
    corrupt.setup.first.unit.weapons.push(null);
    await comparisonFile.setInputFiles({
      name: 'invalid-build.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(corrupt))
    });
    await expect(restored.locator('#comparisonFileStatus')).toContainText('Choose a valid');
    await comparisonFile.setInputFiles(file);
    await expect(restored.locator('#comparisonFileStatus')).toContainText('added to Saved comparisons');
    await expect(restored.locator('#quickCompareSetupName')).toHaveText(payload.name);
    await expect(restored.locator('#mobileArenaDefender')).toHaveValue('tau-broadside');
    await expect(restored.locator('#quickCompareThreshold')).toHaveValue('75');
    await expect(restored.locator('#quickCompareReliableChance')).toHaveValue('85');
    await restored.locator('#quickCompareScenarios > summary').tap();
    await expect(restored.getByLabel('Scenario B distance')).toHaveValue('12');
    await expect(restored.getByLabel('Scenario B cover')).toHaveValue('off');
    await restored.locator('#quickCompareWhatIf > summary').tap();
    await expect(restored.locator('#quickCompareCover')).toHaveValue('on');
    await expect(restored.locator('#quickCompareReroll')).toHaveValue('on');
    await expect(restored.locator('#quickCompareWounds')).toHaveValue('5');
    await restored.locator('#quickCompareCover').selectOption('off');
    await restored.locator('#btnResetComparisonWhatIf').tap();
    await expect(restored.locator('#quickCompareCover')).toHaveValue('on');
    const backup = await restored.evaluate(() => window.W40K_APP_SHARE.exportFullProfileBackup());
    expect(backup.summary.comparisons).toBe(1);
    expect(await restored.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await page.close();
    await restored.close();
  }
});

test('failed offline saves leave no entry without contents', async ({ page, context }) => {
  await page.goto('/?m=shooting', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const library = window.W40K_ARENA_LIBRARY;
    const saved = { summary: 'Stored while offline' };
    let errorName;
    try {
      await library.save('replay', 'Failed save', saved, () => {});
    } catch (error) {
      errorName = error.name;
    }
    await library.save('replay', 'Complete save', saved, 'offline data');
    const entries = await library.list('replay');
    return { errorName, names: entries.map((entry) => entry.name), data: await library.read('replay', entries[0].id) };
  });
  expect(result).toEqual({ errorName: 'DataCloneError', names: ['Complete save'], data: 'offline data' });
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

  const amount = page.getByLabel('Amount', { exact: true });
  await amount.fill('11');
  await page.getByLabel('Goal', { exact: true }).selectOption('slain');
  await amount.fill('4');
  await page.getByLabel('Goal', { exact: true }).selectOption('damage');
  await expect(amount).toHaveValue('11');
  await page.getByLabel('Goal', { exact: true }).selectOption('slain');
  await expect(amount).toHaveValue('4');
});

test('reviews profile backups on a phone before writing and rejects malformed stores', async ({ browser, baseURL }) => {
  const viewer = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await viewer.goto(baseURL, { waitUntil: 'domcontentloaded' });
    const armiesKey = 'w40k_11th_battle_forge_armies_v1';
    const themeKey = 'w40k_11th_theme';
    const initial = { [armiesKey]: '[]', [themeKey]: 'dark' };
    await viewer.evaluate((stores) => {
      Object.entries(stores).forEach(([key, value]) => localStorage.setItem(key, value));
    }, initial);
    await viewer.locator('#btnShareApp').tap();
    const modal = viewer.locator('#qrShareModal');
    const choose = modal.getByRole('button', { name: 'Choose backup file' });
    const apply = modal.getByRole('button', { name: 'Apply backup' });
    const upload = modal.locator('#inpRestoreFullBackup');
    const status = modal.locator('#qrBackupStatus');
    const uploadBackup = (name, stores) => upload.setInputFiles({
      name, mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'w40k-dice-arena-full-backup-v1', stores }))
    });
    const chooser = viewer.waitForEvent('filechooser');
    await choose.tap();
    expect((await chooser).isMultiple()).toBe(false);
    await uploadBackup('broken-roster.json', { [armiesKey]: '{', [themeKey]: 'light' });
    await expect(status).toContainText('invalid data for Battle Forge armies');
    await expect(apply).toBeHidden();
    expect(await viewer.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), Object.keys(initial)))
      .toEqual(Object.values(initial));

    const legacy = { [themeKey]: 'light', w40k_sfx_enabled_v1: '0', w40k_sfx_volume_v1: '0.25' };
    await uploadBackup('legacy-profile.json', legacy);
    await expect(modal.locator('#qrBackupFileName')).toHaveText('legacy-profile.json');
    await expect(status).toContainText('3 profile stores');
    await expect(apply).toBeEnabled();
    await modal.getByRole('button', { name: 'Discard selection' }).tap();
    await expect(apply).toBeHidden();
    await expect(choose).toBeFocused();
    expect(await viewer.evaluate((key) => localStorage.getItem(key), themeKey)).toBe('dark');
    await uploadBackup('legacy-profile.json', legacy);
    await apply.tap();
    await expect(status).toContainText('Restored 3 data stores');
    await expect(viewer.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(viewer.locator('#btnArenaSfxToggle')).toContainText('Muted');
    await expect(viewer.locator('#rngArenaSfxVol')).toHaveValue('25');
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await viewer.close();
  }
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

  await page.locator('#navBtnArena').click();
  await page.locator('#arenaPresets > summary').click();
  await page.getByRole('button', { name: 'Replay library' }).click();
  const replays = page.getByRole('dialog', { name: 'Replay library' });
  await replays.getByLabel('Name').fill('Portable replay');
  await replays.getByRole('button', { name: 'Save replay', exact: true }).click();
  await expect(replays.getByText('Portable replay', { exact: true })).toBeVisible();
  await replays.getByRole('button', { name: 'Close' }).click();
  await page.locator('#quickCompare > summary').click();
  await page.locator('#btnQuickComparePin').click();
  await page.getByRole('button', { name: 'Saved builds' }).click();
  const builds = page.getByRole('dialog', { name: 'Saved builds' });
  await builds.getByLabel('Name').fill('Portable build');
  await builds.getByRole('button', { name: 'Save build', exact: true }).click();
  await expect(builds.getByText('Portable build', { exact: true })).toBeVisible();
  await builds.getByRole('button', { name: 'Close' }).click();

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
    const backupFile = await download.path();
    await restored.locator('#inpRestoreFullBackup').setInputFiles(backupFile);
    await expect(restored.locator('#qrBackupStatus')).toContainText('1 replay · 1 build');
    await restored.getByRole('button', { name: 'Apply backup' }).click();
    await expect(restored.locator('#qrBackupStatus')).toContainText(/Restored .*1 match/);
    await expect(restored.locator('#qrBackupStatus')).toContainText('1 replay and 1 build added');
    await restored.locator('#inpRestoreFullBackup').setInputFiles(backupFile);
    await restored.getByRole('button', { name: 'Apply backup' }).click();
    await expect(restored.locator('#qrBackupStatus')).toContainText('2 existing Arena saves kept');
    const missingReplayId = await restored.evaluate(async () => {
      const [{ id }] = await window.W40K_ARENA_LIBRARY.list('replay');
      await new Promise((resolve, reject) => {
        const open = indexedDB.open('w40k-arena-library');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('contents', 'readwrite');
          tx.objectStore('contents').delete(['replay', id]);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      return id;
    });
    await restored.locator('#inpRestoreFullBackup').setInputFiles(backupFile);
    await restored.getByRole('button', { name: 'Apply backup' }).click();
    await expect(restored.locator('#qrBackupStatus')).toContainText('1 incomplete Arena save repaired');
    expect(await restored.evaluate((id) => window.W40K_ARENA_LIBRARY.read('replay', id), missingReplayId)).toContain('arena-replay');
    const legacyCounts = await restored.evaluate(async () => {
      const oldBackup = await window.W40K_APP_SHARE.exportFullProfileBackup();
      delete oldBackup.arenaLibrary;
      await window.W40K_APP_SHARE.restoreFullProfileBackup(oldBackup);
      return Promise.all(['replay', 'build'].map(async (kind) => (await window.W40K_ARENA_LIBRARY.list(kind)).length));
    });
    expect(legacyCounts).toEqual([1, 1]);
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
    await restored.locator('#navBtnArena').click();
    await restored.locator('#quickCompare > summary').click();
    await restored.getByRole('button', { name: 'Saved builds' }).click();
    const importedBuild = restored.getByRole('dialog', { name: 'Saved builds' }).getByRole('listitem')
      .filter({ hasText: 'Portable build' });
    await importedBuild.getByRole('button', { name: 'Use as pin' }).click();
    await expect(restored.locator('#quickCompareResult')).toContainText('Portable build');
    await restored.locator('#arenaPresets > summary').click();
    await restored.getByRole('button', { name: 'Replay library' }).click();
    const importedReplay = restored.getByRole('dialog', { name: 'Replay library' }).getByRole('listitem')
      .filter({ hasText: 'Portable replay' });
    await importedReplay.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(restored.locator('#arenaReplayBanner')).toBeVisible();
  } finally {
    await restoredContext.close();
  }
});
