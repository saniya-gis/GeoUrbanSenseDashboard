# GeoUrbanSense — Solapur Urban Environmental Intelligence

Geospatial Assessment of Urban Thermal Dynamics and Morphology for Sustainable Urban Management in Solapur City. An interactive, multi-sensor Web-GIS and 3D urban analytics platform developed for the **Avishkar Innovation Research Platform (2025–2026 Baseline)**.

[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-GitHub_Pages-0F766E?style=flat-square&logo=github)](https://saniya-gis.github.io/GeoUrbanSenseDashboard/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A?style=flat-square)](https://opensource.org/licenses/MIT)
[![Leaflet.js](https://img.shields.io/badge/Mapping-Leaflet.js-199900?style=flat-square)](https://leafletjs.com/)
[![Three.js](https://img.shields.io/badge/3D_WebGL-Three.js-000000?style=flat-square)](https://threejs.org/)
[![Stack](https://img.shields.io/badge/Stack-HTML5_%7C_CSS3_%7C_JavaScript-334155?style=flat-square)](https://github.com/saniya-gis/GeoUrbanSenseDashboard)

---

## Overview & Study Area

**GeoUrbanSense** integrates classified satellite thermal, biophysical, and atmospheric datasets with municipal vector boundaries to evaluate Urban Heat Island (UHI) intensity, urban morphology controls, and airshed baselines across **Solapur, Maharashtra, India** — a rapidly growing semi-arid urban center on the Deccan Plateau.

| Attribute | Value |
| :--- | :--- |
| **Urban Core (SMC)** | Solapur Municipal Corporation — 26 Electoral Wards (Prabhags), 8 Municipal Zones (`180.48 km²`) |
| **Peri-Urban Buffer** | 8 km radius buffer — 82 surrounding villages (`848.76 km²` geodesic perimeter) |
| **Total Study Domain** | `~897.73 km²` |
| **Geographic Center** | `17.6558°N, 75.8882°E` (`17.66°N, 75.89°E`) |
| **Coordinate Reference Systems** | `EPSG:4326` (WGS 84) / `EPSG:3857` (Web Mercator) |
| **Baseline Period** | 2025 Multi-Sensor Composite (Atmospheric indicators: May 2025) |

---

## Key Features & Research Modules

The application is built as a client-side, zero-build, light cartographic single-page Web-GIS platform inspired by Esri ArcGIS Instant Apps and Swiss cartographic design:

- **Overview Dashboard (`Overview`)**: Study area context and objectives, standardized tabular KPI cards, diurnal UHI contrast summary, biophysical seasonal snapshot gauges, top 5 hotspot wards, mapped land-use doughnut chart, and an interactive quick-view map with instant raster and basemap switching.
- **Interactive GIS Map Explorer (`Interactive Map Explorer`)**: Full-screen Leaflet GIS workspace with:
  - **20 switchable 2025 raster layers** (thermal, energy balance, vegetation, built-up, water, and Sentinel-5P gases).
  - **8 vector overlay layers** (26 SMC wards, 8 km buffer, 82 villages, 29 water bodies, streams/Sina River, OSM land use, railways, and roads).
  - **5 basemap styles**: Light Gray Canvas (default), Dark GIS Canvas, Esri Satellite Imagery, OpenStreetMap Street, and Esri Terrain Topo.
  - **Draggable Swipe Compare** for side-by-side raster visual comparison, global opacity slider, live cursor coordinates (`lat/lng/zoom`), scale bar, north arrow, Layer Info metadata drawer, and crisp qualitative legends.
- **3D Solapur City (`3D Solapur City`)**: Interactive **Three.js WebGL** urban model aligned to Solapur's local tangent plane (`17.66°N, 75.89°E`) featuring:
  - **Daylight GIS** (default) and **Dark GIS** studio modes synced with Day/Night UHI overlays.
  - Planar GIS Datum and Subtle Relief modes, smooth orbit camera presets (`Aerial City`, `Urban Core`, `Prabhag 26 Hot`, `Ekruk Cold Sink`, `8 km Buffer`, `Top-Down GIS`).
  - Toggleable 3D ward boundaries, 8 km buffer ring, roads/railways, water bodies, parks/forests, hotspot beacons, and OSM `landuse_23` conceptual massing (explicitly labeled as conceptual, not surveyed heights).
  - Integrated **35-second narrated 2025 GIS Reel** with timeline scrubber, subtitles, fullscreen mode, and browser-side WebM recording.
- **Domain-Specific Analytical Views**:
  - **Thermal Environment & UHI**: Daytime vs Nighttime UHI comparison, relative anomaly histogram (`~995,000` pixels), UTFVI, Albedo, Emissivity, and interactive hotspot/coldspot map.
  - **Urban Morphology**: Seasonal comparisons for NDVI, NDBI, NDWI, SAVI, Albedo, Emissivity, UTFVI, plus an interactive Pearson correlation scatter explorer (82 buffer villages vs 26 SMC wards).
  - **Atmospheric Indicators**: Sentinel-5P TROPOMI column densities for CO, NO₂, SO₂, and O₃ (May 2025) with spatial class distributions and heterogeneity statistics.
  - **Seasonal Analysis**: Synchronized dual Summer vs Winter 2025 Leaflet maps, percentage-point shifts, and sensor resolution availability matrix.
  - **Wards & Hotspots**: Interactive 26-Prabhag choropleth map, Prabhag profile inspector, sortable CSV-exportable tables (26 wards, 82 villages), and a clearly separated **2030 Scenario-Based Projection** module.
  - **Research Methodology & Sustainable Recommendations**: 7-stage pipeline, spectral formulas, dataset limitations audit, 7 evidence-linked mitigation pillars, ward priority matrix, and UN SDG alignment (SDGs 3, 6, 11, 13, 15).
- **Mobile-Responsive Design & Shareable QR Modal**: Collapsible off-canvas navigation drawer (`<= 1024px`), horizontally scrollable map chip bars and header controls, collapsible mobile map legends, touch-friendly Explorer/3D drawers, and a Share Modal featuring `./qr-live.png` linked to the live GitHub Pages deployment.

---

## Key 2025 Baseline Findings

Values below are computed directly from the repository's pre-processed spatial statistics (`data/analytics_data.js`):

| Indicator | Sensor / Resolution | Key 2025 Metric | Notes |
| :--- | :--- | :--- | :--- |
| **Daytime UHI** | Landsat-8/9 (`30.7 m`) | **60.4%** High + Very High (`9.1%` VH) | `92.5%` Mod–VH; `33.7%` of domain pixels `>= +2 °C` above mean |
| **Nighttime UHI** | MODIS Thermal (`~1.03 km`) | **74.1%** High + Very High | `+13.7 pp` higher H+VH share vs daytime (nocturnal heat retention) |
| **UTFVI (Summer)** | Landsat-8/9 (`30.7 m`) | **38.1%** High + Very High (**82.4%** Mod–VH) | Winter: `32.4%` H+VH (`83.9%` Mod–VH) — chronic core stress |
| **NDVI (Summer)** | Landsat-8/9 (`30.7 m`) | **15.3%** High + Very High | Winter/Post-Monsoon rises to `63.9%` H+VH (`+48.6 pp` seasonal green-up) |
| **NO₂ (May 2025)** | Sentinel-5P TROPOMI (`~7 km`) | Mean **35.0 µmol/m²** (`3.5e-5 mol/m²`) | Range `30.0–54.0 µmol/m²` · `n = 29` pixels · `438` passes |
| **CO (May 2025)** | Sentinel-5P TROPOMI (`~7 km`) | Mean **0.0356 mol/m²** | Range `0.0346–0.0364 mol/m²` · `n = 29` pixels · `439` passes |

Additional highlights:
- **Peak Hotspot Ward:** Prabhag 26 ranks #1 in composite thermal stress (`67.4/100`), with `84.0%` Daytime UHI H+VH and `100.0%` Nighttime UHI H+VH.
- **Urban Fabric vs Green Deficit:** Mapped OSM `landuse_23` polygons (`60.94 km²`) show `41.83 km²` residential and `14.57 km²` industrial land versus only `0.50 km²` mapped forest and parks.
- **Relative Thermal Anomaly (`~995k` pixels):** Mean `-0.06 °C`, median `+0.5 °C`, mode `+2.1 °C`, std `3.94 °C`, range `-18.3 °C` to `+9.6 °C` (5th–95th percentile: `-6.5 °C` to `+5.1 °C`).

> **Note on Data Transparency:** Satellite thermal layers represent classified **radiometric Land Surface Temperature (LST) anomalies**, not ground-station 2 m air temperature. Only 2025 composites are included (no raw `°C` GeoTIFFs or 2020–2024 historical imagery). The 2030 module is strictly an illustrative scenario-based projection anchored to 2025 ward baselines. SO₂ (`20.0 µmol/m²`, range `-31.0` to `66.0 µmol/m²`) shows elevated retrieval variance near the TROPOMI detection limit, and O₃ averages `0.1287 mol/m²`.

---

## Data Sources & Sensors

| Source / Platform | Resolution / Grid | Products Included | Period |
| :--- | :--- | :--- | :--- |
| **USGS / NASA Landsat-8/9** | `30.7 m` (`1101 × 1131 px`) | Daytime UHI + Summer/Winter pairs for UTFVI, Albedo, Emissivity, NDVI, NDBI, NDWI, and SAVI (15 rasters total) | 2025 Composites |
| **NASA MODIS Thermal** | `~1.03 km` (`1029 × 1019 m`, `34 × 35 px`) | Nighttime UHI (1 raster) | 2025 Composite |
| **ESA Copernicus Sentinel-5P TROPOMI** | `~7 km` (`7000 × 7347 m`, `6 × 6 px`, `n = 29` valid domain cells) | CO, NO₂, SO₂, O₃ total/tropospheric column densities (4 rasters; 438–439 passes) | May 2025 |
| **SMC & Peri-Urban Administrative Vectors** | Polygon GeoJSON (`.js`) | 26 Electoral Wards (`180.48 km²`), 8 km Buffer (`848.76 km²`), 82 Villages (`844.89 km²`) | 2025–2026 |
| **OpenStreetMap / Base Infrastructure Vectors** | Polygon & Line GeoJSON (`.js`) | Land Use (`230` polys, `60.94 km²`), Roads (`9,497` segs, `2,456.2 km`), Railways (`152` segs, `156.2 km`), Water Bodies (`29` polys, `16.74 km²`), Streams (`36` segs, `142.5 km`) | Current Base |

---

## Repository Structure

```text
GeoUrbanSenseDashboard/
├── css/
│   ├── dashboard.css               # Light cartographic design system & responsive breakpoints
│   ├── fontawesome-all.min.css     # Offline Font Awesome styles
│   ├── leaflet.css                 # Local Leaflet stylesheet
│   └── images/                     # Leaflet marker and control assets
├── data/
│   ├── analytics_data.js           # Pre-computed zonal, raster, histogram & Sentinel-5P stats
│   ├── *.png & *.png.aux.xml       # 20 georeferenced 2025 classification & thermal rasters
│   └── *.js                        # 8 GeoJSON vector datasets (wards, buffer, villages, roads, rail, water, landuse)
├── js/
│   ├── dashboard.js                # Core app controller, Leaflet maps, charts, tables, mobile drawer & QR
│   ├── city3d.js                   # Three.js WebGL 3D Solapur Urban Model engine
│   ├── cinema30s.js                # 35-second narrated 2025 GIS Reel & WebM recorder
│   ├── prediction2030.js           # Separate scenario-based 2030 ward projection module
│   ├── leaflet.js / three.min.js / OrbitControls.js / chart.umd.min.js
│   └── Autolinker.min.js / leaflet-hash.js / qrcode.min.js (bundled offline vendor scripts)
├── legend/                         # 8 static vector layer legend PNG icons
├── webfonts/                       # Offline Font Awesome webfont files (.woff2, .ttf)
├── index.html                      # Single-page application shell (10 modules + modals)
├── qr-live.png                     # Direct QR code linking to the live GitHub Pages site
├── LICENSE                         # MIT License (add to repo root if not yet committed)
└── README.md                       # Project documentation
```

---

## Running Locally

All stylesheets, scripts, fonts, rasters, and GeoJSON layers use relative paths and require no build step or API keys.

### Option 1: Open Directly
Open `index.html` in a modern desktop or mobile browser.

### Option 2: Python Local HTTP Server (Recommended for Full 3D Relief Sampling)
```bash
git clone https://github.com/saniya-gis/GeoUrbanSenseDashboard.git
cd GeoUrbanSenseDashboard
python -m http.server 8080
```
Open `http://127.0.0.1:8080/` in your browser. Serving over HTTP avoids browser `file://` canvas tainting so Three.js terrain relief samples directly from the repository PNG rasters.

### Option 3: VS Code Live Server
Open the project folder in VS Code, right-click `index.html`, and choose **Open with Live Server**.

---

## Author & Citation

**Designed & Developed by:**  
**Saniya Shaikh**  
M.Sc. Geoinformatics, School of Earth Sciences  
Punyashlok Ahilyadevi Holkar Solapur University (PAHSU), Solapur, Maharashtra  
© 2026 Saniya Shaikh

**Plain Text Citation:**
> Shaikh, S. (2026). *GeoUrbanSense: Geospatial Assessment of Urban Thermal Dynamics and Morphology for Sustainable Urban Management in Solapur City*. Avishkar Innovation Research Platform, Punyashlok Ahilyadevi Holkar Solapur University, Solapur. https://saniya-gis.github.io/GeoUrbanSenseDashboard/

**BibTeX:**
```bibtex
@software{shaikh2026geourbansense,
  author       = {Shaikh, Saniya},
  title        = {GeoUrbanSense: Solapur Urban Environmental Intelligence},
  year         = {2026},
  organization = {School of Earth Sciences, Punyashlok Ahilyadevi Holkar Solapur University},
  url          = {https://saniya-gis.github.io/GeoUrbanSenseDashboard/},
  note         = {Avishkar Innovation Research Platform — 2025 Multi-Sensor Baseline}
}
```

### License
Distributed under the **MIT License**. You are free to use, modify, and distribute this software with proper attribution.
