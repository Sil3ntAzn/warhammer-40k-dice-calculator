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
      id: 'wtc-medium',
      name: 'WTC Medium · Balanced',
      ruins: [
        { x: 6, y: 6, w: 6, h: 9, label: '3-Story' },
        { x: 48, y: 29, w: 6, h: 9, label: '3-Story' },
        { x: 7, y: 29, w: 8, h: 6, label: '2-Story' },
        { x: 45, y: 9, w: 8, h: 6, label: '2-Story' },
        { x: 18, y: 11, w: 6, h: 9, label: 'L-Ruin' },
        { x: 36, y: 24, w: 6, h: 9, label: 'L-Ruin' },
        { x: 26, y: 7, w: 8, h: 5, label: 'Low Ruin' },
        { x: 26, y: 32, w: 8, h: 5, label: 'Low Ruin' }
      ]
    },
    {
      id: 'wtc-heavy',
      name: 'WTC Heavy · Dense Staging',
      ruins: [
        { x: 5, y: 5, w: 6, h: 10, label: '3-Story' },
        { x: 5, y: 29, w: 6, h: 10, label: '3-Story' },
        { x: 49, y: 5, w: 6, h: 10, label: '3-Story' },
        { x: 49, y: 29, w: 6, h: 10, label: '3-Story' },
        { x: 16, y: 6, w: 6, h: 9, label: 'L-Ruin' },
        { x: 38, y: 29, w: 6, h: 9, label: 'L-Ruin' },
        { x: 16, y: 29, w: 6, h: 9, label: 'L-Ruin' },
        { x: 38, y: 6, w: 6, h: 9, label: 'L-Ruin' },
        { x: 26, y: 12, w: 8, h: 5, label: 'Mid' },
        { x: 26, y: 27, w: 8, h: 5, label: 'Mid' }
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
      { id: 'tk-1', label: 'Intercessors', side: 'A', x: 9, y: 22, moveIn: 6, rangeIn: 24, radiusIn: 1.4 },
      { id: 'tk-2', label: 'Infiltrators', side: 'A', x: 16, y: 10, moveIn: 6, rangeIn: 24, radiusIn: 1.4, screenIn: 12 },
      { id: 'tk-3', label: 'Redemptor', side: 'A', x: 14, y: 31, moveIn: 8, rangeIn: 36, radiusIn: 1.9 },
      { id: 'tk-4', label: 'Boyz', side: 'B', x: 46, y: 22, moveIn: 6, rangeIn: 12, radiusIn: 1.6 },
      { id: 'tk-5', label: 'Trukk', side: 'B', x: 49, y: 12, moveIn: 12, rangeIn: 24, radiusIn: 2.0 }
    ];
  }

  /**
   * Computes Turn-1 Movement + Charge (M+7" avg / M+10" high-roll) & Move+Shoot (M+Gun) threat radii in inches.
   */
  function computeThreatZones(token) {
    const m = Math.max(3, Math.min(20, Number(token && token.moveIn) || 6));
    const gun = Math.max(0, Number(token && token.rangeIn) || 24);
    return {
      moveIn: m,
      avgChargeIn: m + 7,
      highChargeIn: m + 10,
      moveShootIn: m + gun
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
    const friendlies = (tokens || []).filter((t) => t.side === (side || 'A'));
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

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  class TabletopMapController {
    constructor(opts) {
      this.container = opts.container;
      this.getArmyTokens = opts.getArmyTokens || (() => []);
      this.onDeploymentChange = opts.onDeploymentChange || null;
      this.onToast = opts.onToast || (() => {});
      this.state = this._load();
      if (opts.initialDeploymentId && DEPLOYMENTS.some((d) => d.id === opts.initialDeploymentId)) {
        this.state.deploymentId = opts.initialDeploymentId;
        this._save();
      }
      this.selectedId = this.state.tokens[0] ? this.state.tokens[0].id : null;
      this._draggingId = null;
      this.rulerMode = false;
      this._measuring = false;
      this.ruler = null; // { x1, y1, x2, y2, fromLabel, toLabel }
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
              showObjectives: parsed.showObjectives !== false,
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
        showObjectives: true,
        tokens: createDefaultTokens()
      };
    }

    _save() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch { /* ignore */ }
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
          this.state.deploymentId = e.target.value;
          this._save();
          if (typeof this.onDeploymentChange === 'function') this.onDeploymentChange(this.state.deploymentId);
          this.render();
        } else if (e.target.id === 'selMapTerrain') {
          this.state.terrainId = e.target.value;
          this._save();
          this.render();
        } else if (e.target.id === 'selMapTkRange') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.rangeIn = parseInt(e.target.value, 10) || 24;
            this._save();
            this.draw();
          }
        } else if (e.target.id === 'selMapTkMove') {
          const tk = this.state.tokens.find((t) => t.id === this.selectedId);
          if (tk) {
            tk.moveIn = parseInt(e.target.value, 10) || 6;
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
          this.render();
          return;
        }
        if (e.target.closest('#btnMapClearRuler')) {
          this.ruler = null;
          this.render();
          return;
        }
        if (e.target.closest('#btnMapImportArmy')) {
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
              label: String(u.label || 'Unit').slice(0, 18),
              side: 'A',
              x: 5 + col * 7,
              y: Math.min(40, 5 + row * 5.6),
              moveIn: Number(u.moveIn) || 6,
              rangeIn: Number(u.rangeIn) || 24,
              radiusIn: u.isVehicle ? 2.0 : 1.4,
              screenIn: u.hasOmni12 ? 12 : 9
            };
          });
          this.state.tokens = [...deployed, ...enemies];
          this.selectedId = deployed[0] ? deployed[0].id : null;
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
            screenIn: 9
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
          this.state.tokens = createDefaultTokens();
          this.selectedId = this.state.tokens[0].id;
          this.ruler = null;
          this.rulerMode = false;
          this._save();
          this.render();
          this.onToast('↺ Reset 60"×44" deployment tokens.');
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
          const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
          const d = Math.hypot(cx - tx, cy - ty);
          if (d <= Math.max(20, (tk.radiusIn || 1.4) * scale + 8) && d < bestDist) {
            hit = tk;
            bestDist = d;
          }
        }
        return hit;
      };

      canvas.addEventListener('pointerdown', (e) => {
        const { rect, pad, scale } = getMetrics();
        const [cx, cy] = eventToCanvas(e, rect);
        const hit = findTokenAt(cx, cy, pad, scale);
        if (hit && !this.rulerMode && !e.shiftKey) {
          this.selectedId = hit.id;
          this._draggingId = hit.id;
          if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
          // Avoid rebuilding innerHTML here — destroying the active canvas severs pointer capture mid-drag!
          this.draw();
          const coordEl = this.container && this.container.querySelector('#mapSelectedReadout');
          if (coordEl) coordEl.textContent = this._formatSelectedReadout(hit);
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
        if (!this._draggingId) return;
        const tk = this.state.tokens.find((t) => t.id === this._draggingId);
        if (!tk) return;
        const [bx, by] = this._canvasToBoard(cx, cy, pad, scale);
        tk.x = Math.round(bx * 2) / 2;
        tk.y = Math.round(by * 2) / 2;
        this.draw();
        const coordEl = this.container.querySelector('#mapSelectedReadout');
        if (coordEl) coordEl.textContent = this._formatSelectedReadout(tk);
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
        if (!this._draggingId) return;
        this._draggingId = null;
        this._save();
        this.render();
      };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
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
      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      let nearestObj = Infinity;
      for (const [ox, oy] of dep.objectives) {
        const d = Math.hypot(tk.x - ox, tk.y - oy);
        if (d < nearestObj) nearestObj = d;
      }
      const enemies = this.state.tokens.filter((t) => t.side !== tk.side);
      let nearestEn = null;
      let nearestEnD = Infinity;
      for (const en of enemies) {
        const d = computeDistanceInches(tk, en);
        if (d < nearestEnD) { nearestEnD = d; nearestEn = en; }
      }
      const enTxt = nearestEn ? ` · Nearest Enemy (${nearestEn.label}): ${nearestEnD.toFixed(1)}"` : '';
      return `${tk.label} @ (${tk.x.toFixed(1)}", ${tk.y.toFixed(1)}") · Nearest Obj: ${nearestObj.toFixed(1)}"${enTxt}`;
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
      const terr = TERRAIN_LAYOUTS.find((t) => t.id === this.state.terrainId) || TERRAIN_LAYOUTS[0];

      // Dark tactical mat
      ctx.fillStyle = '#090e1a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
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
        ctx.fillStyle = z.side === 'A' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(244, 63, 94, 0.14)';
        ctx.fill();
        ctx.strokeStyle = z.side === 'A' ? 'rgba(56, 189, 248, 0.65)' : 'rgba(244, 63, 94, 0.65)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.restore();
      }

      // 9" Deep Strike Screening Bubbles (Friendly Side A)
      if (this.state.showScreen9) {
        for (const tk of this.state.tokens) {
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

      // Selected Token Weapon Threat Ring
      const selTk = this.state.tokens.find((t) => t.id === this.selectedId);
      if (this.state.showRangeRings && selTk) {
        const [tx, ty] = this._boardToCanvas(selTk.x, selTk.y, pad, scale);
        const rPx = (Number(selTk.rangeIn) || 24) * scale;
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
        const foes = this.state.tokens.filter((t) => t.side === 'B');
        for (const tk of foes) {
          const tz = computeThreatZones(tk);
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
        if (selTk && Number(selTk.rangeIn) > 0) {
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
      for (const r of terr.ruins) {
        const rx = ox + r.x * scale;
        const ry = oy + r.y * scale;
        const rw = r.w * scale;
        const rh = r.h * scale;
        ctx.fillStyle = 'rgba(71, 85, 105, 0.55)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.62)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx, ry, rw, rh);
        // L-shaped solid blocking wall visual inside footprint
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(rx + 2, ry + rh - 2);
        ctx.lineTo(rx + 2, ry + 2);
        ctx.lineTo(rx + rw - 2, ry + 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const isLow = /low/i.test(r.label || '');
        const lblY = isLow ? (ry + rh - 6) : (ry + rh / 2 + 3);
        ctx.fillText(r.label || 'Ruin', rx + rw / 2, lblY);
      }

      // Objective Markers (3" control ring + 40mm center marker)
      if (this.state.showObjectives) {
        dep.objectives.forEach(([oxIn, oyIn], idx) => {
          const [px, py] = this._boardToCanvas(oxIn, oyIn, pad, scale);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 3.8 * scale, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(234, 179, 8, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(234, 179, 8, 0.75)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px, py, 0.8 * scale, 0, Math.PI * 2);
          ctx.fillStyle = '#eab308';
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`O${idx + 1}`, px, py + 3);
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

      // Draggable Unit Tokens
      for (const tk of this.state.tokens) {
        const [tx, ty] = this._boardToCanvas(tk.x, tk.y, pad, scale);
        const r = Math.max(11, (tk.radiusIn || 1.4) * scale);
        const isSel = tk.id === this.selectedId;
        ctx.save();
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fillStyle = tk.side === 'A' ? '#0284c7' : '#e11d48';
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
        ctx.fillText(tk.side === 'A' ? `${tk.screenIn || 9}"` : 'FOE', tx, ty + 3);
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
    }

    render() {
      if (!this.container) return;
      const dep = DEPLOYMENTS.find((d) => d.id === this.state.deploymentId) || DEPLOYMENTS[0];
      const cov = computeDeepStrikeCoverage(this.state.tokens, 'A');
      const selTk = this.state.tokens.find((t) => t.id === this.selectedId) || null;

      this.container.innerHTML = `
        <div class="tmap-shell">
          <div class="tmap-toolbar">
            <select id="selMapDeployment" class="ff-select" aria-label="Deployment Map">
              ${DEPLOYMENTS.map((d) => `<option value="${esc(d.id)}" ${d.id === dep.id ? 'selected' : ''}>🗺️ ${esc(d.name)}</option>`).join('')}
            </select>
            <select id="selMapTerrain" class="ff-select" aria-label="Terrain Layout">
              ${TERRAIN_LAYOUTS.map((t) => `<option value="${esc(t.id)}" ${t.id === this.state.terrainId ? 'selected' : ''}>🏛️ ${esc(t.name)}</option>`).join('')}
            </select>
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
            ${this.ruler ? `<button type="button" id="btnMapClearRuler" class="btn btn-xs">✕ Clear Ruler</button>` : ''}
            <button type="button" id="btnMapImportArmy" class="btn btn-xs btn-primary">🛡️ Deploy Active Army</button>
            <button type="button" id="btnMapReset" class="btn btn-xs">↺ Reset</button>
          </div>
          <div class="tmap-summary"><strong>${esc(dep.name)}:</strong> ${esc(dep.summary)}</div>
          <div class="tmap-canvas-wrap">
            <canvas id="tabletopMapCanvas" width="940" height="700" class="tmap-canvas ${this.rulerMode ? 'ruler-active' : ''}" aria-label="Interactive 60 by 44 inch Warhammer 40K Tabletop Deployment Map"></canvas>
          </div>
          <div class="tmap-bottom-bar">
            <div id="mapSelectedReadout" class="tmap-readout">${esc(this.ruler ? this._formatRulerReadout() : this._formatSelectedReadout(selTk))}</div>
            <div class="tmap-token-ctrls">
              ${selTk ? `
                <select id="selMapTkMove" class="ff-select" title="Selected token Movement (M) for Turn-1 threat rings">
                  ${[5, 6, 7, 8, 9, 10, 12, 14, 16].map((m) => `<option value="${m}" ${(selTk.moveIn || 6) === m ? 'selected' : ''}>Move ${m}"</option>`).join('')}
                </select>
                <select id="selMapTkRange" class="ff-select" title="Selected token weapon range ring">
                  ${[12, 18, 24, 36, 48].map((r) => `<option value="${r}" ${(selTk.rangeIn || 24) === r ? 'selected' : ''}>Range ${r}"</option>`).join('')}
                </select>
                ${selTk.side === 'A' ? `
                  <select id="selMapTkScreen" class="ff-select" title="Selected token Deep Strike denial radius">
                    <option value="9" ${(selTk.screenIn || 9) === 9 ? 'selected' : ''}>9" Screen</option>
                    <option value="12" ${selTk.screenIn === 12 ? 'selected' : ''}>12" Omni-Scrambler</option>
                  </select>
                ` : ''}
                <button type="button" id="btnMapDeleteSelected" class="btn btn-xs bf-rm-btn">✕ Remove</button>
              ` : ''}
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
    computeDistanceInches,
    measureRulerCallout,
    computeThreatZones,
    computeDeepStrikeCoverage,
    TabletopMapController
  };
}));
