/* =========================================================================
 * GeoUrbanSense — Solapur Urban Environmental Intelligence Dashboard Engine
 * Avishkar Innovation Edition — Offline-safe, GitHub Pages compatible,
 * strictly grounded in real repository raster, vector & zonal datasets.
 * Zero CH4 references · Zero percentages inside floating map legends.
 * ========================================================================= */
(function () {
  "use strict";

  const A = window.SOLAPUR_ANALYTICS;
  if (!A) {
    console.error("SOLAPUR_ANALYTICS not loaded.");
    return;
  }

  const RASTERS = A.rasterStats;
  const VEC = A.vectorStats;
  const WARDS = A.wardStats;
  const VILLAGES = A.villageStats;
  const ALLOWED_GAS_IDS = ["co", "no2", "so2", "o3"];
  const SENTINEL = (A.sentinelStats || []).filter((g) => ALLOWED_GAS_IDS.includes(g.id));
  const UHI_HIST = A.uhiHistogram;
  const CENTER = A.studyCenter || [17.6558, 75.8882];
  const BOUNDS = A.studyBounds || [[17.5069, 75.7363], [17.8044, 76.0403]];
  const DASHBOARD_URL = "https://saniya-gis.github.io/GeoUrbanSenseDashboard/";

  const WARD_MAP = {};
  WARDS.forEach((w) => {
    WARD_MAP[w.prabhagNo] = w;
    WARD_MAP[String(parseInt(w.prabhagNo, 10))] = w;
  });

  const VILLAGE_MAP = {};
  VILLAGES.forEach((v) => {
    VILLAGE_MAP[v.name] = v;
  });

  const GAS_MAP = {};
  SENTINEL.forEach((g) => {
    GAS_MAP[g.id] = g;
  });

  const autolinker = new Autolinker({ truncate: { length: 30, location: "smart" } });

  // Global App State
  const state = {
    view: "overview",
    season: "summer",
    ovRasterKey: "day_uhi_2025",
    ovBasemap: "light",
    ovOpacity: 0.85,
    ovQuickLayers: new Set(["buffer", "villages", "water_poly"]),
    expBasemap: "light",
    expOpacity: 0.85,
    expActiveRasters: new Set(["day_uhi_2025"]),
    expActiveVectors: new Set(["buffer", "villages", "water_poly"]),
    expMetaOpen: false,
    compareEnabled: false,
    compareLeftId: "day_uhi_2025",
    compareRightId: "night_uhi_2025",
    swipePct: 50,
    thermalMode: "day_uhi_2025",
    seasonalIndicator: "utfvi",
    seasonalBasemap: "light",
    selectedWardNo: WARDS[0] ? WARDS[0].prabhagNo : "26",
    wardMapMetric: "thermalStressScore",
    wardSort: { col: "rank", dir: 1 },
    villageSort: { col: "rank", dir: 1 },
  };

  const CHARTS = {};
  const initializedViews = new Set();

  // Overview & Explorer maps
  let ovMap = null;
  let expMap = null;
  let ovBaseLayers = {};
  let expBaseLayers = {};
  let ovRasterLayer = null;
  let ovVectorLayers = {};
  let expRasterLayers = {};
  let expVectorLayers = {};
  let expCompareLeftLayer = null;
  let expCompareRightLayer = null;
  let expHash = null;

  // Section-specific Leaflet maps
  let thermalMap = null;
  let thermalBaseLayers = {};
  let thermalOverlay = null;
  let seasonalMapSum = null;
  let seasonalMapWin = null;
  let seasonalSumBase = {};
  let seasonalWinBase = {};
  let seasonalSumOverlay = null;
  let seasonalWinOverlay = null;
  let wardsMap = null;
  let wardsChoroplethLayer = null;

  // 3D Solapur, 35s 2025 GIS Reel, 2030 Scenario Projection & Daily Heat instances (lazy-created)
  let city3dEngine = null;
  let cinemaCtrl = null;
  let pred2030Ctrl = null;
  let dailyHeatCtrl = null;
  let wardsLabelLayer = null;
  let wardsHotspotLayer = null;
  let wardsColdspotLayer = null;

  const SEASON_PAIR_MAP = {
    utfvi: { summer: "utfvi_summer_2025", winter: "utfvi_winter_2025" },
    ndvi: { summer: "ndvi_summer_2025", winter: "ndvi_winter_2025" },
    ndbi: { summer: "ndbi_summer_2025", winter: "ndbi_winter_2025" },
    ndwi: { summer: "ndwi_summer_2025", winter: "ndwi_winter_2025" },
    savi: { summer: "savi_summer_2025", winter: "savi_winter_2025" },
    albedo: { summer: "albedo_summer_2025", winter: "albedo_winter_2025" },
    emissivity: { summer: "emissivity_summer_2025", winter: "emissivity_winter_2025" },
  };

  const VIEW_TITLES = {
    overview: [
      "Avishkar GeoUrbanSense",
      ""
    ],
    explorer: [
      "Interactive GIS Map Explorer",
      "20 switchable 2025 rasters, 8 real vector layers, Light/Dark/Satellite/Street/Terrain basemaps, Swipe Compare & Metadata"
    ],
    thermal: [
      "Thermal Environment & Urban Heat Island (UHI)",
      "Daytime Landsat-8/9 (30.7 m) vs Nighttime MODIS (~1.03 km) surface temperature dynamics, UTFVI & hotspots"
    ],
    dailyheat: [
      "Daily & Forecast Heat",
      "Daily Weather, Satellite LST & SMC Decisions"
    ],
    morphology: [
      "Urban Morphology & Biophysical Indicators",
      "NDVI, NDBI, NDWI, SAVI, Albedo, Emissivity & UTFVI — linking surface composition to urban thermal behavior"
    ],
    atmosphere: [
      "Atmospheric Indicators (Sentinel-5P · May 2025)",
      "TROPOMI ~7 km column densities for CO, NO₂, SO₂ & O₃ across Solapur domain"
    ],
    seasonal: [
      "Seasonal Analysis — Summer vs Winter / Post-Monsoon 2025",
      "Synchronized side-by-side seasonal maps, percentage-point shifts & explicit multi-sensor resolution audit"
    ],
    wards: [
      "Wards & Thermal Hotspots (26 Prabhags & 82 Villages)",
      "Interactive ward choropleth, Prabhag-level profile comparison, vegetation vs built-up analysis & zonal exports"
    ],
    city3d: [
      "3D Solapur Urban Model & 35s 2025 GIS Reel",
      "Interactive Three.js WebGL GIS model aligned to EPSG:4326/3857 with conceptual OSM massing & narrated 2025 research reel"
    ],
    methodology: [
      "Research Methodology, Formulas & Data Transparency",
      "7-stage remote sensing pipeline, spectral indices, explicit dataset limitations audit & offline QR access"
    ],
    recommendations: [
      "Sustainable Urban Recommendations",
      "7 evidence-linked heat mitigation pillars, ward-level priority action matrix & UN SDG alignment"
    ]
  };

  const RASTER_ORDER = [
    "day_uhi_2025", "night_uhi_2025",
    "utfvi_summer_2025", "utfvi_winter_2025",
    "albedo_summer_2025", "albedo_winter_2025",
    "emissivity_summer_2025", "emissivity_winter_2025",
    "ndvi_summer_2025", "ndvi_winter_2025",
    "ndbi_summer_2025", "ndbi_winter_2025",
    "ndwi_summer_2025", "ndwi_winter_2025",
    "savi_summer_2025", "savi_winter_2025",
    "co_may_2025", "no2_may_2025", "so2_may_2025", "o3_may_2025"
  ];

  // Physical metadata notes for Explorer Layer Info panel & cards
  const RASTER_NOTES = {
    day_uhi_2025: "Daytime Landsat-8/9 (30.7 m) surface temperature anomaly (Ts − Tmean). Shows street-scale solar heating over dense built-up, dry barren soil & industrial blocks. Represents surface skin temp, not air temp.",
    night_uhi_2025: "Nighttime MODIS Thermal (~1.03 km) nocturnal surface temperature anomaly. Highlights slower night heat release across urban blocks (60.4% → 74.1% H+VH retention).",
    utfvi_summer_2025: "Urban Thermal Field Variance Index (Summer 2025, 30.7 m). Ecological evaluation index quantifying relative heat stress intensity.",
    utfvi_winter_2025: "Urban Thermal Field Variance Index (Winter 2025, 30.7 m). Shows spatial persistence of urban core stress even in cooler dry season.",
    albedo_summer_2025: "Broadband surface albedo (Summer 2025, 30.7 m). Bright dry soils show moderate-high reflectance while asphalt & crowded roofs trap radiation.",
    albedo_winter_2025: "Broadband surface albedo (Winter 2025, 30.7 m). Slight decrease with winter vegetation & post-monsoon moisture.",
    emissivity_summer_2025: "Land surface emissivity (Summer 2025, 30.7 m) derived from vegetation proportion; lower over dry mineral/built surfaces.",
    emissivity_winter_2025: "Land surface emissivity (Winter 2025, 30.7 m).",
    ndvi_summer_2025: "Normalized Difference Vegetation Index (Summer 2025, 30.7 m). Drives strong cooling gradient (r = −0.79 across 81 peri-urban villages).",
    ndvi_winter_2025: "Normalized Difference Vegetation Index (Winter/Post-Monsoon 2025, 30.7 m). Vigorous green-up across surrounding farmland (+30.4 pp H+VH).",
    ndbi_summer_2025: "Normalized Difference Built-Up Index (Summer 2025, 30.7 m). Peak dry-season impervious + bare soil spectral signal (22.6% H+VH).",
    ndbi_winter_2025: "Normalized Difference Built-Up Index (Winter 2025, 30.7 m). Drops sharply (-19.4 pp) as agricultural biomass masks peri-urban bare soils.",
    ndwi_summer_2025: "Normalized Difference Water Index (Summer 2025, 30.7 m). Isolates permanent reservoirs (Ekruk Tank, Hotgi Pazar Talav, Kamar Talab) & moisture corridors.",
    ndwi_winter_2025: "Normalized Difference Water Index (Winter 2025, 30.7 m). Captures post-monsoon surface storage expansion.",
    savi_summer_2025: "Soil-Adjusted Vegetation Index (L=0.5, Summer 2025, 30.7 m). Minimizes semi-arid Deccan basalt soil brightness noise.",
    savi_winter_2025: "Soil-Adjusted Vegetation Index (L=0.5, Winter 2025, 30.7 m). Mirrors winter canopy surge.",
    co_may_2025: "Sentinel-5P TROPOMI Carbon Monoxide column (May 2025, ~7 km). Tight spatial uniformity (Mean 0.0356 mol/m², CV 1.15%).",
    no2_may_2025: "Sentinel-5P TROPOMI Tropospheric NO₂ column (May 2025, ~7 km). Mean 76.77 µmol/m² linked to urban transport corridors & industrial combustion.",
    so2_may_2025: "Sentinel-5P TROPOMI Sulphur Dioxide column (May 2025, ~7 km). Mean 86.26 µmol/m² with high CV (87.75%) due to physical TROPOMI cloud/retrieval sensitivity over low background.",
    o3_may_2025: "Sentinel-5P TROPOMI Total Ozone column (May 2025, ~7 km). Stable photochemical background (Mean 0.1232 mol/m², CV 0.67%)."
  };

  // ===================================================================
  // UTILITIES
  // ===================================================================
  function resolveRasterId(key) {
    if (SEASON_PAIR_MAP[key]) return SEASON_PAIR_MAP[key][state.season];
    return key;
  }

  function showToast(msg, kind) {
    const el = document.getElementById("app-toast");
    if (!el) return;
    const iconColor = kind === "warn" ? "var(--amber)" : "var(--cyan)";
    el.innerHTML = `<i class="fas fa-info-circle" style="color:${iconColor};"></i><span>${escapeHtml(msg)}</span>`;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 3400);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(num, digits = 1) {
    if (num == null || isNaN(num)) return "—";
    return Number(num).toFixed(digits);
  }

  function normalizeSearch(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(ch)));
  }

  function createBasemaps(paneName) {
    const light = L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      pane: paneName,
      attribution: "Tiles &copy; Esri Light Gray Canvas",
    });
    const dark = L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      pane: paneName,
      className: "basemap-dark-tiles",
      attribution: "Tiles &copy; Esri Gray Canvas (Dark GIS)",
    });
    const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      pane: paneName,
      attribution: "Tiles &copy; Esri World Imagery",
    });
    const street = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      pane: paneName,
      attribution: "&copy; OpenStreetMap contributors",
    });
    const terrain = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      pane: paneName,
      attribution: "Tiles &copy; Esri World Topo Map",
    });
    return { light, dark, satellite, street, terrain };
  }

  function buildRasterOverlay(rid, paneName, opacity) {
    const meta = RASTERS[rid];
    return L.imageOverlay("data/" + meta.file, meta.bounds, {
      pane: paneName,
      opacity: opacity,
      interactive: false,
      className: meta.pixelated ? "raster-pixelated" : "",
    });
  }

  function attachCoordTracker(map, elId) {
    const el = document.getElementById(elId);
    if (!el || !map) return;
    const render = (lat, lng) => {
      el.textContent = `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E · Z${map.getZoom()}`;
    };
    map.on("mousemove", (e) => render(e.latlng.lat, e.latlng.lng));
    map.on("zoomend", () => {
      const c = map.getCenter();
      render(c.lat, c.lng);
    });
    render(CENTER[0], CENTER[1]);
  }

  function buildVectorPopup(type, feature) {
    const p = feature.properties || {};
    if (type === "wards") {
      const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
      const w = WARD_MAP[no] || WARD_MAP[String(parseInt(no, 10))];
      if (w) {
        const m = w.metrics;
        const s = state.season === "summer" ? "summer" : "winter";
        return `
          <div class="popup-hdr">Prabhag ${escapeHtml(w.prabhagNo)}<small>Rank #${w.rank}/26 · Thermal Stress ${w.thermalStressScore}/100</small></div>
          <div class="popup-body">
            <div class="popup-kv"><span>Area</span><span>${fmt(w.areaKm2, 2)} km²</span></div>
            <div class="popup-kv"><span>Day UHI (High+VH)</span><span>${fmt(m.day_uhi_2025.hvh)}%</span></div>
            <div class="popup-kv"><span>Night UHI (High+VH)</span><span>${fmt(m.night_uhi_2025.hvh)}%</span></div>
            <div class="popup-kv"><span>UTFVI ${s} (Mod–VH)</span><span>${fmt(m["utfvi_" + s + "_2025"].mvh)}%</span></div>
            <div class="popup-kv"><span>NDVI ${s} (High+VH)</span><span>${fmt(m["ndvi_" + s + "_2025"].hvh)}%</span></div>
            <div class="popup-kv"><span>NDBI ${s} (High+VH)</span><span>${fmt(m["ndbi_" + s + "_2025"].hvh)}%</span></div>
            <div class="popup-kv"><span>NDWI ${s} (High+VH)</span><span>${fmt(m["ndwi_" + s + "_2025"].hvh)}%</span></div>
            <div class="popup-kv"><span>SAVI ${s} (High+VH)</span><span>${fmt(m["savi_" + s + "_2025"].hvh)}%</span></div>
          </div>`;
      }
    }
    if (type === "villages") {
      const v = VILLAGE_MAP[p.Vill_name];
      if (v) {
        const m = v.metrics;
        const s = state.season;
        return `
          <div class="popup-hdr">${escapeHtml(v.name)}<small>${escapeHtml(v.subDist)} · ${escapeHtml(v.category)} · Rank #${v.rank}/82</small></div>
          <div class="popup-body">
            <div class="popup-kv"><span>Area</span><span>${fmt(v.areaKm2, 2)} km²</span></div>
            <div class="popup-kv"><span>Thermal Score</span><span>${v.thermalStressScore ?? "—"}/100</span></div>
            <div class="popup-kv"><span>Day UHI (High+VH)</span><span>${fmt(m.day_uhi_2025.hvh)}%</span></div>
            <div class="popup-kv"><span>Night UHI (High+VH)</span><span>${fmt(m.night_uhi_2025.hvh)}%</span></div>
            <div class="popup-kv"><span>UTFVI ${s} (Mod–VH)</span><span>${fmt(m["utfvi_" + s + "_2025"].mvh)}%</span></div>
            <div class="popup-kv"><span>NDVI ${s} (High+VH)</span><span>${fmt(m["ndvi_" + s + "_2025"].hvh)}%</span></div>
            <div class="popup-kv"><span>NDBI ${s} (High+VH)</span><span>${fmt(m["ndbi_" + s + "_2025"].hvh)}%</span></div>
          </div>`;
      }
    }
    const title = p.name || p.Vill_name || p.fclass || type.toUpperCase();
    let rows = "";
    Object.keys(p).forEach((k) => {
      const val = p[k];
      if (val !== null && val !== undefined && val !== "" && k !== "fid" && k !== "OBJECTID" && k !== "OBJECTID_1") {
        rows += `<div class="popup-kv"><span>${escapeHtml(k)}</span><span>${autolinker.link(escapeHtml(String(val)))}</span></div>`;
      }
    });
    return `<div class="popup-hdr">${escapeHtml(title)}<small>${escapeHtml(type.replace("_", " "))}</small></div><div class="popup-body">${rows || '<div class="popup-kv"><span>Info</span><span>No attributes</span></div>'}</div>`;
  }

  function createVectorSet(targetMap, prefix) {
    const specs = {
      water_line: { data: window.json_water_line_22, z: 441, style: () => ({ color: "#38bdf8", weight: 1.6, opacity: 0.85 }) },
      landuse: {
        data: window.json_landuse_23, z: 442,
        style: (f) => {
          const fc = (f.properties && f.properties.fclass) || "";
          const mapC = {
            residential: "#f59e0b", industrial: "#ef4444", forest: "#10b981",
            park: "#22c55e", grass: "#4ade80", scrub: "#84cc16",
            recreation_ground: "#2dd4bf", commercial: "#a78bfa", retail: "#c084fc",
            quarry: "#94a3b8", landfill: "#78716c", cemetery: "#64748b",
          };
          const c = mapC[fc] || "#f5a623";
          return { color: c, weight: 1, opacity: 0.85, fillColor: c, fillOpacity: 0.42 };
        },
      },
      railway: { data: window.json_railway_24, z: 443, style: () => ({ color: "#f97316", weight: 1.7, dashArray: "5,4", opacity: 0.9 }) },
      road: {
        data: window.json_road_25, z: 444,
        style: (f) => {
          const fc = (f.properties && f.properties.fclass) || "";
          const major = ["trunk", "primary", "secondary", "motorway"].includes(fc);
          return { color: major ? "#ff5c5c" : "#94a3b8", weight: major ? 1.5 : 0.7, opacity: major ? 0.85 : 0.4 };
        },
      },
      water_poly: { data: window.json_water_poly_26, z: 445, style: () => ({ color: "#0369A1", weight: 1.2, fillColor: "#0284C7", fillOpacity: 0.55 }) },
      villages: { data: window.json_villagessolapur_villages_28, z: 446, style: () => ({ color: "#0F172A", weight: 1.25, opacity: 0.88, fillColor: "#0F766E", fillOpacity: 0.02 }) },
      wards: {
        data: window.json_solapur_wards_2026_27, z: 447,
        style: () => ({ color: "#334155", weight: 1.2, opacity: 0.82, fillColor: "#0F766E", fillOpacity: 0.03 }),
      },
      buffer: { data: window.json_buffer8output_2__export_output_2_29, z: 448, style: () => ({ color: "#0F766E", weight: 2.2, dashArray: "6,5", opacity: 0.96, fillOpacity: 0 }) },
    };

    const out = {};
    Object.keys(specs).forEach((key) => {
      const s = specs[key];
      const paneName = `${prefix}_vec_${key}`;
      targetMap.createPane(paneName);
      targetMap.getPane(paneName).style.zIndex = s.z;
      const gj = L.geoJSON(s.data, {
        pane: paneName,
        interactive: key !== "buffer",
        style: s.style,
        onEachFeature: (f, layer) => {
          layer.bindPopup(() => buildVectorPopup(key, f), { maxWidth: 300 });
          if (key === "wards" || key === "villages") {
            layer.on("mouseover", () => layer.setStyle({ weight: key === "wards" ? 2.6 : 1.8, fillOpacity: 0.16 }));
            layer.on("mouseout", () => gj.resetStyle(layer));
          }
        },
      });
      out[key] = gj;
    });
    return out;
  }

  // IMPORTANT REQUIREMENT 2A: NO percentages in floating map legends!
  // Keeps Very Low .. Very High labels + color swatches only.
  function renderLegendBox(containerId, rid) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!rid || !RASTERS[rid]) {
      el.innerHTML = `<div class="legend-title"><span>Vector Overlays</span><i class="fas fa-chevron-down legend-mob-chev" aria-hidden="true"></i></div><div class="legend-meta">No raster active</div>
        <div class="legend-rows-wrap">
        <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:transparent;border:2px solid #0F172A;"></span>Buffer Villages (82)</span></div>
        <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:transparent;border:2px dashed #0F766E;"></span>8 km Buffer</span></div>
        <div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:#0284C7;"></span>Water Bodies</span></div>
        </div>`;
      setupMobileLegendToggle(containerId);
      return;
    }
    const r = RASTERS[rid];
    const rows = r.palette.map((hex, i) => `
      <div class="legend-row">
        <span class="legend-swatch-label"><span class="legend-swatch" style="background:${hex};"></span>${escapeHtml(r.labels[i])}</span>
      </div>`).join("");
    el.innerHTML = `
      <div class="legend-title"><span>${escapeHtml(r.title)}</span><i class="fas fa-chevron-down legend-mob-chev" aria-hidden="true"></i></div>
      <div class="legend-meta">${escapeHtml(r.sensor)} · ${r.width}×${r.height} px</div>
      <div class="legend-rows-wrap">${rows}</div>`;
    setupMobileLegendToggle(containerId);
  }

  // ===================================================================
  // CHART.JS DEFAULTS (Editorial Light Cartographic Theme)
  // ===================================================================
  if (window.Chart) {
    Chart.defaults.color = "#475569";
    Chart.defaults.borderColor = "#E2E8F0";
    Chart.defaults.font.family = "'IBM Plex Sans', 'Inter', sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.maintainAspectRatio = false;
  }

  function upsertChart(id, config) {
    const canvas = document.getElementById(id);
    if (!canvas || !window.Chart) return null;
    if (CHARTS[id]) CHARTS[id].destroy();
    CHARTS[id] = new Chart(canvas, config);
    return CHARTS[id];
  }

  // ===================================================================
  // NAVIGATION & GLOBAL CONTROLS
  // ===================================================================
  function switchView(viewId) {
    if (!VIEW_TITLES[viewId]) viewId = "overview";
    state.view = viewId;

    // Clear #daily-heat hash when navigating away so refreshes land on Overview
    if (viewId !== "dailyheat" && window.location.hash === "#daily-heat" && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }

    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewId);
    });
    document.querySelectorAll(".view-panel").forEach((p) => {
      p.classList.toggle("active", p.id === "view-" + viewId);
    });

    const [h, sub] = VIEW_TITLES[viewId];
    document.getElementById("view-heading").textContent = h;
    const subEl = document.getElementById("view-subheading");
    subEl.textContent = sub || "";
    subEl.style.display = sub ? "" : "none";

    closeMobileSidebar();

    if (viewId !== "city3d" && cinemaCtrl && cinemaCtrl.playing && !cinemaCtrl.isRecording) {
      cinemaCtrl.pause();
    }

    if (viewId === "overview") {
      setTimeout(() => { if (ovMap) ovMap.invalidateSize(); }, 80);
    } else if (viewId === "explorer") {
      initExplorerMap();
      setTimeout(() => { if (expMap) { expMap.invalidateSize(); updateSwipeClip(); } }, 100);
    } else if (viewId === "thermal") {
      renderThermalView();
    } else if (viewId === "dailyheat") {
      if (!dailyHeatCtrl && window.SolapurDailyHeat) {
        dailyHeatCtrl = window.SolapurDailyHeat.create({ onToast: showToast });
      }
      if (dailyHeatCtrl) dailyHeatCtrl.init();
    } else if (viewId === "morphology") {
      renderMorphologyView();
    } else if (viewId === "atmosphere") {
      renderAtmosphereView();
    } else if (viewId === "seasonal") {
      renderSeasonalView();
    } else if (viewId === "wards") {
      renderWardsView();
    } else if (viewId === "city3d") {
      initCity3DView();
    } else if (viewId === "methodology") {
      renderMethodologyView();
    } else if (viewId === "recommendations") {
      renderRecommendationsView();
    }
  }

  function invalidateAllMaps() {
    [ovMap, expMap, thermalMap, seasonalMapSum, seasonalMapWin, wardsMap].forEach((m) => {
      if (m) {
        try { m.invalidateSize(); } catch (_err) {}
      }
    });
    if (expMap && state.compareEnabled) {
      try { updateSwipeClip(); } catch (_err) {}
    }
    if (pred2030Ctrl && pred2030Ctrl.map) {
      try { pred2030Ctrl.map.invalidateSize(); } catch (_err) {}
    }
    if (dailyHeatCtrl && dailyHeatCtrl.map) {
      try { dailyHeatCtrl.map.invalidateSize(); } catch (_err) {}
    }
    if (city3dEngine && state.view === "city3d") {
      try { city3dEngine.resize(); } catch (_err) {}
    }
  }

  function openMobileSidebar() {
    document.getElementById("app-sidebar").classList.add("open");
    document.getElementById("sidebar-backdrop").classList.add("open");
    document.body.classList.add("drawer-open");
    setTimeout(invalidateAllMaps, 280);
  }
  function closeMobileSidebar() {
    document.getElementById("app-sidebar").classList.remove("open");
    document.getElementById("sidebar-backdrop").classList.remove("open");
    document.body.classList.remove("drawer-open");
    setTimeout(invalidateAllMaps, 280);
  }

  function setupMobileLegendToggle(legendId) {
    const leg = document.getElementById(legendId);
    if (!leg) return;
    const isSmall = window.matchMedia && window.matchMedia("(max-width: 768px)").matches;
    if (leg.dataset.mobileToggleReady !== "1") {
      leg.dataset.mobileToggleReady = "1";
      if (isSmall) leg.classList.add("mobile-collapsed");
      leg.addEventListener("click", (e) => {
        if (window.innerWidth > 768) return;
        if (e.target.closest(".legend-title") || leg.classList.contains("mobile-collapsed")) {
          leg.classList.toggle("mobile-collapsed");
        }
      });
    }
  }

  function setSeason(season) {
    state.season = season;
    document.querySelectorAll(".season-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.season === season);
    });
    renderOverviewKPIs();
    renderOverviewGauges();
    renderOverviewTopWards();
    refreshOverviewRaster();
    if (initializedViews.has("morphology")) {
      renderMorphKPIs();
      renderMorphRasterCards();
    }
    if (state.view === "explorer" && expMap) {
      const next = new Set();
      let swapped = false;
      state.expActiveRasters.forEach((rid) => {
        const pairKey = Object.keys(SEASON_PAIR_MAP).find((k) => SEASON_PAIR_MAP[k].summer === rid || SEASON_PAIR_MAP[k].winter === rid);
        if (pairKey) {
          const target = SEASON_PAIR_MAP[pairKey][season];
          if (target !== rid) { swapped = true; next.add(target); }
          else next.add(rid);
        } else next.add(rid);
      });
      if (swapped) {
        state.expActiveRasters = next;
        syncExplorerRasterLayers();
        renderExplorerTree();
        renderExplorerMeta();
      }
    }
    showToast(`Switched seasonal focus to ${season === "summer" ? "Summer" : "Winter"} 2025`);
  }

  function jumpToRasterOnMap(rid, wardBbox) {
    switchView("explorer");
    initExplorerMap();
    if (rid && RASTERS[rid]) {
      state.expActiveRasters = new Set([rid]);
      if (state.compareEnabled) {
        state.compareEnabled = false;
        document.getElementById("exp-compare-toggle").checked = false;
        document.getElementById("exp-compare-selects").style.display = "none";
        toggleCompareLayers();
      }
      syncExplorerRasterLayers();
      renderExplorerTree();
      renderExplorerMeta();
    }
    if (wardBbox) {
      setTimeout(() => { expMap.fitBounds(wardBbox, { padding: [45, 45], maxZoom: 15 }); }, 160);
    }
  }

  // ===================================================================
  // VIEW 1: OVERVIEW
  // ===================================================================
  function renderOverviewKPIs() {
    const s = state.season;
    const dayUhi = RASTERS.day_uhi_2025;
    const nightUhi = RASTERS.night_uhi_2025;
    const utfvi = RASTERS["utfvi_" + s + "_2025"];
    const ndvi = RASTERS["ndvi_" + s + "_2025"];
    const no2 = GAS_MAP.no2;
    const co = GAS_MAP.co;

    const cards = [
      {
        icon: "fa-fire", color: "coral", label: "Daytime UHI (High+VH)",
        value: `${fmt(dayUhi.highVeryHighPct, 1)}%`,
        sub: `Landsat 30.7m · ${fmt(dayUhi.pcts[4], 1)}% Very High`,
        badge: ["Hotspot Core", "pill-coral"], jump: "thermal",
      },
      {
        icon: "fa-moon", color: "amber", label: "Nighttime UHI (High+VH)",
        value: `${fmt(nightUhi.highVeryHighPct, 1)}%`,
        sub: `MODIS ~1.03km · Retained night heat`,
        badge: ["+13.7 pp Night", "pill-amber"], jump: "thermal",
      },
      {
        icon: "fa-thermometer-full", color: "orange", label: `UTFVI (${s === "summer" ? "Summer" : "Winter"})`,
        value: `${fmt(utfvi.modToVeryHighPct, 1)}%`,
        sub: `Mod–Very High thermal stress share`,
        badge: [`H+VH ${fmt(utfvi.highVeryHighPct, 1)}%`, "pill-amber"], jump: "morphology",
      },
      {
        icon: "fa-leaf", color: "emerald", label: `NDVI (${s === "summer" ? "Summer" : "Winter"})`,
        value: `${fmt(ndvi.highVeryHighPct, 1)}%`,
        sub: s === "summer" ? "Semi-arid canopy min" : "Post-monsoon peak (+30.4 pp)",
        badge: ["Peri-urban r = -0.79", "pill-teal"], jump: "morphology",
      },
      {
        icon: "fa-cloud", color: "blue", label: "NO₂ & CO (Sentinel-5P)",
        value: `${(no2.mean * 1e6).toFixed(1)} µmol`,
        sub: `CO ${(co.mean).toFixed(4)} mol/m² · May 2025`,
        badge: ["4 Gases Validated", "pill-cyan"], jump: "atmosphere",
      },
      {
        icon: "fa-cubes", color: "cyan", label: "Study Domain & Wards",
        value: "~897.7 km²",
        sub: `26 Prabhags · 8 Zones · 82 Villages`,
        badge: ["Prabhag 26 #1", "pill-coral"], jump: "wards",
      },
    ];

    document.getElementById("overview-kpis").innerHTML = cards.map((c) => `
      <div class="kpi-card" data-jump-view="${c.jump}" title="Click to open detailed analysis">
        <div class="kpi-icon ${c.color}"><i class="fas ${c.icon}"></i></div>
        <div class="kpi-body">
          <div class="kpi-label">${c.label}</div>
          <div class="kpi-value">${c.value}</div>
          <div class="kpi-sub">${c.sub}</div>
        </div>
      </div>`).join("");
  }

  function renderOverviewDiurnalCard() {
    const dayH = RASTERS.day_uhi_2025.highVeryHighPct;
    const nightH = RASTERS.night_uhi_2025.highVeryHighPct;
    document.getElementById("ov-diurnal-card").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span style="font-size:11.5px;color:var(--text-secondary);">Day (Landsat 30.7 m) → Night (MODIS 1.03 km)</span>
        <span class="mono" style="font-size:11.5px;color:#B91C1C;font-weight:700;">+${(nightH - dayH).toFixed(1)} pp High+VH</span>
      </div>
      <div class="diurnal-bar-row">
        <div class="diurnal-chip">
          <div class="diurnal-chip-lbl">Daytime High+VH</div>
          <div class="diurnal-chip-val" style="color:var(--orange);">${dayH.toFixed(1)}%</div>
          <div style="font-size:10px;color:var(--text-muted);">${RASTERS.day_uhi_2025.pcts[4].toFixed(1)}% Very High core</div>
        </div>
        <div class="diurnal-chip">
          <div class="diurnal-chip-lbl">Nighttime High+VH</div>
          <div class="diurnal-chip-val" style="color:var(--cyan);">${nightH.toFixed(1)}%</div>
          <div style="font-size:10px;color:var(--text-muted);">69.7% High across ~1km cells</div>
        </div>
      </div>
      <div style="margin-top:8px;font-size:11px;color:var(--text-muted);">
        Note: Satellite thermal anomalies measure land surface temperature, not ground station air temperature.
      </div>`;
  }

  function renderOverviewGauges() {
    const s = state.season;
    const seasonLbl = s === "summer" ? "Summer 2025" : "Winter 2025";
    document.getElementById("ov-env-sub").textContent = `Biophysical High+VH share · ${seasonLbl}`;
    document.getElementById("ov-season-pill").textContent = seasonLbl;

    const specs = [
      { id: "ndvi_" + s + "_2025", title: "NDVI Veg", color: "#047857" },
      { id: "ndbi_" + s + "_2025", title: "NDBI Built", color: "#B91C1C" },
      { id: "ndwi_" + s + "_2025", title: "NDWI Water", color: "#0369A1" },
      { id: "savi_" + s + "_2025", title: "SAVI Soil", color: "#0F766E" },
      { id: "albedo_" + s + "_2025", title: "Albedo", color: "#B45309" },
      { id: "emissivity_" + s + "_2025", title: "Emissivity", color: "#475569" },
    ];

    const circ = 2 * Math.PI * 26;
    document.getElementById("ov-gauges").innerHTML = specs.map((sp) => {
      const r = RASTERS[sp.id];
      const val = r.highVeryHighPct;
      const offset = circ * (1 - Math.min(100, val) / 100);
      return `
        <div class="gauge-item" style="cursor:pointer;" data-open-raster="${sp.id}" title="Click to inspect on Map Explorer">
          <div class="gauge-ring-wrap">
            <svg viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="#E2E8F0" stroke-width="5.5"/>
              <circle cx="32" cy="32" r="26" fill="none" stroke="${sp.color}" stroke-width="5.5"
                stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
            </svg>
            <div class="gauge-pct">${val.toFixed(1)}%</div>
          </div>
          <div class="gauge-name">${sp.title}</div>
          <div class="gauge-sub">${r.pcts[2].toFixed(0)}% Moderate</div>
        </div>`;
    }).join("");

    document.getElementById("ov-gauges").querySelectorAll("[data-open-raster]").forEach((el) => {
      el.addEventListener("click", () => jumpToRasterOnMap(el.dataset.openRaster));
    });

    const u = RASTERS["utfvi_" + s + "_2025"];
    document.getElementById("ov-env-footer").innerHTML = `
      <span>UTFVI Mod–VH Stress: <strong class="mono" style="color:var(--amber);">${u.modToVeryHighPct.toFixed(1)}%</strong></span>
      <span>High+VH: <strong class="mono" style="color:var(--cyan);">${u.highVeryHighPct.toFixed(1)}%</strong></span>`;
  }

  function renderOverviewUhiBars() {
    const items = [
      { name: "≥ +2 °C Domain", val: UHI_HIST.gte2Pct, pctStr: "33.7%", color: "#C2410C" },
      { name: "≥ +5 °C Core", val: UHI_HIST.gte5Pct * 4, pctStr: "6.0%", color: "#991B1B" },
      { name: "Day UHI H+VH", val: RASTERS.day_uhi_2025.highVeryHighPct, pctStr: "60.4%", color: "#D97706" },
      { name: "Night UHI H+VH", val: RASTERS.night_uhi_2025.highVeryHighPct, pctStr: "74.1%", color: "#0F766E" },
    ];
    document.getElementById("ov-uhi-bars").innerHTML = items.map((it) => `
      <div class="bar-row">
        <span class="bar-label">${it.name}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, it.val)}%;background:${it.color};"></div></div>
        <span class="bar-val">${it.pctStr}</span>
      </div>`).join("");
  }

  function renderOverviewTopWards() {
    const top5 = WARDS.slice(0, 5);
    document.getElementById("ov-top-wards").innerHTML = top5.map((w) => {
      const col = w.thermalStressScore >= 64 ? "#991B1B" : w.thermalStressScore >= 62 ? "#C2410C" : "#B45309";
      return `
        <div class="bar-row" style="cursor:pointer;" data-ward-jump="${w.prabhagNo}" title="Zoom to Prabhag ${w.prabhagNo}">
          <span class="bar-label">${w.label}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${w.thermalStressScore}%;background:${col};"></div></div>
          <span class="bar-val">${w.thermalStressScore}</span>
        </div>`;
    }).join("");

    document.getElementById("ov-top-wards").querySelectorAll("[data-ward-jump]").forEach((el) => {
      el.addEventListener("click", () => {
        const w = WARD_MAP[el.dataset.wardJump];
        if (w) jumpToRasterOnMap("day_uhi_2025", w.bbox);
      });
    });
  }

  function renderOverviewLanduseAndFindings() {
    const luTop = VEC.landuseBreakdown.slice(0, 5);
    const otherKm2 = VEC.landuseAreaKm2 - luTop.reduce((a, b) => a + b.areaKm2, 0);
    const labels = [...luTop.map((x) => x.fclass), "green / other"];
    const values = [...luTop.map((x) => +x.areaKm2.toFixed(2)), +otherKm2.toFixed(2)];
    upsertChart("chart-ov-landuse", {
      type: "doughnut",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: ["#D97706", "#B91C1C", "#64748B", "#475569", "#0369A1", "#047857"],
          borderColor: "#FFFFFF",
          borderWidth: 2,
        }],
      },
      options: {
        cutout: "62%",
        plugins: {
          legend: { position: "right", labels: { boxWidth: 10, padding: 8, font: { size: 10 } } },
        },
      },
    });

    const alerts = [
      { cls: "", title: "Prabhag 26 Thermal Peak (Score 67.4)", body: "84.0% Day UHI High+VH & 100% Night UHI High; top priority for cool roofs & tree avenues." },
      { cls: "warn", title: "Winter Vegetation Surge (+30.4 pp)", body: "NDVI High+VH jumps from 15.3% in Summer to 45.7% in Winter; peri-urban r = −0.79 cooling." },
      { cls: "info", title: "Green Deficit Inside Built Core", body: "Only 0.50 km² mapped parks & forest vs 56.40 km² residential/industrial area in OSM landuse_23." },
      { cls: "info", title: "Atmospheric Baseline Verified", body: "May 2025 Sentinel-5P shows uniform CO/O₃, NO₂ 76.8 µmol/m², and localized SO₂ noise." },
    ];
    document.getElementById("ov-alerts").innerHTML = alerts.map((a) => `
      <div class="alert-item ${a.cls}">
        <strong>${a.title}</strong>
        <span>${a.body}</span>
      </div>`).join("");
  }

  function initOverviewMap() {
    ovMap = L.map("overview-map", {
      center: CENTER,
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
      zoomControl: true,
    });
    ovMap.createPane("ov_basemap").style.zIndex = 200;
    ovMap.createPane("ov_raster").style.zIndex = 410;

    ovBaseLayers = createBasemaps("ov_basemap");
    ovBaseLayers[state.ovBasemap].addTo(ovMap);

    L.control.scale({ imperial: false, maxWidth: 140 }).addTo(ovMap);
    attachCoordTracker(ovMap, "ov-coords-readout");

    ovVectorLayers = createVectorSet(ovMap, "ov");
    state.ovQuickLayers.forEach((k) => {
      if (ovVectorLayers[k]) ovVectorLayers[k].addTo(ovMap);
    });

    refreshOverviewRaster();

    const fit = () => ovMap.fitBounds(BOUNDS, { padding: [14, 14] });
    document.getElementById("ov-fit-solapur").addEventListener("click", fit);
    document.querySelectorAll("[data-ov-raster]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-ov-raster]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.ovRasterKey = btn.dataset.ovRaster;
        refreshOverviewRaster();
      });
    });
    document.querySelectorAll("[data-ov-base]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-ov-base]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (ovBaseLayers[state.ovBasemap]) ovMap.removeLayer(ovBaseLayers[state.ovBasemap]);
        state.ovBasemap = btn.dataset.ovBase;
        ovBaseLayers[state.ovBasemap].addTo(ovMap);
      });
    });
    document.getElementById("ov-opacity-slider").addEventListener("input", (e) => {
      state.ovOpacity = Number(e.target.value) / 100;
      document.getElementById("ov-opacity-val").textContent = `${e.target.value}%`;
      if (ovRasterLayer) ovRasterLayer.setOpacity(state.ovOpacity);
    });
    document.querySelectorAll("[data-quick-layer]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const key = chk.dataset.quickLayer;
        if (chk.checked) {
          state.ovQuickLayers.add(key);
          if (ovVectorLayers[key]) ovVectorLayers[key].addTo(ovMap);
        } else {
          state.ovQuickLayers.delete(key);
          if (ovVectorLayers[key]) ovMap.removeLayer(ovVectorLayers[key]);
        }
      });
    });
  }

  function refreshOverviewRaster() {
    if (!ovMap) return;
    const rid = resolveRasterId(state.ovRasterKey);
    if (ovRasterLayer) { ovMap.removeLayer(ovRasterLayer); ovRasterLayer = null; }
    if (RASTERS[rid]) {
      ovRasterLayer = buildRasterOverlay(rid, "ov_raster", state.ovOpacity);
      ovRasterLayer.addTo(ovMap);
      renderLegendBox("overview-legend", rid);
    }
  }

  // ===================================================================
  // VIEW 2: INTERACTIVE MAP EXPLORER
  // ===================================================================
  const LAYER_GROUPS = [
    {
      name: "Thermal & Energy Balance (2025)",
      type: "raster",
      items: ["day_uhi_2025", "night_uhi_2025", "utfvi_summer_2025", "utfvi_winter_2025", "albedo_summer_2025", "albedo_winter_2025", "emissivity_summer_2025", "emissivity_winter_2025"],
    },
    {
      name: "Vegetation, Built-Up & Water (30.7 m)",
      type: "raster",
      items: ["ndvi_summer_2025", "ndvi_winter_2025", "ndbi_summer_2025", "ndbi_winter_2025", "ndwi_summer_2025", "ndwi_winter_2025", "savi_summer_2025", "savi_winter_2025"],
    },
    {
      name: "Atmospheric Quality (Sentinel-5P May 2025)",
      type: "raster",
      items: ["co_may_2025", "no2_may_2025", "so2_may_2025", "o3_may_2025"],
    },
    {
      name: "Municipal & Infrastructure Vectors (8 Layers)",
      type: "vector",
      items: [
        { id: "wards", title: "Solapur Municipal Wards", meta: "26 Prabhags · Click for zonal stats" },
        { id: "buffer", title: "8 km Study Area Buffer", meta: "848.76 km² geodesic perimeter" },
        { id: "villages", title: "Peri-Urban Villages", meta: "82 villages · Click for metrics" },
        { id: "water_poly", title: "Lakes & Reservoirs", meta: "29 polygons (Ekruk, Hotgi, Kamar)" },
        { id: "water_line", title: "Streams & Sina River", meta: "142.5 km drainage network" },
        { id: "landuse", title: "Urban Land Use (OSM)", meta: "230 polygons (residential, indus., green)" },
        { id: "railway", title: "Railway Network", meta: "156.2 km rail corridors" },
        { id: "road", title: "Road Network", meta: "2,456 km street network" },
      ],
    },
    {
      name: "Basemap Selection (5 Styles)",
      type: "basemap",
      items: [
        { id: "light", title: "Light Gray Canvas", meta: "Esri crisp academic cartographic base" },
        { id: "dark", title: "Dark GIS Canvas", meta: "Esri inverted dark cartographic base" },
        { id: "satellite", title: "Esri Satellite Imagery", meta: "High-resolution aerial imagery" },
        { id: "street", title: "OpenStreetMap Street", meta: "Detailed labels, POIs & roads" },
        { id: "terrain", title: "Esri Terrain Topo", meta: "Topographic relief & contours" },
      ],
    },
  ];

  function initExplorerMap() {
    if (expMap) return;
    expMap = L.map("explorer-map", {
      center: CENTER,
      zoom: 11,
      minZoom: 9,
      maxZoom: 19,
      zoomControl: true,
    });
    expMap.createPane("exp_basemap").style.zIndex = 200;
    expMap.createPane("exp_raster").style.zIndex = 410;
    expMap.createPane("exp_cmp_left").style.zIndex = 415;
    expMap.createPane("exp_cmp_right").style.zIndex = 416;

    expBaseLayers = createBasemaps("exp_basemap");
    expBaseLayers[state.expBasemap].addTo(expMap);

    L.control.scale({ imperial: false, maxWidth: 160 }).addTo(expMap);
    attachCoordTracker(expMap, "exp-coords-readout");

    if (window.L && L.Hash) {
      expHash = new L.Hash(expMap);
    }

    expVectorLayers = createVectorSet(expMap, "exp");
    state.expActiveVectors.forEach((k) => {
      if (expVectorLayers[k]) expVectorLayers[k].addTo(expMap);
    });

    // Populate Compare dropdowns
    const optsHtml = RASTER_ORDER.map((id) => `<option value="${id}">${RASTERS[id].title}</option>`).join("");
    document.getElementById("exp-compare-left").innerHTML = optsHtml;
    document.getElementById("exp-compare-right").innerHTML = optsHtml;
    document.getElementById("exp-compare-left").value = state.compareLeftId;
    document.getElementById("exp-compare-right").value = state.compareRightId;

    // Metadata drawer starts closed until clicked
    const metaCard = document.getElementById("exp-meta-card");
    metaCard.style.display = "none";

    renderExplorerTree();
    syncExplorerRasterLayers();
    renderExplorerMeta();
    setupSwipeEvents();
    expMap.on("move zoom resize", updateSwipeClip);

    document.getElementById("exp-layer-search").addEventListener("input", renderExplorerTree);
    document.getElementById("exp-clear-rasters").addEventListener("click", () => {
      state.expActiveRasters.clear();
      syncExplorerRasterLayers();
      renderExplorerTree();
      renderExplorerMeta();
    });
    document.getElementById("exp-global-opacity").addEventListener("input", (e) => {
      state.expOpacity = Number(e.target.value) / 100;
      document.getElementById("exp-global-opacity-val").textContent = `${e.target.value}%`;
      Object.values(expRasterLayers).forEach((lyr) => lyr.setOpacity(state.expOpacity));
      if (expCompareLeftLayer) expCompareLeftLayer.setOpacity(state.expOpacity);
      if (expCompareRightLayer) expCompareRightLayer.setOpacity(state.expOpacity);
    });
    document.getElementById("exp-fit-btn").addEventListener("click", () => {
      expMap.fitBounds(BOUNDS, { padding: [20, 20] });
    });
    document.getElementById("exp-meta-toggle").addEventListener("click", () => {
      state.expMetaOpen = !state.expMetaOpen;
      metaCard.style.display = state.expMetaOpen ? "block" : "none";
      renderExplorerMeta();
    });
    document.getElementById("exp-compare-toggle").addEventListener("change", (e) => {
      state.compareEnabled = e.target.checked;
      document.getElementById("exp-compare-selects").style.display = state.compareEnabled ? "inline-flex" : "none";
      document.getElementById("swipe-divider").classList.toggle("active", state.compareEnabled);
      toggleCompareLayers();
    });
    document.getElementById("exp-compare-left").addEventListener("change", (e) => {
      state.compareLeftId = e.target.value;
      toggleCompareLayers();
    });
    document.getElementById("exp-compare-right").addEventListener("change", (e) => {
      state.compareRightId = e.target.value;
      toggleCompareLayers();
    });
    document.getElementById("explorer-drawer-toggle").addEventListener("click", () => {
      document.getElementById("explorer-sidebar").classList.toggle("open");
      setTimeout(() => { if (expMap) { expMap.invalidateSize(); updateSwipeClip(); } }, 280);
    });
    const expMapEl = document.getElementById("explorer-map");
    if (expMapEl) {
      expMapEl.addEventListener("pointerdown", () => {
        if (window.innerWidth <= 860) {
          document.getElementById("explorer-sidebar").classList.remove("open");
        }
      });
    }
  }

  function renderExplorerMeta() {
    const card = document.getElementById("exp-meta-card");
    if (!card) return;
    const activeIds = Array.from(state.expActiveRasters);
    const primary = activeIds[activeIds.length - 1];
    if (!primary || !RASTERS[primary]) {
      card.innerHTML = `
        <h4><span>Vector Mode</span><button id="exp-meta-close" class="link-btn" type="button"><i class="fas fa-times"></i></button></h4>
        <p style="margin:0;">Select any raster layer from the GIS catalog to inspect sensor platform, spatial resolution, dimensions, and class breakdown.</p>`;
    } else {
      const r = RASTERS[primary];
      card.innerHTML = `
        <h4><span>${escapeHtml(r.title)}</span><button id="exp-meta-close" class="link-btn" type="button"><i class="fas fa-times"></i></button></h4>
        <p style="margin:0;">${escapeHtml(RASTER_NOTES[primary] || "2025 Solapur domain composite.")}</p>
        <div class="exp-meta-grid">
          <div class="exp-meta-kv"><span>Sensor / Resolution</span><strong>${escapeHtml(r.sensor)} · ${r.resM} m</strong></div>
          <div class="exp-meta-kv"><span>Raster Grid Size</span><strong>${r.width} × ${r.height} px</strong></div>
          <div class="exp-meta-kv"><span>High + Very High</span><strong>${fmt(r.highVeryHighPct, 1)}%</strong></div>
          <div class="exp-meta-kv"><span>Season / Period</span><strong>${escapeHtml(r.season)}</strong></div>
        </div>`;
    }
    const closeBtn = document.getElementById("exp-meta-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        state.expMetaOpen = false;
        card.style.display = "none";
      });
    }
  }

  function renderExplorerTree() {
    const host = document.getElementById("explorer-layer-tree");
    const q = normalizeSearch(document.getElementById("exp-layer-search").value.trim());

    host.innerHTML = LAYER_GROUPS.map((grp, gi) => {
      const filtered = grp.items.filter((it) => {
        if (!q) return true;
        if (grp.type === "raster") {
          const r = RASTERS[it];
          return normalizeSearch(`${it} ${r.title} ${r.sensor} ${r.season}`).includes(q);
        }
        return normalizeSearch(`${it.id} ${it.title} ${it.meta}`).includes(q);
      });
      if (!filtered.length) return "";

      const rowsHtml = filtered.map((it) => {
        if (grp.type === "raster") {
          const r = RASTERS[it];
          const checked = state.expActiveRasters.has(it) ? "checked" : "";
          return `
            <label class="layer-row">
              <div class="layer-meta">
                <div class="layer-name">${escapeHtml(r.title)}</div>
                <div class="layer-sub">${escapeHtml(r.sensor)} · H+VH ${fmt(r.highVeryHighPct, 1)}%</div>
              </div>
              <label class="switch">
                <input type="checkbox" data-exp-raster="${it}" ${checked}>
                <span class="switch-slider"></span>
              </label>
            </label>`;
        } else if (grp.type === "vector") {
          const checked = state.expActiveVectors.has(it.id) ? "checked" : "";
          return `
            <label class="layer-row">
              <div class="layer-meta">
                <div class="layer-name">${escapeHtml(it.title)}</div>
                <div class="layer-sub">${escapeHtml(it.meta)}</div>
              </div>
              <label class="switch">
                <input type="checkbox" data-exp-vector="${it.id}" ${checked}>
                <span class="switch-slider"></span>
              </label>
            </label>`;
        } else {
          const checked = state.expBasemap === it.id ? "checked" : "";
          return `
            <label class="layer-row">
              <div class="layer-meta">
                <div class="layer-name">${escapeHtml(it.title)}</div>
                <div class="layer-sub">${escapeHtml(it.meta)}</div>
              </div>
              <label class="switch">
                <input type="radio" name="exp_basemap" data-exp-base="${it.id}" ${checked}>
                <span class="switch-slider"></span>
              </label>
            </label>`;
        }
      }).join("");

      return `
        <div class="tree-group" data-group-idx="${gi}">
          <div class="tree-head">
            <span>${grp.name}</span>
            <i class="fas fa-chevron-down" style="font-size:10px;"></i>
          </div>
          <div class="tree-body">${rowsHtml}</div>
        </div>`;
    }).join("");

    host.querySelectorAll(".tree-head").forEach((h) => {
      h.addEventListener("click", () => h.parentElement.classList.toggle("collapsed"));
    });

    host.querySelectorAll("[data-exp-raster]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const id = inp.dataset.expRaster;
        if (inp.checked) state.expActiveRasters.add(id);
        else state.expActiveRasters.delete(id);
        syncExplorerRasterLayers();
        renderExplorerMeta();
      });
    });

    host.querySelectorAll("[data-exp-vector]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const id = inp.dataset.expVector;
        if (inp.checked) {
          state.expActiveVectors.add(id);
          if (expVectorLayers[id]) expVectorLayers[id].addTo(expMap);
        } else {
          state.expActiveVectors.delete(id);
          if (expVectorLayers[id]) expMap.removeLayer(expVectorLayers[id]);
        }
      });
    });

    host.querySelectorAll("[data-exp-base]").forEach((inp) => {
      inp.addEventListener("change", () => {
        if (!inp.checked) return;
        if (expBaseLayers[state.expBasemap]) expMap.removeLayer(expBaseLayers[state.expBasemap]);
        state.expBasemap = inp.dataset.expBase;
        expBaseLayers[state.expBasemap].addTo(expMap);
      });
    });
  }

  function syncExplorerRasterLayers() {
    if (!expMap) return;
    Object.keys(expRasterLayers).forEach((id) => {
      if (!state.expActiveRasters.has(id) || state.compareEnabled) {
        expMap.removeLayer(expRasterLayers[id]);
        delete expRasterLayers[id];
      }
    });
    if (!state.compareEnabled) {
      state.expActiveRasters.forEach((id) => {
        if (!expRasterLayers[id] && RASTERS[id]) {
          expRasterLayers[id] = buildRasterOverlay(id, "exp_raster", state.expOpacity).addTo(expMap);
        }
      });
    }
    const activeIds = Array.from(state.expActiveRasters);
    const legendId = state.compareEnabled ? state.compareLeftId : activeIds[activeIds.length - 1];
    renderLegendBox("explorer-legend", legendId);
  }

  function toggleCompareLayers() {
    if (expCompareLeftLayer) { expMap.removeLayer(expCompareLeftLayer); expCompareLeftLayer = null; }
    if (expCompareRightLayer) { expMap.removeLayer(expCompareRightLayer); expCompareRightLayer = null; }

    if (state.compareEnabled) {
      syncExplorerRasterLayers();
      expCompareLeftLayer = buildRasterOverlay(state.compareLeftId, "exp_cmp_left", state.expOpacity).addTo(expMap);
      expCompareRightLayer = buildRasterOverlay(state.compareRightId, "exp_cmp_right", state.expOpacity).addTo(expMap);
      updateSwipeClip();
      renderLegendBox("explorer-legend", state.compareLeftId);
      showToast(`Swipe Compare: ${RASTERS[state.compareLeftId].title} (Left) vs ${RASTERS[state.compareRightId].title} (Right)`);
    } else {
      expMap.getPane("exp_cmp_left").style.clip = "";
      expMap.getPane("exp_cmp_right").style.clip = "";
      syncExplorerRasterLayers();
    }
  }

  function updateSwipeClip() {
    if (!expMap || !state.compareEnabled) return;
    const size = expMap.getSize();
    const nw = expMap.containerPointToLayerPoint([0, 0]);
    const se = expMap.containerPointToLayerPoint(size);
    const splitX = nw.x + (size.x * state.swipePct) / 100;
    expMap.getPane("exp_cmp_left").style.clip = `rect(${nw.y}px, ${splitX}px, ${se.y}px, ${nw.x}px)`;
    expMap.getPane("exp_cmp_right").style.clip = `rect(${nw.y}px, ${se.x}px, ${se.y}px, ${splitX}px)`;
  }

  function setupSwipeEvents() {
    const divider = document.getElementById("swipe-divider");
    const mapWrap = divider.parentElement;
    let dragging = false;
    const setPct = (clientX) => {
      const rect = mapWrap.getBoundingClientRect();
      state.swipePct = Math.max(5, Math.min(95, ((clientX - rect.left) / rect.width) * 100));
      divider.style.left = `${state.swipePct}%`;
      updateSwipeClip();
    };
    divider.addEventListener("pointerdown", (e) => { dragging = true; divider.setPointerCapture(e.pointerId); });
    window.addEventListener("pointermove", (e) => { if (dragging) setPct(e.clientX); });
    window.addEventListener("pointerup", () => { dragging = false; });
    divider.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { state.swipePct = Math.max(5, state.swipePct - 3); divider.style.left = `${state.swipePct}%`; updateSwipeClip(); }
      if (e.key === "ArrowRight") { state.swipePct = Math.min(95, state.swipePct + 3); divider.style.left = `${state.swipePct}%`; updateSwipeClip(); }
    });
  }

  // Inline EPSG:3857 Web Mercator SVG boundary overlay for raster preview cards
  const MINI_SVG_CACHE = {};
  const R_MERC = 6378137;
  const toMercX = (lon) => (lon * Math.PI / 180) * R_MERC;
  const toMercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * R_MERC;

  function geojsonToSvgPath(gj, minX, maxX, minY, maxY, w, h) {
    if (!gj || !gj.features) return "";
    const dx = maxX - minX || 1;
    const dy = maxY - minY || 1;
    const parts = [];
    const pushRing = (ring) => {
      if (!ring || ring.length < 2) return;
      for (let i = 0; i < ring.length; i++) {
        const pt = ring[i];
        const px = (((toMercX(pt[0]) - minX) / dx) * w).toFixed(1);
        const py = (((maxY - toMercY(pt[1])) / dy) * h).toFixed(1);
        parts.push((i === 0 ? "M" : "L") + px + "," + py);
      }
      parts.push("Z");
    };
    gj.features.forEach((f) => {
      const g = f && f.geometry;
      if (!g || !g.coordinates) return;
      if (g.type === "Polygon") {
        g.coordinates.forEach(pushRing);
      } else if (g.type === "MultiPolygon") {
        g.coordinates.forEach((poly) => poly.forEach(pushRing));
      }
    });
    return parts.join("");
  }

  function buildMiniBoundaryOverlaySvg(r) {
    if (!r || !r.bounds) return "";
    const b = r.bounds;
    const cacheKey = `${b[0][0]},${b[0][1]},${b[1][0]},${b[1][1]}`;
    if (MINI_SVG_CACHE[cacheKey] !== undefined) return MINI_SVG_CACHE[cacheKey];

    const W = 1000;
    const H = r.width && r.height ? Math.round((r.height / r.width) * 1000) : 1000;
    const minX = toMercX(b[0][1]);
    const maxX = toMercX(b[1][1]);
    const minY = toMercY(b[0][0]);
    const maxY = toMercY(b[1][0]);

    const villagePath = geojsonToSvgPath(window.json_villagessolapur_villages_28, minX, maxX, minY, maxY, W, H);
    const bufferPath = geojsonToSvgPath(window.json_buffer8output_2__export_output_2_29, minX, maxX, minY, maxY, W, H);

    const svg = `<svg class="mini-raster-overlay" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
      (villagePath ? `<path d="${villagePath}" fill="none" stroke="#0F172A" stroke-width="0.65" stroke-opacity="0.72" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : "") +
      (bufferPath ? `<path d="${bufferPath}" fill="none" stroke="#0F766E" stroke-width="1.25" stroke-dasharray="3,2" stroke-opacity="0.95" vector-effect="non-scaling-stroke"/>` : "") +
      `</svg>`;
    MINI_SVG_CACHE[cacheKey] = svg;
    return svg;
  }

  function renderMiniRasterGrid(containerId, ids) {
    const host = document.getElementById(containerId);
    if (!host) return;
    const showOverlay = containerId === "thermal-raster-cards" || containerId === "morph-raster-cards";
    host.innerHTML = ids.map((id) => {
      const r = RASTERS[id];
      if (!r) return "";
      const aspect = r.width && r.height ? `${r.width} / ${r.height}` : "1 / 1";
      const pixCls = r.pixelated ? "raster-pixelated" : "";
      const overlaySvg = showOverlay ? buildMiniBoundaryOverlaySvg(r) : "";
      return `
        <div class="mini-raster-card">
          <div class="mini-raster-img">
            <div class="mini-raster-frame" style="aspect-ratio:${aspect};">
              <img class="${pixCls}" src="data/${r.file}" alt="${escapeHtml(r.title)}">
              ${overlaySvg}
            </div>
          </div>
          <div class="mini-raster-body">
            <div class="mini-raster-title">${escapeHtml(r.title)}</div>
            <div class="mini-raster-meta">${escapeHtml(r.sensor)} · ${r.resM} m</div>
            <div class="mini-raster-bar">${r.palette.map((c, idx) => `<span style="width:${r.pcts[idx]}%;background:${c};" title="${r.labels[idx]}: ${r.pcts[idx].toFixed(1)}%"></span>`).join("")}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10.5px;">
              <span class="mono" style="color:var(--cyan);">High+VH ${r.highVeryHighPct.toFixed(1)}%</span>
              <button class="link-btn" data-jump-raster="${id}" type="button">Inspect →</button>
            </div>
          </div>
        </div>`;
    }).join("");

    host.querySelectorAll("[data-jump-raster]").forEach((btn) => {
      btn.addEventListener("click", () => jumpToRasterOnMap(btn.dataset.jumpRaster));
    });
  }

  // ===================================================================
  // VIEW 3: THERMAL ENVIRONMENT & UHI
  // ===================================================================
  function renderThermalView() {
    if (!initializedViews.has("thermal")) {
      initializedViews.add("thermal");

      const dayR = RASTERS.day_uhi_2025;
      const nightR = RASTERS.night_uhi_2025;
      const topWard = WARDS[0];

      document.getElementById("thermal-kpis").innerHTML = [
        { l: "Daytime UHI High+VH", v: `${dayR.highVeryHighPct.toFixed(1)}%`, u: `Landsat 30.7m surface anomaly · ${dayR.pcts[4].toFixed(1)}% VH`, c: "#C2410C" },
        { l: "Nighttime UHI High+VH", v: `${nightR.highVeryHighPct.toFixed(1)}%`, u: `MODIS ~1.03km nocturnal skin temp`, c: "#0F766E" },
        { l: "Domain Anomaly ≥ +2 °C", v: `${UHI_HIST.gte2Pct}%`, u: `Mean ${UHI_HIST.mean} °C · P95 +${UHI_HIST.p95} °C`, c: "#B91C1C" },
        { l: "Peak Hotspot Ward (#1)", v: topWard.label, u: `Stress ${topWard.thermalStressScore}/100 · Day H+VH ${topWard.metrics.day_uhi_2025.hvh}%`, c: "#991B1B" },
      ].map((k) => `<div class="card"><div class="kpi-label">${k.l}</div><div class="stat-card-value" style="color:${k.c};">${k.v}</div><div class="stat-card-unit">${k.u}</div></div>`).join("");

      upsertChart("chart-uhi-day-night", {
        type: "bar",
        data: {
          labels: dayR.labels,
          datasets: [
            { label: "Daytime UHI (Landsat 30.7m)", data: dayR.pcts, backgroundColor: "#C2410C", borderRadius: 4 },
            { label: "Nighttime UHI (MODIS 1.03km)", data: nightR.pcts, backgroundColor: "#0F766E", borderRadius: 4 },
          ],
        },
        options: { scales: { y: { beginAtZero: true, title: { display: true, text: "Pixel Share (%)" } } } },
      });

      upsertChart("chart-uhi-histogram", {
        type: "bar",
        data: {
          labels: UHI_HIST.bins.map((b) => `${b}°`),
          datasets: [{
            label: "Domain Pixel %",
            data: UHI_HIST.values,
            backgroundColor: UHI_HIST.bins.map((b) => b < -2 ? "#0369A1" : b < 0 ? "#0F766E" : b < 2 ? "#D97706" : b < 5 ? "#C2410C" : "#991B1B"),
            borderRadius: 2,
          }],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, title: { display: true, text: "% of ~995k pixels" } } },
        },
      });

      upsertChart("chart-utfvi-compare", {
        type: "bar",
        data: {
          labels: RASTERS.utfvi_summer_2025.labels,
          datasets: [
            { label: "Summer 2025", data: RASTERS.utfvi_summer_2025.pcts, backgroundColor: "#B91C1C", borderRadius: 4 },
            { label: "Winter 2025", data: RASTERS.utfvi_winter_2025.pcts, backgroundColor: "#0F766E", borderRadius: 4 },
          ],
        },
        options: { scales: { y: { beginAtZero: true, title: { display: true, text: "Share (%)" } } } },
      });

      document.getElementById("table-uhi-anom").innerHTML = `
        <thead><tr><th>Thermal Anomaly Class</th><th>Relative Threshold</th><th class="num">Domain Share</th><th>Physical Interpretation</th></tr></thead>
        <tbody>
          <tr><td><span class="pill pill-cyan">Cool</span></td><td class="mono">&lt; −2 °C</td><td class="num"><strong>${UHI_HIST.classes[0].pct}%</strong></td><td>Reservoirs, Ekruk Tank, Sina riparian belt &amp; irrigated peri-urban fields</td></tr>
          <tr><td><span class="pill pill-teal">Neutral</span></td><td class="mono">−2 to 0 °C</td><td class="num"><strong>${UHI_HIST.classes[1].pct}%</strong></td><td>Balanced semi-arid agricultural soils &amp; moderately vegetated zones</td></tr>
          <tr><td><span class="pill pill-amber">Warm</span></td><td class="mono">0 to +2 °C</td><td class="num"><strong>${UHI_HIST.classes[2].pct}%</strong></td><td>Low-density peri-urban transition &amp; open scrub surfaces</td></tr>
          <tr><td><span class="pill pill-coral">Hot</span></td><td class="mono">+2 to +5 °C</td><td class="num"><strong>${UHI_HIST.classes[3].pct}%</strong></td><td>Dense urban residential cores, paved arterials &amp; industrial districts</td></tr>
          <tr><td><span class="pill pill-coral">Very Hot</span></td><td class="mono">≥ +5 °C</td><td class="num"><strong>${UHI_HIST.classes[4].pct}%</strong></td><td>Acute daytime surface heat hotspots (up to +9.6 °C anomaly peak)</td></tr>
        </tbody>`;

      upsertChart("chart-albedo-compare", {
        type: "bar",
        data: {
          labels: RASTERS.albedo_summer_2025.labels,
          datasets: [
            { label: "Albedo Summer", data: RASTERS.albedo_summer_2025.pcts, backgroundColor: "rgba(245, 166, 35, 0.85)", borderRadius: 5 },
            { label: "Albedo Winter", data: RASTERS.albedo_winter_2025.pcts, backgroundColor: "rgba(56, 189, 248, 0.78)", borderRadius: 5 },
          ],
        },
        options: { scales: { y: { beginAtZero: true } } },
      });

      upsertChart("chart-emissivity-compare", {
        type: "bar",
        data: {
          labels: RASTERS.emissivity_summer_2025.labels,
          datasets: [
            { label: "Emissivity Summer", data: RASTERS.emissivity_summer_2025.pcts, backgroundColor: "rgba(167, 139, 250, 0.85)", borderRadius: 5 },
            { label: "Emissivity Winter", data: RASTERS.emissivity_winter_2025.pcts, backgroundColor: "rgba(0, 212, 182, 0.8)", borderRadius: 5 },
          ],
        },
        options: { scales: { y: { beginAtZero: true } } },
      });

      // Init Thermal Hotspot Leaflet Map & Panels
      initThermalHotspotMap();

      renderMiniRasterGrid("thermal-raster-cards", [
        "day_uhi_2025", "night_uhi_2025",
        "utfvi_summer_2025", "utfvi_winter_2025",
        "albedo_summer_2025", "albedo_winter_2025",
        "emissivity_summer_2025", "emissivity_winter_2025",
      ]);
    } else if (thermalMap) {
      setTimeout(() => thermalMap.invalidateSize(), 80);
    }
  }

  function initThermalHotspotMap() {
    thermalMap = L.map("thermal-hotspot-map", { center: CENTER, zoom: 11, minZoom: 9, maxZoom: 18 });
    thermalMap.createPane("th_base").style.zIndex = 200;
    thermalMap.createPane("th_raster").style.zIndex = 410;
    thermalMap.createPane("th_vec").style.zIndex = 445;

    thermalBaseLayers = createBasemaps("th_base");
    thermalBaseLayers.light.addTo(thermalMap);
    L.geoJSON(window.json_villagessolapur_villages_28, {
      pane: "th_vec",
      style: () => ({ color: "#0F172A", weight: 1.25, opacity: 0.88, fillColor: "#0F766E", fillOpacity: 0.02 }),
      onEachFeature: (f, layer) => layer.bindPopup(() => buildVectorPopup("villages", f), { maxWidth: 280 }),
    }).addTo(thermalMap);
    L.geoJSON(window.json_buffer8output_2__export_output_2_29, {
      pane: "th_vec",
      interactive: false,
      style: () => ({ color: "#0F766E", weight: 2.2, dashArray: "6,5", opacity: 0.96, fillOpacity: 0 }),
    }).addTo(thermalMap);

    const applyThMode = (rid) => {
      state.thermalMode = rid;
      if (thermalOverlay) thermalMap.removeLayer(thermalOverlay);
      thermalOverlay = buildRasterOverlay(rid, "th_raster", 0.85).addTo(thermalMap);
      renderLegendBox("thermal-hotspot-legend", rid);
    };
    applyThMode("day_uhi_2025");

    [
      ["th-mode-day", "day_uhi_2025"],
      ["th-mode-night", "night_uhi_2025"],
      ["th-mode-utfvi", "utfvi_summer_2025"],
    ].forEach(([id, rid]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener("click", () => {
        ["th-mode-day", "th-mode-night", "th-mode-utfvi"].forEach((k) => {
          document.getElementById(k).classList.remove("active");
        });
        btn.classList.add("active");
        applyThMode(rid);
      });
    });

    // Top 5 Hotspots & Top 5 Coldspots (including Ekruk Tank + Coolest Wards)
    const topHot = WARDS.slice(0, 5);
    const coolWards = [...WARDS].sort((a, b) => a.thermalStressScore - b.thermalStressScore).slice(0, 4);

    document.getElementById("thermal-hotspot-panels").innerHTML = `
      <div class="hotspot-panel">
        <div class="hotspot-panel-hdr">
          <span style="color:#991B1B;"><i class="fas fa-fire"></i> Top 5 High-Temperature Hotspots</span>
          <span class="pill pill-coral">Action Tier 1</span>
        </div>
        <div class="hotspot-list">
          ${topHot.map((w, idx) => `
            <div class="hotspot-row" data-th-bbox='${JSON.stringify(w.bbox)}' data-th-label="${escapeHtml(w.label)}">
              <span class="hotspot-rank" style="background:#FEE2E2;color:#991B1B;">#${idx + 1}</span>
              <div><strong>${escapeHtml(w.label)}</strong> <span style="color:var(--text-muted);font-size:10.5px;">· Day ${fmt(w.metrics.day_uhi_2025.hvh)}% H+VH</span></div>
              <span class="mono" style="color:#B91C1C;font-weight:700;">${w.thermalStressScore}</span>
            </div>`).join("")}
        </div>
      </div>
      <div class="hotspot-panel">
        <div class="hotspot-panel-hdr">
          <span style="color:#0F766E;"><i class="fas fa-snowflake"></i> Key Coldspots &amp; Blue-Green Sinks</span>
          <span class="pill pill-teal">Cooling Assets</span>
        </div>
        <div class="hotspot-list">
          <div class="hotspot-row" data-th-bbox='[[17.698,75.902],[17.742,75.950]]' data-th-label="Ekruk Tank Blue Sink">
            <span class="hotspot-rank" style="background:#E0F2FE;color:#0369A1;"><i class="fas fa-tint"></i></span>
            <div><strong>Ekruk Tank &amp; Hotgi / Kamar Ponds</strong> <span style="color:var(--text-muted);font-size:10.5px;">· Primary Blue Sinks</span></div>
            <span class="mono" style="color:#0369A1;font-weight:700;">&lt;−2°C</span>
          </div>
          ${coolWards.map((w) => `
            <div class="hotspot-row" data-th-bbox='${JSON.stringify(w.bbox)}' data-th-label="${escapeHtml(w.label)}">
              <span class="hotspot-rank" style="background:#D1FAE5;color:#047857;">#${w.rank}</span>
              <div><strong>${escapeHtml(w.label)}</strong> <span style="color:var(--text-muted);font-size:10.5px;">· Day ${fmt(w.metrics.day_uhi_2025.hvh)}% H+VH</span></div>
              <span class="mono" style="color:var(--emerald);font-weight:700;">${w.thermalStressScore}</span>
            </div>`).join("")}
        </div>
      </div>`;

    document.getElementById("thermal-hotspot-panels").querySelectorAll("[data-th-bbox]").forEach((row) => {
      row.addEventListener("click", () => {
        const bb = JSON.parse(row.dataset.thBbox);
        thermalMap.fitBounds(bb, { padding: [36, 36], maxZoom: 14 });
        showToast(`Focused thermal map on ${row.dataset.thLabel}`);
      });
    });
  }

  // ===================================================================
  // VIEW 4: URBAN MORPHOLOGY (All 7 Indicators)
  // ===================================================================
  function renderMorphKPIs() {
    const s = state.season;
    const seasonTitle = s === "summer" ? "Sum" : "Win";
    const items = [
      { id: `ndvi_${s}_2025`, name: "NDVI Veg", color: "var(--emerald)", delta: RASTERS.ndvi_winter_2025.highVeryHighPct - RASTERS.ndvi_summer_2025.highVeryHighPct },
      { id: `ndbi_${s}_2025`, name: "NDBI Built", color: "#ff5c5c", delta: RASTERS.ndbi_winter_2025.highVeryHighPct - RASTERS.ndbi_summer_2025.highVeryHighPct },
      { id: `ndwi_${s}_2025`, name: "NDWI Water", color: "var(--blue)", delta: RASTERS.ndwi_winter_2025.highVeryHighPct - RASTERS.ndwi_summer_2025.highVeryHighPct },
      { id: `savi_${s}_2025`, name: "SAVI Soil", color: "var(--teal)", delta: RASTERS.savi_winter_2025.highVeryHighPct - RASTERS.savi_summer_2025.highVeryHighPct },
      { id: `albedo_${s}_2025`, name: "Albedo", color: "var(--amber)", delta: RASTERS.albedo_winter_2025.highVeryHighPct - RASTERS.albedo_summer_2025.highVeryHighPct },
      { id: `emissivity_${s}_2025`, name: "Emissivity", color: "#a78bfa", delta: RASTERS.emissivity_winter_2025.highVeryHighPct - RASTERS.emissivity_summer_2025.highVeryHighPct },
      { id: `utfvi_${s}_2025`, name: "UTFVI Stress", color: "var(--orange)", delta: RASTERS.utfvi_winter_2025.highVeryHighPct - RASTERS.utfvi_summer_2025.highVeryHighPct },
    ];

    document.getElementById("morph-kpis").innerHTML = items.map((it) => {
      const r = RASTERS[it.id];
      return `
        <div class="card" style="padding:11px 12px;">
          <div class="kpi-label">${it.name} (${seasonTitle})</div>
          <div class="stat-card-value" style="font-size:19px;color:${it.color};">${fmt(r.highVeryHighPct, 1)}%</div>
          <div class="stat-card-unit">H+VH · Win−Sum ${it.delta >= 0 ? "+" : ""}${fmt(it.delta, 1)} pp</div>
        </div>`;
    }).join("");
  }

  function renderMorphologyView() {
    renderMorphKPIs();

    if (!initializedViews.has("morphology")) {
      initializedViews.add("morphology");

      const pairChart = (canvasId, sumId, winId, colSum, colWin) => {
        upsertChart(canvasId, {
          type: "bar",
          data: {
            labels: RASTERS[sumId].labels,
            datasets: [
              { label: "Summer 2025", data: RASTERS[sumId].pcts, backgroundColor: colSum, borderRadius: 5 },
              { label: "Winter 2025", data: RASTERS[winId].pcts, backgroundColor: colWin, borderRadius: 5 },
            ],
          },
          options: { scales: { y: { beginAtZero: true, title: { display: true, text: "%" } } } },
        });
      };

      pairChart("chart-ndvi-compare", "ndvi_summer_2025", "ndvi_winter_2025", "#D97706", "#047857");
      pairChart("chart-ndbi-compare", "ndbi_summer_2025", "ndbi_winter_2025", "#B91C1C", "#0369A1");
      pairChart("chart-ndwi-compare", "ndwi_summer_2025", "ndwi_winter_2025", "#0F766E", "#1D4ED8");
      pairChart("chart-savi-compare", "savi_summer_2025", "savi_winter_2025", "#B45309", "#0F766E");
      pairChart("chart-morph-albedo", "albedo_summer_2025", "albedo_winter_2025", "#D97706", "#0369A1");
      pairChart("chart-morph-emissivity", "emissivity_summer_2025", "emissivity_winter_2025", "#475569", "#0F766E");
      pairChart("chart-morph-utfvi", "utfvi_summer_2025", "utfvi_winter_2025", "#B91C1C", "#0F766E");

      const topLu = VEC.landuseBreakdown.slice(0, 6);
      upsertChart("chart-morph-landuse", {
        type: "bar",
        data: {
          labels: topLu.map((x) => x.fclass),
          datasets: [{
            label: "Area (km²)",
            data: topLu.map((x) => x.areaKm2),
            backgroundColor: ["#D97706", "#B91C1C", "#64748B", "#475569", "#047857", "#0F766E"],
            borderRadius: 4,
          }],
        },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, title: { display: true, text: "km²" } } } },
      });

      document.getElementById("infra-mini-stats").innerHTML = [
        ["Roads", `${fmt(VEC.roadTotalKm, 0)} km`, `${VEC.roadSegments} segs`],
        ["Railways", `${fmt(VEC.railwayTotalKm, 0)} km`, `${VEC.railwaySegments} segs`],
        ["Water Lines", `${fmt(VEC.waterLineTotalKm, 0)} km`, `${VEC.waterLineSegments} segs`],
      ].map(([l, v, s]) => `<div class="infra-mini-box">
        <div class="infra-mini-lbl">${l}</div>
        <div class="infra-mini-val mono">${v}</div>
        <div class="infra-mini-sub">${s}</div>
      </div>`).join("");

      const scopeSel = document.getElementById("corr-scope-select");
      const xSel = document.getElementById("corr-x-select");
      const updateScatter = () => renderMorphScatter(xSel.value, scopeSel.value);
      xSel.addEventListener("change", updateScatter);
      scopeSel.addEventListener("change", updateScatter);
      updateScatter();
    }
    renderMorphRasterCards();
  }

  function renderMorphRasterCards() {
    const s = state.season;
    renderMiniRasterGrid("morph-raster-cards", [
      `ndvi_${s}_2025`, `ndbi_${s}_2025`,
      `ndwi_${s}_2025`, `savi_${s}_2025`,
      `albedo_${s}_2025`, `emissivity_${s}_2025`,
      `utfvi_${s}_2025`, "day_uhi_2025",
    ]);
  }

  function pearsonAndLine(pts) {
    const n = pts.length;
    if (n < 3) return { r: 0, m: 0, b: 0 };
    const sx = pts.reduce((a, p) => a + p.x, 0);
    const sy = pts.reduce((a, p) => a + p.y, 0);
    const mx = sx / n, my = sy / n;
    let num = 0, dx2 = 0, dy2 = 0;
    pts.forEach((p) => { const dx = p.x - mx, dy = p.y - my; num += dx * dy; dx2 += dx * dx; dy2 += dy * dy; });
    const r = (dx2 && dy2) ? num / Math.sqrt(dx2 * dy2) : 0;
    const m = dx2 ? num / dx2 : 0;
    const b = my - m * mx;
    return { r, m, b };
  }

  function renderMorphScatter(xKey, scope) {
    const isVillage = scope === "villages";
    const src = isVillage ? VILLAGES : WARDS;
    const pts = src.map((item) => {
      const mx = item.metrics && item.metrics[xKey];
      const my = item.metrics && item.metrics.day_uhi_2025;
      if (!mx || !my) return null;
      return {
        x: isVillage ? mx.meanClass : mx.hvh,
        y: isVillage ? my.meanClass : my.hvh,
        label: isVillage ? item.name : item.label,
      };
    }).filter((p) => p && p.x != null && p.y != null);

    const { r, m, b } = pearsonAndLine(pts);
    const xs = pts.map((p) => p.x);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const unitNote = isVillage ? "mean class 1–5" : "High+VH %";

    document.getElementById("corr-summary").textContent =
      `Pearson r = ${r.toFixed(2)} across ${pts.length} ${isVillage ? "peri-urban villages" : "SMC Prabhags"} (${r < 0 ? "cooling / inverse" : "warming / positive"} vs Day UHI)`;

    upsertChart("chart-morph-scatter", {
      type: "scatter",
      data: {
        datasets: [
          {
            label: isVillage ? "81 Valid Buffer Villages" : "26 Solapur Prabhags",
            data: pts,
            backgroundColor: isVillage ? "rgba(4, 120, 87, 0.72)" : "rgba(15, 23, 42, 0.76)",
            borderColor: isVillage ? "#047857" : "#0F172A",
            pointRadius: isVillage ? 4.2 : 5.5,
            pointHoverRadius: 7,
          },
          {
            label: "Linear Fit",
            type: "line",
            data: [{ x: minX, y: m * minX + b }, { x: maxX, y: m * maxX + b }],
            borderColor: "#B91C1C",
            borderWidth: 2,
            borderDash: [5, 4],
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => ctx.raw.label
                ? ` ${ctx.raw.label}: X=${ctx.raw.x} (${unitNote}), Day UHI=${ctx.raw.y}`
                : " Linear Trend",
            },
          },
        },
        scales: {
          x: { title: { display: true, text: `${RASTERS[xKey].title} (${unitNote})` } },
          y: { title: { display: true, text: `Day UHI (${unitNote})` } },
        },
      },
    });
  }

  // ===================================================================
  // VIEW 5: ATMOSPHERIC INDICATORS (CO, NO2, SO2, O3 ONLY — NO CH4!)
  // ===================================================================
  function renderAtmosphereView() {
    if (initializedViews.has("atmosphere")) return;
    initializedViews.add("atmosphere");

    const co = GAS_MAP.co;
    const no2 = GAS_MAP.no2;
    const so2 = GAS_MAP.so2;
    const o3 = GAS_MAP.o3;

    document.getElementById("atmo-kpis").innerHTML = SENTINEL.map((g) => {
      const scaled = g.scale === 1e6 ? (g.mean * 1e6).toFixed(2) : g.mean.toFixed(4);
      return `
        <div class="card">
          <div class="kpi-label">${g.formula} · ${g.name}</div>
          <div class="stat-card-value" style="font-size:21px;color:${g.status === "warn" ? "var(--amber)" : "var(--cyan)"};">${scaled}</div>
          <div class="stat-card-unit">Mean (${g.displayUnit}) · n=${g.count} px · ${g.images} TROPOMI scenes</div>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
            <span class="pill ${g.status === "warn" ? "pill-amber" : "pill-teal"}">${g.note}</span>
            <span class="pill pill-cyan">May 2025 (~7 km)</span>
          </div>
        </div>`;
    }).join("");

    upsertChart("chart-atmo-cv", {
      type: "bar",
      data: {
        labels: SENTINEL.map((g) => g.formula),
        datasets: [{
          label: "Coefficient of Variation (%)",
          data: SENTINEL.map((g) => Number(((g.std / Math.abs(g.mean)) * 100).toFixed(2))),
          backgroundColor: SENTINEL.map((g) => g.status === "warn" ? "#D97706" : "#0F766E"),
          borderRadius: 4,
        }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, title: { display: true, text: "CV (%)" } } } },
    });

    upsertChart("chart-atmo-nso", {
      type: "bar",
      data: {
        labels: ["Min", "Mean", "Median", "Max"],
        datasets: [
          { label: "NO₂ (µmol/m²)", data: [no2.min, no2.mean, no2.median, no2.max].map((v) => +(v * 1e6).toFixed(1)), backgroundColor: "#047857", borderRadius: 4 },
          { label: "SO₂ (µmol/m²)", data: [so2.min, so2.mean, so2.median, so2.max].map((v) => +(v * 1e6).toFixed(1)), backgroundColor: "#C2410C", borderRadius: 4 },
        ],
      },
      options: { scales: { y: { title: { display: true, text: "µmol/m²" } } } },
    });

    upsertChart("chart-atmo-co", {
      type: "bar",
      data: {
        labels: ["Min", "Mean", "Median", "Max"],
        datasets: [{ label: "CO (mol/m²)", data: [co.min, co.mean, co.median, co.max], backgroundColor: "#0F172A", borderRadius: 4 }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { min: 0.034 } } },
    });

    upsertChart("chart-atmo-o3", {
      type: "bar",
      data: {
        labels: ["Min", "Mean", "Median", "Max"],
        datasets: [{ label: "O₃ (mol/m²)", data: [o3.min, o3.mean, o3.median, o3.max], backgroundColor: "#0369A1", borderRadius: 4 }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { min: 0.120 } } },
    });

    // Stacked class distribution across the 4 gas raster layers
    const gasIds = ["co_may_2025", "no2_may_2025", "so2_may_2025", "o3_may_2025"];
    const classColors = ["#0369A1", "#0F766E", "#D97706", "#C2410C", "#991B1B"];
    upsertChart("chart-atmo-classes", {
      type: "bar",
      data: {
        labels: ["CO", "NO₂", "SO₂", "O₃"],
        datasets: [0, 1, 2, 3, 4].map((ci) => ({
          label: RASTERS.co_may_2025.labels[ci],
          data: gasIds.map((gid) => RASTERS[gid].pcts[ci]),
          backgroundColor: classColors[ci],
          borderRadius: 3,
        })),
      },
      options: {
        scales: {
          x: { stacked: true },
          y: { stacked: true, max: 100, title: { display: true, text: "Pixel Share (%)" } },
        },
      },
    });

    renderMiniRasterGrid("atmo-raster-cards", gasIds);

    const fmtVal = (v) => (Math.abs(v) < 0.001 && v !== 0 ? v.toExponential(2) : v.toFixed(5));
    const rows = SENTINEL.map((g) => `
      <tr>
        <td><strong>${g.formula}</strong> · ${g.name}</td>
        <td>${g.unit}</td>
        <td class="num">${g.images}</td>
        <td class="num">${g.count}</td>
        <td class="num">${fmtVal(g.min)}</td>
        <td class="num">${fmtVal(g.mean)}</td>
        <td class="num">${fmtVal(g.median)}</td>
        <td class="num">${fmtVal(g.max)}</td>
        <td class="num">${fmtVal(g.std)}</td>
        <td><span class="pill pill-teal">Stats + Raster</span></td>
      </tr>`).join("");

    document.getElementById("table-atmo-full").innerHTML = `
      <thead><tr><th>Gas Indicator</th><th>Unit</th><th class="num">Images</th><th class="num">Pixels</th><th class="num">Min</th><th class="num">Mean</th><th class="num">Median</th><th class="num">Max</th><th class="num">Std</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody>`;
  }

  // ===================================================================
  // VIEW 6: SEASONAL ANALYSIS (Synchronized Side-by-Side Maps + Stats)
  // ===================================================================
  function renderSeasonalView() {
    if (!initializedViews.has("seasonal")) {
      initializedViews.add("seasonal");

      initSeasonalMaps();

      const pairs = [
        ["UTFVI", "utfvi_summer_2025", "utfvi_winter_2025"],
        ["NDVI", "ndvi_summer_2025", "ndvi_winter_2025"],
        ["NDBI", "ndbi_summer_2025", "ndbi_winter_2025"],
        ["NDWI", "ndwi_summer_2025", "ndwi_winter_2025"],
        ["SAVI", "savi_summer_2025", "savi_winter_2025"],
        ["Albedo", "albedo_summer_2025", "albedo_winter_2025"],
        ["Emissivity", "emissivity_summer_2025", "emissivity_winter_2025"],
      ];

      upsertChart("chart-temporal-paired", {
        type: "bar",
        data: {
          labels: pairs.map((p) => p[0]),
          datasets: [
            { label: "Summer 2025 (H+VH %)", data: pairs.map((p) => RASTERS[p[1]].highVeryHighPct), backgroundColor: "#C2410C", borderRadius: 4 },
            { label: "Winter / Post-Monsoon 2025 (H+VH %)", data: pairs.map((p) => RASTERS[p[2]].highVeryHighPct), backgroundColor: "#0F766E", borderRadius: 4 },
          ],
        },
        options: { scales: { y: { beginAtZero: true, title: { display: true, text: "High + Very High share (%)" } } } },
      });

      const deltas = pairs.map((p) => Number((RASTERS[p[2]].highVeryHighPct - RASTERS[p[1]].highVeryHighPct).toFixed(2)));
      upsertChart("chart-temporal-delta", {
        type: "bar",
        data: {
          labels: pairs.map((p) => p[0]),
          datasets: [{
            label: "Winter − Summer (pp)",
            data: deltas,
            backgroundColor: deltas.map((d) => d >= 0 ? "#047857" : "#B91C1C"),
            borderRadius: 5,
          }],
        },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: "Percentage-point shift (pp)" } } } },
      });

      document.getElementById("seasonal-interpretations").innerHTML = [
        ["fa-leaf", "Vegetation Green-Up (+30.4 pp NDVI)", "Winter/post-monsoon soil moisture drives a huge recovery in agricultural & scrub vegetation across the 8 km buffer (+30.4 pp NDVI High+VH, +22.8 pp SAVI)."],
        ["fa-building", "Dry-Season Built/Bare Masking (-19.4 pp NDBI)", "As surrounding farmland turns green in Winter, fallow bare soils stop mimicking built-up spectral reflectance — isolating persistent impervious cores (+10.9% Winter NDBI H+VH)."],
        ["fa-fire", "Year-Round Thermal Persistence (UTFVI)", "While high/very-high UTFVI moderates slightly in Winter, overall Moderate-to-Very-High thermal variance stays at 81.9% Winter vs 87.3% Summer — confirming chronic structural heat islands."],
      ].map(([ic, title, body]) => `
        <div class="card">
          <h4 style="margin:0 0 6px;font-size:13px;color:var(--text-primary);display:flex;align-items:center;gap:8px;"><i class="fas ${ic}" style="color:var(--accent-teal);"></i>${title}</h4>
          <p style="margin:0;font-size:11.8px;color:var(--text-secondary);line-height:1.5;">${body}</p>
        </div>`).join("");

      document.getElementById("table-temporal-matrix").innerHTML = `
        <thead><tr><th>Indicator</th><th class="num">Summer H+VH</th><th class="num">Winter H+VH</th><th class="num">Δ (Win − Sum)</th><th class="num">Summer Mod–VH</th><th class="num">Winter Mod–VH</th><th>Seasonal Interpretation</th></tr></thead>
        <tbody>${pairs.map(([name, sid, wid]) => {
          const s = RASTERS[sid], w = RASTERS[wid];
          const d = w.highVeryHighPct - s.highVeryHighPct;
          const note = name === "NDVI" || name === "SAVI"
            ? "Strong Winter post-monsoon vegetative recovery"
            : name === "NDBI" ? "Higher Summer bare-soil/built spectral peak"
            : name === "UTFVI" ? "Core urban thermal variance persists year-round"
            : name === "Albedo" ? "Higher dry Summer mineral reflectance"
            : name === "Emissivity" ? "Stable across dry/post-monsoon composites"
            : "Winter moisture increases shallow & tank signal";
          return `<tr><td><strong>${name}</strong></td><td class="num">${fmt(s.highVeryHighPct, 1)}%</td><td class="num">${fmt(w.highVeryHighPct, 1)}%</td><td class="num" style="color:${d >= 0 ? "var(--emerald)" : "#B91C1C"};">${d >= 0 ? "+" : ""}${fmt(d, 1)} pp</td><td class="num">${fmt(s.modToVeryHighPct, 1)}%</td><td class="num">${fmt(w.modToVeryHighPct, 1)}%</td><td>${note}</td></tr>`;
        }).join("")}</tbody>`;

      document.getElementById("table-availability").innerHTML = `
        <thead><tr><th>Parameter Group</th><th>Spatial Resolution</th><th>2025 Summer</th><th>2025 Winter</th><th>May 2025</th><th>Multi-Year (2020–24)</th></tr></thead>
        <tbody>
          <tr><td><strong>Daytime UHI</strong></td><td class="mono">Landsat (30.7 m)</td><td colspan="2" style="text-align:center;"><span class="pill pill-teal">2025 Composite Available</span></td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-muted">Not in repo</span></td></tr>
          <tr><td><strong>Nighttime UHI</strong></td><td class="mono">MODIS (~1.03 km)</td><td colspan="2" style="text-align:center;"><span class="pill pill-teal">2025 Nocturnal Composite</span></td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-muted">Not in repo</span></td></tr>
          <tr><td><strong>UTFVI, Albedo, Emissivity</strong></td><td class="mono">Landsat (30.7 m)</td><td><span class="pill pill-teal">Available</span></td><td><span class="pill pill-teal">Available</span></td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-muted">Not in repo</span></td></tr>
          <tr><td><strong>NDVI, NDBI, NDWI, SAVI</strong></td><td class="mono">Landsat (30.7 m)</td><td><span class="pill pill-teal">Available</span></td><td><span class="pill pill-teal">Available</span></td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-muted">Not in repo</span></td></tr>
          <tr><td><strong>CO, NO₂, SO₂, O₃</strong></td><td class="mono">Sentinel-5P (~7 km)</td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-muted">—</span></td><td><span class="pill pill-teal">Stats + Raster</span></td><td><span class="pill pill-muted">Not in repo</span></td></tr>
          <tr><td><strong>Absolute LST (°C), AOD</strong></td><td class="mono">—</td><td><span class="pill pill-coral">Not in repo</span></td><td><span class="pill pill-coral">Not in repo</span></td><td><span class="pill pill-coral">Not in repo</span></td><td><span class="pill pill-coral">Not in repo</span></td></tr>
        </tbody>`;
    } else {
      setTimeout(() => {
        if (seasonalMapSum) seasonalMapSum.invalidateSize();
        if (seasonalMapWin) seasonalMapWin.invalidateSize();
      }, 90);
    }
  }

  function initSeasonalMaps() {
    seasonalMapSum = L.map("seasonal-map-summer", { center: CENTER, zoom: 11, minZoom: 9, maxZoom: 18 });
    seasonalMapWin = L.map("seasonal-map-winter", { center: CENTER, zoom: 11, minZoom: 9, maxZoom: 18 });

    seasonalMapSum.createPane("ss_base").style.zIndex = 200;
    seasonalMapSum.createPane("ss_ras").style.zIndex = 410;
    seasonalMapSum.createPane("ss_vec").style.zIndex = 445;

    seasonalMapWin.createPane("sw_base").style.zIndex = 200;
    seasonalMapWin.createPane("sw_ras").style.zIndex = 410;
    seasonalMapWin.createPane("sw_vec").style.zIndex = 445;

    seasonalSumBase = createBasemaps("ss_base");
    seasonalWinBase = createBasemaps("sw_base");
    seasonalSumBase.light.addTo(seasonalMapSum);
    seasonalWinBase.light.addTo(seasonalMapWin);

    L.geoJSON(window.json_villagessolapur_villages_28, { pane: "ss_vec", interactive: false, style: () => ({ color: "#0F172A", weight: 1.15, opacity: 0.85, fillOpacity: 0 }) }).addTo(seasonalMapSum);
    L.geoJSON(window.json_buffer8output_2__export_output_2_29, { pane: "ss_vec", interactive: false, style: () => ({ color: "#0F766E", weight: 2.0, dashArray: "6,5", opacity: 0.95, fillOpacity: 0 }) }).addTo(seasonalMapSum);
    L.geoJSON(window.json_villagessolapur_villages_28, { pane: "sw_vec", interactive: false, style: () => ({ color: "#0F172A", weight: 1.15, opacity: 0.85, fillOpacity: 0 }) }).addTo(seasonalMapWin);
    L.geoJSON(window.json_buffer8output_2__export_output_2_29, { pane: "sw_vec", interactive: false, style: () => ({ color: "#0F766E", weight: 2.0, dashArray: "6,5", opacity: 0.95, fillOpacity: 0 }) }).addTo(seasonalMapWin);

    // Synchronize pan & zoom between Summer & Winter maps
    let syncing = false;
    const syncMaps = (src, dst) => {
      if (syncing) return;
      syncing = true;
      dst.setView(src.getCenter(), src.getZoom(), { animate: false });
      syncing = false;
    };
    seasonalMapSum.on("move", () => syncMaps(seasonalMapSum, seasonalMapWin));
    seasonalMapWin.on("move", () => syncMaps(seasonalMapWin, seasonalMapSum));

    const updatePair = () => {
      const key = document.getElementById("seasonal-map-indicator").value || "utfvi";
      const sid = `${key}_summer_2025`;
      const wid = `${key}_winter_2025`;
      if (seasonalSumOverlay) seasonalMapSum.removeLayer(seasonalSumOverlay);
      if (seasonalWinOverlay) seasonalMapWin.removeLayer(seasonalWinOverlay);
      seasonalSumOverlay = buildRasterOverlay(sid, "ss_ras", 0.85).addTo(seasonalMapSum);
      seasonalWinOverlay = buildRasterOverlay(wid, "sw_ras", 0.85).addTo(seasonalMapWin);
      renderLegendBox("seasonal-legend-summer", sid);
      renderLegendBox("seasonal-legend-winter", wid);
    };

    document.getElementById("seasonal-map-indicator").addEventListener("change", updatePair);
    document.getElementById("seasonal-map-basemap").addEventListener("change", (e) => {
      const nxt = e.target.value;
      if (seasonalSumBase[state.seasonalBasemap]) seasonalMapSum.removeLayer(seasonalSumBase[state.seasonalBasemap]);
      if (seasonalWinBase[state.seasonalBasemap]) seasonalMapWin.removeLayer(seasonalWinBase[state.seasonalBasemap]);
      state.seasonalBasemap = nxt;
      seasonalSumBase[nxt].addTo(seasonalMapSum);
      seasonalWinBase[nxt].addTo(seasonalMapWin);
    });
    document.getElementById("seasonal-reset-maps").addEventListener("click", () => {
      seasonalMapSum.fitBounds(BOUNDS, { padding: [14, 14] });
    });

    updatePair();
  }

  // ===================================================================
  // VIEW 7: WARDS (26) & VILLAGES (82)
  // ===================================================================
  function getWardMetricValue(w, metricKey) {
    if (!w) return 0;
    if (metricKey === "thermalStressScore") return w.thermalStressScore;
    if (metricKey === "utfvi_summer_2025") return w.metrics && w.metrics[metricKey] ? w.metrics[metricKey].mvh : 0;
    return w.metrics && w.metrics[metricKey] ? w.metrics[metricKey].hvh : 0;
  }

  function metricColor(metricKey, val) {
    if (metricKey === "ndvi_summer_2025" || metricKey === "ndvi_winter_2025") {
      if (metricKey === "ndvi_winter_2025") {
        return val >= 60 ? "#10e092" : val >= 45 ? "#00d4b6" : val >= 30 ? "#f5a623" : "#ff7a3d";
      }
      return val >= 20 ? "#10e092" : val >= 14 ? "#00d4b6" : val >= 9 ? "#f5a623" : "#ff7a3d";
    }
    if (metricKey === "albedo_summer_2025") {
      return val >= 35 ? "#a50026" : val >= 25 ? "#f8864a" : val >= 15 ? "#f1d5b4" : val >= 8 ? "#5ab9cb" : "#2b83ba";
    }
    if (metricKey === "thermalStressScore") {
      return val >= 64 ? "#e62f21" : val >= 61 ? "#f86c31" : val >= 56 ? "#f5a623" : val >= 50 ? "#00d4b6" : "#00b4d8";
    }
    if (metricKey === "utfvi_summer_2025") {
      return val >= 92 ? "#b91c1c" : val >= 82 ? "#e62f21" : val >= 70 ? "#f86c31" : val >= 55 ? "#f5a623" : "#00d4b6";
    }
    return val >= 65 ? "#e62f21" : val >= 45 ? "#f86c31" : val >= 25 ? "#f5a623" : "#00d4b6";
  }

  function renderWardsHotColdSummary() {
    const host = document.getElementById("ward-hot-cold-summary");
    if (!host) return;
    const topHot = WARDS.slice(0, 5);
    const topCold = [...WARDS].sort((a, b) => a.thermalStressScore - b.thermalStressScore).slice(0, 5);
    host.innerHTML = `
      <div class="card" style="padding:13px 15px;">
        <div class="hotspot-panel-hdr">
          <span style="color:#991B1B;"><i class="fas fa-fire"></i> Top 5 Hotspot Wards (2025 Observed)</span>
          <span class="pill pill-coral">Tier 1 Heat Stress</span>
        </div>
        <div class="hotspot-list">
          ${topHot.map((w) => `
            <div class="hotspot-row" data-wc-ward="${w.prabhagNo}">
              <span class="hotspot-rank" style="background:#FEE2E2;color:#991B1B;">#${w.rank}</span>
              <div><strong>${escapeHtml(w.label)}</strong> <span style="color:var(--text-muted);font-size:10.5px;">· Day ${fmt(w.metrics.day_uhi_2025.hvh)}% · NDBI ${fmt(w.metrics.ndbi_summer_2025.hvh)}%</span></div>
              <span class="mono" style="color:#B91C1C;font-weight:700;">${w.thermalStressScore}</span>
            </div>`).join("")}
        </div>
      </div>
      <div class="card" style="padding:13px 15px;">
        <div class="hotspot-panel-hdr">
          <span style="color:#047857;"><i class="fas fa-snowflake"></i> Top 5 Cooler Wards (2025 Observed)</span>
          <span class="pill pill-teal">Lower Relative Stress</span>
        </div>
        <div class="hotspot-list">
          ${topCold.map((w) => `
            <div class="hotspot-row" data-wc-ward="${w.prabhagNo}">
              <span class="hotspot-rank" style="background:#D1FAE5;color:#047857;">#${w.rank}</span>
              <div><strong>${escapeHtml(w.label)}</strong> <span style="color:var(--text-muted);font-size:10.5px;">· Day ${fmt(w.metrics.day_uhi_2025.hvh)}% · NDVI ${fmt(w.metrics.ndvi_summer_2025.hvh)}%</span></div>
              <span class="mono" style="color:#047857;font-weight:700;">${w.thermalStressScore}</span>
            </div>`).join("")}
        </div>
      </div>`;

    host.querySelectorAll("[data-wc-ward]").forEach((row) => {
      row.addEventListener("click", () => {
        selectWardForInspector(row.dataset.wcWard, true);
        document.getElementById("wards-choropleth-map").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  function renderWardsView() {
    if (!initializedViews.has("wards")) {
      initializedViews.add("wards");

      const hottest = WARDS[0];
      const coolest = WARDS[WARDS.length - 1];
      const avgScore = WARDS.reduce((a, b) => a + (b.thermalStressScore || 0), 0) / WARDS.length;

      document.getElementById("wards-kpis").innerHTML = [
        { l: "Hottest Ward (Rank #1)", v: hottest.label, u: `Score ${hottest.thermalStressScore} · Day UHI ${fmt(hottest.metrics.day_uhi_2025.hvh)}%`, c: "#ff6b57" },
        { l: "Coolest Ward (Rank #26)", v: coolest.label, u: `Score ${coolest.thermalStressScore} · Day UHI ${fmt(coolest.metrics.day_uhi_2025.hvh)}%`, c: "var(--emerald)" },
        { l: "Mean Municipal Score", v: fmt(avgScore, 1), u: `Across ${VEC.wardsCount} Prabhags (${VEC.wardsAreaKm2} km²)`, c: "var(--cyan)" },
        { l: "Peri-Urban Villages", v: `${VEC.villagesCount}`, u: `${VEC.villagesAreaKm2} km² in 8 km Buffer`, c: "var(--teal)" },
      ].map((k) => `<div class="card"><div class="kpi-label">${k.l}</div><div class="stat-card-value" style="color:${k.c};">${k.v}</div><div class="stat-card-unit">${k.u}</div></div>`).join("");

      const byNo = [...WARDS].sort((a, b) => parseInt(a.prabhagNo, 10) - parseInt(b.prabhagNo, 10));
      const wardSel = document.getElementById("ward-inspector-select");
      wardSel.innerHTML = byNo.map((w) => `<option value="${w.prabhagNo}">${w.label} (Rank #${w.rank} · Stress ${w.thermalStressScore})</option>`).join("");
      wardSel.value = state.selectedWardNo;

      initWardsChoroplethMap();
      selectWardForInspector(state.selectedWardNo, false);
      renderWardsHotColdSummary();

      wardSel.addEventListener("change", () => selectWardForInspector(wardSel.value, true));
      document.getElementById("ward-map-metric").addEventListener("change", (e) => {
        state.wardMapMetric = e.target.value;
        updateWardsChoroplethStyle();
      });
      document.getElementById("ward-toggle-labels").addEventListener("change", (e) => {
        if (!wardsMap || !wardsLabelLayer) return;
        if (e.target.checked) wardsLabelLayer.addTo(wardsMap);
        else wardsMap.removeLayer(wardsLabelLayer);
      });
      document.getElementById("ward-toggle-hotspots").addEventListener("change", (e) => {
        if (!wardsMap || !wardsHotspotLayer) return;
        if (e.target.checked) wardsHotspotLayer.addTo(wardsMap);
        else wardsMap.removeLayer(wardsHotspotLayer);
      });
      document.getElementById("ward-toggle-coldspots").addEventListener("change", (e) => {
        if (!wardsMap || !wardsColdspotLayer) return;
        if (e.target.checked) wardsColdspotLayer.addTo(wardsMap);
        else wardsMap.removeLayer(wardsColdspotLayer);
      });
      document.getElementById("ward-map-reset").addEventListener("click", () => {
        if (wardsMap && wardsChoroplethLayer) wardsMap.fitBounds(wardsChoroplethLayer.getBounds(), { padding: [18, 18] });
      });
      document.getElementById("ward-jump-pred2030").addEventListener("click", () => {
        const el = document.getElementById("pred2030-section");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      upsertChart("chart-wards-rank", {
        type: "bar",
        data: {
          labels: WARDS.map((w) => "P" + w.prabhagNo),
          datasets: [{
            label: "Thermal Stress Score (0–100)",
            data: WARDS.map((w) => w.thermalStressScore),
            backgroundColor: WARDS.map((w) => w.thermalStressScore >= 62 ? "#B91C1C" : w.thermalStressScore >= 56 ? "#C2410C" : w.thermalStressScore >= 50 ? "#D97706" : "#0F766E"),
            borderRadius: 3,
          }],
        },
        options: {
          onClick: (_evt, elems) => {
            if (elems.length) {
              const w = WARDS[elems[0].index];
              selectWardForInspector(w.prabhagNo, true);
            }
          },
          plugins: { legend: { display: false } },
          scales: { y: { min: 30, max: 75, title: { display: true, text: "Score (0–100)" } } },
        },
      });

      upsertChart("chart-wards-veg-built", {
        type: "bar",
        data: {
          labels: byNo.map((w) => "P" + w.prabhagNo),
          datasets: [
            { label: "NDBI Built-Up (Sum %)", data: byNo.map((w) => w.metrics.ndbi_summer_2025.hvh), backgroundColor: "#B91C1C", borderRadius: 2 },
            { label: "NDVI Vegetation (Sum %)", data: byNo.map((w) => w.metrics.ndvi_summer_2025.hvh), backgroundColor: "#047857", borderRadius: 2 },
          ],
        },
        options: {
          scales: {
            y: { beginAtZero: true, title: { display: true, text: "High+VH Class Share (%)" } },
          },
        },
      });

      const taluks = Array.from(new Set(VILLAGES.map((v) => v.subDist).filter(Boolean))).sort();
      const talSel = document.getElementById("village-taluk-filter");
      talSel.innerHTML = `<option value="">All Taluks (${VILLAGES.length})</option>` +
        taluks.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");

      document.getElementById("ward-search").addEventListener("input", renderWardTable);
      document.getElementById("village-search").addEventListener("input", renderVillageTable);
      talSel.addEventListener("change", renderVillageTable);
      document.getElementById("export-wards-csv").addEventListener("click", exportWardsCSV);
      document.getElementById("export-villages-csv").addEventListener("click", exportVillagesCSV);
    } else if (wardsMap) {
      setTimeout(() => wardsMap.invalidateSize(), 80);
    }
    renderWardTable();
    renderVillageTable();

    // Initialize separate 2030 Scenario-Based Projection section below Wards & Hotspots
    if (window.SolapurPrediction2030) {
      if (!pred2030Ctrl) {
        pred2030Ctrl = window.SolapurPrediction2030.create({
          analytics: A,
          onToast: showToast
        });
      }
      setTimeout(() => pred2030Ctrl.init(), 60);
    }
  }

  function initWardsChoroplethMap() {
    wardsMap = L.map("wards-choropleth-map", { center: [17.664, 75.908], zoom: 12, minZoom: 10, maxZoom: 17 });
    wardsMap.createPane("wc_base").style.zIndex = 200;
    wardsMap.createPane("wc_poly").style.zIndex = 430;
    wardsMap.createPane("wc_markers").style.zIndex = 455;
    wardsMap.createPane("wc_labels").style.zIndex = 465;
    createBasemaps("wc_base").light.addTo(wardsMap);
    L.control.scale({ imperial: false, maxWidth: 130 }).addTo(wardsMap);

    wardsChoroplethLayer = L.geoJSON(window.json_solapur_wards_2026_27, {
      pane: "wc_poly",
      onEachFeature: (f, layer) => {
        const no = String((f.properties && (f.properties.Prabhag_No || f.properties.Prabhag_Na)) || "").padStart(2, "0");
        layer.on("click", () => selectWardForInspector(no, true));
        layer.bindTooltip(`Prabhag ${no}`, { sticky: true });
      },
    }).addTo(wardsMap);

    // Clear permanent ward number labels
    wardsLabelLayer = L.layerGroup();
    WARDS.forEach((w) => {
      if (!w.centroid) return;
      const icon = L.divIcon({
        className: "ward-num-label",
        html: `<span>P${escapeHtml(w.prabhagNo)}</span>`,
        iconSize: [28, 16],
        iconAnchor: [14, 8],
      });
      L.marker(w.centroid, { icon, interactive: false, pane: "wc_labels" }).addTo(wardsLabelLayer);
    });
    wardsLabelLayer.addTo(wardsMap);

    // Hotspot markers (Tier 1: score >= 62)
    wardsHotspotLayer = L.layerGroup();
    WARDS.filter((w) => w.thermalStressScore >= 62).forEach((w) => {
      const m = L.circleMarker(w.centroid, {
        pane: "wc_markers",
        radius: 11,
        color: "#ffffff",
        weight: 2,
        fillColor: "#ef4444",
        fillOpacity: 0.78,
      });
      m.bindTooltip(`Hotspot #${w.rank}: ${w.label} (Score ${w.thermalStressScore})`, { direction: "top" });
      m.on("click", () => selectWardForInspector(w.prabhagNo, true));
      m.addTo(wardsHotspotLayer);
    });
    wardsHotspotLayer.addTo(wardsMap);

    // Coldspot markers (coolest 3 wards + key blue tanks)
    wardsColdspotLayer = L.layerGroup();
    const coolPts = [
      { lat: 17.717, lng: 75.925, txt: "Ekruk Tank (Blue Cooling Sink)" },
      { lat: 17.619, lng: 75.927, txt: "Hotgi Pazar Talav (Water Body)" },
      { lat: 17.669, lng: 75.901, txt: "Kamar Talab / Siddheshwar Tank" }
    ];
    coolPts.forEach((pt) => {
      L.circleMarker([pt.lat, pt.lng], {
        pane: "wc_markers",
        radius: 8,
        color: "#ffffff",
        weight: 1.8,
        fillColor: "#0ea5e9",
        fillOpacity: 0.85,
      }).bindTooltip(pt.txt, { direction: "top" }).addTo(wardsColdspotLayer);
    });
    [...WARDS].sort((a, b) => a.thermalStressScore - b.thermalStressScore).slice(0, 3).forEach((w) => {
      L.circleMarker(w.centroid, {
        pane: "wc_markers",
        radius: 9,
        color: "#04121b",
        weight: 1.8,
        fillColor: "#10e092",
        fillOpacity: 0.86,
      }).bindTooltip(`Cooler Ward #${w.rank}: ${w.label} (Score ${w.thermalStressScore})`, { direction: "top" })
        .on("click", () => selectWardForInspector(w.prabhagNo, true))
        .addTo(wardsColdspotLayer);
    });
    wardsColdspotLayer.addTo(wardsMap);

    updateWardsChoroplethStyle();
  }

  function updateWardsChoroplethStyle() {
    if (!wardsChoroplethLayer) return;
    const mk = state.wardMapMetric;
    wardsChoroplethLayer.eachLayer((layer) => {
      const p = layer.feature.properties || {};
      const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
      const w = WARD_MAP[no];
      const val = getWardMetricValue(w, mk);
      const isSelected = no === state.selectedWardNo;
      layer.setStyle({
        color: isSelected ? "#0F172A" : "#FFFFFF",
        weight: isSelected ? 3.0 : 1.1,
        fillColor: metricColor(mk, val),
        fillOpacity: isSelected ? 0.88 : 0.72,
      });
      if (isSelected) layer.bringToFront();
    });

    const leg = document.getElementById("wards-map-legend");
    if (leg) {
      let labels;
      if (mk === "ndvi_summer_2025") {
        labels = [["#ff7a3d", "Very Low (<9%)"], ["#f5a623", "Low (9–14%)"], ["#00d4b6", "Moderate (14–20%)"], ["#10e092", "High (≥20%)"]];
      } else if (mk === "ndvi_winter_2025") {
        labels = [["#ff7a3d", "Lower (<30%)"], ["#f5a623", "Moderate (30–45%)"], ["#00d4b6", "High (45–60%)"], ["#10e092", "Very High (≥60%)"]];
      } else if (mk === "albedo_summer_2025") {
        labels = [["#2b83ba", "Very Low (<8%)"], ["#5ab9cb", "Low (8–15%)"], ["#f1d5b4", "Moderate (15–25%)"], ["#f8864a", "High (25–35%)"], ["#a50026", "Very High (≥35%)"]];
      } else {
        labels = [["#00b4d8", "Very Low"], ["#00d4b6", "Low"], ["#f5a623", "Moderate"], ["#f86c31", "High"], ["#e62f21", "Very High"]];
      }
      leg.innerHTML = `<div class="legend-title"><span>Ward Choropleth</span></div>` +
        labels.map(([c, t]) => `<div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:${c};"></span>${t}</span></div>`).join("") +
        `<div class="legend-meta" style="margin-top:5px;">● Red: Hotspot · Green: Cooler · Blue: Water</div>`;
    }
  }

  function selectWardForInspector(prabhagNo, zoomMap) {
    const pno = String(prabhagNo).padStart(2, "0");
    const w = WARD_MAP[pno] || WARDS[0];
    if (!w) return;
    state.selectedWardNo = w.prabhagNo;
    const sel = document.getElementById("ward-inspector-select");
    if (sel) sel.value = w.prabhagNo;

    updateWardsChoroplethStyle();
    if (zoomMap && wardsMap && w.bbox) {
      wardsMap.fitBounds(w.bbox, { padding: [26, 26], maxZoom: 14 });
    }

    const tier = w.thermalStressScore >= 62
      ? ["Tier 1 Critical Hotspot", "pill-coral"]
      : w.thermalStressScore >= 55
      ? ["Tier 2 Elevated Core", "pill-amber"]
      : ["Tier 3 Cooler Ward", "pill-teal"];

    document.getElementById("ward-profile-header").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div>
          <div style="font-size:16px;font-weight:700;color:var(--text-primary);">${escapeHtml(w.label)}</div>
          <div class="mono" style="font-size:11px;color:var(--text-muted);">Area ${fmt(w.areaKm2, 2)} km² · Rank #${w.rank} of 26 · Score ${w.thermalStressScore}/100</div>
        </div>
        <span class="pill ${tier[1]}">${tier[0]}</span>
      </div>`;

    const avg = (key, field = "hvh") => +(WARDS.reduce((acc, x) => acc + (x.metrics[key] ? x.metrics[key][field] : 0), 0) / WARDS.length).toFixed(1);
    const m = w.metrics;
    upsertChart("chart-ward-profile", {
      type: "bar",
      data: {
        labels: ["Day UHI", "UTFVI Sum", "NDBI Sum", "NDVI Sum", "NDVI Win", "Albedo Sum"],
        datasets: [
          {
            label: w.label + " (%)",
            data: [
              m.day_uhi_2025.hvh,
              m.utfvi_summer_2025.mvh,
              m.ndbi_summer_2025.hvh,
              m.ndvi_summer_2025.hvh,
              m.ndvi_winter_2025.hvh,
              m.albedo_summer_2025.hvh
            ],
            backgroundColor: "#0F172A",
            borderRadius: 3,
          },
          {
            label: "26-Ward Mean (%)",
            data: [
              avg("day_uhi_2025"),
              avg("utfvi_summer_2025", "mvh"),
              avg("ndbi_summer_2025"),
              avg("ndvi_summer_2025"),
              avg("ndvi_winter_2025"),
              avg("albedo_summer_2025")
            ],
            backgroundColor: "rgba(194, 65, 12, 0.72)",
            borderRadius: 3,
          },
        ],
      },
      options: { scales: { y: { beginAtZero: true, max: 100 } } },
    });

    const nightN = m.night_uhi_2025.n || 0;
    const nightWarn = nightN <= 3 ? ` <small style="color:var(--amber);">(n=${nightN})</small>` : "";
    document.getElementById("ward-profile-metrics").innerHTML = [
      ["Day UHI H+VH", `${fmt(m.day_uhi_2025.hvh)}%`],
      ["Night UHI H+VH", `${fmt(m.night_uhi_2025.hvh)}%${nightWarn}`],
      ["UTFVI Sum Mod–VH", `${fmt(m.utfvi_summer_2025.mvh)}%`],
      ["NDBI Built Sum", `${fmt(m.ndbi_summer_2025.hvh)}%`],
      ["NDVI Veg Sum", `${fmt(m.ndvi_summer_2025.hvh)}%`],
      ["NDVI Veg Win", `${fmt(m.ndvi_winter_2025.hvh)}%`],
      ["NDWI Water Sum", `${fmt(m.ndwi_summer_2025.hvh)}%`],
      ["SAVI Sum H+VH", `${fmt(m.savi_summer_2025.hvh)}%`],
      ["Albedo Sum H+VH", `${fmt(m.albedo_summer_2025.hvh)}%`],
    ].map(([l, v]) => `<div class="ward-metric-tile"><span>${l}</span><strong>${v}</strong></div>`).join("");

    const noteEl = document.getElementById("ward-data-note");
    if (noteEl) {
      noteEl.innerHTML = `<i class="fas fa-info-circle"></i> <span><strong>Data availability note:</strong> CO, NO₂, SO₂ &amp; O₃ (~7 km Sentinel-5P), ground air temp (°C), and ward population are <strong>unavailable at individual ward scale</strong>. ${nightN <= 3 ? `Nighttime UHI for this small ward spans only ${nightN} MODIS ~1 km pixel(s).` : ""}</span>`;
    }
  }

  function renderWardTable() {
    const q = (document.getElementById("ward-search").value || "").trim().toLowerCase();
    const { col, dir } = state.wardSort;
    const valOf = (w, c) => {
      if (c === "rank") return w.rank;
      if (c === "prabhag") return parseInt(w.prabhagNo, 10);
      if (c === "area") return w.areaKm2;
      if (c === "score") return w.thermalStressScore;
      if (c === "day") return w.metrics.day_uhi_2025.hvh;
      if (c === "night") return w.metrics.night_uhi_2025.hvh;
      if (c === "utfvi") return w.metrics.utfvi_summer_2025.mvh;
      if (c === "ndvi") return w.metrics.ndvi_summer_2025.hvh;
      if (c === "ndbi") return w.metrics.ndbi_summer_2025.hvh;
      return w.rank;
    };

    const rows = WARDS.filter((w) => !q || w.label.toLowerCase().includes(q) || w.prabhagNo.includes(q))
      .sort((a, b) => (valOf(a, col) - valOf(b, col)) * dir);

    const cols = [
      ["rank", "Rank"], ["prabhag", "Ward"], ["area", "Area (km²)"], ["score", "Stress Score"],
      ["day", "Day UHI H+VH"], ["night", "Night UHI H+VH"], ["utfvi", "UTFVI Sum Mod–VH"],
      ["ndvi", "NDVI Sum H+VH"], ["ndbi", "NDBI Sum H+VH"],
    ];

    const thead = `<thead><tr>${cols.map(([id, lbl]) => {
      const cls = col === id ? "sorted" : "";
      const arrow = col === id ? (dir === 1 ? " ▲" : " ▼") : "";
      return `<th class="${id !== "prabhag" ? "num " : ""}${cls}" data-wsort="${id}">${lbl}${arrow}</th>`;
    }).join("")}<th>Profile</th></tr></thead>`;

    const tbody = `<tbody>${rows.map((w) => {
      const m = w.metrics;
      const pillCls = w.thermalStressScore >= 62 ? "pill-coral" : w.thermalStressScore >= 55 ? "pill-amber" : "pill-teal";
      return `<tr class="clickable" data-ward-row="${w.prabhagNo}">
        <td class="num"><strong>#${w.rank}</strong></td>
        <td><strong>${w.label}</strong></td>
        <td class="num">${fmt(w.areaKm2, 2)}</td>
        <td class="num"><span class="pill ${pillCls}">${w.thermalStressScore}</span></td>
        <td class="num">${fmt(m.day_uhi_2025.hvh)}%</td>
        <td class="num">${fmt(m.night_uhi_2025.hvh)}%</td>
        <td class="num">${fmt(m.utfvi_summer_2025.mvh)}%</td>
        <td class="num">${fmt(m.ndvi_summer_2025.hvh)}%</td>
        <td class="num">${fmt(m.ndbi_summer_2025.hvh)}%</td>
        <td><button class="link-btn" type="button">Select</button></td>
      </tr>`;
    }).join("")}</tbody>`;

    const tbl = document.getElementById("table-wards");
    tbl.innerHTML = thead + tbody;
    tbl.querySelectorAll("[data-wsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const c = th.dataset.wsort;
        if (state.wardSort.col === c) state.wardSort.dir *= -1;
        else { state.wardSort.col = c; state.wardSort.dir = (c === "rank" || c === "prabhag") ? 1 : -1; }
        renderWardTable();
      });
    });
    tbl.querySelectorAll("[data-ward-row]").forEach((tr) => {
      tr.addEventListener("click", () => {
        selectWardForInspector(tr.dataset.wardRow, true);
        document.getElementById("wards-choropleth-map").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  function renderVillageTable() {
    const q = (document.getElementById("village-search").value || "").trim().toLowerCase();
    const taluk = document.getElementById("village-taluk-filter").value;
    const { col, dir } = state.villageSort;

    const valOf = (v, c) => {
      if (c === "rank") return v.rank || 999;
      if (c === "area") return v.areaKm2 || 0;
      if (c === "score") return v.thermalStressScore || -1;
      if (c === "day") return (v.metrics.day_uhi_2025 && v.metrics.day_uhi_2025.hvh) || -1;
      if (c === "ndvi") return (v.metrics.ndvi_winter_2025 && v.metrics.ndvi_winter_2025.hvh) || -1;
      return v.name;
    };

    const rows = VILLAGES.filter((v) => {
      if (taluk && v.subDist !== taluk) return false;
      if (q && !v.name.toLowerCase().includes(q) && !(v.subDist || "").toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => {
      const va = valOf(a, col), vb = valOf(b, col);
      if (typeof va === "string") return va.localeCompare(vb) * dir;
      return (va - vb) * dir;
    });

    const tbl = document.getElementById("table-villages");
    tbl.innerHTML = `
      <thead><tr>
        <th class="num" data-vsort="rank">Rank</th>
        <th data-vsort="name">Village Name</th>
        <th>Taluk</th>
        <th class="num" data-vsort="area">Area (km²)</th>
        <th class="num" data-vsort="score">Stress Score</th>
        <th class="num" data-vsort="day">Day UHI H+VH</th>
        <th class="num" data-vsort="ndvi">NDVI Winter H+VH</th>
      </tr></thead>
      <tbody>${rows.map((v) => {
        const m = v.metrics;
        const scoreStr = v.thermalStressScore != null ? `<span class="pill ${v.thermalStressScore >= 62 ? "pill-coral" : v.thermalStressScore >= 52 ? "pill-amber" : "pill-teal"}">${v.thermalStressScore}</span>` : "—";
        return `<tr class="clickable" data-vil-bbox='${JSON.stringify(v.bbox)}'>
          <td class="num">${v.rank || "—"}</td>
          <td><strong>${escapeHtml(v.name)}</strong></td>
          <td>${escapeHtml(v.subDist)}</td>
          <td class="num">${fmt(v.areaKm2, 2)}</td>
          <td class="num">${scoreStr}</td>
          <td class="num">${m.day_uhi_2025 ? fmt(m.day_uhi_2025.hvh) + "%" : "—"}</td>
          <td class="num">${m.ndvi_winter_2025 ? fmt(m.ndvi_winter_2025.hvh) + "%" : "—"}</td>
        </tr>`;
      }).join("")}</tbody>`;

    tbl.querySelectorAll("[data-vsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const c = th.dataset.vsort;
        if (state.villageSort.col === c) state.villageSort.dir *= -1;
        else { state.villageSort.col = c; state.villageSort.dir = c === "rank" || c === "name" ? 1 : -1; }
        renderVillageTable();
      });
    });
    tbl.querySelectorAll("[data-vil-bbox]").forEach((tr) => {
      tr.addEventListener("click", () => jumpToRasterOnMap("day_uhi_2025", JSON.parse(tr.dataset.vilBbox)));
    });
  }

  function downloadCsv(filename, header, rows) {
    const csv = [header.join(","), ...rows.map((r) => r.map((v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filename}`);
  }

  function exportWardsCSV() {
    const hdr = ["Rank", "Prabhag", "Area_km2", "ThermalStressScore", "DayUHI_HVH_pct", "NightUHI_HVH_pct", "UTFVI_Sum_ModVH_pct", "NDVI_Sum_HVH_pct", "NDVI_Win_HVH_pct", "NDBI_Sum_HVH_pct"];
    const rows = WARDS.map((w) => [w.rank, w.label, w.areaKm2, w.thermalStressScore, w.metrics.day_uhi_2025.hvh, w.metrics.night_uhi_2025.hvh, w.metrics.utfvi_summer_2025.mvh, w.metrics.ndvi_summer_2025.hvh, w.metrics.ndvi_winter_2025.hvh, w.metrics.ndbi_summer_2025.hvh]);
    downloadCsv("Solapur_26_Wards_Zonal_Analytics.csv", hdr, rows);
  }

  function exportVillagesCSV() {
    const hdr = ["Rank", "Village", "Taluk", "Category", "Area_km2", "ThermalStressScore", "DayUHI_HVH_pct", "NDVI_Win_HVH_pct"];
    const rows = VILLAGES.map((v) => [v.rank || "", v.name, v.subDist, v.category, v.areaKm2, v.thermalStressScore ?? "", v.metrics.day_uhi_2025 ? v.metrics.day_uhi_2025.hvh : "", v.metrics.ndvi_winter_2025 ? v.metrics.ndvi_winter_2025.hvh : ""]);
    downloadCsv("Solapur_82_Buffer_Villages_Analytics.csv", hdr, rows);
  }

  // ===================================================================
  // VIEW 8: 3D SOLAPUR URBAN MODEL + 30-SECOND CINEMA ENGINE
  // ===================================================================
  function render3DLegend(r) {
    renderLegendBox("city3d-legend", r ? r.id : "day_uhi_2025");
  }

  function render3DInspector(data) {
    const box = document.getElementById("c3d-inspector");
    if (!box || !data) return;
    box.style.display = "block";
    let html = "";
    if (data.kind === "ward" && data.wardStat) {
      const w = data.wardStat;
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
          <strong style="color:var(--cyan);font-size:13px;">${escapeHtml(w.label)} (SMC)</strong>
          <button id="c3d-insp-close" class="link-btn" type="button"><i class="fas fa-times"></i></button>
        </div>
        <div class="popup-kv"><span>Rank / Stress Score</span><span>#${w.rank}/26 · ${w.thermalStressScore}/100</span></div>
        <div class="popup-kv"><span>Day UHI H+VH (30.7 m)</span><span>${fmt(w.metrics.day_uhi_2025.hvh)}%</span></div>
        <div class="popup-kv"><span>Night UHI H+VH (1.03 km)</span><span>${fmt(w.metrics.night_uhi_2025.hvh)}%</span></div>
        <div class="popup-kv"><span>NDVI Summer H+VH</span><span>${fmt(w.metrics.ndvi_summer_2025.hvh)}%</span></div>
        <div class="popup-kv"><span>NDBI Summer H+VH</span><span>${fmt(w.metrics.ndbi_summer_2025.hvh)}%</span></div>`;
    } else if (data.kind === "hotspot" && data.wardStat) {
      const w = data.wardStat;
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
          <strong style="color:#C2410C;font-size:13px;">${escapeHtml(data.label)}</strong>
          <button id="c3d-insp-close" class="link-btn" type="button"><i class="fas fa-times"></i></button>
        </div>
        <div class="popup-kv"><span>Thermal Stress Score</span><span>${w.thermalStressScore}/100</span></div>
        <div class="popup-kv"><span>Day / Night UHI</span><span>${fmt(w.metrics.day_uhi_2025.hvh)}% / ${fmt(w.metrics.night_uhi_2025.hvh)}%</span></div>`;
    } else if (data.kind === "water") {
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
          <strong style="color:var(--blue);font-size:13px;">${escapeHtml(data.name)}</strong>
          <button id="c3d-insp-close" class="link-btn" type="button"><i class="fas fa-times"></i></button>
        </div>
        <div class="popup-kv"><span>Category</span><span>${escapeHtml(data.fclass)} (Blue Sink)</span></div>
        <div class="popup-kv"><span>Polygon Area</span><span>~${data.areaKm2} km²</span></div>`;
    } else {
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
          <strong style="color:var(--amber);font-size:13px;">${escapeHtml(data.name || data.fclass)}</strong>
          <button id="c3d-insp-close" class="link-btn" type="button"><i class="fas fa-times"></i></button>
        </div>
        <div class="popup-kv"><span>OSM Class</span><span>${escapeHtml(data.fclass)}</span></div>
        <div class="popup-kv"><span>Footprint Area</span><span>${data.areaKm2} km²</span></div>
        <div style="margin-top:6px;font-size:10.5px;color:#92400E;line-height:1.4;">${escapeHtml(data.conceptualHeightNote || "")}</div>`;
    }
    box.innerHTML = html;
    const cb = document.getElementById("c3d-insp-close");
    if (cb) cb.addEventListener("click", () => { box.style.display = "none"; });
  }

  function setCity3DMode(mode) {
    const isCinema = mode === "cinema";
    document.querySelectorAll(".city3d-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset["3dMode"] === mode);
    });
    document.getElementById("city3d-explore-panel").style.display = isCinema ? "none" : "flex";
    document.getElementById("city3d-cinema-panel").style.display = isCinema ? "flex" : "none";
    document.getElementById("c3d-inspector").style.display = "none";

    if (!cinemaCtrl) return;
    if (isCinema) {
      cinemaCtrl.enterCinemaMode();
    } else {
      cinemaCtrl.exitCinemaMode();
      // Restore active explore theme & overlay cleanly
      const activeThemeBtn = document.querySelector("[data-3d-theme].active");
      const activeTheme = activeThemeBtn ? activeThemeBtn.dataset["3dTheme"] : "daylight";
      city3dEngine.setThemeMode(activeTheme, false);
      const selVal = document.getElementById("c3d-overlay-select").value;
      city3dEngine.applyOverlay(selVal);
      const activeReliefBtn = document.querySelector("[data-3d-relief].active");
      city3dEngine.setRelief(activeReliefBtn && activeReliefBtn.dataset["3dRelief"] === "relief");
      document.querySelectorAll("[data-3d-layer]").forEach((chk) => {
        city3dEngine.setLayerVis(chk.dataset["3dLayer"], chk.checked);
      });
      city3dEngine.setCameraPreset("aerial", 750);
    }
  }

  function initCity3DView(startCinemaImmediately) {
    if (!initializedViews.has("city3d")) {
      initializedViews.add("city3d");

      if (!window.THREE || !window.SolapurCity3D) {
        showToast("Three.js WebGL library unavailable.", "warn");
        return;
      }

      city3dEngine = window.SolapurCity3D.create({
        container: document.getElementById("city3d-canvas-wrap"),
        themeMode: "daylight",
        onInspect: render3DInspector,
        onLegendUpdate: render3DLegend,
      });

      cinemaCtrl = window.SolapurCinema30s.create({
        engine: city3dEngine,
        hud: document.getElementById("cinema-hud"),
        elTimer: document.getElementById("cin-hud-timer"),
        elKicker: document.getElementById("cin-hud-kicker"),
        elTitle: document.getElementById("cin-hud-title"),
        elSub: document.getElementById("cin-hud-sub"),
        elSubtitleBox: document.getElementById("cin-hud-subtitles"),
        elMetrics: document.getElementById("cin-hud-metrics"),
        elProgress: document.getElementById("cin-hud-progress"),
        elScrubber: document.getElementById("cin-scrubber"),
        elTimeCur: document.getElementById("cin-time-cur"),
        elSceneTag: document.getElementById("cin-scene-tag"),
        elPlayBtn: document.getElementById("cin-play-btn"),
        elMuteBtn: document.getElementById("cin-mute-btn"),
        elVolume: document.getElementById("cin-volume"),
        elCcBtn: document.getElementById("cin-cc-btn"),
        elVoiceSelect: document.getElementById("cin-voice-select"),
        elRecordBtn: document.getElementById("cin-record-btn"),
        sceneButtons: Array.from(document.querySelectorAll(".cin-scene-btn")),
        onToast: showToast,
      });

      // Explore controls
      document.querySelectorAll(".city3d-tab").forEach((btn) => {
        btn.addEventListener("click", () => setCity3DMode(btn.dataset["3dMode"]));
      });

      document.querySelectorAll("[data-3d-theme]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("[data-3d-theme]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          city3dEngine.setThemeMode(btn.dataset["3dTheme"], true);
        });
      });

      document.querySelectorAll("[data-3d-daynight]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("[data-3d-daynight]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          const dn = btn.dataset["3dDaynight"];
          city3dEngine.setDayNight(dn, true);
          document.querySelectorAll("[data-3d-theme]").forEach((b) => {
            b.classList.toggle("active", b.dataset["3dTheme"] === (dn === "night" ? "dark" : "daylight"));
          });
          document.getElementById("c3d-overlay-select").value = dn === "night" ? "night_uhi_2025" : "day_uhi_2025";
        });
      });

      document.getElementById("c3d-overlay-select").addEventListener("change", (e) => {
        city3dEngine.applyOverlay(e.target.value);
      });

      document.querySelectorAll("[data-3d-relief]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("[data-3d-relief]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          city3dEngine.setRelief(btn.dataset["3dRelief"] === "relief");
        });
      });

      document.getElementById("c3d-block-opacity").addEventListener("input", (e) => {
        const val = Number(e.target.value);
        document.getElementById("c3d-block-opacity-val").textContent = `${val}%`;
        city3dEngine.setBlockOpacity(val / 100);
      });

      document.querySelectorAll("[data-3d-cam]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("[data-3d-cam]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          city3dEngine.setCameraPreset(btn.dataset["3dCam"]);
        });
      });

      document.querySelectorAll("[data-3d-layer]").forEach((chk) => {
        chk.addEventListener("change", () => {
          city3dEngine.setLayerVis(chk.dataset["3dLayer"], chk.checked);
        });
      });

      // Mobile 3D sidebar drawer
      document.getElementById("c3d-mobile-panel-btn").addEventListener("click", () => {
        document.getElementById("city3d-controls").classList.toggle("open");
        setTimeout(() => { if (city3dEngine) city3dEngine.resize(); }, 280);
      });
      const c3dWrap = document.getElementById("city3d-canvas-wrap");
      if (c3dWrap) {
        c3dWrap.addEventListener("pointerdown", () => {
          if (window.innerWidth <= 860) {
            document.getElementById("city3d-controls").classList.remove("open");
          }
        });
      }

      // 35s Reel transport, AI narration & subtitle controls
      document.getElementById("cin-play-btn").addEventListener("click", () => cinemaCtrl.togglePlay());
      document.getElementById("cin-restart-btn").addEventListener("click", () => cinemaCtrl.restart());
      document.getElementById("cin-mute-btn").addEventListener("click", () => cinemaCtrl.toggleMute());
      document.getElementById("cin-cc-btn").addEventListener("click", () => cinemaCtrl.setSubtitles(!cinemaCtrl.showSubtitles));
      document.getElementById("cin-volume").addEventListener("input", (e) => {
        const v = Number(e.target.value);
        document.getElementById("cin-volume-val").textContent = `${v}%`;
        cinemaCtrl.setVolume(v / 100);
      });
      document.getElementById("cin-voice-select").addEventListener("change", (e) => {
        cinemaCtrl.setVoiceURI(e.target.value);
      });
      document.getElementById("cin-scrubber").addEventListener("input", (e) => {
        cinemaCtrl.pause();
        cinemaCtrl.seek(Number(e.target.value));
      });
      document.querySelectorAll(".cin-scene-btn[data-cin-seek]").forEach((btn) => {
        btn.addEventListener("click", () => cinemaCtrl.seek(Number(btn.dataset.cinSeek)));
      });
      document.getElementById("cin-record-btn").addEventListener("click", () => cinemaCtrl.startRecording());
      document.getElementById("cin-export-guide-btn").addEventListener("click", () => {
        document.getElementById("export-modal").classList.add("open");
      });

      const vp = document.getElementById("city3d-viewport");
      document.getElementById("cin-fullscreen-btn").addEventListener("click", () => {
        if (!document.fullscreenElement) {
          if (vp.requestFullscreen) vp.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      });
      document.addEventListener("fullscreenchange", () => {
        setTimeout(() => { if (city3dEngine) city3dEngine.resize(); }, 100);
      });
    } else {
      setTimeout(() => { if (city3dEngine) city3dEngine.resize(); }, 80);
    }

    if (startCinemaImmediately && cinemaCtrl) {
      setTimeout(() => {
        setCity3DMode("cinema");
        cinemaCtrl.restart();
      }, 120);
    }
  }

  // ===================================================================
  // VIEW 9: METHODOLOGY & DATASET AUDIT (ZERO CH4!)
  // ===================================================================
  function renderMethodologyView() {
    if (initializedViews.has("methodology")) return;
    initializedViews.add("methodology");

    const audit = [
      ["Daytime UHI (2025)", "Thermal", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.day_uhi_2025.file} · Relative anomaly Ts − Tmean (not air temperature)`],
      ["Nighttime UHI (2025)", "Thermal", "MODIS (~1.03 km)", "Available", `${RASTERS.night_uhi_2025.file} · Nocturnal thermal retention (~1 km cells)`],
      ["UTFVI (Sum & Win 2025)", "Thermal / Comfort", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.utfvi_summer_2025.file} & ${RASTERS.utfvi_winter_2025.file}`],
      ["Albedo (Sum & Win 2025)", "Energy Balance", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.albedo_summer_2025.file} & ${RASTERS.albedo_winter_2025.file}`],
      ["Emissivity (Sum & Win 2025)", "Energy Balance", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.emissivity_summer_2025.file} & ${RASTERS.emissivity_winter_2025.file}`],
      ["NDVI (Sum & Win 2025)", "Urban Morphology", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.ndvi_summer_2025.file} & ${RASTERS.ndvi_winter_2025.file}`],
      ["NDBI (Sum & Win 2025)", "Urban Morphology", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.ndbi_summer_2025.file} & ${RASTERS.ndbi_winter_2025.file}`],
      ["NDWI (Sum & Win 2025)", "Urban Morphology", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.ndwi_summer_2025.file} & ${RASTERS.ndwi_winter_2025.file}`],
      ["SAVI (Sum & Win 2025)", "Urban Morphology", "Landsat-8/9 (30.7 m)", "Available", `${RASTERS.savi_summer_2025.file} & ${RASTERS.savi_winter_2025.file}`],
      ["CO (May 2025)", "Atmospheric", "Sentinel-5P (~7 km)", "Available", `${RASTERS.co_may_2025.file} + summary stats (n=29)`],
      ["NO₂ (May 2025)", "Atmospheric", "Sentinel-5P (~7 km)", "Available", `${RASTERS.no2_may_2025.file} + summary stats (n=29)`],
      ["SO₂ (May 2025)", "Atmospheric", "Sentinel-5P (~7 km)", "Available", `${RASTERS.so2_may_2025.file} + summary stats (n=29)`],
      ["O₃ (May 2025)", "Atmospheric", "Sentinel-5P (~7 km)", "Available", `${RASTERS.o3_may_2025.file} + summary stats (n=29)`],
      ["26 Wards & 82 Villages", "Boundaries", "SMC + Census/Buffer", "Available", "solapur_wards_2026_27.js, buffer8output...29.js & villagessolapur_villages_28.js"],
      ["Roads, Rail, Water, Land Use", "Infrastructure / 3D", "OSM / GIS Vectors", "Available", "9,497 road segs, 152 rail, 29 water polys, 36 streams, 230 landuse_23 polys"],
      ["3D Building Massing", "3D Solapur Model", "Estimated from OSM", "Conceptual", "Extruded from landuse_23 class; measured building heights/footprints unavailable"],
      ["Elevation DEM & Air Temp", "3D / Climate", "—", "Unavailable", "No SRTM DEM GeoTIFF or ground meteorological air-temp dataset in repo"],
      ["AOD & Multi-Year (2020–24)", "Archive Gaps", "—", "Unavailable", "Only 2025 composites present in repository; no fabricated history"],
    ];

    const badgeCls = (s) => s === "Available" ? "pill-teal" : s === "Conceptual" ? "pill-amber" : "pill-coral";
    document.getElementById("table-param-audit").innerHTML = `
      <thead><tr><th>Parameter / Dataset</th><th>Category</th><th>Sensor / Source</th><th>Status</th><th>Repository Evidence &amp; Scientific Note</th></tr></thead>
      <tbody>${audit.map(([p, c, s, st, note]) => `<tr><td><strong>${p}</strong></td><td>${c}</td><td class="mono" style="font-size:11px;">${s}</td><td><span class="pill ${badgeCls(st)}">${st}</span></td><td>${note}</td></tr>`).join("")}</tbody>`;

    renderQR("meth-qr-container", 148);
    document.getElementById("meth-copy-url").addEventListener("click", copyDashboardUrl);
    document.getElementById("meth-dl-qr").addEventListener("click", () => downloadQRPng("meth-qr-container"));
  }

  // ===================================================================
  // VIEW 10: SUSTAINABLE URBAN RECOMMENDATIONS (7 Pillars + Ward Matrix)
  // ===================================================================
  function renderRecommendationsView() {
    if (!initializedViews.has("recommendations")) {
      initializedViews.add("recommendations");

      const critCount = WARDS.filter((w) => w.thermalStressScore >= 62).length;
      document.getElementById("rec-kpis").innerHTML = [
        { l: "Tier-1 Priority Wards", v: `${critCount} / 26`, u: "Score ≥ 62 · Prabhag 26, 25, 24, 22, 04", c: "var(--coral)" },
        { l: "Urban Canopy Deficit", v: "0.50 km²", u: "Mapped forest/parks vs 56.40 km² built-up", c: "var(--emerald)" },
        { l: "Diurnal Retained Heat", v: "74.1%", u: "Nighttime UHI High+VH (+13.7 pp vs Day)", c: "var(--amber)" },
        { l: "Peri-Urban Green Target", v: "82 Villages", u: "8 km buffer (897.73 km²) · r = −0.79 NDVI", c: "var(--cyan)" },
      ].map((k) => `<div class="card"><div class="kpi-label">${k.l}</div><div class="stat-card-value" style="color:${k.c};">${k.v}</div><div class="stat-card-unit">${k.u}</div></div>`).join("");

      const pillars = [
        {
          icon: "fa-road",
          title: "1. Urban Plantation Corridors",
          tag: "Arterial & Rail Shading",
          evidence: "Solapur maps 2,456 km of roads and high Daytime UHI (>60% H+VH) concentrated along dense radial highways (NH-65 Pune Hwy, Hyderabad Rd, Bijapur Rd, Hotgi Rd, Akkalkot Rd).",
          actions: [
            "Plant multi-tiered native semi-arid avenue trees (Neem, Tamarind, Banyan, Rain Tree) continuously along primary arterials entering SMC core.",
            "Target southeastern industrial arterials feeding Prabhag 26, 25, and 24 to shade asphalt and buffer NO₂ traffic emissions."
          ]
        },
        {
          icon: "fa-tree",
          title: "2. Green Infrastructure & Pocket Parks",
          tag: "Close the 0.50 km² Deficit",
          evidence: "OSM landuse_23 records only 0.50 km² forest & park area against 56.40 km² residential/industrial fabric. Across the study gradient, Summer NDVI strongly cools LST (r = −0.787).",
          actions: [
            "Convert underutilized public plots & scrub fragments in central high-stress Prabhags into vegetated micro-parks and bioswales.",
            "Introduce green walls and shaded courtyards around dense commercial & textile clusters in Prabhag 04, 22, and 25."
          ]
        },
        {
          icon: "fa-home",
          title: "3. High-Albedo Cool Roofs",
          tag: "Peak Daytime Mitigation",
          evidence: "60.4% of Solapur lies in High/Very High Daytime UHI and 33.7% exceeds +2 °C anomaly; industrial tin/concrete sheds (90 industrial polygons) store intense solar heat through sunset (74.1% night retention).",
          actions: [
            "Mandate high-SRI white elastomeric/lime-wash cool roof coatings across industrial sheds & municipal buildings in Tier-1 Prabhags (26, 25, 24, 22, 04).",
            "Incentivize cool roofs on high-density residential rooftops to curb peak afternoon indoor thermal discomfort."
          ]
        },
        {
          icon: "fa-sliders-h",
          title: "4. Cool & Permeable Pavements",
          tag: "Nocturnal Heat Release",
          evidence: "Nighttime UHI expands +13.7 pp over Daytime levels due to high thermal inertia of dense asphalt roads & paved markets retaining heat after dusk.",
          actions: [
            "Adopt high-reflectance porous paver blocks and light-aggregate concrete for secondary market streets, parking lots, and footpaths.",
            "Combine permeable paving with tree pits to capture occasional monsoon runoff and feed urban soil moisture into Winter."
          ]
        },
        {
          icon: "fa-tint",
          title: "5. Urban Water Conservation",
          tag: "Blue Cooling Infrastructure",
          evidence: "NDWI imagery isolates Ekruk Tank, Hotgi Pazar Talav, Kamar Talab & 142.5 km of streams (Sina River corridor) as persistent <−2 °C cool sinks.",
          actions: [
            "Enforce 100 m vegetated no-build riparian buffers around Ekruk Tank, Kamar Talab, Hotgi Pazar Talav, and Sina River tributaries.",
            "Link temple tanks & stepwells into urban rainwater recharge grids to sustain local evaporative cooling through dry pre-monsoon months."
          ]
        },
        {
          icon: "fa-fire",
          title: "6. Targeted Heat Hotspot Mitigation",
          tag: "Priority Tier-1 Prabhags",
          evidence: "Prabhag 26 (Stress 67.4; Day UHI 84.0%), Prabhag 25 (66.5), Prabhag 24 (65.4), Prabhag 22 (63.8), and Prabhag 04 (62.8) anchor Solapur's acute urban heat core.",
          actions: [
            "Deploy Heat Action Plan cooling shelters, potable water kiosks, and misting transit hubs at high-stress Prabhag bottlenecks.",
            "Prioritize public transit electrification & clean industrial boilers in hot core wards showing co-risk with NO₂ (76.77 µmol/m² mean)."
          ]
        },
        {
          icon: "fa-seedling",
          title: "7. Sustainable Urban Development & 8 km Buffer",
          tag: "Peri-Urban Master Plan",
          evidence: "Seasonal analysis confirms agricultural greening drops rural heat sharply in Winter, while fragmented scrub conversion along highways shows emerging rural stress (e.g., Togarali score 78.2).",
          actions: [
            "Preserve productive agricultural belts across the 82 buffer villages (897.73 km² domain) as regional cooling aprons rather than ribbon sprawl.",
            "Embed 2025 Landsat/Sentinel thermal & greening thresholds directly into Solapur Municipal Corporation zoning approvals."
          ]
        },
      ];

      document.getElementById("rec-pillars-grid").innerHTML = pillars.map((p) => `
        <article class="rec-card">
          <div class="rec-card-head">
            <div class="rec-card-title-wrap">
              <div class="rec-icon"><i class="fas ${p.icon}"></i></div>
              <h4>${p.title}</h4>
            </div>
            <span class="pill pill-cyan">${p.tag}</span>
          </div>
          <div class="rec-evidence"><strong>Research Basis:</strong> ${p.evidence}</div>
          <ul class="rec-actions">${p.actions.map((a) => `<li>${a}</li>`).join("")}</ul>
        </article>`).join("");

      document.getElementById("rec-tier-filter").addEventListener("change", renderRecWardMatrix);
    }
    renderRecWardMatrix();
  }

  function renderRecWardMatrix() {
    const filter = document.getElementById("rec-tier-filter").value;
    const filtered = WARDS.filter((w) => {
      if (filter === "critical") return w.thermalStressScore >= 62;
      if (filter === "elevated") return w.thermalStressScore >= 55 && w.thermalStressScore < 62;
      if (filter === "preserve") return w.thermalStressScore < 55;
      return true;
    });

    document.getElementById("table-rec-wards").innerHTML = `
      <thead><tr><th>Rank</th><th>Ward</th><th class="num">Stress</th><th class="num">Day UHI</th><th class="num">NDBI Sum</th><th class="num">NDVI Sum</th><th>Tier</th><th>Targeted Intervention Package</th></tr></thead>
      <tbody>${filtered.map((w) => {
        const m = w.metrics;
        const sc = w.thermalStressScore;
        const tierHtml = sc >= 62
          ? '<span class="pill pill-coral">Tier 1 · Critical</span>'
          : sc >= 55 ? '<span class="pill pill-amber">Tier 2 · Elevated</span>'
          : '<span class="pill pill-teal">Tier 3 · Preserve</span>';
        const actions = [];
        if (m.day_uhi_2025.hvh >= 65) actions.push("Cool Roofs + Shade Shelters");
        if (m.night_uhi_2025.hvh >= 90) actions.push("Cool Pavements");
        if (m.ndbi_summer_2025.hvh >= 30) actions.push("Pocket Parks / Green Walls");
        if (m.ndvi_summer_2025.hvh < 15) actions.push("Plantation Corridors");
        if (!actions.length) actions.push("Protect Existing Blue/Green Buffers");
        return `<tr class="clickable" data-rec-ward="${w.prabhagNo}">
          <td><strong>#${w.rank}</strong></td>
          <td><strong>${w.label}</strong></td>
          <td class="num"><strong>${sc}</strong></td>
          <td class="num">${fmt(m.day_uhi_2025.hvh)}%</td>
          <td class="num">${fmt(m.ndbi_summer_2025.hvh)}%</td>
          <td class="num">${fmt(m.ndvi_summer_2025.hvh)}%</td>
          <td>${tierHtml}</td>
          <td>${actions.join(" · ")}</td>
        </tr>`;
      }).join("")}</tbody>`;

    document.getElementById("table-rec-wards").querySelectorAll("[data-rec-ward]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const w = WARD_MAP[tr.dataset.recWard];
        if (w) jumpToRasterOnMap("day_uhi_2025", w.bbox);
      });
    });
  }

  // ===================================================================
  // QR CODE & MODALS (Static high-res ./qr-live.png)
  // ===================================================================
  function renderQR(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = `<img src="./qr-live.png" alt="GeoUrbanSense Live Dashboard QR Code" class="qr-live-img">`;
  }

  function copyDashboardUrl() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(DASHBOARD_URL).then(() => showToast("Dashboard URL copied to clipboard!"));
    } else {
      const inp = document.getElementById("share-url-input");
      if (inp) {
        inp.select();
        document.execCommand("copy");
      }
      showToast("Dashboard URL copied!");
    }
  }

  function downloadQRPng() {
    const a = document.createElement("a");
    a.href = "./qr-live.png";
    a.download = "GeoUrbanSense-Solapur-QR.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("QR code PNG downloaded!");
  }

  function openQRModal() {
    document.getElementById("qr-modal").classList.add("open");
    renderQR("modal-qr-container");
  }
  function closeQRModal() {
    document.getElementById("qr-modal").classList.remove("open");
  }

  // ===================================================================
  // BOOTSTRAP
  // ===================================================================
  function boot() {
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.addEventListener("click", () => switchView(b.dataset.view));
    });

    document.addEventListener("click", (e) => {
      const jump = e.target.closest("[data-jump-view]");
      if (jump) switchView(jump.dataset.jumpView);
    });

    document.getElementById("mobile-menu-btn").addEventListener("click", openMobileSidebar);
    document.getElementById("sidebar-close").addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebar-backdrop").addEventListener("click", closeMobileSidebar);

    document.querySelectorAll(".season-btn").forEach((btn) => {
      btn.addEventListener("click", () => setSeason(btn.dataset.season));
    });

    // Topbar buttons
    const liveHeatBtn = document.getElementById("btn-live-heat");
    if (liveHeatBtn) {
      liveHeatBtn.addEventListener("click", () => {
        if (window.location.hash !== "#daily-heat") {
          window.location.hash = "#daily-heat";
        }
        switchView("dailyheat");
      });
    }
    document.getElementById("btn-launch-cinema").addEventListener("click", () => {
      switchView("city3d");
      initCity3DView(true);
    });
    document.getElementById("btn-open-layers").addEventListener("click", () => switchView("explorer"));
    document.getElementById("btn-share-qr").addEventListener("click", openQRModal);
    document.getElementById("open-qr-sidebar").addEventListener("click", openQRModal);
    document.getElementById("qr-modal-close").addEventListener("click", closeQRModal);
    document.getElementById("qr-modal").addEventListener("click", (e) => {
      if (e.target.id === "qr-modal") closeQRModal();
    });
    document.getElementById("btn-copy-url").addEventListener("click", copyDashboardUrl);
    document.getElementById("btn-dl-qr-png").addEventListener("click", () => {
      showToast("QR code PNG downloaded!");
    });

    document.getElementById("export-modal-close").addEventListener("click", () => {
      document.getElementById("export-modal").classList.remove("open");
    });
    document.getElementById("export-modal").addEventListener("click", (e) => {
      if (e.target.id === "export-modal") e.target.classList.remove("open");
    });

    // Responsive map & 3D canvas invalidation on resize / orientation change
    let resizeTimer = null;
    const onViewportResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth > 1024) {
          document.getElementById("app-sidebar").classList.remove("open");
          document.getElementById("sidebar-backdrop").classList.remove("open");
          document.body.classList.remove("drawer-open");
        }
        invalidateAllMaps();
      }, 150);
    };
    window.addEventListener("resize", onViewportResize);
    window.addEventListener("orientationchange", onViewportResize);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeMobileSidebar();
        closeQRModal();
        document.getElementById("export-modal").classList.remove("open");
        const expSb = document.getElementById("explorer-sidebar");
        if (expSb) expSb.classList.remove("open");
        const c3dSb = document.getElementById("city3d-controls");
        if (c3dSb) c3dSb.classList.remove("open");
      }
    });

    // Initial Overview population
    renderOverviewKPIs();
    renderOverviewDiurnalCard();
    renderOverviewGauges();
    renderOverviewUhiBars();
    renderOverviewTopWards();
    renderOverviewLanduseAndFindings();
    initOverviewMap();

    // Direct URL hash routing for standalone Daily & Forecast Heat tab (#daily-heat); Overview otherwise
    const handleHashRoute = () => {
      if (window.location.hash === "#daily-heat") {
        switchView("dailyheat");
      } else if (!window.location.hash && state.view !== "overview") {
        switchView("overview");
      }
    };
    window.addEventListener("hashchange", handleHashRoute);
    if (window.location.hash === "#daily-heat") {
      switchView("dailyheat");
    } else {
      switchView("overview");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
