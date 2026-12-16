const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const options = [...html.match(/<select id="network">([\s\S]*?)<\/select>/)[1].matchAll(/<option\s+([^>]+)>/g)]
  .map(([, tag]) => {
    const attr = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
    return { value: attr.value, dataset: Object.fromEntries(Object.keys(attr).filter(k => k.startsWith('data-'))
      .map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), attr[k]])) };
  });
const fields = Object.fromEntries(Object.entries({ fromValue: '20', toValue: '60', power: '50', price: '12',
  connectorType: 'dc', idleGrace: '60', idleFee: '2', dwellAfter: '0' }).map(([k, value]) => [k, { value }]));
fields.network = { options, selectedIndex: 0 };
const env = vm.createContext({document: {readyState:'loading', addEventListener(){},
  getElementById(id) { return fields[id] ??= {}; }}});
const run = code => vm.runInContext(code, env);
run(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
run(`
let mins = 30;
dcChargingProfile = acChargingProfile = () => ({totalHours:mins/60, samples:[
  {cumulativeHours:0,cumulativeKwh:0}, {cumulativeHours:mins/60,cumulativeKwh:29.2}
]});
renderPowerChart = renderTimeChart = renderRange = renderPlanner = updateBatteryViz = () => {};
`);
function fee(tariff, minutes, dwell, start, expectation) {
  fields.network.selectedIndex = options.findIndex(opt => opt.value === tariff);
  assert.notEqual(fields.network.selectedIndex, -1);
  fields.dwellAfter.value = String(dwell);
  run(`mins = ${minutes}; onNetworkChange();`);
  if (start !== undefined) fields.startTime.value = start;
  run('calc()');
  assert.match(fields.costSub.textContent, expectation, tariff + ' ' + start);
}
fee('eon_dc_sk1_noc', 121, 3, '21:00', /8,00 Kč\/kWh · idle 0/);
fee('eon_dc_sk1_noc', 120, 10, '06:00', /idle 20 Kč/);
fee('eon_dc_sk1_den', 30, 0, '19:45', /8,75 Kč\/kWh \(průměr den\/noc\)/);
fee('eon_ufc_sk3_noc', 30, 0, '07:45', /14,45 Kč\/kWh \(průměr den\/noc\)/);
assert.equal(run('daytimeEnergy({samples:[{cumulativeHours:0,cumulativeKwh:0},{cumulativeHours:0.25,cumulativeKwh:8},{cumulativeHours:0.5,cumulativeKwh:10}]}, 1185)'), 8);
fee('teplarny_dc1', 25, 20, '10:00', /idle 20 Kč/);
fee('teplarny_dc1', 25, 20, '18:30', /idle 5 Kč/);
fee('teplarny_dc2', 70, 5, '20:00', /idle 0$/);
fee('teplarny_ac', 240, 10, '12:00', /idle 10 Kč/);
fee('mol_dc', 25, 20, undefined, /idle 0$/);
fee('mol_dc', 30.1, 20, undefined, /idle 0,5 Kč/);
fee('innogy_ufc', 30.1, 0, undefined, /idle 2 Kč/);
fee('ionity', 40, 20, '21:30', /21,00 Kč\/kWh · idle 0/);
fee('ionity', 40, 21, '21:30', /idle 2,44 Kč/);
fee('ionity', 40, 21, '22:00', /idle 0$/);
fee('ionity', 600, 60, '06:00', /idle 1219,5 Kč \(strop\)/);
fee('ionity', 40, 20, '', /Zadej čas/);
fee('orlen', 25, 0, undefined, /Zadej cenu/);
assert.match(fields.energy.textContent, /29\.2 kWh/);
assert.match(fields.time.textContent, /25 min/);
fields.price.value = '12,00';
run('calc()');
assert.match(fields.costSub.textContent, /12,00 Kč\/kWh · idle \?$/);
fee('pre_start_dc', 60, 2, undefined, /idle 4 Kč/);
console.log('18 tariff scenarios plus profile and input assertions passed');
