
function setBottomNavActive(btn){
  document.querySelectorAll('.bottom-nav-btn').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
}

function showOnlyScreen(id){
  document.querySelectorAll('.screen-page').forEach(p=>p.classList.remove('active'));
  const page = document.getElementById(id) || document.getElementById('homeTab');
  if(page) page.classList.add('active');
  window.scrollTo({top:0, behavior:'auto'});
}

function goTab(id, btn){
  try{
    showOnlyScreen(id);
    setBottomNavActive(btn);
  }catch(err){
    console.error('goTab error', err);
  }
}

function goScreen(id){
  try{
    showOnlyScreen(id);
  }catch(err){
    console.error('goScreen error', err);
  }
}
window.goTab = goTab;
window.goScreen = goScreen;


function bindGlobalNavActions(){ /* 4.0 PRO uses inline navigation */ }



function formatBytes(n){
  n = Number(n||0);
  if(n < 1024) return `${n} B`;
  if(n < 1024*1024) return `${(n/1024).toFixed(1)} KB`;
  return `${(n/1024/1024).toFixed(2)} MB`;
}

function renderSelectedFiles(){
  const box = $('selectedFileList');
  if(!box) return;
  const files = currentFiles || [];
  if(!files.length){
    box.className = 'selected-file-list empty';
    box.innerHTML = 'Chưa có file nào.';
    return;
  }
  box.className = 'selected-file-list';
  box.innerHTML = files.map((entry, idx)=>{
    const kind = String(entry.type||'').includes('pdf') ? 'PDF' : 'IMG';
    const icon = kind === 'PDF' ? '📄' : '🖼️';
    return `<div class="file-row">
      <div class="file-row-left">
        <div class="file-kind">${icon}</div>
        <div>
          <div class="file-name">${escapeHtml(entry.name||`file_${idx+1}`)}</div>
          <div class="file-meta">${kind} • ${formatBytes(entry.file?.size || 0)}</div>
        </div>
      </div>
      <button class="file-remove" data-remove-file="${idx}" type="button">X</button>
    </div>`;
  }).join('');
  box.querySelectorAll('[data-remove-file]').forEach(btn=>{
    btn.onclick=()=>{
      const idx = Number(btn.dataset.removeFile);
      if(Number.isNaN(idx)) return;
      currentFiles.splice(idx,1);
      renderSelectedFiles();
    };
  });
}


function goToTab(tabId){ goScreen(tabId); }


import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';

const STORAGE_KEY='ocr_asn_goodmark_final_state';
const DEFAULT_SINGLE=[
  {item:'551727001',rev:'01',packing:280,note:'Default'},
  {item:'524451003',rev:'01',packing:270,note:'Default'},
  {item:'317015001',rev:'01',packing:253,note:'Default'}
];
const DEFAULT_PAIR=[
  {itemA:'545861001',revA:'03',itemB:'545862001',revB:'02',packing:24,note:'XC2 pair'},
  {itemA:'545862001',revA:'02',itemB:'545863001',revB:'01',packing:24,note:'XC2 pair'}
];

const $=id=>document.getElementById(id);
const state=loadState();
let currentFiles=[];
let currentParsed={asnNo:'',rawLines:[],results:[],meta:{},warnings:[]};
let currentPageParses=[];

function loadState(){
  const raw=localStorage.getItem(STORAGE_KEY);
  const s = raw ? JSON.parse(raw) : {singlePacking:[...DEFAULT_SINGLE],pairPacking:[...DEFAULT_PAIR],history:[]};
  return normalizePackingState(s);
}
function saveState(){ normalizePackingState(state); localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function normalizePackingState(s){
  s.singlePacking = (s.singlePacking||[]).map(p=>({
    item: normalizeItem(p.item),
    rev: normalizeRev(p.rev),
    packing: Number(p.packing||0),
    note: p.note||''
  })).filter(p=>/^[35]\d{8}$/.test(p.item) && p.rev && p.packing>0);
  const dedupSingle = new Map();
  s.singlePacking.forEach(p=>dedupSingle.set(`${p.item}|${p.rev}`, p));
  s.singlePacking = Array.from(dedupSingle.values());

  s.pairPacking = (s.pairPacking||[]).map(p=>({
    itemA: normalizeItem(p.itemA),
    revA: normalizeRev(p.revA),
    itemB: normalizeItem(p.itemB),
    revB: normalizeRev(p.revB),
    packing: Number(p.packing||0),
    note: p.note||''
  })).filter(p=>p.itemA && p.revA && p.itemB && p.revB && p.packing>0);
  const dedupPair = new Map();
  s.pairPacking.forEach(p=>dedupPair.set(`${p.itemA}|${p.revA}|${p.itemB}|${p.revB}`, p));
  s.pairPacking = Array.from(dedupPair.values());

  s.history = s.history || [];
  s.historyBatches = s.historyBatches || [];
  return s;
}

function normalizeItem(v){
  let x=String(v||'').toUpperCase().replace(/[^0-9A-Z]/g,'');
  x=x.replace(/O/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
  return x;
}
function normalizeRev(v){
  let s=String(v||'').toUpperCase().trim();
  s=s.replace(/\bOR\b/g,'01').replace(/\bO1\b/g,'01').replace(/\bOL\b/g,'01');
  const d=s.replace(/\D/g,'');
  return d ? d.padStart(2,'0').slice(-2) : '';
}

function normalizeQtyToken(tok){
  tok = String(tok || '').toUpperCase().trim();
  tok = tok.replace(/%/g,'6').replace(/B/g,'8').replace(/O/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5');
  tok = tok.replace(/[^0-9]/g,'');
  return tok;
}

function compactLineNo(raw){
  raw = String(raw || '').toUpperCase().replace(/[|]/g,' ').replace(/[–—_]/g,'-').replace(/\s+/g,' ').trim();
  raw = raw.replace(/C([12])\s*-?\s*(\d{2,4}D?)/g, 'C$1-$2');
  raw = raw.replace(/\bGP\s+JOB\b/g,'GP JOB').replace(/\bD2\s+JOB\b/g,'D2 JOB');
  return raw;
}

function linePriorityScore(lineNo){
  lineNo = String(lineNo || '').trim().toUpperCase();
  if(/^C[12]-\d{2,4}D$/.test(lineNo)) return 5;
  if(/^C[12]-\d{2,4}$/.test(lineNo)) return 4;
  if(/^(GP JOB|D2 JOB)$/.test(lineNo)) return 3;
  return lineNo ? 1 : 0;
}

function bestLineNo(a,b){
  return linePriorityScore(b) > linePriorityScore(a) ? b : a;
}

function extractLineNoFromText(text){
  let t = compactLineNo(text);
  const patterns = [
    /\bC1-\d{3,4}D\b/i,
    /\bC1-\d{3,4}\b/i,
    /\bC2-\d{2,4}D\b/i,
    /\bC2-\d{2,4}\b/i,
    /\bGP JOB\b/i,
    /\bD2 JOB\b/i
  ];
  for(const p of patterns){
    const m = t.match(p);
    if(m) return normalizeLineNo(m[0]);
  }
  const tokens = t.split(' ').filter(Boolean);
  for(let i=0;i<tokens.length-1;i++){
    const a = tokens[i], b = tokens[i+1];
    if(/^C[12]-?$/.test(a) && /^\d{2,4}D?$/.test(b)) return normalizeLineNo(`${a}-${b}`);
    if(/^(GP|D2)$/.test(a) && /^JOB$/.test(b)) return normalizeLineNo(`${a} JOB`);
  }
  return '';
}

function isPlausibleQty(q){
  q = Number(q || 0);
  return q > 0 && q < 100000;
}

function parseQtyNearPC(norm){
  const matches = [...norm.matchAll(/([0-9OILSB%]{1,5})\s+PC\b/gi)];
  if(!matches.length) return 0;
  const candidates = matches.map(m => Number(normalizeQtyToken(m[1]))).filter(isPlausibleQty);
  if(!candidates.length) return 0;
  return candidates[candidates.length - 1];
}

function calcAsnTotals(rows){
  let fullCartons = 0;
  let looseQty = 0;
  let looseCartons = 0;

  const pairGroups = new Map();

  (rows || []).forEach(r=>{
    const carton = Number(r.carton || 0);
    const pcs = Number(r.pcs || 0);
    fullCartons += carton;
    looseQty += pcs;

    if(String(r.type || '') === 'Pair'){
      const pair = findPairRule(r.item, r.rev);
      const key = pair
        ? [normalizeItem(pair.itemA), normalizeRev(pair.revA), normalizeItem(pair.itemB), normalizeRev(pair.revB), Number(pair.packing||0)].join('|')
        : `PAIR|${normalizeItem(r.item)}|${normalizeRev(r.rev)}|${Number(r.packing||0)}`;
      const prev = pairGroups.get(key) || {pcs:0, packing:Number(pair?.packing || r.packing || 0)};
      prev.pcs += pcs;
      prev.packing = Number(prev.packing || r.packing || 0);
      pairGroups.set(key, prev);
    } else {
      if(pcs > 0) looseCartons += 1;
    }
  });

  pairGroups.forEach(g=>{
    const packing = Number(g.packing || 0);
    if(g.pcs > 0){
      looseCartons += packing ? Math.ceil(g.pcs / packing) : 1;
    }
  });

  return {
    fullCartons,
    looseQty,
    looseCartons,
    cartons: fullCartons + looseCartons
  };
}

function applyPackingAndCartons(row, asnRows){
  row.item = normalizeItem(row.item);
  row.rev = normalizeRev(row.rev);
  row.lineNo = normalizeLineNo(row.lineNo || '');

  const pair = findPairRule(row.item, row.rev);
  if(pair){
    const hasMate = asnRows.find(x=>x!==row && (
      (normalizeItem(x.item)===normalizeItem(pair.itemA)&&normalizeRev(x.rev)===normalizeRev(pair.revA)) ||
      (normalizeItem(x.item)===normalizeItem(pair.itemB)&&normalizeRev(x.rev)===normalizeRev(pair.revB))
    ));
    if(hasMate){
      row.type='Pair';
      row.packing = Number(pair.packing || 0);
      row.carton = row.packing ? Math.floor(Number(row.qty||0) / row.packing) : 0;
      row.pcs = row.packing ? Number(row.qty||0) % row.packing : 0;
      row.totalCarton = row.carton;
      row.remark='Pair';
      return row;
    }
  }

  const single = lookupSinglePacking(row.item, row.rev);
  if((!row.packing || Number(row.packing)===0) && single) row.packing = Number(single.packing || 0);
  row.type='Single';
  row.carton = row.packing ? Math.floor(Number(row.qty||0) / row.packing) : 0;
  row.pcs = row.packing ? Number(row.qty||0) % row.packing : 0;
  row.totalCarton = row.carton + (row.pcs > 0 ? 1 : 0);
  row.remark = row.packing ? '' : 'Thiếu packing';
  return row;
}

function normalizeLineNo(v){
  let s=String(v||'').toUpperCase().replace(/[\s_–—]+/g,'-').replace(/--+/g,'-').trim();
  s=s.replace(/\bGP-?JOB\b/g,'GP JOB').replace(/\bD2-?JOB\b/g,'D2 JOB');
  return s.replace(/[^A-Z0-9 -]/g,'');
}

function calcOrderTotalCartons(rows){
  rows = rows || [];
  const full = rows.reduce((a,r)=>a + Number(r.carton || 0), 0);
  const loose = rows.some(r => Number(r.pcs || 0) > 0) ? 1 : 0;
  return full + loose;
}
function inferMime(name){ return name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/*'; }


function normalizeQtyToken(tok){
  tok = String(tok || '').toUpperCase().trim();
  tok = tok.replace(/%/g,'6').replace(/B/g,'8').replace(/O/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5');
  tok = tok.replace(/[^0-9]/g,'');
  return tok;
}

function looksLikeLineFragment(tok){
  tok = String(tok || '').toUpperCase();
  return /^C[12]$/.test(tok) || /^\d{2,4}D?$/.test(tok) || /^GP$/.test(tok) || /^D2$/.test(tok) || /^JOB$/.test(tok);
}

function extractLineNoFromText(text){
  let t = String(text || '').toUpperCase().replace(/[|]/g,' ');
  t = t.replace(/[–—_]/g,'-');
  t = t.replace(/\s+/g,' ').trim();

  const patterns = [
    /\bC1\s*-?\s*\d{3,4}D\b/i,
    /\bC1\s*-?\s*\d{3,4}\b/i,
    /\bC2\s*-?\s*\d{2,4}D\b/i,
    /\bC2\s*-?\s*\d{2,4}\b/i,
    /\bGP\s*-?\s*JOB\b/i,
    /\bD2\s*-?\s*JOB\b/i
  ];
  for(const p of patterns){
    const m = t.match(p);
    if(m) return normalizeLineNo(m[0]);
  }

  // fallback for OCR split lines: C2- / 029D or C2 029D
  const tokens = t.split(' ').filter(Boolean);
  for(let i=0;i<tokens.length-1;i++){
    const a = tokens[i], b = tokens[i+1];
    if(/^C[12]-?$/.test(a) && /^\d{2,4}D?$/.test(b)) return normalizeLineNo(`${a}-${b}`);
    if(/^(GP|D2)$/.test(a) && /^JOB$/.test(b)) return normalizeLineNo(`${a} JOB`);
  }
  return '';
}

function isPlausibleQty(q){
  q = Number(q || 0);
  return q > 0 && q < 100000;
}

function extractRowCandidatesFromText(text){
  const lines = String(text || '').replace(/\r/g,'').split('\n').map(s=>s.trim()).filter(Boolean);
  const rows = [];
  const seen = new Set();

  for(let idx=0; idx<lines.length; idx++){
    const rawLine = lines[idx];
    const nextLine = lines[idx+1] || '';
    const mergedLine = `${rawLine} ${looksLikeLineFragment(nextLine) ? nextLine : ''}`.trim();

    let norm = fixOcrCommonErrors(mergedLine).toUpperCase().replace(/[|]/g,' ');
    norm = norm.replace(/[–—_]/g,'-').replace(/\s+/g,' ').trim();

    const lineNo = extractLineNoFromText(`${rawLine} ${nextLine}`);
    const qtyNearPC = parseQtyNearPC(norm);

    let matched = false;

    // Primary regex around ITEM REV QTY PC
    const primary = [...norm.matchAll(/(?:^|\s)([35][0-9OBSIL%]{8})\s+([0-9OILSB%]{2})\s+([0-9OILSB%]{1,5})\s+PC\b/gi)];
    for(const m of primary){
      const item = normalizeItem(m[1]);
      const rev = normalizeRev(m[2]);
      let qty = Number(normalizeQtyToken(m[3]));
      if(qtyNearPC && Math.abs(qtyNearPC - qty) <= 2) qty = qtyNearPC;
      if(itemPatternOk(item, rev) && isPlausibleQty(qty)){
        const key = `${idx}|${item}|${rev}|${qty}`;
        if(!seen.has(key)){
          rows.push({itemNo:item, rev, quantity:qty, lineNo});
          seen.add(key);
        }
        matched = true;
      }
    }
    if(matched) continue;

    // Fallback token scan: item + rev + nearest qty before PC
    const tokens = norm.split(' ').filter(Boolean);
    const pcIndex = tokens.findIndex(t => t === 'PC');
    for(let i=0; i<tokens.length-1; i++){
      const item = normalizeItem(tokens[i]);
      const rev = normalizeRev(tokens[i+1]);
      if(!itemPatternOk(item, rev)) continue;

      let qty = 0;
      if(pcIndex > i+1){
        for(let j=Math.max(i+2, pcIndex-3); j<pcIndex; j++){
          const candidate = Number(normalizeQtyToken(tokens[j]));
          if(isPlausibleQty(candidate)) qty = candidate;
        }
      }
      if(!qty && qtyNearPC) qty = qtyNearPC;

      if(isPlausibleQty(qty)){
        const key = `${idx}|${item}|${rev}|${qty}`;
        if(!seen.has(key)){
          rows.push({itemNo:item, rev, quantity:qty, lineNo});
          seen.add(key);
        }
        break;
      }
    }
  }
  return rows;
}

function fixOcrCommonErrors(text){
  text = String(text || '');
  text = text.replace(/[–—]/g, '-');
  text = text.replace(/%/g, '6');
  text = text.replace(/\bOO\b/g, '00');
  text = text.replace(/\bOR\b/g, '01');
  text = text.replace(/\bO1\b/g, '01');
  text = text.replace(/\bOL\b/g, '01');
  text = text.replace(/(?<=\d)B(?=\d)/g, '8');
  text = text.replace(/(?<=\d)S(?=\d)/g, '5');
  text = text.replace(/\bO(?=\d)/g, '0');
  text = text.replace(/(?<=\d)O\b/g, '0');
  return text;
}

function parseSchedule(line){
  const eta=line.match(/ETA[:\s]+(\d{4}[-/.]\d{2}[-/.]\d{2})\s+([0-2]?\d:\d{2})/i);
  if(eta) return {date:eta[1].replace(/[/.]/g,'-'), times:[eta[2]]};
  return {date:'',times:[]};
}
function itemPatternOk(item, rev){ return /^[35]\d{8}$/.test(item) && /^\d{2}$/.test(rev); }

function setPackingTab(mode){
  const single=mode==='single';
  $('singlePanel').classList.toggle('hidden', !single);
  $('pairPanel').classList.toggle('hidden', single);
  $('showSingleBtn').classList.toggle('ghost', !single);
  $('showPairBtn').classList.toggle('ghost', single);
}

function handleFiles(e){
  const files=Array.from(e.target.files||[]);
  if(currentFiles.length+files.length>50) return alert('Tối đa 50 file mỗi lần scan.');
  files.forEach(file=>currentFiles.push({id:crypto.randomUUID(),name:file.name,type:file.type||inferMime(file.name),file}));
  renderScanPreview();
  e.target.value='';
}
function renderScanPreview(){
  const box=$('scanPreview');
  box.innerHTML='';
  currentFiles.forEach(entry=>{
    const div=document.createElement('div');
    div.className='preview-item';
    if(entry.type.startsWith('image/')){
      const img=document.createElement('img');
      img.src=URL.createObjectURL(entry.file);
      div.appendChild(img);
    }else{
      const ph=document.createElement('div');
      ph.style.cssText='height:120px;display:grid;place-items:center;background:#e5e7eb;border-radius:8px';
      ph.textContent='PDF';
      div.appendChild(ph);
    }
    const n=document.createElement('div');
    n.className='name';
    n.textContent=entry.name;
    const del=document.createElement('button');
    del.className='small danger';
    del.textContent='Xóa';
    del.onclick=()=>{ currentFiles=currentFiles.filter(f=>f.id!==entry.id); renderScanPreview(); };
    div.append(n,del);
    box.appendChild(div);
  });
}
function clearScanState(){
  currentFiles=[]; currentPageParses=[];
  currentParsed={asnNo:'',rawLines:[],results:[],meta:{},warnings:[]};
  $('scanPreview').innerHTML=''; $('qrText').value=''; $('ocrText').value='';
  renderResults();
}
function loadSampleText(){
  $('ocrText').value=`ASN No: CR0372179
ETA: 2026-03-16 06:00
1 63525313-70 545861001 03 366 PC SO: 0062386 C2-001D
2 63528646-55 545861001 03 6 PC SO: 0062386 C2-001D
3 63525313-71 545862001 02 366 PC SO: 0062386 C2-001D
4 63528646-56 545862001 02 6 PC SO: 0062386 C2-001D
5 63525313-72 545863001 01 360 PC SO: 0062386 C2-001D
6 63528646-57 545863001 01 12 PC SO: 0062386 C2-001D`;
  $('qrText').value='CR0372179';
}

async function scanQrFromImages(){
  const imageFiles=currentFiles.filter(f=>f.type.startsWith('image/'));
  if(!imageFiles.length) return alert('Chưa có ảnh để quét QR.');
  let found=[];
  if('BarcodeDetector' in window){
    try{
      const detector=new BarcodeDetector({formats:['qr_code']});
      for(const entry of imageFiles){
        const bmp=await createImageBitmap(entry.file);
        const codes=await detector.detect(bmp);
        codes.forEach(c=>c.rawValue&&found.push(c.rawValue));
      }
    }catch(e){ console.error(e); }
  }
  if(!found.length){
    found=[...new Set((($('ocrText').value||'').match(/\b((CR|CH)\d{7,})\b/gi)||[]).map(s=>s.toUpperCase()))];
  }
  $('qrText').value=found.length?found.join(', '):'Không phát hiện QR trực tiếp.';
}

async function renderPdfToImages(file){
  const arrayBuffer=await file.arrayBuffer();
  const pdf=await pdfjsLib.getDocument({data:arrayBuffer}).promise;
  const blobs=[];
  for(let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i);
    const viewport=page.getViewport({scale:2});
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    canvas.width=viewport.width;
    canvas.height=viewport.height;
    await page.render({canvasContext:ctx,viewport}).promise;
    const blob=await new Promise(res=>canvas.toBlob(res,'image/png'));
    blobs.push({blob,pageNo:i});
  }
  return blobs;
}

function parseASNPageText(text, fallbackAsn=''){
  text = fixOcrCommonErrors(text);
  const cleaned = String(text || '').replace(/\r/g,'');
  const warnings = [];
  const rawLines = [];
  let currentASN = fallbackAsn || '';
  let currentDate = '';
  let currentTimes = [];
  let groupCode = '';

  cleaned.split('\n').map(s=>s.trim()).filter(Boolean).forEach(line=>{
    const asn = line.match(/\b((CR|CH)\d{7,})\b/i);
    if(asn) currentASN = asn[1].toUpperCase();

    const grp = line.toUpperCase().match(/\b(XC\d-TC\d)\b/);
    if(grp) groupCode = grp[1];

    const sch = parseSchedule(line);
    if(sch.date){ currentDate = sch.date; currentTimes = sch.times; }
  });

  const candidates = extractRowCandidatesFromText(cleaned);

  candidates.forEach(r=>{
    if(!currentASN) return;
    rawLines.push({
      asnNo: currentASN,
      itemNo: r.itemNo,
      rev: r.rev,
      quantity: r.quantity,
      lineNo: r.lineNo || '',
      groupCode,
      scheduleDate: currentDate,
      scheduleTimes: [...currentTimes]
    });
  });

  if(!rawLines.length){
    warnings.push('Không đọc được dòng item hợp lệ.');
  }

  return {asnNo:currentASN, groupCode, rawLines, warnings};
}

async function runOcrOnFiles(){
  if(!currentFiles.length) return alert('Chưa chọn file.');
  $('ocrText').value='Đang OCR...';
  currentPageParses=[];
  let combined='';

  for(const entry of currentFiles){
    const fallbackAsn=(entry.name.match(/((CR|CH)\d{7,})/i)||[])[1]?.toUpperCase() || '';
    if(entry.type.startsWith('image/')){
      const result=await Tesseract.recognize(entry.file,'eng',{
        tessedit_pageseg_mode: '11',
        preserve_interword_spaces: '1'
      });
      const text=fixOcrCommonErrors(result.data.text||'');
      combined += `\n===== ${entry.name} =====\n` + text + '\n';
      const parsed=parseASNPageText(text, fallbackAsn);
      currentPageParses.push({source:entry.name, asnNo:parsed.asnNo||fallbackAsn, rawLines:(parsed.rawLines||[]).map(r=>({...r, sourceName: entry.name}))});
    }else if(entry.type.includes('pdf')){
      const pages=await renderPdfToImages(entry.file);
      for(const page of pages){
        const result=await Tesseract.recognize(page.blob,'eng',{
          tessedit_pageseg_mode: '11',
          preserve_interword_spaces: '1'
        });
        const text=fixOcrCommonErrors(result.data.text||'');
        combined += `\n===== ${entry.name}#${page.pageNo} =====\n` + text + '\n';
        const parsed=parseASNPageText(text, fallbackAsn);
        currentPageParses.push({source:`${entry.name}#${page.pageNo}`, asnNo:parsed.asnNo||fallbackAsn, rawLines:(parsed.rawLines||[]).map(r=>({...r, sourceName: entry.name}))});
      }
    }
  }
  $('ocrText').value=combined.trim();

  // auto build parsed result from page parses
  const rawLines=currentPageParses.flatMap(p=>p.rawLines);
  const uniqueAsns=[...new Set(currentPageParses.map(p=>p.asnNo).filter(Boolean))];
  const warnings=[];
  if(uniqueAsns.length !== currentFiles.length){
    warnings.push(`Đã quét ${currentFiles.length} file nhưng chỉ nhận ${uniqueAsns.length} ASN. Kiểm tra lại trang thiếu.`);
  }
  currentParsed={asnNo:uniqueAsns[0]||'', rawLines, warnings, meta:{pages:currentFiles.length||0}};
  currentParsed.results=processParsed(currentParsed);
  const noLine = currentParsed.results.filter(r=>!String(r.lineNo||'').trim()).length;
  if(noLine){
    currentParsed.warnings = currentParsed.warnings || [];
    currentParsed.warnings.push(`Có ${noLine} dòng chưa đọc được Line No.`);
  }
  renderResults();
}

function parseCurrentText(){
  // Prefer per-file/page OCR results if available
  if(currentPageParses.length){
    const rawLines=currentPageParses.flatMap(p=>p.rawLines);
    const uniqueAsns=[...new Set(currentPageParses.map(p=>p.asnNo).filter(Boolean))];
    const warnings=[];
    if(uniqueAsns.length !== currentFiles.length){
      warnings.push(`Đã quét ${currentFiles.length} file nhưng chỉ nhận ${uniqueAsns.length} ASN. Kiểm tra lại trang thiếu.`);
    }
    currentParsed={asnNo:uniqueAsns[0]||'', rawLines, warnings, meta:{pages:currentFiles.length||0}};
  }else{
    currentParsed=parseASNPageText($('ocrText').value,'');
    currentParsed.meta={pages:currentFiles.length||1};
  }
  currentParsed.results=processParsed(currentParsed);
  const noLine = currentParsed.results.filter(r=>!String(r.lineNo||'').trim()).length;
  if(noLine){
    currentParsed.warnings = currentParsed.warnings || [];
    currentParsed.warnings.push(`Có ${noLine} dòng chưa đọc được Line No.`);
  }
  renderResults();
}

function lookupSinglePacking(item,rev){
  const ni=normalizeItem(item), nr=normalizeRev(rev);
  const exact = state.singlePacking.find(p=>normalizeItem(p.item)===ni && normalizeRev(p.rev)===nr);
  if(exact) return exact;
  const matches = state.singlePacking.filter(p=>normalizeItem(p.item)===ni);
  return matches.length===1 ? matches[0] : null;
}
function findPairRule(item,rev){
  const ni=normalizeItem(item), nr=normalizeRev(rev);
  return state.pairPacking.find(p=>
    (normalizeItem(p.itemA)===ni && normalizeRev(p.revA)===nr) ||
    (normalizeItem(p.itemB)===ni && normalizeRev(p.revB)===nr)
  );
}

function processParsed(parsed){
  const grouped = new Map();

  (parsed.rawLines || []).forEach(r=>{
    const key = `${r.asnNo}|${normalizeItem(r.itemNo)}|${normalizeRev(r.rev)}`;
    const prev = grouped.get(key);
    grouped.set(key, {
      type: 'Single',
      asnNo: r.asnNo,
      item: normalizeItem(r.itemNo),
      rev: normalizeRev(r.rev),
      qty: (prev?.qty || 0) + Number(r.quantity || 0),
      packing: prev?.packing || 0,
      carton: 0,
      pcs: 0,
      totalCarton: 0,
      lineNo: bestLineNo(prev?.lineNo || '', normalizeLineNo(r.lineNo || '')),
      remark: '',
      groupCode: r.groupCode || prev?.groupCode || 'UNKNOWN',
      scheduleDate: r.scheduleDate || prev?.scheduleDate || '',
      scheduleTimes: [...new Set([...(prev?.scheduleTimes || []), ...(r.scheduleTimes || [])])],
      sourceNames: [...new Set([...(prev?.sourceNames || []), ...(r.sourceName ? [r.sourceName] : [])])]
    });
  });

  const rows = Array.from(grouped.values());
  const byAsn = {};
  rows.forEach(r => { (byAsn[r.asnNo] ??= []).push(r); });

  Object.values(byAsn).forEach(asnRows=>{
    asnRows.forEach(r=>applyPackingAndCartons(r, asnRows));
  });

  return rows;
}

function renderResults(){
  const tb=document.querySelector('#resultTable tbody');
  tb.innerHTML='';
  $('warningBox').classList.toggle('hidden', !(currentParsed.warnings||[]).length);
  $('warningBox').innerHTML=(currentParsed.warnings||[]).map(w=>`• ${w}`).join('<br>');
  currentParsed.results.forEach((r,i)=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${i+1}</td>
<td><select class="cell-select" data-index="${i}" data-field="type"><option value="Single" ${r.type==='Single'?'selected':''}>Single</option><option value="Pair" ${r.type==='Pair'?'selected':''}>Pair</option></select></td>
<td><input class="cell-input mono" data-index="${i}" data-field="asnNo" value="${escapeHtml(r.asnNo)}"></td>
<td><input class="cell-input mono" data-index="${i}" data-field="item" value="${escapeHtml(r.item)}"></td>
<td><input class="cell-input mono" data-index="${i}" data-field="rev" value="${escapeHtml(r.rev)}"></td>
<td><input class="cell-input mono" data-index="${i}" data-field="qty" type="number" value="${r.qty}"></td>
<td><input class="cell-input mono" data-index="${i}" data-field="packing" type="number" value="${r.packing||0}"></td>
<td><span class="mono">${r.carton}</span></td>
<td><span class="mono">${r.pcs}</span></td>
<td><input class="cell-input mono" data-index="${i}" data-field="lineNo" value="${escapeHtml(r.lineNo||'')}"></td>
<td><input class="cell-input" data-index="${i}" data-field="remark" value="${escapeHtml(r.remark||'')}"></td>
<td><button class="small danger" data-del="${i}">Xóa</button></td>`;
    tb.appendChild(tr);
  });
  tb.querySelectorAll('[data-field]').forEach(inp=>{
    inp.addEventListener('change', syncRowsFromDOM);
    inp.addEventListener('blur', syncRowsFromDOM);
  });
  tb.querySelectorAll('[data-del]').forEach(btn=>btn.onclick=()=>{ currentParsed.results.splice(Number(btn.dataset.del),1); renderResults(); });
  updateResultMeta();
}

function syncRowsFromDOM(){
  document.querySelectorAll('#resultTable tbody [data-field]').forEach(inp=>{
    const idx=Number(inp.dataset.index), f=inp.dataset.field;
    let v=inp.type==='number'?Number(inp.value||0):inp.value;
    if(f==='item') v=normalizeItem(v);
    if(f==='rev') v=normalizeRev(v);
    if(f==='lineNo') v=normalizeLineNo(v);
    currentParsed.results[idx][f]=v;
  });
  recalcRows();
  updateResultMeta();
}
function recalcRows(){
  const byAsn = {};
  currentParsed.results.forEach(r=>{
    r.item = normalizeItem(r.item);
    r.rev = normalizeRev(r.rev);
    r.lineNo = normalizeLineNo(r.lineNo || '');
    (byAsn[r.asnNo] ??= []).push(r);
  });
  Object.values(byAsn).forEach(asnRows=>{
    asnRows.forEach(r=>applyPackingAndCartons(r, asnRows));
  });
}
function updateResultMeta(){
  const totals = calcAsnTotals(currentParsed.results || []);
  const miss = currentParsed.results.filter(r=>!Number(r.packing||0)).length;
  const asns = [...new Set(currentParsed.results.map(r=>r.asnNo).filter(Boolean))];
  $('resultMeta').textContent = `ASN: ${asns.join(', ')} | Số ASN: ${asns.length} | Pages: ${currentParsed.meta?.pages||0} | Dòng kết quả: ${currentParsed.results.length} | Total Cartons: ${totals.cartons} | Loose PCS Qty: ${totals.looseQty} | Loose Cartons: ${totals.looseCartons}${miss ? ' | Chưa có packing: ' + miss : ''}`;
}

function upsertSingle(item){
  const idx=state.singlePacking.findIndex(p=>normalizeItem(p.item)===normalizeItem(item.item)&&normalizeRev(p.rev)===normalizeRev(item.rev));
  if(idx>=0) state.singlePacking[idx]=item; else state.singlePacking.push(item);
  saveState(); renderPacking();
}
function upsertPair(item){
  const idx=state.pairPacking.findIndex(p=>normalizeItem(p.itemA)===normalizeItem(item.itemA)&&normalizeRev(p.revA)===normalizeRev(item.revA)&&normalizeItem(p.itemB)===normalizeItem(item.itemB)&&normalizeRev(p.revB)===normalizeRev(item.revB));
  if(idx>=0) state.pairPacking[idx]=item; else state.pairPacking.push(item);
  saveState(); renderPacking();
}
function renderPacking(){
  normalizePackingState(state);
  const singleQ = ($('singlePackingSearch')?.value || '').trim().toUpperCase();
  const pairQ = ($('pairPackingSearch')?.value || '').trim().toUpperCase();

  const sb=document.querySelector('#singleTable tbody'); sb.innerHTML='';
  state.singlePacking
    .slice()
    .sort((a,b)=>normalizeItem(a.item).localeCompare(normalizeItem(b.item)) || normalizeRev(a.rev).localeCompare(normalizeRev(b.rev)))
    .filter(p=>!singleQ || `${p.item} ${p.rev} ${p.note||''}`.toUpperCase().includes(singleQ))
    .forEach((p)=>{
      const key=`${normalizeItem(p.item)}|${normalizeRev(p.rev)}`;
      const tr=document.createElement('tr');
      tr.innerHTML=`<td><input class="cell-input mono pack-edit" data-kind="single" data-key="${key}" data-field="item" value="${p.item}"></td>
<td><input class="cell-input mono pack-edit" data-kind="single" data-key="${key}" data-field="rev" value="${p.rev}"></td>
<td><input class="cell-input mono pack-edit" data-kind="single" data-key="${key}" data-field="packing" type="number" value="${p.packing}"></td>
<td><input class="cell-input pack-edit" data-kind="single" data-key="${key}" data-field="note" value="${escapeHtml(p.note||'')}"></td>
<td><button class="small" data-save-single="${key}">Lưu</button> <button class="small danger" data-del-single="${key}">Xóa</button></td>`;
      sb.appendChild(tr);
    });
  sb.querySelectorAll('[data-save-single]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.saveSingle;
    const base=Array.from(sb.querySelectorAll(`.pack-edit[data-kind="single"][data-key="${key}"]`));
    const obj={};
    base.forEach(inp=>obj[inp.dataset.field]=inp.value);
    const oldIdx=state.singlePacking.findIndex(p=>`${normalizeItem(p.item)}|${normalizeRev(p.rev)}`===key);
    if(oldIdx>=0) state.singlePacking.splice(oldIdx,1);
    upsertSingle({item:normalizeItem(obj.item),rev:normalizeRev(obj.rev),packing:Number(obj.packing||0),note:obj.note||''});
  });
  sb.querySelectorAll('[data-del-single]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.delSingle;
    const idx=state.singlePacking.findIndex(p=>`${normalizeItem(p.item)}|${normalizeRev(p.rev)}`===key);
    if(idx>=0){ state.singlePacking.splice(idx,1); saveState(); renderPacking(); }
  });

  const pb=document.querySelector('#pairTable tbody'); pb.innerHTML='';
  state.pairPacking
    .slice()
    .sort((a,b)=>`${a.itemA}|${a.itemB}`.localeCompare(`${b.itemA}|${b.itemB}`))
    .filter(p=>!pairQ || `${p.itemA} ${p.revA} ${p.itemB} ${p.revB} ${p.note||''}`.toUpperCase().includes(pairQ))
    .forEach((p)=>{
      const key=`${p.itemA}|${p.revA}|${p.itemB}|${p.revB}`;
      const tr=document.createElement('tr');
      tr.innerHTML=`<td><input class="cell-input mono pair-edit" data-key="${key}" data-field="itemA" value="${p.itemA}"></td>
<td><input class="cell-input mono pair-edit" data-key="${key}" data-field="revA" value="${p.revA}"></td>
<td><input class="cell-input mono pair-edit" data-key="${key}" data-field="itemB" value="${p.itemB}"></td>
<td><input class="cell-input mono pair-edit" data-key="${key}" data-field="revB" value="${p.revB}"></td>
<td><input class="cell-input mono pair-edit" data-key="${key}" data-field="packing" type="number" value="${p.packing}"></td>
<td><input class="cell-input pair-edit" data-key="${key}" data-field="note" value="${escapeHtml(p.note||'')}"></td>
<td><button class="small" data-save-pair="${key}">Lưu</button> <button class="small danger" data-del-pair="${key}">Xóa</button></td>`;
      pb.appendChild(tr);
    });
  pb.querySelectorAll('[data-save-pair]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.savePair;
    const base=Array.from(pb.querySelectorAll(`.pair-edit[data-key="${key}"]`));
    const obj={};
    base.forEach(inp=>obj[inp.dataset.field]=inp.value);
    const oldIdx=state.pairPacking.findIndex(p=>`${p.itemA}|${p.revA}|${p.itemB}|${p.revB}`===key);
    if(oldIdx>=0) state.pairPacking.splice(oldIdx,1);
    upsertPair({itemA:normalizeItem(obj.itemA),revA:normalizeRev(obj.revA),itemB:normalizeItem(obj.itemB),revB:normalizeRev(obj.revB),packing:Number(obj.packing||0),note:obj.note||''});
  });
  pb.querySelectorAll('[data-del-pair]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.delPair;
    const idx=state.pairPacking.findIndex(p=>`${p.itemA}|${p.revA}|${p.itemB}|${p.revB}`===key);
    if(idx>=0){ state.pairPacking.splice(idx,1); saveState(); renderPacking(); }
  });
}
async function importPackingExcel(e){
  const file=e.target.files?.[0];
  if(!file) return;
  const data=await file.arrayBuffer();
  const wb=XLSX.read(data,{type:'array'});
  const ws=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});
  if(!rows.length) return alert('File Excel trống.');
  const header=rows[0].map(x=>String(x).trim().toLowerCase());
  let itemIdx=header.findIndex(h=>h.includes('mã')||h.includes('ma')||h.includes('item'));
  let revIdx=header.findIndex(h=>h.includes('rev'));
  let packingIdx=header.findIndex(h=>h.includes('packing'));
  if(itemIdx<0) itemIdx=0;
  if(revIdx<0) revIdx=1;
  if(packingIdx<0) packingIdx=2;
  let added=0, updated=0;
  rows.slice(1).forEach(r=>{
    const item=normalizeItem(r[itemIdx]); const rev=normalizeRev(r[revIdx]); const packing=Number(r[packingIdx]||0);
    if(!/^[35]\d{8}$/.test(item)||!rev||!packing) return;
    const idx=state.singlePacking.findIndex(p=>normalizeItem(p.item)===item&&normalizeRev(p.rev)===rev);
    if(idx>=0){ state.singlePacking[idx]={...state.singlePacking[idx], item, rev, packing, note:'Imported Excel'}; updated++; }
    else { state.singlePacking.push({item, rev, packing, note:'Imported Excel'}); added++; }
  });
  saveState(); renderPacking(); e.target.value='';
  alert(`Đã import Packing Excel.\nThêm mới: ${added}\nCập nhật: ${updated}`);
}
function exportPackingExcel(){
  const wb=XLSX.utils.book_new();
  const ws1=XLSX.utils.aoa_to_sheet([['Mã Hàng','Rev','Packing','Note'], ...state.singlePacking.map(p=>[p.item,p.rev,p.packing,p.note||''])]);
  const ws2=XLSX.utils.aoa_to_sheet([['Item A','Rev A','Item B','Rev B','Packing','Note'], ...state.pairPacking.map(p=>[p.itemA,p.revA,p.itemB,p.revB,p.packing,p.note||''])]);
  XLSX.utils.book_append_sheet(wb,ws1,'SinglePacking');
  XLSX.utils.book_append_sheet(wb,ws2,'PairPacking');
  XLSX.writeFile(wb,'PACKING_MASTER_EXPORT.xlsx');
}

function groupResultsByASN(rows){
  const g={};
  rows.forEach(r=>{
    if(!g[r.asnNo]) g[r.asnNo]={rows:[],scheduleDate:r.scheduleDate||'',scheduleTimes:r.scheduleTimes||[],groupCode:r.groupCode||'UNKNOWN'};
    g[r.asnNo].rows.push({...r});
    g[r.asnNo].sourceNames=[...new Set([...(g[r.asnNo].sourceNames||[]), ...(r.sourceNames||[])])];
    g[r.asnNo].scheduleDate=g[r.asnNo].scheduleDate||r.scheduleDate||'';
    g[r.asnNo].scheduleTimes=[...new Set([...(g[r.asnNo].scheduleTimes||[]), ...(r.scheduleTimes||[])])];
    g[r.asnNo].groupCode=g[r.asnNo].groupCode||r.groupCode||'UNKNOWN';
  });
  return g;
}
async function fileToDataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}

async function saveCurrentASN(){
  if(!currentParsed.results.length) return alert('Chưa có dữ liệu để lưu.');
  const groups=groupResultsByASN(currentParsed.results);
  const now=new Date();
  const label=now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})+' '+now.toLocaleDateString();

  const entries=[];
  for(const [asnNo, group] of Object.entries(groups)){
    const totals = calcAsnTotals(group.rows);

    entries.push({
      id: crypto.randomUUID(),
      asnNo,
      pages: group.sourceNames?.length || 0,
      totals: {
        cartons: totals.cartons,
        pcs: totals.looseCartons,
        pcsQty: totals.looseQty
      },
      results: group.rows.map(r=>({
        type:r.type,
        asnNo:r.asnNo,
        item:r.item,
        rev:r.rev,
        qty:r.qty,
        packing:r.packing,
        carton:r.carton,
        pcs:r.pcs,
        totalCarton:r.totalCarton,
        lineNo:r.lineNo,
        remark:r.remark,
        groupCode:r.groupCode,
        scheduleDate:r.scheduleDate,
        scheduleTimes:r.scheduleTimes
      })),
      scheduleDate: group.scheduleDate,
      scheduleTimes: group.scheduleTimes,
      groupCode: group.groupCode || 'UNKNOWN'
    });
  }

  const batchTotals = entries.reduce((a,e)=>({
    cartons:a.cartons + Number(e.totals?.cartons||0),
    pcs:a.pcs + Number(e.totals?.pcs||0),
    pcsQty:a.pcsQty + Number(e.totals?.pcsQty||0)
  }), {cartons:0, pcs:0, pcsQty:0});

  state.historyBatches = state.historyBatches || [];
  state.historyBatches.unshift({
    id: crypto.randomUUID(),
    label,
    createdAt: now.toISOString(),
    pages: currentFiles.length || 0,
    totals: batchTotals,
    asnList: entries.map(e=>e.asnNo),
    entries
  });

  try{
    saveState();
    renderHistory();
    goToTab('historyTab');
    alert('Đã lưu batch ASN vào History.');
  }catch(err){
    console.error(err);
    alert('Lưu History thất bại.');
  }
}

function renderHistory(){
  const q=($('historySearch').value||'').trim().toLowerCase();
  const tb=document.querySelector('#historyTable tbody');
  tb.innerHTML='';
  const batches=(state.historyBatches||[]);
  batches
    .filter(b=>{
      if(!q) return true;
      return (b.label||'').toLowerCase().includes(q) || (b.asnList||[]).some(a=>a.toLowerCase().includes(q));
    })
    .forEach((b, idx)=>{
      const d=new Date(b.createdAt);
      const tr=document.createElement('tr');
      tr.innerHTML=`<td>${d.toLocaleDateString()}</td><td>${d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</td><td class="mono">${escapeHtml(b.label||'')}</td><td>${b.pages||0}</td><td>${b.totals?.cartons||0}</td><td>${b.totals?.pcs||0}</td><td><button class="small history-open-btn" data-batch="${b.id}" type="button">Mở</button> <button class="small danger history-del-btn" data-batch="${b.id}" type="button">Xóa</button></td>`;
      tb.appendChild(tr);
    });

  tb.querySelectorAll('.history-open-btn').forEach(btn=>{
    btn.onclick=()=>renderHistoryBatchDetail(btn.dataset.batch);
  });
  tb.querySelectorAll('.history-del-btn').forEach(btn=>{
    btn.onclick=()=>{
      if(!confirm('Xóa batch này khỏi History?')) return;
      state.historyBatches = (state.historyBatches||[]).filter(x=>x.id!==btn.dataset.batch);
      saveState();
      renderHistory();
      $('historyDetail').classList.add('hidden');
      $('historyDetail').innerHTML='';
    };
  });
}
function renderHistoryBatchDetail(batchId){
  const b=(state.historyBatches||[]).find(x=>x.id===batchId);
  if(!b) return;
  $('historyDetail').classList.remove('hidden');
  $('historyDetail').innerHTML=`<h2>🗂 Batch ${escapeHtml(b.label||'')}</h2>
  <div style="margin:6px 0 12px 0;color:#475569;">Lưu lúc: ${new Date(b.createdAt).toLocaleString()} | ASN: ${b.asnList.length} | Pages: ${b.pages||0} | Tổng thùng: ${b.totals?.cartons||0}</div>
  <div class="toolbar wrap">
    <button id="exportBatchSavedBtn">📊 Xuất Excel Batch</button>
  </div>
  <div class="table-wrap">
    <table>
      <thead><tr><th>ASN</th><th>Tổng thùng</th><th>Thùng lẻ</th><th></th></tr></thead>
      <tbody>
        ${(b.entries||[]).map(e=>`<tr>
          <td class="mono">${escapeHtml(e.asnNo)}</td>
          <td>${e.totals?.cartons||0}</td>
          <td>${e.totals?.pcs||0}</td>
          <td><button class="small batch-asn-open" data-asn="${e.asnNo}">Mở ASN</button></td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>
  <div id="batchAsnDetail"></div>`;

  $('exportBatchSavedBtn').onclick=()=>{
    const groups={};
    (b.entries||[]).forEach(e=>{
      groups[e.asnNo]={
        rows:e.results,
        scheduleDate:e.scheduleDate,
        scheduleTimes:e.scheduleTimes,
        groupCode:e.groupCode
      };
    });
    exportMultiASNWorkbook(groups);
  };

  document.querySelectorAll('.batch-asn-open').forEach(btn=>{
    btn.onclick=()=>{
      const entry=(b.entries||[]).find(x=>x.asnNo===btn.dataset.asn);
      if(!entry) return;
      const box=$('batchAsnDetail');
      box.innerHTML=`<div class="card" style="margin-top:12px;"><h2>📄 ASN ${escapeHtml(entry.asnNo)}</h2>
      <div class="toolbar wrap">
        <button id="exportDetailBtn" class="ghost">📊 Lưu Excel .xlsx</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>STT</th><th>Type</th><th>Item</th><th>Rev</th><th>Qty</th><th>Packing</th><th>Carton</th><th>PCS</th><th>Line</th><th>Remark</th></tr></thead>
          <tbody>${entry.results.map((r,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(r.type||'')}</td><td class="mono">${escapeHtml(r.item||'')}</td><td class="mono">${escapeHtml(r.rev||'')}</td><td class="mono">${r.qty||0}</td><td class="mono">${r.packing||''}</td><td class="mono">${r.carton||0}</td><td class="mono">${r.pcs||0}</td><td class="mono">${escapeHtml(r.lineNo||'')}</td><td>${escapeHtml(r.remark||'')}</td></tr>`).join('')}</tbody>
        </table>
      </div></div>`;
      $('exportDetailBtn').onclick=()=>exportMultiASNWorkbook({[entry.asnNo]:{
        rows:entry.results,
        scheduleDate:entry.scheduleDate,
        scheduleTimes:entry.scheduleTimes,
        groupCode:entry.groupCode
      }});
    };
  });
}
function renderHistoryDetail(id){
  const h=(state.history||[]).find(x=>x.id===id);
  if(!h) return;
  $('historyDetail').classList.remove('hidden');
  $('historyDetail').innerHTML=`<h2>📄 ASN ${escapeHtml(h.asnNo||'')}</h2><div class="table-wrap"><table><thead><tr><th>STT</th><th>Item</th><th>Rev</th><th>Qty</th><th>Packing</th><th>Carton</th><th>PCS</th><th>Line</th></tr></thead><tbody>${(h.results||[]).map((r,i)=>`<tr><td>${i+1}</td><td class="mono">${escapeHtml(r.item||'')}</td><td class="mono">${escapeHtml(r.rev||'')}</td><td>${r.qty||0}</td><td>${r.packing||''}</td><td>${r.carton||0}</td><td>${r.pcs||0}</td><td>${escapeHtml(r.lineNo||'')}</td></tr>`).join('')}</tbody></table></div>`;
}
function dataUrlToFile(dataUrl, filename, mimeHint='application/octet-stream'){
  const parts=String(dataUrl||'').split(',');
  if(parts.length<2) return null;
  const mimeMatch=parts[0].match(/data:(.*?);base64/);
  const mime=mimeMatch?mimeMatch[1]:mimeHint;
  const binary=atob(parts[1]); const len=binary.length; const bytes=new Uint8Array(len);
  for(let i=0;i<len;i++) bytes[i]=binary.charCodeAt(i);
  return new File([bytes], filename, {type:mime});
}
async function shareFilesIfPossible(files, title='OCR ASN GOODMARK FINAL'){
  try{
    if(navigator.share && files?.length && navigator.canShare && navigator.canShare({files})){
      await navigator.share({files, title});
      return true;
    }
  }catch(err){ console.error(err); }
  return false;
}
function downloadBlobFallback(blob, filename){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download=filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function saveBlobOrShare(blob, filename, mime='application/octet-stream', title='OCR ASN GOODMARK FINAL'){
  const file=new File([blob], filename, {type:mime});
  const shared=await shareFilesIfPossible([file], title);
  if(shared) return true;
  downloadBlobFallback(blob, filename);
  return true;
}
async function downloadStoredFiles(files,asnNo){
  if(!files?.length) return alert('Không có file gốc.');
  const prepared=[];
  files.forEach((f,idx)=>{
    const ext=(f.name||'file').includes('.') ? f.name.split('.').pop() : (((f.type||'').includes('pdf')) ? 'pdf' : 'jpg');
    const filename=files.length===1 ? `ASN_${asnNo}.${ext}` : `ASN_${asnNo}_${idx+1}.${ext}`;
    const fileObj=dataUrlToFile(f.dataUrl, filename, f.type||'application/octet-stream');
    if(fileObj) prepared.push(fileObj);
  });
  if(prepared.length){
    const shared=await shareFilesIfPossible(prepared, `ASN ${asnNo}`);
    if(shared) return;
    prepared.forEach(file=>downloadBlobFallback(file, file.name));
    return;
  }
  alert('Không xử lý được file gốc.');
}
function previewStoredFiles(files,asnNo){
  if(!files?.length) return alert('Không có file gốc để xem.');
  const modal=$('previewModal'), content=$('previewContent');
  if(!modal || !content) return alert('Preview chưa sẵn sàng.');
  content.innerHTML=`<h2 style="color:#fff;margin:0 0 8px 0;">Đơn hàng ${asnNo}</h2>`;
  files.forEach((f,idx)=>{
    const wrap=document.createElement('div');
    wrap.style.cssText='background:#fff;border-radius:14px;padding:12px;';
    const title=document.createElement('div');
    title.style.cssText='font-weight:700;margin-bottom:8px;word-break:break-word;';
    title.textContent=f.name||`File ${idx+1}`;
    wrap.appendChild(title);
    if(String(f.type||'').includes('pdf') || String(f.name||'').toLowerCase().endsWith('.pdf')){
      const iframe=document.createElement('iframe');
      iframe.src=f.dataUrl;
      iframe.style.cssText='width:100%;height:70vh;border:1px solid #d1d5db;border-radius:8px;background:#fff;';
      wrap.appendChild(iframe);
    }else{
      const img=document.createElement('img');
      img.src=f.dataUrl;
      img.style.cssText='width:100%;height:auto;border-radius:8px;display:block;background:#f3f4f6;';
      wrap.appendChild(img);
    }
    content.appendChild(wrap);
  });
  modal.classList.remove('hidden');
}

async function exportMultiASNWorkbook(groups){
  function borderAll(color='000000'){ return {top:{style:'thin',color:{rgb:color}},bottom:{style:'thin',color:{rgb:color}},left:{style:'thin',color:{rgb:color}},right:{style:'thin',color:{rgb:color}}};}
  function cell(v,s){ return {v,t:typeof v==='number'?'n':'s',s};}
  function headerBarStyle(groupCode='UNKNOWN'){ 
    const rgb = String(groupCode||'').toUpperCase()==='XC5-TC5' ? '7C4A21' : '1F4E78';
    return {font:{bold:true,sz:16,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb}},alignment:{horizontal:'center',vertical:'center'},border:borderAll('1F1F1F')};
  }
  function infoStyle(){ return {font:{bold:false,sz:11},alignment:{horizontal:'left',vertical:'center'},border:borderAll('A0A0A0')};}
  function tableHeaderStyle(groupCode='UNKNOWN'){ 
    const fill = String(groupCode||'').toUpperCase()==='XC5-TC5' ? 'E7D7C9' : 'D9E2F3';
    return {font:{bold:true,sz:11,color:{rgb:'000000'}},fill:{fgColor:{rgb:fill}},alignment:{horizontal:'center',vertical:'center'},border:borderAll('000000')};
  }
  function bodyStyle(idx,center=true){ return {font:{sz:11},fill:{fgColor:{rgb:idx%2===0?'FFFFFF':'F8FAFC'}},alignment:{horizontal:center?'center':'left',vertical:'center'},border:borderAll('7F7F7F')};}
  function totalStyle(groupCode='UNKNOWN'){ 
    const fill = String(groupCode||'').toUpperCase()==='XC5-TC5' ? 'F3E6DA' : 'FFF2CC';
    return {font:{bold:true,sz:11},fill:{fgColor:{rgb:fill}},alignment:{horizontal:'center',vertical:'center'},border:borderAll('000000')};
  }

  function buildSheet(asnEntries){
    const ws={}; ws['!merges']=[]; let row=1;
    asnEntries.forEach(([asnNo,g])=>{
      const totals = calcAsnTotals(g.rows);

      ws[`A${row}`]=cell(`${asnNo}`, headerBarStyle(g.groupCode));
      ws[`A${row+1}`]=cell(`Date: ${g.scheduleDate||'N/A'}`, infoStyle());
      ws[`A${row+2}`]=cell(`Time: ${(g.scheduleTimes||[]).join(', ')||'N/A'}`, infoStyle());
      const headers=['STT','Type','ASN','Item','Rev','Qty','Packing','Carton','PCS','Line'];
      headers.forEach((h,i)=>{ ws[XLSX.utils.encode_cell({r:row+3-1,c:i})]=cell(h, tableHeaderStyle(g.groupCode)); });
      g.rows.forEach((r,idx)=>{
        const vals=[idx+1,r.type,asnNo,r.item,r.rev,Number(r.qty||0),Number(r.packing||0),Number(r.carton||0),Number(r.pcs||0),r.lineNo||''];
        vals.forEach((v,c)=>{ ws[XLSX.utils.encode_cell({r:row+4+idx-1,c})]=cell(v, bodyStyle(idx, c!==9)); });
      });
      const totalRow=row+4+g.rows.length;
      ws[`A${totalRow}`]=cell('Tổng ASN', totalStyle(g.groupCode));
      ws[`H${totalRow}`]=cell(totals.cartons, totalStyle(g.groupCode));
      ws['!merges'].push(
        XLSX.utils.decode_range(`A${row}:J${row}`),
        XLSX.utils.decode_range(`A${totalRow}:G${totalRow}`),
        XLSX.utils.decode_range(`H${totalRow}:I${totalRow}`)
      );
      row=totalRow+2;
    });
    ws['!cols']=[{wch:6},{wch:8},{wch:14},{wch:14},{wch:8},{wch:10},{wch:12},{wch:10},{wch:8},{wch:18}];
    ws['!ref']=`A1:J${row}`;
    return ws;
  }

  const wb=XLSX.utils.book_new();
  const allEntries=Object.entries(groups);
  const xc2Entries=allEntries.filter(([,g])=>(g.groupCode||'').toUpperCase()==='XC2-TC2');
  const xc5Entries=allEntries.filter(([,g])=>(g.groupCode||'').toUpperCase()==='XC5-TC5');
  const otherEntries=allEntries.filter(([,g])=>!['XC2-TC2','XC5-TC5'].includes((g.groupCode||'').toUpperCase()));

  if(xc2Entries.length) XLSX.utils.book_append_sheet(wb, buildSheet(xc2Entries), 'XC2-TC2');
  if(xc5Entries.length) XLSX.utils.book_append_sheet(wb, buildSheet(xc5Entries), 'XC5-TC5');
  if(otherEntries.length) XLSX.utils.book_append_sheet(wb, buildSheet(otherEntries), 'OTHER');
  if(!wb.SheetNames.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['No data']]), 'ASN Report');

  XLSX.writeFile(wb, `ASN_BATCH_${new Date().toISOString().replace(/[-:T]/g,'').slice(0,15)}.xlsx`);
}
async function exportBatchWorkbook(){
  if(!state.history.length) return alert('History chưa có ASN nào.');
  const groups={};
  state.history.forEach(h=>groups[h.asnNo]={rows:h.results,scheduleDate:h.scheduleDate,scheduleTimes:h.scheduleTimes});
  await exportMultiASNWorkbook(groups);
}

function escapeHtml(str){ return String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'); }

function init(){
  try{
    if($('imageInput')) $('imageInput').onchange=handleFiles;
    if($('fileInput')) $('fileInput').onchange=handleFiles;
    if($('clearScanBtn')) $('clearScanBtn').onclick=clearScanState;
    if($('sampleBtn')) $('sampleBtn').onclick=loadSampleText;
    if($('parseBtn')) $('parseBtn').onclick=parseCurrentText;
    if($('addRowBtn')) $('addRowBtn').onclick=()=>{ currentParsed.results.push({type:'Single',asnNo:'',item:'',rev:'01',qty:0,packing:0,carton:0,pcs:0,totalCarton:0,lineNo:'',remark:''}); renderResults(); };
    if($('recalcBtn')) $('recalcBtn').onclick=()=>{ syncRowsFromDOM(); recalcRows(); renderResults(); };
    if($('saveAsnBtn')) $('saveAsnBtn').onclick=saveCurrentASN;
    if($('exportExcelBtn')) $('exportExcelBtn').onclick=async ()=>{ await exportMultiASNWorkbook(groupResultsByASN(currentParsed.results)); };
    if($('exportBatchBtn')) $('exportBatchBtn').onclick=async ()=>{ await exportBatchWorkbook(); };
    if($('historySearch')) $('historySearch').oninput=renderHistory;
    if($('showSingleBtn')) $('showSingleBtn').onclick=()=>setPackingTab('single');
    if($('showPairBtn')) $('showPairBtn').onclick=()=>setPackingTab('pair');
    if($('singlePackingSearch')) $('singlePackingSearch').oninput=renderPacking;
    if($('pairPackingSearch')) $('pairPackingSearch').oninput=renderPacking;
    if($('singleForm')) $('singleForm').onsubmit=e=>{ e.preventDefault(); const f=new FormData(e.target); upsertSingle({item:normalizeItem(f.get('item')),rev:normalizeRev(f.get('rev')),packing:Number(f.get('packing')),note:f.get('note')||''}); e.target.reset(); };
    if($('pairForm')) $('pairForm').onsubmit=e=>{ e.preventDefault(); const f=new FormData(e.target); upsertPair({itemA:normalizeItem(f.get('itemA')),revA:normalizeRev(f.get('revA')),itemB:normalizeItem(f.get('itemB')),revB:normalizeRev(f.get('revB')),packing:Number(f.get('packing')),note:f.get('note')||''}); e.target.reset(); };
    if($('packingImportInput')) $('packingImportInput').onchange=importPackingExcel;
    if($('exportPackingBtn')) $('exportPackingBtn').onclick=exportPackingExcel;
    if($('runOcrBtn')) $('runOcrBtn').onclick=async ()=>{ await runOcrOnFiles(); };
    if($('scanQrBtn')) $('scanQrBtn').onclick=async ()=>{ await scanQrFromImages(); };
    if($('previewCloseBtn')) $('previewCloseBtn').onclick=()=>{ $('previewModal').classList.add('hidden'); $('previewContent').innerHTML=''; };
    if($('previewModal')) $('previewModal').addEventListener('click',e=>{ if(e.target.id==='previewModal'){ $('previewModal').classList.add('hidden'); $('previewContent').innerHTML=''; } });
    if($('openZaloBtn')) $('openZaloBtn').onclick=openZalo;
    if($('clearHistoryBtn')) $('clearHistoryBtn').onclick=()=>{ if(confirm('Xóa toàn bộ History?')){ state.history=[]; state.historyBatches=[]; saveState(); renderHistory(); alert('Đã xóa History.'); } };
    if($('clearPackingBtn')) $('clearPackingBtn').onclick=()=>{ if(confirm('Xóa toàn bộ Packing?')){ state.singlePacking=[]; state.pairPacking=[]; saveState(); renderPacking(); alert('Đã xóa Packing.'); } };
    if($('repoCopyBtn')) $('repoCopyBtn').onclick=async ()=>{ try{ await navigator.clipboard.writeText('ocr-asn-4.0-pro'); alert('Đã copy tên repository'); }catch(err){ prompt('Copy repository:', 'ocr-asn-4.0-pro'); } };
    if($('linkCopyBtn')) $('linkCopyBtn').onclick=async ()=>{ try{ await navigator.clipboard.writeText('https://totri442-cloud.github.io/ocr-asn-4.0-pro/'); alert('Đã copy link'); }catch(err){ prompt('Copy link:', 'https://totri442-cloud.github.io/ocr-asn-4.0-pro/'); } };
    renderPacking(); renderHistory(); renderSelectedFiles(); showOnlyScreen('scanTab'); setBottomNavActive(document.getElementById('bottomScanBtn')); if($('topZaloBtn')) $('topZaloBtn').onclick=openZalo; showOnlyScreen('scanTab'); setBottomNavActive(document.getElementById('bottomScanBtn'));
  }catch(err){
    console.error('init error', err);
  }
}
init();
