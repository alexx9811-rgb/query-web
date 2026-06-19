import { useState, useRef, useEffect } from "react";

const COLUMN_TYPES = ["COLOR","SHAPE","NUMBER","MATERIAL"];
const VALUE_POOLS = {
  COLOR:    ["RED","BLUE","GREEN","YELLOW"],
  SHAPE:    ["CIRCLE","SQUARE","TRIANGLE","HEXAGON"],
  NUMBER:   ["1","2","3","4"],
  MATERIAL: ["STONE","GLASS","METAL","WOOD"],
};
const TABLE_STRUCTURES = [
  {cols:2,rows:3},{cols:3,rows:2},{cols:2,rows:4},{cols:4,rows:2},
  {cols:3,rows:3},{cols:3,rows:4},{cols:4,rows:3},{cols:4,rows:4},
];
const THEME_NAMES = {
  P1:["KEATON","LLOYD","CHAPLIN","LAUREL","HARDY","NORMAND","ARBUCKLE","LANGDON"],
  P2:["MONTGOMERY","DOLPHY","HANCOCK","TJADER","EVANS","BAKER","ROACH","COLTRANE"],
};
const ACTION_COSTS  = {PROBE:1,SCHEMA:2,HASCOLUMN:2,SELECT:2,PEEK:3,EXTRACT:3};
const ACTION_PARAMS = {
  PROBE:     {table:true,row:true},
  SCHEMA:    {table:true},
  HASCOLUMN: {table:true,column:true},
  SELECT:    {table:true,row:true,column:true,value:true},
  PEEK:      {table:true,column:true},
  EXTRACT:   {table:true,row:true,column:true,value:true},
};
const ACTIONS   = ["PROBE","SCHEMA","HASCOLUMN","PEEK","SELECT","EXTRACT"];
const MAX_TURNS = 20;
const MAJOR_VP  = 10;
const MINOR_VP  = 3;
const COL_COLORS = {COLOR:"#c05050",SHAPE:"#50a050",NUMBER:"#5080c0",MATERIAL:"#b0a030"};
const COL_ALIAS  = {COLOR:"C",SHAPE:"S",NUMBER:"N",MATERIAL:"M"};
const COL_FULL   = {C:"COLOR",S:"SHAPE",N:"NUMBER",M:"MATERIAL"};
const TS = {
  ACTION: {bg:"#2a1010",border:"#8a3030",color:"#e09090"},
  TABLE:  {bg:"#10102a",border:"#303090",color:"#9090e0"},
  COLUMN: {bg:"#0a1a0a",border:"#308030",color:"#90e090"},
  ROW:    {bg:"#1a1a0a",border:"#808030",color:"#e0e090"},
  VALUE:  {bg:"#1a0a1a",border:"#803080",color:"#e090e0"},
};

// ── PALETTES ─────────────────────────────────────────────────────────────────
const PALETTES = {
  GREEN: {
    bg:        "#030803",
    screenBg:  "#080e08",
    topbarBg:  "#0a140a",
    panelBg:   "#0c180c",
    cardBg:    "#0c180c",
    qbBg:      "#060c06",
    border:    "#2a4a2a",
    borderDim: "#1a3a1a",
    fg:        "#7db87d",
    fgBright:  "#a0d0a0",
    fgDim:     "#3a6a3a",
    fgMuted:   "#2a5a2a",
    success:   "#a0f0a0",
    error:     "#8a4a4a",
    errorFg:   "#e04040",
    engine:    "#4a9a4a",
    amber:     false,
  },
  AMBER: {
    bg:        "#080600",
    screenBg:  "#0e0a04",
    topbarBg:  "#140e04",
    panelBg:   "#180e04",
    cardBg:    "#180e04",
    qbBg:      "#0c0800",
    border:    "#4a3a1a",
    borderDim: "#3a2a0a",
    fg:        "#c8901a",
    fgBright:  "#e0b050",
    fgDim:     "#7a5a18",
    fgMuted:   "#5a4010",
    success:   "#f0d080",
    error:     "#8a4a2a",
    errorFg:   "#e06030",
    engine:    "#b08030",
    amber:     true,
  },
};

// ── RNG ──────────────────────────────────────────────────────────────────────
function makeRng(seed) {
  let s = seed >>> 0;
  return {
    next(){ s=(Math.imul(1664525,s)+1013904223)>>>0; return s/0x100000000; },
    int(a,b){ return a+Math.floor(this.next()*(b-a+1)); },
    shuffle(arr){ const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=this.int(0,i);[a[i],a[j]]=[a[j],a[i]];} return a; },
  };
}

// ── DB GEN ───────────────────────────────────────────────────────────────────
function generateDatabase(playerKey, seed) {
  const rng     = makeRng(seed);
  const names   = rng.shuffle([...THEME_NAMES[playerKey]]);
  const structs = rng.shuffle([...TABLE_STRUCTURES]);
  const tables  = {};
  structs.forEach((s,i) => {
    const name   = names[i];
    const schema = rng.shuffle([...COLUMN_TYPES]).slice(0, s.cols);
    const grid   = Array.from({length:s.rows}, () => Array(s.cols).fill(null));
    tables[name] = {name, cols:s.cols, rows:s.rows, schema, grid};
  });
  const bag = [];
  COLUMN_TYPES.forEach(ct => VALUE_POOLS[ct].forEach(v => bag.push({colType:ct,value:v})));
  const shuffled = rng.shuffle(bag);
  const tlist = names.map(n => tables[n]);

  // Find an empty cell whose column type matches the piece's column type
  const findEmptyForPiece = (colType) => {
    for(let a=0;a<500;a++){
      const t = tlist[rng.int(0,7)];
      // find which column index in this table matches colType
      const ci = t.schema.indexOf(colType);
      if(ci === -1) continue; // table doesn't have this column type
      const r = rng.int(0, t.rows-1);
      if(!t.grid[r][ci]) return {t, r, c:ci};
    }
    // fallback: deterministic search
    for(const t of tlist){
      const ci = t.schema.indexOf(colType);
      if(ci === -1) continue;
      for(let r=0;r<t.rows;r++)
        if(!t.grid[r][ci]) return {t, r, c:ci};
    }
    return null;
  };

  // Place majors — pick a random piece, find a valid home for it
  const bagCopy = [...shuffled];
  const placed = [];
  for(let i=0;i<4;i++){
    // try each remaining piece until we find one that fits somewhere
    let found = false;
    for(let pi=0;pi<bagCopy.length;pi++){
      const p = bagCopy[pi];
      const loc = findEmptyForPiece(p.colType);
      if(loc){
        loc.t.grid[loc.r][loc.c] = {isMajor:true, colType:p.colType, value:p.value};
        bagCopy.splice(pi,1);
        found = true;
        break;
      }
    }
    if(!found) break;
  }
  for(let i=0;i<6;i++){
    let found = false;
    for(let pi=0;pi<bagCopy.length;pi++){
      const p = bagCopy[pi];
      const loc = findEmptyForPiece(p.colType);
      if(loc){
        loc.t.grid[loc.r][loc.c] = {isMajor:false, colType:p.colType, value:p.value};
        bagCopy.splice(pi,1);
        found = true;
        break;
      }
    }
    if(!found) break;
  }
  return tables;
}

// ── QUERY ENGINE ─────────────────────────────────────────────────────────────
function execQuery(db, q, intel) {
  const {action,table,column,row,value} = q;
  const t = db[table];
  if(!t) return {ok:false,action,message:`Table not found: ${table}`,facts:{}};

  if(action==="SCHEMA")
    return {ok:true,action,message:`${t.cols}×${t.rows}`,facts:{schema:{[table]:{cols:t.cols,rows:t.rows}}}};

  if(action==="HASCOLUMN") {
    const has = t.schema.includes(column);
    return {ok:true,action,message:has?"YES":"NO",facts:{hasColumn:{[`${table}:${column}`]:has}}};
  }

  if(action==="PROBE") {
    const r = row-1;
    if(r < 0 || r >= t.rows)
      return {ok:true,action,message:"OUT OF RANGE",facts:{}};
    const has = t.grid[r]?.some(c=>c!==null);
    return {ok:true,action,message:has?"DATA":"EMPTY",facts:{probe:{[`${table}:${row}`]:!!has}}};
  }

  if(action==="PEEK") {
    // Collect all values in this column
    const allVals = [];
    for(let r=0;r<t.rows;r++)
      for(let c=0;c<t.cols;c++)
        if(t.grid[r][c]?.colType===column) allVals.push(t.grid[r][c].value);

    if(!allVals.length)
      return {ok:true,action,message:"Column empty",
        facts:{peekSeen:{[`${table}:${column}`]:[]}}}; 

    // Find values already seen via previous PEEKs
    const seenKey = `${table}:${column}`;
    const seen = new Set(intel?.peekSeen?.[seenKey] || []);

    // Prefer an unrevealed value first
    const unseen = allVals.filter(v => !seen.has(v));
    const reveal = unseen.length > 0 ? unseen[0] : allVals[0];

    const newSeen = [...seen, reveal];
    return {ok:true,action,message:reveal,
      facts:{peekSeen:{[seenKey]:newSeen}}};
  }

  if(action==="SELECT") {
    const r       = row-1;
    const rowData = t.grid[r];
    if(!rowData) return {ok:false,action,message:"Invalid row",facts:{}};
    let found = null;
    for(let c=0;c<t.cols;c++){
      const tile=rowData[c];
      if(tile&&tile.colType===column&&tile.value===value){found=tile;break;}
    }
    if(found) {
      const vp=found.isMajor?MAJOR_VP:MINOR_VP;
      return {ok:true,action,
        message:`YES — ${found.isMajor?"Major":"Minor"} (${vp} VP)`,
        data:{hit:true,isMajor:found.isMajor},
        facts:{select:{[`${table}:${row}:${column}:${value}`]:{hit:true,isMajor:found.isMajor}}}};
    }
    return {ok:true,action,message:"NO",
      facts:{select:{[`${table}:${row}:${column}:${value}`]:{hit:false}}}};
  }

  if(action==="EXTRACT") {
    const r       = row-1;
    const rowData = t.grid[r];
    if(!rowData) return {ok:false,action,message:"Invalid row",facts:{}};
    for(let c=0;c<t.cols;c++){
      const tile=rowData[c];
      if(tile&&tile.colType===column&&tile.value===value){
        const ext={...tile};
        rowData[c]=null;
        const vp=ext.isMajor?MAJOR_VP:MINOR_VP;
        return {ok:true,action,
          message:`SUCCESS — ${ext.value} (${vp} VP)`,
          extractedTile:ext,
          facts:{extracted:{[`${table}:${row}:${column}:${value}`]:true}}};
      }
    }
    return {ok:true,action,message:"FAIL — not found",facts:{}};
  }

  return {ok:false,action,message:`Unknown: ${action}`,facts:{}};
}

// ── VALIDATION ───────────────────────────────────────────────────────────────
function validateQuery(q, intel, ap) {
  const {action,table,column,row,value} = q;
  if(!action)  return {ok:false,message:"Select an ACTION"};
  const cost   = ACTION_COSTS[action];
  if(!cost)    return {ok:false,message:`Unknown: ${action}`};
  const params = ACTION_PARAMS[action];
  if(params.table  && !table)  return {ok:false,message:`${action} requires TABLE`};
  if(params.column && !column) return {ok:false,message:`${action} requires COLUMN`};
  if(params.row    && !row)    return {ok:false,message:`${action} requires ROW`};
  if(params.value  && !value)  return {ok:false,message:`${action} requires VALUE`};
  if(action==="PEEK" && !intel.hasColumn[`${table}:${column}`])
    return {ok:false,message:"PEEK needs HASCOLUMN first"};
  if(action==="EXTRACT" && !intel.selects[`${table}:${row}:${column}:${value}`]?.hit)
    return {ok:false,message:"EXTRACT needs successful SELECT"};
  if(ap < cost) return {ok:false,message:`Need ${cost} AP, have ${ap}`};
  return {ok:true,cost,message:`Cost: ${cost} AP`};
}

// ── FACTS ────────────────────────────────────────────────────────────────────
function applyFacts(intel, facts) {
  const n = {
    ...intel,
    schemas:   {...intel.schemas},
    hasColumn: {...intel.hasColumn},
    probes:    {...intel.probes},
    peeks:     {...intel.peeks},
    selects:   {...intel.selects},
    extracted: {...intel.extracted},
  };
  if(facts.schema) {
    Object.assign(n.schemas, facts.schema);
    // Rule v6.6: 4-column table auto-confirms all HASCOLUMN prerequisites
    Object.entries(facts.schema).forEach(([tableName, schema]) => {
      if(schema.cols === 4) {
        COLUMN_TYPES.forEach(ct => {
          n.hasColumn[`${tableName}:${ct}`] = true;
        });
      }
    });
  }
  if(facts.hasColumn) Object.assign(n.hasColumn, facts.hasColumn);
  if(facts.probe)     Object.assign(n.probes,    facts.probe);
  if(facts.peekSeen) {
    Object.entries(facts.peekSeen).forEach(([k,arr]) => {
      const existing = n.peekSeen[k] || [];
      const merged   = [...new Set([...existing, ...arr])];
      n.peekSeen[k]  = merged;
    });
  }
  if(facts.select)    Object.assign(n.selects,   facts.select);
  if(facts.extracted) Object.assign(n.extracted, facts.extracted);
  return n;
}

// ── INIT ─────────────────────────────────────────────────────────────────────
function generateEmptyDatabase(playerKey, seed) {
  // Same structure as generateDatabase but no tiles placed
  const rng     = makeRng(seed);
  const names   = rng.shuffle([...THEME_NAMES[playerKey]]);
  const structs = rng.shuffle([...TABLE_STRUCTURES]);
  const tables  = {};
  structs.forEach((s,i) => {
    const name   = names[i];
    const schema = rng.shuffle([...COLUMN_TYPES]).slice(0, s.cols);
    const grid   = Array.from({length:s.rows}, () => Array(s.cols).fill(null));
    tables[name] = {name, cols:s.cols, rows:s.rows, schema, grid};
  });
  return tables;
}

function randomizePlacement(db, playerKey, seed) {
  // Place tiles randomly into an existing empty database structure
  const rng    = makeRng(seed);
  const tlist  = Object.values(db);
  const names  = tlist.map(t => t.name);
  const bag    = [];
  COLUMN_TYPES.forEach(ct => VALUE_POOLS[ct].forEach(v => bag.push({colType:ct,value:v})));
  const shuffled = rng.shuffle(bag);

  const findEmptyForPiece = (colType) => {
    for(let a=0;a<500;a++){
      const t = tlist[rng.int(0,tlist.length-1)];
      const ci = t.schema.indexOf(colType);
      if(ci === -1) continue;
      const r = rng.int(0, t.rows-1);
      if(!t.grid[r][ci]) return {t, r, c:ci};
    }
    for(const t of tlist){
      const ci = t.schema.indexOf(colType);
      if(ci === -1) continue;
      for(let r=0;r<t.rows;r++)
        if(!t.grid[r][ci]) return {t, r, c:ci};
    }
    return null;
  };

  const bagCopy = [...shuffled];
  for(let i=0;i<4;i++){
    for(let pi=0;pi<bagCopy.length;pi++){
      const p = bagCopy[pi];
      const loc = findEmptyForPiece(p.colType);
      if(loc){ loc.t.grid[loc.r][loc.c]={isMajor:true,colType:p.colType,value:p.value}; bagCopy.splice(pi,1); break; }
    }
  }
  for(let i=0;i<6;i++){
    for(let pi=0;pi<bagCopy.length;pi++){
      const p = bagCopy[pi];
      const loc = findEmptyForPiece(p.colType);
      if(loc){ loc.t.grid[loc.r][loc.c]={isMajor:false,colType:p.colType,value:p.value}; bagCopy.splice(pi,1); break; }
    }
  }
  return db;
}

function initGame() {
  const seed1 = Math.floor(Math.random() * 2147483647);
  const seed2 = Math.floor(Math.random() * 2147483647);
  const p1db = generateEmptyDatabase("P1", seed1);
  const p2db = generateEmptyDatabase("P2", seed2);
  const makeIntel  = () => ({schemas:{},hasColumn:{},probes:{},peekSeen:{},selects:{},extracted:{}});
  const makePlayer = (idx,db,oppDb) => ({
    idx,db,oppDb,ap:6,vp:0,majors:0,minors:0,
    intel:makeIntel(),history:[],hypotheses:{},
    setupDone:false,
  });
  return {
    turn:1, phase:"SETUP", setupPlayer:1, winner:null, isDraw:false, activePlayer:1,
    players:{1:makePlayer(1,p1db,p2db), 2:makePlayer(2,p2db,p1db)},
    seeds:{1:seed1, 2:seed2},
    gameLog:[],
  };
}

// ── TILE CELL ────────────────────────────────────────────────────────────────
function TileCell({cell, showContent, size=26}) {
  if(!cell) return (
    <div style={{width:size,height:size,background:"#152015",
      border:"1px solid #2a4a2a",borderRadius:2}} />
  );
  const c = COL_COLORS[cell.colType]||"#888";
  const label = showContent
    ? (cell.isMajor ? cell.value.slice(0,3) : cell.value.slice(0,2))
    : (cell.isMajor ? "■" : "●");
  return (
    <div style={{width:size,height:size,
      background:cell.isMajor?c:c+"99",
      border:`2px solid ${c}`,
      borderRadius:cell.isMajor?2:"50%",
      display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:8,fontWeight:"bold",color:"#000",fontFamily:"monospace"}}>
      {label}
    </div>
  );
}

// ── DEDUCTION CELL ───────────────────────────────────────────────────────────
function DeductionCell({size=26, confirmed, hypothesis, hasData, isEmpty, engineEmpty, extracted, onClick}) {
  // EXTRACTED — resolved forever
  if(extracted) return (
    <div style={{width:size,height:size,
      background:"#0a1f0a",border:"2px solid #4aaa4a",borderRadius:2,
      display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:11,color:"#4aaa4a",fontFamily:"monospace",fontWeight:"bold"}}>
      ✓
    </div>
  );
  // ENGINE AUTO-MARKED EMPTY — green X, ground truth from PROBE EMPTY
  if(engineEmpty) return (
    <div style={{width:size,height:size,
      background:"#081208",border:"1px solid #1a3a1a",borderRadius:2,
      display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:13,color:"#4a9a4a",fontFamily:"monospace"}}>
      ×
    </div>
  );
  // CONFIRMED — colored tile, value known from SELECT; click fills QB
  if(confirmed) {
    const c = COL_COLORS[confirmed.colType]||"#888";
    return (
      <div onClick={onClick} style={{width:size,height:size,background:c,
        border:`2px solid ${c}`,
        borderRadius:confirmed.isMajor?2:"50%",
        display:"flex",alignItems:"center",justifyContent:"center",
        fontSize:8,fontWeight:"bold",color:"#000",fontFamily:"monospace",
        cursor:"pointer"}}>
        {confirmed.value.slice(0,2)}
      </div>
    );
  }
  // PLAYER-MARKED X — red, assertion, click to cycle to value modal
  if(hypothesis === "X") return (
    <div onClick={onClick} style={{width:size,height:size,
      background:"#200808",border:"1px solid #6a1a1a",borderRadius:2,
      cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:13,color:"#e04040",fontFamily:"monospace"}}>
      ×
    </div>
  );
  // HYPOTHESIS — amber value guess, click to clear
  if(hypothesis) return (
    <div onClick={onClick} style={{width:size,height:size,
      background:"#2a2000",border:"1px solid #9a8000",borderRadius:2,
      cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:8,color:"#e0c000",fontFamily:"monospace"}}>
      {hypothesis.slice(0,2)}?
    </div>
  );
  // ENGINE-CONFIRMED EMPTY — green X via intel.probes (fallback path)
  if(isEmpty) return (
    <div style={{width:size,height:size,
      background:"#081208",border:"1px solid #1a3a1a",borderRadius:2,
      display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:13,color:"#4a9a4a",fontFamily:"monospace"}}>
      ×
    </div>
  );
  // PROBED HAS DATA — green border, engine confirmed something here
  if(hasData) return (
    <div onClick={onClick} style={{width:size,height:size,
      background:"#0a1a0a",border:"2px solid #4a9a4a",borderRadius:2,
      cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
      fontSize:9,color:"#4a9a4a",fontFamily:"monospace"}}>
      ?
    </div>
  );
  // UNKNOWN — click to mark X, then cycle
  return (
    <div onClick={onClick} style={{width:size,height:size,
      background:"#0c140c",border:"1px dashed #557055",
      borderRadius:2,cursor:"pointer"}} />
  );
}

// ── HYPOTHESIS MODAL ─────────────────────────────────────────────────────────
function HypothesisModal({info, current, onSet, onClose}) {
  const vals = info.knownCols?.length
    ? info.knownCols.flatMap(col => VALUE_POOLS[col]||[])
    : COLUMN_TYPES.flatMap(ct => VALUE_POOLS[ct]);
  return (
    <div onClick={onClose} style={{position:"absolute",inset:0,
      background:"rgba(0,0,0,0.75)",display:"flex",
      alignItems:"center",justifyContent:"center",zIndex:100}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#0d180d",
        border:"1px solid #2a5a2a",borderRadius:6,padding:16,minWidth:220}}>
        <div style={{color:"#7db87d",fontSize:11,marginBottom:2,fontFamily:"monospace"}}>
          {info.tableName} — Row {info.row}
        </div>
        <div style={{color:"#3a6a3a",fontSize:9,letterSpacing:1,
          marginBottom:10,fontFamily:"monospace"}}>MARK HYPOTHESIS</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4,marginBottom:8}}>
          {vals.map(v => (
            <button key={v} onClick={()=>onSet(v)} style={{
              background:current===v?"#3a3000":"#0a140a",
              border:`1px solid ${current===v?"#b0a000":"#2a4a2a"}`,
              color:current===v?"#f0d000":"#5a9a5a",
              padding:"5px 4px",fontSize:9,fontFamily:"monospace",
              cursor:"pointer",borderRadius:3}}>
              {v}
            </button>
          ))}
        </div>
        {current && (
          <button onClick={()=>onSet(null)} style={{width:"100%",
            background:"transparent",border:"1px solid #5a2a2a",
            color:"#9a4a4a",padding:"4px",fontSize:9,
            fontFamily:"monospace",cursor:"pointer",borderRadius:3,marginBottom:4}}>
            Clear hypothesis
          </button>
        )}
        <button onClick={onClose} style={{width:"100%",background:"transparent",
          border:"1px solid #2a4a2a",color:"#3a6a3a",padding:"4px",
          fontSize:9,fontFamily:"monospace",cursor:"pointer",borderRadius:3}}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── QUERY BUILDER ────────────────────────────────────────────────────────────
function QueryBuilder({query, setQuery, oppNames, oppDb, intel, ap, P, onSubmit, isMyTurn=true}) {
  const sel = (field, val) => setQuery(q => ({...q, [field]: val}));
  const clear = () => setQuery({action:null,table:null,column:null,row:null,value:null});

  const params   = query.action ? ACTION_PARAMS[query.action] : {};
  const cost     = query.action ? ACTION_COSTS[query.action]  : 0;
  const rowCount = query.table
    ? (intel.schemas[query.table]?.rows ?? 4)
    : 4;
  const rows = Array.from({length: rowCount}, (_, i) => String(i + 1));
  const values = query.column ? (VALUE_POOLS[query.column] || [])
    : COLUMN_TYPES.flatMap(ct => VALUE_POOLS[ct]);

  // prerequisite warnings
  const peekBlocked = query.action === "PEEK" && query.table && query.column
    && !intel.hasColumn[`${query.table}:${query.column}`];
  const extractBlocked = query.action === "EXTRACT" && query.table && query.row && query.column && query.value
    && !intel.selects[`${query.table}:${query.row}:${query.column}:${query.value}`]?.hit;

  const validation = validateQuery(query, intel, ap);

  const dd = (field, options, placeholder) => (
    <select
      value={query[field] || ""}
      onChange={e => sel(field, e.target.value || null)}
      style={{
        background:P.cardBg, border:`1px solid ${P.border}`,
        color: query[field] ? P.fgBright : P.fgMuted,
        fontFamily:"monospace", fontSize:11, padding:"4px 6px", borderRadius:3, cursor:"pointer",
        minWidth: field === "table" ? 100 : field === "value" ? 90 : field === "row" ? 50 : 90,
        outline:"none",
      }}>
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <div style={{...css.qb, background:P.qbBg, borderTop:`1px solid ${P.borderDim}`}}>
      <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
        padding:"5px 14px 4px",borderBottom:`1px solid ${P.cardBg}`,
        fontFamily:"monospace"}}>
        QUERY BUILDER
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",flex:1,overflow:"hidden"}}>

        {/* LEFT — action selector + fixed form */}
        <div style={{padding:"8px 12px",borderRight:`1px solid ${P.cardBg}`,
          display:"flex",flexDirection:"column",gap:8,position:"relative"}}>

          {/* Action buttons */}
          <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
            {ACTIONS.map(a => (
              <div key={a}
                onClick={() => setQuery(q => ({action:a,table:q.table,column:null,row:null,value:null}))}
                style={{padding:"3px 8px",borderRadius:3,fontSize:9,
                  cursor:"pointer",fontFamily:"monospace",userSelect:"none",
                  background: query.action===a ? "#3a1010" : TS.ACTION.bg,
                  border:`1px solid ${query.action===a ? "#c04040" : TS.ACTION.border}`,
                  color: query.action===a ? "#f08080" : TS.ACTION.color}}>
                {a}
              </div>
            ))}
          </div>

          {/* Fixed form — params only */}
          <div style={{background:P.cardBg,border:`1px solid ${P.borderDim}`,
            borderRadius:4,padding:"8px 12px",display:"flex",
            alignItems:"flex-end",gap:8,flexWrap:"wrap",minHeight:52}}>

            {!query.action && (
              <span style={{color:P.borderDim,fontSize:10,fontFamily:"monospace"}}>
                select an action above
              </span>
            )}

            {query.action && <>
              <div style={{display:"flex",flexDirection:"column",gap:3}}>
                <span style={{color:P.fgMuted,fontSize:7,letterSpacing:1,fontFamily:"monospace"}}>TABLE</span>
                {dd("table", oppNames, "TABLE...")}
              </div>

              <span style={{color:P.borderDim,fontSize:12,paddingBottom:4}}>→</span>

              <span style={{color:"#c04040",fontSize:11,fontFamily:"monospace",
                paddingBottom:6,whiteSpace:"nowrap"}}>
                {query.action}
              </span>

              {params.column && <>
                <span style={{color:P.borderDim,fontSize:12,paddingBottom:4}}>→</span>
                <div style={{display:"flex",flexDirection:"column",gap:3}}>
                  <span style={{color:P.fgMuted,fontSize:7,letterSpacing:1,fontFamily:"monospace"}}>COLUMN</span>
                  {query.action === "HASCOLUMN" ? (
                    <div style={{display:"flex",gap:3}}>
                      {COLUMN_TYPES.map(ct => (
                        <div key={ct}
                          onClick={() => sel("column", query.column === ct ? null : ct)}
                          style={{
                            padding:"3px 6px",borderRadius:2,fontSize:9,
                            cursor:"pointer",fontFamily:"monospace",userSelect:"none",
                            background: query.column===ct ? COL_COLORS[ct]+"33" : P.screenBg,
                            border:`1px solid ${query.column===ct ? COL_COLORS[ct] : COL_COLORS[ct]+"44"}`,
                            color: COL_COLORS[ct],
                          }}>
                          {ct.slice(0,3)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    dd("column", COLUMN_TYPES, "COLUMN...")
                  )}
                </div>
              </>}

              {params.row && <>
                <span style={{color:P.borderDim,fontSize:12,paddingBottom:4}}>→</span>
                <div style={{display:"flex",flexDirection:"column",gap:3}}>
                  <span style={{color:P.fgMuted,fontSize:7,letterSpacing:1,fontFamily:"monospace"}}>ROW</span>
                  <div style={{display:"flex",gap:3}}>
                    {rows.map(r => (
                      <div key={r}
                        onClick={() => sel("row", query.row === r ? null : r)}
                        style={{
                          padding:"3px 8px",borderRadius:2,fontSize:9,
                          cursor:"pointer",fontFamily:"monospace",userSelect:"none",
                          background: query.row===r ? "#3a3a0a" : P.screenBg,
                          border:`1px solid ${query.row===r ? "#c0c030" : "#606020"}`,
                          color: query.row===r ? "#e0e060" : "#909040",
                        }}>
                        {r}
                      </div>
                    ))}
                  </div>
                </div>
              </>}

              {params.value && <>
                <span style={{color:P.borderDim,fontSize:12,paddingBottom:4}}>→</span>
                <div style={{display:"flex",flexDirection:"column",gap:3}}>
                  <span style={{color:P.fgMuted,fontSize:7,letterSpacing:1,fontFamily:"monospace"}}>VALUE</span>
                  {query.column ? (
                    <div style={{display:"flex",gap:3,flexWrap:"wrap",maxWidth:220}}>
                      {(VALUE_POOLS[query.column]||[]).map(v => (
                        <div key={v}
                          onClick={() => sel("value", query.value === v ? null : v)}
                          style={{
                            padding:"3px 6px",borderRadius:2,fontSize:9,
                            cursor:"pointer",fontFamily:"monospace",userSelect:"none",
                            background: query.value===v ? COL_COLORS[query.column]+"33" : P.screenBg,
                            border:`1px solid ${query.value===v ? COL_COLORS[query.column] : COL_COLORS[query.column]+"44"}`,
                            color: COL_COLORS[query.column],
                          }}>
                          {v}
                        </div>
                      ))}
                    </div>
                  ) : (
                    dd("value", values, "VALUE...")
                  )}
                </div>
              </>}

              <span style={{color:P.fgMuted,fontSize:9,fontFamily:"monospace",
                paddingBottom:6,marginLeft:"auto"}}>
                {cost} AP
              </span>
            </>}
          </div>

          {peekBlocked && (
            <div style={{color:"#8a6a2a",fontSize:9,fontFamily:"monospace"}}>
              ⚠ PEEK requires HASCOLUMN {query.table}:{query.column} first
            </div>
          )}
          {extractBlocked && (
            <div style={{color:"#8a6a2a",fontSize:9,fontFamily:"monospace"}}>
              ⚠ EXTRACT requires successful SELECT on {query.table}:{query.row}:{query.column}:{query.value} first
            </div>
          )}

          {/* Submit row — always visible */}
          <div style={{display:"flex",alignItems:"center",gap:6}}>
            <div style={{flex:1,fontSize:9,fontFamily:"monospace",
              color:validation.ok?P.fg:P.error}}>
              {query.action && (validation.ok ? `✓ ${validation.message}` : `✗ ${validation.message}`)}
            </div>
            <button onClick={clear} style={{
              padding:"5px 10px",fontSize:9,fontFamily:"monospace",letterSpacing:1,
              border:"1px solid #3a2020",borderRadius:3,
              cursor:"pointer",background:"transparent",color:"#6a3a3a"}}>
              CLEAR
            </button>
            <button onClick={onSubmit} disabled={!isMyTurn || !validation.ok} style={{
              padding:"6px 14px",fontSize:10,fontFamily:"monospace",letterSpacing:1,
              border:`1px solid ${P.border}`,borderRadius:3,
              cursor:(isMyTurn && validation.ok)?"pointer":"default",
              background:P.cardBg,color:P.fg,
              opacity:(isMyTurn && validation.ok)?1:0.4}}>
              {isMyTurn ? "SUBMIT" : "WAITING"}
            </button>
          </div>
        </div>

        {/* MIDDLE — AP ledger */}
        <div style={{padding:"8px 12px",borderRight:`1px solid ${P.cardBg}`,
          display:"flex",flexDirection:"column",gap:4}}>
          <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
            marginBottom:2,fontFamily:"monospace"}}>THIS TURN</div>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
            <span style={{color:P.fgDim,fontSize:10,fontFamily:"monospace"}}>Start</span>
            <span style={{color:P.fg,fontSize:10,fontFamily:"monospace"}}>6 AP</span>
          </div>
          {(onSubmit.apLog||[]).map((entry,i) => (
            <div key={i} style={{display:"flex",justifyContent:"space-between"}}>
              <span style={{color:P.fgDim,fontSize:9,fontFamily:"monospace"}}>{entry.action}</span>
              <span style={{color:P.error,fontSize:9,fontFamily:"monospace"}}>−{entry.cost}</span>
            </div>
          ))}
          {(onSubmit.apLog||[]).length > 0 && (
            <div style={{height:1,background:P.borderDim,margin:"2px 0"}}/>
          )}
          <div style={{display:"flex",justifyContent:"space-between"}}>
            <span style={{color:P.fg,fontSize:10,fontFamily:"monospace",fontWeight:"bold"}}>
              Remaining
            </span>
            <span style={{color:ap>2?P.fg:ap>0?"#c0a030":P.error,
              fontSize:13,fontFamily:"monospace",fontWeight:"bold"}}>
              {ap} AP
            </span>
          </div>
          {validation.ok && (
            <div style={{color:P.fgMuted,fontSize:9,fontFamily:"monospace",marginTop:2}}>
              next: −{validation.cost} → {ap - validation.cost} AP
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── SETUP SCREEN ─────────────────────────────────────────────────────────────
function SetupScreen({game, setGame, P, netMode="SOLO", myRole=1, onSetupComplete=()=>{}}) {
  const setupPlayer = game.setupPlayer;
  const player      = game.players[setupPlayer];
  const db          = player.db;
  const tableNames  = Object.keys(db);
  const theme       = setupPlayer === 1 ? "SILENT FILM" : "JAZZ";

  const [mode,         setMode]         = useState(null); // null | "manual"
  const [tilePool,     setTilePool]     = useState(() => {
    // Build pool: 4 majors + 6 minors, one of each value type per column
    const pool = [];
    COLUMN_TYPES.forEach(ct => {
      VALUE_POOLS[ct].forEach(v => {
        pool.push({colType:ct, value:v, isMajor:true,  id:`M-${ct}-${v}`});
        pool.push({colType:ct, value:v, isMajor:false, id:`m-${ct}-${v}`});
      });
    });
    return pool;
  });
  const [selectedTile, setSelectedTile] = useState(null); // tile from pool
  const [placed,       setPlaced]       = useState([]); // [{tile, tableName, row, col}]

  const majorsPlaced = placed.filter(p => p.tile.isMajor).length;
  const minorsPlaced = placed.filter(p => !p.tile.isMajor).length;
  const majorsLeft   = 4 - majorsPlaced;
  const minorsLeft   = 6 - minorsPlaced;
  const allPlaced    = majorsLeft === 0 && minorsLeft === 0;

  const handleQuickStart = () => {
    // Compute db outside setGame so it's available synchronously
    const newDb = JSON.parse(JSON.stringify(db));
    randomizePlacement(newDb, setupPlayer===1?"P1":"P2", game.seeds[setupPlayer]);

    setGame(prev => {
      const p = {...prev.players[setupPlayer], db:newDb, setupDone:true};
      if(netMode !== "SOLO") {
        const oppKey = setupPlayer === 1 ? 2 : 1;
        const alreadyHaveOpponent = hasPublicDb(prev.players[oppKey].db);
        return {...prev,
          phase: alreadyHaveOpponent ? "PLAYING" : prev.phase,
          players:{...prev.players, [setupPlayer]:p}};
      }
      const nextSetup = setupPlayer === 1 ? 2 : null;
      const nextPhase = nextSetup ? "SETUP" : "PLAYING";
      const oppKey = setupPlayer === 1 ? 2 : 1;
      const opp = {...prev.players[oppKey], oppDb:newDb};
      return {...prev, phase:nextPhase, setupPlayer:nextSetup || prev.setupPlayer,
        players:{...prev.players, [setupPlayer]:p, [oppKey]:opp}};
    });

    if(netMode !== "SOLO") onSetupComplete(newDb);
    setMode(null);
    setPlaced([]);
    setSelectedTile(null);
  };

  const handleCellClick = (tableName, rowIdx, colIdx) => {
    const tbl = db[tableName];
    const colType = tbl.schema[colIdx];

    // if cell already has a placed tile, remove it
    const existing = placed.find(p => p.tableName===tableName && p.row===rowIdx && p.col===colIdx);
    if(existing) {
      setPlaced(prev => prev.filter(p => !(p.tableName===tableName && p.row===rowIdx && p.col===colIdx)));
      return;
    }

    if(!selectedTile) return;
    if(selectedTile.colType !== colType) return; // wrong column type

    // check limits
    if(selectedTile.isMajor && majorsLeft <= 0) return;
    if(!selectedTile.isMajor && minorsLeft <= 0) return;

    // check cell not already occupied
    if(placed.find(p => p.tableName===tableName && p.row===rowIdx && p.col===colIdx)) return;

    setPlaced(prev => [...prev, {tile:selectedTile, tableName, row:rowIdx, col:colIdx}]);
    setSelectedTile(null);
  };

  const handleConfirm = () => {
    // Compute db synchronously before setGame
    const newDb = JSON.parse(JSON.stringify(db));
    placed.forEach(({tile, tableName, row, col}) => {
      newDb[tableName].grid[row][col] = {isMajor:tile.isMajor, colType:tile.colType, value:tile.value};
    });

    setGame(prev => {
      const p = {...prev.players[setupPlayer], db:newDb, setupDone:true};
      if(netMode !== "SOLO") {
        const oppKey = setupPlayer === 1 ? 2 : 1;
        const alreadyHaveOpponent = hasPublicDb(prev.players[oppKey].db);
        return {...prev,
          phase: alreadyHaveOpponent ? "PLAYING" : prev.phase,
          players:{...prev.players, [setupPlayer]:p}};
      }
      const nextSetup = setupPlayer === 1 ? 2 : null;
      const nextPhase = nextSetup ? "SETUP" : "PLAYING";
      const oppKey    = setupPlayer === 1 ? 2 : 1;
      const opp       = {...prev.players[oppKey], oppDb:newDb};
      return {...prev, phase:nextPhase, setupPlayer:nextSetup || prev.setupPlayer,
        players:{...prev.players, [setupPlayer]:p, [oppKey]:opp}};
    });

    if(netMode !== "SOLO") onSetupComplete(newDb);
    setMode(null);
    setPlaced([]);
    setSelectedTile(null);
  };

  // tiles already used in placed
  const usedIds = new Set(placed.map(p => p.tile.id));

  return (
    <div style={{minHeight:"100vh",background:P.bg,display:"flex",
      alignItems:"center",justifyContent:"center",fontFamily:"monospace",padding:20}}>
      <div style={{width:1160,display:"flex",flexDirection:"column",gap:16}}>

        {/* Header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline"}}>
          <div>
            <div style={{color:P.fgBright,fontSize:18,letterSpacing:4}}>
              PLAYER {setupPlayer} SETUP
            </div>
            <div style={{color:P.fgDim,fontSize:10,letterSpacing:2,marginTop:4}}>
              {theme} · Place 4 majors (■) and 6 minors (●) in your database
            </div>
          </div>
          {!mode && (
            <div style={{display:"flex",gap:12}}>
              <button onClick={() => { console.log("QS CLICK netMode:", netMode, "setupPlayer:", setupPlayer); handleQuickStart(); }} style={{
                background:P.cardBg,border:`1px solid ${P.border}`,
                color:P.fg,padding:"10px 24px",fontSize:11,
                fontFamily:"monospace",letterSpacing:2,cursor:"pointer",borderRadius:3}}>
                QUICK START
              </button>
              <button onClick={() => setMode("manual")} style={{
                background:P.engine+"22",border:`1px solid ${P.engine}`,
                color:P.fgBright,padding:"10px 24px",fontSize:11,
                fontFamily:"monospace",letterSpacing:2,cursor:"pointer",borderRadius:3}}>
                MANUAL SETUP
              </button>
            </div>
          )}
        </div>

        {/* Mode prompt */}
        {!mode && (
          <div style={{color:P.fgMuted,fontSize:10,fontFamily:"monospace",
            padding:"40px 0",textAlign:"center"}}>
            Choose QUICK START for random placement, or MANUAL SETUP to place your own tiles.
          </div>
        )}

        {/* Manual setup */}
        {mode === "manual" && (
          <div style={{display:"flex",gap:16}}>

            {/* Left — tile pool */}
            <div style={{width:220,flexShrink:0}}>
              <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
                marginBottom:8,fontFamily:"monospace"}}>
                TILE POOL · {majorsLeft} majors · {minorsLeft} minors left
              </div>

              {/* Majors */}
              <div style={{color:P.fgDim,fontSize:8,letterSpacing:1,
                marginBottom:4,fontFamily:"monospace"}}>MAJORS (■ 10VP)</div>
              <div style={{display:"flex",flexDirection:"column",gap:2,marginBottom:12}}>
                {COLUMN_TYPES.map(ct => (
                  <div key={ct}>
                    <div style={{color:COL_COLORS[ct],fontSize:7,letterSpacing:1,
                      fontFamily:"monospace",marginBottom:2}}>{ct}</div>
                    <div style={{display:"flex",gap:2,flexWrap:"wrap"}}>
                      {VALUE_POOLS[ct].map(v => {
                        const tile = tilePool.find(t => t.colType===ct && t.value===v && t.isMajor);
                        const isUsed = usedIds.has(tile?.id);
                        const isSel  = selectedTile?.id === tile?.id;
                        return (
                          <div key={v}
                            onClick={() => !isUsed && setSelectedTile(isSel ? null : tile)}
                            style={{padding:"2px 5px",borderRadius:2,fontSize:8,
                              fontFamily:"monospace",cursor:isUsed?"default":"pointer",
                              userSelect:"none",
                              background: isSel ? COL_COLORS[ct] : isUsed ? P.cardBg : P.screenBg,
                              border:`1px solid ${isSel ? COL_COLORS[ct] : isUsed ? P.borderDim : COL_COLORS[ct]+"88"}`,
                              color: isSel ? "#000" : isUsed ? P.borderDim : COL_COLORS[ct],
                              opacity: isUsed ? 0.3 : 1,
                              textDecoration: isUsed ? "line-through" : "none"}}>
                            {v.slice(0,3)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Minors */}
              <div style={{color:P.fgDim,fontSize:8,letterSpacing:1,
                marginBottom:4,fontFamily:"monospace"}}>MINORS (● 3VP)</div>
              <div style={{display:"flex",flexDirection:"column",gap:2,marginBottom:16}}>
                {COLUMN_TYPES.map(ct => (
                  <div key={ct}>
                    <div style={{color:COL_COLORS[ct],fontSize:7,letterSpacing:1,
                      fontFamily:"monospace",marginBottom:2}}>{ct}</div>
                    <div style={{display:"flex",gap:2,flexWrap:"wrap"}}>
                      {VALUE_POOLS[ct].map(v => {
                        const tile = tilePool.find(t => t.colType===ct && t.value===v && !t.isMajor);
                        const isUsed = usedIds.has(tile?.id);
                        const isSel  = selectedTile?.id === tile?.id;
                        return (
                          <div key={v}
                            onClick={() => !isUsed && setSelectedTile(isSel ? null : tile)}
                            style={{padding:"2px 5px",borderRadius:"50%",fontSize:8,
                              fontFamily:"monospace",cursor:isUsed?"default":"pointer",
                              userSelect:"none",
                              background: isSel ? COL_COLORS[ct] : isUsed ? P.cardBg : P.screenBg,
                              border:`1px solid ${isSel ? COL_COLORS[ct] : isUsed ? P.borderDim : COL_COLORS[ct]+"88"}`,
                              color: isSel ? "#000" : isUsed ? P.borderDim : COL_COLORS[ct],
                              opacity: isUsed ? 0.3 : 1}}>
                            {v.slice(0,2)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Selected tile indicator */}
              <div style={{background:P.cardBg,border:`1px solid ${P.border}`,
                borderRadius:3,padding:8,marginBottom:12,minHeight:40}}>
                {selectedTile ? (
                  <>
                    <div style={{color:P.fgMuted,fontSize:7,letterSpacing:1,
                      fontFamily:"monospace",marginBottom:3}}>SELECTED</div>
                    <div style={{color:COL_COLORS[selectedTile.colType],
                      fontSize:11,fontFamily:"monospace"}}>
                      {selectedTile.isMajor?"■":"●"} {selectedTile.value}
                      <span style={{color:P.fgDim,fontSize:9}}> ({selectedTile.colType})</span>
                    </div>
                    <div style={{color:P.fgMuted,fontSize:8,fontFamily:"monospace",marginTop:2}}>
                      click a valid cell to place
                    </div>
                  </>
                ) : (
                  <div style={{color:P.fgMuted,fontSize:9,fontFamily:"monospace"}}>
                    select a tile from the pool
                  </div>
                )}
              </div>

              {allPlaced && (
                <button onClick={handleConfirm} style={{
                  width:"100%",background:P.engine+"22",
                  border:`1px solid ${P.engine}`,color:P.fgBright,
                  padding:"10px",fontSize:11,fontFamily:"monospace",
                  letterSpacing:2,cursor:"pointer",borderRadius:3}}>
                  CONFIRM →
                </button>
              )}

              {!allPlaced && (
                <div style={{color:P.fgMuted,fontSize:9,fontFamily:"monospace",
                  textAlign:"center",padding:"8px 0"}}>
                  {majorsLeft > 0 ? `${majorsLeft} major${majorsLeft>1?"s":""} remaining` :
                   `${minorsLeft} minor${minorsLeft>1?"s":""} remaining`}
                </div>
              )}
            </div>

            {/* Right — database grid */}
            <div style={{flex:1}}>
              <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
                marginBottom:8,fontFamily:"monospace"}}>
                YOUR DATABASE · click a cell to place selected tile · click placed tile to remove
              </div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                {tableNames.map(name => {
                  const tbl = db[name];
                  return (
                    <div key={name} style={{background:P.cardBg,
                      border:`1px solid ${P.border}`,borderRadius:4,padding:8}}>
                      <div style={{color:P.fg,fontSize:10,letterSpacing:1,
                        marginBottom:2,fontFamily:"monospace"}}>{name}</div>
                      <div style={{color:P.fgDim,fontSize:9,marginBottom:4,
                        fontFamily:"monospace"}}>{tbl.cols}×{tbl.rows}</div>
                      {/* Schema */}
                      <div style={{display:"flex",gap:3,marginBottom:6}}>
                        {(tbl.schema||[]).map(ct => (
                          <span key={ct} style={{fontSize:8,color:COL_COLORS[ct],
                            fontFamily:"monospace"}}>{ct.slice(0,3)}</span>
                        ))}
                      </div>
                      {/* Grid */}
                      <div style={{display:"grid",
                        gridTemplateColumns:`repeat(${tbl.cols},1fr)`,gap:3}}>
                        {Array.from({length:tbl.rows},(_,ri) =>
                          Array.from({length:tbl.cols},(_,ci) => {
                            const colType  = tbl.schema[ci];
                            const placedHere = placed.find(p =>
                              p.tableName===name && p.row===ri && p.col===ci);
                            const canAccept = selectedTile &&
                              selectedTile.colType === colType &&
                              !placedHere &&
                              (selectedTile.isMajor ? majorsLeft > 0 : minorsLeft > 0);

                            return (
                              <div key={`${ri}-${ci}`}
                                onClick={() => handleCellClick(name, ri, ci)}
                                style={{
                                  width:26,height:26,borderRadius:placedHere?.tile.isMajor?2:"50%",
                                  border:`${canAccept?"2px dashed":"1px solid"} ${
                                    placedHere ? COL_COLORS[placedHere.tile.colType] :
                                    canAccept  ? COL_COLORS[colType] :
                                    P.border}`,
                                  background: placedHere
                                    ? (placedHere.tile.isMajor
                                        ? COL_COLORS[placedHere.tile.colType]
                                        : COL_COLORS[placedHere.tile.colType]+"99")
                                    : P.screenBg,
                                  cursor: placedHere||canAccept ? "pointer" : "default",
                                  display:"flex",alignItems:"center",
                                  justifyContent:"center",
                                  fontSize:7,fontFamily:"monospace",
                                  color:"#000",fontWeight:"bold",
                                }}>
                                {placedHere ? placedHere.tile.value.slice(0,2) : ""}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
function StatusPanel({player, opponent, activePlayer, P}) {
  const Row = ({label,value,bright}) => (
    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
      <span style={{color:P.fgDim,fontSize:10,fontFamily:"monospace"}}>{label}</span>
      <span style={{color:bright?P.fgBright:P.fg,
        fontSize:bright?13:10,fontWeight:bright?"bold":"normal",
        fontFamily:"monospace"}}>{value}</span>
    </div>
  );
  return (
    <div style={{background:P.screenBg,border:`1px solid ${P.border}`,
      borderRadius:4,padding:10}}>
      <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
        marginBottom:6,fontFamily:"monospace"}}>PLAYER {activePlayer}</div>
      <Row label="VP"     value={player.vp}  bright />
      <Row label="AP"     value={`${player.ap} / 6`} />
      <Row label="Majors" value={`${player.majors} (${player.majors*MAJOR_VP}VP)`} />
      <Row label="Minors" value={`${player.minors} (${player.minors*MINOR_VP}VP)`} />
      <div style={{height:1,background:P.borderDim,margin:"8px 0"}}/>
      <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
        marginBottom:6,fontFamily:"monospace"}}>OPPONENT</div>
      <Row label="VP"     value={opponent.vp} />
      <Row label="Majors" value={opponent.majors} />
      <Row label="Minors" value={opponent.minors} />
    </div>
  );
}

// ── ACTION REFERENCE ─────────────────────────────────────────────────────────
function ActionReference({P}) {
  const actions = [
    ["PROBE",     "1 AP", "Find out if any data exists in a row."],
    ["SCHEMA",    "2 AP", "Reveal the exact shape of a table."],
    ["HASCOLUMN", "2 AP", "Find out if a table contains a column type."],
    ["PEEK",      "3 AP", "Reveal one value in a known column. Requires HASCOLUMN first."],
    ["SELECT",    "2 AP", "Check a specific row, column, and value."],
    ["EXTRACT",   "3 AP", "Score a confirmed tile. Requires successful SELECT first."],
  ];
  return (
    <div>
      {actions.map(([name, cost, desc]) => (
        <div key={name} style={{marginBottom:10}}>
          <div style={{color:P.fgBright,fontFamily:"monospace",fontSize:11}}>
            {name} — {cost}
          </div>
          <div style={{color:P.fgDim,fontFamily:"monospace",fontSize:10}}>
            {desc}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── LOBBY SCREEN ─────────────────────────────────────────────────────────────
function LobbyScreen({P, onSolo, onHost, onJoin}) {
  const [joinInput, setJoinInput] = useState("");
  const [view,      setView]      = useState("main"); // "main" | "join"

  const btnStyle = (active) => ({
    background: active ? P.engine+"33" : P.cardBg,
    border: `1px solid ${active ? P.engine : P.border}`,
    color: active ? P.fgBright : P.fg,
    padding: "12px 32px",
    fontSize: 11,
    fontFamily: "monospace",
    letterSpacing: 2,
    cursor: "pointer",
    borderRadius: 3,
    width: 220,
    textAlign: "center",
  });

  return (
    <div style={{minHeight:"100vh", background:P.bg, display:"flex",
      alignItems:"center", justifyContent:"center", fontFamily:"monospace"}}>
      <div style={{display:"flex", flexDirection:"column", alignItems:"center", gap:16}}>
        <div style={{fontSize:22, letterSpacing:6, color:P.engine, marginBottom:8}}>
          QUERY
        </div>
        {view === "main" && (
          <>
            <button style={btnStyle(false)} onClick={onSolo}>SOLO</button>
            <button style={btnStyle(false)} onClick={onHost}>HOST ONLINE GAME</button>
            <button style={btnStyle(false)} onClick={() => setView("join")}>JOIN ONLINE GAME</button>
          </>
        )}
        {view === "join" && (
          <>
            <div style={{color:P.fgDim, fontSize:10, letterSpacing:1, marginBottom:4}}>
              ENTER JOIN CODE
            </div>
            <input
              value={joinInput}
              onChange={e => setJoinInput(e.target.value.trim())}
              placeholder="PEER ID"
              style={{
                background: P.screenBg,
                border: `1px solid ${P.border}`,
                color: P.fgBright,
                padding: "10px 16px",
                fontSize: 13,
                fontFamily: "monospace",
                letterSpacing: 2,
                borderRadius: 3,
                width: 220,
                outline: "none",
              }}
            />
            <button
              style={btnStyle(joinInput.length > 0)}
              onClick={() => joinInput && onJoin(joinInput)}
              disabled={!joinInput}>
              CONNECT
            </button>
            <button
              style={{...btnStyle(false), background:"none", border:"none",
                color:P.fgDim, fontSize:10}}
              onClick={() => setView("main")}>
              back
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── ONLINE WAITING SCREEN ─────────────────────────────────────────────────────
function OnlineWaitScreen({P, msg, joinCode, onCancel}) {
  const showCode = joinCode && msg && msg.startsWith("SHARE");
  return (
    <div style={{minHeight:"100vh", background:P.bg, display:"flex",
      alignItems:"center", justifyContent:"center", fontFamily:"monospace"}}>
      <div style={{display:"flex", flexDirection:"column", alignItems:"center", gap:16}}>
        <div style={{fontSize:13, letterSpacing:3, color:P.engine}}>QUERY</div>
        {showCode && (
          <>
            <div style={{color:P.fgDim, fontSize:10, letterSpacing:2, marginTop:8}}>
              SHARE THIS CODE WITH YOUR OPPONENT
            </div>
            <div
              onClick={() => navigator.clipboard.writeText(joinCode)}
              title="Click to copy"
              style={{
                background: P.screenBg,
                border: `1px solid ${P.engine}`,
                color: P.fgBright,
                padding: "12px 16px",
                fontSize: 11,
                letterSpacing: 2,
                borderRadius: 3,
                fontFamily: "monospace",
                wordBreak: "break-all",
                maxWidth: 360,
                textAlign: "center",
                cursor: "pointer",
                userSelect: "all",
              }}>
              {joinCode}
            </div>
            <div style={{color:P.fgMuted, fontSize:9, letterSpacing:1}}>
              click code to copy · waiting for opponent...
            </div>
          </>
        )}
        {!showCode && (
          <div style={{color:P.fgDim, fontSize:10, letterSpacing:2, marginTop:8}}>
            {msg}
          </div>
        )}
        <button
          onClick={onCancel}
          style={{background:"none", border:`1px solid ${P.border}`,
            color:P.fgDim, fontSize:9, fontFamily:"monospace", letterSpacing:1,
            padding:"6px 16px", borderRadius:3, cursor:"pointer", marginTop:8}}>
          CANCEL
        </button>
      </div>
    </div>
  );
}

const hasPublicDb = (db) => db && Object.keys(db).length > 0;

// ── APP ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [game,       setGame]       = useState(() => initGame());
  const [tab,        setTab]        = useState("DATABASE");
  const [query,      setQuery]      = useState({action:null,table:null,column:null,row:null,value:null});
  const [lastResult, setLastResult] = useState(null);
  const [turnNotify, setTurnNotify] = useState(false);
  const [hypoModal,  setHypoModal]  = useState(null);
  const [apLog,      setApLog]      = useState([]);
  const [palKey,     setPalKey]     = useState("GREEN");

  // ── network state ──
  // screen: "LOBBY" | "WAIT" | "SETUP" | "PLAY"  (drives what we render)
  // netMode: "SOLO" | "HOST" | "GUEST"
  const [screen,     setScreen]     = useState("LOBBY");
  const [netMode,    setNetMode]    = useState("SOLO");
  const [joinCode,   setJoinCode]   = useState("");
  const [waitMsg,    setWaitMsg]    = useState("");
  const peerRef  = useRef(null);
  const connRef  = useRef(null);
  const myRole   = useRef(1);
  const pendingQueries = useRef({});

  const P = PALETTES[palKey];

  // ── helpers ──
  const initOnlineGame = (role) => {
    const playerKey = role === 1 ? "P1" : "P2";
    const seed      = Math.floor(Math.random() * 2147483647);
    const myDb      = generateEmptyDatabase(playerKey, seed);
    const makeIntel = () => ({schemas:{},hasColumn:{},probes:{},peekSeen:{},selects:{},extracted:{}});
    const oppR      = role === 1 ? 2 : 1;
    return {
      turn:1, phase:"SETUP", setupPlayer:role, winner:null, isDraw:false, activePlayer:1,
      players:{
        [role]: {idx:role,    db:myDb, oppDb:{}, ap:6, vp:0, majors:0, minors:0, intel:makeIntel(), history:[], hypotheses:{}, setupDone:false},
        [oppR]: {idx:oppR,    db:{},   oppDb:myDb, ap:6, vp:0, majors:0, minors:0, intel:makeIntel(), history:[], hypotheses:{}, setupDone:false},
      },
      seeds:{[role]:seed},
      onlineRole: role,
      gameLog:[],
    };
  };

  const send = (msg) => {
    console.log("SEND:", msg.type, "conn open:", connRef.current?.open);
    if(connRef.current?.open) connRef.current.send(msg);
  };

  const handleMessage = useRef(null);
  handleMessage.current = (msg) => {
    if(msg.type === "PUBLIC_DB_SYNC") {
      const tables = msg.tables;
      // Read current game state directly from ref to avoid stale closure
      setGame(prev => {
        const myR  = prev.onlineRole;
        const oppR = myR === 1 ? 2 : 1;
        const opp  = {...prev.players[oppR], db:tables};
        const me   = {...prev.players[myR],  oppDb:tables};
        const meSetupDone = prev.players[myR].setupDone;
        const nextPhase = meSetupDone && hasPublicDb(tables) ? "PLAYING" : prev.phase;
        if(nextPhase === "PLAYING") setScreen("PLAY");
        return {...prev, players:{...prev.players, [myR]:me, [oppR]:opp}, phase:nextPhase};
      });
    }
    else if(msg.type === "QUERY_REQ") {
      const {id, query: q, from} = msg;
      setGame(prev => {
        const myR    = prev.onlineRole;
        const result = execQuery(prev.players[myR].db, q, msg.intel || {});
        send({type:"QUERY_RES", id, result});
        const logEntry = {player:from, action:q.action, message:result.message,
          table:q.table, column:q.column, row:q.row, value:q.value};
        return {...prev, gameLog:[logEntry, ...(prev.gameLog||[])]};
      });
    }
    else if(msg.type === "QUERY_RES") {
      const {id, result} = msg;
      if(pendingQueries.current[id]) {
        pendingQueries.current[id](result);
        delete pendingQueries.current[id];
      }
    }
    else if(msg.type === "SCORE_UPDATE") {
      setGame(prev => {
        const p = {...prev.players[msg.player]};
        p.vp += msg.vp;
        if(msg.isMajor) p.majors++; else p.minors++;
        return {...prev, players:{...prev.players, [msg.player]:p}};
      });
    }
    else if(msg.type === "TURN_END") {
      setGame(prev => {
        const next     = prev.activePlayer === 1 ? 2 : 1;
        const nextTurn = prev.activePlayer === 2 ? prev.turn+1 : prev.turn;
        if(nextTurn > MAX_TURNS && prev.activePlayer === 2) {
          const p1=prev.players[1], p2=prev.players[2];
          let winner=null, isDraw=false;
          if(p1.vp>p2.vp) winner=1; else if(p2.vp>p1.vp) winner=2;
          else if(p1.majors>p2.majors) winner=1; else if(p2.majors>p1.majors) winner=2;
          else isDraw=true;
          return {...prev, phase:"GAME_OVER", winner, isDraw, turn:nextTurn};
        }
        return {...prev, activePlayer:next, turn:nextTurn,
          players:{...prev.players, [next]:{...prev.players[next], ap:6}}};
      });
      setApLog([]);
      setLastResult(null);
      clearQuery();
      setTurnNotify(true);
    }
    else if(msg.type === "GAME_OVER") {
      setGame(prev => ({...prev, phase:"GAME_OVER", winner:msg.winner, isDraw:msg.isDraw}));
    }
  };

  const attachConn = (conn) => {
    connRef.current = conn;
    conn.on("data", (msg) => {
      console.log("RAW DATA RECEIVED IN APP:", msg);
      handleMessage.current(msg);
    });
    conn.on("error", e => console.error("conn error", e));
    setTimeout(() => {
      console.log("SENDING PING_TEST, conn.open:", conn.open);
      conn.send({type:"PING_TEST", t:Date.now()});
    }, 1000);
  };

  const handleHost = async () => {
    myRole.current = 1;
    setNetMode("HOST");
    setScreen("WAIT");
    setWaitMsg("STARTING...");
    const {Peer} = await import("https://esm.sh/peerjs@1.5.2");
    const peer = new Peer(undefined, {host:"query-peer-server-production.up.railway.app", port:443, path:"/", secure:true});
    peerRef.current = peer;
    peer.on("open", id => {
      setJoinCode(id);
      setWaitMsg("SHARE CODE: " + id);
    });
    peer.on("connection", conn => {
      conn.on("open", () => {
        attachConn(conn);
        const g = initOnlineGame(1);
        setGame(g);
        setScreen("SETUP");
      });
    });
    peer.on("error", e => console.error("peer error", e.type));
  };

  const handleJoin = async (code) => {
    myRole.current = 2;
    setNetMode("GUEST");
    setScreen("WAIT");
    setWaitMsg("CONNECTING...");
    const {Peer} = await import("https://esm.sh/peerjs@1.5.2");
    const peer = new Peer(undefined, {host:"query-peer-server-production.up.railway.app", port:443, path:"/", secure:true});
    peerRef.current = peer;
    peer.on("open", () => {
      const conn = peer.connect(code);
      conn.on("open", () => {
        attachConn(conn);
        const g = initOnlineGame(2);
        setGame(g);
        setScreen("SETUP");
      });
    });
    peer.on("error", e => console.error("peer error", e.type));
  };

  const handleCancel = () => {
    if(peerRef.current) { peerRef.current.destroy(); peerRef.current = null; }
    connRef.current = null;
    setScreen("LOBBY");
    setNetMode("SOLO");
    setJoinCode("");
    setGame(initGame());
  };

  // In online mode, "me" and "opponent" are fixed to my role, not activePlayer
  const myKey    = netMode === "SOLO" ? game.activePlayer : myRole.current;
  const oppKey   = myKey === 1 ? 2 : 1;
  const player   = game.players[myKey];
  const opponent = game.players[oppKey];
  const oppNames = Object.keys(opponent.db);
  const validation = validateQuery(query, player.intel, player.ap);

  // ── click a token → fill its slot ──
  const onTokenClick = (tokenType, value) => {
    const field = tokenType.toLowerCase();
    setQuery(q => ({...q, [field]: value}));
  };

  const clearQuery = () => setQuery({action:null,table:null,column:null,row:null,value:null});

  // ── apply a resolved query result to local state ──
  const applyQueryResult = (result, q, cost, oppDb) => {
    let autoHypotheses = {};
    if(q.action === "PROBE" && result.message === "EMPTY") {
      const tbl  = oppDb[q.table];
      const schema = game.players[game.activePlayer].intel.schemas[q.table];
      const cols = schema ? schema.cols : (tbl ? tbl.cols : 0);
      for(let ci = 0; ci < cols; ci++) {
        autoHypotheses[`${q.table}:${q.row}:${ci}`] = "ENGINE_EMPTY";
      }
    }
    setGame(prev => {
      const p = {...prev.players[prev.activePlayer]};
      p.ap    = p.ap - cost;
      p.intel = applyFacts(p.intel, result.facts || {});
      if(result.extractedTile) {
        const tile = result.extractedTile;
        p.vp += tile.isMajor ? MAJOR_VP : MINOR_VP;
        if(tile.isMajor) p.majors++; else p.minors++;
      }
      if(Object.keys(autoHypotheses).length > 0) {
        const merged = {...p.hypotheses};
        Object.entries(autoHypotheses).forEach(([k,v]) => { if(!merged[k]) merged[k] = v; });
        p.hypotheses = merged;
      }
      p.history = [{action:q.action, message:result.message, table:q.table,
        column:q.column, row:q.row, value:q.value}, ...p.history];
      const logEntry = {player: netMode === "SOLO" ? prev.activePlayer : myRole.current, action:q.action, message:result.message,
        table:q.table, column:q.column, row:q.row, value:q.value};
      const nextPlayers = {...prev.players, [prev.activePlayer]: p};
      let phase=prev.phase, winner=prev.winner, isDraw=prev.isDraw;
      if(p.majors+p.minors >= 10) { phase="GAME_OVER"; winner=prev.activePlayer; }
      return {...prev, players:nextPlayers, phase, winner, isDraw, gameLog:[logEntry, ...(prev.gameLog||[])]};
    });
    setApLog(prev => [...prev, {action:q.action, cost}]);
    setLastResult(result);
    clearQuery();
    if(result.extractedTile && netMode !== "SOLO") {
      const tile = result.extractedTile;
      send({type:"SCORE_UPDATE", player:myRole.current,
        vp: tile.isMajor ? MAJOR_VP : MINOR_VP,
        isMajor: tile.isMajor});
    }
  };

  // ── submit ──
  const submitQuery = () => {
    const isMyTurn = netMode === "SOLO" || myRole.current === game.activePlayer;
    if(!isMyTurn) return;
    if(!validation.ok) return;
    const frozenQuery = {...query};
    const cost        = validation.cost;
    const oppDb       = game.players[game.activePlayer===1?2:1].db;

    if(netMode === "SOLO") {
      const result = execQuery(oppDb, frozenQuery, game.players[game.activePlayer].intel);
      applyQueryResult(result, frozenQuery, cost, oppDb);
    } else {
      const id = Math.random().toString(36).slice(2);
      new Promise(resolve => { pendingQueries.current[id] = resolve; })
        .then(result => applyQueryResult(result, frozenQuery, cost, oppDb));
      send({type:"QUERY_REQ", id, from:myRole.current, query:frozenQuery, intel:game.players[myRole.current].intel});
    }
  };

  // ── end turn ──
  const endTurn = () => {
    if(netMode !== "SOLO") {
      // In online mode only the active player can end their own turn
      if(game.activePlayer !== myRole.current) return;
      send({type:"TURN_END", player:myRole.current});
    }
    setGame(prev => {
      const next     = prev.activePlayer === 1 ? 2 : 1;
      const nextTurn = prev.activePlayer === 2 ? prev.turn+1 : prev.turn;
      if(nextTurn > MAX_TURNS && prev.activePlayer === 2) {
        const p1=prev.players[1], p2=prev.players[2];
        let winner=null, isDraw=false;
        if(p1.vp>p2.vp) winner=1; else if(p2.vp>p1.vp) winner=2;
        else if(p1.majors>p2.majors) winner=1; else if(p2.majors>p1.majors) winner=2;
        else isDraw=true;
        if(netMode !== "SOLO") send({type:"GAME_OVER", winner, isDraw});
        return {...prev, phase:"GAME_OVER", winner, isDraw, turn:nextTurn};
      }
      return {...prev, activePlayer:next, turn:nextTurn,
        players:{...prev.players, [next]:{...prev.players[next], ap:6}}};
    });
    setApLog([]);
    setLastResult(null);
    clearQuery();
  };

  // ── hypothesis ──
  const setHypothesis = (tableName, row, col, value) => {
    setGame(prev => {
      const p   = {...prev.players[prev.activePlayer]};
      const key = `${tableName}:${row}:${col}`;
      if(value===null) { const h={...p.hypotheses}; delete h[key]; p.hypotheses=h; }
      else p.hypotheses = {...p.hypotheses, [key]: value};
      return {...prev, players:{...prev.players, [prev.activePlayer]: p}};
    });
    setHypoModal(null);
  };

  const resetGame = () => {
    setGame(initGame());
    clearQuery();
    setLastResult(null);
    setTab("DATABASE");
  };

  // ── lobby ──
  if(screen === "LOBBY") {
    return <LobbyScreen P={P}
      onSolo={() => { setNetMode("SOLO"); setScreen("SETUP"); setGame(initGame()); }}
      onHost={handleHost}
      onJoin={handleJoin} />;
  }

  // ── wait screen (before setup or after setup waiting for opponent) ──
  if(screen === "WAIT") {
    return <OnlineWaitScreen P={P} msg={waitMsg} joinCode={joinCode} onCancel={handleCancel} />;
  }

  // ── setup phase ──
  if(game.phase === "SETUP") {
    const onSetupComplete = (finalDb) => {
      console.log("onSetupComplete called, netMode:", netMode);
      if(netMode !== "SOLO") {
        const tables = {};
        Object.values(finalDb).forEach(t => {
          tables[t.name] = {name:t.name, cols:t.cols, rows:t.rows};
        });
        send({type:"PUBLIC_DB_SYNC", player:myRole.current, tables});
        // setScreen/setGame are in App scope here so this is safe
        setGame(prev => {
          const myR  = prev.onlineRole;
          const oppR = myR === 1 ? 2 : 1;
          const ready = hasPublicDb(prev.players[oppR].db);
          if(ready) setScreen("PLAY"); else { setScreen("WAIT"); setWaitMsg("WAITING FOR OPPONENT TO FINISH SETUP..."); }
          return {...prev, phase: ready ? "PLAYING" : prev.phase};
        });
      }
    };
    return <SetupScreen game={game} setGame={setGame} P={P}
      netMode={netMode} myRole={myRole.current} onSetupComplete={onSetupComplete} />;
  }

  // ── game over ──
  if(game.phase === "GAME_OVER") {
    const p1=game.players[1], p2=game.players[2];
    return (
      <div style={{minHeight:"100vh",background:P.bg,display:"flex",
        alignItems:"center",justifyContent:"center",fontFamily:"monospace",padding:20}}>
        <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:16,width:900}}>

          <div style={{color:P.engine,fontSize:22,letterSpacing:6}}>GAME OVER</div>
          <div style={{color:P.fgBright,fontSize:16,letterSpacing:3}}>
            {game.isDraw ? "DRAW" : `PLAYER ${game.winner} WINS`}
          </div>

          {/* Score summary */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,width:"100%"}}>
            {[1,2].map(i => {
              const p = game.players[i];
              const isWinner = !game.isDraw && game.winner === i;
              return (
                <div key={i} style={{background:P.screenBg,
                  border:`1px solid ${isWinner ? P.engine : P.border}`,
                  borderRadius:6,padding:"16px 20px"}}>
                  <div style={{display:"flex",justifyContent:"space-between",
                    alignItems:"baseline",marginBottom:8}}>
                    <span style={{color:isWinner?P.fgBright:P.fgDim,
                      fontSize:11,letterSpacing:1}}>
                      PLAYER {i} {isWinner?"★":""}
                    </span>
                    <span style={{color:isWinner?P.success:P.fg,
                      fontSize:24,fontWeight:"bold"}}>{p.vp} VP</span>
                  </div>
                  <div style={{display:"flex",gap:16,marginBottom:12}}>
                    <span style={{color:P.fgDim,fontSize:10}}>
                      {p.majors} majors = {p.majors*MAJOR_VP} VP
                    </span>
                    <span style={{color:P.border,fontSize:10}}>·</span>
                    <span style={{color:P.fgDim,fontSize:10}}>
                      {p.minors} minors = {p.minors*MINOR_VP} VP
                    </span>
                  </div>

                  {/* Action usage */}
                  <div style={{color:P.fgMuted,fontSize:7,letterSpacing:2,marginBottom:6}}>
                    ACTION USAGE
                  </div>
                  {ACTIONS.map(a => {
                    const count = p.history.filter(e=>e.action===a).length;
                    const maxCount = Math.max(1,...ACTIONS.map(x=>p.history.filter(e=>e.action===x).length));
                    const barW = Math.round((count/maxCount)*100);
                    return (
                      <div key={a} style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                        <span style={{color:P.fgDim,fontSize:8,minWidth:70}}>{a}</span>
                        <div style={{flex:1,height:5,background:P.cardBg,
                          border:`1px solid ${P.border}`,borderRadius:2}}>
                          <div style={{width:`${barW}%`,height:"100%",
                            background:P.engine,borderRadius:2}}/>
                        </div>
                        <span style={{color:P.fg,fontSize:8,minWidth:16,
                          textAlign:"right"}}>{count}</span>
                      </div>
                    );
                  })}

                  {/* Discovery stats */}
                  <div style={{color:P.fgMuted,fontSize:7,letterSpacing:2,
                    margin:"10px 0 6px"}}>STATISTICS</div>
                  {[
                    ["Queries run",    p.history.length],
                    ["SELECT hits",    p.history.filter(e=>e.action==="SELECT"&&e.message.startsWith("YES")).length],
                    ["SELECT misses",  p.history.filter(e=>e.action==="SELECT"&&e.message==="NO").length],
                    ["PROBE data",     p.history.filter(e=>e.action==="PROBE"&&e.message==="DATA").length],
                    ["PROBE empty",    p.history.filter(e=>e.action==="PROBE"&&e.message==="EMPTY").length],
                    ["Out of range",   p.history.filter(e=>e.message==="OUT OF RANGE").length],
                  ].map(([label,val]) => (
                    <div key={label} style={{display:"flex",justifyContent:"space-between",
                      marginBottom:3}}>
                      <span style={{color:P.fgDim,fontSize:8}}>{label}</span>
                      <span style={{color:P.fg,fontSize:8}}>{val}</span>
                    </div>
                  ))}

                  {/* Table focus */}
                  <div style={{color:P.fgMuted,fontSize:7,letterSpacing:2,
                    margin:"10px 0 6px"}}>TABLE FOCUS</div>
                  {Object.keys(game.players[i===1?2:1].db)
                    .map(name => ({name, count:p.history.filter(e=>e.table===name).length}))
                    .sort((a,b)=>b.count-a.count)
                    .slice(0,5)
                    .map(({name,count}) => {
                      const maxC = Math.max(1,...Object.keys(game.players[i===1?2:1].db)
                        .map(n=>p.history.filter(e=>e.table===n).length));
                      return (
                        <div key={name} style={{display:"flex",alignItems:"center",
                          gap:6,marginBottom:3}}>
                          <span style={{color:P.fgDim,fontSize:8,minWidth:70}}>{name}</span>
                          <div style={{flex:1,height:5,background:P.cardBg,
                            border:`1px solid ${P.border}`,borderRadius:2}}>
                            <div style={{width:`${Math.round((count/maxC)*100)}%`,
                              height:"100%",background:P.engine,borderRadius:2}}/>
                          </div>
                          <span style={{color:P.fg,fontSize:8,minWidth:16,
                            textAlign:"right"}}>{count}</span>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>

          <button onClick={resetGame} style={{background:P.screenBg,
            border:`1px solid ${P.border}`,color:P.fg,padding:"10px 32px",
            fontSize:11,fontFamily:"monospace",letterSpacing:3,
            cursor:"pointer",borderRadius:3}}>
            NEW GAME
          </button>
        </div>
      </div>
    );
  }

  // ── main render ──
  return (
    <div style={{...css.wrapper, background:P.bg}}>
      <div style={{...css.screen, background:P.screenBg, color:P.fg,
        border:`1px solid ${P.border}`}}>

        {/* TOP BAR */}
        <div style={{...css.topbar, background:P.topbarBg, borderBottom:`1px solid ${P.borderDim}`}}>
          <div style={{display:"flex",alignItems:"center",gap:20}}>
            <div style={{display:"flex",gap:2}}>
              {["DATABASE","DEDUCTION","ANALYSIS","ABOUT"].map(t => (
                <button key={t} onClick={()=>setTab(t)} style={{
                  background:"none",border:"none",
                  borderBottom: tab===t ? `2px solid ${P.engine}` : "2px solid transparent",
                  color: tab===t ? P.fgBright : P.fgDim,
                  fontSize:10,letterSpacing:1,cursor:"pointer",
                  padding:"0 10px 2px",fontFamily:"monospace"}}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div style={{display:"flex",gap:16,alignItems:"center",fontFamily:"monospace"}}>
            <span style={{color:P.fgDim,fontSize:10}}>
              TURN <span style={{color:P.fgBright}}>{game.turn}</span> / {MAX_TURNS}
            </span>
            <span style={{color:P.fgDim,fontSize:10}}>
              PLAYER <span style={{color:P.fgBright}}>{game.activePlayer}</span>
            </span>
            <span style={{color:P.fgDim,fontSize:10}}>
              AP <span style={{color:P.fgBright}}>{player.ap}</span> / 6
            </span>
            {/* palette toggle */}
            <button
              onClick={() => setPalKey(k => k === "GREEN" ? "AMBER" : "GREEN")}
              style={{background:"none",border:`1px solid ${P.border}`,
                color:P.fgDim,fontSize:9,fontFamily:"monospace",letterSpacing:1,
                padding:"2px 8px",borderRadius:3,cursor:"pointer"}}>
              {palKey === "GREEN" ? "AMBER" : "GREEN"}
            </button>
          </div>
        </div>

        {/* MAIN */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 210px",overflow:"hidden"}}>

          {/* LEFT PANEL */}
          <div style={{display:"flex",flexDirection:"column",overflow:"hidden",
            borderRight:`1px solid ${P.borderDim}`,position:"relative"}}>

            {/* DATABASE TAB */}
            {tab==="DATABASE" && (
              <div style={{display:"flex",flexDirection:"column",overflow:"hidden",flex:1}}>
                <div style={{...css.panelHeader,color:P.fgDim,borderBottom:`1px solid ${P.borderDim}`}}>
                  YOUR DATABASE — {myRole.current===1?"SILENT FILM":"JAZZ"}
                </div>
                <div style={css.tableGrid}>
                  {Object.values(netMode==="SOLO" ? player.db : game.players[myRole.current].db).map(tbl => {
                    const cell = tbl.rows >= 4 ? 40 : 44;
                    const gap  = 3;
                    return (
                    <div key={tbl.name} style={{...css.tableCard,background:P.cardBg,border:`1px solid ${P.border}`}}>
                      <div style={{...css.tableName,color:P.fg}}>{tbl.name}</div>
                      <div style={{...css.tableDims,color:P.fg}}>{tbl.cols}×{tbl.rows}</div>
                      <div style={{width: tbl.cols*cell+(tbl.cols-1)*gap}}>
                      <div style={{display:"grid",
                        gridTemplateColumns:`repeat(${tbl.cols},${cell}px)`,gap}}>
                        {(tbl.schema||[]).map(col => (
                          <div key={col} title={col} style={{fontSize:9,fontWeight:"bold",
                            color:COL_COLORS[col]||"#888",fontFamily:"monospace",
                            background:P.screenBg,padding:"2px 4px",borderRadius:2,
                            border:`1px solid ${COL_COLORS[col]||"#888"}44`,
                            textAlign:"center",marginBottom:2}}>
                            {col.slice(0,3)}
                          </div>
                        ))}
                        {(tbl.grid||[]).flatMap((row,ri) => row.map((c,ci) => (
                          <TileCell key={`${ri}-${ci}`} cell={c} showContent={true} size={cell}/>
                        )))}
                      </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* DEDUCTION TAB */}
            {tab==="DEDUCTION" && (
              <div style={{display:"flex",flexDirection:"column",overflow:"hidden",flex:1}}>
                <div style={{...css.panelHeader,color:P.fgDim,borderBottom:`1px solid ${P.borderDim}`,
                  display:"flex", justifyContent:"space-between", alignItems:"center"}}>
                  <span>DEDUCTION — OPPONENT DATABASE</span>
                  <span style={{color:P.fgMuted,fontSize:8,letterSpacing:1}}>
                    green × = engine confirmed · red × = your mark · click to cycle
                  </span>
                </div>
                <div style={css.tableGrid}>
                  {oppNames.map(name => {
                    const tbl       = opponent.db[name];
                    const schema    = player.intel.schemas[name];
                    const knownCols = Object.entries(player.intel.hasColumn)
                      .filter(([k,v]) => k.startsWith(`${name}:`) && v===true)
                      .map(([k]) => k.split(":")[1]);
                    const cell = schema && schema.rows >= 4 ? 40 : 44;
                    const gap  = 3;
                    return (
                      <div key={name} style={{...css.tableCard,background:P.cardBg,border:`1px solid ${P.border}`,
                        height: schema ? "auto" : 92, cursor:"pointer"}}
                        onClick={() => setQuery(q => ({...q, table:name}))}>
                        <div style={{...css.tableName,color:P.fg}}>{name}</div>
                        <div style={{...css.tableDims,color:P.fg}}>
                          {schema ? `${schema.cols}×${schema.rows}` : "?×?"}
                        </div>
                        {schema && (
                          <div style={{paddingLeft:18}}>
                          <div style={{display:"grid",
                            gridTemplateColumns:`repeat(${schema.cols},${cell}px)`,gap,marginBottom:4}}>
                            {Array.from({length:schema.cols}, (_,ci) => {
                              const col = ci < knownCols.length ? knownCols[ci] : null;
                              return col ? (
                                <div key={ci} title={col}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQuery(q => ({...q, table:name, column:col}));
                                  }}
                                  style={{fontSize:9,fontWeight:"bold",
                                  color:COL_COLORS[col]||"#888",fontFamily:"monospace",
                                  background:P.screenBg,padding:"2px 0",borderRadius:2,
                                  border:`1px solid ${COL_COLORS[col]||"#888"}44`,
                                  textAlign:"center",cursor:"pointer"}}>
                                  {col.slice(0,3)}
                                </div>
                              ) : (
                                <div key={ci} style={{fontSize:9,fontWeight:"bold",
                                  color:"#3a5a3a",fontFamily:"monospace",
                                  background:P.screenBg,padding:"2px 0",borderRadius:2,
                                  border:"1px solid #2a4a2a",
                                  textAlign:"center"}}>
                                  ?
                                </div>
                              );
                            })}
                          </div>
                          </div>
                        )}
                        {schema ? (
                          <div style={{display:"flex",flexDirection:"column",gap}}>
                            {Array.from({length:schema.rows}, (_,ri) => {
                              const row = ri+1;
                              const hasData = player.intel.probes[`${name}:${row}`]===true;
                              const isEmpty = player.intel.probes[`${name}:${row}`]===false;
                              return (
                                <div key={ri} style={{display:"flex",alignItems:"center",gap:4}}>
                                  {/* Row label — outside the cell grid */}
                                  <div
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setQuery(q => ({...q, table:name, row:String(row)}));
                                    }}
                                    style={{
                                      width:14, flexShrink:0,
                                      fontSize:8, fontFamily:"monospace",
                                      color: hasData ? "#4a9a4a" : isEmpty ? "#3a6a3a" : P.fgMuted,
                                      textAlign:"right", cursor:"pointer",
                                      userSelect:"none",
                                    }}>
                                    {row}
                                  </div>
                                  {/* Cell row */}
                                  <div style={{display:"grid",
                                    gridTemplateColumns:`repeat(${schema.cols},${cell}px)`,gap}}>
                                    {Array.from({length:schema.cols}, (_,ci) => {
                                      const hypoKey    = `${name}:${row}:${ci}`;
                                      const hypothesis = player.hypotheses[hypoKey];
                                      const colType    = knownCols[ci];

                                      // check if confirmed via select — must match this specific column
                                      let confirmed = null;
                                      Object.entries(player.intel.selects).forEach(([k,v]) => {
                                        const p = k.split(":");
                                        if(p[0]===name && parseInt(p[1])===row && p[2]===colType && v.hit)
                                          confirmed = {colType:p[2],value:p[3],isMajor:v.isMajor};
                                      });

                                      // check if this specific cell was extracted
                                      let extracted = false;
                                      Object.keys(player.intel.extracted).forEach(k => {
                                        const p = k.split(":");
                                        if(p[0]===name && parseInt(p[1])===row && p[2]===colType) extracted = true;
                                      });

                                      const handleClick = (e) => {
                                        e.stopPropagation();
                                        if(confirmed && !extracted) {
                                          setQuery(q => ({...q,
                                            table: name,
                                            column: confirmed.colType,
                                            row: String(row),
                                            value: confirmed.value,
                                          }));
                                          return;
                                        }
                                        if(confirmed || extracted || isEmpty || hypothesis === "ENGINE_EMPTY") return;
                                        if(hypothesis === "X") {
                                          setHypoModal({tableName:name, row, col:ci, knownCols});
                                        } else if(hypothesis) {
                                          setHypothesis(name, row, ci, null);
                                        } else {
                                          setHypothesis(name, row, ci, "X");
                                        }
                                      };

                                      return (
                                        <DeductionCell key={ci} size={cell}
                                          confirmed={confirmed}
                                          hypothesis={hypothesis === "ENGINE_EMPTY" ? null : hypothesis}
                                          engineEmpty={hypothesis === "ENGINE_EMPTY"}
                                          hasData={hasData} isEmpty={isEmpty}
                                          extracted={extracted}
                                          onClick={handleClick}/>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{color:P.fgMuted,fontSize:9,
                            fontFamily:"monospace",padding:"6px 0"}}>
                            run SCHEMA to reveal
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ANALYSIS TAB */}
            {tab==="ANALYSIS" && (
              <div style={{display:"flex",flexDirection:"column",overflow:"hidden",flex:1}}>
                <div style={{...css.panelHeader,color:P.fgDim,borderBottom:`1px solid ${P.borderDim}`}}>
                  ANALYSIS
                </div>
                <div style={{padding:"12px 16px",overflowY:"auto",flex:1,display:"flex",gap:20,flexWrap:"wrap",alignContent:"flex-start"}}>

                  {/* Action usage */}
                  <div style={{minWidth:200}}>
                    <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
                      fontFamily:"monospace",marginBottom:8}}>ACTION USAGE</div>
                    {ACTIONS.map(a => {
                      const count = player.history.filter(e => e.action===a).length;
                      const maxCount = Math.max(1, ...ACTIONS.map(x =>
                        player.history.filter(e => e.action===x).length));
                      const barW = Math.round((count/maxCount)*80);
                      return (
                        <div key={a} style={{display:"flex",alignItems:"center",
                          gap:8,marginBottom:5}}>
                          <span style={{color:P.fgDim,fontSize:9,fontFamily:"monospace",
                            minWidth:80}}>{a}</span>
                          <div style={{width:80,height:6,background:P.cardBg,
                            border:`1px solid ${P.border}`,borderRadius:2}}>
                            <div style={{width:barW,height:"100%",
                              background:P.engine,borderRadius:2}}/>
                          </div>
                          <span style={{color:P.fg,fontSize:9,
                            fontFamily:"monospace"}}>{count}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Table investigation */}
                  <div style={{minWidth:200}}>
                    <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
                      fontFamily:"monospace",marginBottom:8}}>TABLE FOCUS</div>
                    {oppNames.map(name => {
                      const count = player.history.filter(e => e.table===name).length;
                      const maxCount = Math.max(1, ...oppNames.map(n =>
                        player.history.filter(e => e.table===n).length));
                      const barW = Math.round((count/maxCount)*80);
                      return (
                        <div key={name} style={{display:"flex",alignItems:"center",
                          gap:8,marginBottom:5}}>
                          <span style={{color:P.fgDim,fontSize:9,fontFamily:"monospace",
                            minWidth:80}}>{name}</span>
                          <div style={{width:80,height:6,background:P.cardBg,
                            border:`1px solid ${P.border}`,borderRadius:2}}>
                            <div style={{width:barW,height:"100%",
                              background:P.engine,borderRadius:2}}/>
                          </div>
                          <span style={{color:P.fg,fontSize:9,
                            fontFamily:"monospace"}}>{count}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Discovery stats */}
                  <div style={{minWidth:160}}>
                    <div style={{color:P.fgMuted,fontSize:8,letterSpacing:2,
                      fontFamily:"monospace",marginBottom:8}}>DISCOVERIES</div>
                    {[
                      ["Majors found",    player.majors],
                      ["Minors found",    player.minors],
                      ["VP total",        player.vp],
                      ["Queries run",     player.history.length],
                      ["Hits (SELECT YES)", player.history.filter(e=>e.action==="SELECT"&&e.message.startsWith("YES")).length],
                      ["Misses (SELECT NO)", player.history.filter(e=>e.action==="SELECT"&&e.message==="NO").length],
                      ["Extracts",        player.history.filter(e=>e.action==="EXTRACT"&&e.message.startsWith("SUCCESS")).length],
                    ].map(([label,val]) => (
                      <div key={label} style={{display:"flex",justifyContent:"space-between",
                        marginBottom:5,gap:16}}>
                        <span style={{color:P.fgDim,fontSize:9,fontFamily:"monospace"}}>{label}</span>
                        <span style={{color:P.fg,fontSize:9,fontFamily:"monospace"}}>{val}</span>
                      </div>
                    ))}
                  </div>

                </div>
              </div>
            )}

            {/* ABOUT TAB */}
            {tab==="ABOUT" && (
              <div style={{display:"flex",flexDirection:"column",overflow:"hidden",flex:1}}>
                <div style={{...css.panelHeader,color:P.fgDim,borderBottom:`1px solid ${P.borderDim}`}}>
                  ABOUT
                </div>
                <div style={{padding:32,fontFamily:"monospace",color:P.fg,maxWidth:480}}>
                  <div style={{fontSize:13,letterSpacing:3,color:P.engine,marginBottom:6}}>QUERY</div>
                  <div style={{fontSize:9,letterSpacing:2,color:P.fgDim,marginBottom:24}}>v6.7</div>
                  <div style={{fontSize:11,color:P.fgDim,lineHeight:1.9,marginBottom:32}}>
                    A deterministic deduction game for two players.<br/>
                    Reveal hidden structure using a strict query grammar.<br/>
                    Outquery your opponent. Extract the truth.
                  </div>
                  <div style={{fontSize:8,color:P.fgMuted,letterSpacing:2,marginBottom:16}}>
                    ACTIONS
                  </div>
                  <ActionReference P={P} />
                  <div style={{fontSize:8,color:P.fgMuted,letterSpacing:2,marginBottom:10,marginTop:24}}>
                    DESIGN &amp; DEVELOPMENT
                  </div>
                  <div style={{fontSize:12,color:P.fgBright,marginBottom:4}}>Alexander B Kern</div>
                  <div style={{fontSize:11,color:P.fg}}>alexx9811@gmail.com</div>
                </div>
              </div>
            )}

            {/* HYPOTHESIS MODAL */}
            {hypoModal && (
              <HypothesisModal
                info={hypoModal}
                current={player.hypotheses[`${hypoModal.tableName}:${hypoModal.row}:${hypoModal.col}`]}
                onSet={(v) => setHypothesis(hypoModal.tableName, hypoModal.row, hypoModal.col, v)}
                onClose={() => setHypoModal(null)}/>
            )}
          </div>

          {/* RIGHT SIDEBAR */}
          <div style={{display:"flex",flexDirection:"column",padding:10,gap:8,overflowY:"auto"}}>
            <StatusPanel player={player} opponent={opponent} activePlayer={game.activePlayer} P={P}/>
            {lastResult && (
              <div style={{background:P.screenBg,
                border:`1px solid ${lastResult.extractedTile?P.engine:P.border}`,
                borderRadius:4,padding:8}}>
                <div style={{color:P.fgDim,fontSize:8,letterSpacing:2,
                  marginBottom:3,fontFamily:"monospace"}}>
                  LAST RESULT
                </div>
                <div style={{fontSize:11,fontFamily:"monospace",
                  color:lastResult.extractedTile?P.success:P.fg}}>
                  {lastResult.message}
                </div>
              </div>
            )}

            {/* TURN NOTIFICATION */}
            {turnNotify && (
              <div onClick={() => setTurnNotify(false)}
                style={{background:P.engine,borderRadius:4,padding:"8px 10px",
                  fontFamily:"monospace",fontSize:10,letterSpacing:2,
                  color:P.bg,cursor:"pointer",textAlign:"center"}}>
                YOUR TURN — click to dismiss
              </div>
            )}

            {/* TRANSCRIPT LOG */}
            <div style={{background:P.screenBg,border:`1px solid ${P.border}`,
              borderRadius:4,padding:8,flex:1,overflow:"hidden",
              display:"flex",flexDirection:"column",minHeight:0}}>
              <div style={{color:P.fgMuted,fontSize:10,letterSpacing:2,
                fontFamily:"monospace",marginBottom:6}}>LOG</div>
              <div style={{overflowY:"auto",flex:1}}>
                {(game.gameLog||[]).length===0 && (
                  <div style={{color:P.fgMuted,fontSize:11,fontFamily:"monospace"}}>
                    No queries yet.
                  </div>
                )}
                {(game.gameLog||[]).map((e,i) => {
                  const myKey  = game.onlineRole ?? game.activePlayer;
                  let ctx = e.table||"";
                  if(e.column) ctx += `:${e.column}`;
                  if(e.row)    ctx += `:${e.row}`;
                  if(e.value)  ctx += `:${e.value}`;
                  const isGood = e.message.startsWith("YES")||e.message.startsWith("SUCCESS")||e.message.startsWith("DATA");
                  const isBad  = e.message.startsWith("NO")||e.message.startsWith("FAIL")||e.message.startsWith("EMPTY");
                  const isMe   = e.player === myKey;

                  const getNextQuery = () => {
                    if(!isMe) return null;
                    if(e.action==="SCHEMA")
                      return {action:"HASCOLUMN",table:e.table,column:null,row:null,value:null};
                    if(e.action==="HASCOLUMN"&&e.message==="YES")
                      return {action:"PEEK",table:e.table,column:e.column,row:null,value:null};
                    if(e.action==="PEEK")
                      return {action:"PROBE",table:e.table,column:null,row:null,value:null};
                    if(e.action==="PROBE"&&e.message==="DATA")
                      return {action:"SELECT",table:e.table,column:null,row:e.row,value:null};
                    if(e.action==="SELECT"&&e.message.startsWith("YES"))
                      return {action:"EXTRACT",table:e.table,column:e.column,row:e.row,value:e.value};
                    return null;
                  };
                  const nextQ = getNextQuery();

                  return (
                    <div key={i}
                      onClick={nextQ ? () => { setQuery(nextQ); setTurnNotify(false); } : undefined}
                      style={{padding:"8px 0",borderBottom:`1px solid ${P.cardBg}`,
                        fontFamily:"monospace",cursor:nextQ?"pointer":"default"}}>
                      <div style={{fontSize:12,lineHeight:"18px",color:isGood?P.engine:isBad?P.error:P.fgDim}}>
                        <span style={{color:isMe?P.fgBright:P.fgMuted,fontWeight:"bold",
                          fontSize:13,marginRight:6}}>P{e.player}</span>
                        {e.action} {ctx}
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",
                        alignItems:"center",lineHeight:"18px"}}>
                        <span style={{fontSize:12,color:isGood?P.fg:isBad?P.error:P.fgDim}}>
                          → {e.message}
                        </span>
                        {nextQ && (
                          <span style={{fontSize:9,color:P.fgMuted}}>↗</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button onClick={endTurn} style={{background:P.screenBg,
              border:`1px solid ${P.border}`,color:P.engine,padding:"7px 10px",
              fontSize:10,fontFamily:"monospace",letterSpacing:1,
              cursor:"pointer",borderRadius:3}}>
              END TURN →
            </button>
          </div>
        </div>

        {/* QUERY BUILDER */}
        <QueryBuilder
          query={query}
          setQuery={setQuery}
          oppNames={oppNames}
          oppDb={opponent.db}
          intel={player.intel}
          ap={player.ap}
          P={P}
          isMyTurn={netMode === "SOLO" || myRole.current === game.activePlayer}
          onSubmit={Object.assign(submitQuery, {apLog})}
        />

      </div>
    </div>
  );
}

// ── STYLES ───────────────────────────────────────────────────────────────────
const css = {
  wrapper:     {minHeight:"100vh",display:"flex",
                alignItems:"center",justifyContent:"center",padding:20},
  screen:      {display:"grid",gridTemplateRows:"44px 1fr 210px",
                width:1200,height:840,fontFamily:"monospace",fontSize:12,
                borderRadius:8,overflow:"hidden",position:"relative",flexShrink:0},
  topbar:      {display:"flex",alignItems:"center",justifyContent:"space-between",
                padding:"0 16px"},
  panelHeader: {fontSize:9,letterSpacing:2,
                padding:"8px 14px 5px",
                fontFamily:"monospace"},
  tableGrid:   {display:"grid",gridTemplateColumns:"repeat(4,1fr)",
                gap:12,padding:12,overflowY:"auto",alignItems:"start"},
  tableCard:   {borderRadius:4,padding:12},
  tableName:   {fontSize:10,letterSpacing:1,
                marginBottom:2,fontFamily:"monospace"},
  tableDims:   {fontSize:9,marginBottom:4,fontFamily:"monospace"},
  qb:          {display:"flex",flexDirection:"column",maxHeight:210,flexShrink:0},
};
