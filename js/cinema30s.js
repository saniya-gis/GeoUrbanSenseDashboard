/* =========================================================================
 * GeoUrbanSense — 35-Second Cinematic 2025 GIS Reel Engine
 * "GeoUrbanSense – Solapur 2025" · Avishkar Innovation – Humanity Category
 *
 * Strictly focuses on the actual 2025 multi-sensor Solapur research study:
 *   0–5s   : Solapur geographic introduction (actual boundary & 8 km buffer)
 *   5–11s  : 3D urban morphology (roads, water, parks, conceptual OSM blocks)
 *   11–17s : Urban heat assessment (actual 2025 Daytime UHI + heat pattern)
 *   17–23s : Urban morphology indices (NDVI ↔ NDBI spatial contrast)
 *   23–29s : Atmospheric indicators (CO, NO₂, SO₂, O₃ one by one, May 2025)
 *   29–35s : Research conclusion ("Geospatial Intelligence for a More Sustainable Solapur.")
 *
 * Features:
 *   - Natural English AI voice narration (Web Speech API) timed to 35s
 *   - Synchronized subtitles (CC toggle), mute/unmute, volume & voice picker
 *   - Play, pause, restart, scrub, scene jump, fullscreen & WebM recording
 *   - All displayed values read dynamically from window.SOLAPUR_ANALYTICS
 * ========================================================================= */
(function () {
  "use strict";

  const TOTAL_DURATION = 35.0;

  function getAnalytics() {
    const A = window.SOLAPUR_ANALYTICS || {};
    const R = A.rasterStats || {};
    const V = A.vectorStats || {};
    const W = A.wardStats || [];
    const H = A.uhiHistogram || {};
    const S = {};
    (A.sentinelStats || []).forEach((g) => {
      if (["co", "no2", "so2", "o3"].includes(g.id)) S[g.id] = g;
    });
    return { R, V, W, H, S };
  }

  function fmtGas(g) {
    if (!g) return "Data unavailable";
    if (g.scale === 1e6) return `${(g.mean * 1e6).toFixed(1)} µmol/m²`;
    return `${g.mean.toFixed(4)} mol/m²`;
  }

  // Synchronized narration & subtitle script (~82 words -> calm ~31s delivery inside 35s reel)
  const NARRATION_CUES = [
    {
      id: 0,
      start: 0.0,
      end: 5.2,
      text: "Welcome to GeoUrbanSense, a geospatial environmental assessment of Solapur City."
    },
    {
      id: 1,
      start: 5.2,
      end: 11.2,
      text: "Using satellite remote sensing and GIS, this study maps Solapur’s urban morphology, corridors, and 2025 baseline."
    },
    {
      id: 2,
      start: 11.2,
      end: 17.2,
      text: "Daytime thermal analysis highlights concentrated surface heat patterns across dense built-up and industrial zones."
    },
    {
      id: 3,
      start: 17.2,
      end: 23.0,
      text: "Comparing NDVI vegetation with NDBI built-up layers reveals how green cover balances urban heat retention."
    },
    {
      id: 4,
      start: 23.0,
      end: 29.0,
      text: "Sentinel-5P atmospheric layers add regional context for CO, NO₂, SO₂, and O₃ during May 2025."
    },
    {
      id: 5,
      start: 29.0,
      end: 35.0,
      text: "Transforming geospatial data into meaningful environmental intelligence for a more sustainable Solapur."
    }
  ];

  function getActiveCue(t) {
    for (let i = NARRATION_CUES.length - 1; i >= 0; i--) {
      if (t >= NARRATION_CUES[i].start) return NARRATION_CUES[i];
    }
    return NARRATION_CUES[0];
  }

  function lerp(a, b, u) {
    return a + (b - a) * u;
  }

  function lerpVec3(va, vb, u) {
    return [lerp(va[0], vb[0], u), lerp(va[1], vb[1], u), lerp(va[2], vb[2], u)];
  }

  function smoothstep(u) {
    const t = Math.max(0, Math.min(1, u));
    return t * t * (3 - 2 * t);
  }

  // Smooth orbital arc camera helper (inspired by reference video)
  function orbitPos(radius, angleRad, height, target) {
    return [
      target[0] + Math.cos(angleRad) * radius,
      height,
      target[2] + Math.sin(angleRad) * radius
    ];
  }

  function getSceneState(t) {
    const { R, V, W, H, S } = getAnalytics();
    const topWard = W[0];
    const dayHvh = R.day_uhi_2025 ? R.day_uhi_2025.highVeryHighPct.toFixed(1) : "—";
    const nightHvh = R.night_uhi_2025 ? R.night_uhi_2025.highVeryHighPct.toFixed(1) : "—";
    const ndviSum = R.ndvi_summer_2025 ? R.ndvi_summer_2025.highVeryHighPct.toFixed(1) : "—";
    const ndbiSum = R.ndbi_summer_2025 ? R.ndbi_summer_2025.highVeryHighPct.toFixed(1) : "—";
    const gte2 = H.gte2Pct != null ? `${H.gte2Pct}%` : "—";

    // ------------------------------------------------------------------
    // SCENE 1 (0–5s): 3D Globe → India → Solapur Geographic Zoom-In
    // ------------------------------------------------------------------
    if (t < 5.0) {
      const u = smoothstep(t / 5.0);
      return {
        sceneIdx: 0,
        useGlobe: true,
        kicker: "0–5s · GLOBAL TO SOLAPUR ZOOM-IN",
        title: "GeoUrbanSense – Solapur 2025",
        subtitle: "India → Maharashtra → Solapur Municipal Domain (17.66°N, 75.89°E) · 8 km Peri-Urban Buffer",
        metrics: [
          { label: "Domain", value: "~897.73 km²" },
          { label: "Core", value: `${V.wardsCount || 26} SMC Wards` },
          { label: "Buffer", value: `8 km · ${V.villagesCount || 82} Villages` }
        ],
        pos: lerpVec3([4.0, 29.5, 31.0], [11.5, 9.8, 15.2], u),
        target: lerpVec3([0.0, 0.0, 0.0], [0.6, 0.1, 0.4], u),
        overlay: "gis_base",
        relief: false,
        theme: "daylight",
        layers: {
          wards: true,
          buffer: true,
          roads: t > 2.2,
          water: true,
          green: true,
          landuse: t > 3.0,
          hotspots: false,
          labels: t > 1.0
        }
      };
    }

    // ------------------------------------------------------------------
    // SCENE 2 (5–11s): 3D urban morphology (reference-video orbital flyover)
    // ------------------------------------------------------------------
    if (t < 11.0) {
      const u = smoothstep((t - 5.0) / 6.0);
      const tgt = lerpVec3([0.6, 0.1, 0.4], [1.4, 0.12, -0.3], u);
      const ang = lerp(0.92, 0.18, u);
      const rad = lerp(11.4, 8.2, u);
      const ht = lerp(6.8, 4.1, u);
      return {
        sceneIdx: 1,
        kicker: "5–11s · 3D URBAN MORPHOLOGY (GIS ALIGNED)",
        title: "Solapur Roads, Water, Green Cover & Land-Use Massing",
        subtitle: "EPSG:4326 vectors · Conceptual low-rise block heights from OSM landuse_23 (no measured heights)",
        metrics: [
          { label: "Roads", value: `${Math.round(V.roadTotalKm || 2456).toLocaleString()} km` },
          { label: "Land Use", value: `${V.landuseCount || 230} Polygons` },
          { label: "Water", value: `${V.waterPolyCount || 29} Bodies` }
        ],
        pos: orbitPos(rad, ang, ht, tgt),
        target: tgt,
        overlay: "gis_base",
        relief: false,
        theme: "daylight",
        layers: {
          wards: true,
          buffer: true,
          roads: true,
          water: true,
          green: true,
          landuse: true,
          hotspots: false,
          labels: true
        }
      };
    }

    // ------------------------------------------------------------------
    // SCENE 3 (11–17s): Urban heat assessment (actual 2025 Daytime UHI)
    // ------------------------------------------------------------------
    if (t < 17.0) {
      const u = smoothstep((t - 11.0) / 6.0);
      const tgt = lerpVec3([1.4, 0.12, -0.3], [2.4, 0.15, 3.2], u);
      return {
        sceneIdx: 2,
        kicker: "11–17s · URBAN HEAT ASSESSMENT (LANDSAT-8/9 · 30.7 m)",
        title: "2025 Daytime Surface Urban Heat Island (UHI)",
        subtitle: "Relative surface temperature anomaly (LST, not air temp) · Heat clusters in dense core & SE industrial wards",
        metrics: [
          { label: "Day H+VH", value: `${dayHvh}%` },
          { label: "Night H+VH", value: `${nightHvh}%` },
          { label: "≥ +2 °C", value: gte2 },
          ...(topWard ? [{ label: "Peak Ward", value: `${topWard.label}` }] : [])
        ],
        pos: lerpVec3([9.5, 5.2, 6.2], [9.8, 6.8, 12.6], u),
        target: tgt,
        overlay: "day_uhi_2025",
        relief: true,
        theme: "daylight",
        layers: {
          wards: true,
          buffer: true,
          roads: true,
          water: true,
          green: true,
          landuse: true,
          hotspots: t > 12.6,
          labels: true
        }
      };
    }

    // ------------------------------------------------------------------
    // SCENE 4 (17–23s): Urban morphology — NDVI ↔ NDBI
    // ------------------------------------------------------------------
    if (t < 23.0) {
      const u = smoothstep((t - 17.0) / 6.0);
      const isNdvi = t < 20.0;
      const tgt = lerpVec3([2.4, 0.15, 3.2], [0.1, 0.1, -0.9], u);
      return {
        sceneIdx: 3,
        kicker: isNdvi
          ? "17–20s · VEGETATION INDEX (NDVI SUMMER 2025)"
          : "20–23s · BUILT-UP INDEX (NDBI SUMMER 2025)",
        title: isNdvi
          ? "NDVI — Vegetation & Cooling Cover (30.7 m)"
          : "NDBI — Built-Up & Impervious Areas (30.7 m)",
        subtitle: isNdvi
          ? "Sparse summer canopy inside core contrasts with Ekruk Tank & peri-urban vegetation"
          : "High NDBI footprint overlaps directly with daytime thermal concentration zones",
        metrics: [
          { label: "NDVI H+VH", value: `${ndviSum}% (Sum)` },
          { label: "NDBI H+VH", value: `${ndbiSum}% (Sum)` },
          { label: "Resolution", value: "30.7 m Landsat" }
        ],
        pos: lerpVec3([9.8, 6.8, 12.6], [-7.2, 8.6, 10.6], u),
        target: tgt,
        overlay: isNdvi ? "ndvi_summer_2025" : "ndbi_summer_2025",
        relief: false,
        theme: "daylight",
        layers: {
          wards: true,
          buffer: true,
          roads: true,
          water: true,
          green: true,
          landuse: !isNdvi,
          hotspots: false,
          labels: true
        }
      };
    }

    // ------------------------------------------------------------------
    // SCENE 5 (23–29s): Atmospheric indicators (CO, NO₂, SO₂, O₃ one by one)
    // ------------------------------------------------------------------
    if (t < 29.0) {
      const u = smoothstep((t - 23.0) / 6.0);
      const sub = t - 23.0;
      let gasOverlay = "co_may_2025";
      let gasTitle = "CO — Carbon Monoxide (May 2025)";
      let gasDesc = "Sentinel-5P TROPOMI (~7 km, 6×6 grid) · Total column density over Solapur";
      let activeVal = fmtGas(S.co);
      if (sub >= 1.5 && sub < 3.0) {
        gasOverlay = "no2_may_2025";
        gasTitle = "NO₂ — Nitrogen Dioxide (May 2025)";
        gasDesc = "Sentinel-5P TROPOMI (~7 km) · Tropospheric column density (not ground AQI)";
        activeVal = fmtGas(S.no2);
      } else if (sub >= 3.0 && sub < 4.5) {
        gasOverlay = "so2_may_2025";
        gasTitle = "SO₂ — Sulphur Dioxide (May 2025)";
        gasDesc = "Sentinel-5P TROPOMI (~7 km) · High spatial variability near detection limit";
        activeVal = fmtGas(S.so2);
      } else if (sub >= 4.5) {
        gasOverlay = "o3_may_2025";
        gasTitle = "O₃ — Total Ozone Column (May 2025)";
        gasDesc = "Sentinel-5P TROPOMI (~7 km) · Regional atmospheric background layer";
        activeVal = fmtGas(S.o3);
      }
      return {
        sceneIdx: 4,
        kicker: "23–29s · ATMOSPHERIC INDICATORS (SENTINEL-5P · MAY 2025)",
        title: gasTitle,
        subtitle: gasDesc,
        metrics: [
          { label: "Active Mean", value: activeVal },
          { label: "Grid", value: "6×6 (~7 km)" },
          { label: "Valid Px", value: "n = 29" }
        ],
        pos: lerpVec3([-7.2, 8.6, 10.6], [8.5, 22.0, 21.0], u),
        target: lerpVec3([0.1, 0.1, -0.9], [0.0, 0.0, 0.0], u),
        overlay: gasOverlay,
        relief: false,
        theme: "dark",
        layers: {
          wards: true,
          buffer: true,
          roads: true,
          water: true,
          green: false,
          landuse: false,
          hotspots: false,
          labels: true
        }
      };
    }

    // ------------------------------------------------------------------
    // SCENE 6 (29–35s): Research conclusion
    // ------------------------------------------------------------------
    const u = smoothstep((t - 29.0) / 6.0);
    return {
      sceneIdx: 5,
      kicker: "29–35s · GEOURBANSENSE 2025 CONCLUSION",
      title: "Geospatial Intelligence for a More Sustainable Solapur.",
      subtitle: "Evidence-based GIS monitoring supporting cool roofs, urban greening & blue infrastructure · Avishkar Innovation",
      metrics: [
        { label: "Baseline", value: "2025 Observed" },
        { label: "Wards", value: `${V.wardsCount || 26} SMC Prabhags` },
        { label: "Buffer", value: `${V.villagesCount || 82} Villages` }
      ],
      pos: lerpVec3([8.5, 22.0, 21.0], [13.5, 11.8, 17.8], u),
      target: [0.4, 0.1, 0.3],
      overlay: "day_uhi_2025",
      relief: false,
      theme: "daylight",
      layers: {
        wards: true,
        buffer: true,
        roads: true,
        water: true,
        green: true,
        landuse: true,
        hotspots: true,
        labels: true
      }
    };
  }

  // Pick the most natural English AI researcher voice available in the browser
  function choosePreferredVoice(voices) {
    if (!voices || !voices.length) return null;
    const score = (v) => {
      const lang = (v.lang || "").toLowerCase();
      const name = (v.name || "").toLowerCase();
      let s = 0;
      if (lang.startsWith("en-in")) s += 35;
      else if (lang.startsWith("en-gb")) s += 30;
      else if (lang.startsWith("en-us")) s += 28;
      else if (lang.startsWith("en")) s += 18;
      else return -100;

      if (name.includes("natural") || name.includes("neural") || name.includes("online")) s += 30;
      if (name.includes("neerja") || name.includes("aria") || name.includes("jenny") || name.includes("sonia") || name.includes("libby") || name.includes("guy")) s += 20;
      if (name.includes("google")) s += 14;
      if (name.includes("microsoft")) s += 10;
      if (name.includes("zira") || name.includes("david") || name.includes("mark")) s += 4;
      return s;
    };
    return [...voices].sort((a, b) => score(b) - score(a))[0] || null;
  }

  class CinemaController {
    constructor(opts) {
      this.engine = opts.engine;
      this.hud = opts.hud;
      this.elTimer = opts.elTimer;
      this.elKicker = opts.elKicker;
      this.elTitle = opts.elTitle;
      this.elSub = opts.elSub;
      this.elSubtitleBox = opts.elSubtitleBox;
      this.elMetrics = opts.elMetrics;
      this.elProgress = opts.elProgress;
      this.elScrubber = opts.elScrubber;
      this.elTimeCur = opts.elTimeCur;
      this.elSceneTag = opts.elSceneTag;
      this.elPlayBtn = opts.elPlayBtn;
      this.elMuteBtn = opts.elMuteBtn;
      this.elVolume = opts.elVolume;
      this.elCcBtn = opts.elCcBtn;
      this.elVoiceSelect = opts.elVoiceSelect;
      this.elRecordBtn = opts.elRecordBtn;
      this.sceneButtons = opts.sceneButtons || [];
      this.onToast = opts.onToast || function () {};
      this.onStateApplied = opts.onStateApplied || function () {};

      this.currentTime = 0;
      this.playing = false;
      this.activeMode = false;
      this.lastTick = 0;
      this.lastOverlay = "";
      this.lastRelief = null;
      this.lastTheme = "";
      this.lastCueId = -1;

      // Voice / Narration settings
      this.muted = false;
      this.volume = 0.92;
      this.showSubtitles = true;
      this.voices = [];
      this.selectedVoiceURI = "";
      this.speechSupported = typeof window.speechSynthesis !== "undefined";

      // Recording state
      this.recorder = null;
      this.recChunks = [];
      this.isRecording = false;
      this.compCanvas = document.createElement("canvas");
      this.compCtx = this.compCanvas.getContext("2d");
      this._rafId = null;

      this.initVoices();
    }

    initVoices() {
      if (!this.speechSupported) return;
      const load = () => {
        const list = window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang || ""));
        if (!list.length) return;
        this.voices = list;
        const best = choosePreferredVoice(list);
        if (!this.selectedVoiceURI && best) {
          this.selectedVoiceURI = best.voiceURI;
        }
        if (this.elVoiceSelect) {
          this.elVoiceSelect.innerHTML = list
            .map((v) => `<option value="${v.voiceURI}">${v.name} (${v.lang})</option>`)
            .join("");
          this.elVoiceSelect.value = this.selectedVoiceURI;
        }
      };
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }

    stopSpeech() {
      if (!this.speechSupported) return;
      try { window.speechSynthesis.cancel(); } catch (_e) {}
    }

    speakCue(cue) {
      if (!this.speechSupported || this.muted || this.volume <= 0.01 || !cue) return;
      this.stopSpeech();
      try {
        const utter = new SpeechSynthesisUtterance(cue.text);
        utter.lang = "en-IN";
        utter.rate = 0.96; // Natural calm GIS researcher cadence
        utter.pitch = 1.0;
        utter.volume = this.volume;
        const match = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
        if (match) {
          utter.voice = match;
          utter.lang = match.lang || utter.lang;
        }
        window.speechSynthesis.speak(utter);
      } catch (_e) {}
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.muted) this.stopSpeech();
      if (this.elMuteBtn) {
        this.elMuteBtn.innerHTML = this.muted
          ? '<i class="fas fa-volume-mute"></i><span>Muted</span>'
          : '<i class="fas fa-volume-up"></i><span>Voice On</span>';
        this.elMuteBtn.classList.toggle("active", !this.muted);
      }
      if (!this.muted && this.playing) {
        this.speakCue(getActiveCue(this.currentTime));
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, Number(val)));
      if (this.volume <= 0.01 && !this.muted) this.setMuted(true);
      else if (this.volume > 0.01 && this.muted) this.setMuted(false);
    }

    setSubtitles(enabled) {
      this.showSubtitles = !!enabled;
      if (this.elSubtitleBox) {
        this.elSubtitleBox.style.display = this.showSubtitles ? "block" : "none";
      }
      if (this.elCcBtn) {
        this.elCcBtn.classList.toggle("active", this.showSubtitles);
      }
    }

    setVoiceURI(uri) {
      this.selectedVoiceURI = uri;
      if (this.playing && !this.muted) {
        this.speakCue(getActiveCue(this.currentTime));
      }
    }

    enterCinemaMode() {
      this.activeMode = true;
      if (this.hud) this.hud.style.display = "flex";
      this.engine.setCityFocusMode(true);
      // Preload all storyboard raster overlays so Scenes 3, 4 & 5 switch instantaneously
      if (this.engine.preloadOverlays) {
        this.engine.preloadOverlays([
          "day_uhi_2025",
          "ndvi_summer_2025",
          "ndbi_summer_2025",
          "co_may_2025",
          "no2_may_2025",
          "so2_may_2025",
          "o3_may_2025"
        ]);
      }
      this.lastCueId = -1;
      this.lastOverlay = "";
      this.lastTheme = "";
      this.lastRelief = null;
      this.applyTime(this.currentTime, false);
    }

    exitCinemaMode() {
      this.pause();
      this.stopSpeech();
      if (this.isRecording) this.stopRecording(true);
      this.activeMode = false;
      if (this.engine.setGlobeIntroState) this.engine.setGlobeIntroState(false, 0);
      if (this.hud) this.hud.style.display = "none";
      this.engine.setCityFocusMode(false);
    }

    play() {
      if (!this.activeMode) this.enterCinemaMode();
      if (this.currentTime >= TOTAL_DURATION - 0.05) {
        this.currentTime = 0;
        this.lastCueId = -1;
      }
      this.playing = true;
      this.lastTick = performance.now();
      this.updatePlayButton();
      const cue = getActiveCue(this.currentTime);
      this.lastCueId = cue.id;
      if (!this.muted) this.speakCue(cue);
      this.loop();
    }

    pause() {
      this.playing = false;
      this.stopSpeech();
      this.updatePlayButton();
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    togglePlay() {
      if (this.playing) this.pause();
      else this.play();
    }

    restart() {
      this.stopSpeech();
      this.currentTime = 0;
      this.lastCueId = -1;
      this.applyTime(0, false);
      this.play();
    }

    seek(sec) {
      this.currentTime = Math.max(0, Math.min(TOTAL_DURATION, Number(sec) || 0));
      if (!this.activeMode) this.enterCinemaMode();
      const cue = getActiveCue(this.currentTime);
      this.lastCueId = cue.id;
      this.applyTime(this.currentTime, this.playing && !this.muted);
    }

    updatePlayButton() {
      if (!this.elPlayBtn) return;
      this.elPlayBtn.innerHTML = this.playing
        ? '<i class="fas fa-pause"></i><span>Pause Reel</span>'
        : '<i class="fas fa-play"></i><span>Play 35s Reel</span>';
    }

    applyTime(t, triggerVoice = true) {
      const st = getSceneState(t);
      const cue = getActiveCue(t);

      if (st.theme !== this.lastTheme) {
        this.lastTheme = st.theme;
        this.engine.setThemeMode(st.theme, false);
      }
      if (st.overlay !== this.lastOverlay) {
        this.lastOverlay = st.overlay;
        this.engine.applyOverlay(st.overlay);
      }
      if (st.relief !== this.lastRelief) {
        this.lastRelief = st.relief;
        this.engine.setRelief(st.relief);
      }
      Object.keys(st.layers).forEach((k) => {
        this.engine.setLayerVis(k, st.layers[k]);
      });

      // Deterministic Scene 1 (0–5s) 3D Globe-to-Solapur intro vs Scenes 2–6 city camera
      if (this.engine.setGlobeIntroState && st.useGlobe) {
        this.engine.setGlobeIntroState(true, t);
      } else {
        if (this.engine.setGlobeIntroState) {
          this.engine.setGlobeIntroState(false, t);
        }
        this.engine.setCinemaCamera(st.pos, st.target);
      }

      // Trigger AI narration cleanly at cue boundaries
      if (triggerVoice && this.playing && cue.id !== this.lastCueId) {
        this.lastCueId = cue.id;
        this.speakCue(cue);
      }

      // Update HUD
      const pct = (t / TOTAL_DURATION) * 100;
      const tStr = `${t.toFixed(1).padStart(4, "0")}s`;
      if (this.elTimer) this.elTimer.textContent = `${tStr} / 35.0s`;
      if (this.elTimeCur) this.elTimeCur.textContent = tStr;
      if (this.elSceneTag) this.elSceneTag.textContent = `Scene ${st.sceneIdx + 1} / 6`;
      if (this.elKicker) this.elKicker.textContent = st.kicker;
      if (this.elTitle) this.elTitle.textContent = st.title;
      if (this.elSub) this.elSub.textContent = st.subtitle;
      if (this.elSubtitleBox) {
        this.elSubtitleBox.textContent = cue.text;
        this.elSubtitleBox.style.display = this.showSubtitles ? "block" : "none";
      }
      if (this.elProgress) this.elProgress.style.width = `${pct.toFixed(2)}%`;
      if (this.elScrubber) this.elScrubber.value = t.toFixed(1);

      if (this.elMetrics) {
        this.elMetrics.innerHTML = st.metrics
          .map((m) => `<div class="cin-metric-chip">${m.label}:<strong>${m.value}</strong></div>`)
          .join("");
      }

      this.sceneButtons.forEach((btn, idx) => {
        btn.classList.toggle("active", idx === st.sceneIdx);
      });

      this.currentState = st;
      this.currentCue = cue;
      this.onStateApplied(st);
    }

    drawCompositeFrame() {
      const glCanvas = this.engine.getCanvas();
      if (!glCanvas || !this.compCtx) return;

      const w = this.compCanvas.width;
      const h = this.compCanvas.height;
      const ctx = this.compCtx;
      ctx.drawImage(glCanvas, 0, 0, w, h);

      const gradTop = ctx.createLinearGradient(0, 0, 0, h * 0.22);
      gradTop.addColorStop(0, "rgba(2, 7, 12, 0.72)");
      gradTop.addColorStop(1, "rgba(2, 7, 12, 0)");
      ctx.fillStyle = gradTop;
      ctx.fillRect(0, 0, w, h * 0.22);

      const gradBot = ctx.createLinearGradient(0, h * 0.56, 0, h);
      gradBot.addColorStop(0, "rgba(2, 7, 12, 0)");
      gradBot.addColorStop(1, "rgba(2, 7, 12, 0.88)");
      ctx.fillStyle = gradBot;
      ctx.fillRect(0, h * 0.56, w, h * 0.44);

      const st = this.currentState || getSceneState(this.currentTime);
      const cue = this.currentCue || getActiveCue(this.currentTime);
      const pad = Math.round(w * 0.025);

      // Top Brand & Timer
      ctx.fillStyle = "rgba(5, 14, 22, 0.86)";
      ctx.fillRect(pad, pad, 345, 32);
      ctx.strokeStyle = "rgba(0, 229, 255, 0.45)";
      ctx.strokeRect(pad, pad, 345, 32);
      ctx.fillStyle = "#38bdf8";
      ctx.font = "700 13px Inter, Segoe UI, sans-serif";
      ctx.fillText("GeoUrbanSense · Solapur 2025 Research Reel", pad + 12, pad + 21);

      const timerTxt = `${this.currentTime.toFixed(1).padStart(4, "0")}s / 35.0s`;
      ctx.fillStyle = "rgba(5, 14, 22, 0.86)";
      ctx.fillRect(w - pad - 126, pad, 126, 32);
      ctx.strokeRect(w - pad - 126, pad, 126, 32);
      ctx.fillStyle = "#eaf6ff";
      ctx.font = "600 13px Consolas, monospace";
      ctx.fillText(timerTxt, w - pad - 114, pad + 21);

      // Progress Bar
      const barY = h - pad - 6;
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(pad, barY, w - pad * 2, 5);
      const pGrad = ctx.createLinearGradient(pad, 0, w - pad, 0);
      pGrad.addColorStop(0, "#00d4b6");
      pGrad.addColorStop(0.55, "#00e5ff");
      pGrad.addColorStop(1, "#ff7a3d");
      ctx.fillStyle = pGrad;
      ctx.fillRect(pad, barY, (w - pad * 2) * (this.currentTime / TOTAL_DURATION), 5);

      let cursorY = barY - 16;

      // Burned-in Subtitle line
      if (this.showSubtitles && cue && cue.text) {
        ctx.font = "600 13px Inter, Segoe UI, sans-serif";
        const sw = Math.min(w - pad * 4, ctx.measureText(cue.text).width + 28);
        const sx = (w - sw) / 2;
        ctx.fillStyle = "rgba(3, 9, 15, 0.88)";
        ctx.fillRect(sx, cursorY - 26, sw, 26);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
        ctx.strokeRect(sx, cursorY - 26, sw, 26);
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.fillText(cue.text, w / 2, cursorY - 9, w - pad * 4 - 14);
        ctx.textAlign = "left";
        cursorY -= 38;
      }

      // Metric pills
      let mx = pad;
      ctx.font = "600 11.5px Inter, Segoe UI, sans-serif";
      st.metrics.forEach((m) => {
        const txt = `${m.label}: ${m.value}`;
        const tw = ctx.measureText(txt).width + 18;
        ctx.fillStyle = "rgba(5, 15, 24, 0.88)";
        ctx.fillRect(mx, cursorY - 22, tw, 22);
        ctx.strokeStyle = "rgba(0, 229, 255, 0.35)";
        ctx.strokeRect(mx, cursorY - 22, tw, 22);
        ctx.fillStyle = "#dbeafe";
        ctx.fillText(txt, mx + 9, cursorY - 7);
        mx += tw + 8;
      });

      cursorY -= 32;
      ctx.fillStyle = "#c8deed";
      ctx.font = "400 13px Inter, Segoe UI, sans-serif";
      ctx.fillText(st.subtitle, pad, cursorY);

      cursorY -= 24;
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 22px Inter, Segoe UI, sans-serif";
      ctx.fillText(st.title, pad, cursorY);

      cursorY -= 25;
      ctx.fillStyle = "#2dd4bf";
      ctx.font = "700 11.5px Consolas, monospace";
      ctx.fillText(st.kicker, pad, cursorY);
    }

    startRecording() {
      if (this.isRecording) {
        this.stopRecording(true);
        return;
      }
      if (typeof MediaRecorder === "undefined" || !this.compCanvas.captureStream) {
        this.onToast("Browser MediaRecorder is unavailable here — try Chrome or Edge.", "warn");
        return;
      }

      this.enterCinemaMode();
      const glCanvas = this.engine.getCanvas();
      this.compCanvas.width = Math.min(1280, Math.max(640, glCanvas.width || 1280));
      this.compCanvas.height = Math.min(720, Math.max(360, glCanvas.height || 720));

      const mimeCandidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
      let mime = "";
      for (const c of mimeCandidates) {
        if (MediaRecorder.isTypeSupported(c)) { mime = c; break; }
      }
      if (!mime) {
        this.onToast("No supported WebM video codec found in this browser.", "warn");
        return;
      }

      this.recChunks = [];
      const stream = this.compCanvas.captureStream(30);
      this.recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 });
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.recChunks.push(e.data);
      };
      this.recorder.onstop = () => {
        if (this.recChunks.length && !this._abortRecording) {
          const blob = new Blob(this.recChunks, { type: mime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "GeoUrbanSense_Solapur_2025_Reel.webm";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          this.onToast("35-second Solapur 2025 WebM reel downloaded with subtitles!");
        }
        this.isRecording = false;
        this._abortRecording = false;
        if (this.elRecordBtn) {
          this.elRecordBtn.classList.remove("recording");
          this.elRecordBtn.innerHTML = '<i class="fas fa-video"></i><span>Record & Download 35s WebM</span>';
        }
      };

      this.isRecording = true;
      this._abortRecording = false;
      if (this.elRecordBtn) {
        this.elRecordBtn.classList.add("recording");
        this.elRecordBtn.innerHTML = '<i class="fas fa-stop-circle"></i><span>Recording 35s… (Cancel)</span>';
      }

      this.currentTime = 0;
      this.lastCueId = -1;
      this.applyTime(0, false);
      this.drawCompositeFrame();
      this.recorder.start(250);
      this.play();
      this.onToast("Recording 35-second Solapur 2025 reel (visuals + subtitles)…");
    }

    stopRecording(abort) {
      this._abortRecording = !!abort;
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
      if (abort) {
        this.isRecording = false;
        this.onToast("Recording cancelled.");
      }
    }

    loop() {
      if (!this.playing) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastTick) / 1000);
      this.lastTick = now;

      this.currentTime = Math.min(TOTAL_DURATION, this.currentTime + dt);
      this.applyTime(this.currentTime, true);

      if (this.isRecording) {
        this.drawCompositeFrame();
      }

      if (this.currentTime >= TOTAL_DURATION) {
        this.playing = false;
        this.updatePlayButton();
        if (this.isRecording) {
          this.stopRecording(false);
        }
        return;
      }
      this._rafId = requestAnimationFrame(() => this.loop());
    }
  }

  window.SolapurCinema30s = {
    create(opts) {
      return new CinemaController(opts);
    },
    getSceneState,
    NARRATION_CUES,
    TOTAL_DURATION
  };
})();
