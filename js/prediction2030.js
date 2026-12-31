/* =========================================================================
 * GeoUrbanSense — Separate 2030 Scenario-Based Environmental Projection
 *
 * Scientific Integrity Notice:
 *   The repository contains ONLY 2025 satellite composites (no 2020–2024
 *   multi-year archive). Therefore, a validated temporal forecast cannot be
 *   computed without external historical rasters.
 *
 *   This module builds a transparent, clearly labelled
 *   "Predicted / Modelled 2030 — Scenario-Based" ward projection using:
 *     1. Actual 2025 ward baselines (Day UHI H+VH %, NDBI Sum %, NDVI Sum %,
 *        Thermal Stress Score).
 *     2. Multiple linear OLS regression sensitivity estimated directly from
 *        Solapur's actual 26 SMC wards (linking Day UHI & Thermal Stress to
 *        Summer NDVI and NDBI).
 *     3. Three clearly stated illustrative land-cover policy scenarios.
 *     4. Explicit residual RMSE uncertainty bands (±1 RMSE) & limitations.
 * ========================================================================= */
(function () {
  "use strict";

  const SCENARIOS = {
    bau: {
      id: "bau",
      label: "Business-as-Usual (BAU) 2030",
      badge: "Unmitigated Growth",
      pillCls: "pill-coral",
      dNdbi: +8.0,  // Illustrative +8 pp impervious surface share
      dNdvi: -4.0,  // Illustrative -4 pp summer vegetation share
      desc: "Assumes continued semi-arid peri-urban & core densification (+8 pp built-up/impervious NDBI, −4 pp summer canopy NDVI) without municipal cool-roof or green-belt policies."
    },
    moderate: {
      id: "moderate",
      label: "Moderate Mitigation 2030",
      badge: "Partial Interventions",
      pillCls: "pill-amber",
      dNdbi: -4.0,  // Effective thermal-equivalent reduction via cool roofs
      dNdvi: +5.0,  // Targeted street trees & pocket parks
      desc: "Assumes selective high-albedo cool roofs in Tier-1 industrial/residential wards (−4 pp effective built-up stress equivalent) and targeted street-tree greening (+5 pp summer NDVI)."
    },
    sustainable: {
      id: "sustainable",
      label: "Active Sustainable Plan 2030",
      badge: "Integrated Cooling",
      pillCls: "pill-teal",
      dNdbi: -8.0,  // High-SRI roofs + cool pavements
      dNdvi: +10.0, // Urban forestry + 100m blue/green buffers
      desc: "Assumes comprehensive SMC Heat Action Plan implementation: high-SRI roofs, permeable cool pavements (−8 pp effective NDBI equivalent), plantation corridors & Ekruk/Sina riparian greening (+10 pp summer NDVI)."
    }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Simple 2-variable OLS regression: y = b0 + b1*ndbi + b2*ndvi
  // Solved analytically via 3x3 normal equations (X'X) b = X'y
  function fitMultipleOLS(rows) {
    const n = rows.length;
    if (n < 5) {
      return { b0: 50, b1: 0.25, b2: -0.35, r2: 0, rmse: 6.0, n };
    }
    let sx1 = 0, sx2 = 0, sy = 0;
    let sx11 = 0, sx22 = 0, sx12 = 0, sx1y = 0, sx2y = 0;
    for (const r of rows) {
      sx1 += r.x1; sx2 += r.x2; sy += r.y;
      sx11 += r.x1 * r.x1;
      sx22 += r.x2 * r.x2;
      sx12 += r.x1 * r.x2;
      sx1y += r.x1 * r.y;
      sx2y += r.x2 * r.y;
    }

    const M = [
      [n, sx1, sx2, sy],
      [sx1, sx11, sx12, sx1y],
      [sx2, sx12, sx22, sx2y]
    ];

    // Gaussian elimination with partial pivoting
    for (let col = 0; col < 3; col++) {
      let pivot = col;
      for (let row = col + 1; row < 3; row++) {
        if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
      }
      [M[col], M[pivot]] = [M[pivot], M[col]];
      const diag = M[col][col];
      if (Math.abs(diag) < 1e-9) {
        return { b0: sy / n, b1: 0.2, b2: -0.3, r2: 0, rmse: 6.0, n };
      }
      for (let j = col; j < 4; j++) M[col][j] /= diag;
      for (let row = 0; row < 3; row++) {
        if (row === col) continue;
        const f = M[row][col];
        for (let j = col; j < 4; j++) M[row][j] -= f * M[col][j];
      }
    }

    const b0 = M[0][3], b1 = M[1][3], b2 = M[2][3];
    const meanY = sy / n;
    let ssRes = 0, ssTot = 0;
    for (const r of rows) {
      const pred = b0 + b1 * r.x1 + b2 * r.x2;
      ssRes += (r.y - pred) ** 2;
      ssTot += (r.y - meanY) ** 2;
    }
    const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;
    const rmse = Math.sqrt(ssRes / Math.max(1, n - 3));
    return { b0, b1, b2, r2, rmse, n };
  }

  function stressColor(score) {
    if (score >= 66) return "#b91c1c";
    if (score >= 62) return "#ea580c";
    if (score >= 57) return "#f59e0b";
    if (score >= 52) return "#14b8a6";
    return "#0284c7";
  }

  class Prediction2030Controller {
    constructor(opts) {
      this.analytics = opts.analytics || window.SOLAPUR_ANALYTICS;
      this.wards = (this.analytics && this.analytics.wardStats) || [];
      this.onToast = opts.onToast || function () {};
      this.scenarioId = "bau";
      this.map = null;
      this.polyLayer = null;
      this.charts = {};
      this.initialized = false;

      // Fit live OLS sensitivity directly on the 26 observed 2025 SMC wards
      const stressRows = this.wards.map((w) => ({
        x1: w.metrics.ndbi_summer_2025 ? w.metrics.ndbi_summer_2025.hvh : 0,
        x2: w.metrics.ndvi_summer_2025 ? w.metrics.ndvi_summer_2025.hvh : 0,
        y: w.thermalStressScore
      }));
      this.olsStress = fitMultipleOLS(stressRows);

      const uhiRows = this.wards.map((w) => ({
        x1: w.metrics.ndbi_summer_2025 ? w.metrics.ndbi_summer_2025.hvh : 0,
        x2: w.metrics.ndvi_summer_2025 ? w.metrics.ndvi_summer_2025.hvh : 0,
        y: w.metrics.day_uhi_2025 ? w.metrics.day_uhi_2025.hvh : 0
      }));
      this.olsUhi = fitMultipleOLS(uhiRows);

      // Compute simple physical sensitivity delta per ward (anchoring each ward at its own 2025 baseline)
      // Uses constrained empirical slopes so scenario outputs stay physically plausible and never claim certainty.
      this.effSlopeNdbiStress = clamp(this.olsStress.b1, 0.08, 0.45);
      this.effSlopeNdviStress = clamp(this.olsStress.b2, -0.55, -0.10);
      this.effSlopeNdbiUhi = clamp(this.olsUhi.b1, 0.15, 1.2);
      this.effSlopeNdviUhi = clamp(this.olsUhi.b2, -1.8, -0.25);
    }

    computeScenario(scId) {
      const sc = SCENARIOS[scId] || SCENARIOS.bau;
      // Anchor each ward to its actual 2025 observed baseline and apply empirical sensitivity delta
      const deltaStress = this.effSlopeNdbiStress * sc.dNdbi + this.effSlopeNdviStress * sc.dNdvi;
      const deltaUhi = this.effSlopeNdbiUhi * sc.dNdbi + this.effSlopeNdviUhi * sc.dNdvi;

      // Wards already at very high imperviousness (>50% NDBI) show slightly stronger heat sensitivity in BAU
      const rows = this.wards.map((w) => {
        const ndbi25 = w.metrics.ndbi_summer_2025.hvh;
        const ndvi25 = w.metrics.ndvi_summer_2025.hvh;
        const day25 = w.metrics.day_uhi_2025.hvh;
        const score25 = w.thermalStressScore;

        const modFactor = sc.id === "bau"
          ? 0.85 + Math.min(0.45, ndbi25 / 120)
          : 0.90 + Math.min(0.35, Math.max(0, score25 - 50) / 45);

        const sDelta = deltaStress * modFactor;
        const uDelta = deltaUhi * modFactor;
        const score30 = +clamp(score25 + sDelta, 28, 92).toFixed(1);
        const day30 = +clamp(day25 + uDelta, 0, 100).toFixed(1);
        const ndbi30 = +clamp(ndbi25 + sc.dNdbi, 0, 100).toFixed(1);
        const ndvi30 = +clamp(ndvi25 + sc.dNdvi, 0, 100).toFixed(1);

        return {
          prabhagNo: w.prabhagNo,
          label: w.label,
          areaKm2: w.areaKm2,
          rank2025: w.rank,
          score25,
          score30,
          scoreDelta: +(score30 - score25).toFixed(1),
          day25,
          day30,
          dayDelta: +(day30 - day25).toFixed(1),
          ndbi25,
          ndbi30,
          ndvi25,
          ndvi30,
          bbox: w.bbox,
          centroid: w.centroid
        };
      });

      const mean25 = rows.reduce((a, r) => a + r.score25, 0) / rows.length;
      const mean30 = rows.reduce((a, r) => a + r.score30, 0) / rows.length;
      const hot25 = rows.filter((r) => r.score25 >= 62).length;
      const hot30 = rows.filter((r) => r.score30 >= 62).length;

      return { sc, rows, mean25, mean30, hot25, hot30, deltaMean: mean30 - mean25 };
    }

    init() {
      if (this.initialized) {
        setTimeout(() => { if (this.map) this.map.invalidateSize(); }, 90);
        return;
      }
      const root = document.getElementById("pred2030-section");
      if (!root) return;
      this.initialized = true;

      // Wire scenario buttons
      root.querySelectorAll("[data-pred-scenario]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.scenarioId = btn.dataset.predScenario;
          root.querySelectorAll("[data-pred-scenario]").forEach((b) => {
            b.classList.toggle("active", b.dataset.predScenario === this.scenarioId);
          });
          this.renderAll();
        });
      });

      const expBtn = document.getElementById("pred2030-export-csv");
      if (expBtn) {
        expBtn.addEventListener("click", () => this.exportCsv());
      }

      this.initMap();
      this.renderMethodologyCard();
      this.renderAll();
    }

    initMap() {
      const mapEl = document.getElementById("pred2030-map");
      if (!mapEl || !window.L) return;

      this.map = L.map("pred2030-map", {
        center: [17.664, 75.908],
        zoom: 12,
        minZoom: 10,
        maxZoom: 17
      });
      this.map.createPane("p30_base").style.zIndex = 200;
      this.map.createPane("p30_poly").style.zIndex = 430;
      this.map.createPane("p30_lbl").style.zIndex = 460;

      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 16,
          pane: "p30_base",
          attribution: "Tiles &copy; Esri"
        }
      ).addTo(this.map);
      L.control.scale({ imperial: false, maxWidth: 130 }).addTo(this.map);
    }

    renderMethodologyCard() {
      const el = document.getElementById("pred2030-method-readout");
      if (!el) return;
      const o = this.olsStress;
      el.innerHTML = `
        <div class="pred-stat-row">
          <span>Model Type</span>
          <strong class="mono">Baseline + OLS Scenario Sensitivity</strong>
        </div>
        <div class="pred-stat-row">
          <span>Calibration Data</span>
          <strong class="mono">2025 Observed (${o.n} SMC Wards)</strong>
        </div>
        <div class="pred-stat-row">
          <span>Fitted Stress R² / RMSE</span>
          <strong class="mono">R² = ${o.r2.toFixed(2)} · ±${o.rmse.toFixed(1)} pts</strong>
        </div>
        <div class="pred-stat-row">
          <span>Empirical Sensitivity (Applied)</span>
          <strong class="mono">NDBI +${this.effSlopeNdbiStress.toFixed(2)} · NDVI ${this.effSlopeNdviStress.toFixed(2)} pts/pp</strong>
        </div>
        <div class="pred-stat-row">
          <span>Historical 2020–2024 Archive</span>
          <strong style="color:var(--amber);">Unavailable — Scenario-based only</strong>
        </div>`;
    }

    renderAll() {
      const res = this.computeScenario(this.scenarioId);
      const { sc, rows, mean25, mean30, hot25, hot30, deltaMean } = res;
      const rmse = this.olsStress.rmse;

      // Scenario description banner
      const descEl = document.getElementById("pred2030-scenario-desc");
      if (descEl) {
        descEl.innerHTML = `
          <span class="pill ${sc.pillCls}">${sc.badge}</span>
          <span><strong>Modelled 2030 Assumption:</strong> ${sc.desc}</span>`;
      }

      // KPI Strip
      const kpiEl = document.getElementById("pred2030-kpis");
      if (kpiEl) {
        kpiEl.innerHTML = [
          {
            l: "Modelled 2030 Mean Score",
            v: `${mean30.toFixed(1)}`,
            u: `±${rmse.toFixed(1)} RMSE · vs ${mean25.toFixed(1)} (2025 Obs.)`,
            c: deltaMean > 0.2 ? "#B91C1C" : "#047857"
          },
          {
            l: "Projected Shift (Δ 2030−2025)",
            v: `${deltaMean >= 0 ? "+" : ""}${deltaMean.toFixed(1)} pts`,
            u: `Scenario: ΔNDBI ${sc.dNdbi >= 0 ? "+" : ""}${sc.dNdbi} pp · ΔNDVI ${sc.dNdvi >= 0 ? "+" : ""}${sc.dNdvi} pp`,
            c: deltaMean > 0.2 ? "#C2410C" : "#0F766E"
          },
          {
            l: "High-Risk Wards (Score ≥ 62)",
            v: `${hot30} / 26`,
            u: `2025 Observed baseline: ${hot25} / 26 wards`,
            c: hot30 > hot25 ? "#991B1B" : "#0F172A"
          },
          {
            l: "Projection Confidence Status",
            v: "Scenario",
            u: "Not a validated temporal forecast (2025 only)",
            c: "var(--amber)"
          }
        ].map((k) => `
          <div class="card" style="padding:12px 14px;">
            <div class="kpi-label">${k.l}</div>
            <div class="stat-card-value" style="color:${k.c};font-size:21px;">${k.v}</div>
            <div class="stat-card-unit">${k.u}</div>
          </div>`).join("");
      }

      // Map
      this.renderMapLayer(rows, sc, rmse);

      // Charts
      this.renderCharts(rows, sc);

      // Table
      this.renderTable(rows, sc, rmse);
    }

    renderMapLayer(rows, sc, rmse) {
      if (!this.map) return;
      if (this.polyLayer) {
        this.map.removeLayer(this.polyLayer);
        this.polyLayer = null;
      }

      const byNo = {};
      rows.forEach((r) => { byNo[r.prabhagNo] = r; });

      this.polyLayer = L.geoJSON(window.json_solapur_wards_2026_27, {
        pane: "p30_poly",
        style: (f) => {
          const p = f.properties || {};
          const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
          const r = byNo[no];
          const val = r ? r.score30 : 50;
          return {
            color: "#FFFFFF",
            weight: 1.2,
            fillColor: stressColor(val),
            fillOpacity: 0.78
          };
        },
        onEachFeature: (f, layer) => {
          const p = f.properties || {};
          const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
          const r = byNo[no];
          if (!r) return;
          layer.bindTooltip(`P${r.prabhagNo}: ${r.score30} (2030 Modelled)`, { sticky: true });
          layer.bindPopup(`
            <div class="popup-hdr">${r.label} — Modelled 2030<small>${sc.label} (Scenario-Based)</small></div>
            <div class="popup-body">
              <div class="popup-kv"><span>2025 Obs. Stress Score</span><span>${r.score25}</span></div>
              <div class="popup-kv"><span>2030 Modelled Score</span><span>${r.score30} (±${rmse.toFixed(1)})</span></div>
              <div class="popup-kv"><span>Projected Shift</span><span>${r.scoreDelta >= 0 ? "+" : ""}${r.scoreDelta} pts</span></div>
              <div class="popup-kv"><span>Day UHI 2025 → 2030</span><span>${r.day25}% → ${r.day30}%</span></div>
              <div class="popup-kv"><span>NDVI Sum 2025 → 2030</span><span>${r.ndvi25}% → ${r.ndvi30}%</span></div>
              <div class="popup-kv"><span>NDBI Sum 2025 → 2030</span><span>${r.ndbi25}% → ${r.ndbi30}%</span></div>
            </div>`, { maxWidth: 280 });
        }
      }).addTo(this.map);

      const leg = document.getElementById("pred2030-legend");
      if (leg) {
        leg.innerHTML = `
          <div class="legend-title"><span>Modelled 2030 Stress</span></div>
          <div class="legend-meta">Predicted / Scenario · NOT observed</div>
          <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#0284c7;"></span>Lower (&lt;52)</span></div>
          <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#14b8a6;"></span>Moderate (52–57)</span></div>
          <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#f59e0b;"></span>Elevated (57–62)</span></div>
          <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#ea580c;"></span>High (62–66)</span></div>
          <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#b91c1c;"></span>Severe (≥66)</span></div>`;
      }
    }

    renderCharts(rows, sc) {
      if (!window.Chart) return;
      const byNo = [...rows].sort((a, b) => parseInt(a.prabhagNo, 10) - parseInt(b.prabhagNo, 10));

      const upsert = (id, cfg) => {
        const c = document.getElementById(id);
        if (!c) return;
        if (this.charts[id]) this.charts[id].destroy();
        this.charts[id] = new Chart(c, cfg);
      };

      upsert("chart-pred2030-wards", {
        type: "bar",
        data: {
          labels: byNo.map((r) => "P" + r.prabhagNo),
          datasets: [
            {
              label: "2025 Observed Baseline",
              data: byNo.map((r) => r.score25),
              backgroundColor: "#0F172A",
              borderRadius: 3
            },
            {
              label: `Modelled 2030 (${sc.badge})`,
              data: byNo.map((r) => r.score30),
              backgroundColor: sc.id === "bau" ? "#B91C1C" : sc.id === "moderate" ? "#B45309" : "#047857",
              borderRadius: 3
            }
          ]
        },
        options: {
          scales: {
            y: { min: 30, max: 85, title: { display: true, text: "Thermal Stress Score (0–100)" } }
          }
        }
      });

      // Scenario comparison summary across all 3 scenarios
      const allSc = ["bau", "moderate", "sustainable"].map((k) => this.computeScenario(k));
      upsert("chart-pred2030-scenarios", {
        type: "bar",
        data: {
          labels: ["2025 Observed", "BAU 2030*", "Moderate Mitig.*", "Active Sustain.*"],
          datasets: [
            {
              label: "City Mean Stress Score",
              data: [allSc[0].mean25.toFixed(1), ...allSc.map((s) => s.mean30.toFixed(1))],
              backgroundColor: ["#0F172A", "#B91C1C", "#B45309", "#047857"],
              borderRadius: 6
            }
          ]
        },
        options: {
          plugins: { legend: { display: false } },
          scales: {
            y: { min: 40, max: 72, title: { display: true, text: "Mean Score (0–100) · *Modelled" } }
          }
        }
      });
    }

    renderTable(rows, sc, rmse) {
      const tbl = document.getElementById("table-pred2030-wards");
      if (!tbl) return;
      const sorted = [...rows].sort((a, b) => b.score30 - a.score30);
      tbl.innerHTML = `
        <thead>
          <tr>
            <th>Ward</th>
            <th class="num">2025 Obs.</th>
            <th class="num">Modelled 2030*</th>
            <th class="num">Δ Score</th>
            <th class="num">Day UHI 25 → 30*</th>
            <th class="num">Uncertainty</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((r) => {
            const cls = r.score30 >= 62 ? "pill-coral" : r.score30 >= 55 ? "pill-amber" : "pill-teal";
            const dCol = r.scoreDelta > 0 ? "#ff7c7c" : "var(--emerald)";
            return `<tr>
              <td><strong>${r.label}</strong></td>
              <td class="num">${r.score25}</td>
              <td class="num"><strong>${r.score30}</strong></td>
              <td class="num" style="color:${dCol};">${r.scoreDelta >= 0 ? "+" : ""}${r.scoreDelta}</td>
              <td class="num">${r.day25}% → ${r.day30}%</td>
              <td class="num mono">±${rmse.toFixed(1)}</td>
              <td><span class="pill ${cls}">Modelled 2030</span></td>
            </tr>`;
          }).join("")}
        </tbody>`;
    }

    exportCsv() {
      const { sc, rows } = this.computeScenario(this.scenarioId);
      const rmse = this.olsStress.rmse.toFixed(1);
      const hdr = ["Ward", "Scenario", "Score_2025_Observed", "Score_2030_Modelled", "Delta_Score", "DayUHI_2025_pct", "DayUHI_2030_Modelled_pct", "RMSE_Uncertainty", "Note"];
      const body = rows.map((r) => [
        r.label, sc.label, r.score25, r.score30, r.scoreDelta, r.day25, r.day30, `+/-${rmse}`, "Scenario-based projection (not observed)"
      ]);
      const csv = [hdr.join(","), ...body.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Solapur_Modelled_2030_${sc.id}_Scenario.csv`;
      a.click();
      URL.revokeObjectURL(url);
      this.onToast(`Exported modelled 2030 (${sc.badge}) CSV`);
    }
  }

  window.SolapurPrediction2030 = {
    create(opts) {
      return new Prediction2030Controller(opts);
    },
    SCENARIOS
  };
})();
