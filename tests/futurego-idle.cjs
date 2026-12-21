const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const readAttrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)]
  .map(([, key, value]) => [key, value]));
const options = [...html.match(/<select id="network">([\s\S]*?)<\/select>/)[1]
  .matchAll(/<option\s+([^>]+)>/g)].map(([, tag]) => {
  const { value, ...attrs } = readAttrs(tag);
  const dataset = Object.fromEntries(Object.entries(attrs).filter(([k]) => k.startsWith('data-'))
    .map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
  return { value, dataset };
});
const nodes = Object.fromEntries(Object.entries({
  fromValue: '20', toValue: '60', power: '350', connectorType: 'dc', price: '15.9',
  idleGrace: '45', idleFee: '2', dwellAfter: '0',
}).map(([id, value]) => [id, { value }]));
nodes.network = { options, selectedIndex: 0 };
const document = {
  readyState: 'loading',
  addEventListener() {},
  getElementById(id) { return nodes[id] ??= {}; },
};
const context = vm.createContext({ document });
const run = (s) => vm.runInContext(s, context);
run(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
run(`
  tariffDateOverride = '2026-12-31';
  let testMinutes = 25;
  dcChargingProfile = acChargingProfile = () => ({totalHours: testMinutes / 60});
  renderPowerChart = renderTimeChart = renderRange = renderPlanner = updateBatteryViz = () => {};
`);
function feeCase(preset, charging, dwell, expected) {
  nodes.network.selectedIndex = options.findIndex((o) => o.value === preset);
  assert.notEqual(nodes.network.selectedIndex, -1);
  nodes.dwellAfter.value = String(dwell);
  run(`testMinutes = ${charging}; onNetworkChange();`);
  if (expected) assert.match(nodes.costSub.textContent, new RegExp('idle ' + expected + ' Kč'));
  else assert.match(nodes.costSub.textContent, /idle 0$/);
}

feeCase('futurego_ufc', 25, 20, 20);
assert.match(nodes.infoBox.innerHTML, /prvních 10 min/);
feeCase('futurego_ufc', 25, 10, 0);
feeCase('futurego_ufc', 45, 10, 0);
feeCase('futurego_ufc', 45.1, 0, 2);
feeCase('futurego_ufc', 46, 11, 4);
assert.match(nodes.warningBox.innerHTML, /během nabíjení/);
feeCase('futurego_dc', 90, 12, 4);
feeCase('futurego_ac', 481, 10, 2);
// A different tariff mode retains the previous session-based calculation.
feeCase('custom', 475, 8, 6);
assert.doesNotMatch(nodes.infoBox.innerHTML, /samostatná lhůta/);
assert.equal(run("pragueDateFormat.format(new Date('2026-12-31T22:59Z'))"), '2026-12-31');
assert.equal(run("pragueDateFormat.format(new Date('2026-12-31T23:00Z'))"), '2027-01-01');
run("tariffDateOverride = '2027-01-01'");
feeCase('futurego_ufc', 44, 5, 8);
feeCase('futurego_ufc', 45, 10, 20);
feeCase('futurego_ufc', 25, 10, 0);
feeCase('futurego_ufc', 25, 20, 20);
feeCase('futurego_ufc', 44, 20, 38); // One occupancy fee per minute in the estimate.
for (const [power, price, grace] of [[48.9,11,480],[49,14,90],[148.9,14,90],[149,17,45]]) {
  nodes.power.value = String(power);
  run('calc()');
  assert.equal(Number(nodes.price.value), price);
  assert.equal(Number(nodes.idleGrace.value), grace);
}
nodes.price.value = '18';
run('tariffManual.price = true; calc()');
assert.equal(Number(nodes.price.value), 18);
run("tariffDateOverride = '2026-12-31'; onNetworkChange()");
nodes.power.value = '149';
run('calc()');
assert.equal(Number(nodes.price.value), 12.9);
assert.equal(Number(nodes.idleGrace.value), 90);
nodes.network.selectedIndex = options.findIndex(o => o.value === 'teplarny_ac');
run('onNetworkChange()');
assert.equal(Number(nodes.price.value), 8.3);
run("tariffDateOverride = '2027-01-01'; calc()");
assert.equal(Number(nodes.price.value), 9.5);
console.log('Futurego and Brno tariff, date and power checks passed');

