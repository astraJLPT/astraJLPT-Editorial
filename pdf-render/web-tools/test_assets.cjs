/* Exercise the exact published URLs without depending on the network in browser tests. */
const path = require('node:path');
const records = require('../contracts/hosted-assets.json');
const checkout = path.resolve(process.env.ASTRAJLPT_ASSETS || path.join(__dirname, '../../../astraJLPT-Assets'));
const base = 'https://raw.githubusercontent.com/astraJLPT/astraJLPT-Assets/';
function pinned(name) {
  return records[name].revision + '/' + name.slice('assets/'.length);
}
function url(name) {
  return base + pinned(name);
}
function file(name) {
  if (!records[name]) throw Error('Unknown asset ' + name);
  return path.join(checkout, name.slice('assets/'.length));
}
function pdf(name) {
  return '../pdf.html?file=' + pinned(name);
}
function serve(route) {
  const target = route.request().url();
  const name = 'assets/' + target.slice(base.length + 41);
  if (!records[name] || target !== url(name)) return route.abort();
  return route.fulfill({path: file(name), headers: {'Access-Control-Allow-Origin': '*'}});
}
module.exports = {base, checkout, records, file, pdf, url, serve};
