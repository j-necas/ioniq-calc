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
console.log('8 futurego and custom tariff checks passed');
