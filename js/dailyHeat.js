/* =========================================================================
 * Avishkar GeoUrbanSense — Daily & Forecast Heat Decision-Support Module
 * Combines live Open-Meteo air-weather forecasts (with offline podium
 * fallback), 2025 satellite LST baselines, historical ward comparisons,
 * and an SMC actionable decision-support matrix.
 * ========================================================================= */
(function () {
  "use strict";

  const API_URL =
    "https://api.open-meteo.com/v1/forecast?latitude=17.6599&longitude=75.9064" +
    "&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,relative_humidity_2m_mean,windspeed_10m_max" +
    "&hourly=temperature_2m,relative_humidity_2m&past_days=1&forecast_days=7&timezone=Asia%2FKolkata";

  const AIR_QUALITY_URL =
    "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=17.6599&longitude=75.9064" +
    "&current=pm10,pm2_5,uv_index,european_aqi&timezone=Asia%2FKolkata";

  const WIND_URL =
    "https://api.open-meteo.com/v1/forecast?latitude=17.6599&longitude=75.9064" +
    "&current=wind_speed_10m,wind_direction_10m&timezone=Asia%2FKolkata";

  function buildOfflineAirQuality() {
    return {
      isLive: false,
      label: "Offline Demo",
      european_aqi: 54,
      pm2_5: 19.4,
      pm10: 42.8,
      uv_index: 6.2
    };
  }

  function degToCompass(deg) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const d = ((Number(deg) || 0) % 360 + 360) % 360;
    return dirs[Math.round(d / 45) % 8];
  }

  function aqiCategory(val) {
    const v = Number(val) || 0;
    if (v <= 40) return { label: "Good", cls: "pill-teal" };
    if (v <= 75) return { label: "Moderate", cls: "pill-amber" };
    return { label: "Poor", cls: "pill-coral" };
  }

  function uvAdvice(uv) {
    const v = Number(uv) || 0;
    if (v >= 8) return "Very High — avoid direct sun 12–3 PM, seek shade.";
    if (v >= 6) return "High — avoid direct sun 12–3 PM & use cap/sunglasses.";
    if (v >= 3) return "Moderate — wear sunglasses & stay hydrated outdoors.";
    return "Low — safe for normal outdoor activity.";
  }

  function pointInRing(lng, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = ((yi > lat) !== (yj > lat)) &&
        (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInFeature(lng, lat, feature) {
    const g = feature && feature.geometry;
    if (!g || !g.coordinates) return false;
    const polys = g.type === "MultiPolygon" ? g.coordinates : [g.coordinates];
    for (let p = 0; p < polys.length; p++) {
      const rings = polys[p];
      if (!rings || !rings[0]) continue;
      if (pointInRing(lng, lat, rings[0])) {
        let inHole = false;
        for (let h = 1; h < rings.length; h++) {
          if (pointInRing(lng, lat, rings[h])) { inHole = true; break; }
        }
        if (!inHole) return true;
      }
    }
    return false;
  }

  function tempToHexColor(tempC) {
    if (tempC >= 33) return "#B91C1C";
    if (tempC >= 30) return "#C2410C";
    if (tempC >= 26.5) return "#D97706";
    if (tempC >= 22) return "#0F766E";
    return "#0369A1";
  }

  function formatHourFull(hr) {
    const h = Math.max(0, Math.min(23, Math.round(hr)));
    if (h === 0) return "12:00 AM";
    if (h === 12) return "12:00 PM";
    return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
  }

  // Realistic late-December / early-January semi-arid Solapur fallback for offline podium use
  function buildOfflineFallback() {
    const dates = [
      "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02",
      "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"
    ];
    const tMax = [31.2, 31.8, 32.1, 31.6, 30.9, 31.4, 32.0, 31.7];
    const tMin = [15.4, 15.8, 16.2, 15.9, 15.1, 15.3, 15.7, 16.0];
    const appMax = [32.0, 32.7, 33.0, 32.4, 31.6, 32.2, 32.9, 32.5];
    const rhMean = [46, 44, 43, 45, 48, 46, 43, 44];
    const windMax = [12.4, 13.8, 14.2, 11.9, 10.6, 12.1, 13.5, 12.8];

    // 24-hour curve for Today (index 24..47 in hourly array matching past_days=1)
    const makeDayCurve = (minT, maxT, baseRh) => {
      const shape = [
        0.10, 0.06, 0.03, 0.00, 0.00, 0.02, 0.08, 0.22,
        0.42, 0.62, 0.78, 0.90, 0.96, 1.00, 0.99, 0.93,
        0.82, 0.66, 0.50, 0.39, 0.31, 0.24, 0.18, 0.13
      ];
      const temps = shape.map((f) => +(minT + (maxT - minT) * f).toFixed(1));
      const rhs = shape.map((f) => Math.round(Math.max(24, Math.min(82, baseRh + (0.55 - f) * 34))));
      return { temps, rhs };
    };

    const hourlyTime = [];
    const hourlyTemp = [];
    const hourlyRh = [];
    dates.forEach((dt, di) => {
      const curve = makeDayCurve(tMin[di], tMax[di], rhMean[di]);
      for (let h = 0; h < 24; h++) {
        hourlyTime.push(`${dt}T${String(h).padStart(2, "0")}:00`);
        hourlyTemp.push(curve.temps[h]);
        hourlyRh.push(curve.rhs[h]);
      }
    });

    return {
      isLive: false,
      label: "Offline Demo Forecast (Solapur Dec 30 – Jan 6)",
      daily: {
        time: dates,
        temperature_2m_max: tMax,
        temperature_2m_min: tMin,
        apparent_temperature_max: appMax,
        relative_humidity_2m_mean: rhMean,
        windspeed_10m_max: windMax
      },
      hourly: {
        time: hourlyTime,
        temperature_2m: hourlyTemp,
        relative_humidity_2m: hourlyRh
      }
    };
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatShortDate(isoStr) {
    if (!isoStr) return "—";
    const parts = isoStr.split("-");
    if (parts.length !== 3) return isoStr;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mIdx = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    return `${day} ${months[mIdx] || ""}`.trim();
  }

  function formatHourLabel(isoDateTime) {
    if (!isoDateTime) return "";
    const hh = parseInt((isoDateTime.split("T")[1] || "0").split(":")[0], 10);
    if (hh === 0) return "12 AM";
    if (hh === 12) return "12 PM";
    return hh < 12 ? `${hh} AM` : `${hh - 12} PM`;
  }

  function heatStatusFromTemp(tempC) {
    if (tempC >= 37) {
      return {
        label: "High Heat Caution",
        cls: "dh-status-high",
        icon: "fa-exclamation-triangle",
        note: "Limit direct afternoon sun exposure and keep drinking water handy."
      };
    }
    if (tempC >= 30.5) {
      return {
        label: "Moderate",
        cls: "dh-status-mod",
        icon: "fa-sun",
        note: "Warm afternoon peak expected; prefer shaded routes during midday."
      };
    }
    return {
      label: "Comfortable",
      cls: "dh-status-cool",
      icon: "fa-check-circle",
      note: "Pleasant outdoor conditions across most wards during the day."
    };
  }

  function computePeakWindow(hourlyTimes, hourlyTemps, todayStartIdx) {
    if (!hourlyTemps || hourlyTemps.length < todayStartIdx + 24) {
      return "1:00 PM – 4:00 PM IST";
    }
    let peakVal = -999;
    let peakHour = 14;
    for (let h = 0; h < 24; h++) {
      const v = hourlyTemps[todayStartIdx + h];
      if (v != null && v > peakVal) {
        peakVal = v;
        peakHour = h;
      }
    }
    const startH = Math.max(10, peakHour - 1);
    const endH = Math.min(18, peakHour + 2);
    const fmtH = (hh) => (hh === 12 ? "12:00 PM" : hh < 12 ? `${hh}:00 AM` : `${hh - 12}:00 PM`);
    return `${fmtH(startH)} – ${fmtH(endH)} IST`;
  }

  function getWardListSorted() {
    const A = window.SOLAPUR_ANALYTICS || {};
    const wards = A.wardStats || [];
    return [...wards].sort((a, b) => parseInt(a.prabhagNo, 10) - parseInt(b.prabhagNo, 10));
  }

  function wardCategory(w) {
    const sc = w ? w.thermalStressScore : 55;
    if (sc >= 62) {
      return {
        label: "Hot Zone",
        pillCls: "pill-coral",
        tip: "Historically high daytime & nighttime heat — avoid midday errands (1–4 PM), stay hydrated, and use shaded streets or cool interiors."
      };
    }
    if (sc >= 53) {
      return {
        label: "Moderate Heat",
        pillCls: "pill-amber",
        tip: "Moderate surface heat buildup — ventilate rooms in the evening, wear light breathable clothing, and seek tree shade after noon."
      };
    }
    return {
      label: "Cool Anchor",
      pillCls: "pill-teal",
      tip: "Relatively cooler microclimate supported by nearby water or vegetation — ideal benchmark area to protect and expand shade corridors."
    };
  }

  class DailyHeatController {
    constructor(opts) {
      this.onToast = (opts && opts.onToast) || function () {};
      this.weatherData = null;
      this.chartMode = "7day"; // "7day" | "hourly"
      this.chartInstance = null;
      this.initialized = false;
      this.selectedWardNo = "26";
      this.map = null;
      this.wardLayer = null;
      this.wardLayersByNo = {};
      this.labelLayer = null;
      this.activeFilter = "all"; // "all" | "hot" | "coolroof" | "greenery"
      this.hotSet = new Set();
      this.coolRoofSet = new Set();
      this.greenerySet = new Set();
      this.cityMeanScore = 56;
      this.airQuality = buildOfflineAirQuality();
      this.windData = { speed: 13.8, dir: 55, isLive: false };
      this.activeHour = 14;
      this.timeSliderActive = false;
      this.timePlayTimer = null;
      this.userLocMarker = null;
    }

    computePrioritySets() {
      const A = window.SOLAPUR_ANALYTICS || {};
      const wards = A.wardStats || [];
      if (wards.length) {
        this.cityMeanScore = wards.reduce((acc, w) => acc + (w.thermalStressScore || 0), 0) / wards.length;
      }
      const hot5 = [...wards].sort((a, b) => b.thermalStressScore - a.thermalStressScore).slice(0, 5);
      const lowAlb = [...wards]
        .filter((w) => w.metrics && w.metrics.albedo_summer_2025 && w.metrics.ndbi_summer_2025)
        .sort((a, b) => a.metrics.albedo_summer_2025.hvh - b.metrics.albedo_summer_2025.hvh)
        .slice(0, 5);
      const lowNdvi = [...wards]
        .filter((w) => w.metrics && w.metrics.ndvi_summer_2025 && w.metrics.ndbi_summer_2025)
        .sort((a, b) => (a.metrics.ndvi_summer_2025.hvh - b.metrics.ndvi_summer_2025.hvh) || (b.metrics.ndbi_summer_2025.hvh - a.metrics.ndbi_summer_2025.hvh))
        .slice(0, 5);
      this.hotSet = new Set(hot5.map((w) => w.prabhagNo));
      this.coolRoofSet = new Set(lowAlb.map((w) => w.prabhagNo));
      this.greenerySet = new Set(lowNdvi.map((w) => w.prabhagNo));
    }

    init() {
      if (this.initialized) {
        this.invalidateMap();
        return;
      }
      this.initialized = true;

      this.computePrioritySets();
      this.populateWardDropdown();
      this.renderSeparationAndSMC();
      this.bindEvents();

      // Immediately render clean offline baseline so screen is never empty, then fetch live APIs
      this.weatherData = buildOfflineFallback();
      this.renderWeatherAll();
      this.renderAirQuality();
      this.renderWindCompass();
      this.initMap();
      this.fetchLiveWeather(false);
      this.fetchAirQuality();
      this.fetchLiveWind();
    }

    invalidateMap() {
      if (this.map) {
        setTimeout(() => {
          try { this.map.invalidateSize(); } catch (_err) {}
        }, 90);
      }
    }

    getTodayFeelsLikeMax() {
      const wd = this.weatherData || buildOfflineFallback();
      const d = wd.daily || {};
      const val = (d.apparent_temperature_max && d.apparent_temperature_max[1] != null)
        ? d.apparent_temperature_max[1]
        : (d.temperature_2m_max ? d.temperature_2m_max[1] : 32.0);
      return Number(val) || 32.0;
    }

    getTodayAirTempAtHour(hr) {
      const wd = this.weatherData || buildOfflineFallback();
      const h = wd.hourly || {};
      const idx = 24 + Math.max(0, Math.min(23, Math.round(hr)));
      if (h.temperature_2m && h.temperature_2m[idx] != null) {
        return Number(h.temperature_2m[idx]);
      }
      return this.getTodayFeelsLikeMax();
    }

    estimateWardFeelAtHour(w, hr) {
      const baseAir = this.getTodayAirTempAtHour(hr);
      const sc = w ? (w.thermalStressScore || this.cityMeanScore) : this.cityMeanScore;
      // Nighttime/morning offset dampened slightly compared to peak afternoon solar heating
      const factor = (hr >= 11 && hr <= 16) ? 1.0 : (hr >= 8 && hr <= 19) ? 0.78 : 0.62;
      const offset = Math.max(-1.8, Math.min(1.8, ((sc - this.cityMeanScore) / 10) * 1.4 * factor));
      return { estC: baseAir + offset, offsetC: offset, baseAir };
    }

    estimateWardPeakFeel(w) {
      if (this.timeSliderActive) {
        return this.estimateWardFeelAtHour(w, this.activeHour);
      }
      const base = this.getTodayFeelsLikeMax();
      const sc = w ? (w.thermalStressScore || this.cityMeanScore) : this.cityMeanScore;
      const offset = Math.max(-1.8, Math.min(1.8, ((sc - this.cityMeanScore) / 10) * 1.4));
      return {
        estC: base + offset,
        offsetC: offset
      };
    }

    recommendedActionForWard(w) {
      if (!w) return "Routine seasonal heat monitoring.";
      if (this.hotSet.has(w.prabhagNo)) {
        return "Tier-1 Heat Action: Continuous alerts, cool shelters & drinking-water kiosks.";
      }
      if (this.coolRoofSet.has(w.prabhagNo)) {
        return "Cool-Roof Priority: Reflective roof coatings, shaded bus stops & market awnings.";
      }
      if (this.greenerySet.has(w.prabhagNo)) {
        return "Long-Term Greenery: Native shade trees (Neem, Karanj, Peepal) & street canopy.";
      }
      if (w.thermalStressScore < 53) {
        return "Preserve Cool Anchor: Protect open green pockets & nearby water-body buffers.";
      }
      return "Moderate Ward: Expand street-tree shade & promote passive roof cooling.";
    }

    stressFillColor(score) {
      if (score >= 63) return "#B91C1C"; // Very High
      if (score >= 59) return "#C2410C"; // High
      if (score >= 55) return "#D97706"; // Moderate
      if (score >= 51) return "#0F766E"; // Low
      return "#0369A1";                  // Very Low
    }

    bindEvents() {
      const sel = document.getElementById("dh-ward-select");
      if (sel) {
        sel.addEventListener("change", () => {
          this.selectWard(sel.value, true, true);
        });
      }

      document.querySelectorAll("[data-dh-filter]").forEach((btn) => {
        if (!btn.dataset.dhFilter) return;
        btn.addEventListener("click", () => {
          this.stopTimePlayback();
          this.timeSliderActive = false;
          this.activeFilter = btn.dataset.dhFilter || "all";
          document.querySelectorAll("[data-dh-filter]").forEach((b) => {
            if (!b.dataset.dhFilter) return;
            b.classList.toggle("active", b.dataset.dhFilter === this.activeFilter);
          });
          this.updateMapStyles();
          this.renderMapLegend();
        });
      });

      const locateBtn = document.getElementById("dh-locate-ward");
      if (locateBtn) {
        locateBtn.addEventListener("click", () => this.locateMyWard());
      }

      const timeSlider = document.getElementById("dh-time-slider");
      const timePlayBtn = document.getElementById("dh-time-play");
      if (timeSlider) {
        timeSlider.addEventListener("input", () => {
          this.stopTimePlayback();
          this.setActiveHour(Number(timeSlider.value), true);
        });
      }
      if (timePlayBtn) {
        timePlayBtn.addEventListener("click", () => this.toggleTimePlayback());
      }

      const resetBtn = document.getElementById("dh-map-reset");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          if (this.map && this.wardLayer) {
            this.map.fitBounds(this.wardLayer.getBounds(), { padding: [18, 18] });
          }
        });
      }

      const btn7 = document.getElementById("dh-mode-7day");
      const btnHr = document.getElementById("dh-mode-hourly");
      if (btn7 && btnHr) {
        btn7.addEventListener("click", () => {
          this.chartMode = "7day";
          btn7.classList.add("active");
          btnHr.classList.remove("active");
          this.renderWeatherChart();
        });
        btnHr.addEventListener("click", () => {
          this.chartMode = "hourly";
          btnHr.classList.add("active");
          btn7.classList.remove("active");
          this.renderWeatherChart();
        });
      }

      const refreshBtn = document.getElementById("dh-refresh-weather");
      const headerRefreshBtn = document.getElementById("dh-header-refresh");
      const triggerAllRefresh = () => {
        this.fetchLiveWeather(true);
        this.fetchAirQuality();
        this.fetchLiveWind();
      };
      if (refreshBtn) refreshBtn.addEventListener("click", triggerAllRefresh);
      if (headerRefreshBtn) headerRefreshBtn.addEventListener("click", triggerAllRefresh);
    }

    formatIstNow() {
      try {
        return new Date().toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false
        });
      } catch (_err) {
        const dt = new Date();
        return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
      }
    }

    updateLiveTimestamp(isLive) {
      const pill = document.getElementById("dh-updated-pill");
      const txt = document.getElementById("dh-updated-text");
      if (!txt || !pill) return;
      if (isLive) {
        pill.className = "pill pill-teal mono dh-updated-pill";
        txt.textContent = `Updated: ${this.formatIstNow()} IST`;
      } else {
        pill.className = "pill pill-amber mono dh-updated-pill";
        txt.textContent = "Offline Demo";
      }
    }

    renderSmartAdvisory() {
      const textEl = document.getElementById("dh-smart-advisory-text");
      const wrapEl = document.getElementById("dh-smart-advisory");
      if (!textEl || !wrapEl) return;

      const wd = this.weatherData || buildOfflineFallback();
      const d = wd.daily || {};
      const feels = this.getTodayFeelsLikeMax();
      const uv = this.airQuality && this.airQuality.uv_index != null ? Number(this.airQuality.uv_index) : 6.0;
      const peakWin = computePeakWindow(wd.hourly && wd.hourly.time, wd.hourly && wd.hourly.temperature_2m, 24);
      const tMin = d.temperature_2m_min && d.temperature_2m_min[1] != null ? Number(d.temperature_2m_min[1]).toFixed(0) : "16";

      let cls = "dh-advisory-strip";
      let icon = "fa-sun";
      let msg = "";
      if (feels >= 37) {
        cls = "dh-advisory-strip high";
        icon = "fa-exclamation-triangle";
        msg = `High heat advisory: today feels up to ${feels.toFixed(1)} °C (UV ${uv.toFixed(1)}). Avoid direct sun during ${peakWin} and drink water frequently.`;
      } else if (feels >= 30.5 || uv >= 6) {
        cls = "dh-advisory-strip mod";
        icon = "fa-sun";
        msg = `Cool morning (~${tMin} °C); warm peak (${feels.toFixed(1)} °C feels-like, UV ${uv.toFixed(1)}) during ${peakWin} — stay hydrated & prefer shaded routes 12–3 PM.`;
      } else {
        cls = "dh-advisory-strip cool";
        icon = "fa-check-circle";
        msg = `Comfortable day ahead (~${tMin}–${feels.toFixed(0)} °C feels-like, UV ${uv.toFixed(1)}) — pleasant morning and evening outdoor conditions across Solapur.`;
      }
      wrapEl.className = cls;
      const icEl = wrapEl.querySelector("i");
      if (icEl) icEl.className = `fas ${icon}`;
      textEl.textContent = msg;
    }

    setActiveHour(hr, activate) {
      this.activeHour = Math.max(6, Math.min(22, Math.round(hr)));
      if (activate) {
        this.timeSliderActive = true;
        this.activeFilter = "all";
        document.querySelectorAll("[data-dh-filter]").forEach((b) => {
          if (!b.dataset.dhFilter) return;
          b.classList.toggle("active", b.dataset.dhFilter === "all");
        });
      }
      const slider = document.getElementById("dh-time-slider");
      if (slider) slider.value = String(this.activeHour);
      const readout = document.getElementById("dh-time-readout");
      if (readout) readout.textContent = formatHourFull(this.activeHour);
      const tempPill = document.getElementById("dh-time-temp");
      if (tempPill) tempPill.textContent = `${this.getTodayAirTempAtHour(this.activeHour).toFixed(1)} °C air`;

      this.updateMapStyles();
      this.renderMapLegend();

      const curLayer = this.wardLayersByNo && this.wardLayersByNo[this.selectedWardNo];
      if (curLayer && curLayer.isPopupOpen && curLayer.isPopupOpen()) {
        const w = getWardListSorted().find((x) => x.prabhagNo === this.selectedWardNo);
        if (w) curLayer.setPopupContent(this.buildWardPopupHtml(w));
      }
    }

    toggleTimePlayback() {
      if (this.timePlayTimer) {
        this.stopTimePlayback();
        return;
      }
      if (this.activeHour >= 22) this.activeHour = 6;
      this.timeSliderActive = true;
      const playBtn = document.getElementById("dh-time-play");
      if (playBtn) playBtn.innerHTML = `<i class="fas fa-pause"></i><span>Pause</span>`;
      this.setActiveHour(this.activeHour, true);
      this.timePlayTimer = setInterval(() => {
        if (this.activeHour >= 22) {
          this.stopTimePlayback();
          return;
        }
        this.setActiveHour(this.activeHour + 1, true);
      }, 650);
    }

    stopTimePlayback() {
      if (this.timePlayTimer) {
        clearInterval(this.timePlayTimer);
        this.timePlayTimer = null;
      }
      const playBtn = document.getElementById("dh-time-play");
      if (playBtn) playBtn.innerHTML = `<i class="fas fa-play"></i><span>Play Today's Heat</span>`;
    }

    locateMyWard() {
      if (!navigator.geolocation) {
        this.onToast("Geolocation is not supported in this browser.", "warn");
        return;
      }
      const btn = document.getElementById("dh-locate-ward");
      if (btn) btn.disabled = true;
      this.onToast("Checking your location inside Solapur…");

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (btn) btn.disabled = false;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (this.map) {
            if (this.userLocMarker) this.map.removeLayer(this.userLocMarker);
            this.userLocMarker = L.circleMarker([lat, lng], {
              radius: 7,
              color: "#FFFFFF",
              weight: 2.2,
              fillColor: "#0369A1",
              fillOpacity: 0.95
            }).bindTooltip("Your Location", { direction: "top" }).addTo(this.map);
          }

          const features = (window.json_solapur_wards_2026_27 && window.json_solapur_wards_2026_27.features) || [];
          const hit = features.find((f) => pointInFeature(lng, lat, f));
          if (hit) {
            const p = hit.properties || {};
            const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
            this.selectWard(no, true, true, false);
            this.onToast(`Located inside Prabhag ${no}!`);
          } else {
            this.onToast("You appear to be outside Solapur's 26-Prabhag boundary.", "warn");
          }
        },
        () => {
          if (btn) btn.disabled = false;
          this.onToast("Location access denied or unavailable — select a Prabhag manually.", "warn");
        },
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 }
      );
    }

    async fetchAirQuality() {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;
      try {
        const res = await fetch(AIR_QUALITY_URL, controller ? { signal: controller.signal } : undefined);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const cur = json && json.current;
        if (!cur || cur.european_aqi == null) throw new Error("Missing AQ data");
        this.airQuality = {
          isLive: true,
          label: "Live Open-Meteo AQ",
          european_aqi: cur.european_aqi,
          pm2_5: cur.pm2_5,
          pm10: cur.pm10,
          uv_index: cur.uv_index
        };
      } catch (_err) {
        this.airQuality = buildOfflineAirQuality();
      } finally {
        if (timer) clearTimeout(timer);
        this.renderAirQuality();
        this.renderSmartAdvisory();
      }
    }

    renderAirQuality() {
      const aq = this.airQuality || buildOfflineAirQuality();
      const srcEl = document.getElementById("dh-aqi-source");
      if (srcEl) {
        srcEl.className = aq.isLive ? "pill pill-teal mono" : "pill pill-amber mono";
        srcEl.textContent = aq.isLive ? "Live Air Quality API" : "Offline Demo";
      }
      const grid = document.getElementById("dh-aqi-grid");
      if (!grid) return;
      const cat = aqiCategory(aq.european_aqi);
      const uvNum = aq.uv_index != null ? Number(aq.uv_index).toFixed(1) : "—";
      grid.innerHTML = `
        <div class="dh-aq-tile">
          <div class="dh-aq-lbl">European AQI</div>
          <div class="dh-aq-val-row">
            <strong class="mono">${Math.round(aq.european_aqi)}</strong>
            <span class="pill ${cat.cls}">${cat.label}</span>
          </div>
          <div class="dh-aq-sub">Solapur ambient air index</div>
        </div>
        <div class="dh-aq-tile">
          <div class="dh-aq-lbl">PM2.5 Fine Particles</div>
          <div class="dh-aq-val-row"><strong class="mono">${Number(aq.pm2_5).toFixed(1)}</strong><span class="dh-aq-unit">µg/m³</span></div>
          <div class="dh-aq-sub">Respirable urban dust</div>
        </div>
        <div class="dh-aq-tile">
          <div class="dh-aq-lbl">PM10 Coarse Dust</div>
          <div class="dh-aq-val-row"><strong class="mono">${Number(aq.pm10).toFixed(1)}</strong><span class="dh-aq-unit">µg/m³</span></div>
          <div class="dh-aq-sub">Road &amp; dry-soil particulates</div>
        </div>
        <div class="dh-aq-tile">
          <div class="dh-aq-lbl">UV Index</div>
          <div class="dh-aq-val-row"><strong class="mono">${uvNum}</strong><span class="pill ${Number(aq.uv_index) >= 6 ? "pill-amber" : "pill-teal"}">${Number(aq.uv_index) >= 6 ? "High" : Number(aq.uv_index) >= 3 ? "Moderate" : "Low"}</span></div>
          <div class="dh-aq-sub">${escapeHtml(uvAdvice(aq.uv_index))}</div>
        </div>`;
    }

    async fetchLiveWind() {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;
      try {
        const res = await fetch(WIND_URL, controller ? { signal: controller.signal } : undefined);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const cur = json && json.current;
        if (cur && cur.wind_speed_10m != null) {
          this.windData = {
            speed: Number(cur.wind_speed_10m),
            dir: Number(cur.wind_direction_10m || 55),
            isLive: true
          };
        }
      } catch (_err) {
        const wd = this.weatherData || buildOfflineFallback();
        const fallbackSpd = (wd.daily && wd.daily.windspeed_10m_max && wd.daily.windspeed_10m_max[1]) || 13.8;
        this.windData = { speed: Number(fallbackSpd), dir: 55, isLive: false };
      } finally {
        if (timer) clearTimeout(timer);
        this.renderWindCompass();
      }
    }

    renderWindCompass() {
      const w = this.windData || { speed: 13.8, dir: 55 };
      const valEl = document.getElementById("dh-wind-val");
      if (valEl) {
        valEl.textContent = `${w.speed.toFixed(1)} km/h · ${degToCompass(w.dir)}`;
      }
      const arrowEl = document.getElementById("dh-wind-arrow");
      if (arrowEl) {
        arrowEl.style.transform = `rotate(${Math.round(w.dir)}deg)`;
      }
    }

    buildWardPopupHtml(w) {
      if (!w) return "";
      const est = this.estimateWardPeakFeel(w);
      const offSign = est.offsetC >= 0 ? "+" : "";
      const m = w.metrics || {};
      const dayH = m.day_uhi_2025 ? `${m.day_uhi_2025.hvh.toFixed(1)}%` : "—";
      const nightH = m.night_uhi_2025 ? `${m.night_uhi_2025.hvh.toFixed(1)}%` : "—";
      const ndviH = m.ndvi_summer_2025 ? `${m.ndvi_summer_2025.hvh.toFixed(1)}%` : "—";
      const action = this.recommendedActionForWard(w);
      const estLbl = this.timeSliderActive
        ? `Est. Feel (${formatHourFull(this.activeHour)})`
        : "Est. Today's Peak Feel";
      return `
        <div class="popup-hdr">${escapeHtml(w.label)}<small>Rank #${w.rank} of 26 · Stress ${w.thermalStressScore}/100</small></div>
        <div class="popup-body">
          <div class="popup-kv"><span>Day / Night UHI H+VH</span><span>${dayH} / ${nightH}</span></div>
          <div class="popup-kv"><span>NDVI Summer H+VH</span><span>${ndviH}</span></div>
          <div class="popup-kv"><span>${estLbl}</span><span style="color:#B91C1C;">${est.estC.toFixed(1)} °C (${offSign}${est.offsetC.toFixed(1)})</span></div>
          <div class="dh-pop-note">Hourly Estimated Ward Feel (Open-Meteo + 2025 UHI Offset).</div>
          <div class="dh-pop-action"><strong>SMC Action:</strong> ${escapeHtml(action)}</div>
        </div>`;
    }

    initMap() {
      const mapEl = document.getElementById("dh-wards-map");
      if (!mapEl || !window.L || !window.json_solapur_wards_2026_27 || this.map) return;

      this.map = L.map("dh-wards-map", {
        center: [17.664, 75.908],
        zoom: 12,
        minZoom: 10,
        maxZoom: 17,
        scrollWheelZoom: true
      });
      this.map.createPane("dh_base").style.zIndex = 200;
      this.map.createPane("dh_buf").style.zIndex = 415;
      this.map.createPane("dh_poly").style.zIndex = 435;
      this.map.createPane("dh_lbl").style.zIndex = 460;

      // Crisp Light Gray Cartographic Basemap (Esri Positron-style neutral canvas)
      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 16,
          pane: "dh_base",
          attribution: "Tiles &copy; Esri Light Gray Canvas"
        }
      ).addTo(this.map);

      L.control.scale({ imperial: false, maxWidth: 130 }).addTo(this.map);

      // Subtle 8 km buffer reference outline
      if (window.json_buffer8output_2__export_output_2_29) {
        L.geoJSON(window.json_buffer8output_2__export_output_2_29, {
          pane: "dh_buf",
          interactive: false,
          style: () => ({ color: "#0F766E", weight: 1.8, dashArray: "6,5", opacity: 0.72, fillOpacity: 0 })
        }).addTo(this.map);
      }

      const wards = getWardListSorted();
      const byNo = {};
      wards.forEach((w) => { byNo[w.prabhagNo] = w; });
      this.wardLayersByNo = {};

      this.wardLayer = L.geoJSON(window.json_solapur_wards_2026_27, {
        pane: "dh_poly",
        onEachFeature: (f, layer) => {
          const p = f.properties || {};
          const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
          const w = byNo[no];
          this.wardLayersByNo[no] = layer;
          layer.bindTooltip(() => {
            if (!w) return `Prabhag ${no}`;
            const est = this.estimateWardPeakFeel(w);
            return `P${no} · Score ${w.thermalStressScore} · Est. ${est.estC.toFixed(1)} °C`;
          }, { sticky: true });
          layer.bindPopup(() => this.buildWardPopupHtml(w), { maxWidth: 290 });
          layer.on("click", () => {
            this.selectWard(no, false, false);
          });
        }
      }).addTo(this.map);

      // Clean permanent ward number labels
      this.labelLayer = L.layerGroup();
      wards.forEach((w) => {
        if (!w.centroid) return;
        const icon = L.divIcon({
          className: "ward-num-label",
          html: `<span>P${escapeHtml(w.prabhagNo)}</span>`,
          iconSize: [28, 16],
          iconAnchor: [14, 8]
        });
        L.marker(w.centroid, { icon, interactive: false, pane: "dh_lbl" }).addTo(this.labelLayer);
      });
      this.labelLayer.addTo(this.map);

      this.updateMapStyles();
      this.renderMapLegend();
      this.map.fitBounds(this.wardLayer.getBounds(), { padding: [18, 18] });
      this.invalidateMap();
    }

    updateMapStyles() {
      if (!this.wardLayer) return;
      const byNo = {};
      getWardListSorted().forEach((w) => { byNo[w.prabhagNo] = w; });
      const fMode = this.activeFilter;

      this.wardLayer.eachLayer((layer) => {
        const p = (layer.feature && layer.feature.properties) || {};
        const no = String(p.Prabhag_No || p.Prabhag_Na || "").padStart(2, "0");
        const w = byNo[no];
        const sc = w ? w.thermalStressScore : 55;
        const isSelected = no === this.selectedWardNo;

        let matches = true;
        let fillCol = this.timeSliderActive && fMode === "all"
          ? tempToHexColor(this.estimateWardFeelAtHour(w, this.activeHour).estC)
          : this.stressFillColor(sc);
        if (fMode === "hot") {
          matches = this.hotSet.has(no);
          if (matches) fillCol = "#B91C1C";
        } else if (fMode === "coolroof") {
          matches = this.coolRoofSet.has(no);
          if (matches) fillCol = "#D97706";
        } else if (fMode === "greenery") {
          matches = this.greenerySet.has(no);
          if (matches) fillCol = "#047857";
        }

        layer.setStyle({
          color: isSelected ? "#0F172A" : (matches ? "#FFFFFF" : "#CBD5E1"),
          weight: isSelected ? 3.2 : (matches ? 1.3 : 0.8),
          fillColor: matches ? fillCol : "#CBD5E1",
          fillOpacity: isSelected ? 0.88 : (matches ? 0.72 : 0.22)
        });
        if (isSelected) layer.bringToFront();
      });
    }

    renderMapLegend() {
      const leg = document.getElementById("dh-map-legend");
      if (!leg) return;
      let title = "Thermal Stress (26 Wards)";
      let rows = [
        ["#0369A1", "Very Low (< 51)"],
        ["#0F766E", "Low (51 – 55)"],
        ["#D97706", "Moderate (55 – 59)"],
        ["#C2410C", "High (59 – 63)"],
        ["#B91C1C", "Very High (≥ 63)"]
      ];
      let meta = "Historical 2025 score · Click ward";
      if (this.timeSliderActive && this.activeFilter === "all") {
        title = `Est. Ward Feel · ${formatHourFull(this.activeHour)}`;
        rows = [
          ["#0369A1", "< 22 °C (Cool)"],
          ["#0F766E", "22 – 26.5 °C"],
          ["#D97706", "26.5 – 30 °C"],
          ["#C2410C", "30 – 33 °C"],
          ["#B91C1C", "≥ 33 °C (Hot)"]
        ];
        meta = "Open-Meteo + 2025 UHI Offset";
      } else if (this.activeFilter === "hot") {
        title = "Tier-1 Hot Zones";
        rows = [["#B91C1C", "Persistent High Day+Night UHI"], ["#CBD5E1", "Other Wards"]];
        meta = "Top 5 priority wards";
      } else if (this.activeFilter === "coolroof") {
        title = "Cool-Roof Priority";
        rows = [["#D97706", "Dense / Lowest Albedo"], ["#CBD5E1", "Other Wards"]];
        meta = "Reflective coating & shade";
      } else if (this.activeFilter === "greenery") {
        title = "Long-Term Greenery";
        rows = [["#047857", "Lowest NDVI / High NDBI"], ["#CBD5E1", "Other Wards"]];
        meta = "Native shade tree corridors";
      }
      leg.innerHTML =
        `<div class="legend-title"><span>${escapeHtml(title)}</span></div>` +
        `<div class="legend-meta">${escapeHtml(meta)}</div>` +
        rows.map(([c, lbl]) => `<div class="legend-row"><span class="legend-swatch-label"><span class="legend-swatch" style="background:${c};"></span>${escapeHtml(lbl)}</span></div>`).join("");
    }

    selectWard(prabhagNo, zoomTo, openPopup, scrollIntoView) {
      const pno = String(prabhagNo || "").padStart(2, "0");
      this.selectedWardNo = pno;

      const sel = document.getElementById("dh-ward-select");
      if (sel && sel.value !== pno) sel.value = pno;

      this.renderCitizenWardTip();
      this.updateMapStyles();

      if (scrollIntoView) {
        const card = document.getElementById("dh-map-card");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      const layer = this.wardLayersByNo[pno];
      if (this.map && layer) {
        if (zoomTo) {
          this.map.fitBounds(layer.getBounds(), { padding: [36, 36], maxZoom: 14 });
        }
        if (openPopup) {
          setTimeout(() => {
            try { layer.openPopup(); } catch (_err) {}
          }, zoomTo ? 220 : 40);
        }
      }
    }

    populateWardDropdown() {
      const sel = document.getElementById("dh-ward-select");
      if (!sel) return;
      const wards = getWardListSorted();
      sel.innerHTML = wards
        .map((w) => `<option value="${escapeHtml(w.prabhagNo)}">${escapeHtml(w.label)} (Score ${w.thermalStressScore})</option>`)
        .join("");
      const hasDefault = wards.some((w) => w.prabhagNo === this.selectedWardNo);
      if (hasDefault) sel.value = this.selectedWardNo;
      else if (wards[0]) {
        this.selectedWardNo = wards[0].prabhagNo;
        sel.value = this.selectedWardNo;
      }
      this.renderCitizenWardTip();
    }

    renderCitizenWardTip() {
      const out = document.getElementById("dh-ward-tip");
      if (!out) return;
      const wards = getWardListSorted();
      const w = wards.find((x) => x.prabhagNo === this.selectedWardNo) || wards[0];
      if (!w) return;
      const cat = wardCategory(w);
      const dayH = w.metrics && w.metrics.day_uhi_2025 ? w.metrics.day_uhi_2025.hvh.toFixed(1) : "—";
      const nightH = w.metrics && w.metrics.night_uhi_2025 ? w.metrics.night_uhi_2025.hvh.toFixed(1) : "—";
      out.innerHTML = `
        <div class="dh-tip-head">
          <span class="pill ${cat.pillCls}">${cat.label}</span>
          <span class="mono dh-tip-stats">Rank #${w.rank}/26 · Day UHI ${dayH}% · Night ${nightH}%</span>
        </div>
        <p class="dh-tip-text">${escapeHtml(cat.tip)}</p>`;
    }

    async fetchLiveWeather(notifyUser) {
      const badge = document.getElementById("dh-source-badge");
      const refreshBtn = document.getElementById("dh-refresh-weather");
      if (refreshBtn) refreshBtn.disabled = true;
      if (badge) {
        badge.className = "pill pill-muted";
        badge.innerHTML = `<i class="fas fa-sync fa-spin"></i> Loading Open-Meteo…`;
      }

      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

      try {
        const res = await fetch(API_URL, controller ? { signal: controller.signal } : undefined);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json || !json.daily || !Array.isArray(json.daily.time) || json.daily.time.length < 3) {
          throw new Error("Incomplete forecast payload");
        }
        this.weatherData = {
          isLive: true,
          label: "Live Open-Meteo API · Updated for Solapur",
          daily: json.daily,
          hourly: json.hourly || { time: [], temperature_2m: [], relative_humidity_2m: [] }
        };
        this.renderWeatherAll();
        if (notifyUser) this.onToast("Live Solapur weather forecast updated from Open-Meteo.");
      } catch (_err) {
        this.weatherData = buildOfflineFallback();
        this.renderWeatherAll();
        if (notifyUser) this.onToast("Offline or API unreachable — showing clearly labeled Demo Forecast.", "warn");
      } finally {
        if (timer) clearTimeout(timer);
        if (refreshBtn) refreshBtn.disabled = false;
      }
    }

    renderWeatherAll() {
      const wd = this.weatherData || buildOfflineFallback();
      const d = wd.daily;
      const h = wd.hourly;

      const badge = document.getElementById("dh-source-badge");
      if (badge) {
        badge.className = wd.isLive ? "pill pill-teal" : "pill pill-amber";
        badge.innerHTML = wd.isLive
          ? `<i class="fas fa-broadcast-tower"></i> Live Open-Meteo API`
          : `<i class="fas fa-clock"></i> ${escapeHtml(wd.label)}`;
      }
      this.updateLiveTimestamp(wd.isLive);
      this.renderSmartAdvisory();

      const noticeEl = document.getElementById("dh-chart-source-note");
      if (noticeEl) {
        noticeEl.textContent = wd.isLive
          ? "Source: Open-Meteo Forecast API (Solapur 17.66°N, 75.91°E · Asia/Kolkata)"
          : "Offline Demo Forecast (Solapur Dec 30 – Jan 6) — shown automatically when offline or API is unreachable.";
      }

      // Today = index 1 (past_days=1 returns [Yesterday, Today, Tomorrow, ...])
      const todayIdx = 1;
      const todayAppMax = d.apparent_temperature_max[todayIdx] != null
        ? d.apparent_temperature_max[todayIdx]
        : d.temperature_2m_max[todayIdx];
      const st = heatStatusFromTemp(Number(todayAppMax));

      const statusEl = document.getElementById("dh-today-status");
      if (statusEl) {
        statusEl.className = `dh-status-badge ${st.cls}`;
        statusEl.innerHTML = `<i class="fas ${st.icon}"></i><span>${st.label}</span>`;
      }
      const statusSub = document.getElementById("dh-today-status-sub");
      if (statusSub) {
        statusSub.textContent = `Today feels like ${Number(todayAppMax).toFixed(1)} °C · ${st.note}`;
      }

      const peakEl = document.getElementById("dh-peak-window");
      if (peakEl) {
        peakEl.textContent = computePeakWindow(h.time, h.temperature_2m, 24);
      }

      // 3 Highlight KPI Cards: Yesterday, Today, Tomorrow
      const kpiHost = document.getElementById("dh-weather-kpis");
      if (kpiHost) {
        const cards = [
          { idx: 0, tag: "Yesterday", fallbackDate: "30 Dec", highlight: false },
          { idx: 1, tag: "Today", fallbackDate: "31 Dec", highlight: true },
          { idx: 2, tag: "Tomorrow Forecast", fallbackDate: "1 Jan", highlight: false }
        ];
        kpiHost.innerHTML = cards.map((c) => {
          const dtLbl = d.time[c.idx] ? formatShortDate(d.time[c.idx]) : c.fallbackDate;
          const tMax = d.temperature_2m_max[c.idx] != null ? `${Number(d.temperature_2m_max[c.idx]).toFixed(1)} °C` : "—";
          const tMin = d.temperature_2m_min[c.idx] != null ? `${Number(d.temperature_2m_min[c.idx]).toFixed(1)} °C` : "—";
          const feels = d.apparent_temperature_max[c.idx] != null ? `${Number(d.apparent_temperature_max[c.idx]).toFixed(1)} °C` : "—";
          const rh = d.relative_humidity_2m_mean && d.relative_humidity_2m_mean[c.idx] != null
            ? `${Math.round(d.relative_humidity_2m_mean[c.idx])}%` : "—";
          const wind = d.windspeed_10m_max && d.windspeed_10m_max[c.idx] != null
            ? `${Number(d.windspeed_10m_max[c.idx]).toFixed(1)} km/h` : "—";
          return `
            <div class="card dh-day-card ${c.highlight ? "dh-day-today" : ""}">
              <div class="dh-day-top">
                <span class="dh-day-tag">${c.tag}</span>
                <span class="pill ${c.highlight ? "pill-teal" : "pill-muted"} mono">${escapeHtml(dtLbl)}</span>
              </div>
              <div class="dh-day-temps">
                <div>
                  <span class="dh-temp-lbl">Max Temp</span>
                  <div class="dh-temp-max mono">${tMax}</div>
                </div>
                <div class="dh-temp-div"></div>
                <div>
                  <span class="dh-temp-lbl">Min Temp</span>
                  <div class="dh-temp-min mono">${tMin}</div>
                </div>
              </div>
              <div class="dh-day-meta">
                <div><i class="fas fa-thermometer-full"></i><span>Feels Like</span><strong class="mono">${feels}</strong></div>
                <div><i class="fas fa-tint"></i><span>Humidity</span><strong class="mono">${rh}</strong></div>
                <div><i class="fas fa-compass"></i><span>Max Wind</span><strong class="mono">${wind}</strong></div>
              </div>
            </div>`;
        }).join("");
      }

      this.renderWeatherChart();
      // Refresh open popup content if live Open-Meteo updated
      const curLayer = this.wardLayersByNo && this.wardLayersByNo[this.selectedWardNo];
      if (curLayer && curLayer.isPopupOpen && curLayer.isPopupOpen()) {
        const wards = getWardListSorted();
        const w = wards.find((x) => x.prabhagNo === this.selectedWardNo);
        if (w) curLayer.setPopupContent(this.buildWardPopupHtml(w));
      }
    }

    renderWeatherChart() {
      const canvas = document.getElementById("dh-forecast-chart");
      if (!canvas || !window.Chart || !this.weatherData) return;

      if (this.chartInstance) {
        this.chartInstance.destroy();
        this.chartInstance = null;
      }

      const d = this.weatherData.daily;
      const h = this.weatherData.hourly;
      const titleEl = document.getElementById("dh-chart-title");
      const subEl = document.getElementById("dh-chart-sub");

      if (this.chartMode === "hourly" && h && Array.isArray(h.temperature_2m) && h.temperature_2m.length >= 48) {
        if (titleEl) titleEl.textContent = "Today's Hourly Temperature & Humidity Curve";
        if (subEl) subEl.textContent = `24-hour diurnal air temperature (°C) and relative humidity (%) · ${formatShortDate(d.time[1])}`;
        const sliceT = h.time.slice(24, 48).map(formatHourLabel);
        const sliceTemp = h.temperature_2m.slice(24, 48);
        const sliceRh = (h.relative_humidity_2m || []).slice(24, 48);

        this.chartInstance = new Chart(canvas, {
          type: "line",
          data: {
            labels: sliceT,
            datasets: [
              {
                label: "Air Temp (°C)",
                data: sliceTemp,
                borderColor: "#C2410C",
                backgroundColor: "rgba(194, 65, 12, 0.10)",
                borderWidth: 2.2,
                pointRadius: 2.5,
                tension: 0.35,
                fill: true,
                yAxisID: "y"
              },
              {
                label: "Humidity (%)",
                data: sliceRh,
                borderColor: "#0369A1",
                backgroundColor: "transparent",
                borderWidth: 1.8,
                borderDash: [4, 3],
                pointRadius: 1.8,
                tension: 0.35,
                yAxisID: "y1"
              }
            ]
          },
          options: {
            interaction: { mode: "index", intersect: false },
            scales: {
              y: { title: { display: true, text: "Temperature (°C)" } },
              y1: {
                position: "right",
                grid: { drawOnChartArea: false },
                min: 0,
                max: 100,
                title: { display: true, text: "Humidity (%)" }
              }
            }
          }
        });
        return;
      }

      // Default: 7-day forecast trend (includes Yesterday -> next 6-7 days)
      if (titleEl) titleEl.textContent = "7-Day Air Temperature Trend (Max / Min / Feels-Like)";
      if (subEl) subEl.textContent = "Daily air temperature forecast (2 m height) in °C — past day + 7-day outlook";

      this.chartInstance = new Chart(canvas, {
        type: "line",
        data: {
          labels: d.time.map(formatShortDate),
          datasets: [
            {
              label: "Max Temp (°C)",
              data: d.temperature_2m_max,
              borderColor: "#B91C1C",
              backgroundColor: "rgba(185, 28, 28, 0.08)",
              borderWidth: 2.2,
              pointRadius: 3.5,
              tension: 0.3,
              fill: false
            },
            {
              label: "Feels-Like Max (°C)",
              data: d.apparent_temperature_max,
              borderColor: "#B45309",
              borderWidth: 2,
              borderDash: [5, 4],
              pointRadius: 3,
              tension: 0.3,
              fill: false
            },
            {
              label: "Min Temp (°C)",
              data: d.temperature_2m_min,
              borderColor: "#0F766E",
              backgroundColor: "rgba(15, 118, 110, 0.08)",
              borderWidth: 2,
              pointRadius: 3,
              tension: 0.3,
              fill: false
            }
          ]
        },
        options: {
          interaction: { mode: "index", intersect: false },
          scales: {
            y: { title: { display: true, text: "Temperature (°C)" } }
          }
        }
      });
    }

    renderSeparationAndSMC() {
      const A = window.SOLAPUR_ANALYTICS || {};
      const wards = A.wardStats || [];

      const hot5 = [...wards].sort((a, b) => b.thermalStressScore - a.thermalStressScore).slice(0, 5);
      const cool5 = [...wards].sort((a, b) => a.thermalStressScore - b.thermalStressScore).slice(0, 5);

      const lowAlbedo = [...wards]
        .filter((w) => w.metrics && w.metrics.albedo_summer_2025 && w.metrics.ndbi_summer_2025)
        .sort((a, b) => a.metrics.albedo_summer_2025.hvh - b.metrics.albedo_summer_2025.hvh)
        .slice(0, 5);

      const lowNdvi = [...wards]
        .filter((w) => w.metrics && w.metrics.ndvi_summer_2025 && w.metrics.ndbi_summer_2025)
        .sort((a, b) => (a.metrics.ndvi_summer_2025.hvh - b.metrics.ndvi_summer_2025.hvh) || (b.metrics.ndbi_summer_2025.hvh - a.metrics.ndbi_summer_2025.hvh))
        .slice(0, 5);

      // 3-Way Scientific Separation Grid
      const sepHost = document.getElementById("dh-separation-grid");
      if (sepHost) {
        const hotTags = hot5.map((w) => `<span class="pill pill-coral mono">P${escapeHtml(w.prabhagNo)} (${w.thermalStressScore})</span>`).join("");
        const coolTags = cool5.map((w) => `<span class="pill pill-teal mono">P${escapeHtml(w.prabhagNo)} (${w.thermalStressScore})</span>`).join("");

        sepHost.innerHTML = `
          <div class="card dh-sep-card dh-sep-air">
            <div class="dh-sep-icon blue"><i class="fas fa-sun"></i></div>
            <div class="dh-sep-kicker">1 · Daily Weather Model</div>
            <h4>Daily Air Weather &amp; Forecast (~1–11 km)</h4>
            <p>Measures standard <strong>2 m shelter air temperature</strong>, humidity, and wind — updated daily so citizens can plan hydration, commuting, and midday heat safety.</p>
            <div class="dh-sep-foot">
              <span class="pill pill-cyan">Updated Daily</span>
              <span class="mono" style="font-size:10px;color:var(--text-muted);">Open-Meteo Model</span>
            </div>
          </div>

          <div class="card dh-sep-card dh-sep-sat">
            <div class="dh-sep-icon coral"><i class="fas fa-satellite"></i></div>
            <div class="dh-sep-kicker">2 · Satellite Surface Baseline</div>
            <h4>Latest Satellite LST (Landsat 30 m &amp; MODIS 1 km)</h4>
            <p>Measures <strong>surface skin temperature (LST)</strong> across streets, roofs, and bare soil — NOT air temp. Landsat-8/9 revisits roughly every <strong>~16 days</strong> (cloud-dependent), so 2025 composites serve as the structural heat baseline.</p>
            <div class="dh-sep-foot">
              <button class="btn-ghost" data-jump-view="thermal" type="button" style="padding:4.5px 9px;font-size:11px;">
                <i class="fas fa-fire"></i><span>Open Day/Night UHI Map →</span>
              </button>
            </div>
          </div>

          <div class="card dh-sep-card dh-sep-ward">
            <div class="dh-sep-icon teal"><i class="fas fa-city"></i></div>
            <div class="dh-sep-kicker">3 · Historical Ward Comparison</div>
            <h4>Ward-Wise Heat Ranking (26 Prabhags)</h4>
            <div class="dh-ward-compare-group">
              <div class="dh-wc-lbl">Persistent Hotspot Wards</div>
              <div class="dh-tag-wrap">${hotTags}</div>
            </div>
            <div class="dh-ward-compare-group" style="margin-top:7px;">
              <div class="dh-wc-lbl">Cool Anchor Wards</div>
              <div class="dh-tag-wrap">${coolTags}</div>
            </div>
            <div class="dh-sep-foot">
              <button class="link-btn" data-jump-view="wards" type="button">Compare All 26 Prabhags <i class="fas fa-arrow-right"></i></button>
            </div>
          </div>`;
      }

      // SMC Actionable 3-Column Decision-Support Table
      const smcHost = document.getElementById("dh-smc-table");
      if (smcHost) {
        const fmtList = (arr, extraFn) => arr.map((w) =>
          `<button class="dh-smc-ward dh-smc-ward-btn" type="button" data-dh-jump-ward="${escapeHtml(w.prabhagNo)}" title="Locate ${escapeHtml(w.label)} on map">
            <strong class="mono">${escapeHtml(w.label)}</strong>
            <span>${extraFn(w)}</span>
          </button>`
        ).join("");

        smcHost.innerHTML = `
          <thead>
            <tr>
              <th class="dh-col-hot"><i class="fas fa-fire"></i> Consistently Hot Zones (Tier-1 Priority)</th>
              <th class="dh-col-shade"><i class="fas fa-umbrella"></i> Immediate Shade &amp; Cool-Roof Interventions</th>
              <th class="dh-col-green"><i class="fas fa-tree"></i> Long-Term Greenery &amp; Water Corridors</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div class="dh-smc-desc">High Daytime + High Nighttime UHI retention requiring continuous municipal heat monitoring, emergency cool shelters &amp; ward alerts.</div>
                <div class="dh-smc-list">
                  ${fmtList(hot5, (w) => `Day ${w.metrics.day_uhi_2025.hvh.toFixed(1)}% · Night ${w.metrics.night_uhi_2025.hvh.toFixed(1)}%`)}
                </div>
                <div class="dh-smc-action"><strong>SMC Action:</strong> Deploy real-time heat advisories, morning/evening shift scheduling &amp; drinking-water points on heat-wave days.</div>
              </td>
              <td>
                <div class="dh-smc-desc">Dense, low-albedo commercial &amp; built-up wards absorbing peak solar radiation during summer afternoons.</div>
                <div class="dh-smc-list">
                  ${fmtList(lowAlbedo, (w) => `Albedo ${w.metrics.albedo_summer_2025.hvh.toFixed(1)}% · NDBI ${w.metrics.ndbi_summer_2025.hvh.toFixed(1)}%`)}
                </div>
                <div class="dh-smc-action"><strong>SMC Action:</strong> Prioritize high-reflectance cool-roof coatings, shaded bus stops, market awnings &amp; public water kiosks.</div>
              </td>
              <td>
                <div class="dh-smc-desc">Lowest-NDVI / highest-NDBI wards needing structural shade canopy &amp; peri-urban cooling buffers.</div>
                <div class="dh-smc-list">
                  ${fmtList(lowNdvi, (w) => `NDVI ${w.metrics.ndvi_summer_2025.hvh.toFixed(1)}% · NDBI ${w.metrics.ndbi_summer_2025.hvh.toFixed(1)}%`)}
                </div>
                <div class="dh-smc-action"><strong>SMC Action:</strong> Plant native drought-resilient species (<strong>Neem, Karanj, Peepal</strong>) &amp; enforce lake buffer conservation across the <strong>82 buffer villages</strong>.</div>
              </td>
            </tr>
          </tbody>`;

        smcHost.querySelectorAll("[data-dh-jump-ward]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.selectWard(btn.dataset.dhJumpWard, true, true, true);
          });
        });
      }
    }
  }

  window.SolapurDailyHeat = {
    create(opts) {
      return new DailyHeatController(opts);
    }
  };
})();
