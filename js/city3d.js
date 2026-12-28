/* =========================================================================
 * GeoUrbanSense — 3D Solapur Urban Model (Three.js WebGL GIS Engine)
 * Avishkar Innovation — Humanity Category (2025 Research Baseline)
 *
 * Coordinate Alignment:
 *   Source Vectors : EPSG:4326 (WGS84 / OGC CRS84)
 *   Source Rasters : EPSG:3857 (WGS84 Pseudo-Mercator, QGIS GeoTransform)
 *   3D Scene Frame : Local Tangent Plane (km), centered at 17.6558°N, 75.8882°E
 *
 * Scientific Transparency:
 *   Individual surveyed building footprints & heights and a high-resolution
 *   topographic DEM are NOT present in the repository. Urban blocks extruded
 *   inside actual OSM `landuse_23` polygons represent clearly labelled
 *   conceptual low-rise urban massing for GIS visualization only.
 * ========================================================================= */
(function () {
  "use strict";

  const A = window.SOLAPUR_ANALYTICS || {};
  const CENTER_LAT = (A.studyCenter && A.studyCenter[0]) || 17.6558;
  const CENTER_LNG = (A.studyCenter && A.studyCenter[1]) || 75.8882;
  const KM_PER_LAT = 110.574;
  const KM_PER_LNG = 111.320 * Math.cos((CENTER_LAT * Math.PI) / 180);

  const RASTER_BOUNDS =
    (A.rasterStats && A.rasterStats.day_uhi_2025 && A.rasterStats.day_uhi_2025.bounds) ||
    A.studyBounds || [[17.506907, 75.736333], [17.804429, 76.040323]];

  const S_LAT = RASTER_BOUNDS[0][0];
  const W_LNG = RASTER_BOUNDS[0][1];
  const N_LAT = RASTER_BOUNDS[1][0];
  const E_LNG = RASTER_BOUNDS[1][1];

  const PLANE_W = (E_LNG - W_LNG) * KM_PER_LNG;
  const PLANE_D = (N_LAT - S_LAT) * KM_PER_LAT;
  const PLANE_CX = ((W_LNG + E_LNG) * 0.5 - CENTER_LNG) * KM_PER_LNG;
  const PLANE_CZ = -((S_LAT + N_LAT) * 0.5 - CENTER_LAT) * KM_PER_LAT;

  function toXZ(lng, lat) {
    return [
      (lng - CENTER_LNG) * KM_PER_LNG,
      -(lat - CENTER_LAT) * KM_PER_LAT
    ];
  }

  function hashSeed(str) {
    let h = 2166136261;
    const s = String(str || "solapur");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  function hexToRgb(hex) {
    const clean = (hex || "#ffffff").replace("#", "");
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function ringAreaKm2(ring) {
    if (!ring || ring.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const ax = (a[0] - CENTER_LNG) * KM_PER_LNG;
      const ay = (a[1] - CENTER_LAT) * KM_PER_LAT;
      const bx = (b[0] - CENTER_LNG) * KM_PER_LNG;
      const by = (b[1] - CENTER_LAT) * KM_PER_LAT;
      sum += ax * by - bx * ay;
    }
    return Math.abs(sum) * 0.5;
  }

  function pointInRingXZ(px, pz, ringXZ) {
    let inside = false;
    for (let i = 0, j = ringXZ.length - 1; i < ringXZ.length; j = i++) {
      const xi = ringXZ[i][0], zi = ringXZ[i][1];
      const xj = ringXZ[j][0], zj = ringXZ[j][1];
      const intersect = ((zi > pz) !== (zj > pz)) &&
        (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInPolyWithHoles(px, pz, outerXZ, holesXZ) {
    if (!pointInRingXZ(px, pz, outerXZ)) return false;
    for (let h = 0; h < holesXZ.length; h++) {
      if (pointInRingXZ(px, pz, holesXZ[h])) return false;
    }
    return true;
  }

  function createPolygonShape(polyCoords) {
    if (!polyCoords || !polyCoords.length || polyCoords[0].length < 3) return null;
    const outer = polyCoords[0];
    const shape = new THREE.Shape();
    for (let i = 0; i < outer.length; i++) {
      const x = (outer[i][0] - CENTER_LNG) * KM_PER_LNG;
      const y = (outer[i][1] - CENTER_LAT) * KM_PER_LAT;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let h = 1; h < polyCoords.length; h++) {
      const hole = polyCoords[h];
      if (!hole || hole.length < 3) continue;
      const hp = new THREE.Path();
      for (let j = 0; j < hole.length; j++) {
        const hx = (hole[j][0] - CENTER_LNG) * KM_PER_LNG;
        const hy = (hole[j][1] - CENTER_LAT) * KM_PER_LAT;
        if (j === 0) hp.moveTo(hx, hy);
        else hp.lineTo(hx, hy);
      }
      shape.holes.push(hp);
    }
    return shape;
  }

  // Merge flat road/river ribbon segments into a single BufferGeometry for crisp width
  function buildRibbonGeometry(lineFeatures, widthFn, yOffset) {
    const positions = [];
    const normals = [];
    for (let fIdx = 0; fIdx < lineFeatures.length; fIdx++) {
      const feat = lineFeatures[fIdx];
      const hw = widthFn(feat);
      if (hw <= 0) continue;
      const geom = feat.geometry || {};
      const lines = geom.type === "MultiLineString" ? geom.coordinates : [geom.coordinates];
      for (let l = 0; l < lines.length; l++) {
        const line = lines[l];
        if (!line || line.length < 2) continue;
        for (let i = 0; i < line.length - 1; i++) {
          const a = toXZ(line[i][0], line[i][1]);
          const b = toXZ(line[i + 1][0], line[i + 1][1]);
          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const len = Math.hypot(dx, dz);
          if (len < 1e-5) continue;
          const nx = (-dz / len) * hw;
          const nz = (dx / len) * hw;

          const x0 = a[0] + nx, z0 = a[1] + nz;
          const x1 = a[0] - nx, z1 = a[1] - nz;
          const x2 = b[0] + nx, z2 = b[1] + nz;
          const x3 = b[0] - nx, z3 = b[1] - nz;

          positions.push(
            x0, yOffset, z0, x1, yOffset, z1, x2, yOffset, z2,
            x1, yOffset, z1, x3, yOffset, z3, x2, yOffset, z2
          );
          normals.push(
            0, 1, 0, 0, 1, 0, 0, 1, 0,
            0, 1, 0, 0, 1, 0, 0, 1, 0
          );
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    return g;
  }

  // Procedural architectural facade texture (subtle stucco/concrete + crisp window bands)
  function createFacadeTexture(baseHex, windowHex, rows, cols) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle horizontal floor band lines
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    const cellH = 128 / rows;
    const cellW = 128 / cols;
    for (let r = 0; r < rows; r++) {
      ctx.fillRect(0, Math.round(r * cellH), 128, 2);
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = windowHex;
        const wx = Math.round(col * cellW + cellW * 0.22);
        const wy = Math.round(r * cellH + cellH * 0.26);
        const ww = Math.max(4, Math.round(cellW * 0.56));
        const wh = Math.max(4, Math.round(cellH * 0.46));
        ctx.fillRect(wx, wy, ww, wh);
      }
      ctx.fillStyle = "rgba(0,0,0,0.08)";
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Clean cartographic base texture representing the study extent with subtle coordinate grid
  function createNeutralGisBaseTexture(isLight) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext("2d");
    ctx.fillStyle = isLight ? "#e8e4da" : "#0b1a28";
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle topographic grain / semi-arid plateau washes
    const g = ctx.createRadialGradient(512, 512, 40, 512, 512, 560);
    if (isLight) {
      g.addColorStop(0, "#dfd8cb");
      g.addColorStop(0.55, "#e6e2d8");
      g.addColorStop(1, "#ebe8df");
    } else {
      g.addColorStop(0, "#10273b");
      g.addColorStop(0.6, "#0b1b29");
      g.addColorStop(1, "#07121d");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);

    // Crisp lat/lng graticule ticks
    ctx.strokeStyle = isLight ? "rgba(30, 58, 82, 0.085)" : "rgba(0, 229, 255, 0.09)";
    ctx.lineWidth = 1;
    const step = 64;
    for (let i = 0; i <= 1024; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 1024);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(1024, i);
      ctx.stroke();
    }

    // Concentric range circles from Solapur center (4 km, 8 km reference)
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = isLight ? "rgba(15, 76, 117, 0.16)" : "rgba(0, 212, 182, 0.18)";
    ctx.lineWidth = 1.5;
    [130, 260, 390].forEach((rad) => {
      ctx.beginPath();
      ctx.arc(512, 512, rad, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  function makeSpriteLabel(title, subtitle, accentColor, isLight) {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 104;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = isLight ? "rgba(15, 23, 34, 0.88)" : "rgba(4, 13, 21, 0.90)";
    ctx.strokeStyle = accentColor || "#00e5ff";
    ctx.lineWidth = 3;
    const r = 16;
    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(canvas.width - r - 6, 8);
    ctx.quadraticCurveTo(canvas.width - 6, 8, canvas.width - 6, 8 + r);
    ctx.lineTo(canvas.width - 6, canvas.height - r - 20);
    ctx.quadraticCurveTo(canvas.width - 6, canvas.height - 20, canvas.width - r - 6, canvas.height - 20);
    ctx.lineTo(canvas.width * 0.5 + 10, canvas.height - 20);
    ctx.lineTo(canvas.width * 0.5, canvas.height - 4);
    ctx.lineTo(canvas.width * 0.5 - 10, canvas.height - 20);
    ctx.lineTo(r + 6, canvas.height - 20);
    ctx.quadraticCurveTo(6, canvas.height - 20, 6, canvas.height - r - 20);
    ctx.lineTo(6, 8 + r);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "700 24px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, canvas.width / 2, 40);

    if (subtitle) {
      ctx.fillStyle = accentColor || "#38bdf8";
      ctx.font = "600 16px JetBrains Mono, Consolas, monospace";
      ctx.fillText(subtitle, canvas.width / 2, 66);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.2, 0.84, 1);
    return sprite;
  }

  function makeNorthArrowSprite() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(8, 20, 32, 0.85)";
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 4;
    ctx.stroke();

    // North triangle
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(64, 18);
    ctx.lineTo(78, 64);
    ctx.lineTo(50, 64);
    ctx.closePath();
    ctx.fill();

    // South triangle
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(64, 110);
    ctx.lineTo(78, 64);
    ctx.lineTo(50, 64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("N", 64, 54);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sp.scale.set(2.2, 2.2, 1);
    return sp;
  }

  // Camera presets (target & camera position in km local tangent plane)
  const CAMERA_PRESETS = {
    aerial:  { pos: [12.8, 11.4, 17.6], target: [0.6, 0.1, 0.6] },
    core:    { pos: [4.8, 3.6, 7.2],    target: [1.6, 0.15, -0.4] },
    hotspot: { pos: [8.8, 4.4, 11.8],   target: [3.2, 0.25, 6.7] },
    ekruk:   { pos: [-5.2, 4.8, -3.6],  target: [-0.2, 0.1, -6.2] },
    buffer:  { pos: [20.5, 22.0, 26.5], target: [0.0, 0.0, 0.0] },
    top:     { pos: [0.0, 32.0, 0.01],  target: [0.0, 0.0, 0.0] }
  };

  class SolapurCity3DEngine {
    constructor(opts) {
      this.container = opts.container;
      this.onInspect = opts.onInspect || function () {};
      this.onStatus = opts.onStatus || function () {};
      this.onLegendUpdate = opts.onLegendUpdate || function () {};

      this.themeMode = opts.themeMode || "daylight"; // "daylight" | "dark"
      this.overlayId = "gis_base";
      this.reliefEnabled = false;
      this.dayNight = "day";
      this.rasterOpacity = 0.88;

      this.layerVis = {
        wards: true,
        buffer: true,
        roads: true,
        landuse: true,
        green: true,
        water: true,
        hotspots: true,
        labels: true
      };

      this.textureCache = {};
      this.reliefHeightCache = {};
      this.interactiveMeshes = [];
      this.beaconHalos = [];
      this.wardHighlightMeshes = {};
      this.selectedHighlight = null;
      this.externalCameraLock = false;
      this.camAnim = null;
      this._disposed = false;
      this._waterPhase = 0;

      this.initScene();
      this.buildSurroundingsAndCompass();
      this.buildTerrain();
      this.buildBufferAndWards();
      this.buildWaterAndStreams();
      this.buildCorridors();
      this.buildLanduseAndUrbanBlocks();
      this.buildHotspotBeaconsAndLabels();
      this.setThemeMode(this.themeMode, false);
      this.applyOverlay("day_uhi_2025");
      this.bindEvents();
      this.animate();
    }

    initScene() {
      const w = Math.max(this.container.clientWidth || 800, 320);
      const h = Math.max(this.container.clientHeight || 560, 320);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xcfdce8);
      this.scene.fog = new THREE.FogExp2(0xd8e3ec, 0.0062);

      this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 300);
      this.camera.position.set(...CAMERA_PRESETS.aerial.pos);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.container.innerHTML = "";
      this.container.appendChild(this.renderer.domElement);

      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.maxPolarAngle = Math.PI * 0.482;
      this.controls.minDistance = 1.9;
      this.controls.maxDistance = 85;
      this.controls.target.set(...CAMERA_PRESETS.aerial.target);
      this.controls.update();

      // Architectural GIS lighting rig with soft ground shadows
      this.hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x8d8374, 0.85);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff7ea, 1.05);
      this.sunLight.position.set(18, 28, 16);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 90;
      const d = 19;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.scene.add(this.sunLight);

      this.rimLight = new THREE.DirectionalLight(0x7cc4e8, 0.32);
      this.rimLight.position.set(-16, 12, -14);
      this.scene.add(this.rimLight);

      // Layer groups
      this.cityRoot = new THREE.Group();
      this.scene.add(this.cityRoot);

      this.groups = {
        terrain: new THREE.Group(),
        wards: new THREE.Group(),
        buffer: new THREE.Group(),
        water: new THREE.Group(),
        roads: new THREE.Group(),
        landuse: new THREE.Group(),
        green: new THREE.Group(),
        hotspots: new THREE.Group(),
        labels: new THREE.Group(),
        selection: new THREE.Group()
      };
      Object.values(this.groups).forEach((g) => this.cityRoot.add(g));

      this.raycaster = new THREE.Raycaster();
      this.pointer = new THREE.Vector2();
    }

    buildSurroundingsAndCompass() {
      // Wide subtle Deccan plateau surround so horizon never feels like a floating void
      const surroundGeo = new THREE.PlaneGeometry(240, 240);
      surroundGeo.rotateX(-Math.PI / 2);
      this.surroundMat = new THREE.MeshStandardMaterial({
        color: 0xd8d3c6,
        roughness: 0.96,
        metalness: 0.0
      });
      this.surroundMesh = new THREE.Mesh(surroundGeo, this.surroundMat);
      this.surroundMesh.position.y = -0.26;
      this.surroundMesh.receiveShadow = true;
      this.scene.add(this.surroundMesh);

      // Reference grid
      this.gridHelperLight = new THREE.GridHelper(48, 48, 0x9fb2c2, 0xc3cfd8);
      this.gridHelperLight.position.y = -0.245;
      this.scene.add(this.gridHelperLight);

      this.gridHelperDark = new THREE.GridHelper(48, 48, 0x10445e, 0x091e2c);
      this.gridHelperDark.position.y = -0.245;
      this.scene.add(this.gridHelperDark);

      // North Arrow compass anchored north of the GIS frame
      this.northArrow = makeNorthArrowSprite();
      this.northArrow.position.set(PLANE_CX - PLANE_W * 0.44, 0.9, PLANE_CZ - PLANE_D * 0.48);
      this.scene.add(this.northArrow);

      // Subtle concentric 8 km geodesic reference ring on ground
      const ringPts = [];
      const radius = 8.0;
      for (let i = 0; i <= 128; i++) {
        const ang = (i / 128) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(ang) * radius, 0.032, Math.sin(ang) * radius));
      }
      const refGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      this.refCircleMat = new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.25 });
      this.groups.buffer.add(new THREE.Line(refGeo, this.refCircleMat));
    }

    buildTerrain() {
      // Base geospatial plinth (grounded study extent slab)
      const plinthGeo = new THREE.BoxGeometry(PLANE_W + 0.5, 0.26, PLANE_D + 0.5);
      this.plinthMat = new THREE.MeshStandardMaterial({
        color: 0xc2bcb0,
        roughness: 0.92,
        metalness: 0.05
      });
      this.plinthMesh = new THREE.Mesh(plinthGeo, this.plinthMat);
      this.plinthMesh.position.set(PLANE_CX, -0.14, PLANE_CZ);
      this.plinthMesh.receiveShadow = true;
      this.groups.terrain.add(this.plinthMesh);

      const edges = new THREE.EdgesGeometry(plinthGeo);
      this.frameMat = new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.45 });
      const frame = new THREE.LineSegments(edges, this.frameMat);
      frame.position.copy(this.plinthMesh.position);
      this.groups.terrain.add(frame);

      // Base neutral GIS canvas texture cache
      this.neutralLightTex = createNeutralGisBaseTexture(true);
      this.neutralDarkTex = createNeutralGisBaseTexture(false);

      // Subdivided raster terrain surface (128x128)
      this.terrainSegs = 128;
      this.terrainGeo = new THREE.PlaneGeometry(PLANE_W, PLANE_D, this.terrainSegs, this.terrainSegs);
      this.terrainGeo.rotateX(-Math.PI / 2);

      this.terrainMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.03,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0.05
      });
      this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
      this.terrainMesh.position.set(PLANE_CX, 0.002, PLANE_CZ);
      this.terrainMesh.receiveShadow = true;
      this.groups.terrain.add(this.terrainMesh);
    }

    buildBufferAndWards() {
      // Actual 8 km buffer boundary polygon outline (EPSG:4326)
      const bufData = window.json_buffer8output_2__export_output_2_29;
      if (bufData && bufData.features) {
        const linePts = [];
        const ribbonFeats = [];
        bufData.features.forEach((feat) => {
          const geom = feat.geometry || {};
          const polys = geom.type === "MultiPolygon" ? geom.coordinates : [geom.coordinates];
          polys.forEach((poly) => {
            (poly || []).forEach((ring) => {
              ribbonFeats.push({ geometry: { type: "LineString", coordinates: ring } });
              for (let i = 0; i < ring.length - 1; i++) {
                const a = toXZ(ring[i][0], ring[i][1]);
                const b = toXZ(ring[i + 1][0], ring[i + 1][1]);
                linePts.push(a[0], 0.09, a[1], b[0], 0.09, b[1]);
              }
            });
          });
        });

        // Crisp 3D ribbon border for the 8 km study buffer so it reads clearly from aerial & mobile shots
        const bufRibGeo = buildRibbonGeometry(ribbonFeats, () => 0.085, 0.028);
        this.bufferRibbonMat = new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.88
        });
        this.groups.buffer.add(new THREE.Mesh(bufRibGeo, this.bufferRibbonMat));

        const bufGeo = new THREE.BufferGeometry();
        bufGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
        this.bufferLineMat = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.82 });
        this.groups.buffer.add(new THREE.LineSegments(bufGeo, this.bufferLineMat));
      }

      // Actual 26 SMC Ward boundaries
      const wardGeoData = window.json_solapur_wards_2026_27;
      const wardStatsByNo = {};
      (A.wardStats || []).forEach((w) => {
        wardStatsByNo[String(w.prabhagNo).padStart(2, "0")] = w;
      });

      if (wardGeoData && wardGeoData.features) {
        const normalLinePts = [];
        const hotLinePts = [];
        const allWardBorderFeats = [];
        const hotWardBorderFeats = [];

        wardGeoData.features.forEach((feat) => {
          const props = feat.properties || {};
          const pno = String(props.Prabhag_No || props.Prabhag_Na || "").padStart(2, "0");
          const wStat = wardStatsByNo[pno] || null;
          const stress = wStat ? wStat.thermalStressScore : 55;
          const isHot = stress >= 62;
          const isCold = stress < 53;

          const geom = feat.geometry || {};
          const polys = geom.type === "MultiPolygon" ? geom.coordinates : [geom.coordinates];
          const tintColor = isHot ? 0xe63928 : isCold ? 0x0d9488 : 0x0284c7;

          polys.forEach((poly) => {
            const shape = createPolygonShape(poly);
            if (shape) {
              const g = new THREE.ShapeGeometry(shape);
              g.rotateX(-Math.PI / 2);
              const m = new THREE.MeshBasicMaterial({
                color: tintColor,
                transparent: true,
                opacity: isHot ? 0.14 : 0.04,
                depthWrite: false,
                side: THREE.DoubleSide
              });
              const mesh = new THREE.Mesh(g, m);
              mesh.position.y = 0.022;
              mesh.userData = {
                kind: "ward",
                prabhagNo: pno,
                label: "Prabhag " + pno,
                wardStat: wStat,
                baseColor: tintColor,
                baseOpacity: isHot ? 0.14 : 0.04,
                polyCoords: poly
              };
              this.groups.wards.add(mesh);
              this.interactiveMeshes.push(mesh);
              this.wardHighlightMeshes[pno] = this.wardHighlightMeshes[pno] || [];
              this.wardHighlightMeshes[pno].push(mesh);
            }

            const outer = poly[0] || [];
            if (outer.length > 2) {
              if (isHot) hotWardBorderFeats.push({ geometry: { type: "LineString", coordinates: outer } });
              else allWardBorderFeats.push({ geometry: { type: "LineString", coordinates: outer } });
            }
            const targetArr = isHot ? hotLinePts : normalLinePts;
            const yH = isHot ? 0.068 : 0.052;
            for (let i = 0; i < outer.length - 1; i++) {
              const a = toXZ(outer[i][0], outer[i][1]);
              const b = toXZ(outer[i + 1][0], outer[i + 1][1]);
              targetArr.push(a[0], yH, a[1], b[0], yH, b[1]);
            }
          });
        });

        if (allWardBorderFeats.length) {
          this.wardRibbonMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.42 });
          this.groups.wards.add(new THREE.Mesh(buildRibbonGeometry(allWardBorderFeats, () => 0.022, 0.026), this.wardRibbonMat));
        }
        if (hotWardBorderFeats.length) {
          this.hotWardRibbonMat = new THREE.MeshBasicMaterial({ color: 0xe62f21, transparent: true, opacity: 0.72 });
          this.groups.wards.add(new THREE.Mesh(buildRibbonGeometry(hotWardBorderFeats, () => 0.032, 0.03), this.hotWardRibbonMat));
        }
        if (normalLinePts.length) {
          const wg = new THREE.BufferGeometry();
          wg.setAttribute("position", new THREE.Float32BufferAttribute(normalLinePts, 3));
          this.wardLineMat = new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.55 });
          this.groups.wards.add(new THREE.LineSegments(wg, this.wardLineMat));
        }
        if (hotLinePts.length) {
          const hg = new THREE.BufferGeometry();
          hg.setAttribute("position", new THREE.Float32BufferAttribute(hotLinePts, 3));
          this.hotWardLineMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.88 });
          this.groups.wards.add(new THREE.LineSegments(hg, this.hotWardLineMat));
        }
      }
    }

    buildWaterAndStreams() {
      // Actual water bodies (Ekruk Tank, Hotgi Pazar Talav, Kamar Talab, etc.)
      const wp = window.json_water_poly_26;
      if (wp && wp.features) {
        this.waterMat = new THREE.MeshStandardMaterial({
          color: 0x0ea5e9,
          emissive: 0x0369a1,
          emissiveIntensity: 0.16,
          roughness: 0.14,
          metalness: 0.42,
          transparent: true,
          opacity: 0.92
        });
        this.waterRimMat = new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.8 });

        wp.features.forEach((feat, idx) => {
          const props = feat.properties || {};
          const geom = feat.geometry || {};
          const polys = geom.type === "MultiPolygon" ? geom.coordinates : [geom.coordinates];
          polys.forEach((poly) => {
            const shape = createPolygonShape(poly);
            if (!shape) return;
            // Grounded water slab with slight elevation so no z-fighting
            const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.032, bevelEnabled: false });
            geo.rotateX(-Math.PI / 2);
            const mesh = new THREE.Mesh(geo, this.waterMat);
            mesh.position.y = 0.008;
            mesh.receiveShadow = true;
            mesh.userData = {
              kind: "water",
              name: props.name || `Water Body #${idx + 1}`,
              fclass: props.fclass || "water",
              areaKm2: ringAreaKm2(poly[0]).toFixed(2),
              polyCoords: poly
            };
            this.groups.water.add(mesh);
            this.interactiveMeshes.push(mesh);

            // Shoreline ring
            const outer = poly[0] || [];
            const pts = [];
            for (let i = 0; i < outer.length - 1; i++) {
              const a = toXZ(outer[i][0], outer[i][1]);
              const b = toXZ(outer[i + 1][0], outer[i + 1][1]);
              pts.push(a[0], 0.043, a[1], b[0], 0.043, b[1]);
            }
            if (pts.length) {
              const lg = new THREE.BufferGeometry();
              lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
              this.groups.water.add(new THREE.LineSegments(lg, this.waterRimMat));
            }
          });
        });
      }

      // Streams / Sina River (water_line_22) rendered as smooth ribbon
      const wl = window.json_water_line_22;
      if (wl && wl.features) {
        const streamRib = buildRibbonGeometry(
          wl.features,
          (f) => ((f.properties && f.properties.fclass) === "river" ? 0.055 : 0.024),
          0.029
        );
        this.streamMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.85 });
        this.groups.water.add(new THREE.Mesh(streamRib, this.streamMat));
      }
    }

    buildCorridors() {
      // Actual OSM Road network (road_25) — extruded width ribbons for arterial hierarchy
      const roads = window.json_road_25;
      if (roads && roads.features) {
        const widthOf = (feat) => {
          const fc = (feat.properties && feat.properties.fclass) || "";
          if (fc === "motorway" || fc === "trunk") return 0.044;
          if (fc === "primary" || fc === "primary_link") return 0.036;
          if (fc === "secondary" || fc === "secondary_link") return 0.026;
          if (fc === "tertiary" || fc === "tertiary_link") return 0.018;
          return 0;
        };

        const majorFeats = roads.features.filter((f) => widthOf(f) > 0);
        // Road casing (subtle shoulder border)
        const casingGeo = buildRibbonGeometry(majorFeats, (f) => widthOf(f) * 1.38, 0.032);
        this.roadCasingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
        this.groups.roads.add(new THREE.Mesh(casingGeo, this.roadCasingMat));

        // Road surface ribbon
        const majorGeo = buildRibbonGeometry(majorFeats, widthOf, 0.036);
        this.majorRoadMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.94 });
        this.groups.roads.add(new THREE.Mesh(majorGeo, this.majorRoadMat));

        // Minor streets as crisp fine lines
        const minorPts = [];
        roads.features.forEach((feat) => {
          if (widthOf(feat) > 0) return;
          const geom = feat.geometry || {};
          const lines = geom.type === "MultiLineString" ? geom.coordinates : [geom.coordinates];
          lines.forEach((line) => {
            for (let i = 0; i < line.length - 1; i++) {
              const a = toXZ(line[i][0], line[i][1]);
              const b = toXZ(line[i + 1][0], line[i + 1][1]);
              minorPts.push(a[0], 0.03, a[1], b[0], 0.03, b[1]);
            }
          });
        });
        if (minorPts.length) {
          const mg = new THREE.BufferGeometry();
          mg.setAttribute("position", new THREE.Float32BufferAttribute(minorPts, 3));
          this.minorRoadMat = new THREE.LineBasicMaterial({
            color: 0x64748b,
            transparent: true,
            opacity: 0.34
          });
          this.groups.roads.add(new THREE.LineSegments(mg, this.minorRoadMat));
        }
      }

      // Railway corridors (railway_24) — crisp double-toned ribbon
      const rail = window.json_railway_24;
      if (rail && rail.features) {
        const rGeo = buildRibbonGeometry(rail.features, () => 0.022, 0.042);
        this.railMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 });
        this.groups.roads.add(new THREE.Mesh(rGeo, this.railMat));
      }
    }

    buildLanduseAndUrbanBlocks() {
      const lu = window.json_landuse_23;
      if (!lu || !lu.features) return;

      const GREEN_CLASSES = new Set(["park", "forest", "recreation_ground", "grass", "scrub"]);
      const BUILT_CLASSES = new Set(["residential", "industrial", "commercial", "retail"]);

      // Architectural, non-neon GIS material palette for realistic Indian urban look
      const PAD_COLORS = {
        residential: 0xd6cfc2,
        industrial: 0xbfc4c9,
        commercial: 0xb4c7d6,
        retail: 0xb9c9d8,
        cemetery: 0xb8c0b4,
        landfill: 0xa69b86,
        farmyard: 0xc2d19e,
        quarry: 0xa8a29e,
        park: 0x70b879,
        forest: 0x4d9961,
        recreation_ground: 0x80c686,
        grass: 0x8ccf88,
        scrub: 0x9ec089
      };

      const padMats = {};
      Object.keys(PAD_COLORS).forEach((k) => {
        padMats[k] = new THREE.MeshStandardMaterial({
          color: PAD_COLORS[k],
          roughness: 0.9,
          metalness: 0.02,
          transparent: true,
          opacity: GREEN_CLASSES.has(k) ? 0.82 : 0.48
        });
      });

      // Realistic procedural facade textures (low-rise stucco/concrete, NO glowing neon skyscrapers!)
      const resTex = createFacadeTexture("#e7dfd2", "#526273", 3, 4);
      const indTex = createFacadeTexture("#cbd5e1", "#475569", 1, 3);
      const comTex = createFacadeTexture("#d6e2ec", "#2f4e68", 4, 5);

      const resBlocks = [];
      const indBlocks = [];
      const comBlocks = [];
      const treePlacements = [];

      const pushBlocksInsidePoly = (poly, fc, seedBase) => {
        const outerXZ = (poly[0] || []).map((pt) => toXZ(pt[0], pt[1]));
        if (outerXZ.length < 3) return;
        const holesXZ = [];
        for (let h = 1; h < poly.length; h++) {
          holesXZ.push((poly[h] || []).map((pt) => toXZ(pt[0], pt[1])));
        }

        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        outerXZ.forEach(([x, z]) => {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        });

        // Cap sampling density per huge polygon to keep performance silky smooth on mobile
        const isRes = fc === "residential";
        const isInd = fc === "industrial";
        const step = isInd ? 0.23 : isRes ? 0.145 : 0.16;
        const angle = (seedBase - 0.5) * 0.55; // Slight natural neighborhood orientation variation

        const maxSamples = isRes ? 85 : isInd ? 55 : 35;
        let placed = 0;

        for (let x = minX + step * 0.45; x < maxX - step * 0.35; x += step) {
          for (let z = minZ + step * 0.45; z < maxZ - step * 0.35; z += step) {
            if (placed >= maxSamples) return;
            const s1 = hashSeed(`${fc}_${x.toFixed(2)}_${z.toFixed(2)}`);
            // Leave narrow realistic street/courtyard gaps (~25% spacing)
            if (isRes && s1 < 0.22) continue;
            if (isInd && s1 < 0.32) continue;
            const jx = x + (s1 - 0.5) * step * 0.28;
            const jz = z + (hashSeed(`j_${x}_${z}`) - 0.5) * step * 0.28;
            if (!pointInPolyWithHoles(jx, jz, outerXZ, holesXZ)) continue;

            // Solapur-appropriate low-rise conceptual heights (NO skyscrapers!)
            // Scale: 1 km horizontal = 1 unit; modest visual exaggeration (~4x-6x vertical)
            // so 2-4 storey buildings read cleanly without distorting geography.
            const sH = hashSeed(`h_${x.toFixed(3)}_${z.toFixed(3)}`);
            if (isRes) {
              const w = 0.068 + sH * 0.044;
              const d = 0.056 + s1 * 0.036;
              const h = 0.095 + Math.pow(sH, 1.4) * 0.165; // conceptual 2–4 storeys
              resBlocks.push({ x: jx, z: jz, w, d, h, rot: angle });
            } else if (isInd) {
              const w = 0.115 + sH * 0.075;
              const d = 0.08 + s1 * 0.045;
              const h = 0.075 + sH * 0.075; // conceptual low-slung industrial sheds
              indBlocks.push({ x: jx, z: jz, w, d, h, rot: angle * 0.5 });
            } else {
              const w = 0.085 + sH * 0.045;
              const d = 0.07 + s1 * 0.035;
              const h = 0.16 + sH * 0.14; // conceptual 3–5 storey commercial/retail
              comBlocks.push({ x: jx, z: jz, w, d, h, rot: angle });
            }
            placed++;
          }
        }
      };

      const pushTreesInsidePoly = (poly, fc) => {
        const outerXZ = (poly[0] || []).map((pt) => toXZ(pt[0], pt[1]));
        if (outerXZ.length < 3) return;
        const holesXZ = [];
        for (let h = 1; h < poly.length; h++) {
          holesXZ.push((poly[h] || []).map((pt) => toXZ(pt[0], pt[1])));
        }
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        outerXZ.forEach(([x, z]) => {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        });

        const step = fc === "forest" ? 0.065 : fc === "park" ? 0.055 : 0.085;
        let placed = 0;
        const cap = fc === "forest" ? 45 : 22;
        for (let x = minX + step * 0.3; x < maxX; x += step) {
          for (let z = minZ + step * 0.3; z < maxZ; z += step) {
            if (placed >= cap) return;
            const s = hashSeed(`t_${fc}_${x.toFixed(3)}_${z.toFixed(3)}`);
            const jx = x + (s - 0.5) * step * 0.5;
            const jz = z + (hashSeed(`tz_${x}_${z}`) - 0.5) * step * 0.5;
            if (!pointInPolyWithHoles(jx, jz, outerXZ, holesXZ)) continue;
            treePlacements.push({
              x: jx,
              z: jz,
              s: 0.72 + s * 0.65,
              h: 0.08 + s * 0.065,
              dark: s > 0.45
            });
            placed++;
          }
        }
      };

      // Build actual land-use polygon pads & collect conceptual block / tree positions
      lu.features.forEach((feat, idx) => {
        const props = feat.properties || {};
        const fc = String(props.fclass || "residential").toLowerCase();
        const isGreen = GREEN_CLASSES.has(fc);
        const padMat = padMats[fc] || padMats.residential;
        const seed = hashSeed((props.osm_id || idx) + "_" + fc);
        const geom = feat.geometry || {};
        const polys = geom.type === "MultiPolygon" ? geom.coordinates : [geom.coordinates];

        polys.forEach((poly) => {
          const shape = createPolygonShape(poly);
          if (!shape) return;
          const depth = isGreen ? 0.022 : 0.018;
          const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
          geo.rotateX(-Math.PI / 2);
          const mesh = new THREE.Mesh(geo, padMat);
          mesh.position.y = 0.012;
          mesh.receiveShadow = true;
          mesh.userData = {
            kind: isGreen ? "green" : "landuse",
            fclass: fc,
            name: props.name || `${fc.replace(/_/g, " ")} zone`,
            osmId: props.osm_id || "OSM",
            areaKm2: ringAreaKm2(poly[0]).toFixed(3),
            polyCoords: poly,
            conceptualHeightNote: BUILT_CLASSES.has(fc)
              ? "Conceptual Massing: Subdivided low-rise blocks extruded inside real OSM landuse_23 polygon. Individual building footprints & measured heights are unavailable in this repository."
              : "Actual OSM green/open-space land-use polygon (EPSG:4326)."
          };
          (isGreen ? this.groups.green : this.groups.landuse).add(mesh);
          this.interactiveMeshes.push(mesh);

          if (BUILT_CLASSES.has(fc)) {
            pushBlocksInsidePoly(poly, fc, seed);
          } else if (isGreen) {
            pushTreesInsidePoly(poly, fc);
          }
        });
      });

      // Helper to build an InstancedMesh of grounded architectural blocks
      const buildBlockInstances = (list, sideMat, roofColor, label) => {
        if (!list.length) return null;
        // Unit box whose bottom sits at y = 0 (shifted +0.5 in Y)
        const boxGeo = new THREE.BoxGeometry(1, 1, 1);
        boxGeo.translate(0, 0.5, 0);

        const roofMat = new THREE.MeshStandardMaterial({
          color: roofColor,
          roughness: 0.82,
          metalness: 0.08
        });
        const mats = [sideMat, sideMat, roofMat, sideMat, sideMat, sideMat];
        const im = new THREE.InstancedMesh(boxGeo, mats, list.length);
        im.castShadow = true;
        im.receiveShadow = true;

        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        const baseRgb = new THREE.Color(roofColor);
        list.forEach((b, i) => {
          // Foundation reaches slightly below datum (-0.02) so zero floating occurs
          dummy.position.set(b.x, 0.022, b.z);
          dummy.rotation.set(0, b.rot, 0);
          dummy.scale.set(b.w, b.h, b.d);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);

          // Subtle natural rooftop/block variation
          const shade = 0.88 + hashSeed(`c_${label}_${i}`) * 0.22;
          color.copy(baseRgb).multiplyScalar(shade);
          im.setColorAt(i, color);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        this.groups.landuse.add(im);
        return im;
      };

      this.resFacadeMat = new THREE.MeshStandardMaterial({ map: resTex, roughness: 0.78, metalness: 0.06 });
      this.indFacadeMat = new THREE.MeshStandardMaterial({ map: indTex, roughness: 0.65, metalness: 0.22 });
      this.comFacadeMat = new THREE.MeshStandardMaterial({ map: comTex, roughness: 0.55, metalness: 0.25 });

      this.resBlocksMesh = buildBlockInstances(resBlocks, this.resFacadeMat, 0xe8dfd1, "res");
      this.indBlocksMesh = buildBlockInstances(indBlocks, this.indFacadeMat, 0x9aa5b1, "ind");
      this.comBlocksMesh = buildBlockInstances(comBlocks, this.comFacadeMat, 0xc3d5e5, "com");

      this.conceptualBlockCounts = {
        residential: resBlocks.length,
        industrial: indBlocks.length,
        commercial: comBlocks.length,
        trees: treePlacements.length
      };

      // Realistic low-poly trees inside real OSM park/forest polygons (2 draw calls total!)
      if (treePlacements.length) {
        const trunkGeo = new THREE.CylinderGeometry(0.008, 0.011, 0.045, 5);
        trunkGeo.translate(0, 0.0225, 0);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 });
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePlacements.length);

        const crownGeo = new THREE.DodecahedronGeometry(0.045, 1);
        crownGeo.translate(0, 0.072, 0);
        const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });
        const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePlacements.length);
        crowns.castShadow = true;
        crowns.receiveShadow = true;

        const dummy = new THREE.Object3D();
        const c = new THREE.Color();
        treePlacements.forEach((tr, i) => {
          dummy.position.set(tr.x, 0.028, tr.z);
          dummy.rotation.set(0, hashSeed(`r_${i}`) * Math.PI, 0);
          dummy.scale.set(tr.s, tr.s * 1.05, tr.s);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          crowns.setMatrixAt(i, dummy.matrix);
          c.setHex(tr.dark ? 0x2f7d4a : 0x4ca35a);
          crowns.setColorAt(i, c);
        });
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;
        if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
        this.groups.green.add(trunks);
        this.groups.green.add(crowns);
      }
    }

    buildHotspotBeaconsAndLabels() {
      const wards = A.wardStats || [];
      const topHotspots = wards.slice(0, 5);
      const topCools = [...wards].sort((a, b) => a.thermalStressScore - b.thermalStressScore).slice(0, 2);

      topHotspots.forEach((w, idx) => {
        const [x, z] = toXZ(w.centroid[1], w.centroid[0]);
        const col = idx < 2 ? 0xdc2626 : 0xea580c;

        // Clean architectural GIS pin marker (not futuristic laser pillar)
        const stemGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.92, 10);
        const stemMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 });
        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.set(x, 0.48, z);

        const capGeo = new THREE.SphereGeometry(0.14, 16, 12);
        const capMat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.35,
          roughness: 0.3
        });
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(x, 0.98, z);
        cap.userData = {
          kind: "hotspot",
          wardStat: w,
          label: `${w.label} Hotspot (#${w.rank})`
        };
        this.groups.hotspots.add(stem);
        this.groups.hotspots.add(cap);
        this.interactiveMeshes.push(cap);

        const ringGeo = new THREE.RingGeometry(0.24, 0.36, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(x, 0.075, z);
        this.groups.hotspots.add(ring);
        this.beaconHalos.push({ ring, phase: idx * 1.1 });
      });

      topCools.forEach((w, idx) => {
        const [x, z] = toXZ(w.centroid[1], w.centroid[0]);
        const ringGeo = new THREE.RingGeometry(0.22, 0.34, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x0284c7,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(x, 0.075, z);
        this.groups.hotspots.add(ring);
        this.beaconHalos.push({ ring, phase: 3.1 + idx });
      });

      // Verified Solapur Geographic Callouts
      const labels = [
        { title: "Solapur Urban Core", sub: "17.66°N, 75.89°E · 26 Wards", lat: 17.666, lng: 75.902, y: 1.55, color: "#38bdf8" },
        { title: "Prabhag 26 Hotspot", sub: "Rank #1 · Stress 67.4", lat: 17.5946, lng: 75.9185, y: 1.65, color: "#f87171" },
        { title: "Ekruk Tank", sub: "Blue Cooling Sink", lat: 17.717, lng: 75.925, y: 1.15, color: "#38bdf8" },
        { title: "Sina River", sub: "West Riparian Corridor", lat: 17.645, lng: 75.775, y: 1.10, color: "#34d399" },
        { title: "8 km Study Buffer", sub: "82 Villages · ~897.73 km²", lat: 17.552, lng: 75.815, y: 1.05, color: "#2dd4bf" }
      ];

      labels.forEach((lb) => {
        const [x, z] = toXZ(lb.lng, lb.lat);
        const sp = makeSpriteLabel(lb.title, lb.sub, lb.color, true);
        sp.position.set(x, lb.y, z);
        this.groups.labels.add(sp);
      });
    }

    // Yellow highlight outline when a user selects a ward/parcel/water body (inspired by reference video)
    showSelectionHighlight(polyCoords) {
      while (this.groups.selection.children.length) {
        const child = this.groups.selection.children.pop();
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      }
      if (!polyCoords || !polyCoords[0]) return;
      const shape = createPolygonShape(polyCoords);
      if (shape) {
        const g = new THREE.ShapeGeometry(shape);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const fill = new THREE.Mesh(g, m);
        fill.position.y = 0.06;
        this.groups.selection.add(fill);
      }
      const outer = polyCoords[0];
      const pts = [];
      for (let i = 0; i < outer.length - 1; i++) {
        const a = toXZ(outer[i][0], outer[i][1]);
        const b = toXZ(outer[i + 1][0], outer[i + 1][1]);
        pts.push(a[0], 0.085, a[1], b[0], 0.085, b[1]);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      this.groups.selection.add(
        new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 1.0 }))
      );
    }

    clearSelectionHighlight() {
      this.showSelectionHighlight(null);
    }

    setThemeMode(mode, rerenderOverlay = true) {
      this.themeMode = mode === "dark" ? "dark" : "daylight";
      const isLight = this.themeMode === "daylight";

      this.scene.background.setHex(isLight ? 0xcfdce8 : 0x030a12);
      this.scene.fog.color.setHex(isLight ? 0xd8e3ec : 0x030a12);
      this.surroundMat.color.setHex(isLight ? 0xd8d3c6 : 0x06111c);
      this.plinthMat.color.setHex(isLight ? 0xc2bcb0 : 0x071522);
      this.frameMat.color.setHex(isLight ? 0x0284c7 : 0x00d4b6);
      this.gridHelperLight.visible = isLight;
      this.gridHelperDark.visible = !isLight;

      this.hemiLight.color.setHex(isLight ? 0xf0f7ff : 0x89c4f4);
      this.hemiLight.groundColor.setHex(isLight ? 0x8d8374 : 0x0a1622);
      this.hemiLight.intensity = isLight ? 0.88 : 0.65;
      this.sunLight.intensity = isLight ? 1.05 : 0.72;
      this.sunLight.color.setHex(isLight ? 0xfff7ea : 0xcce4ff);
      this.rimLight.intensity = isLight ? 0.30 : 0.50;

      if (this.majorRoadMat) this.majorRoadMat.color.setHex(isLight ? 0x334155 : 0xfbbf24);
      if (this.roadCasingMat) this.roadCasingMat.color.setHex(isLight ? 0xffffff : 0x0f172a);
      if (this.minorRoadMat) {
        this.minorRoadMat.color.setHex(isLight ? 0x64748b : 0x7aa7c7);
        this.minorRoadMat.opacity = isLight ? 0.30 : 0.20;
      }
      if (this.wardRibbonMat) this.wardRibbonMat.color.setHex(isLight ? 0x0f172a : 0x38bdf8);
      if (this.wardLineMat) this.wardLineMat.color.setHex(isLight ? 0x0284c7 : 0x38bdf8);
      if (this.bufferRibbonMat) this.bufferRibbonMat.color.setHex(isLight ? 0x0369a1 : 0x00e5ff);
      if (this.refCircleMat) this.refCircleMat.color.setHex(isLight ? 0x0284c7 : 0x00d4b6);
      if (this.waterRimMat) this.waterRimMat.color.setHex(isLight ? 0x0369a1 : 0x38bdf8);

      if (rerenderOverlay && this.overlayId === "gis_base") {
        this.applyOverlay("gis_base");
      }
    }

    setBlockOpacity(val) {
      const op = Math.max(0, Math.min(1, val));
      [this.resBlocksMesh, this.indBlocksMesh, this.comBlocksMesh].forEach((m) => {
        if (!m) return;
        const arr = Array.isArray(m.material) ? m.material : [m.material];
        arr.forEach((mat) => {
          mat.transparent = op < 0.99;
          mat.opacity = op;
        });
      });
    }

    applyOverlay(rasterId) {
      this.overlayId = rasterId;

      if (rasterId === "gis_base") {
        const isLight = this.themeMode === "daylight";
        this.terrainMat.map = isLight ? this.neutralLightTex : this.neutralDarkTex;
        this.terrainMat.needsUpdate = true;
        this.terrainMat.opacity = 1;
        this.terrainMat.transparent = false;
        this.updateTerrainReliefFromData("gis_base", null);
        if (this.onLegendUpdate) {
          this.onLegendUpdate({
            id: "gis_base",
            title: "GIS Base Morphology (2025)",
            sensor: "OSM Vectors · EPSG:4326",
            width: 230,
            height: 26,
            palette: ["#e8dfd1", "#9aa5b1", "#4d9961", "#0ea5e9", "#334155"],
            labels: ["Residential (est.)", "Industrial (est.)", "Parks & Forests", "Water Bodies", "Arterial Roads"]
          });
        }
        return;
      }

      const r = (A.rasterStats && A.rasterStats[rasterId]) || null;
      if (!r) return;

      if (this.onLegendUpdate) {
        this.onLegendUpdate(r);
      }

      const fileUrl = "data/" + r.file;
      if (this.textureCache[rasterId]) {
        this.terrainMat.map = this.textureCache[rasterId];
        this.terrainMat.needsUpdate = true;
        this.updateTerrainReliefFromData(rasterId, r);
        return;
      }

      const loader = new THREE.TextureLoader();
      loader.load(
        fileUrl,
        (tex) => {
          tex.encoding = THREE.sRGBEncoding;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = r.pixelated ? THREE.NearestFilter : THREE.LinearFilter;
          this.textureCache[rasterId] = tex;
          if (this.overlayId === rasterId) {
            this.terrainMat.map = tex;
            this.terrainMat.needsUpdate = true;
          }
          this.sampleRasterHeights(rasterId, r, tex.image);
          if (this.overlayId === rasterId) {
            this.updateTerrainReliefFromData(rasterId, r);
          }
        },
        undefined,
        () => {
          this.updateTerrainReliefFromData(rasterId, r);
        }
      );
    }

    sampleRasterHeights(rasterId, r, img) {
      try {
        const w = this.terrainSegs + 1;
        const h = this.terrainSegs + 1;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h).data;
        const pal = (r.palette || []).map(hexToRgb);
        const arr = new Float32Array(w * h);

        for (let i = 0; i < w * h; i++) {
          if (px[i * 4 + 3] < 40) {
            arr[i] = 0;
            continue;
          }
          const pr = px[i * 4], pg = px[i * 4 + 1], pb = px[i * 4 + 2];
          let bestClass = 0, bestDist = 1e9;
          for (let k = 0; k < pal.length; k++) {
            const d = (pr - pal[k][0]) ** 2 + (pg - pal[k][1]) ** 2 + (pb - pal[k][2]) ** 2;
            if (d < bestDist) { bestDist = d; bestClass = k; }
          }
          arr[i] = 0.08 + (bestClass / Math.max(pal.length - 1, 1)) * 0.92;
        }
        this.reliefHeightCache[rasterId] = arr;
      } catch (_err) {
        // file:// CORS fallback handled cleanly below
      }
    }

    updateTerrainReliefFromData(rasterId, r) {
      const pos = this.terrainGeo.attributes.position;
      const count = pos.count;
      if (!this.reliefEnabled || rasterId === "gis_base" || (r && r.pixelated)) {
        for (let i = 0; i < count; i++) pos.setY(i, 0);
        pos.needsUpdate = true;
        this.terrainGeo.computeVertexNormals();
        return;
      }

      const cached = this.reliefHeightCache[rasterId];
      // Subtle relief capped below urban blocks so roads/blocks never disappear underneath
      const maxH = 0.36;
      if (cached && cached.length === count) {
        for (let i = 0; i < count; i++) {
          pos.setY(i, cached[i] * maxH * 0.55);
        }
      } else {
        const pts = [];
        (A.wardStats || []).forEach((w) => {
          const m = w.metrics && (w.metrics[rasterId] || w.metrics.day_uhi_2025);
          if (m && w.centroid) {
            const xz = toXZ(w.centroid[1], w.centroid[0]);
            pts.push({ x: xz[0], z: xz[1], v: (m.meanClass - 1) / 4 });
          }
        });
        for (let i = 0; i < count; i++) {
          const vx = pos.getX(i) + PLANE_CX;
          const vz = pos.getZ(i) + PLANE_CZ;
          if (Math.hypot(vx, vz) > 14.8) { pos.setY(i, 0); continue; }
          let num = 0, den = 0;
          for (let j = 0; j < pts.length; j++) {
            const w = 1 / ((vx - pts[j].x) ** 2 + (vz - pts[j].z) ** 2 + 2.2);
            num += pts[j].v * w;
            den += w;
          }
          pos.setY(i, (den > 0 ? num / den : 0.3) * maxH * 0.55);
        }
      }
      pos.needsUpdate = true;
      this.terrainGeo.computeVertexNormals();
    }

    setRelief(enabled) {
      this.reliefEnabled = !!enabled;
      const r = A.rasterStats && A.rasterStats[this.overlayId];
      this.updateTerrainReliefFromData(this.overlayId, r || null);
    }

    setDayNight(mode, autoSwitchThermal) {
      this.dayNight = mode === "night" ? "night" : "day";
      const isNight = this.dayNight === "night";
      this.setThemeMode(isNight ? "dark" : "daylight", true);
      if (isNight) {
        this.sunLight.intensity = 0.45;
        this.sunLight.color.setHex(0x93c5fd);
      }
      if (autoSwitchThermal) {
        this.applyOverlay(isNight ? "night_uhi_2025" : "day_uhi_2025");
      }
    }

    setLayerVis(key, visible) {
      if (this.groups[key]) this.groups[key].visible = !!visible;
      this.layerVis[key] = !!visible;
    }

    setCameraPreset(presetName, durationMs = 900) {
      const p = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.aerial;
      this.camAnim = {
        startTime: performance.now(),
        duration: durationMs,
        fromPos: this.camera.position.clone(),
        fromTarget: this.controls.target.clone(),
        toPos: new THREE.Vector3(...p.pos),
        toTarget: new THREE.Vector3(...p.target)
      };
    }

    setCinemaCamera(posArr, targetArr) {
      this.camAnim = null;
      this.camera.position.set(posArr[0], posArr[1], posArr[2]);
      this.controls.target.set(targetArr[0], targetArr[1], targetArr[2]);
      this.camera.lookAt(this.controls.target);
    }

    setCityFocusMode(cinemaActive) {
      this.externalCameraLock = !!cinemaActive;
      this.controls.enabled = !cinemaActive;
      if (cinemaActive) this.clearSelectionHighlight();
    }

    getCanvas() {
      return this.renderer.domElement;
    }

    resize() {
      if (!this.container || !this.renderer) return;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (w < 10 || h < 10) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    bindEvents() {
      this._onResize = () => this.resize();
      window.addEventListener("resize", this._onResize);

      let downX = 0, downY = 0;
      const dom = this.renderer.domElement;
      dom.addEventListener("pointerdown", (e) => {
        downX = e.clientX;
        downY = e.clientY;
      });
      dom.addEventListener("pointerup", (e) => {
        if (this.externalCameraLock) return;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;

        const rect = dom.getBoundingClientRect();
        this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
        if (hits.length) {
          const ud = hits[0].object.userData;
          this.showSelectionHighlight(ud.polyCoords || null);
          this.onInspect(ud);
        } else {
          this.clearSelectionHighlight();
        }
      });
    }

    animate() {
      if (this._disposed) return;
      requestAnimationFrame(() => this.animate());

      const now = performance.now();
      const t = now * 0.001;

      if (this.camAnim) {
        const u = Math.min(1, (now - this.camAnim.startTime) / this.camAnim.duration);
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, ease);
        this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, ease);
        if (u >= 1) this.camAnim = null;
      }

      // Subtle pulse on hotspot/coldspot rings
      for (let i = 0; i < this.beaconHalos.length; i++) {
        const item = this.beaconHalos[i];
        const s = 0.88 + 0.30 * Math.sin(t * 2.1 + item.phase);
        item.ring.scale.set(s, s, 1);
        item.ring.material.opacity = 0.42 + 0.32 * Math.cos(t * 2.1 + item.phase);
      }

      // Subtle water specular shimmer
      if (this.waterMat) {
        this.waterMat.emissiveIntensity = 0.14 + 0.05 * Math.sin(t * 1.4);
      }

      if (!this.externalCameraLock) {
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);
    }

    dispose() {
      this._disposed = true;
      window.removeEventListener("resize", this._onResize);
      if (this.controls) this.controls.dispose();
      if (this.renderer) this.renderer.dispose();
    }
  }

  window.SolapurCity3D = {
    create(opts) {
      return new SolapurCity3DEngine(opts);
    },
    CAMERA_PRESETS
  };
})();
