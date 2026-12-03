import test from 'node:test';
import assert from 'node:assert/strict';
import { createIotClient, applyDeviceStatus, normalizeBaseUrl, markDeviceError } from '../src/iot-api.mjs';
import { createAdminState, setMusicTrack, toggleActuator, allActuatorsOff } from '../src/admin/state.mjs';

const STATUS = {
  fw: '1.0.0', time: '18:05',
  sensor: { ok: true, temperatureC: 25.6, humidityPercent: 60.7 },
  lamp: { on: true }, pump: { on: true, remainingS: 42, maxS: 60 },
  music: { on: true, track: 3, volume: 80, tracks: 4, ready: true },
  wifi: { mode: 'sta', ssid: 'kandang', ip: '192.168.1.20', rssi: -58 },
};

function fakeFetch(calls, body = STATUS, status = 200) {
  return async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? init.body.toString() : null });
    return { ok: status < 400, status, json: async () => body };
  };
}

test('normalizeBaseUrl menambah http:// dan membuang garis miring akhir', () => {
  assert.equal(normalizeBaseUrl('smartpoultry.local/'), 'http://smartpoultry.local');
  assert.equal(normalizeBaseUrl(' http://192.168.1.20 '), 'http://192.168.1.20');
  assert.equal(normalizeBaseUrl(''), '');
});

test('klien mengirim perintah sebagai form-urlencoded ke endpoint yang benar', async () => {
  const calls = [];
  const api = createIotClient({ baseUrl: 'smartpoultry.local', fetchImpl: fakeFetch(calls) });
  await api.getStatus();
  await api.setLamp(true);
  await api.setPump(true, 30);
  await api.setMusic({ track: 2, volume: 80, on: true });
  await api.setSchedule('lamp', { enabled: true, on: '17:00', off: '22:00' });
  await api.allOff();
  assert.deepEqual(calls.map((c) => [c.method, c.url, c.body]), [
    ['GET', 'http://smartpoultry.local/api/status', null],
    ['POST', 'http://smartpoultry.local/api/lamp', 'on=1'],
    ['POST', 'http://smartpoultry.local/api/pump', 'on=1&seconds=30'],
    ['POST', 'http://smartpoultry.local/api/music', 'track=2&volume=80&on=1'],
    ['POST', 'http://smartpoultry.local/api/schedule', 'target=lamp&enabled=1&on=17%3A00&off=22%3A00'],
    ['POST', 'http://smartpoultry.local/api/all-off', ''],
  ]);
});

test('klien meneruskan pesan error dari perangkat', async () => {
  const api = createIotClient({ baseUrl: 'x', fetchImpl: fakeFetch([], { error: 'track harus 1-4' }, 400) });
  await assert.rejects(api.setMusic({ track: 9 }), /track harus 1-4/);
});

test('applyDeviceStatus memetakan sensor dan aktuator tanpa mengubah state lama', () => {
  const base = createAdminState();
  const next = applyDeviceStatus(base, STATUS);
  assert.equal(next.telemetry.temperatureC, 25.6);
  assert.equal(next.telemetry.humidityPercent, 60.7);
  assert.equal(next.actuators.lighting.on, true);
  assert.equal(next.actuators.pump.on, true);
  assert.equal(next.actuators.pump.remainingS, 42);
  assert.deepEqual(
    { on: next.actuators.music.on, track: next.actuators.music.track, volume: next.actuators.music.volume },
    { on: true, track: 3, volume: 80 },
  );
  assert.equal(next.device.connected, true);
  assert.equal(base.actuators.lighting.on, false);
});

test('sensor gagal tidak menimpa telemetri terakhir', () => {
  const base = createAdminState();
  const next = applyDeviceStatus(base, { ...STATUS, sensor: { ok: false, temperatureC: null } });
  assert.equal(next.telemetry.temperatureC, base.telemetry.temperatureC);
  assert.equal(next.device.sensorOk, false);
});

test('markDeviceError menandai perangkat terputus', () => {
  const next = markDeviceError(createAdminState(), 'Perangkat tidak merespons');
  assert.equal(next.device.connected, false);
  assert.equal(next.device.lastError, 'Perangkat tidak merespons');
});

test('state admin: pompa, lagu 1-4, volume default 100', () => {
  const base = createAdminState();
  assert.equal(base.actuators.music.volume, 100);
  assert.equal(base.actuators.music.track, 1);
  assert.equal(toggleActuator(base, 'pump').actuators.pump.on, true);
  assert.equal(setMusicTrack(base, '3').actuators.music.track, 3);
  assert.throws(() => setMusicTrack(base, 5), /1 sampai 4/);
  const off = allActuatorsOff(toggleActuator(base, 'pump'));
  assert.equal(off.actuators.pump.on, false);
});
