/* Historical shift validation. Only the anonymous arrival fields reach the
 * simulator. Observed outcomes are never used to schedule the prediction. */
(function(root,make) {
  'use strict';
  if (typeof module === 'object' && module.exports)
    module.exports = make(require('./config.js'), require('./compare.js'));
  else root.ShiftField = make(root.ShiftConfig, root.ShiftCompare);
})(globalThis,function(Config,Compare) {
  'use strict';

  const header = 'arrival_s,kind,status,end_s';
  const kinds = ['regular','flag','heavy'];
  const statuses = ['handoff','refuse','unfinished'];

  function duration(n, name) {
    if (!Number.isInteger(n) || n < 1 || n > 1440)
      throw RangeError(name + ' must be 1–1,440 whole minutes.');
    return n * 60000;
  }

  // No permitted value contains commas, quotes or line breaks. Whole-cell
  // quotes from spreadsheet exports are fine. Never echo an unexpected value.
  function split(line) {
    return line.split(',', 5).map(s => {
      const cell = s.trim();
      return cell.length > 1 && cell.startsWith('"') && cell.endsWith('"') ?
        cell.slice(1,-1) : cell;
    });
  }
  function millis(s, cutoff, where) {
    if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(s))
      throw RangeError(where + ' needs seconds with at most 3 decimal places.');
    const ms = Math.round(Number(s) * 1000);
    if (!Number.isSafeInteger(ms) || ms > cutoff)
      throw RangeError(where + ' falls outside the shift.');
    return ms;
  }
  function parse(csv, minutes = 1440) {
    const cutoff = duration(minutes, 'Shift length');
    if (typeof csv !== 'string') throw TypeError('Expected observation CSV text.');
    if (csv.length > 8000000) throw RangeError('Observation CSV exceeds 8 million characters.');
    const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/, 100003);
    if (lines.at(-1) === '') lines.pop();
    if (split(lines[0] || '').join(',') !== header)
      throw Error('Use only the four columns ' + header + '. Remove personal information.');
    if (lines.length < 2 || lines.length > 100001)
      throw RangeError('Supply 1–100,000 observation rows.');
    const rows = [];
    let previous = 0;
    for (let i = 1; i < lines.length; i++) {
      const where = 'Line ' + (i+1);
      const cells = split(lines[i]);
      if (cells.length !== 4) throw Error(where + ' needs exactly four columns.');
      const [arrival,kind,status,finish] = cells;
      const at = millis(arrival,cutoff,where + ' arrival_s');
      if (at < previous) throw RangeError(where + ' arrives out of order. Sort earliest first.');
      if (!kinds.includes(kind)) throw RangeError(where + ' needs regular, flag or heavy.');
      if (!statuses.includes(status)) throw RangeError(where + ' needs handoff, refuse or unfinished.');
      let end = null;
      if (status === 'unfinished') {
        if (finish !== '') throw Error(where + ' needs a blank end_s for unfinished work.');
      } else {
        end = millis(finish,cutoff,where + ' end_s');
        if (end < at) throw RangeError(where + ' ends before arrival.');
        if (status === 'refuse' && end !== at)
          throw RangeError(where + ' requires end_s equal to arrival_s for refusal at intake.');
      }
      rows.push({id:i,at,kind,status,end});
      previous = at;
    }
    return rows;
  }

  function stringify(rows, minutes = 1440) {
    const cutoff = duration(minutes,'Shift length');
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100000)
      throw RangeError('Supply 1–100,000 observation rows.');
    const lines = [header];
    let previous = 0;
    for (let i=0; i<rows.length; i++) {
      const {at,kind,status,end} = rows[i] || {};
      if (!Number.isSafeInteger(at) || at < previous || at > cutoff ||
          !kinds.includes(kind) || !statuses.includes(status) ||
          (status === 'unfinished' ? end !== null :
            !Number.isSafeInteger(end) || end < at || end > cutoff || (status==='refuse' && end!==at)))
        throw RangeError('Invalid observation at row ' + (i+1) + '.');
      lines.push([at/1000,kind,status,end===null ? '' : end/1000].join(','));
      previous = at;
    }
    return lines.join('\n') + '\n';
  }

  function withFeed(config,rows) {
    return {...config, volume:rows.length, feed:rows.map(({at,kind}) => ({at,kind}))};
  }
  function project(config,csv) {
    const normalized = Config.normalize(config);
    return withFeed(normalized,parse(csv,normalized.minutes));
  }

  const mean = rows => rows.length ? rows.reduce((sum,v) => sum + v, 0) / rows.length : null;
  function percentile95(rows) {
    if (!rows.length) return null;
    rows.sort((a,b) => a-b);
    return rows[Math.ceil(rows.length * .95)-1];
  }
  function totals(rows) {
    const flow = [];
    let refused = 0;
    for (const r of rows) {
      if (r.status === 'handoff') flow.push(r.end - r.at);
      if (r.status === 'refuse') refused++;
    }
    return {
      handed:flow.length, refused, unfinished:rows.length-flow.length-refused,
      meanFlowMs:mean(flow), p95FlowMs:percentile95(flow)
    };
  }

  // Loss is bounded in [0,1] per parcel. A five-minute timing error on
  // a matched handoff costs half as much as predicting a different status.
  function loss(observed,predicted) {
    if (observed.id !== predicted.id || observed.at !== predicted.at || observed.kind !== predicted.kind)
      throw Error('Observation and prediction rows do not match.');
    if (observed.status !== predicted.status) return 1;
    if (observed.status !== 'handoff') return 0;
    const error = Math.abs(predicted.end - observed.end);
    return error / (300000 + error);
  }
  function score(observed,predicted) {
    let sum = 0;
    for (let i=0; i<observed.length; i++) sum += loss(observed[i], predicted[i]);
    return sum / observed.length;
  }
  function describe(observed,predicted) {
    const errors = [], abs = [];
    const confusion = {};
    for (const a of statuses) confusion[a] = {handoff:0,refuse:0,unfinished:0};
    let sameStatus = 0;
    for (let i=0; i<observed.length; i++) {
      const a=observed[i], b=predicted[i];
      confusion[a.status][b.status]++;
      if (a.status !== b.status) continue;
      sameStatus++;
      if (a.status === 'handoff') {
        errors.push(b.end-a.end);
        abs.push(Math.abs(b.end-a.end));
      }
    }
    return {
      volume:observed.length,
      observed:totals(observed), predicted:totals(predicted),
      matched:{
        sameStatus, bothHanded:errors.length, maeMs:mean(abs), biasMs:mean(errors),
        p95AbsMs:percentile95(abs), confusion,
        score:observed.length ? score(observed,predicted) : null
      }
    };
  }

  function evaluate(config,observed,intervalMinutes) {
    const step = duration(intervalMinutes,'Chart interval');
    const end = config.minutes * 60000;
    const predicted = Compare.run(withFeed(config,observed)).outcomes;
    const intervals = Array.from({length:Math.ceil(end / step)},(_,i) => ({
      startMs:i*step, endMs:Math.min((i+1)*step,end), observed:0, predicted:0
    }));
    // Half-open intervals except the final bin includes the shift cutoff.
    function count(rows,key) {
      for (const row of rows) if (row.status === 'handoff') {
        intervals[Math.min(intervals.length-1,Math.floor(row.end/step))][key]++;
      }
    }
    count(observed,'observed');
    count(predicted,'predicted');
    let firstDrift = null, peakDrift = null;
    let observedTotal = 0, predictedTotal = 0;
    for (const bin of intervals) {
      bin.delta = bin.predicted - bin.observed;
      bin.observedTotal = observedTotal += bin.observed;
      bin.predictedTotal = predictedTotal += bin.predicted;
      bin.deltaTotal = predictedTotal - observedTotal;
      if (bin.deltaTotal !== 0) {
        if (!firstDrift) firstDrift = bin;
        if (!peakDrift || Math.abs(bin.deltaTotal) > Math.abs(peakDrift.deltaTotal)) peakDrift = bin;
      }
    }
    const byKind = kinds.map(kind => ({
      kind,
      ...describe(observed.filter(r=>r.kind===kind),predicted.filter(r=>r.kind===kind))
    }));
    return {
      minutes:config.minutes, intervalMinutes, ...describe(observed,predicted),
      byKind, intervals, firstDrift, peakDrift
    };
  }

  function validate(config,csv,{intervalMinutes=15}={}) {
    const normalized = Config.normalize(config);
    return evaluate(normalized,parse(csv,normalized.minutes),intervalMinutes);
  }

  // Tune exactly one timing parameter on a predeclared, bounded grid.
  // Ties keep the existing value, then prefer smaller changes. Neither the
  // selected station nor the timing grid depends on held-out outcomes.
  function* fit(config,rows,index) {
    const trainingProject = withFeed(config,rows);
    const beforeSeconds = config.stations[index].seconds;
    const values = new Set([beforeSeconds]);
    for (const factor of [.5,.75,.875,1.125,1.25,1.5,1.75,2]) {
      const s = Math.max(.1,Math.min(3600,Math.round(beforeSeconds*factor*1000)/1000));
      values.add(s);
    }
    const candidates = [];
    let best = null;
    function consider(seconds) {
      const stations = trainingProject.stations.slice();
      stations[index] = {...stations[index],seconds};
      const result = Compare.run({...trainingProject,stations});
      const candidate = {seconds,score:score(rows,result.outcomes)};
      candidates.push(candidate);
      if (!best || candidate.score < best.score ||
        (candidate.score === best.score &&
          Math.abs(seconds-beforeSeconds) < Math.abs(best.seconds-beforeSeconds))) best=candidate;
    }
    for (const s of values) {
      consider(s);
      yield {stage:'fit',tested:candidates.length};
    }
    // Refine around the best coarse point, keeping the original bounds.
    const coarse = best.seconds;
    for (const offset of [-.125,-.0625,.0625,.125]) {
      const s = Math.round((coarse + offset*beforeSeconds)*1000)/1000;
      if (s >= Math.max(.1,beforeSeconds/2) && s <= Math.min(3600,beforeSeconds*2) && !values.has(s)) {
        consider(s);
        values.add(s);
        yield {stage:'fit',tested:candidates.length};
      }
    }
    return {
      beforeSeconds, afterSeconds:best.seconds,
      training:{volume:rows.length, beforeScore:candidates[0].score, afterScore:best.score, candidates}
    };
  }
  // Yield between model runs so large imports can report progress or stop
  // when the dialog closes. The final value is the same as calibrate().
  function* calibrationSteps(config, trainCSV, holdoutCSV, stationId, {intervalMinutes=15}={}) {
    duration(intervalMinutes,'Chart interval');
    const normalized = Config.normalize(config);
    const index = normalized.stations.findIndex(s=>s.id===stationId && s.type==='process');
    if (index === -1) throw RangeError('Choose one process station to calibrate.');
    const rows = parse(trainCSV,normalized.minutes);
    const held = parse(holdoutCSV,normalized.minutes);
    if (rows.length===held.length && rows.every((a,i) => {
      const b=held[i];
      return a.at===b.at && a.kind===b.kind && a.status===b.status && a.end===b.end;
    })) throw Error('Use a separate shift for validation. Both files describe identical records.');
    const fitted = yield* fit(normalized,rows,index);
    const proposal = Config.normalize(normalized);
    proposal.stations[index].seconds = fitted.afterSeconds;
    yield {stage:'baseline'};
    const baseline = evaluate(normalized,held,intervalMinutes);
    yield {stage:'holdout'};
    const holdout = evaluate(proposal,held,intervalMinutes);
    return {
      stationId, ...fitted, project:proposal, baseline, holdout,
      improved:holdout.matched.score < baseline.matched.score
    };
  }

  function calibrate(...args) {
    const iterator = calibrationSteps(...args);
    let step;
    do { step = iterator.next(); } while (!step.done);
    return step.value;
  }

  // Both days are synthetic. Deliberate timing and noise differences give a
  // reproducible way to see the impact of a misconfigured outbound sorter.
  function synthetic(seed) {
    const config = Config.preset('parcel');
    config.seed = seed;
    const sorter = config.stations.find(s=>s.id==='sort');
    sorter.seconds = 10.5;
    sorter.variation = 18;
    return stringify(Compare.run(config).outcomes,config.minutes);
  }
  return Object.freeze({
    parse, stringify, project, validate, calibrate, calibrationSteps,
    trainingDemo:()=>synthetic(80911), demo:()=>synthetic(80912)
  });
});
