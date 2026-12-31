/**
 * Warhammer 40,000 — 11th Edition Interactive 60" x 44" Tabletop Deployment Map,
 * GW/WTC Terrain Layouts & Live 9" Deep Strike Screener (v3.0.0)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_TABLETOP_MAP = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const BOARD_W = 60; // Official 11th Ed Strike Force / Incursion table width (inches)
  const BOARD_H = 44; // Official 11th Ed table height (inches)
  const STORAGE_KEY = 'w40k_11th_tabletop_map_v1';

  const DEPLOYMENTS = [
    {
      id: 'hammer-and-anvil',
      name: 'Hammer and Anvil',
      summary: 'Short table edges (18" deep zones, 24" No Man\'s Land gap). Classic long-range gunline corridor.',
      zones: [
        { side: 'A', poly: [[0, 0], [18, 0], [18, 44], [0, 44]] },
        { side: 'B', poly: [[42, 0], [60, 0], [60, 44], [42, 44]] }
      ],
      objectives: [[8, 22], [52, 22], [30, 8], [30, 22], [30, 36]]
    },
    {
      id: 'tipping-point',
      name: 'Tipping Point',
      summary: 'Stepped diagonal L-zones (12" to 20" deep). Asymmetric brawling angles across center.',
      zones: [
        { side: 'A', poly: [[0, 0], [20, 0], [20, 22], [12, 22], [12, 44], [0, 44]] },
        { side: 'B', poly: [[48, 0], [60, 0], [60, 44], [40, 44], [40, 22], [48, 22]] }
      ],
      objectives: [[14, 10], [46, 34], [22, 34], [38, 10], [30, 22]]
    },
    {
      id: 'crucible-of-battle',
      name: 'Crucible of Battle',
      summary: 'Diagonal corner triangles across the long axis. Tight mid-board melee pressure.',
      zones: [
        { side: 'A', poly: [[0, 0], [30, 0], [0, 44]] },
        { side: 'B', poly: [[60, 44], [30, 44], [60, 0]] }
      ],
      objectives: [[12, 12], [48, 32], [20, 34], [40, 10], [30, 22]]
    },
    {
      id: 'search-and-destroy',
      name: 'Search and Destroy',
      summary: 'Opposite table quarters with 9" center exclusion circle. Fast flanking & deep strike lanes.',
      zones: [
        { side: 'A', poly: [[0, 0], [30, 0], [30, 13], [21, 22], [0, 22]] },
        { side: 'B', poly: [[39, 22], [60, 22], [60, 44], [30, 44], [30, 31]] }
      ],
      objectives: [[14, 10], [46, 34], [14, 34], [46, 10], [30, 22]]
    },
    {
      id: 'dawn-of-war',
      name: 'Dawn of War',
      summary: 'Long table edges (12" deep zones, 20" No Man\'s Land). Fast Turn-1 charges & wide frontlines.',
      zones: [
        { side: 'A', poly: [[0, 0], [60, 0], [60, 12], [0, 12]] },
        { side: 'B', poly: [[0, 32], [60, 32], [60, 44], [0, 44]] }
      ],
      objectives: [[30, 6], [30, 38], [10, 22], [30, 22], [50, 22]]
    },
    {
      id: 'sweeping-engagement',
      name: 'Sweeping Engagement',
      summary: 'Stepped long-edge zones (8" to 14" deep). Asymmetric staging ruins & fast flank sweeps.',
      zones: [
        { side: 'A', poly: [[0, 0], [60, 0], [60, 8], [30, 8], [30, 14], [0, 14]] },
        { side: 'B', poly: [[30, 30], [60, 30], [60, 44], [0, 44], [0, 36], [30, 36]] }
      ],
      objectives: [[18, 8], [42, 36], [10, 26], [50, 18], [30, 22]]
    }
  ];

  const TERRAIN_LAYOUTS = [
    {
      id: 'gw-1',
      name: 'GW Layout 1 · Classic Staging',
      ruins: [
        { x: 6, y: 4, w: 6, h: 12, label: 'Ruin' },
        { x: 6, y: 28, w: 6, h: 12, label: 'Ruin' },
        { x: 48, y: 4, w: 6, h: 12, label: 'Ruin' },
        { x: 48, y: 28, w: 6, h: 12, label: 'Ruin' },
        { x: 18, y: 10, w: 6, h: 10, label: 'Center L' },
        { x: 36, y: 24, w: 6, h: 10, label: 'Center L' },
        { x: 20, y: 31, w: 5, h: 6, label: 'Low Ruin' },
        { x: 35, y: 7, w: 5, h: 6, label: 'Low Ruin' }
      ]
    },
    {
      id: 'gw-2',
      name: 'GW Layout 2 · Diagonal Lanes',
      ruins: [
        { x: 8, y: 6, w: 10, h: 6, label: 'Ruin' },
        { x: 42, y: 32, w: 10, h: 6, label: 'Ruin' },
        { x: 12, y: 26, w: 6, h: 12, label: 'Flank' },
        { x: 42, y: 6, w: 6, h: 12, label: 'Flank' },
        { x: 24, y: 15, w: 12, h: 5, label: 'Mid Wall' },
        { x: 24, y: 24, w: 12, h: 5, label: 'Mid Wall' }
      ]
    },
    {
      id: 'gw-3',
      name: 'GW Layout 3 · Center Corridor',
      ruins: [
        { x: 5, y: 6, w: 6, h: 11, label: 'Home L' },
        { x: 49, y: 27, w: 6, h: 11, label: 'Home L' },
        { x: 7, y: 29, w: 9, h: 6, label: 'Low Ruin' },
        { x: 44, y: 9, w: 9, h: 6, label: 'Low Ruin' },
        { x: 21, y: 7, w: 6, h: 11, label: 'Mid L' },
        { x: 33, y: 26, w: 6, h: 11, label: 'Mid L' },
        { x: 20, y: 26, w: 5, h: 6, label: 'Anchor' },
        { x: 35, y: 12, w: 5, h: 6, label: 'Anchor' }
      ]
    },
    {
      id: 'gw-4',
      name: 'GW Layout 4 · Crossfire Corners',
      ruins: [
        { x: 6, y: 5, w: 9, h: 6, label: 'Corner' },
        { x: 45, y: 33, w: 9, h: 6, label: 'Corner' },
        { x: 10, y: 25, w: 6, h: 12, label: 'Staging' },
        { x: 44, y: 7, w: 6, h: 12, label: 'Staging' },
        { x: 23, y: 11, w: 6, h: 9, label: 'Center L' },
        { x: 31, y: 24, w: 6, h: 9, label: 'Center L' },
        { x: 26, y: 34, w: 8, h: 5, label: 'Low Ruin' },
        { x: 26, y: 5, w: 8, h: 5, label: 'Low Ruin' }
      ]
    },
    {
      id: 'gw-5',
      name: 'GW Layout 5 · Pinwheel Mid',
      ruins: [
        { x: 5, y: 15, w: 6, h: 12, label: 'Home Wall' },
        { x: 49, y: 17, w: 6, h: 12, label: 'Home Wall' },
        { x: 14, y: 5, w: 10, h: 5, label: 'Flank' },
        { x: 36, y: 34, w: 10, h: 5, label: 'Flank' },
        { x: 16, y: 27, w: 6, h: 10, label: 'L-Ruin' },
        { x: 38, y: 7, w: 6, h: 10, label: 'L-Ruin' },
        { x: 25, y: 16, w: 10, h: 4, label: 'Pinwheel' },
        { x: 25, y: 24, w: 10, h: 4, label: 'Pinwheel' }
      ]
    },
    {
      id: 'gw-6',
      name: 'GW Layout 6 · Twin Bastions',
      ruins: [
        { x: 6, y: 6, w: 6, h: 10, label: 'Bastion' },
        { x: 6, y: 28, w: 6, h: 10, label: 'Bastion' },
        { x: 48, y: 6, w: 6, h: 10, label: 'Bastion' },
        { x: 48, y: 28, w: 6, h: 10, label: 'Bastion' },
        { x: 19, y: 15, w: 6, h: 14, label: 'Mid Wall' },
        { x: 35, y: 15, w: 6, h: 14, label: 'Mid Wall' },
        { x: 27, y: 6, w: 6, h: 5, label: 'Low Ruin' },
        { x: 27, y: 33, w: 6, h: 5, label: 'Low Ruin' }
      ]
    },
    {
      id: 'gw-7',
      name: 'GW Layout 7 · Shattered Center',
      ruins: [
        { x: 7, y: 8, w: 8, h: 6, label: 'Ruin' },
        { x: 45, y: 30, w: 8, h: 6, label: 'Ruin' },
        { x: 8, y: 27, w: 6, h: 11, label: 'Flank L' },
        { x: 46, y: 6, w: 6, h: 11, label: 'Flank L' },
        { x: 20, y: 8, w: 8, h: 6, label: 'North Mid' },
        { x: 32, y: 30, w: 8, h: 6, label: 'South Mid' },
        { x: 22, y: 21, w: 5, h: 6, label: 'Low Ruin' },
        { x: 33, y: 17, w: 5, h: 6, label: 'Low Ruin' }
      ]
    },
    {
      id: 'gw-8',
      name: 'GW Layout 8 · Flank Fortresses',
      ruins: [
        { x: 5, y: 5, w: 10, h: 6, label: 'Fortress' },
        { x: 45, y: 33, w: 10, h: 6, label: 'Fortress' },
        { x: 6, y: 26, w: 6, h: 12, label: 'Home L' },
        { x: 48, y: 6, w: 6, h: 12, label: 'Home L' },
        { x: 18, y: 14, w: 6, h: 10, label: 'Staging' },
        { x: 36, y: 20, w: 6, h: 10, label: 'Staging' },
        { x: 27, y: 8, w: 6, h: 6, label: 'Center' },
        { x: 27, y: 30, w: 6, h: 6, label: 'Center' }
      ]
    },
    {
      id: 'wtc-light',
      name: 'WTC Light · Fast Firing Lanes',
      ruins: [
        { x: 6, y: 7, w: 6, h: 9, label: '3-Story', rot: 0 },
        { x: 48, y: 28, w: 6, h: 9, label: '3-Story', rot: 2 },
        { x: 18, y: 27, w: 6, h: 8, label: '2-Story', rot: 3 },
        { x: 36, y: 9, w: 6, h: 8, label: '2-Story', rot: 1 },
        { x: 26, y: 18, w: 8, h: 8, label: 'Low Ruin', rot: 0 },
        { x: 10, y: 31, w: 6, h: 5, label: 'Low Ruin', rot: 3 },
        { x: 44, y: 8, w: 6, h: 5, label: 'Low Ruin', rot: 1 }
      ]
    },
    {
      id: 'wtc-medium',
      name: 'WTC Medium · Balanced',
      ruins: [
        { x: 6, y: 6, w: 6, h: 9, label: '3-Story', rot: 0 },
        { x: 48, y: 29, w: 6, h: 9, label: '3-Story', rot: 2 },
        { x: 7, y: 29, w: 8, h: 6, label: '2-Story', rot: 3 },
        { x: 45, y: 9, w: 8, h: 6, label: '2-Story', rot: 1 },
        { x: 18, y: 11, w: 6, h: 9, label: 'L-Ruin', rot: 0 },
        { x: 36, y: 24, w: 6, h: 9, label: 'L-Ruin', rot: 2 },
        { x: 26, y: 7, w: 8, h: 5, label: 'Low Ruin', rot: 0 },
        { x: 26, y: 32, w: 8, h: 5, label: 'Low Ruin', rot: 2 }
      ]
    },
    {
      id: 'wtc-heavy',
      name: 'WTC Heavy · Dense Staging',
      ruins: [
        { x: 5, y: 5, w: 6, h: 10, label: '3-Story', rot: 0 },
        { x: 5, y: 29, w: 6, h: 10, label: '3-Story', rot: 3 },
        { x: 49, y: 5, w: 6, h: 10, label: '3-Story', rot: 1 },
        { x: 49, y: 29, w: 6, h: 10, label: '3-Story', rot: 2 },
        { x: 16, y: 6, w: 6, h: 9, label: 'L-Ruin', rot: 0 },
        { x: 38, y: 29, w: 6, h: 9, label: 'L-Ruin', rot: 2 },
        { x: 16, y: 29, w: 6, h: 9, label: 'L-Ruin', rot: 3 },
        { x: 38, y: 6, w: 6, h: 9, label: 'L-Ruin', rot: 1 },
        { x: 26, y: 12, w: 8, h: 5, label: 'Mid', rot: 0 },
        { x: 26, y: 27, w: 8, h: 5, label: 'Mid', rot: 2 }
      ]
    },
    {
      id: 'uktc-1',
      name: 'UKTC 2026 Layout 1 · Classic L-Boxes',
      ruins: [
        { x: 6, y: 6, w: 6, h: 12, label: 'UKTC L', rot: 0 },
        { x: 48, y: 26, w: 6, h: 12, label: 'UKTC L', rot: 2 },
        { x: 8, y: 28, w: 8, h: 6, label: 'Home Box', rot: 3 },
        { x: 44, y: 10, w: 8, h: 6, label: 'Home Box', rot: 1 },
        { x: 19, y: 16, w: 6, h: 12, label: 'Center L', rot: 0 },
        { x: 35, y: 16, w: 6, h: 12, label: 'Center L', rot: 2 },
        { x: 27, y: 6, w: 6, h: 6, label: 'Low Ruin', rot: 0 },
        { x: 27, y: 32, w: 6, h: 6, label: 'Low Ruin', rot: 2 }
      ]
    },
    {
      id: 'uktc-2',
      name: 'UKTC 2026 Layout 2 · Diagonal Mid-Boxes',
      ruins: [
        { x: 5, y: 16, w: 6, h: 12, label: 'Home Wall', rot: 0 },
        { x: 49, y: 16, w: 6, h: 12, label: 'Home Wall', rot: 2 },
        { x: 14, y: 6, w: 10, h: 6, label: 'Flank Box', rot: 0 },
        { x: 36, y: 32, w: 10, h: 6, label: 'Flank Box', rot: 2 },
        { x: 17, y: 27, w: 6, h: 10, label: 'Staging L', rot: 3 },
        { x: 37, y: 7, w: 6, h: 10, label: 'Staging L', rot: 1 },
        { x: 26, y: 17, w: 8, h: 10, label: 'Low Container', rot: 0 }
      ]
    },
    {
      id: 'open',
      name: 'Open Table · Custom Terrain',
      ruins: []
    }
  ];

  function createDefaultTokens() {
    return [
      { id: 'tk-1', unitId: 'sm-intercessor-squad', label: 'Intercessors', side: 'A', x: 9, y: 22, moveIn: 6, rangeIn: 24, radiusIn: 1.4, models: 5, oc: 2, pts: 80, inReserves: false, battleShocked: false },
      { id: 'tk-2', unitId: 'space--infiltrator-squad', label: 'Infiltrators', side: 'A', x: 16, y: 10, moveIn: 6, rangeIn: 24, radiusIn: 1.4, screenIn: 12, models: 5, oc: 1, pts: 100, inReserves: false, battleShocked: false },
      { id: 'tk-3', unitId: 'sm-redemptor-dreadnought', label: 'Redemptor', side: 'A', x: 14, y: 31, moveIn: 8, rangeIn: 36, radiusIn: 1.9, models: 1, oc: 4, pts: 210, inReserves: false, battleShocked: false },
      { id: 'tk-4', unitId: 'ork-boyz', label: 'Boyz', side: 'B', x: 46, y: 22, moveIn: 6, rangeIn: 12, radiusIn: 1.6, models: 10, oc: 2, pts: 80, inReserves: false, battleShocked: false },
      { id: 'tk-5', unitId: 'orks-trukk', label: 'Trukk', side: 'B', x: 49, y: 12, moveIn: 12, rangeIn: 24, radiusIn: 2.0, models: 1, oc: 2, pts: 65, inReserves: false, battleShocked: false }
    ];
  }

  function getTokenEffectiveOc(tk) {
    if (!tk || tk.battleShocked || tk.inReserves) return 0;
    const perModel = tk.oc != null ? Math.max(0, Number(tk.oc) || 0) : 2;
    const models = tk.models != null ? Math.max(1, Number(tk.models) || 1) : 1;
    return perModel * models;
  }

  /**
   * Evaluates Official 11th Ed Objective Control (3" from 40mm marker edge ≈ 3.79" from center + token base radius)
   * with Battle-shock (OC 0) and Sticky Objectives support across all 5 Objectives.
   */
  function evaluateObjectives(tokens, deployment, stickyObjectives) {
    const dep = deployment || DEPLOYMENTS[0];
    const objs = (dep && Array.isArray(dep.objectives)) ? dep.objectives : [];
    const sticky = stickyObjectives && typeof stickyObjectives === 'object' ? stickyObjectives : {};
    const list = (tokens || []);
    const CONTROL_RANGE_IN = 3.79; // 40mm marker radius (~0.79") + 3" control range

    let heldA = 0;
    let heldB = 0;
    let contested = 0;
    const results = objs.map(([ox, oy], idx) => {
      let ocA = 0;
      let ocB = 0;
      const unitsA = [];
      const unitsB = [];
      for (const tk of list) {
        if (tk.inReserves) continue;
        const dist = Math.hypot((Number(tk.x) || 0) - ox, (Number(tk.y) || 0) - oy);
        const reach = CONTROL_RANGE_IN + (Number(tk.radiusIn) || 1.4);
        if (dist <= reach) {
          const oc = getTokenEffectiveOc(tk);
          if (tk.side === 'B') {
            ocB += oc;
            unitsB.push(tk.label);
          } else {
            ocA += oc;
            unitsA.push(tk.label);
          }
        }
      }
      const stickySide = (sticky[idx] === 'A' || sticky[idx] === 'B') ? sticky[idx] : null;
      let controller = 'unclaimed';
      if (ocA > ocB) controller = 'A';
      else if (ocB > ocA) controller = 'B';
      else if (ocA > 0 && ocB > 0) controller = 'contested';
      else if (stickySide) controller = stickySide;

      if (controller === 'A') heldA++;
      else if (controller === 'B') heldB++;
      else if (controller === 'contested') contested++;

      return {
        idx,
        code: `O${idx + 1}`,
        x: ox,
        y: oy,
        ocA,
        ocB,
        unitsA,
        unitsB,
        stickySide,
        isStickyHold: ocA === 0 && ocB === 0 && Boolean(stickySide),
        controller
      };
    });

    return {
      objectives: results,
      heldA,
      heldB,
      contested,
      estPrimaryA: Math.min(15, heldA * 5),
      estPrimaryB: Math.min(15, heldB * 5)
    };
  }

  function nonNegNum(val, fallback) {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return n < 0 ? 0 : n;
  }

  /**
   * Computes Turn-1 Movement + Charge (M+7" avg / M+10" high-roll) & Move+Shoot (M+Gun) threat radii in inches.
   * Preserves moveIn === 0 (immobile Fortifications) and rangeIn === 0 (pure-melee units).
   */
  function computeThreatZones(token) {
    const rawM = nonNegNum(token && token.moveIn, 6);
    const m = rawM === 0 ? 0 : Math.max(1, Math.min(40, rawM));
    const gun = nonNegNum(token && token.rangeIn, 24);
    return {
      moveIn: m,
      avgChargeIn: m > 0 ? m + 7 : 0,
      highChargeIn: m > 0 ? m + 10 : 0,
      moveShootIn: gun > 0 ? m + gun : 0
    };
  }

  function computeDistanceInches(a, b) {
    const dx = (Number(a.x) || 0) - (Number(b.x) || 0);
    const dy = (Number(a.y) || 0) - (Number(b.y) || 0);
    return Math.hypot(dx, dy);
  }

  /**
   * Returns a concise Warhammer 40K tactical band & exact 2D6 charge odds (when <=12") for a measured ruler distance.
   */
  function measureRulerCallout(distIn) {
    const d = Math.max(0, Number(distIn) || 0);
    const chargeNeed = Math.max(2, Math.ceil(d - 0.999)); // Engagement Range is within 1"
    const ways2d6 = (n) => {
      if (n <= 2) return 36;
      if (n > 12) return 0;
      let cnt = 0;
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= n) cnt++;
      return cnt;
    };
    let tag = 'Long-Range Firelane';
    let chargePct = null;
    if (d <= 1.05) tag = 'Engagement Range (≤1")';
    else if (d <= 3.05) tag = 'Objective / Pile-In (3")';
    else if (d <= 6.05) tag = 'Aura / Heroic (6")';
    else if (d <= 9.05) tag = 'Deep Strike Zone (9")';
    else if (d <= 12.05) tag = 'Lone Op / Charge Range (12")';
    else if (d <= 18.05) tag = 'Mid-Range / Rapid Fire (18")';
    else if (d <= 24.05) tag = 'Standard Shooting (24")';
    if (d > 1.05 && d <= 12.99) {
      chargePct = Math.round((ways2d6(chargeNeed) / 36) * 100);
    }
    return {
      inches: Math.round(d * 10) / 10,
      tag,
      chargeNeed: chargePct !== null ? chargeNeed : null,
      chargePct,
      badge: chargePct !== null ? `${d.toFixed(1)}" · ${chargeNeed}+ Charge (${chargePct}%)` : `${d.toFixed(1)}" · ${tag}`
    };
  }

  /**
   * Computes exact percentage of the 60" x 44" board denied to enemy Deep Strike
   * by friendly tokens (9" standard or 12" for Omni-scramblers / Infiltrators!).
   */
  function computeDeepStrikeCoverage(tokens, side) {
    const friendlies = (tokens || []).filter((t) => !t.inReserves && t.side === (side || 'A'));
    if (!friendlies.length) return { pctCovered: 0, coveredCells: 0, totalCells: 0 };
    const step = 2; // 2" grid (30 x 22 = 660 sample points — fast & accurate within ~0.8%)
    let covered = 0;
    let total = 0;
    for (let x = 1; x < BOARD_W; x += step) {
      for (let y = 1; y < BOARD_H; y += step) {
        total++;
        for (let i = 0; i < friendlies.length; i++) {
          const tk = friendlies[i];
          const rad = (Number(tk.screenIn) || 9) + (Number(tk.radiusIn) || 1.2);
          const dx = x - tk.x;
          const dy = y - tk.y;
          if (dx * dx + dy * dy <= rad * rad) {
            covered++;
            break;
          }
        }
      }
    }
    return {
      pctCovered: total > 0 ? (covered / total) * 100 : 0,
      coveredCells: covered,
      totalCells: total
    };
  }

  /**
   * Deep Strike & Rapid Ingress Pocket Finder (v5.6.0):
   * Scans the 60"x44" board on a 2" grid for every legal landing cell outside opposing unit screens
   * (supporting 9" standard, 6" Deep Strike, or 3" drop abilities, while strictly respecting 12" Omni-Scramblers!).
   */
  function computeDeepStrikePockets(tokens, opts) {
    const o = opts || {};
    const dropSide = o.dropSide === 'B' ? 'B' : 'A';
    const dropDistIn = Math.max(3, Math.min(12, Number(o.dropDistIn) || 9));
    const screeners = (tokens || []).filter((t) => t && !t.inReserves && t.side !== dropSide);
    const step = 2;
    const cols = Math.floor(BOARD_W / step);
    const rows = Math.floor(BOARD_H / step);
    const openGrid = Array.from({ length: rows }, () => new Uint8Array(cols));
    const openCells = [];
    let bestSpot = null;
    let bestScore = -1e9;
    const targetX = dropSide === 'A' ? BOARD_W * 0.78 : BOARD_W * 0.22;

    for (let r = 0; r < rows; r++) {
      const y = r * step + step / 2;
      for (let c = 0; c < cols; c++) {
        const x = c * step + step / 2;
        let legal = true;
        let nearest = 99;
        for (let i = 0; i < screeners.length; i++) {
          const sk = screeners[i];
          const scr = Number(sk.screenIn) >= 12 ? 12 : dropDistIn;
          const req = scr + (Number(sk.radiusIn) || 1.4);
          const d = Math.hypot(x - sk.x, y - sk.y);
          if (d < nearest) nearest = d - (Number(sk.radiusIn) || 1.4);
          if (d < req) {
            legal = false;
            break;
          }
        }
        if (legal) {
          openGrid[r][c] = 1;
          openCells.push({ x, y, nearestIn: Math.round(Math.max(0, nearest) * 10) / 10 });
          const edgeBonus = (x >= 4 && x <= BOARD_W - 4 && y >= 4 && y <= BOARD_H - 4) ? 8 : 0;
          const score = edgeBonus - Math.abs(x - targetX) * 0.65 - Math.abs(y - BOARD_H / 2) * 0.25 + Math.min(18, nearest) * 0.35;
          if (score > bestScore) {
            bestScore = score;
            bestSpot = { x, y, nearestIn: Math.round(Math.max(0, nearest) * 10) / 10 };
          }
        }
      }
    }

    const seen = Array.from({ length: rows }, () => new Uint8Array(cols));
    let pocketCount = 0;
    let largestPocketCells = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!openGrid[r][c] || seen[r][c]) continue;
        pocketCount++;
        const q = [[r, c]];
        seen[r][c] = 1;
        let sz = 0;
        while (q.length) {
          const [cr, cc] = q.pop();
          sz++;
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const nr = cr + dr, nc = cc + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && openGrid[nr][nc] && !seen[nr][nc]) {
              seen[nr][nc] = 1;
              q.push([nr, nc]);
            }
          }
        }
        if (sz > largestPocketCells) largestPocketCells = sz;
      }
    }

    const totalCells = rows * cols;
    return {
      dropSide,
      dropDistIn,
      openCells,
      openCount: openCells.length,
      totalCells,
      openPct: totalCells > 0 ? (openCells.length / totalCells) * 100 : 0,
      pocketCount,
      largestPocketPct: totalCells > 0 ? (largestPocketCells / totalCells) * 100 : 0,
      bestSpot
    };
  }

  /**
   * Computes 11th Ed Reserves & Deep Strike cap usage (25% Strategic Reserves / 50% Total Reserves & Units).
   */
  function computeReservesBudget(tokens, opts) {
    const o = opts || {};
    const side = o.side === 'B' ? 'B' : 'A';
    const armyLimit = Math.max(500, Number(o.armyPtsLimit) || 2000);
    const mine = (tokens || []).filter((t) => t && t.side === side);
    const inRes = mine.filter((t) => Boolean(t.inReserves));
    const reservePts = inRes.reduce((s, t) => s + (Number(t.pts) || 100), 0);
    const maxTotalReservesPts = Math.floor(armyLimit * 0.5);
    const maxStratReservesPts = Math.floor(armyLimit * 0.25);
    const maxReserveUnits = Math.floor(mine.length / 2);
    return {
      side,
      reserveUnits: inRes.length,
      totalUnits: mine.length,
      reservePts,
      maxTotalReservesPts,
      maxStratReservesPts,
      maxReserveUnits,
      reservePct: Math.round((reservePts / armyLimit) * 100),
      overHalfPts: reservePts > maxTotalReservesPts,
      overStratPts: reservePts > maxStratReservesPts,
      overHalfUnits: mine.length > 1 && inRes.length > maxReserveUnits,
      reservesList: inRes
    };
  }

  /**
   * Linearly interpolates matching tokens between two Battle Round snapshots for smooth animated tabletop replay.
   */
  function interpolateReplayTokens(snapA, snapB, t) {
    const clampedT = Math.max(0, Math.min(1, Number(t) || 0));
    const listA = (snapA && Array.isArray(snapA.tokens)) ? snapA.tokens : [];
    const listB = (snapB && Array.isArray(snapB.tokens)) ? snapB.tokens : listA;
    const mapB = new Map(listB.map((tk) => [tk.id, tk]));
    const out = [];
    const seen = new Set();
    for (const a of listA) {
      seen.add(a.id);
      const b = mapB.get(a.id);
      if (!b) {
        if (clampedT < 0.85) out.push({ ...a, _ghostAlpha: 1 - clampedT });
        continue;
      }
      if (a.inReserves && b.inReserves) continue;
      if (a.inReserves && !b.inReserves) {
        if (clampedT >= 0.35) out.push({ ...b, inReserves: false, _ghostAlpha: Math.min(1, (clampedT - 0.35) / 0.45) });
        continue;
      }
      out.push({
        ...b,
        inReserves: false,
        x: a.x + (b.x - a.x) * clampedT,
        y: a.y + (b.y - a.y) * clampedT,
        _fromX: a.x,
        _fromY: a.y
      });
    }
    for (const b of listB) {
      if (!seen.has(b.id) && !b.inReserves && clampedT >= 0.4) {
        out.push({ ...b, _ghostAlpha: Math.min(1, (clampedT - 0.4) / 0.4) });
      }
    }
    return out;
  }

  function formatBattleReportTimelineText(snapshots, depName) {
    const list = Object.keys(snapshots || {})
      .map((k) => Number(k))
      .filter((r) => r >= 1 && r <= 5 && snapshots[r])
      .sort((a, b) => a - b);
    if (!list.length) return 'No Battle Round snapshots captured yet.';
    const lines = [
      `## 🎬 Warhammer 40,000 11th Ed — ${list.length}-Round Tabletop Battle Report`,
      `Deployment: ${depName || 'Matched Play'}`,
      ''
    ];
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const s = snapshots[r];
      const prev = i > 0 ? snapshots[list[i - 1]] : null;
      const vpStr = s.score ? `${s.score.p1Name} ${s.score.p1Vp} VP (${s.score.p1Cp} CP) vs ${s.score.p2Name} ${s.score.p2Vp} VP (${s.score.p2Cp} CP)` : 'Snapshot recorded';
      const ocStr = s.oc ? `Objectives: P1 ${s.oc.heldA} · P2 ${s.oc.heldB}${s.oc.contested ? ` · ${s.oc.contested} Contested` : ''}` : '';
      lines.push(`### Battle Round ${r}`);
      lines.push(`- **Score:** ${vpStr}`);
      if (ocStr) lines.push(`- **Board Control:** ${ocStr}`);
      if (prev && Array.isArray(prev.tokens) && Array.isArray(s.tokens)) {
        const prevMap = new Map(prev.tokens.map((tk) => [tk.id, tk]));
        const moves = [];
        for (const tk of s.tokens) {
          const old = prevMap.get(tk.id);
          if (old && old.inReserves && !tk.inReserves) {
            moves.push(`${tk.label} arrived from Reserves @ (${tk.x.toFixed(0)}",${tk.y.toFixed(0)}")`);
          } else if (old && !old.inReserves && !tk.inReserves) {
            const dist = Math.hypot(tk.x - old.x, tk.y - old.y);
            if (dist >= 2.0) moves.push(`${tk.label} moved ${dist.toFixed(1)}"`);
          }
        }
        if (moves.length) lines.push(`- **Key Moves:** ${moves.slice(0, 6).join(' · ')}`);
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  function segmentIntersectsRect(x1, y1, x2, y2, r) {
    // Liang-Barsky line segment vs axis-aligned rectangle intersection
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const checks = [
      [-dx, x1 - r.x],
      [dx, (r.x + r.w) - x1],
      [-dy, y1 - r.y],
      [dy, (r.y + r.h) - y1]
    ];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return t0 <= t1 && (t1 - t0) > 1e-4;
  }

  function circleTouchesRect(cx, cy, rad, r) {
    const nx = Math.max(r.x, Math.min(cx, r.x + r.w));
    const ny = Math.max(r.y, Math.min(cy, r.y + r.h));
    return Math.hypot(cx - nx, cy - ny) <= Math.max(0.05, rad);
  }

  /**
   * Official 11th Ed Line-of-Sight & Benefit of Cover Raycaster across GW/WTC Ruin footprints.
   * Casts 5 base-to-base sightlines (center + 4 perpendicular base edges) against every ruin.
   * - Obscuring/Dense Ruin (non-Low): blocks LoS completely if all rays pass through a ruin neither unit touches.
   * - Partial Obstruction / Target in Ruin / Low Ruin: Visible + Benefit of Cover (BS -1 in 11th Ed).
   * - Unobstructed: Clear Shot (No Cover).
   */
  function evaluateLineOfSight(fromTk, toTk, terrainLayout) {
    if (!fromTk || !toTk) return null;
    const rA = Number(fromTk.radiusIn) || 1.4;
    const rB = Number(toTk.radiusIn) || 1.4;
    const dx = (toTk.x || 0) - (fromTk.x || 0);
    const dy = (toTk.y || 0) - (fromTk.y || 0);
    const centerDistIn = Math.hypot(dx, dy);
    const edgeDistIn = Math.max(0, centerDistIn - rA - rB);
    const len = Math.max(0.001, centerDistIn);
    const nx = -dy / len;
    const ny = dx / len;

    // 5 rays: center-to-center, left-to-left, right-to-right, and 2 cross-tangents
    const raysSpec = [
      [fromTk.x, fromTk.y, toTk.x, toTk.y],
      [fromTk.x + nx * rA * 0.88, fromTk.y + ny * rA * 0.88, toTk.x + nx * rB * 0.88, toTk.y + ny * rB * 0.88],
      [fromTk.x - nx * rA * 0.88, fromTk.y - ny * rA * 0.88, toTk.x - nx * rB * 0.88, toTk.y - ny * rB * 0.88],
      [fromTk.x + nx * rA * 0.82, fromTk.y + ny * rA * 0.82, toTk.x - nx * rB * 0.82, toTk.y - ny * rB * 0.82],
      [fromTk.x - nx * rA * 0.82, fromTk.y - ny * rA * 0.82, toTk.x + nx * rB * 0.82, toTk.y + ny * rB * 0.82]
    ];

    const ruins = (terrainLayout && Array.isArray(terrainLayout.ruins)) ? terrainLayout.ruins : [];
    const blockingSet = new Set();
    const coverSet = new Set();

    // If target stands inside any ruin footprint, target has Benefit of Cover!
    let targetInTerrain = false;
    for (let ri = 0; ri < ruins.length; ri++) {
      if (circleTouchesRect(toTk.x, toTk.y, rB * 0.9, ruins[ri])) {
        targetInTerrain = true;
        coverSet.add(ri);
      }
    }

    const rays = raysSpec.map(([x1, y1, x2, y2]) => {
      let rayBlocked = false;
      let rayCover = targetInTerrain;
      for (let ri = 0; ri < ruins.length; ri++) {
        const r = ruins[ri];
        if (!segmentIntersectsRect(x1, y1, x2, y2, r)) continue;
        const isLow = /low/i.test(r.label || '');
        const fromIn = circleTouchesRect(fromTk.x, fromTk.y, rA * 0.9, r);
        const toIn = circleTouchesRect(toTk.x, toTk.y, rB * 0.9, r);
        if (!isLow && !fromIn && !toIn) {
          rayBlocked = true;
          blockingSet.add(ri);
        } else if (toIn || !fromIn) {
          // Official 11th Ed: Shooting OUT of a ruin you stand in at an open-ground target does NOT grant that target Cover!
          rayCover = true;
          coverSet.add(ri);
        }
      }
      return {
        x1, y1, x2, y2,
        status: rayBlocked ? 'blocked' : (rayCover ? 'cover' : 'clear')
      };
    });

    const openRays = rays.filter((r) => r.status !== 'blocked').length;
    const clearRays = rays.filter((r) => r.status === 'clear').length;
    const blocked = openRays === 0;
    // Target gets Benefit of Cover if any part is obscured by terrain (not all 5 rays clear) or stands inside terrain
    const benefitOfCover = !blocked && (targetInTerrain || clearRays < rays.length);
    const status = blocked ? 'blocked' : (benefitOfCover ? 'cover' : 'clear');
    const weaponRange = nonNegNum(fromTk.rangeIn, 24);
    const inRange = weaponRange > 0 && edgeDistIn <= weaponRange + 0.05;
    const halfRange = weaponRange > 0 && edgeDistIn <= (weaponRange / 2) + 0.05;
    const targetLoneOpIn = Math.max(0, Number(toTk.loneOpIn) || 0);
    const loneOpThreshold = targetLoneOpIn > 0 ? targetLoneOpIn : 12;
    const loneOpSafe = edgeDistIn > loneOpThreshold;
    const withinEngagement = edgeDistIn <= 1.05;

    let label = '🎯 CLEAR SHOT (No Cover)';
    let color = '#22c55e';
    let detail = 'All 5 base-to-base sightlines are unobstructed.';
    if (blocked) {
      label = '🚫 OBSCURING BLOCKED (No LoS)';
      color = '#ef4444';
      detail = 'All sightlines pass completely through an Obscuring Ruin footprint (only [INDIRECT FIRE] can shoot).';
    } else if (benefitOfCover) {
      label = '🛡️ VISIBLE + BENEFIT OF COVER (BS -1)';
      color = '#f59e0b';
      detail = targetInTerrain
        ? 'Target is inside a terrain footprint — gains 11th Ed Benefit of Cover (BS -1 to hit).'
        : `${openRays}/5 sightlines visible, partially screened by terrain — target gains Benefit of Cover (BS -1).`;
    }

    return {
      status,
      label,
      color,
      detail,
      blocked,
      benefitOfCover,
      edgeDistIn: Math.round(edgeDistIn * 10) / 10,
      centerDistIn: Math.round(centerDistIn * 10) / 10,
      weaponRange,
      inRange,
      halfRange,
      loneOpSafe,
      targetLoneOpIn,
      loneOpThreshold,
      withinEngagement,
      openRays,
      totalRays: rays.length,
      blockingRuins: [...blockingSet],
      coverRuins: [...coverSet],
      rays
    };
  }

  function rotateRuinPiece(ruin) {
    if (!ruin) return null;
    const oldW = Math.max(2, Number(ruin.w) || 6);
    const oldH = Math.max(2, Number(ruin.h) || 6);
    const cx = (Number(ruin.x) || 0) + oldW / 2;
    const cy = (Number(ruin.y) || 0) + oldH / 2;
    const newW = oldH;
    const newH = oldW;
    const nx = Math.max(0, Math.min(BOARD_W - newW, Math.round((cx - newW / 2) * 2) / 2));
    const ny = Math.max(0, Math.min(BOARD_H - newH, Math.round((cy - newH / 2) * 2) / 2));
    return {
      ...ruin,
      x: nx,
      y: ny,
      w: newW,
      h: newH,
      rot: ((Number(ruin.rot) || 0) + 1) % 4
    };
  }

  function flipRuins180(ruins) {
    return (Array.isArray(ruins) ? ruins : []).map((r) => {
      const rw = Math.max(2, Number(r.w) || 6);
      const rh = Math.max(2, Number(r.h) || 6);
      const nx = Math.max(0, Math.min(BOARD_W - rw, Math.round((BOARD_W - (Number(r.x) || 0) - rw) * 2) / 2));
      const ny = Math.max(0, Math.min(BOARD_H - rh, Math.round((BOARD_H - (Number(r.y) || 0) - rh) * 2) / 2));
      return {
        ...r,
        x: nx,
        y: ny,
        w: rw,
        h: rh,
        rot: ((Number(r.rot) || 0) + 2) % 4
      };
    });
  }

  // Exact 2D6 success probability (11th Ed Charge Roll)
  function exact2d6AtLeast(target) {
    const t = Math.ceil(Number(target) || 2);
    if (t <= 2) return 1;
    if (t > 12) return 0;
    let ways = 0;
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) {
        if (d1 + d2 >= t) ways++;
      }
    }
    return ways / 36;
  }

  // v6.0.0 Multi-Waypoint Movement / Charge Pathing + Official 2" Hull Pivot Penalty
  function evaluatePathRoute(points, terrainLayout, opts) {
    const pts = Array.isArray(points) ? points.filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) : [];
    const o = opts || {};
    const pivotPenalty = Boolean(o.pivotPenalty);
    const moveIn = Math.max(0, Number(o.moveIn) || 0);
    const chargeMod = Number(o.chargeMod) || 0;
    const engagementIn = o.engagementIn !== undefined ? Math.max(0, Number(o.engagementIn)) : 1;
    const ruins = (terrainLayout && Array.isArray(terrainLayout.ruins)) ? terrainLayout.ruins : [];

    const segments = [];
    let rawPathIn = 0;
    let crossesRuinCount = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const d = Math.hypot(Number(b.x) - Number(a.x), Number(b.y) - Number(a.y));
      let crossesRuin = false;
      for (const r of ruins) {
        if (segmentIntersectsRect(Number(a.x), Number(a.y), Number(b.x), Number(b.y), r)) {
          crossesRuin = true;
          break;
        }
      }
      if (crossesRuin) crossesRuinCount++;
      rawPathIn += d;
      segments.push({
        x1: Number(a.x),
        y1: Number(a.y),
        x2: Number(b.x),
        y2: Number(b.y),
        distIn: Math.round(d * 10) / 10,
        crossesRuin
      });
    }

    const pivotPenaltyIn = (pivotPenalty && pts.length >= 2) ? 2 : 0;
    const effectivePathIn = rawPathIn + pivotPenaltyIn;
    const directIn = pts.length >= 2
      ? Math.hypot(Number(pts[pts.length - 1].x) - Number(pts[0].x), Number(pts[pts.length - 1].y) - Number(pts[0].y))
      : 0;
    const detourDeltaIn = Math.max(0, effectivePathIn - directIn);

    // Direct 2D6 Charge (starting at pts[0], ending within Engagement Range of pts[last])
    const rawChargeDist = Math.max(0, effectivePathIn - engagementIn);
    const directChargeRoll = pts.length >= 2
      ? (rawChargeDist <= 0 ? 2 : Math.ceil(rawChargeDist - chargeMod))
      : null;
    const pCharge = directChargeRoll !== null ? exact2d6AtLeast(directChargeRoll) : 0;
    const pChargeReroll = directChargeRoll !== null ? (1 - Math.pow(1 - pCharge, 2)) : 0;

    // Move-then-Charge (using selected unit's Movement M" first, including optional 2" Hull Pivot spent during Move!)
    const canReachWithMove = pts.length >= 2 && moveIn > 0 && effectivePathIn <= moveIn;
    const remainingAfterMoveIn = pts.length >= 2 ? Math.max(0, effectivePathIn - moveIn - engagementIn) : 0;
    const postMoveChargeRoll = (pts.length >= 2 && moveIn > 0)
      ? (remainingAfterMoveIn <= 0 ? 2 : Math.ceil(remainingAfterMoveIn - chargeMod))
      : null;
    const pPostMoveCharge = postMoveChargeRoll !== null ? exact2d6AtLeast(postMoveChargeRoll) : 0;
    const pPostMoveChargeReroll = postMoveChargeRoll !== null ? (1 - Math.pow(1 - pPostMoveCharge, 2)) : 0;

    const r1 = (n) => Math.round(n * 10) / 10;
    return {
      pointCount: pts.length,
      segments,
      rawPathIn: r1(rawPathIn),
      pivotPenalty,
      pivotPenaltyIn,
      effectivePathIn: r1(effectivePathIn),
      directIn: r1(directIn),
      detourDeltaIn: r1(detourDeltaIn),
      crossesRuinCount,
      cleanAroundRuins: pts.length >= 2 && crossesRuinCount === 0,
      moveIn,
      chargeMod,
      directChargeRoll,
      pCharge,
      pChargeReroll,
      canReachWithMove,
      remainingAfterMoveIn: r1(remainingAfterMoveIn),
      postMoveChargeRoll,
      pPostMoveCharge,
      pPostMoveChargeReroll
    };
  }

  // v7.0.0 Safe Staging Shadows / Enemy Firing-Lane Visibility Heatmap
  function computeFiringLaneVisibility(shooterTk, terrainLayout, opts) {
    const o = opts || {};
    const stepIn = Math.max(1, Math.min(4, Number(o.stepIn) || 2));
    const cols = Math.floor(BOARD_W / stepIn);
    const rows = Math.floor(BOARD_H / stepIn);
    if (!shooterTk) {
      return {
        shooterId: null, shooterLabel: '', rangeIn: 0, stepIn, cols, rows,
        exposedCells: [], safeCells: [], outOfRangeCells: [], exposedPct: 0, safePct: 0
      };
    }
    const sx = Number(shooterTk.x) || 0;
    const sy = Number(shooterTk.y) || 0;
    const baseRange = o.rangeOverride !== undefined ? Math.max(0, Number(o.rangeOverride)) : nonNegNum(shooterTk.rangeIn, 24);
    const visCap = Number(o.maxVisibilityIn) > 0 ? Number(o.maxVisibilityIn) : Infinity;
    const maxRange = baseRange > 0 ? Math.min(baseRange, visCap) : 0;
    const ignoreObscuring = Boolean(o.ignoreObscuring);
    const ruins = (terrainLayout && Array.isArray(terrainLayout.ruins)) ? terrainLayout.ruins : [];
    const tallRuins = ignoreObscuring ? [] : ruins.filter((r) => r && !/low/i.test(String(r.label || '')));
    const ptInsideRect = (px, py, r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

    const exposedCells = [];
    const safeCells = [];
    const outOfRangeCells = [];

    for (let ry = 0; ry < rows; ry++) {
      const cy = ry * stepIn + stepIn / 2;
      for (let rx = 0; rx < cols; rx++) {
        const cx = rx * stepIn + stepIn / 2;
        const dist = Math.hypot(cx - sx, cy - sy);
        if (maxRange <= 0 || dist > maxRange) {
          outOfRangeCells.push({ x: cx, y: cy });
          continue;
        }
        let blocked = false;
        for (let i = 0; i < tallRuins.length; i++) {
          const r = tallRuins[i];
          // Official 11th Ed Obscuring: blocked if sightline crosses tall ruin footprint unless shooter or target is wholly within it
          if (ptInsideRect(sx, sy, r) || ptInsideRect(cx, cy, r)) continue;
          if (segmentIntersectsRect(sx, sy, cx, cy, r)) {
            blocked = true;
            break;
          }
        }
        if (blocked) safeCells.push({ x: cx, y: cy });
        else exposedCells.push({ x: cx, y: cy });
      }
    }

    const total = Math.max(1, cols * rows);
    const inRangeTotal = Math.max(1, exposedCells.length + safeCells.length);
    return {
      shooterId: shooterTk.id,
      shooterLabel: shooterTk.label || 'Shooter',
      side: shooterTk.side || 'A',
      rangeIn: maxRange,
      stepIn,
      cols,
      rows,
      exposedCells,
      safeCells,
      outOfRangeCells,
      exposedPct: Math.round((exposedCells.length / total) * 100),
      safePct: Math.round(((safeCells.length + outOfRangeCells.length) / total) * 100),
      hiddenWithinRangePct: maxRange > 0 ? Math.round((safeCells.length / inRangeTotal) * 100) : 100
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function pointInZone(x, y, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      if ((yi > y) !== (yj > y) && x < xi + (xj - xi) * (y - yi) / (yj - yi)) inside = !inside;
    }
    return inside;
  }

  function stageGameDayMapTokens(tokens, deploymentId) {
    const deployment = DEPLOYMENTS.find((item) => item.id === deploymentId) || DEPLOYMENTS[0];
    const slotsBySide = Object.fromEntries(deployment.zones.map(({ side, poly }) => {
      const slots = [];
      for (let y = 3; y <= BOARD_H - 3; y += 4) {
        for (let x = 3; x <= BOARD_W - 3; x += 4) {
          if (pointInZone(x, y, poly)) slots.push({ x, y });
        }
      }
      return [side, slots];
    }));
    const placed = { A: 0, B: 0 };
    return tokens.map((token) => {
      const slots = slotsBySide[token.side];
      return { ...token, ...slots[placed[token.side]++ % slots.length] };
    });
  }

  function buildGameDayMapTokens(armies, deploymentId) {
    const tokens = armies.flatMap((units, seat) => {
      const side = seat === 0 ? 'A' : 'B';
      return units.map((unit, index) => ({
        id: `game-day-${side}-${index}`,
        unitId: unit.unitId || null,
        label: String(unit.label || 'Unit').slice(0, 18),
        side,
        moveIn: nonNegNum(unit.moveIn, 6),
        rangeIn: nonNegNum(unit.rangeIn, 24),
        radiusIn: unit.isVehicle ? 2 : 1.4,
        screenIn: unit.hasOmni12 ? 12 : 9,
        loneOpIn: nonNegNum(unit.loneOpIn, 0),
        models: Math.max(1, Number(unit.models) || 1),
        oc: nonNegNum(unit.oc, 2),
        pts: nonNegNum(unit.pts, 0),
        inReserves: false,
        battleShocked: false
      }));
    });
    return stageGameDayMapTokens(tokens, deploymentId);
  }

  function updateGameDayDeployment(gameDay, mapState, deploymentId) {
    const oldStaging = new Map(gameDay.mapTokens.map((token) => [token.id, token]));
    const nextStaging = stageGameDayMapTokens(gameDay.mapTokens, deploymentId);
    if (mapState) {
      const untouched = mapState.tokens.length === oldStaging.size && mapState.tokens.every((token) => {
        const original = oldStaging.get(token.id);
        return token.x === original?.x && token.y === original?.y;
      });
      if (untouched) {
        const newStaging = new Map(nextStaging.map((token) => [token.id, token]));
        mapState.tokens = mapState.tokens.map((token) => {
          const { x, y } = newStaging.get(token.id);
          return { ...token, x, y };
        });
      }
      mapState.deploymentId = deploymentId;
      mapState.stickyObjectives = {};
    }
    gameDay.mapTokens = nextStaging;
  }

  class TabletopMapController {
    constructor(opts) {
      this.container = opts.container;
      this.getArmyTokens = opts.getArmyTokens || (() => []);
      this.getScoreContext = opts.getScoreContext || (() => ({ round: 1, p1Name: 'P1', p2Name: 'P2', p1Vp: 0, p2Vp: 0, p1Cp: 1, p2Cp: 1 }));
      this.onDeploymentChange = opts.onDeploymentChange || null;
      this.onSendLosToArena = opts.onSendLosToArena || null;
      this.onStateChange = opts.onStateChange || null;
      this.onToast = opts.onToast || (() => {});
      this.persistGameDayMap = opts.persistGameDayMap || null;
      this.gameDay = opts.gameDay || null;
      this._suppressEmit = false;
      this.state = this._load();
      if (opts.gameDay) {
        const saved = opts.gameDay.mapState;
        this.state = saved ? { ...this.state, ...JSON.parse(JSON.stringify(saved)) } : {
          ...this.state,
          tokens: opts.gameDay.mapTokens.map((token) => ({ ...token })),
          terrainId: 'gw-1',
          stickyObjectives: {},
          customRuins: null,
          roundSnapshots: {}
        };
      }
      if (opts.initialDeploymentId && DEPLOYMENTS.some((d) => d.id === opts.initialDeploymentId)) {
        this.state.deploymentId = opts.initialDeploymentId;
        if (!opts.gameDay) this._save();
      }
      this.selectedId = this.state.tokens[0] ? this.state.tokens[0].id : null;
      this._draggingId = null;
      this.rulerMode = false;
      this._measuring = false;
      this.ruler = null; // { x1, y1, x2, y2, fromLabel, toLabel }
      this.pathMode = false;
      this.pathPoints = []; // [{ x, y, label }]
      this.pathPivotPenalty = false;
      this.pathChargeMod = 0;
      this.losMode = Boolean(this.state.showLos);
      this.losFromId = null;
      this.losToId = null;
      this.terrainEditMode = false;
      this.selectedRuinIdx = -1;
      this._draggingRuinIdx = -1;
      this._ruinDragOffset = { dx: 0, dy: 0 };
      this.replayMode = false;
      this.replayRound = 1;
      this._replayPlaying = false;
      this._replayRaf = null;
      this._replayTokensOverride = null;
      this._replayHudLabel = '';
      this._canvas = null;
      this._bindContainerEvents();
      this.render();
    }

    _load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.tokens)) {
            return {
              deploymentId: parsed.deploymentId || 'hammer-and-anvil',
              terrainId: parsed.terrainId || 'gw-1',
              showScreen9: parsed.showScreen9 !== false,
              showRangeRings: Boolean(parsed.showRangeRings),
              showThreatZones: Boolean(parsed.showThreatZones),
              showLos: Boolean(parsed.showLos),
              showObjectives: parsed.showObjectives !== false,
              showOcControl: parsed.showOcControl !== false,
              showDsPockets: Boolean(parsed.showDsPockets),
              showStagingShadows: Boolean(parsed.showStagingShadows),
              dsDropDistIn: [3, 6, 9].includes(Number(parsed.dsDropDistIn)) ? Number(parsed.dsDropDistIn) : 9,
              dsDropSide: parsed.dsDropSide === 'B' ? 'B' : 'A',
              stickyObjectives: (parsed.stickyObjectives && typeof parsed.stickyObjectives === 'object') ? parsed.stickyObjectives : {},
              customRuins: Array.isArray(parsed.customRuins) ? parsed.customRuins : null,
              roundSnapshots: (parsed.roundSnapshots && typeof parsed.roundSnapshots === 'object') ? parsed.roundSnapshots : {},
              tokens: parsed.tokens
            };
          }
        }
      } catch { /* ignore */ }
      return {
        deploymentId: 'hammer-and-anvil',
        terrainId: 'gw-1',
        showScreen9: true,
        showRangeRings: true,
        showThreatZones: false,
        showLos: false,
        showObjectives: true,
        showOcControl: true,
        showDsPockets: false,
        showStagingShadows: false,
        dsDropDistIn: 9,
        dsDropSide: 'A',
        stickyObjectives: {},
        customRuins: null,
        roundSnapshots: {},
        tokens: createDefaultTokens()
      };
    }

    _getActiveTerrain() {
      const base = TERRAIN_LAYOUTS.find((t) => t.id === this.state.terrainId) || TERRAIN_LAYOUTS[0];
      if (Array.isArray(this.state.customRuins)) {
        return { id: base.id, name: `${base.name} (Custom)`, ruins: this.state.customRuins };
      }
      return base;
    }

    _ensureCustomRuins() {
      if (!Array.isArray(this.state.customRuins)) {
        const base = TERRAIN_LAYOUTS.find((t) => t.id === this.state.terrainId) || TERRAIN_LAYOUTS[0];
        this.state.customRuins = (base.ruins || []).map((r) => ({ ...r, rot: Number(r.rot) || 0 }));
      }
      return this.state.customRuins;
    }

    _save(opts) {
      if (this.persistGameDayMap) {
        this.persistGameDayMap(this.state);
      } else {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch { /* ignore */ }
      }
      if (!(opts && opts.localOnly) && !this._suppressEmit && typeof this.onStateChange === 'function') {
        try {
          this.onStateChange(JSON.parse(JSON.stringify(this.state)));
        } catch { /* ignore */ }
      }
    }

    applyRemoteState(remoteState) {
      if (!remoteState || typeof remoteState !== 'object' || !Array.isArray(remoteState.tokens)) return;
      if (this._draggingId || this._measuring || this._draggingRuinIdx >= 0) return; // never break an active pointer drag
      this._stopReplayAnimation();
      this._suppressEmit = true;
      this.state = {
        ...this.state,
        deploymentId: DEPLOYMENTS.some((d) => d.id === remoteState.deploymentId) ? remoteState.deploymentId : this.state.deploymentId,
        terrainId: TERRAIN_LAYOUTS.some((t) => t.id === remoteState.terrainId) ? remoteState.terrainId : this.state.terrainId,
        stickyObjectives: (remoteState.stickyObjectives && typeof remoteState.stickyObjectives === 'object') ? remoteState.stickyObjectives : {},
        customRuins: Array.isArray(remoteState.customRuins) ? remoteState.customRuins.slice(0, 24) : null,
        tokens: remoteState.tokens.slice(0, 100)
      };
      this._save({ localOnly: true });
      this._suppressEmit = false;
      this.render();
    }

    _boardToCanvas(xIn, yIn, pad, scale) {
      return [pad + xIn * scale, pad + yIn * scale];
    }

    _canvasToBoard(px, py, pad, scale) {
      return [
        Math.max(1, Math.min(BOARD_W - 1, (px - pad) / scale)),
        Math.max(1, Math.min(BOARD_H - 1, (py - pad) / scale))
      ];
    }

    _bindContainerEvents() {
      if (!this.container) return;
      this.container.addEventListener('change', (e) => {
        if (e.target.id === 'selMapDeployment') {
          this._stopReplayAnimation();
          if (this.gameDay) {
            updateGameDayDeployment(this.gameDay, this.state, e.target.value);
          } else {
            this.state.deploymentId = e.target.value;
            this.state.stickyObjectives = {};
          }
          this._save();
          if (typeof this.onDeploymentChange === 'function') this.onDeploymentChange(this.state.deploymentId);
          this.render();
        } else if (e.target.id === 'selMapTerrain') {
          this._stopReplayAnimation();
          this.state.terrainId = e.target.value;
          this.state.customRuins = null;
          this.selectedRuinIdx = -1;
          this._save();
          this.render();
        } else if (e.target.id === 'selMapTkRange') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.rangeIn = nonNegNum(parseInt(e.target.value, 10), 24);
            this._save();
            this.draw();
            if (this.losMode) this._updateLosStripDOM();
            if (this.state.showStagingShadows) this._updateShadowBarDOM();
          }
        } else if (e.target.id === 'selMapTkMove') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.moveIn = nonNegNum(parseInt(e.target.value, 10), 6);
            this._save();
            this.render();
          }
        } else if (e.target.id === 'selMapTkScreen') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.screenIn = parseInt(e.target.value, 10) || 9;
            this._save();
            this.render();
          }
        } else if (e.target.id === 'inpMapTkModels') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.models = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1));
            this._save();
            this.render();
          }
        } else if (e.target.id === 'selMapTkOc') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            const parsedOc = parseInt(e.target.value, 10);
            tk.oc = Number.isFinite(parsedOc) ? Math.max(0, Math.min(30, parsedOc)) : 2;
            this._save();
            this.render();
          }
        } else if (e.target.id === 'selMapLosFrom') {
          this.losFromId = e.target.value || null;
          this.render();
        } else if (e.target.id === 'selMapLosTo') {
          this.losToId = e.target.value || null;
          this.render();
        }
      });

      this.container.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.id === 'inpMapNewToken') {
          e.preventDefault();
          const btn = this.container.querySelector('[data-map-add-side="A"]');
          if (btn) btn.click();
        }
      });

      this.container.addEventListener('click', (e) => {
        if (e.target.closest('#btnMapToggleScreen')) {
          this.state.showScreen9 = !this.state.showScreen9;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleRange')) {
          this.state.showRangeRings = !this.state.showRangeRings;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleThreat')) {
          this.state.showThreatZones = !this.state.showThreatZones;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleRuler')) {
          this.rulerMode = !this.rulerMode;
          if (this.rulerMode) {
            this.pathMode = false;
            this.terrainEditMode = false;
          }
          this.render();
          return;
        }
        if (e.target.closest('#btnMapTogglePath')) {
          this.pathMode = !this.pathMode;
          if (this.pathMode) {
            this.rulerMode = false;
            this.terrainEditMode = false;
            if (!this.pathPoints.length) {
              const sel = this.state.tokens.find((t) => t.id === this.selectedId && !t.inReserves);
              if (sel) this.pathPoints = [{ x: sel.x, y: sel.y, label: sel.label }];
            }
          }
          this.render();
          return;
        }
        if (e.target.closest('#btnMapPathPivot')) {
          this.pathPivotPenalty = !this.pathPivotPenalty;
          this.render();
          return;
        }
        if (e.target.closest('#btnMapPathSeedSelected')) {
          const sel = this.state.tokens.find((t) => t.id === this.selectedId && !t.inReserves);
          if (sel) {
            this.pathPoints = [{ x: sel.x, y: sel.y, label: sel.label }];
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapPathUndo')) {
          if (this.pathPoints.length) this.pathPoints.pop();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapPathClear')) {
          this.pathPoints = [];
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleLos')) {
          this.losMode = !this.losMode;
          this.state.showLos = this.losMode;
          if (this.losMode) this._ensureLosPair();
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleOc')) {
          this.state.showOcControl = !this.state.showOcControl;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleDsPockets')) {
          this.state.showDsPockets = !this.state.showDsPockets;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapToggleShadows')) {
          this.state.showStagingShadows = !this.state.showStagingShadows;
          this._save();
          this.render();
          return;
        }
        const dsDistBtn = e.target.closest('[data-map-ds-dist]');
        if (dsDistBtn) {
          this.state.dsDropDistIn = parseInt(dsDistBtn.dataset.mapDsDist, 10) || 9;
          this._save();
          this.render();
          return;
        }
        const dsSideBtn = e.target.closest('[data-map-ds-side]');
        if (dsSideBtn) {
          this.state.dsDropSide = dsSideBtn.dataset.mapDsSide === 'B' ? 'B' : 'A';
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapTkReserve')) {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.inReserves = !tk.inReserves;
            this._save();
            this.render();
            this.onToast(tk.inReserves ? `🛰️ Moved ${tk.label} into Reserves / Deep Strike tray.` : `🗺️ Deployed ${tk.label} onto the 60"×44" board!`);
          }
          return;
        }
        const deployResBtn = e.target.closest('[data-map-deploy-res]');
        if (deployResBtn) {
          const tid = deployResBtn.dataset.mapDeployRes;
          const tk = this.state.tokens.find((t) => t.id === tid);
          if (tk) {
            const dropDist = this.state.dsDropDistIn || 9;
            const pk = computeDeepStrikePockets(this.state.tokens, { dropSide: tk.side, dropDistIn: dropDist });
            tk.inReserves = false;
            if (pk.bestSpot) {
              tk.x = pk.bestSpot.x;
              tk.y = pk.bestSpot.y;
            }
            this.selectedId = tk.id;
            this._save();
            this.render();
            if (pk.bestSpot) {
              this.onToast(`⚡ Deep Struck ${tk.label} into open ${dropDist}" pocket @ (${tk.x.toFixed(0)}", ${tk.y.toFixed(0)}")!`);
            } else {
              this.onToast(`⚠️ Board fully screened out at ${dropDist}"! Placed ${tk.label} @ (${tk.x.toFixed(0)}", ${tk.y.toFixed(0)}") — drag manually or try 6"/3" drop.`);
            }
          }
          return;
        }
        if (e.target.closest('#btnMapToggleReplay')) {
          this.replayMode = !this.replayMode;
          if (!this.replayMode) this._stopReplayAnimation();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapSnapRound')) {
          const sc = this.getScoreContext() || {};
          const rd = Math.max(1, Math.min(5, Number(sc.round) || 1));
          const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
          const oc = evaluateObjectives(this.state.tokens, dep, this.state.stickyObjectives);
          if (!this.state.roundSnapshots || typeof this.state.roundSnapshots !== 'object') this.state.roundSnapshots = {};
          this.state.roundSnapshots[rd] = {
            round: rd,
            ts: Date.now(),
            score: sc,
            oc: { heldA: oc.heldA, heldB: oc.heldB, contested: oc.contested },
            tokens: this.state.tokens.map((t) => ({ ...t }))
          };
          this.replayRound = rd;
          this.replayMode = true;
          this._save();
          this.render();
          this.onToast(`📸 Captured Battle Round ${rd} Tabletop Snapshot (${oc.heldA}v${oc.heldB} Objectives)!`);
          return;
        }
        const scrubBtn = e.target.closest('[data-map-replay-rd]');
        if (scrubBtn) {
          const rd = parseInt(scrubBtn.dataset.mapReplayRd, 10);
          const snap = this.state.roundSnapshots && this.state.roundSnapshots[rd];
          if (snap) {
            this._stopReplayAnimation();
            this.replayRound = rd;
            this._replayTokensOverride = snap.tokens.map((t) => ({ ...t }));
            this._replayHudLabel = `🎬 REPLAY · RD ${rd}${snap.score ? ` · ${snap.score.p1Vp}–${snap.score.p2Vp} VP` : ''}`;
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapPlayReplay')) {
          if (this._replayPlaying) {
            this._stopReplayAnimation();
            this.render();
          } else {
            this._startReplayAnimation();
          }
          return;
        }
        if (e.target.closest('#btnMapExitReplayView')) {
          this._stopReplayAnimation();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapCopyBattleRep')) {
          const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
          const txt = formatBattleReportTimelineText(this.state.roundSnapshots || {}, dep.name);
          const fallbackCopy = () => {
            try {
              const ta = document.createElement('textarea');
              ta.value = txt;
              ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;';
              document.body.appendChild(ta);
              ta.select();
              const ok = document.execCommand && document.execCommand('copy');
              document.body.removeChild(ta);
              this.onToast(ok ? '📋 Copied 5-Round Tabletop Battle Report to clipboard!' : 'Could not access clipboard on this device.');
            } catch {
              this.onToast('Could not access clipboard on this device.');
            }
          };
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(txt)
              .then(() => this.onToast('📋 Copied 5-Round Tabletop Battle Report to clipboard!'))
              .catch(fallbackCopy);
          } else {
            fallbackCopy();
          }
          return;
        }
        if (e.target.closest('#btnMapClearReplay')) {
          this._stopReplayAnimation();
          this.state.roundSnapshots = {};
          this._save();
          this.render();
          this.onToast('✕ Cleared saved Battle Round replay snapshots.');
          return;
        }
        if (e.target.closest('#btnMapToggleEditTerrain')) {
          this.terrainEditMode = !this.terrainEditMode;
          if (this.terrainEditMode) {
            this.rulerMode = false;
            this.pathMode = false;
            const ruins = this._ensureCustomRuins();
            if (this.selectedRuinIdx < 0 || this.selectedRuinIdx >= ruins.length) {
              this.selectedRuinIdx = ruins.length ? 0 : -1;
            }
          }
          this.render();
          return;
        }
        if (e.target.closest('#btnMapAddTallRuin') || e.target.closest('#btnMapAddLowRuin')) {
          const isLow = Boolean(e.target.closest('#btnMapAddLowRuin'));
          const ruins = this._ensureCustomRuins();
          if (ruins.length >= 24) {
            this.onToast('Maximum 24 terrain footprints per board.');
            return;
          }
          const nr = isLow
            ? { x: 27, y: 20, w: 6, h: 4, label: 'Low Ruin', rot: 0 }
            : { x: 27, y: 17, w: 6, h: 10, label: 'Custom L', rot: 0 };
          ruins.push(nr);
          this.selectedRuinIdx = ruins.length - 1;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapRotateRuin')) {
          const ruins = this._ensureCustomRuins();
          if (this.selectedRuinIdx >= 0 && ruins[this.selectedRuinIdx]) {
            ruins[this.selectedRuinIdx] = rotateRuinPiece(ruins[this.selectedRuinIdx]);
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapToggleRuinHeight')) {
          const ruins = this._ensureCustomRuins();
          const r = this.selectedRuinIdx >= 0 ? ruins[this.selectedRuinIdx] : null;
          if (r) {
            const isLow = /low/i.test(r.label || '');
            r.label = isLow ? 'Tall L-Ruin' : 'Low Ruin';
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapFlipBoard')) {
          const ruins = this._ensureCustomRuins();
          this.state.customRuins = flipRuins180(ruins);
          this._save();
          this.render();
          this.onToast('⇄ Flipped all terrain footprints 180° around board center!');
          return;
        }
        if (e.target.closest('#btnMapDeleteRuin')) {
          const ruins = this._ensureCustomRuins();
          if (this.selectedRuinIdx >= 0 && ruins[this.selectedRuinIdx]) {
            ruins.splice(this.selectedRuinIdx, 1);
            this.selectedRuinIdx = Math.min(this.selectedRuinIdx, ruins.length - 1);
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapResetTerrain')) {
          this.state.customRuins = null;
          this.selectedRuinIdx = -1;
          this._save();
          this.render();
          this.onToast('↺ Restored official tournament terrain footprint preset.');
          return;
        }
        if (e.target.closest('#btnMapTkBshock')) {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.battleShocked = !tk.battleShocked;
            this._save();
            this.render();
          }
          return;
        }
        const stickyBtn = e.target.closest('[data-map-sticky-obj]');
        if (stickyBtn) {
          const idx = parseInt(stickyBtn.dataset.mapStickyObj, 10);
          if (!this.state.stickyObjectives || typeof this.state.stickyObjectives !== 'object') this.state.stickyObjectives = {};
          const cur = this.state.stickyObjectives[idx] || null;
          const next = cur === null ? 'A' : (cur === 'A' ? 'B' : null);
          if (next) this.state.stickyObjectives[idx] = next;
          else delete this.state.stickyObjectives[idx];
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapSwapLos')) {
          const tmp = this.losFromId;
          this.losFromId = this.losToId;
          this.losToId = tmp;
          this.render();
          return;
        }
        if (e.target.closest('#btnMapSendLosArena')) {
          const losInfo = this._getActiveLosEvaluation();
          if (losInfo && typeof this.onSendLosToArena === 'function') {
            this.onSendLosToArena(losInfo);
          } else if (losInfo) {
            this.onToast(`⚔️ ${losInfo.from.label} → ${losInfo.to.label}: ${losInfo.result.edgeDistIn}" (${losInfo.result.label})`);
          }
          return;
        }
        if (e.target.closest('#btnMapClearRuler')) {
          this.ruler = null;
          this.render();
          return;
        }
        if (e.target.closest('#btnMapImportArmy')) {
          this._stopReplayAnimation();
          const imported = this.getArmyTokens() || [];
          if (!imported.length) {
            this.onToast('Add units in 🛡️ Army Builder first to deploy them on the map!');
            return;
          }
          const enemies = this.state.tokens.filter((t) => t.side === 'B');
          const deployed = imported.slice(0, 14).map((u, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            return {
              id: `bf-tk-${Date.now()}-${idx}`,
              unitId: u.unitId || null,
              label: String(u.label || 'Unit').slice(0, 18),
              side: 'A',
              x: 5 + col * 7,
              y: Math.min(40, 5 + row * 5.6),
              moveIn: nonNegNum(u.moveIn, 6),
              rangeIn: nonNegNum(u.rangeIn, 24),
              radiusIn: u.isVehicle ? 2.0 : 1.4,
              screenIn: u.hasOmni12 ? 12 : 9,
              loneOpIn: Math.max(0, Number(u.loneOpIn) || 0),
              models: Math.max(1, Number(u.models) || 1),
              oc: u.oc != null ? Math.max(0, Number(u.oc) || 0) : 2,
              pts: Number(u.pts) || 100,
              inReserves: false,
              battleShocked: false
            };
          });
          this.state.tokens = [...deployed, ...enemies];
          this.selectedId = deployed[0] ? deployed[0].id : null;
          this.losFromId = null;
          this.losToId = null;
          if (this.losMode) this._ensureLosPair();
          this._save();
          this.render();
          this.onToast(`🗺️ Deployed ${deployed.length} units from your Battle Forge Army onto the 60"×44" board!`);
          return;
        }
        const addBtn = e.target.closest('[data-map-add-side]');
        if (addBtn) {
          const side = addBtn.dataset.mapAddSide === 'B' ? 'B' : 'A';
          const inp = this.container.querySelector('#inpMapNewToken');
          const lbl = (inp && inp.value.trim()) || (side === 'A' ? `Friendly ${this.state.tokens.length + 1}` : `Enemy ${this.state.tokens.length + 1}`);
          const tk = {
            id: `tk-${Date.now()}`,
            label: lbl.slice(0, 20),
            side,
            x: side === 'A' ? 12 : 48,
            y: 22,
            moveIn: 6,
            rangeIn: 24,
            radiusIn: 1.4,
            screenIn: 9,
            models: 5,
            oc: 2,
            battleShocked: false
          };
          this.state.tokens.push(tk);
          this.selectedId = tk.id;
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnMapDeleteSelected')) {
          if (this.selectedId) {
            this.state.tokens = this.state.tokens.filter((t) => t.id !== this.selectedId);
            this.selectedId = this.state.tokens[0] ? this.state.tokens[0].id : null;
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnMapReset')) {
          this._stopReplayAnimation();
          this.state.tokens = createDefaultTokens();
          this.state.stickyObjectives = {};
          this.state.customRuins = null;
          this.state.roundSnapshots = {};
          this.terrainEditMode = false;
          this.selectedRuinIdx = -1;
          this.selectedId = this.state.tokens[0].id;
          this.losFromId = null;
          this.losToId = null;
          if (this.losMode) this._ensureLosPair();
          this.ruler = null;
          this.rulerMode = false;
          this.pathPoints = [];
          this.pathMode = false;
          this.pathPivotPenalty = false;
          this._save();
          this.render();
          this.onToast('↺ Reset 60"×44" deployment tokens & terrain preset.');
        }
      });
    }

    _bindCanvasPointer(canvas) {
      const getMetrics = () => {
        const rect = canvas.getBoundingClientRect();
        const pad = 22;
        const scale = Math.min((canvas.width - pad * 2) / BOARD_W, (canvas.height - pad * 2) / BOARD_H);
        return { rect, pad, scale };
      };
      const eventToCanvas = (e, rect) => [
        (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
        (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height))
      ];

      const findTokenAt = (cx, cy, pad, scale) => {
        let hit = null;
        let bestDist = Infinity;
        for (const tk of this.state.tokens) {
          if (tk.inReserves) continue;
          const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
          const d = Math.hypot(cx - tx, cy - ty);
          if (d <= Math.max(20, (tk.radiusIn || 1.4) * scale + 8) && d < bestDist) {
            hit = tk;
            bestDist = d;
          }
        }
        return hit;
      };

      const findRuinAt = (cx, cy, pad, scale) => {
        const terr = this._getActiveTerrain();
        const ruins = terr.ruins || [];
        for (let i = ruins.length - 1; i >= 0; i--) {
          const r = ruins[i];
          const rx = pad + r.x * scale;
          const ry = pad + r.y * scale;
          const rw = r.w * scale;
          const rh = r.h * scale;
          if (cx >= rx && cx <= rx + rw && cy >= ry && cy <= ry + rh) return i;
        }
        return -1;
      };

      canvas.addEventListener('pointerdown', (e) => {
        if (this._replayTokensOverride) {
          this._stopReplayAnimation();
          this.draw();
          const exitBtn = this.container && this.container.querySelector('#btnMapExitReplayView');
          if (exitBtn) exitBtn.remove();
          this.onToast('↩ Exited Replay preview — back on Live Board.');
          return;
        }
        const { rect, pad, scale } = getMetrics();
        const [cx, cy] = eventToCanvas(e, rect);
        if (this.pathMode && !e.shiftKey) {
          const hitTk = findTokenAt(cx, cy, pad, scale);
          const [bx, by] = hitTk ? [hitTk.x, hitTk.y] : this._canvasToBoard(cx, cy, pad, scale);
          const sx = Math.round(bx * 2) / 2;
          const sy = Math.round(by * 2) / 2;
          if (this.pathPoints.length >= 12) {
            this.onToast('Maximum 12 waypoints per path — tap ✕ Clear to start a new route.');
            return;
          }
          this.pathPoints.push({ x: sx, y: sy, label: hitTk ? hitTk.label : `W${this.pathPoints.length + 1}` });
          this.draw();
          this._updatePathBarDOM();
          return;
        }
        if (this.terrainEditMode && !this.rulerMode && !e.shiftKey) {
          const rIdx = findRuinAt(cx, cy, pad, scale);
          if (rIdx >= 0) {
            const ruins = this._ensureCustomRuins();
            this.selectedRuinIdx = rIdx;
            this._draggingRuinIdx = rIdx;
            const [bx, by] = this._canvasToBoard(cx, cy, pad, scale);
            this._ruinDragOffset = { dx: bx - ruins[rIdx].x, dy: by - ruins[rIdx].y };
            if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
            this.draw();
            if (this.losMode) this._updateLosStripDOM();
            return;
          }
        }
        const hit = findTokenAt(cx, cy, pad, scale);
        if (hit && !this.rulerMode && !e.shiftKey) {
          this.selectedId = hit.id;
          if (this.losMode) {
            if (hit.side === 'A') this.losFromId = hit.id;
            else this.losToId = hit.id;
          }
          this._draggingId = hit.id;
          if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
          // Avoid rebuilding innerHTML here — destroying the active canvas severs pointer capture mid-drag!
          this.draw();
          const coordEl = this.container && this.container.querySelector('#mapSelectedReadout');
          if (coordEl) coordEl.textContent = this._formatSelectedReadout(hit);
          this._updateLosStripDOM();
          return;
        }
        // Interactive Inch-Measure Ruler: active in Ruler Mode, Shift-drag, or dragging anywhere on empty board!
        const [bx, by] = hit ? [hit.x, hit.y] : this._canvasToBoard(cx, cy, pad, scale);
        const sx = Math.round(bx * 2) / 2;
        const sy = Math.round(by * 2) / 2;
        this._measuring = true;
        this.ruler = { x1: sx, y1: sy, x2: sx, y2: sy, fromLabel: hit ? hit.label : '', toLabel: '' };
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
        this.draw();
      });

      canvas.addEventListener('pointermove', (e) => {
        const { rect, pad, scale } = getMetrics();
        const [cx, cy] = eventToCanvas(e, rect);
        if (this._measuring && this.ruler) {
          const snapHit = findTokenAt(cx, cy, pad, scale);
          const [bx, by] = snapHit ? [snapHit.x, snapHit.y] : this._canvasToBoard(cx, cy, pad, scale);
          this.ruler.x2 = Math.round(bx * 2) / 2;
          this.ruler.y2 = Math.round(by * 2) / 2;
          this.ruler.toLabel = snapHit ? snapHit.label : '';
          this.draw();
          const coordEl = this.container.querySelector('#mapSelectedReadout');
          if (coordEl) coordEl.textContent = this._formatRulerReadout();
          return;
        }
        if (this._draggingRuinIdx >= 0) {
          const ruins = this._ensureCustomRuins();
          const r = ruins[this._draggingRuinIdx];
          if (r) {
            const [bx, by] = this._canvasToBoard(cx, cy, pad, scale);
            r.x = Math.max(0, Math.min(BOARD_W - r.w, Math.round((bx - this._ruinDragOffset.dx) * 2) / 2));
            r.y = Math.max(0, Math.min(BOARD_H - r.h, Math.round((by - this._ruinDragOffset.dy) * 2) / 2));
            this.draw();
            if (this.losMode) this._updateLosStripDOM();
            if (this.state.showStagingShadows) this._updateShadowBarDOM();
          }
          return;
        }
        if (!this._draggingId) return;
        const tk = this.state.tokens.find((t) => t.id === this._draggingId);
        if (!tk) return;
        const [bx, by] = this._canvasToBoard(cx, cy, pad, scale);
        tk.x = Math.round(bx * 2) / 2;
        tk.y = Math.round(by * 2) / 2;
        this.draw();
        const coordEl = this.container.querySelector('#mapSelectedReadout');
        if (coordEl) coordEl.textContent = this._formatSelectedReadout(tk);
        if (this.losMode) this._updateLosStripDOM();
        if (this.state.showOcControl) this._updateOcBarDOM();
        if (this.state.showStagingShadows) this._updateShadowBarDOM();
      });

      const stopDrag = () => {
        if (this._measuring) {
          this._measuring = false;
          if (this.ruler && computeDistanceInches({ x: this.ruler.x1, y: this.ruler.y1 }, { x: this.ruler.x2, y: this.ruler.y2 }) < 0.6) {
            this.ruler = null;
          }
          this.render();
          return;
        }
        if (this._draggingRuinIdx >= 0) {
          this._draggingRuinIdx = -1;
          this._save();
          this.render();
          return;
        }
        if (!this._draggingId) return;
        this._draggingId = null;
        this._save();
        this.render();
      };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
    }

    _ensureLosPair() {
      const tks = (this.state.tokens || []).filter((t) => !t.inReserves);
      if (tks.length < 2) {
        this.losFromId = tks[0] ? tks[0].id : null;
        this.losToId = null;
        return;
      }
      if (!tks.some((t) => t.id === this.losFromId)) {
        const prefA = tks.find((t) => t.id === this.selectedId && t.side === 'A') || tks.find((t) => t.side === 'A') || tks[0];
        this.losFromId = prefA.id;
      }
      if (!tks.some((t) => t.id === this.losToId) || this.losToId === this.losFromId) {
        const fromTk = tks.find((t) => t.id === this.losFromId) || tks[0];
        const opp = tks.filter((t) => t.side !== fromTk.side && t.id !== fromTk.id);
        const pool = opp.length ? opp : tks.filter((t) => t.id !== fromTk.id);
        let best = pool[0];
        let bestD = Infinity;
        for (const cand of pool) {
          const d = computeDistanceInches(fromTk, cand);
          if (d < bestD) { bestD = d; best = cand; }
        }
        this.losToId = best ? best.id : null;
      }
    }

    _getActiveLosEvaluation() {
      if (!this.losMode) return null;
      this._ensureLosPair();
      const from = (this.state.tokens || []).find((t) => t.id === this.losFromId);
      const to = (this.state.tokens || []).find((t) => t.id === this.losToId);
      if (!from || !to || from.id === to.id) return null;
      const terr = this._getActiveTerrain();
      return { from, to, terrain: terr, result: evaluateLineOfSight(from, to, terr) };
    }

    _updateLosStripDOM() {
      const selFrom = this.container && this.container.querySelector('#selMapLosFrom');
      const selTo = this.container && this.container.querySelector('#selMapLosTo');
      const info = this._getActiveLosEvaluation();
      if (selFrom && this.losFromId && selFrom.value !== this.losFromId) selFrom.value = this.losFromId;
      if (selTo && this.losToId && selTo.value !== this.losToId) selTo.value = this.losToId;
      const box = this.container && this.container.querySelector('#mapLosVerdictText');
      if (!box) return;
      if (!info || !info.result) { box.textContent = 'Place at least 2 units to cast Line-of-Sight.'; return; }
      const r = info.result;
      const flags = [];
      flags.push(`${r.edgeDistIn}" edge-to-edge`);
      flags.push(r.weaponRange <= 0
        ? '⚔️ Melee Only (No Ranged)'
        : (r.inRange ? (r.halfRange ? `In Half-Range (≤${Math.round(r.weaponRange / 2)}")` : `In ${r.weaponRange}" Range`) : `Out of ${r.weaponRange}" Range`));
      if (r.withinEngagement) flags.push('⚔️ Engagement Range (≤1")');
      else if (r.loneOpSafe) flags.push(`👻 >${r.loneOpThreshold || 12}" (${r.targetLoneOpIn ? `Lone Op ${r.targetLoneOpIn}"` : 'Lone Op'} Protected)`);
      box.innerHTML = `<strong style="color:${r.color};">${esc(r.label)}</strong> · <span>${esc(flags.join(' · '))}</span>`;
    }

    _updatePathBarDOM() {
      const bar = this.container && this.container.querySelector('.tmap-path-bar');
      const selTk = this.state.tokens.find((t) => t.id === this.selectedId) || null;
      const pathEval = evaluatePathRoute(this.pathPoints || [], this._getActiveTerrain(), {
        pivotPenalty: this.pathPivotPenalty,
        moveIn: selTk ? nonNegNum(selTk.moveIn, 6) : 6,
        chargeMod: this.pathChargeMod || 0
      });
      const statsEl = bar && bar.querySelector('.tmap-path-stats');
      if (statsEl) {
        statsEl.innerHTML = pathEval && pathEval.pointCount >= 2 ? `
          <span><strong>${pathEval.effectivePathIn}"</strong> total${pathEval.pivotPenalty ? ` (${pathEval.rawPathIn}" + 2" pivot)` : ''} · Direct: ${pathEval.directIn}"${pathEval.detourDeltaIn > 0.1 ? ` (+${pathEval.detourDeltaIn}" detour)` : ''}</span>
          <span>${pathEval.cleanAroundRuins ? '✅ Clean Around Ruins' : `🧱 Crosses ${pathEval.crossesRuinCount} Ruin Wall${pathEval.crossesRuinCount > 1 ? 's' : ''} (Breachable Infantry Only)`}</span>
          <span>🎲 Direct Charge: <strong>${pathEval.directChargeRoll > 12 ? 'Impossible (>12")' : `${pathEval.directChargeRoll}+ (${Math.round(pathEval.pCharge * 100)}% · ${Math.round(pathEval.pChargeReroll * 100)}% RR)`}</strong></span>
          ${selTk ? `<span>🏃 After ${pathEval.moveIn}" Move: <strong>${pathEval.canReachWithMove ? '✅ Reaches in Move!' : (pathEval.postMoveChargeRoll > 12 ? `Too Far (${pathEval.remainingAfterMoveIn}" left)` : `Needs ${pathEval.postMoveChargeRoll}+ (${Math.round(pathEval.pPostMoveCharge * 100)}% · ${Math.round(pathEval.pPostMoveChargeReroll * 100)}% RR)`)}</strong></span>` : ''}
        ` : '<span style="color:var(--muted);">Click waypoints on the 60"×44" board (or tokens) to route around ruin walls and calculate exact 2D6 Charge odds.</span>';
      }
      const undoBtn = bar && bar.querySelector('#btnMapPathUndo');
      const clrBtn = bar && bar.querySelector('#btnMapPathClear');
      if (undoBtn) undoBtn.disabled = !this.pathPoints.length;
      if (clrBtn) clrBtn.disabled = !this.pathPoints.length;
      const togBtn = this.container && this.container.querySelector('#btnMapTogglePath');
      if (togBtn) {
        togBtn.innerHTML = `<span class="dot"></span> 📐 Path + Charge${this.pathPoints.length >= 2 ? ` (${pathEval.effectivePathIn}")` : ''}`;
      }
    }

    _updateOcBarDOM() {
      const bar = this.container && this.container.querySelector('.tmap-oc-bar');
      if (!bar) return;
      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      const ocEval = evaluateObjectives(this.state.tokens, dep, this.state.stickyObjectives);
      const totEl = bar.querySelector('.tmap-oc-totals');
      if (totEl) {
        totEl.innerHTML = `
          <span class="tmap-oc-p1">🔵 P1 Holds ${ocEval.heldA}/${ocEval.objectives.length} (~${ocEval.estPrimaryA} VP)</span>
          <span class="tmap-oc-p2">🔴 P2 Holds ${ocEval.heldB}/${ocEval.objectives.length} (~${ocEval.estPrimaryB} VP)</span>
          ${ocEval.contested ? `<span class="tmap-oc-tie">⚔️ ${ocEval.contested} Contested</span>` : ''}
        `;
      }
      ocEval.objectives.forEach((ob) => {
        const btn = bar.querySelector(`[data-map-sticky-obj="${ob.idx}"]`);
        if (btn) {
          const badge = ob.stickySide ? `📌${ob.stickySide === 'A' ? 'P1' : 'P2'}` : (ob.controller === 'A' ? '🔵' : (ob.controller === 'B' ? '🔴' : (ob.controller === 'contested' ? '⚔️' : '○')));
          btn.textContent = `${ob.code} ${badge} (${ob.ocA}v${ob.ocB})`;
        }
      });
    }

    _formatRulerReadout() {
      if (!this.ruler) return '';
      const d = computeDistanceInches({ x: this.ruler.x1, y: this.ruler.y1 }, { x: this.ruler.x2, y: this.ruler.y2 });
      const c = measureRulerCallout(d);
      const span = this.ruler.fromLabel && this.ruler.toLabel
        ? `${this.ruler.fromLabel} → ${this.ruler.toLabel}: `
        : (this.ruler.fromLabel ? `From ${this.ruler.fromLabel}: ` : 'Measured: ');
      return `📏 ${span}${c.badge} (${this.ruler.x1}",${this.ruler.y1}" → ${this.ruler.x2}",${this.ruler.y2}")`;
    }

    _formatSelectedReadout(tk) {
      if (!tk) return 'Click or drag any unit token on the 60"×44" board.';
      if (tk.inReserves) return `${tk.label} is currently in Reserves / Deep Strike off-board — tap ⚡ Deploy in the Reserves Tray to land it.`;
      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      let nearestObj = Infinity;
      for (const [ox, oy] of dep.objectives) {
        const d = Math.hypot(tk.x - ox, tk.y - oy);
        if (d < nearestObj) nearestObj = d;
      }
      const enemies = this.state.tokens.filter((t) => t.side !== tk.side && !t.inReserves);
      let nearestEn = null;
      let nearestEnD = Infinity;
      for (const en of enemies) {
        const d = computeDistanceInches(tk, en);
        if (d < nearestEnD) { nearestEnD = d; nearestEn = en; }
      }
      const enTxt = nearestEn ? ` · Nearest Enemy (${nearestEn.label}): ${nearestEnD.toFixed(1)}"` : '';
      return `${tk.label} @ (${tk.x.toFixed(1)}", ${tk.y.toFixed(1)}") · Nearest Obj: ${nearestObj.toFixed(1)}"${enTxt}`;
    }

    _stopReplayAnimation() {
      this._replayPlaying = false;
      if (this._replayRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this._replayRaf);
      }
      this._replayRaf = null;
      this._replayTokensOverride = null;
      this._replayHudLabel = '';
    }

    _startReplayAnimation() {
      const snaps = this.state.roundSnapshots || {};
      const rds = Object.keys(snaps).map(Number).filter((r) => r >= 1 && r <= 5 && snaps[r]).sort((a, b) => a - b);
      if (rds.length < 2) {
        this.onToast('📸 Capture at least 2 Battle Round snapshots (e.g. Rd 1 & Rd 2) to play an animated replay!');
        return;
      }
      this._stopReplayAnimation();
      this._replayPlaying = true;
      const segDurationMs = 1350;
      const totalSegs = rds.length - 1;
      const startTs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const step = (now) => {
        if (!this._replayPlaying) return;
        const elapsed = (now - startTs);
        const totalMs = totalSegs * segDurationMs;
        if (elapsed >= totalMs) {
          const lastRd = rds[rds.length - 1];
          const lastSnap = snaps[lastRd];
          this.replayRound = lastRd;
          this._replayPlaying = false;
          this._replayTokensOverride = lastSnap.tokens.map((t) => ({ ...t }));
          this._replayHudLabel = `🎬 REPLAY COMPLETE · RD ${lastRd}${lastSnap.score ? ` · ${lastSnap.score.p1Vp}–${lastSnap.score.p2Vp} VP` : ''}`;
          this.render();
          return;
        }
        const segIdx = Math.min(totalSegs - 1, Math.floor(elapsed / segDurationMs));
        const t = (elapsed - segIdx * segDurationMs) / segDurationMs;
        const sA = snaps[rds[segIdx]];
        const sB = snaps[rds[segIdx + 1]];
        this.replayRound = rds[segIdx + (t > 0.5 ? 1 : 0)];
        this._replayTokensOverride = interpolateReplayTokens(sA, sB, t);
        this._replayHudLabel = `🎬 PLAYING RD ${rds[segIdx]} → RD ${rds[segIdx + 1]}${sB.score ? ` · ${sB.score.p1Vp}–${sB.score.p2Vp} VP` : ''}`;
        this.draw();
        if (typeof requestAnimationFrame === 'function') {
          this._replayRaf = requestAnimationFrame(step);
        }
      };
      this.render();
      if (typeof requestAnimationFrame === 'function') {
        this._replayRaf = requestAnimationFrame(step);
      }
    }

    draw() {
      const canvas = this._canvas;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const pad = 22;
      const scale = Math.min((w - pad * 2) / BOARD_W, (h - pad * 2) / BOARD_H);
      const bw = BOARD_W * scale;
      const bh = BOARD_H * scale;
      const ox = pad;
      const oy = pad;

      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      const terr = this._getActiveTerrain();
      const isOled = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'oled';
      const cbMode = typeof document !== 'undefined' && document.documentElement.dataset.cb === '1';
      const colSideA = cbMode ? '#0072B2' : '#0284c7';
      const colSideB = cbMode ? '#D55E00' : '#e11d48';
      const activeTokens = Array.isArray(this._replayTokensOverride)
        ? this._replayTokensOverride
        : this.state.tokens.filter((t) => !t.inReserves);

      // Dark / OLED True-Black tactical mat
      ctx.fillStyle = isOled ? '#000000' : '#090e1a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = isOled ? '#05070c' : '#0f172a';
      ctx.fillRect(ox, oy, bw, bh);

      // 6" tactical grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= BOARD_W; gx += 6) {
        const px = ox + gx * scale;
        ctx.beginPath(); ctx.moveTo(px, oy); ctx.lineTo(px, oy + bh); ctx.stroke();
      }
      for (let gy = 0; gy <= BOARD_H; gy += 6) {
        const py = oy + gy * scale;
        ctx.beginPath(); ctx.moveTo(ox, py); ctx.lineTo(ox + bw, py); ctx.stroke();
      }

      // Deployment Zones
      for (const z of dep.zones) {
        ctx.save();
        ctx.beginPath();
        z.poly.forEach(([x, y], i) => {
          const [px, py] = this._boardToCanvas(x, y, pad, scale);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = z.side === 'A'
          ? (cbMode ? 'rgba(0, 114, 178, 0.16)' : 'rgba(56, 189, 248, 0.14)')
          : (cbMode ? 'rgba(213, 94, 0, 0.16)' : 'rgba(244, 63, 94, 0.14)');
        ctx.fill();
        ctx.strokeStyle = z.side === 'A'
          ? (cbMode ? 'rgba(86, 180, 233, 0.72)' : 'rgba(56, 189, 248, 0.65)')
          : (cbMode ? 'rgba(230, 159, 0, 0.72)' : 'rgba(244, 63, 94, 0.65)');
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.restore();
      }

      // 9" Deep Strike Screening Bubbles (Friendly Side A)
      if (this.state.showScreen9) {
        for (const tk of activeTokens) {
          if (tk.side !== 'A') continue;
          const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
          const screenIn = Number(tk.screenIn) || 9;
          const radPx = (screenIn + (tk.radiusIn || 1.4)) * scale;
          ctx.save();
          ctx.beginPath();
          ctx.arc(tx, ty, radPx, 0, Math.PI * 2);
          ctx.fillStyle = screenIn >= 12 ? 'rgba(16, 185, 129, 0.16)' : 'rgba(234, 179, 8, 0.12)';
          ctx.fill();
          ctx.strokeStyle = screenIn >= 12 ? 'rgba(52, 211, 153, 0.65)' : 'rgba(250, 204, 21, 0.50)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Deep Strike / Rapid Ingress Open Landing Pockets Overlay (v5.6.0)
      if (this.state.showDsPockets) {
        const pk = computeDeepStrikePockets(activeTokens, { dropSide: this.state.dsDropSide, dropDistIn: this.state.dsDropDistIn });
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, bw, bh);
        ctx.clip();
        const cellW = 2 * scale;
        ctx.fillStyle = cbMode ? 'rgba(86, 180, 233, 0.22)' : 'rgba(16, 185, 129, 0.20)';
        for (const cell of pk.openCells) {
          const cx = ox + (cell.x - 1) * scale;
          const cy = oy + (cell.y - 1) * scale;
          ctx.fillRect(cx, cy, cellW + 0.5, cellW + 0.5);
        }
        if (pk.bestSpot) {
          const [bx, by] = this._boardToCanvas(pk.bestSpot.x, pk.bestSpot.y, pad, scale);
          ctx.beginPath();
          ctx.arc(bx, by, 1.8 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = cbMode ? '#56B4E9' : '#34d399';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold 9.5px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = cbMode ? '#bae6fd' : '#a7f3d0';
          ctx.fillText(`🎯 ${pk.dropDistIn}" DROP`, bx, by - 1.8 * scale - 4);
        }
        ctx.restore();
      }

      // Safe Staging Shadows / Enemy Firing-Lane Visibility Heatmap (v7.0.0)
      if (this.state.showStagingShadows) {
        const shadowShooter = this._getShadowShooter(activeTokens);
        if (shadowShooter) {
          const scCtx = this.getScoreContext() || {};
          const vis = computeFiringLaneVisibility(shadowShooter, terr, {
            stepIn: 2,
            maxVisibilityIn: scCtx.twistId === 'night-fighting' ? 18 : 0,
            ignoreObscuring: scCtx.twistId === 'nowhere-to-hide'
          });
          ctx.save();
          ctx.beginPath();
          ctx.rect(ox, oy, bw, bh);
          ctx.clip();
          const cellW = vis.stepIn * scale;
          // Exposed Firing Lanes (Red / Vermilion warning)
          ctx.fillStyle = cbMode ? 'rgba(213, 94, 0, 0.22)' : 'rgba(239, 68, 68, 0.20)';
          for (const cell of vis.exposedCells) {
            ctx.fillRect(ox + (cell.x - vis.stepIn / 2) * scale, oy + (cell.y - vis.stepIn / 2) * scale, cellW + 0.5, cellW + 0.5);
          }
          // Safe Staging Shadows (Hidden behind Obscuring Ruins inside weapon range)
          ctx.fillStyle = cbMode ? 'rgba(0, 114, 178, 0.22)' : 'rgba(16, 185, 129, 0.18)';
          for (const cell of vis.safeCells) {
            ctx.fillRect(ox + (cell.x - vis.stepIn / 2) * scale, oy + (cell.y - vis.stepIn / 2) * scale, cellW + 0.5, cellW + 0.5);
          }
          ctx.restore();
        }
      }

      // Selected Token Weapon Threat Ring
      const selTk = activeTokens.find((t) => t.id === this.selectedId);
      const selRangeIn = selTk ? nonNegNum(selTk.rangeIn, 24) : 0;
      if (this.state.showRangeRings && selTk && selRangeIn > 0) {
        const [tx, ty] = this._boardToCanvas(selTk.x, selTk.y, pad, scale);
        const rPx = selRangeIn * scale;
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, bw, bh);
        ctx.clip();
        ctx.beginPath();
        ctx.arc(tx, ty, rPx, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([8, 5]);
        ctx.stroke();
        ctx.restore();
      }

      // Turn-1 Enemy Movement + Charge Threat Zones (M+7" avg charge / M+10" high-roll / M+Gun firing lane)
      if (this.state.showThreatZones) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, bw, bh);
        ctx.clip();
        const foes = activeTokens.filter((t) => t.side === 'B');
        for (const tk of foes) {
          const tz = computeThreatZones(tk);
          if (tz.moveIn <= 0) continue; // Immobile Fortifications cannot Move or Charge
          const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
          const baseRad = Number(tk.radiusIn) || 1.5;
          // M + 10" High-Roll Charge Ring (amber dashed)
          const rHigh = (tz.highChargeIn + baseRad) * scale;
          ctx.beginPath();
          ctx.arc(tx, ty, rHigh, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 5]);
          ctx.stroke();
          // M + 7" Average Charge Threat Zone (crimson fill + solid border)
          const rAvg = (tz.avgChargeIn + baseRad) * scale;
          ctx.beginPath();
          ctx.arc(tx, ty, rAvg, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.11)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([]);
          ctx.stroke();
          // Compact threat radius label on the left edge of the enemy ring
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fda4af';
          const lblX = Math.max(ox + 26, tx - rAvg + 24);
          ctx.fillText(`⚡${tz.avgChargeIn}"/${tz.highChargeIn}"`, lblX, ty - 4);
        }
        // For the selected token (Friendly or Enemy), also show M + Gun Range Move-and-Shoot Threat!
        if (selTk && selRangeIn > 0) {
          const tzSel = computeThreatZones(selTk);
          const [sx, sy] = this._boardToCanvas(selTk.x, selTk.y, pad, scale);
          const rShoot = (tzSel.moveShootIn + (selTk.radiusIn || 1.4)) * scale;
          ctx.beginPath();
          ctx.arc(sx, sy, rShoot, 0, Math.PI * 2);
          ctx.strokeStyle = selTk.side === 'B' ? 'rgba(248, 113, 113, 0.65)' : 'rgba(56, 189, 248, 0.62)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([10, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = selTk.side === 'B' ? '#fca5a5' : '#7dd3fc';
          const shX = Math.max(ox + 34, Math.min(ox + bw - 34, sx + (selTk.side === 'B' ? -rShoot + 34 : rShoot - 34)));
          ctx.fillText(`M+Gun ${tzSel.moveShootIn}"`, shX, Math.max(oy + 14, sy - 6));
        }
        ctx.restore();
      }

      // Terrain Footprints (GW/WTC Obscuring Ruins)
      const activeLos = this.losMode ? this._getActiveLosEvaluation() : null;
      const losBlockingSet = new Set(activeLos && activeLos.result ? activeLos.result.blockingRuins : []);
      const losCoverSet = new Set(activeLos && activeLos.result ? activeLos.result.coverRuins : []);
      terr.ruins.forEach((r, ri) => {
        const rx = ox + r.x * scale;
        const ry = oy + r.y * scale;
        const rw = r.w * scale;
        const rh = r.h * scale;
        const isSelRuin = this.terrainEditMode && ri === this.selectedRuinIdx;
        const isLosBlock = losBlockingSet.has(ri);
        const isLosCov = !isLosBlock && losCoverSet.has(ri);
        const isLow = /low/i.test(r.label || '');
        ctx.fillStyle = isSelRuin ? 'rgba(250, 204, 21, 0.28)' : (isLosBlock ? 'rgba(239, 68, 68, 0.34)' : (isLosCov ? 'rgba(245, 158, 11, 0.28)' : (isLow ? 'rgba(100, 116, 139, 0.36)' : 'rgba(71, 85, 105, 0.55)')));
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = isSelRuin ? '#facc15' : (isLosBlock ? '#ef4444' : (isLosCov ? '#f59e0b' : 'rgba(203, 213, 225, 0.62)'));
        ctx.lineWidth = (isSelRuin || isLosBlock || isLosCov) ? 2.4 : 1.6;
        if (isSelRuin) ctx.setLineDash([5, 3]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        // L-shaped solid blocking wall visual inside footprint (respecting 90° rotation!)
        const rot = ((Number(r.rot) || 0) % 4 + 4) % 4;
        ctx.strokeStyle = isSelRuin ? '#fef08a' : (isLosBlock ? '#fca5a5' : (isLow ? 'rgba(226, 232, 240, 0.65)' : '#f8fafc'));
        ctx.lineWidth = isLow ? 2 : 3;
        ctx.beginPath();
        if (rot === 1) {
          ctx.moveTo(rx + 2, ry + 2);
          ctx.lineTo(rx + rw - 2, ry + 2);
          ctx.lineTo(rx + rw - 2, ry + rh - 2);
        } else if (rot === 2) {
          ctx.moveTo(rx + rw - 2, ry + 2);
          ctx.lineTo(rx + rw - 2, ry + rh - 2);
          ctx.lineTo(rx + 2, ry + rh - 2);
        } else if (rot === 3) {
          ctx.moveTo(rx + rw - 2, ry + rh - 2);
          ctx.lineTo(rx + 2, ry + rh - 2);
          ctx.lineTo(rx + 2, ry + 2);
        } else {
          ctx.moveTo(rx + 2, ry + rh - 2);
          ctx.lineTo(rx + 2, ry + 2);
          ctx.lineTo(rx + rw - 2, ry + 2);
        }
        ctx.stroke();
        ctx.fillStyle = isSelRuin ? '#fef08a' : (isLosBlock ? '#fecaca' : (isLosCov ? '#fde68a' : 'rgba(226, 232, 240, 0.72)'));
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const lblY = isLow ? (ry + rh - 6) : (ry + rh / 2 + 3);
        const capTxt = isSelRuin ? `${r.label || 'Ruin'} (${r.w}"×${r.h}")` : (isLosBlock ? 'OBSCURING' : (r.label || 'Ruin'));
        ctx.fillText(capTxt, rx + rw / 2, lblY);
      });

      // Objective Markers (3" control ring + 40mm center marker + Live OC Ownership Coloring & Sticky Badges!)
      if (this.state.showObjectives) {
        const ocEval = evaluateObjectives(activeTokens, dep, this.state.stickyObjectives);
        ocEval.objectives.forEach((ob, idx) => {
          const [px, py] = this._boardToCanvas(ob.x, ob.y, pad, scale);
          const colFill = !this.state.showOcControl ? 'rgba(234, 179, 8, 0.14)'
            : (ob.controller === 'A' ? (cbMode ? 'rgba(0, 114, 178, 0.25)' : 'rgba(56, 189, 248, 0.22)')
              : (ob.controller === 'B' ? (cbMode ? 'rgba(213, 94, 0, 0.25)' : 'rgba(244, 63, 94, 0.22)')
                : (ob.controller === 'contested' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(234, 179, 8, 0.14)')));
          const colStroke = !this.state.showOcControl ? 'rgba(234, 179, 8, 0.75)'
            : (ob.controller === 'A' ? (cbMode ? '#56B4E9' : '#38bdf8')
              : (ob.controller === 'B' ? (cbMode ? '#D55E00' : '#f43f5e')
                : (ob.controller === 'contested' ? '#f59e0b' : 'rgba(234, 179, 8, 0.75)')));
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 3.8 * scale, 0, Math.PI * 2);
          ctx.fillStyle = colFill;
          ctx.fill();
          ctx.strokeStyle = colStroke;
          ctx.lineWidth = ob.controller !== 'unclaimed' && this.state.showOcControl ? 2.1 : 1.4;
          if (ob.isStickyHold && this.state.showOcControl) ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(px, py, 0.85 * scale, 0, Math.PI * 2);
          ctx.fillStyle = colStroke;
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`O${idx + 1}`, px, py + 3);
          if (this.state.showOcControl && (ob.ocA > 0 || ob.ocB > 0 || ob.stickySide)) {
            const tag = ob.isStickyHold
              ? `📌 ${ob.stickySide === 'A' ? 'P1' : 'P2'} STICKY`
              : `${ob.ocA}v${ob.ocB} OC${ob.stickySide ? ' 📌' : ''}`;
            ctx.font = 'bold 9px ui-monospace, monospace';
            const tw = ctx.measureText(tag).width + 10;
            const bx = px - tw / 2;
            const by = py + 14;
            ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
            ctx.strokeStyle = colStroke;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(bx, by, tw, 15, 4);
            else ctx.rect(bx, by, tw, 15);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(tag, px, by + 11);
          }
          ctx.restore();
        });
      }

      // Board Outer Border & Dimension Labels
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.75)';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(ox, oy, bw, bh);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('60" Battlefield Width (11th Edition Strike Force)', ox + bw / 2, oy - 7);
      ctx.fillText('44" Height · Drag tokens to move, or drag empty board (or 📏 Ruler) to measure exact inches', ox + bw / 2, oy + bh + 15);

      // Draggable Unit Tokens (with Replay Movement Trails!)
      for (const tk of activeTokens) {
        const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
        if (tk._fromX != null && tk._fromY != null && Math.hypot(tk.x - tk._fromX, tk.y - tk._fromY) >= 0.8) {
          const [fx, fy] = this._boardToCanvas(tk._fromX, tk._fromY, pad, scale);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(tx, ty);
          ctx.strokeStyle = tk.side === 'A'
            ? (cbMode ? 'rgba(86, 180, 233, 0.78)' : 'rgba(56, 189, 248, 0.72)')
            : (cbMode ? 'rgba(213, 94, 0, 0.78)' : 'rgba(244, 63, 94, 0.72)');
          ctx.lineWidth = 2.2;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();
        }
        const r = Math.max(11, (tk.radiusIn || 1.4) * scale);
        const isSel = tk.id === this.selectedId;
        ctx.save();
        if (tk._ghostAlpha != null) ctx.globalAlpha = Math.max(0.15, Math.min(1, tk._ghostAlpha));
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fillStyle = tk.side === 'A' ? colSideA : colSideB;
        ctx.fill();
        ctx.lineWidth = isSel ? 3.2 : 2;
        ctx.strokeStyle = isSel ? '#facc15' : '#f8fafc';
        ctx.stroke();
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(7, 10, 18, 0.92)';
        ctx.strokeText(tk.label.slice(0, 12), tx, ty - r - 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(tk.label.slice(0, 12), tx, ty - r - 4);
        ctx.font = 'bold 8.5px monospace';
        const tkOc = getTokenEffectiveOc(tk);
        const subLbl = tk.battleShocked ? 'BS! 0' : (this.state.showOcControl ? `OC${tkOc}` : (tk.side === 'A' ? `${tk.screenIn || 9}"` : 'FOE'));
        ctx.fillStyle = tk.battleShocked ? '#fde047' : '#ffffff';
        ctx.fillText(subLbl, tx, ty + 3);
        ctx.restore();
      }

      // Line-of-Sight & Cover 5-Ray Overlay
      if (activeLos && activeLos.result) {
        const res = activeLos.result;
        ctx.save();
        for (let idx = 0; idx < res.rays.length; idx++) {
          const ray = res.rays[idx];
          const [rx1, ry1] = this._boardToCanvas(ray.x1, ray.y1, pad, scale);
          const [rx2, ry2] = this._boardToCanvas(ray.x2, ray.y2, pad, scale);
          const isCenter = idx === 0;
          ctx.beginPath();
          ctx.moveTo(rx1, ry1);
          ctx.lineTo(rx2, ry2);
          ctx.strokeStyle = ray.status === 'blocked' ? 'rgba(239, 68, 68, 0.82)' : (ray.status === 'cover' ? 'rgba(245, 158, 11, 0.88)' : 'rgba(34, 197, 94, 0.90)');
          ctx.lineWidth = isCenter ? 2.8 : 1.3;
          ctx.setLineDash(ray.status === 'blocked' ? [6, 5] : (isCenter ? [] : [3, 4]));
          ctx.stroke();
        }
        ctx.setLineDash([]);
        // Midpoint LoS Verdict Badge on board
        const [fx, fy] = this._boardToCanvas(activeLos.from.x, activeLos.from.y, pad, scale);
        const [tx2, ty2] = this._boardToCanvas(activeLos.to.x, activeLos.to.y, pad, scale);
        const midX = (fx + tx2) / 2;
        const midY = (fy + ty2) / 2 - 16;
        const shortTag = res.blocked
          ? `🚫 BLOCKED · ${res.edgeDistIn}"`
          : (res.benefitOfCover ? `🛡️ COVER (BS-1) · ${res.edgeDistIn}"` : `🎯 CLEAR · ${res.edgeDistIn}"`);
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        const tw = ctx.measureText(shortTag).width + 16;
        const px = Math.max(ox + 6, Math.min(ox + bw - tw - 6, midX - tw / 2));
        const py = Math.max(oy + 6, Math.min(oy + bh - 26, midY - 11));
        ctx.fillStyle = 'rgba(7, 10, 18, 0.94)';
        ctx.strokeStyle = res.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, tw, 22, 6);
        else ctx.rect(px, py, tw, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = res.color;
        ctx.textAlign = 'center';
        ctx.fillText(shortTag, px + tw / 2, py + 15);
        ctx.restore();
      }

      // Interactive Tape-Measure Ruler Overlay (exact inches + 3" ticks + tactical callout badge)
      if (this.ruler) {
        const distIn = computeDistanceInches({ x: this.ruler.x1, y: this.ruler.y1 }, { x: this.ruler.x2, y: this.ruler.y2 });
        if (distIn >= 0.4) {
          const [x1, y1] = this._boardToCanvas(this.ruler.x1, this.ruler.y1, pad, scale);
          const [x2, y2] = this._boardToCanvas(this.ruler.x2, this.ruler.y2, pad, scale);
          const callout = measureRulerCallout(distIn);
          ctx.save();
          // High-contrast backing halo + gold tape-measure line
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = 'rgba(7, 10, 18, 0.85)';
          ctx.lineWidth = 5.5;
          ctx.stroke();
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([7, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          // 3" perpendicular tick marks along tape line
          const lenPx = Math.hypot(x2 - x1, y2 - y1);
          if (lenPx > 12) {
            const ux = (x2 - x1) / lenPx;
            const uy = (y2 - y1) / lenPx;
            const nx = -uy;
            const ny = ux;
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
            ctx.lineWidth = 1.6;
            for (let inch = 3; inch < distIn - 0.5; inch += 3) {
              const frac = inch / distIn;
              const mx = x1 + (x2 - x1) * frac;
              const my = y1 + (y2 - y1) * frac;
              const tickHalf = inch % 6 === 0 ? 6 : 3.5;
              ctx.beginPath();
              ctx.moveTo(mx - nx * tickHalf, my - ny * tickHalf);
              ctx.lineTo(mx + nx * tickHalf, my + ny * tickHalf);
              ctx.stroke();
            }
          }

          // Endpoint markers
          for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(ex, ey, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#facc15';
            ctx.fill();
            ctx.strokeStyle = '#070a12';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Midpoint callout pill
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2 - 14;
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
          const textW = ctx.measureText(callout.badge).width;
          const bwPill = textW + 16;
          const bhPill = 22;
          const px = Math.max(ox + 6, Math.min(ox + bw - bwPill - 6, midX - bwPill / 2));
          const py = Math.max(oy + 6, Math.min(oy + bh - bhPill - 6, midY - bhPill / 2));
          ctx.fillStyle = 'rgba(7, 10, 18, 0.94)';
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(px, py, bwPill, bhPill, 6);
          else ctx.rect(px, py, bwPill, bhPill);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.textAlign = 'center';
          ctx.fillText(callout.badge, px + bwPill / 2, py + 15);
          ctx.restore();
        }
      }

      // v6.0.0 Multi-Waypoint Pathing Overlay (Around Ruin Walls + 2" Hull Pivot + Live 2D6 Charge Odds)
      if (this.pathPoints && this.pathPoints.length >= 1) {
        const selTkForMove = this.state.tokens.find((t) => t.id === this.selectedId && !t.inReserves);
        const pathEval = evaluatePathRoute(this.pathPoints, terr, {
          pivotPenalty: this.pathPivotPenalty,
          moveIn: selTkForMove ? nonNegNum(selTkForMove.moveIn, 6) : 6,
          chargeMod: this.pathChargeMod || 0
        });
        ctx.save();
        // Faint cyan Breachable straight-line shortcut when routing around corners (3+ points)
        if (this.pathPoints.length >= 3) {
          const p0 = this._boardToCanvas(this.pathPoints[0].x, this.pathPoints[0].y, pad, scale);
          const pN = this._boardToCanvas(this.pathPoints[this.pathPoints.length - 1].x, this.pathPoints[this.pathPoints.length - 1].y, pad, scale);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(pN[0], pN[1]);
          ctx.stroke();
        }
        // Waypoint segments
        for (const seg of pathEval.segments) {
          const [sx1, sy1] = this._boardToCanvas(seg.x1, seg.y1, pad, scale);
          const [sx2, sy2] = this._boardToCanvas(seg.x2, seg.y2, pad, scale);
          ctx.strokeStyle = seg.crossesRuin ? '#fb7185' : '#34d399';
          ctx.lineWidth = 3;
          ctx.setLineDash(seg.crossesRuin ? [5, 4] : [8, 4]);
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
          // Segment inch label
          const mx = (sx1 + sx2) / 2;
          const my = (sy1 + sy2) / 2 - 8;
          ctx.setLineDash([]);
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
          const lbl = `${seg.distIn}"${seg.crossesRuin ? ' 🧱' : ''}`;
          const tw = ctx.measureText(lbl).width + 10;
          ctx.fillStyle = 'rgba(7, 10, 18, 0.9)';
          ctx.fillRect(mx - tw / 2, my - 9, tw, 15);
          ctx.fillStyle = seg.crossesRuin ? '#fda4af' : '#6ee7b7';
          ctx.textAlign = 'center';
          ctx.fillText(lbl, mx, my + 2);
        }
        // Waypoint nodes
        ctx.setLineDash([]);
        this.pathPoints.forEach((pt, idx) => {
          const [px, py] = this._boardToCanvas(pt.x, pt.y, pad, scale);
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 ? '#38bdf8' : (idx === this.pathPoints.length - 1 ? '#facc15' : '#34d399');
          ctx.fill();
          ctx.strokeStyle = '#070a12';
          ctx.lineWidth = 2;
          ctx.stroke();
        });
        // Total & Charge Odds pill near final waypoint
        if (this.pathPoints.length >= 2) {
          const last = this.pathPoints[this.pathPoints.length - 1];
          const [lx, ly] = this._boardToCanvas(last.x, last.y, pad, scale);
          const chgTxt = pathEval.directChargeRoll > 12
            ? 'Out of 12" Charge'
            : `${pathEval.directChargeRoll}+ Chg (${Math.round(pathEval.pCharge * 100)}% / ${Math.round(pathEval.pChargeReroll * 100)}% RR)`;
          const pill = `${pathEval.effectivePathIn}"${pathEval.pivotPenalty ? ' (incl. +2" Pivot)' : ''} · ${chgTxt}`;
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
          const tw = ctx.measureText(pill).width + 16;
          const bx = Math.max(ox + 6, Math.min(ox + bw - tw - 6, lx - tw / 2));
          const by = Math.max(oy + 6, Math.min(oy + bh - 26, ly - 28));
          ctx.fillStyle = 'rgba(7, 10, 18, 0.94)';
          ctx.strokeStyle = pathEval.crossesRuinCount ? '#fb7185' : '#34d399';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by, tw, 22, 6);
          else ctx.rect(bx, by, tw, 22);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ecfdf5';
          ctx.textAlign = 'center';
          ctx.fillText(pill, bx + tw / 2, by + 15);
        }
        ctx.restore();
      }

      // Replay HUD Banner Overlay when scrubbing or animating 5-Round Battle Report
      if (this._replayHudLabel) {
        ctx.save();
        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        const tw = ctx.measureText(this._replayHudLabel).width + 24;
        const px = ox + (bw - tw) / 2;
        const py = oy + 8;
        ctx.fillStyle = 'rgba(7, 10, 18, 0.92)';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, tw, 24, 7);
        else ctx.rect(px, py, tw, 24);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'center';
        ctx.fillText(this._replayHudLabel, px + tw / 2, py + 16);
        ctx.restore();
      }
    }

    _getShadowShooter(activeTokens) {
      const list = Array.isArray(activeTokens) ? activeTokens : this.state.tokens.filter((t) => !t.inReserves);
      const sel = list.find((t) => t.id === this.selectedId);
      if (sel && nonNegNum(sel.rangeIn, 24) > 0) return sel;
      return list.find((t) => t.side === 'B' && nonNegNum(t.rangeIn, 24) > 0)
        || list.find((t) => nonNegNum(t.rangeIn, 24) > 0)
        || sel
        || null;
    }

    _updateShadowBarDOM() {
      const bar = this.container && this.container.querySelector('.tmap-shadow-bar');
      if (!bar || !this.state.showStagingShadows) return;
      const scNow = this.getScoreContext() || { round: 1 };
      const shadowShooter = this._getShadowShooter(this.state.tokens.filter((t) => !t.inReserves));
      if (!shadowShooter) return;
      const shadowVis = computeFiringLaneVisibility(shadowShooter, this._getActiveTerrain(), {
        stepIn: 2,
        maxVisibilityIn: scNow.twistId === 'night-fighting' ? 18 : 0,
        ignoreObscuring: scNow.twistId === 'nowhere-to-hide'
      });
      const isCbMap = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.cb === '1');
      bar.innerHTML = `
        <span>👁️ <strong>Staging Shadows for ${shadowVis.side === 'B' ? '🔴' : '🔵'} ${esc(shadowVis.shooterLabel)} (${shadowVis.rangeIn}" Gun${scNow.twistId === 'night-fighting' ? ' · Night Fighting 18" Cap' : ''}${scNow.twistId === 'nowhere-to-hide' ? ' · Nowhere to Hide' : ''}):</strong></span>
        ${shadowVis.rangeIn <= 0
          ? `<span>⚔️ Melee-only unit (0" ranged gun) — click a ranged shooter to inspect its firing lanes!</span>`
          : `<span>${isCbMap ? '🟧' : '🟥'} <strong>${shadowVis.exposedPct}% Exposed Firing Lane</strong> · ${isCbMap ? '🟦' : '🟩'} <strong>${shadowVis.safePct}% Safe</strong> (${shadowVis.hiddenWithinRangePct}% hidden behind Obscuring ruins within ${shadowVis.rangeIn}") — click or drag any shooter to recalculate live!</span>`}
      `;
    }

    render() {
      if (!this.container) return;
      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      const cov = computeDeepStrikeCoverage(this.state.tokens, 'A');
      const dsPockets = this.state.showDsPockets ? computeDeepStrikePockets(this.state.tokens, { dropSide: this.state.dsDropSide, dropDistIn: this.state.dsDropDistIn }) : null;
      const scNow = this.getScoreContext() || { round: 1 };
      const shadowShooter = this.state.showStagingShadows ? this._getShadowShooter(this.state.tokens.filter((t) => !t.inReserves)) : null;
      const shadowVis = (this.state.showStagingShadows && shadowShooter) ? computeFiringLaneVisibility(shadowShooter, this._getActiveTerrain(), {
        stepIn: 2,
        maxVisibilityIn: scNow.twistId === 'night-fighting' ? 18 : 0,
        ignoreObscuring: scNow.twistId === 'nowhere-to-hide'
      }) : null;
      const isCbMap = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.cb === '1');
      const resBudget = computeReservesBudget(this.state.tokens, { side: 'A', armyPtsLimit: 2000 });
      const resBudgetB = computeReservesBudget(this.state.tokens, { side: 'B', armyPtsLimit: 2000 });
      const allReserves = [...resBudget.reservesList, ...resBudgetB.reservesList];
      const onBoardTokens = this.state.tokens.filter((t) => !t.inReserves);
      const snaps = this.state.roundSnapshots || {};
      const snapCount = [1, 2, 3, 4, 5].filter((r) => Boolean(snaps[r])).length;
      const ocEval = evaluateObjectives(this.state.tokens, dep, this.state.stickyObjectives);
      const selTk = this.state.tokens.find((t) => t.id === this.selectedId) || null;
      const losInfo = this.losMode ? this._getActiveLosEvaluation() : null;
      const pathEval = (this.pathMode || (this.pathPoints && this.pathPoints.length >= 2))
        ? evaluatePathRoute(this.pathPoints || [], this._getActiveTerrain(), {
            pivotPenalty: this.pathPivotPenalty,
            moveIn: selTk ? nonNegNum(selTk.moveIn, 6) : 6,
            chargeMod: this.pathChargeMod || 0
          })
        : null;

      this.container.innerHTML = `
        <div class="tmap-shell">
          <div class="tmap-toolbar">
            <select id="selMapDeployment" class="ff-select" aria-label="Deployment Map">
              ${DEPLOYMENTS.map((d) => `<option value="${esc(d.id)}" ${d.id === dep.id ? 'selected' : ''}>🗺️ ${esc(d.name)}</option>`).join('')}
            </select>
            <select id="selMapTerrain" class="ff-select" aria-label="Terrain Layout">
              ${TERRAIN_LAYOUTS.map((t) => `<option value="${esc(t.id)}" ${t.id === this.state.terrainId ? 'selected' : ''}>🏛️ ${esc(t.name)}</option>`).join('')}
            </select>
            <button type="button" id="btnMapToggleLos" class="toggle-chip ${this.losMode ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Cast 5-ray 11th Ed True Line-of-Sight &amp; Benefit of Cover checks across ruin footprints">
              <span class="dot"></span> 👁️ LoS &amp; Cover Raycaster
            </button>
            <button type="button" id="btnMapToggleOc" class="toggle-chip ${this.state.showOcControl ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Color Objectives O1–O5 by live OC ownership, Battle-shock (OC 0) &amp; Sticky Objectives">
              <span class="dot"></span> 🚩 Objective Control (OC)
            </button>
            <button type="button" id="btnMapToggleScreen" class="toggle-chip ${this.state.showScreen9 ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;">
              <span class="dot"></span> 🛡️ 9" Deep Strike Screen (${cov.pctCovered.toFixed(0)}% Board)
            </button>
            <button type="button" id="btnMapToggleRange" class="toggle-chip ${this.state.showRangeRings ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;">
              <span class="dot"></span> 🎯 Threat Range Ring
            </button>
            <button type="button" id="btnMapToggleThreat" class="toggle-chip ${this.state.showThreatZones ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Overlay Enemy Turn-1 Movement + Charge threat zones (M+7&quot; avg / M+10&quot; high) &amp; M+Gun firing lanes">
              <span class="dot"></span> ⚡ T1 Charge / Threat Zones
            </button>
            <button type="button" id="btnMapToggleRuler" class="toggle-chip ${this.rulerMode ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Drag anywhere on the board (or between two tokens) to measure exact inches &amp; 2D6 charge odds">
              <span class="dot"></span> 📏 Measure Ruler
            </button>
            <button type="button" id="btnMapTogglePath" class="toggle-chip ${this.pathMode ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Click waypoints around ruin corners with optional 11th Ed +2&quot; Hull Pivot penalty &amp; live 2D6 Charge odds">
              <span class="dot"></span> 📐 Path + Charge${this.pathPoints && this.pathPoints.length >= 2 ? ` (${pathEval ? pathEval.effectivePathIn : 0}")` : ''}
            </button>
            <button type="button" id="btnMapToggleEditTerrain" class="toggle-chip ${this.terrainEditMode ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Drag, rotate 90°, flip 180°, add, or customize Obscuring/Low Ruin footprints directly on the board">
              <span class="dot"></span> 🏗️ Edit Ruins${Array.isArray(this.state.customRuins) ? ' *' : ''}
            </button>
            <button type="button" id="btnMapToggleDsPockets" class="toggle-chip ${this.state.showDsPockets ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Highlight every legal 9&quot;/6&quot;/3&quot; Deep Strike &amp; Rapid Ingress landing pocket outside enemy screens">
              <span class="dot"></span> ⚡ DS Pockets
            </button>
            <button type="button" id="btnMapToggleShadows" class="toggle-chip ${this.state.showStagingShadows ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Shade Exposed Firing Lanes vs Safe Staging Shadows hidden behind Obscuring Ruins for the selected shooter">
              <span class="dot"></span> 👁️ Staging Shadows
            </button>
            <button type="button" id="btnMapToggleReplay" class="toggle-chip ${this.replayMode ? 'on' : ''}" style="padding:4px 9px;font-size:11.5px;" title="Capture Round 1–5 snapshots &amp; scrub/animate a 5-Round Tabletop Battle Report replay">
              <span class="dot"></span> 🎬 5-Rd Replay${snapCount ? ` (${snapCount})` : ''}
            </button>
            ${this.ruler ? `<button type="button" id="btnMapClearRuler" class="btn btn-xs">✕ Clear Ruler</button>` : ''}
            ${!this.pathMode && this.pathPoints && this.pathPoints.length ? `<button type="button" id="btnMapPathClear" class="btn btn-xs">✕ Clear Path</button>` : ''}
            ${!this.persistGameDayMap ? '<button type="button" id="btnMapImportArmy" class="btn btn-xs btn-primary">🛡️ Deploy Active Army</button>' : ''}
            <button type="button" id="btnMapReset" class="btn btn-xs">↺ Reset</button>
          </div>
          ${this.pathMode ? `
            <div class="tmap-path-bar">
              <div class="tmap-edit-btns">
                <strong style="font-size:11.5px;">📐 Multi-Waypoint Pathing:</strong>
                <button type="button" id="btnMapPathPivot" class="toggle-chip ${this.pathPivotPenalty ? 'on' : ''}" style="padding:3px 8px;font-size:11px;" title="Official 11th Ed Hull Pivot Penalty (+2&quot; for non-round hull Vehicles / Monsters pivoting around terrain)">
                  <span class="dot"></span> 🔄 +2" Hull Pivot
                </button>
                <button type="button" id="btnMapPathSeedSelected" class="btn btn-xs" ${selTk && !selTk.inReserves ? '' : 'disabled'}>🎯 Start @ Selected</button>
                <button type="button" id="btnMapPathUndo" class="btn btn-xs" ${this.pathPoints.length ? '' : 'disabled'}>↩ Undo</button>
                <button type="button" id="btnMapPathClear" class="btn btn-xs" ${this.pathPoints.length ? '' : 'disabled'}>✕ Clear</button>
              </div>
              <div class="tmap-path-stats">
                ${pathEval && pathEval.pointCount >= 2 ? `
                  <span><strong>${pathEval.effectivePathIn}"</strong> total${pathEval.pivotPenalty ? ` (${pathEval.rawPathIn}" + 2" pivot)` : ''} · Direct: ${pathEval.directIn}"${pathEval.detourDeltaIn > 0.1 ? ` (+${pathEval.detourDeltaIn}" detour)` : ''}</span>
                  <span>${pathEval.cleanAroundRuins ? '✅ Clean Around Ruins' : `🧱 Crosses ${pathEval.crossesRuinCount} Ruin Wall${pathEval.crossesRuinCount > 1 ? 's' : ''} (Breachable Infantry Only)`}</span>
                  <span>🎲 Direct Charge: <strong>${pathEval.directChargeRoll > 12 ? 'Impossible (>12")' : `${pathEval.directChargeRoll}+ (${Math.round(pathEval.pCharge * 100)}% · ${Math.round(pathEval.pChargeReroll * 100)}% RR)`}</strong></span>
                  ${selTk ? `<span>🏃 After ${pathEval.moveIn}" Move: <strong>${pathEval.canReachWithMove ? '✅ Reaches in Move!' : (pathEval.postMoveChargeRoll > 12 ? `Too Far (${pathEval.remainingAfterMoveIn}" left)` : `Needs ${pathEval.postMoveChargeRoll}+ (${Math.round(pathEval.pPostMoveCharge * 100)}% · ${Math.round(pathEval.pPostMoveChargeReroll * 100)}% RR)`)}</strong></span>` : ''}
                ` : '<span style="color:var(--muted);">Click waypoints on the 60"×44" board (or tokens) to route around ruin walls and calculate exact 2D6 Charge odds.</span>'}
              </div>
            </div>
          ` : ''}
          ${this.state.showStagingShadows && shadowVis ? `
            <div class="tmap-shadow-bar">
              <span>👁️ <strong>Staging Shadows for ${shadowVis.side === 'B' ? '🔴' : '🔵'} ${esc(shadowVis.shooterLabel)} (${shadowVis.rangeIn}" Gun${scNow.twistId === 'night-fighting' ? ' · Night Fighting 18" Cap' : ''}${scNow.twistId === 'nowhere-to-hide' ? ' · Nowhere to Hide' : ''}):</strong></span>
              ${shadowVis.rangeIn <= 0
                ? `<span>⚔️ Melee-only unit (0" ranged gun) — click a ranged shooter to inspect its firing lanes!</span>`
                : `<span>${isCbMap ? '🟧' : '🟥'} <strong>${shadowVis.exposedPct}% Exposed Firing Lane</strong> · ${isCbMap ? '🟦' : '🟩'} <strong>${shadowVis.safePct}% Safe</strong> (${shadowVis.hiddenWithinRangePct}% hidden behind Obscuring ruins within ${shadowVis.rangeIn}") — click or drag any shooter to recalculate live!</span>`}
            </div>
          ` : ''}
          ${this.state.showDsPockets && dsPockets ? `
            <div class="tmap-ds-bar">
              <div class="tmap-edit-btns">
                <strong style="font-size:11.5px;">⚡ Deep Strike / Rapid Ingress Pockets:</strong>
                ${[9, 6, 3].map((d) => `<button type="button" class="preset-pill ${this.state.dsDropDistIn === d ? 'active-pill' : ''}" data-map-ds-dist="${d}">${d}" Drop</button>`).join('')}
                <button type="button" class="preset-pill ${this.state.dsDropSide === 'A' ? 'active-pill' : ''}" data-map-ds-side="A">🔵 P1 Lands</button>
                <button type="button" class="preset-pill ${this.state.dsDropSide === 'B' ? 'active-pill' : ''}" data-map-ds-side="B">🔴 P2 Lands</button>
              </div>
              <span class="tmap-ds-stat"><strong>${dsPockets.openPct.toFixed(0)}% Open</strong> · ${dsPockets.pocketCount} Pocket${dsPockets.pocketCount === 1 ? '' : 's'}${dsPockets.bestSpot ? ` · Best: (${dsPockets.bestSpot.x.toFixed(0)}", ${dsPockets.bestSpot.y.toFixed(0)}")` : ' · Screened Out!'}</span>
            </div>
          ` : ''}
          ${this.replayMode ? `
            <div class="tmap-replay-bar">
              <div class="tmap-edit-btns">
                <button type="button" id="btnMapSnapRound" class="btn btn-xs btn-primary">📸 Snap Rd ${Math.max(1, Math.min(5, Number(scNow.round) || 1))}</button>
                ${[1, 2, 3, 4, 5].map((r) => `<button type="button" class="preset-pill ${this.replayRound === r && snaps[r] ? 'active-pill' : ''}" data-map-replay-rd="${r}" ${snaps[r] ? '' : 'disabled'}>R${r}${snaps[r] ? ' ✓' : ''}</button>`).join('')}
              </div>
              <div class="tmap-edit-btns">
                <button type="button" id="btnMapPlayReplay" class="btn btn-xs btn-primary" ${snapCount >= 2 ? '' : 'disabled'}>${this._replayPlaying ? '⏸ Pause' : '▶ Play Replay'}</button>
                ${this._replayTokensOverride ? `<button type="button" id="btnMapExitReplayView" class="btn btn-xs">↩ Live Board</button>` : ''}
                <button type="button" id="btnMapCopyBattleRep" class="btn btn-xs" ${snapCount ? '' : 'disabled'}>📋 Copy Report</button>
                <button type="button" id="btnMapClearReplay" class="btn btn-xs bf-rm-btn" ${snapCount ? '' : 'disabled'}>✕ Clear</button>
              </div>
            </div>
          ` : ''}
          ${allReserves.length ? `
            <div class="tmap-reserves-tray">
              <span class="tmap-res-head">🛰️ <strong>Reserves Tray (${allReserves.length} unit${allReserves.length === 1 ? '' : 's'}${resBudget.reserveUnits ? ` · P1 ${resBudget.reservePts} pts / ${resBudget.reservePct}%` : ''}${resBudgetB.reserveUnits ? ` · P2 ${resBudgetB.reservePts} pts` : ''}):</strong> ${resBudget.overHalfPts || resBudgetB.overHalfPts ? '<em style="color:var(--danger);">⚠️ Over 50% Cap!</em>' : (resBudget.overStratPts || resBudgetB.overStratPts ? '<em style="color:var(--warning);">Over 25% Strat Cap (Deep Strike OK)</em>' : '✓ Legal Reserves')}</span>
              <div class="tmap-edit-btns">
                ${allReserves.map((rt) => `<button type="button" class="btn btn-xs" data-map-deploy-res="${esc(rt.id)}" title="Drop ${esc(rt.label)} directly into the best open Deep Strike pocket">${rt.side === 'B' ? '🔴' : '🔵'} ⚡ Deploy ${esc(rt.label)} (${rt.pts || 100}pts)</button>`).join('')}
              </div>
            </div>
          ` : ''}
          ${this.terrainEditMode ? (() => {
            const ruins = this._getActiveTerrain().ruins || [];
            const selR = this.selectedRuinIdx >= 0 ? ruins[this.selectedRuinIdx] : null;
            return `
              <div class="tmap-edit-bar">
                <span class="tmap-edit-hint"><strong>🏗️ Custom Terrain Editor:</strong> Drag any ruin on the board (${ruins.length} piece${ruins.length === 1 ? '' : 's'}${selR ? ` · Selected: ${esc(selR.label || 'Ruin')} ${selR.w}"×${selR.h}"` : ''})</span>
                <div class="tmap-edit-btns">
                  <button type="button" id="btnMapAddTallRuin" class="btn btn-xs btn-primary">＋ Tall Ruin</button>
                  <button type="button" id="btnMapAddLowRuin" class="btn btn-xs">＋ Low Ruin</button>
                  <button type="button" id="btnMapRotateRuin" class="btn btn-xs" ${selR ? '' : 'disabled'}>↻ Rotate 90°</button>
                  <button type="button" id="btnMapToggleRuinHeight" class="btn btn-xs" ${selR ? '' : 'disabled'}>↕ ${selR && /low/i.test(selR.label || '') ? 'Make Tall' : 'Make Low'}</button>
                  <button type="button" id="btnMapFlipBoard" class="btn btn-xs" ${ruins.length ? '' : 'disabled'}>⇄ Flip 180°</button>
                  <button type="button" id="btnMapDeleteRuin" class="btn btn-xs bf-rm-btn" ${selR ? '' : 'disabled'}>✕ Del</button>
                  <button type="button" id="btnMapResetTerrain" class="btn btn-xs">↺ Preset</button>
                </div>
              </div>
            `;
          })() : ''}
          ${this.losMode ? `
            <div class="tmap-los-bar">
              <div class="tmap-los-pickers">
                <label style="font-size:11px;font-weight:750;color:var(--muted);">Shooter:
                  <select id="selMapLosFrom" class="ff-select" style="margin-left:4px;">
                    ${onBoardTokens.map((t) => `<option value="${esc(t.id)}" ${t.id === this.losFromId ? 'selected' : ''}>${t.side === 'A' ? '🔵' : '🔴'} ${esc(t.label)}</option>`).join('')}
                  </select>
                </label>
                <button type="button" id="btnMapSwapLos" class="btn btn-xs" title="Swap Shooter &amp; Target">⇄</button>
                <label style="font-size:11px;font-weight:750;color:var(--muted);">Target:
                  <select id="selMapLosTo" class="ff-select" style="margin-left:4px;">
                    ${onBoardTokens.map((t) => `<option value="${esc(t.id)}" ${t.id === this.losToId ? 'selected' : ''}>${t.side === 'A' ? '🔵' : '🔴'} ${esc(t.label)}</option>`).join('')}
                  </select>
                </label>
              </div>
              <div id="mapLosVerdictText" class="tmap-los-verdict">
                ${losInfo && losInfo.result ? `
                  <strong style="color:${losInfo.result.color};">${esc(losInfo.result.label)}</strong> ·
                  <span>${losInfo.result.edgeDistIn}" edge-to-edge · ${losInfo.result.weaponRange <= 0 ? '⚔️ Melee Only (No Ranged)' : (losInfo.result.inRange ? (losInfo.result.halfRange ? `In Half-Range (≤${Math.round(losInfo.result.weaponRange / 2)}")` : `In ${losInfo.result.weaponRange}" Range`) : `Out of ${losInfo.result.weaponRange}" Range`)}${losInfo.result.withinEngagement ? ' · ⚔️ Engagement Range' : (losInfo.result.loneOpSafe ? ` · 👻 >${losInfo.result.loneOpThreshold || 12}" (${losInfo.result.targetLoneOpIn ? `Lone Op ${losInfo.result.targetLoneOpIn}"` : 'Lone Op'} Safe)` : '')}</span>
                ` : 'Select two units to cast Line-of-Sight.'}
              </div>
              ${losInfo && losInfo.result ? `
                <button type="button" id="btnMapSendLosArena" class="btn btn-xs btn-primary" title="Open Dice Arena with this exact distance &amp; Cover state pre-filled">⚔️ Send to Dice Arena</button>
              ` : ''}
            </div>
          ` : ''}
          <div class="tmap-summary"><strong>${esc(dep.name)}:</strong> ${esc(dep.summary)}</div>
          ${this.state.showOcControl ? `
            <div class="tmap-oc-bar">
              <div class="tmap-oc-totals">
                <span class="tmap-oc-p1">🔵 P1 Holds ${ocEval.heldA}/${ocEval.objectives.length} (~${ocEval.estPrimaryA} VP)</span>
                <span class="tmap-oc-p2">🔴 P2 Holds ${ocEval.heldB}/${ocEval.objectives.length} (~${ocEval.estPrimaryB} VP)</span>
                ${ocEval.contested ? `<span class="tmap-oc-tie">⚔️ ${ocEval.contested} Contested</span>` : ''}
              </div>
              <div class="tmap-sticky-pills">
                <span style="font-size:10.5px;color:var(--muted);font-weight:700;">Tap to Sticky:</span>
                ${ocEval.objectives.map((ob) => {
                  const stCls = ob.stickySide === 'A' ? 'is-sticky-a' : (ob.stickySide === 'B' ? 'is-sticky-b' : '');
                  const badge = ob.stickySide ? `📌${ob.stickySide === 'A' ? 'P1' : 'P2'}` : (ob.controller === 'A' ? '🔵' : (ob.controller === 'B' ? '🔴' : (ob.controller === 'contested' ? '⚔️' : '○')));
                  return `<button type="button" class="btn btn-xs tmap-sticky-btn ${stCls}" data-map-sticky-obj="${ob.idx}" title="${ob.code}: P1 ${ob.ocA} OC vs P2 ${ob.ocB} OC — Click to toggle Sticky Objective">${ob.code} ${badge} (${ob.ocA}v${ob.ocB})</button>`;
                }).join('')}
              </div>
            </div>
          ` : ''}
          <div class="tmap-canvas-wrap">
            <canvas id="tabletopMapCanvas" width="940" height="700" class="tmap-canvas ${this.rulerMode ? 'ruler-active' : ''}" aria-label="Interactive 60 by 44 inch Warhammer 40K Tabletop Deployment Map"></canvas>
          </div>
          <div class="tmap-bottom-bar">
            <div id="mapSelectedReadout" class="tmap-readout">${esc(this.ruler ? this._formatRulerReadout() : this._formatSelectedReadout(selTk))}</div>
            <div class="tmap-token-ctrls">
              ${selTk ? (() => {
                const curMove = nonNegNum(selTk.moveIn, 6);
                const curRange = nonNegNum(selTk.rangeIn, 24);
                const curOc = nonNegNum(selTk.oc, 2);
                const moveOpts = Array.from(new Set([0, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 40, curMove])).sort((a, b) => a - b);
                const rangeOpts = Array.from(new Set([0, 6, 9, 12, 18, 24, 30, 36, 48, 60, 72, 120, 240, curRange])).sort((a, b) => a - b);
                const ocOpts = Array.from(new Set([0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, curOc])).sort((a, b) => a - b);
                return `
                <select id="selMapTkMove" class="ff-select" title="Selected token Movement (M) for Turn-1 threat rings">
                  ${moveOpts.map((m) => `<option value="${m}" ${curMove === m ? 'selected' : ''}>${m === 0 ? 'Immobile (0")' : `Move ${m}"`}</option>`).join('')}
                </select>
                <select id="selMapTkRange" class="ff-select" title="Selected token weapon range ring">
                  ${rangeOpts.map((r) => `<option value="${r}" ${curRange === r ? 'selected' : ''}>${r === 0 ? 'Melee Only (0")' : `Range ${r}"`}</option>`).join('')}
                </select>
                <label class="tmap-mini-inp" title="Surviving models in selected unit (for OC × models)"><span>M</span><input type="number" id="inpMapTkModels" min="1" max="30" value="${selTk.models || 1}" /></label>
                <select id="selMapTkOc" class="ff-select" title="Per-model Objective Control (OC)">
                  ${ocOpts.map((v) => `<option value="${v}" ${curOc === v ? 'selected' : ''}>OC ${v}/m</option>`).join('')}
                </select>
                <button type="button" id="btnMapTkBshock" class="toggle-chip ${selTk.battleShocked ? 'bshock-on' : ''}" style="padding:3px 7px;font-size:11px;" title="Toggle Battle-shocked (sets unit OC to 0)"><span class="dot"></span> 😱 ${selTk.battleShocked ? 'Shocked (0 OC)' : 'Battle-shock'}</button>
                <button type="button" id="btnMapTkReserve" class="btn btn-xs" title="Toggle unit between On-Board and Reserves / Deep Strike Tray">${selTk.inReserves ? '🗺️ Deploy' : '🛰️ Reserve'}</button>
                ${selTk.side === 'A' ? `
                  <select id="selMapTkScreen" class="ff-select" title="Selected token Deep Strike denial radius">
                    <option value="9" ${(selTk.screenIn || 9) === 9 ? 'selected' : ''}>9" Screen</option>
                    <option value="12" ${selTk.screenIn === 12 ? 'selected' : ''}>12" Omni-Scrambler</option>
                  </select>
                ` : ''}
                <button type="button" id="btnMapDeleteSelected" class="btn btn-xs bf-rm-btn">✕ Remove</button>
              `;
              })() : ''}
              <input type="text" id="inpMapNewToken" class="sb-bs-inp" placeholder="Unit name…" style="max-width:130px;" />
              <button type="button" class="btn btn-xs btn-primary" data-map-add-side="A">＋ Friendly</button>
              <button type="button" class="btn btn-xs" data-map-add-side="B">＋ Enemy</button>
            </div>
          </div>
        </div>
      `;

      this._canvas = this.container.querySelector('#tabletopMapCanvas');
      if (this._canvas) {
        this._bindCanvasPointer(this._canvas);
        this.draw();
      }
    }
  }

  return {
    BOARD_W,
    BOARD_H,
    DEPLOYMENTS,
    TERRAIN_LAYOUTS,
    createDefaultTokens,
    buildGameDayMapTokens,
    updateGameDayDeployment,
    computeDistanceInches,
    measureRulerCallout,
    computeThreatZones,
    computeDeepStrikeCoverage,
    computeDeepStrikePockets,
    computeReservesBudget,
    interpolateReplayTokens,
    formatBattleReportTimelineText,
    getTokenEffectiveOc,
    evaluateObjectives,
    evaluateLineOfSight,
    evaluatePathRoute,
    computeFiringLaneVisibility,
    rotateRuinPiece,
    flipRuins180,
    TabletopMapController
  };
}));
