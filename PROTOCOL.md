// Simulator — fakes an ESP32 pushing telemetry, so you can see the cloud and
// dashboard working before you flash any hardware.
//   Run the server first (npm start), then in another terminal:  npm run simulate
const URL = process.env.URL || 'http://localhost:3000/api/telemetry';

let t = 0;
console.log('Simulating telemetry -> ' + URL + '   (Ctrl+C to stop)');

setInterval(async () => {
  t++;
  const raw = Math.round(2048 + 1500 * Math.sin(t / 8) + (Math.random() * 200 - 100));
  const crossing = raw > 3500 || raw < 600;

  const doc = crossing && Math.random() < 0.5
    ? { type: 'a', dev: 'SIM-Node', msg: raw > 3500 ? 'HIGH' : 'LOW', raw, ms: Date.now() }
    : { type: 't', dev: 'SIM-Node', raw, v: +(raw * 3.3 / 4095).toFixed(3), ms: Date.now() };

  try {
    await fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(doc),
    });
    process.stdout.write(doc.type === 'a' ? '!' : '.');
  } catch (e) {
    console.error('\npost failed (is the server running?):', e.message);
  }
}, 1000);
