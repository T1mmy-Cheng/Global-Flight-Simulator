/**
 * Cesium Viewer Setup
 *
 * Configures CesiumJS with World Terrain + Ion imagery + OSM Buildings when VITE_CESIUM_ION_TOKEN
 * is present, falling back to Google Photorealistic 3D Tiles + OpenStreetMap when unavailable.
 */

import 'cesium/Build/Cesium/Widgets/widgets.css';
import {
  Viewer,
  Ion,
  ClockRange,
  ClockStep,
  JulianDate,
  Cartesian3,
  EllipsoidTerrainProvider,
  ArcGISTiledElevationTerrainProvider,
  type TerrainProvider,
  UrlTemplateImageryProvider,
  createWorldImageryAsync,
  createWorldTerrainAsync,
  IonWorldImageryStyle,
  ScreenSpaceEventType,
  createOsmBuildingsAsync,
  buildModuleUrl,
  Cesium3DTileset,
  createGooglePhotorealistic3DTileset,
  GoogleMaps,
  Color,
} from 'cesium';

const cesiumBaseUrl = `${window.location.origin}/cesium/`;
(globalThis as typeof globalThis & { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = cesiumBaseUrl;
const setCesiumBaseUrl = (buildModuleUrl as unknown as {
  setBaseUrl?: (baseUrl: string) => void;
});
setCesiumBaseUrl.setBaseUrl?.(cesiumBaseUrl);

declare global {
  interface Window {
    CESIUM_ION_TOKEN?: string;
  }
}

const CESIUM_ION_TOKEN = (
  (import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined)
  ?? (typeof window !== 'undefined' ? window.CESIUM_ION_TOKEN : undefined)
  ?? ''
).trim();

export interface ViewerOptions {
  container: string | HTMLElement;
  ionToken?: string;
  requestRenderMode?: boolean;
  enableWorldTerrain?: boolean;
  enableOSMBuildings?: boolean;
  enableIonImagery?: boolean;
  enableGoogleTiles?: boolean;
  preferredWorldSource?: 'cesium' | 'google';
  googleMapsApiKey?: string;
}

/** Result of viewer creation with additional helpers */
export interface ViewerResult {
  viewer: Viewer;
  osmBuildings: Awaited<ReturnType<typeof createOsmBuildingsAsync>> | null;
  googleTileset: Cesium3DTileset | null;
  hasValidToken: boolean;
  hasGoogleTiles: boolean;
}

/**
 * Creates and configures a Cesium Viewer with World Terrain, Ion imagery, OSM Buildings,
 * and Google Photorealistic 3D Tiles as fallback.
 */
export async function createViewer(options: ViewerOptions): Promise<ViewerResult> {
  const { 
    container, 
    ionToken = CESIUM_ION_TOKEN, 
    requestRenderMode = false,
    enableWorldTerrain = true,
    enableOSMBuildings = true,
    enableIonImagery = true,
    enableGoogleTiles = true,
    preferredWorldSource = 'cesium',
    googleMapsApiKey,
  } = options;

  const hasValidToken = Boolean(
    ionToken
    && ionToken !== 'YOUR_CESIUM_ION_TOKEN_HERE'
    && !/^<.*>$/.test(ionToken)
  );

  if (hasValidToken) {
    Ion.defaultAccessToken = ionToken;
  } else {
    console.warn('[Cesium] No valid Ion token provided (VITE_CESIUM_ION_TOKEN). Using fallback terrain/imagery. Get a free token at https://cesium.com/ion/tokens');
  }
  const configuredGoogleMapsApiKey = (
    googleMapsApiKey
    ?? (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)
    ?? ''
  ).trim();
  if (configuredGoogleMapsApiKey) {
    GoogleMaps.defaultApiKey = configuredGoogleMapsApiKey;
  }

  let terrainProvider: TerrainProvider =
    new EllipsoidTerrainProvider();
  let has3DTerrain = false;
  const preferGoogle = preferredWorldSource === 'google';
  if (hasValidToken && enableWorldTerrain && !preferGoogle) {
    try {
      const worldTerrainProvider = await createWorldTerrainAsync();
      terrainProvider = worldTerrainProvider;
      worldTerrainProvider.errorEvent.addEventListener((error) => {
        console.error('[Cesium] Cesium World Terrain tile/asset error:', error);
      });
      has3DTerrain = true;
      console.log('[Cesium] Cesium World Terrain loaded successfully');
    } catch (err) {
      console.error('[Cesium] Cesium World Terrain failed to initialize:', err);
      try {
        const arcgisTerrain = await ArcGISTiledElevationTerrainProvider.fromUrl(
          'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer'
        );
        terrainProvider = arcgisTerrain;
        has3DTerrain = true;
        console.log('[Cesium] Fallback ArcGIS World Elevation 3D terrain loaded successfully');
      } catch (arcgisErr) {
        console.warn('[Cesium] Fallback ArcGIS terrain unavailable, using EllipsoidTerrainProvider:', arcgisErr);
        terrainProvider = new EllipsoidTerrainProvider();
      }
    }
  } else if (preferGoogle) {
    console.log('[Cesium] Google 3D World selected; Cesium World Terrain disabled');
  } else if (!enableWorldTerrain) {
    console.log('[Cesium] World Terrain disabled in settings');
  }

  const viewer = new Viewer(container, {
    terrainProvider,
    baseLayer: false,

    sceneModePicker: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    infoBox: false,
    selectionIndicator: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    vrButton: false,

    requestRenderMode,
    maximumRenderTimeChange: 0.0,
    orderIndependentTranslucency: true,
    contextOptions: {
      webgl: {
        alpha: false,
        antialias: true,
        preserveDrawingBuffer: true,
      },
    },
  });

  // Imagery setup: Ion Aerial with fallback to CartoDB Dark Matter
  let imageryLoaded = false;
  if (!preferGoogle && hasValidToken && enableIonImagery) {
    try {
      const ionImagery = await createWorldImageryAsync({
        style: IonWorldImageryStyle.AERIAL_WITH_LABELS,
      });
      viewer.imageryLayers.addImageryProvider(ionImagery);
      imageryLoaded = true;
      console.log('[Cesium] Ion World Imagery loaded successfully');
    } catch (err) {
      console.warn('[Cesium] Ion imagery unavailable, falling back to OpenStreetMap:', err);
    }
  } else if (preferGoogle) {
    console.log('[Cesium] Google 3D World selected; Cesium Ion imagery disabled');
  } else if (!enableIonImagery) {
    console.log('[Cesium] Ion Imagery disabled in settings');
  }

  if (!imageryLoaded) {
    try {
      viewer.imageryLayers.addImageryProvider(
        new UrlTemplateImageryProvider({
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          credit: '© Esri — Source: Esri, Maxar, Earthstar Geographics',
          maximumLevel: 19,
        })
      );
      console.log('[Cesium] OpenStreetMap imagery loaded as fallback');
    } catch (err) {
      console.warn('[Cesium] OpenStreetMap imagery unavailable:', err);
    }
  }

  // Load OSM Buildings (3D buildings) - requires valid Ion token
  let osmBuildings: Awaited<ReturnType<typeof createOsmBuildingsAsync>> | null = null;
  if (!preferGoogle && hasValidToken && enableOSMBuildings) {
    try {
      osmBuildings = await createOsmBuildingsAsync();
      viewer.scene.primitives.add(osmBuildings);
      console.log('[Cesium] OSM Buildings loaded successfully');
    } catch (err) {
      console.warn('[Cesium] Failed to load OSM Buildings:', err);
    }
  } else if (preferGoogle) {
    console.log('[Cesium] Google 3D World selected; OSM Buildings disabled');
  } else if (!enableOSMBuildings) {
    console.log('[Cesium] OSM Buildings disabled in settings');
  } else {
    console.warn('[Cesium] OSM Buildings skipped (requires valid Ion token)');
  }

  // Load Google Photorealistic 3D Tiles only when Cesium Ion World Terrain/OSM
  // initialization cannot provide the 3D world.
  let googleTileset: Cesium3DTileset | null = null;
  let hasGoogleTiles = false;
  const ionWorldReady = has3DTerrain && Boolean(osmBuildings);
  if (enableGoogleTiles && (preferGoogle || !ionWorldReady)) {
    try {
      console.log('[Cesium] Loading Google Photorealistic 3D Tiles...');
      googleTileset = await createGooglePhotorealistic3DTileset(
        configuredGoogleMapsApiKey ? { key: configuredGoogleMapsApiKey } : undefined,
        { maximumScreenSpaceError: 16 }
      );
      viewer.scene.primitives.add(googleTileset);
      hasGoogleTiles = true;
      console.log('[Cesium] Google Photorealistic 3D Tiles loaded successfully');
    } catch (err) {
      console.warn('[Cesium] Failed to load Google 3D Tiles:', err);
      console.warn('[Cesium] Note: Google 3D Tiles requires a Google Maps Platform API key with "3D Tiles API" enabled');
      hasGoogleTiles = false;
    }
  }

  const clock = viewer.clock;
  clock.clockRange = ClockRange.CLAMPED;
  clock.clockStep = ClockStep.SYSTEM_CLOCK_MULTIPLIER;
  clock.multiplier = 1.0;
  clock.shouldAnimate = true;
  clock.currentTime = JulianDate.now();

  // Disable double-click entity tracking
  viewer.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

  const scene = viewer.scene;
  scene.globe.baseColor = Color.fromCssColorString('#7f8793');
  scene.globe.depthTestAgainstTerrain = has3DTerrain;
  scene.fog.enabled = true;
  scene.fog.density = 0.00012;
  scene.fog.minimumBrightness = 0.15;
  scene.logarithmicDepthBuffer = true;

  // Enable lighting for 3D buildings
  scene.globe.enableLighting = true;

  if (requestRenderMode) {
    scene.requestRender();
  }

  return { viewer, osmBuildings, googleTileset, hasValidToken, hasGoogleTiles };
}

export function updateChaseCamera(
  viewer: Viewer,
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number,
  headingDeg: number,
  distanceMeters: number = 120,
  pitchDeg: number = -15
): void {
  const R = 6371000;
  const headingRad = (headingDeg * Math.PI) / 180;
  const latRad = (latitudeDeg * Math.PI) / 180;
  const northOffset = -distanceMeters * Math.sin((15 * Math.PI) / 180) * 0 - distanceMeters * Math.cos(headingRad);
  const eastOffset = -distanceMeters * Math.sin(headingRad);

  const camLat = latitudeDeg + (northOffset / R) * (180 / Math.PI);
  const camLon = longitudeDeg + (eastOffset / (R * Math.cos(latRad))) * (180 / Math.PI);

  viewer.camera.setView({
    destination: Cartesian3.fromDegrees(camLon, camLat, heightMeters + 22),
    orientation: {
      heading: headingRad,
      pitch: (pitchDeg * Math.PI) / 180,
      roll: 0,
    },
  });
}

export function destroyViewer(viewer: Viewer): void {
  if (!viewer.isDestroyed()) {
    viewer.destroy();
  }
}