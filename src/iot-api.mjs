/* Jembatan website <-> ESP32-C3 Smart Poultry.
   Kontrak API lengkap: docs/iot-backend.md */

export const MUSIC_TRACKS = [
  'Relaxing Music Farm Animals',
  'Calming Piano Music',
  'Music for Chickens (1 jam)',
  'Calming Music to Relax Your Hen',
];

export const DEVICE_URL_KEY = 'smartPoultry.deviceUrl';

export function normalizeBaseUrl(value) {
  const raw = String(value ?? '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
}

export function createIotClient({ baseUrl, fetchImpl = globalThis.fetch, timeoutMs = 4000 } = {}) {
  const base = normalizeBaseUrl(baseUrl);
  if (!base) throw new Error('Alamat perangkat belum diisi');

  async function request(path, params) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      // Form-urlencoded = "simple request": browser tidak perlu preflight CORS
      const init = params
        ? { method: 'POST', body: new URLSearchParams(params), signal: ctrl.signal }
        : { method: 'GET', signal: ctrl.signal };
      const res = await fetchImpl(`${base}${path}`, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Perangkat menolak perintah (${res.status})`);
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Perangkat tidak merespons');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  const flag = (on) => (on ? '1' : '0');

  return {
    baseUrl: base,
    getStatus: () => request('/api/status'),
    setLamp: (on) => request('/api/lamp', { on: flag(on) }),
    setPump: (on, seconds) => request('/api/pump', seconds ? { on: flag(on), seconds: String(seconds) } : { on: flag(on) }),
    setMusic: ({ on, track, volume } = {}) => {
      const p = {};
      if (track !== undefined) p.track = String(track);
      if (volume !== undefined) p.volume = String(volume);
      if (on !== undefined) p.on = flag(on);
      return request('/api/music', p);
    },
    setSchedule: (target, { enabled, on, off } = {}) => {
      const p = { target };
      if (enabled !== undefined) p.enabled = flag(enabled);
      if (on) p.on = on;
      if (off) p.off = off;
      return request('/api/schedule', p);
    },
    allOff: () => request('/api/all-off', {}),
  };
}

/* Petakan status perangkat ke state panel admin (murni, tidak mengubah state lama). */
export function applyDeviceStatus(state, status) {
  if (!status || typeof status !== 'object') return state;
  const sensor = status.sensor || {};
  const telemetry = sensor.ok
    ? { ...state.telemetry, temperatureC: sensor.temperatureC, humidityPercent: sensor.humidityPercent }
    : state.telemetry;
  const a = state.actuators;
  return {
    ...state,
    telemetry,
    actuators: {
      ...a,
      lighting: { ...a.lighting, on: Boolean(status.lamp?.on) },
      pump: { ...a.pump, on: Boolean(status.pump?.on), remainingS: status.pump?.remainingS ?? 0 },
      music: {
        ...a.music,
        on: Boolean(status.music?.on),
        track: status.music?.track ?? a.music.track,
        volume: status.music?.volume ?? a.music.volume,
      },
    },
    device: {
      ...state.device,
      connected: true,
      lastError: null,
      sensorOk: Boolean(sensor.ok),
      time: status.time ?? null,
      wifi: status.wifi ?? null,
      fw: status.fw ?? null,
    },
  };
}

export function markDeviceError(state, message) {
  return { ...state, device: { ...state.device, connected: false, lastError: message } };
}
