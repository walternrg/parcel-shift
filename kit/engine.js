/* Parcel Shift · configurable discrete-event model.
 * Time and deadlines are integer milliseconds. A frame samples the state,
 * never determines service durations or chooses a route. */
(function(root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./config.js'), require('./routes.js'));
  else root.ShiftEngine = make(root.ShiftConfig, root.ShiftRoutes);
})(globalThis, function(Config, Routes) {
  'use strict';

  // The same original and station get the same draw even after a change in
  // staffing, queue order, branch choice, renderer speed, or another job.
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h;
  }
  function fraction(seed, id, channel) {
    let x = seed ^ Math.imul(id, 0x9e3779b1) ^ Math.imul(channel, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  // Indexed arrays avoid shifting an entire intake backlog on each start.
  class FIFO {
    constructor() { this.rows = []; this.pos = 0; }
    get length() { return this.rows.length - this.pos; }
    push(row) { this.rows.push(row); }
    shift() {
      const row = this.rows[this.pos];
      this.rows[this.pos++] = undefined;
      if (this.pos === this.rows.length) {
        this.rows.length = this.pos = 0;
      } else if (this.pos >= 512 && this.pos * 2 >= this.rows.length) {
        this.rows = this.rows.slice(this.pos);
        this.pos = 0;
      }
      return row;
    }
  }

  function earlier(a, b) {
    return a.at !== b.at ? a.at < b.at : a.priority !== b.priority ? a.priority < b.priority : a.order < b.order;
  }
  class Calendar {
    constructor() { this.heap = []; this.order = 0; }
    first() { return this.heap[0]; }
    _place(i, event) {
      this.heap[i] = event;
      event.slot = i;
    }
    _insert(i, event) {
      const h = this.heap;
      while (i > 0) {
        const p = (i - 1) >>> 1;
        if (!earlier(event, h[p])) break;
        this._place(i, h[p]);
        i = p;
      }
      this._place(i, event);
    }
    add(event) {
      // Preserve the original tie order when resuming an interrupted job.
      if (event.order === undefined) event.order = ++this.order;
      this._insert(this.heap.length, event);
    }
    remove(i = 0) {
      const h = this.heap, tail = h.pop();
      if (i === h.length) return;
      if (i > 0 && earlier(tail, h[(i-1) >>> 1])) {
        this._insert(i, tail);
        return;
      }
      while (2*i + 1 < h.length) {
        let c = 2*i + 1;
        if (c+1 < h.length && earlier(h[c+1], h[c])) c++;
        if (!earlier(h[c], tail)) break;
        this._place(i, h[c]);
        i = c;
      }
      this._place(i, tail);
    }
  }

  // A reservation is an uninterrupted run at the configured speed. The
  // first available times below are shared across every origin and direction.
  // Waiting happens before launch, so there are no cycles of partial holds.
  class Lanes {
    constructor(c) {
      this.step = Math.ceil(1000 / c.speed);
      this.gap = Math.max(this.step, Math.round(c.laneGap * 1000));
      this.width = c.width;
      this.area = c.width * c.depth;
      this.free = new Float64Array(3 * this.area);
    }

    attach(edge) {
      // Three disjoint key spaces: tile centers, horizontal and vertical
      // unit links. Both directions key off the smaller endpoint index.
      // The end tiles are stations and obey their own capacity constraints.
      const {distance,points} = edge.path;
      const keys = new Int32Array(2 * distance - 1);
      let a = points[0].y * this.width + points[0].x;
      for (let i = 0; i < distance; i++) {
        const next = points[i+1], b = next.y * this.width + next.x;
        const horizontal = Math.abs(b-a) === 1;
        if (i) keys[2*i-1] = a;
        keys[2*i] = Math.min(a,b) + (horizontal ? this.area : 2*this.area);
        a = b;
      }
      Object.assign(edge, {keys, duration:this.step*distance, staged:null,
        laneWaitMs:0, laneRefused:0, laneBlocks:0});
    }

    book(edge, now) {
      // Keys are link 0, cell 1, link 1, cell 2, ... . A single pass takes
      // the tightest launch constraint. A second commits the whole path.
      const {keys} = edge, {free,step,gap} = this;
      let start = now;
      for (let i=0; i<keys.length; i++) {
        const offset = ((i+1) >>> 1) * step;
        start = Math.max(start, free[keys[i]] - offset);
      }
      for (let i=0; i<keys.length; i++) {
        free[keys[i]] = start + ((i+1) >>> 1) * step + gap;
      }
      return start;
    }
  }

  function offer(config, id) {
    if (config.feed) return config.feed[id-1];
    const {seed, volume, pattern, minutes, flagPct, heavyPct} = config;
    const end = minutes * 60000;
    const x = (id - 1 + fraction(seed, id, 1)) / volume;
    let at = x * end;
    if (pattern === 'front') at = x * .6 * end;
    if (pattern === 'waves') {
      const n = Math.ceil(minutes / 30);
      const part = x * n, bin = Math.floor(part);
      at = (bin + (part-bin) * .6) * end / n;
    }
    const r = fraction(seed, id, 2) * 100;
    const kind = r < flagPct ? 'flag' : r < flagPct + heavyPct ? 'heavy' : 'regular';
    return {at:Math.min(end-1, Math.floor(at)), kind};
  }

  function station(c) {
    return {
      c, id:c.id, process:c.type === 'process', stopped:false, done:0, peak:0,
      incoming:0, queue:new FIFO(), jobs:new Set(), ready:new Set(), waitingForSpace:new Set(),
      edges:new Map(), rules:{}, serviceKey:hash('duration/' + c.id), routeKey:hash('branch/' + c.id),
      displaySlots:0, started:0, waitMs:0, changed:0, busyMs:0, blockedMs:0, pausedMs:0
    };
  }
  function prepare(s) {
    for (const kind of ['regular','flag','heavy']) {
      const rs = s.c.routes;
      const use = rs.some(r => r.when === kind) ? kind : 'any';
      let total = 0;
      const choices = [];
      for (const r of rs) {
        if (r.when !== use) continue;
        total += r.weight;
        choices.push({edge:s.edges.get(r.to), upper:total});
      }
      s.rules[kind] = {choices,total};
    }
  }
  function choose(seed, s, p) {
    const {choices,total} = s.rules[p.kind];
    if (choices.length === 1) return choices[0].edge;
    const u = fraction(seed, p.key ?? p.id, s.routeKey) * total;
    for (const c of choices) if (u < c.upper) return c.edge;
    throw Error('No matching route from ' + s.id);
  }

  const occupied = s => s.incoming + s.queue.length + s.jobs.size + s.ready.size;
  const space = s => !s.process || occupied(s) < s.c.capacity;
  function accrue(s, now) {
    const dt = now - s.changed;
    if (s.stopped) s.pausedMs += dt * s.c.servers;
    else {
      s.busyMs += dt * s.jobs.size;
      s.blockedMs += dt * s.ready.size;
    }
    s.changed = now;
  }
  function sampleStation(s, now) {
    const dt = now - s.changed, working = s.jobs.size, blocked = s.ready.size;
    const capacityMs = s.process ? s.c.servers * now : 0;
    const busyMs = s.busyMs + (s.stopped ? 0 : dt * working);
    const blockedMs = s.blockedMs + (s.stopped ? 0 : dt * blocked);
    const pausedMs = s.pausedMs + (s.stopped ? dt * s.c.servers : 0);
    const job = s.jobs.values().next().value;
    const left = job ? (s.stopped ? job.left : job.ticket.at - now) : 0;
    return {
      id:s.id, working, waiting:s.queue.length, blocked, incoming:s.incoming,
      done:s.done, stopped:s.stopped, utilization:capacityMs ? busyMs/capacityMs : 0,
      blockedMs, busyMs, progress:job ? 1-left/job.duration : blocked ? 1 : 0,
      peak:s.peak, pausedMs, idleMs:capacityMs-busyMs-blockedMs-pausedMs,
      started:s.started, meanWaitMs:s.started ? s.waitMs/s.started : 0
    };
  }

  function metres(t, now) {
    return (now - t.start) * t.edge.path.distance / t.edge.duration;
  }
  function position(t, now) {
    const {points, distance} = t.edge.path;
    if (t.start > now) return {id:t.p.id, kind:t.p.kind,
      x:points[0].x, y:points[0].y, laneWaiting:true};
    const d = metres(t,now), i = Math.min(Math.floor(d),distance-1);
    const a = points[i], b = points[i+1];
    return {id:t.p.id,kind:t.p.kind,x:a.x+(b.x-a.x)*(d-i),y:a.y+(b.y-a.y)*(d-i)};
  }

  class Model {
    constructor(config = Config.preset(), {onEvent, traceId} = {}) {
      if (onEvent !== undefined && typeof onEvent !== 'function') throw TypeError('Expected an event callback.');
      this.config = Config.normalize(config);
      this.plan = Routes.plan(this.config);
      if (!this.plan.ok) throw RangeError(this.plan.errors[0]);
      this.now = 0;
      this.end = this.config.minutes * 60000;
      this.commands = [];
      this._onEvent = onEvent;
      this._traceId = traceId;
      this._trace = [];
      this._source = null;
      this._stations = new Map();
      this._links = [];
      this._calendar = new Calendar();
      this._inFlight = new Map();
      this._lanes = this.config.laneGap ? new Lanes(this.config) : null;
      this._offered = this._refused = this._handed = this._flow = 0;
      for (const c of this.config.stations) {
        const s = station(c);
        this._stations.set(c.id,s);
        if (c.type === 'source') this._source = s;
      }
      for (const path of this.plan.paths) {
        const edge = {
          path, to:this._stations.get(path.to), starts:0,
          duration:Math.ceil(path.distance*1000/this.config.speed),
          departed:0, incoming:0
        };
        if (this._lanes) this._lanes.attach(edge);
        this._links.push(edge);
        this._stations.get(path.from).edges.set(path.to,edge);
      }
      for (const s of this._stations.values()) if (s.c.type !== 'sink') prepare(s);
      this._next = offer(this.config,1);
      this.advance(0);
    }

    _event(type,s,p,fields) {
      const watching = this._traceId !== undefined && (p ? p.id === this._traceId : this._watched === s);
      if (!this._onEvent && !watching) return;
      const event = {at:this.now,type,id:p ? p.id : null,station:s.id,...fields};
      if (watching) {
        this._trace.push(event);
        if (type === 'arrive') this._watched = s;
        if (type === 'depart' || type === 'handoff') this._watched = null;
      }
      if (this._onEvent) this._onEvent(event);
    }

    _offer() {
      const p = {id:++this._offered,key:this._next.key,kind:this._next.kind,at:this.now,arrived:this.now};
      this._next = p.id < this.config.volume ? offer(this.config,p.id+1) : null;
      const source = this._source;
      this._event('offer',source,p,{kind:p.kind});
      const edge = choose(this.config.seed,source,p);
      const capacity = space(edge.to);
      if (!capacity || edge.staged) {
        this._refused++;
        if (capacity) edge.laneRefused++;
        const fields = {to:edge.to.id};
        if (this._lanes) fields.reason = capacity ? 'lane' : 'capacity';
        this._event('refuse',source,p,fields);
      } else this._ship(source,p,edge);
    }

    // Reserve a station position before leaving the upstream server.
    // Finishing transit converts the reservation to a queued parcel.
    _ship(s,p,edge) {
      s.done++;
      const target = edge.to;
      const start = this._lanes ? this._lanes.book(edge,this.now) : this.now;
      edge.departed++;
      edge.incoming++;
      edge.starts += start;
      target.incoming++;
      target.peak = Math.max(target.peak,occupied(target));
      const trip = {at:start+edge.duration,priority:1,start,edge,p};
      const fields = {to:target.id,duration:edge.duration};
      if (this._lanes) {
        fields.launchAt = start;
        fields.laneWaitMs = start-this.now;
        if (start > this.now) {
          edge.staged = trip;
          trip.booked = this.now;
          trip.at = start;
          trip.priority = -1;
        }
      }
      this._calendar.add(trip);
      this._inFlight.set(p.id,trip);
      this._event('depart',s,p,fields);
      if (this._lanes && start === this.now) this._event('launch',s,p,{to:target.id});
    }

    _launch(trip) {
      const {p,edge} = trip;
      edge.staged = null;
      edge.laneWaitMs += this.now-trip.booked;
      trip.at = this.now+edge.duration;
      trip.priority = 1;
      this._calendar.add(trip);
      this._event('launch',this._stations.get(edge.path.from),p,{to:edge.to.id});
      // The downstream reservation stays in force. Only the launch slot
      // has opened. A previously blocked server can now book that route.
      this._drain(edge.to);
    }

    _arrive(trip) {
      const {p,edge} = trip, s = edge.to;
      this._inFlight.delete(p.id);
      edge.incoming--;
      edge.starts -= trip.start;
      s.incoming--;
      p.arrived = this.now;
      this._event('arrive',s,p,{from:edge.path.from});
      if (s.process) {
        const inlet=edge.path.points.at(-2);
        p.lip=edge.path.distance===1?.21:2/3;
        p.inX=inlet.x-s.c.x;
        p.inY=inlet.y-s.c.y;
        s.queue.push(p);
        this._start(s);
      } else {
        s.done++;
        this._handed++;
        this._flow += this.now-p.at;
        this._event('handoff',s,p);
      }
    }

    _schedule(job) {
      if (job.ticket === null) job.ticket = {at:0,priority:0,job};
      job.ticket.at = this.now+job.left;
      this._calendar.add(job.ticket);
    }

    _start(s) {
      if (s.stopped) return;
      while (s.queue.length && s.jobs.size+s.ready.size < s.c.servers) {
        accrue(s,this.now);
        const p = s.queue.shift();
        const u = fraction(this.config.seed,p.key ?? p.id,s.serviceKey);
        const duration = Math.round(s.c.seconds*1000*(1+(2*u-1)*s.c.variation/100));
        const job = {p,s,duration,left:duration,ticket:null,edge:null,startedAt:this.now,sequence:s.started};
        // Stable, illustrative bench indices. These never feed back into
        // routing, staffing or the order in which events are processed.
        if(s.c.servers>1){
          const free=~s.displaySlots;
          job.bench=free?31-Math.clz32(free&-free):32;
          if(job.bench<32)s.displaySlots|=1<<job.bench;
        }
        s.jobs.add(job);
        s.started++;
        s.waitMs += this.now-p.arrived;
        this._schedule(job);
        this._event('start',s,p,{duration});
      }
    }

    _finish(ticket) {
      const job = ticket.job, {s,p} = job;
      accrue(s,this.now);
      s.jobs.delete(job);
      this._event('finish',s,p);
      job.edge = choose(this.config.seed,s,p);
      const dest = job.edge.to;
      const capacity = space(dest);
      if (!capacity || job.edge.staged) {
        s.ready.add(job);
        dest.waitingForSpace.add(job);
        const fields = {to:dest.id};
        if (this._lanes) fields.reason = capacity ? 'lane' : 'capacity';
        if (capacity) {
          job.heldByLane = true;
          job.edge.laneBlocks++;
        }
        this._event('block',s,p,fields);
        return;
      }
      this._release(job);
    }

    _release(job) {
      const {s,p,edge} = job;
      if(job.bench<32)s.displaySlots&=~(1<<job.bench);
      this._ship(s,p,edge);
      this._start(s);
      // One open slot may free an arbitrarily long chain of upstream
      // servers. Topology validation bounds recursion by station count.
      this._drain(s);
    }

    _drain(s) {
      if (!s.waitingForSpace.size || !space(s)) return;
      // First completed eligible job wins. Stopped origins retain their
      // place in the set until they reopen.
      for (const job of s.waitingForSpace) {
        if (job.s.stopped) continue;
        if (job.edge.staged) {
          if (!job.heldByLane) {
            job.heldByLane = true;
            job.edge.laneBlocks++;
            this._event('wait-lane',job.s,job.p,{to:s.id});
          }
          continue;
        }
        s.waitingForSpace.delete(job);
        accrue(job.s,this.now);
        job.s.ready.delete(job);
        this._release(job);
        if (!space(s)) break;
      }
    }

    advance(to) {
      if (!Number.isSafeInteger(to) || to < this.now || to > this.end)
        throw RangeError('Advance to a whole millisecond between now and the shift cutoff.');
      while (true) {
        const event = this._calendar.first();
        const arrival = this._next?.at ?? Infinity;
        if (event && event.at <= arrival && event.at <= to) {
          this._calendar.remove();
          this.now = event.at;
          if (event.priority === 0) this._finish(event);
          else if (event.priority === 1) this._arrive(event);
          else this._launch(event);
        } else if (arrival <= to) {
          this.now = arrival;
          this._offer();
        } else break;
      }
      this.now = to;
      return this;
    }

    command({type,id}) {
      const s = this._stations.get(id);
      if (this.now === this.end) throw Error('Shift ended.');
      if (!s?.process) throw RangeError('Select a process station.');
      if (type !== (s.stopped ? 'resume' : 'stop'))
        throw RangeError(s.stopped ? 'Resume the stopped station.' : 'This station is running.');
      accrue(s,this.now);
      s.stopped = type === 'stop';
      this.commands.push({at:this.now,type,id});
      this._event(type,s,null);
      if (s.stopped) {
        for (const job of s.jobs) {
          job.left = job.ticket.at-this.now;
          this._calendar.remove(job.ticket.slot);
        }
      } else {
        for (const job of s.jobs) this._schedule(job);
        for (const edge of s.edges.values()) this._drain(edge.to);
        this._start(s);
      }
      return this;
    }

    summary() {
      const counts = {
        offered:this._offered,refused:this._refused,handed:this._handed,
        working:0,waiting:0,blocked:0,traveling:this._inFlight.size
      };
      const stations = [];
      for (const s of this._stations.values()) {
        const sample = sampleStation(s,this.now);
        stations.push(sample);
        counts.working += sample.working;
        counts.waiting += sample.waiting;
        counts.blocked += sample.blocked;
      }
      // A single staged trip may have a future launch time. Remove that
      // contribution entirely, without crediting any reserved distance.
      const transfers = this._links.map(e => {
        const elapsed = this.now*e.incoming-e.starts + (e.staged ? e.staged.start-this.now : 0);
        const transfer = {
          from:e.path.from,to:e.path.to,departed:e.departed,incoming:e.incoming,
          metres:(e.departed-e.incoming+elapsed/e.duration)*e.path.distance
        };
        if (this._lanes) {
          transfer.laneWaiting = e.staged ? 1 : 0;
          transfer.laneWaitMs = e.laneWaitMs + (e.staged ? this.now-e.staged.booked : 0);
          transfer.laneRefused = e.laneRefused;
          transfer.laneBlocks = e.laneBlocks;
        }
        return transfer;
      });
      const totalMetres = transfers.reduce((sum,t) => sum+t.metres,0);
      return {
        now:this.now,end:this.end,commands:this.commands.map(c=>({...c})),
        counts,meanFlowMs:this._handed ? this._flow/this._handed : 0,
        totalMetres,stations,transfers
      };
    }

    view() {
      // Renderer-only timing. Keep the public compact samples and the event
      // journal unchanged. Delays, gestures and transfers share this snapshot.
      const parcels=[],active=[],trips=[],jobs=[],queue=[];
      for(const trip of this._inFlight.values()){
        const {path}=trip.edge;
        const from=this._stations.get(path.from),to=trip.edge.to;
        const progress=metres(trip,this.now);
        parcels.push(position(trip,this.now));
        trips.push({
          id:trip.p.id,from:path.from,to:path.to,
          lip:path.distance===1?.21:2/3,inX:path.points.at(-2).x-to.c.x,inY:path.points.at(-2).y-to.c.y,
          entry:!from.process,exit:!to.process,
          moved:Math.max(0,progress),remaining:path.distance-progress,
          stagedMs:trip.booked===undefined?0:Math.min(this.now-trip.booked,Math.max(0,trip.start-this.now))
        });
        if(parcels.length===250)break;
      }
      for(const s of this._stations.values()){
        const job=s.jobs.values().next().value||s.ready.values().next().value;
        if(job)active.push({station:s.id,id:job.p.id,kind:job.p.kind});
        const sample=(j,blocked)=>{
          const left=blocked?0:s.stopped?j.left:j.ticket.at-this.now;
          jobs.push({
            id:j.p.id,kind:j.p.kind,station:s.id,blocked,lip:j.p.lip,inX:j.p.inX,inY:j.p.inY,
            duration:j.duration,workedMs:j.duration-left,
            waitedMs:j.startedAt-j.p.arrived,slot:j.sequence%6,bench:j.bench||0
          });
        };
        for(const j of s.jobs)sample(j,false);
        for(const j of s.ready)sample(j,true);
        // FIFO sequence survives a dequeue. A waiting parcel must not jump
        // to a new cart slot merely because its predecessor started work.
        for(let i=0;i<Math.min(6,s.queue.length);i++){
          const p=s.queue.rows[s.queue.pos+i];
          queue.push({id:p.id,kind:p.kind,station:s.id,lip:p.lip,inX:p.inX,inY:p.inY,waitedMs:this.now-p.arrived,slot:(s.started+i)%6});
        }
      }
      return {config:this.config,plan:this.plan,...this.summary(),parcels,active,motion:{trips,jobs,queue}};
    }

    trace(id) {
      if (!Number.isSafeInteger(id) || id < 1 || id > this.config.volume)
        throw RangeError('Use a parcel ID from 1 to ' + this.config.volume + '.');
      if (id > this._offered) return [];
      return replay(this.config,this.commands,this.now,{traceId:id})._trace;
    }

    report() {
      return JSON.parse(JSON.stringify({version:1,config:this.config,plan:this.plan,summary:this.summary()}));
    }
  }

  function replay(config,commands,now,options) {
    const m = new Model(config,options);
    for (const command of commands) m.advance(command.at).command(command);
    return m.advance(now);
  }
  function reproduce(report,options) {
    if (report?.version !== 1 || !report.config || !Array.isArray(report.summary?.commands))
      throw TypeError('Expected a version 1 run report.');
    return replay(report.config,report.summary.commands,report.summary.now,options);
  }
  return Object.freeze({Model,reproduce});
});
