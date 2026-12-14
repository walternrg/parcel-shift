/* A wholly synthetic multi-continent timetable. Times are elapsed minutes
 * after a common UTC epoch. Coordinates are illustrative city markers. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftInternational=make();
})(globalThis,function(){
  'use strict';
  // ID, display name, latitude, longitude, local zone, sort opening,
  // shift length, staffed scan positions, seed.
  const locations=[
    ['MIA','Miami',25.77,-80.19,'America/New_York',480,300,3,755],
    ['BOG','Bogotá',4.71,-74.07,'America/Bogota',480,300,3,983],
    ['HKG','Hong Kong',22.32,114.17,'Asia/Hong_Kong',0,180,3,328],
    ['NBO','Nairobi',-1.29,36.82,'Africa/Nairobi',180,300,3,635],
    ['DXB','Dubai',25.20,55.27,'Asia/Dubai',465,320,5,271],
    ['GRU','São Paulo',-23.55,-46.63,'America/Sao_Paulo',240,450,3,876],
    ['MAD','Madrid',40.42,-3.70,'Europe/Madrid',1090,540,8,405],
    ['BCN','Barcelona',41.39,2.17,'Europe/Madrid',1375,360,6,709],
    ['CDG','Paris',48.86,2.35,'Europe/Paris',1550,400,4,773],
    ['MXP','Milan',45.46,9.19,'Europe/Rome',1510,380,6,462],
    ['CPH','Copenhagen',55.68,12.57,'Europe/Copenhagen',1800,300,4,544]
  ];
  const hubs=()=>locations.map(([id,name,lat,lon])=>({id,name,lat,lon}));
  const settings=()=>({upstream:'West',connection:'Early'});
  function floor([id,name,,,zone,open,minutes,servers,seed]){
    return {id,name,zone,open,project:{name:name+' sort',width:12,depth:8,minutes,speed:1.5,laneGap:(id==='MAD'||id==='BCN')?0:.75,seed,
      stations:[
        {id:'in',type:'source',name:'Receiving',x:1,y:4,routes:[{to:'scan'}]},
        {id:'scan',name:'Scan and weigh',x:4,y:4,servers,seconds:9,capacity:320,variation:25,routes:[{to:'sort'}]},
        {id:'sort',name:'Sort to dispatch',x:7,y:4,machine:true,servers:Math.ceil(servers/2),seconds:2.4,capacity:80,routes:[{to:'out'}]},
        {id:'out',type:'sink',name:'Handoff',x:10,y:4}
      ],obstacles:[{x:1,y:1,w:3},{x:7,y:6,w:2}]}};
  }
  function service(id,route,first,last,priority,due,volume,seed,flagPct=6,heavyPct=3){
    return {id,route:route.split(' '),first,last,priority,due,volume,seed,flagPct,heavyPct};
  }
  function trip(id,from,to,depart,cutoff,minutes,capacity,unload,delay=0){
    return {id,from,to,depart,cutoff,minutes,capacity,unload,delay};
  }
  function demo(){
    return {version:1,name:'Madrid morning connections',start:'2026-02-16T10:00:00Z',
      hubs:locations.map(floor),
      services:[
        service('Priority','MIA MAD BCN',480,635,0,1470,1100,709,8,5),
        service('Standard','BOG MAD BCN',485,620,2,1575,800,443,7,2),
        service('AsiaExpress','HKG DXB MAD BCN CDG',0,55,0,1640,270,297),
        service('AfricaSelect','NBO DXB MAD MXP',180,265,1,1640,350,437),
        service('GulfStandard','DXB MAD MXP CPH',470,630,2,1940,300,239),
        service('AtlanticSelect','GRU MAD MXP CPH',250,440,1,1930,540,639),
        service('IberiaStandard','MAD MXP',1160,1300,2,1660,400,539),
        service('FranceLocal','BCN CDG',1380,1455,1,1680,280,774)
      ],
      legs:[
        trip('West','MIA','MAD',690,25,520,1150,50,75),
        trip('South','BOG','MAD',665,20,575,850,45),
        trip('East','HKG','DXB',90,20,530,300,20),
        trip('Africa','NBO','DXB',325,25,305,420,25),
        trip('Gulf','DXB','MAD',725,30,465,1070,65),
        trip('Atlantic','GRU','MAD',500,30,625,620,50),
        trip('Early','MAD','BCN',1335,15,70,1570,60),
        trip('Late','MAD','BCN',1435,15,70,900,50),
        trip('North','BCN','CDG',1485,20,110,600,30),
        trip('NorthLater','BCN','CDG',1630,20,110,450,30),
        trip('Alpine','MAD','MXP',1400,25,130,1670,65),
        trip('Baltic','MXP','CPH',1700,25,125,900,60)
      ]};
  }
  return Object.freeze({demo,hubs,settings});
});
