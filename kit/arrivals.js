/* One anonymous delivery per input row. Shift times are exact milliseconds. */
(function(root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.ShiftArrivals = make();
})(globalThis, function() {
  'use strict';

  const header = 'arrival_s,kind';
  const limit = 100000;
  const kinds = new Set(['regular','flag','heavy']);

  function cutoff(minutes) {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
      throw new RangeError('Shift length must be 1–1,440 whole minutes.');
    return minutes * 60000;
  }
  function checkLength(n) {
    if (n < 1 || n > limit) throw new RangeError('Supply 1–100,000 arrival rows.');
  }
  function check(row, until, previous, line) {
    const where = 'Line ' + line;
    if (!Number.isSafeInteger(row?.at) || row.at < 0 || row.at > until)
      throw new RangeError(where + ' needs an arrival from 0 to ' + (until / 1000) + ' seconds.');
    if (row.at < previous)
      throw new RangeError(where + ' arrives before the previous row. Sort earliest first.');
    if (!kinds.has(row.kind)) throw new RangeError(where + ' needs regular, flag or heavy.');
  }

  // A valid time or kind never contains a comma, quote or newline. Permit a
  // spreadsheet to quote the whole cell. Don't echo unexpected input values.
  function cell(s) {
    const v = s.trim();
    return v.startsWith('"') && v.endsWith('"') ? v.slice(1,-1) : v;
  }
  function split(line) { return line.split(',',3).map(cell); }

  function parse(text, minutes = 1440) {
    const until = cutoff(minutes);
    if (typeof text !== 'string') throw new TypeError('Expected CSV text.');
    if (text.length > 8000000) throw new RangeError('CSV exceeds 8 million characters.');
    const lines = text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/,limit+3);
    if (lines[lines.length-1] === '') lines.pop();
    const fields = split(lines[0] || '');
    if (fields.length !== 2 || fields[0] !== 'arrival_s' || fields[1] !== 'kind')
      throw new Error('Use the header arrival_s,kind and remove other columns.');
    checkLength(lines.length-1);
    const rows = [];
    let previous = 0;
    for (let i = 1; i < lines.length; i++) {
      const cells = split(lines[i]);
      if (cells.length !== 2) throw new Error('Line ' + (i+1) + ' needs exactly two columns.');
      if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(cells[0]))
        throw new RangeError('Line ' + (i+1) + ' needs seconds with at most three decimal places.');
      const row = {at:Math.round(Number(cells[0]) * 1000), kind:cells[1]};
      check(row,until,previous,i+1);
      rows.push(row);
      previous = row.at;
    }
    return rows;
  }
  function stringify(rows, minutes = 1440) {
    const until = cutoff(minutes);
    if (!Array.isArray(rows)) throw new TypeError('Expected an array of arrivals.');
    checkLength(rows.length);
    const out = [header];
    let previous = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      check(row,until,previous,i+2);
      out.push((row.at / 1000) + ',' + row.kind);
      previous = row.at;
    }
    return out.join('\n') + '\n';
  }
  return Object.freeze({parse,stringify});
});

