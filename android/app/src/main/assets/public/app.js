(function(){
  'use strict';
  const J = window.JKJ;
  const $ = id => document.getElementById(id);
  const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
  const WX = {子:'水',丑:'土',寅:'木',卯:'木',辰:'土',巳:'火',午:'火',未:'土',申:'金',酉:'金',戌:'土',亥:'水'};

  // ---------- 本地存储（原生 Preferences 为主，localStorage 为备） ----------
  // Android 上 WebView 的 localStorage 属易失性存储，系统空间紧张时可能被回收；
  // 改用 Capacitor Preferences（原生 SharedPreferences）作为主存储，不受回收影响。
  // 内存态 groups/records/notes 仍是唯一同步数据源，UI 代码无需改动。
  const K_GROUPS='jkj_groups_v1', K_RECORDS='jkj_records_v1', K_NOTES='jkj_notes_v1';
  const ALL_KEYS=[K_GROUPS,K_RECORDS,K_NOTES];

  function lsGet(key){ try{ const v=localStorage.getItem(key); return v?JSON.parse(v):null; }catch(e){ return null; } }
  function lsSet(key,val){ try{ localStorage.setItem(key, JSON.stringify(val)); }catch(e){} }

  // 原生异步读写；非原生环境（浏览器预览）优雅回退到 localStorage。
  function nativeAvailable(){
    return !!(window.Capacitor && typeof window.Capacitor.nativePromise==='function' && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  }
  function nativeGet(key){
    if(!nativeAvailable()) return Promise.resolve(null);
    return window.Capacitor.nativePromise('Preferences','get',{key:key})
      .then(r=>{ const v=(r&&r.value!=null)?r.value:null; if(v==null) return null; try{ return JSON.parse(v); }catch(e){ return null; } })
      .catch(()=>null);
  }
  function nativeSet(key,val){
    if(!nativeAvailable()) return;
    try{ const p=window.Capacitor.nativePromise('Preferences','set',{key:key,value:JSON.stringify(val)}); if(p&&p.catch) p.catch(()=>{}); }catch(e){}
  }

  // 同步保存：内存已改好，这里只负责落盘。localStorage 立即写（后备），Preferences 异步写（主）。
  function save(key, val){ lsSet(key,val); nativeSet(key,val); }

  // 内存初值先给默认值，bootstrap 完成后会被真实数据覆盖并重新渲染。
  let groups=[{id:'g_all',name:'全部'}];
  let records=[];
  let notes={};

  // 启动加载：优先读原生 Preferences；若为空则从旧 localStorage 迁移过来。
  function bootstrap(){
    return Promise.all(ALL_KEYS.map(k=>nativeGet(k).then(v=>({k,v})))).then(results=>{
      const got={}; results.forEach(r=>{ got[r.k]=r.v; });
      return Promise.all(ALL_KEYS.map(k=>{
        // 原生有值 → 用它并回写 localStorage 保持一致；原生无值 → 取 localStorage 旧数据迁移到原生。
        if(got[k]!=null){ lsSet(k,got[k]); return Promise.resolve(got[k]); }
        const legacy=lsGet(k);
        if(legacy!=null){ if(nativeAvailable()) nativeSet(k,legacy); return Promise.resolve(legacy); }
        return Promise.resolve(null);
      })).then(vals=>{
        const g=vals[0], r=vals[1], n=vals[2];
        if(Array.isArray(g)&&g.length) groups=g; else { groups=[{id:'g_all',name:'全部'}]; save(K_GROUPS,groups); }
        if(Array.isArray(r)) records=r; else records=[];
        if(n&&typeof n==='object'&&!Array.isArray(n)) notes=n; else notes={};
      });
    }).catch(()=>{
      // 任何异常都回退到 localStorage，保证不白屏。
      const g=lsGet(K_GROUPS), r=lsGet(K_RECORDS), n=lsGet(K_NOTES);
      if(Array.isArray(g)&&g.length) groups=g;
      if(Array.isArray(r)) records=r;
      if(n&&typeof n==='object'&&!Array.isArray(n)) notes=n;
    });
  }

  // ---------- 运行状态 ----------
  const st = {
    groupId: 'g_all',
    question: '',
    time: '',            // 'YYYY-MM-DD HH:mm'
    difeng: '子',
    boundary: 'jie', // jie=节气 zhongqi=中气
    yuejiang: '',        // 手动月将支（空=自动）
    daynight: 'maoyou',  // maoyou/chenxu/day/night
    benming: '',
    gender: '',
    archiveGroup: 'g_all',
    archiveQuery: '',        // 档案搜索关键词
    archiveSort: 'paipan'    // 默认按排盘时间；created=创建时间 / paipan=排盘时间
  };
  // 当前课式上下文（结果页专用）：与 st（起课表单）彻底分离。
  // 从档案打开课式只写 ctx，不写 st；从起课页排盘时把 st 快照复制进 ctx。
  // 这样「档案是档案，起课是起课」，且从起课页进课式再返回时表单原样保留。
  const ctx = {
    question: '', time: '', difeng: '子', boundary: 'jie',
    yuejiang: '', daynight: 'maoyou', benming: '', gender: ''
  };
  function activeCtx(){ return onResultPage() ? ctx : st; }
  function snapshotFormToCtx(){
    ctx.question=st.question; ctx.time=st.time; ctx.difeng=st.difeng;
    ctx.boundary=st.boundary; ctx.yuejiang=st.yuejiang; ctx.daynight=st.daynight;
    ctx.benming=st.benming; ctx.gender=st.gender;
  }
  let currentRecordId = null; // 从档案打开时对应的记录 id
  let resultReturnPage = 'tool'; // 课式页来源页：tool=起课，archive=档案；返回按钮与侧滑都回到这里

  function pad(n){ return String(n).padStart(2,'0'); }
  function nowStr(){ const d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes()); }
  function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.remove('hidden'); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.add('hidden'),1800); }

  // ---------- 记录信息存取 ----------
  function noteKey(){ return (ctx.time||'')+'|'+(ctx.question||''); }
  function getNotes(){ return notes[noteKey()] || {feedback:'',duanke:''}; }
  function setNotes(n){ notes[noteKey()]=n; save(K_NOTES,notes); }
  function noteSummary(n){
    const s=(n.feedback||n.duanke||'').replace(/\s+/g,' ');
    return s ? (s.length>24?s.slice(0,24)+'…':s) : '（空）';
  }
  function onResultPage(){ return !$('page-result').classList.contains('hidden'); }
  function rerenderIfResult(){ if(onResultPage()) rerenderResult(); }

  // ---------- 页面导航 ----------
  function showPage(name){
    ['calendar','tool','result','archive','settings','groupmanage'].forEach(p=>$('page-'+p).classList.toggle('hidden', p!==name));
    document.querySelectorAll('#bottomNav button').forEach(b=>b.classList.toggle('on', b.dataset.page===name));
    $('bottomNav').style.display = (name==='result'||name==='groupmanage') ? 'none' : '';
    $('topbar').style.display = (name==='result'||name==='calendar'||name==='settings'||name==='groupmanage') ? 'none' : '';
    // 顶部右侧三按钮（搜索/排序/加号）只在档案页显示
    $('topbarActions').classList.toggle('hidden', name!=='archive');
    if(name==='archive') renderArchive();
    if(name==='settings'){ /* 设置页无动态内容 */ }
    if(name==='groupmanage') renderGroupManage();
    if(name==='calendar' && window.JKJCalendar) window.JKJCalendar.onShow();
  }
  let toolNavTapAt=0, calNavTapAt=0, archNavTapAt=0;
  document.querySelectorAll('#bottomNav button').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.page==='tool'){
      const now=Date.now();
      if(now-toolNavTapAt<450){ toolNavTapAt=0; resetFormToInitial(true); return; }
      toolNavTapAt=now;
    }
    if(b.dataset.page==='calendar'){
      const now=Date.now();
      if(now-calNavTapAt<450){
        calNavTapAt=0;
        if(window.JKJCalendar) window.JKJCalendar.goToday();
        toast('已切换到今天');
        return;
      }
      calNavTapAt=now;
    }
    if(b.dataset.page==='archive'){
      const now=Date.now();
      if(now-archNavTapAt<450){
        archNavTapAt=0;
        st.archiveQuery=''; st.archiveSort='paipan'; lsSet('jkj_archive_sort','paipan');
        renderArchive(); toast('档案已重置');
        return;
      }
      archNavTapAt=now;
    }
    showPage(b.dataset.page);
  }));

  // ---------- 分组 ----------
  function renderGroups(){
    $('groupScroll').innerHTML = groups.map(g=>
      '<button class="group-chip'+(g.id===st.groupId?' on':'')+'" data-gid="'+g.id+'">'+esc(g.name)+'</button>'
    ).join('');
    $('groupScroll').querySelectorAll('.group-chip').forEach(b=>b.addEventListener('click',()=>{
      st.groupId=b.dataset.gid; renderGroups();
    }));
  }
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // groupFrom：区分从起课页还是档案页点加号，新增后切到对应的当前分组
  let groupFrom='tool';
  $('groupAdd').addEventListener('click',()=>{
    groupFrom='tool';
    $('groupInput').value=''; openDialog('dialogGroup');
    // 不自动 focus：真机 WebView 上 focus 会立即弹出软键盘并 resize 视口，
    // 导致 position:fixed 的居中弹窗被顶错位（标题裁切、按钮被盖）。
    // 与数字地分弹窗一致，只弹窗不弹键盘，用户看清后自行点输入框。
  });
  $('archiveGroupAdd').addEventListener('click',()=>{
    groupFrom='archive';
    $('groupInput').value=''; openDialog('dialogGroup');
  });
  // 档案页：分组筛选 / 搜索 / 排序
  $('archiveGroupPick').addEventListener('click',openArchiveGroupPick);
  $('archiveSearchBtn').addEventListener('click',openArchiveSearch);
  $('archiveSortBtn').addEventListener('click',openArchiveSort);
  $('archiveSearchConfirm').addEventListener('click',()=>{
    st.archiveQuery=$('archiveSearchInput').value.trim();
    closeAll(); renderArchive();
  });
  $('archiveSearchInput').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); $('archiveSearchConfirm').click(); } });
  // 读取排序偏好（UI 偏好存 localStorage，不进业务数据）
  try{ const sv=lsGet('jkj_archive_sort'); if(sv==='created'||sv==='paipan') st.archiveSort=sv; }catch(e){}
  $('groupConfirm').addEventListener('click',()=>{
    const name=$('groupInput').value.trim();
    if(!name){ toast('请输入分组名称'); return; }
    if(name.length>4){ toast('最多4个字'); return; }
    if(groups.some(g=>g.name===name)){ toast('分组已存在'); return; }
    const g={id:'g_'+Date.now(),name:name};
    groups.push(g); save(K_GROUPS,groups);
    if(groupFrom==='archive'){ st.archiveGroup=g.id; renderArchive(); }
    else if(groupFrom==='groupmanage'){ renderGroupManage(); }
    else { st.groupId=g.id; renderGroups(); }
    closeAll(); toast('已添加分组：'+name);
  });

  // ---------- 占问栏 ----------
  // 问题栏下方计数改为「档案数 / ♾️」：前面的数字是当前档案总数，♾️ 固定。
  function updateQCount(){ $('qCount').textContent=records.length; }
  $('question').addEventListener('input',e=>{ st.question=e.target.value; });
  $('questionClear').addEventListener('click',()=>{
    st.question=''; $('question').value='';
  });

  // ---------- 时间 ----------
  function setNow(){ st.time=nowStr(); $('timeText').textContent=st.time; }
  $('timeRefresh').addEventListener('click',e=>{ e.stopPropagation(); setNow(); toast('已刷新为当前时间'); });
  $('timeField').addEventListener('click',()=>openTimeSheet());

  let wheelSel={year:0,month:0,day:0,hour:0,minute:0};
  function openTimeSheet(){
    // 默认定位到 st.time（即打开页面后的当前时间）
    syncWheelFromTime();
    $('timeInput').value='';
    // 先显示弹窗再构建滚轮：隐藏元素上设置 scrollTop 不生效，会导致打开后滚轮停在顶部（被遮住）。
    openSheet('sheetTime');
    const raf = window.requestAnimationFrame || (fn=>setTimeout(fn,0));
    raf(()=>buildWheels());
  }
  function wheelRanges(){
    const thisYear=new Date().getFullYear();
    return {
      year:Array.from({length:thisYear+10-1950+1},(_,i)=>1950+i), // 1950 ~ 当前+10
      month:[1,2,3,4,5,6,7,8,9,10,11,12],
      day:Array.from({length:31},(_,i)=>i+1),
      hour:Array.from({length:24},(_,i)=>i),
      minute:Array.from({length:60},(_,i)=>i)
    };
  }
  function markWheel(wrap,v){
    wrap.querySelectorAll('.wheel-item').forEach(it=>{
      const n=+it.dataset.v;
      it.classList.toggle('sel',n===v);
      it.classList.toggle('near',Math.abs(n-v)<=1);
    });
  }
  function buildWheels(){
    const ranges=wheelRanges();
    Object.keys(ranges).forEach(unit=>{
      const wrap=$('wheelRow').querySelector('[data-unit="'+unit+'"] .wheel-items');
      const sel=wheelSel[unit];
      const vals=ranges[unit];
      let html='<div class="wheel-pad"></div>';
      vals.forEach(v=>{
        const near=Math.abs(v-sel)<=1?' near':'';
        const on=v===sel?' on sel':'';
        html+='<div class="wheel-item'+near+on+'" data-v="'+v+'">'+pad(v)+'</div>';
      });
      html+='<div class="wheel-pad"></div>';
      wrap.innerHTML=html;
      // 滚动到选中项
      const idx=vals.indexOf(sel);
      if(idx>=0) wrap.scrollTop=idx*44;
      wrap.querySelectorAll('.wheel-item').forEach(it=>it.addEventListener('click',()=>{
        wheelSel[unit]=+it.dataset.v; buildWheels();
      }));
      // 滚动停止后自动选中居中项（无需再点一下）；监听只绑定一次。
      if(!wrap._scrollBound){
        wrap._scrollBound=true;
        let timer=null;
        wrap.addEventListener('scroll',()=>{
          if(timer) clearTimeout(timer);
          timer=setTimeout(()=>{
            const curVals=wheelRanges()[unit];
            let i=Math.round(wrap.scrollTop/44);
            i=Math.max(0,Math.min(curVals.length-1,i));
            const v=curVals[i];
            if(v===wheelSel[unit]){ markWheel(wrap,v); return; }
            wheelSel[unit]=v;
            if(unit==='year'||unit==='month'){
              const dim=new Date(wheelSel.year,wheelSel.month,0).getDate();
              if(wheelSel.day>dim) wheelSel.day=dim;
              buildWheels(); // 年/月变化需重建日列
            } else {
              markWheel(wrap,v);
            }
          },140);
        });
      }
    });
  }
  function syncWheelFromTime(){
    const m=st.time.match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
    const now=new Date();
    const cur=m?{year:+m[1],month:+m[2],day:+m[3],hour:+m[4],minute:+m[5]}:
      {year:now.getFullYear(),month:now.getMonth()+1,day:now.getDate(),hour:now.getHours(),minute:now.getMinutes()};
    wheelSel={...cur};
  }
  $('timeToday').addEventListener('click',()=>{ setNow(); syncWheelFromTime(); buildWheels(); toast('已设为今日'); });
  $('timeConfirm').addEventListener('click',()=>{
    const w=wheelSel;
    const ds=new Date(w.year,w.month-1,w.day);
    const dim=new Date(w.year,w.month,0).getDate();
    if(w.day>dim){ toast(w.month+'月只有'+dim+'天'); return; }
    st.time=w.year+'-'+pad(w.month)+'-'+pad(w.day)+' '+pad(w.hour)+':'+pad(w.minute);
    $('timeText').textContent=st.time; closeAll();
  });
  $('timeQuery').addEventListener('click',()=>{
    const s=$('timeInput').value.replace(/\D/g,'');
    if(s.length<10){ toast('请输入年月日时分，如 199003270255'); return; }
    const y=+s.slice(0,4), mo=+s.slice(4,6), d=+s.slice(6,8), h=+s.slice(8,10), mi=+(s.slice(10,12)||0);
    if(mo<1||mo>12||d<1||d>31||h>23||mi>59){ toast('日期时间不合法'); return; }
    wheelSel={year:y,month:mo,day:d,hour:h,minute:mi}; buildWheels();
  });
  // ---------- 数字地分 ----------
  $('numDifengBtn').addEventListener('click',()=>{ $('numberInput').value=''; openDialog('dialogNumber'); });
  $('numberPaste').addEventListener('click',()=>{ $('numberInput').value=String(10000+Math.floor(Math.random()*90000)); });
  $('numberConfirm').addEventListener('click',()=>{
    const s=$('numberInput').value.trim();
    if(!/^\d+$/.test(s)){ toast('请输入数字'); return; }
    const n=parseInt(s,10);
    const r=n%12;              // 子=1 … 戌=11 亥=0
    const idx=r===0?11:r-1;
    st.difeng=ZHI[idx]; $('difengVal').textContent=st.difeng;
    closeAll(); toast('数字 '+n+' → 地分 '+st.difeng);
  });

  // ---------- 弹窗通用 ----------
  function openSheet(id){ closeAll(); $('sheetMask').classList.remove('hidden'); const el=$(id); el.style.transition=''; el.style.transform=''; el.classList.remove('hidden'); }
  function openDialog(id){ closeAll(); $('sheetMask').classList.remove('hidden'); $(id).classList.remove('hidden'); }
  function closeAll(){
    $('sheetMask').classList.add('hidden');
    ['sheetTime','sheetCalendarDate','sheetJiang','sheetDaynight','sheetBenming','sheetGender','sheetDifeng','dialogNumber','dialogGroup','dialogMoveGroup','dialogArchiveGroup','dialogArchiveSearch','dialogArchiveSort','dialogEdit','dialogDelete','dialogGejue','dialogQuangong','dialogTransfer','dialogGroupEdit','dialogGroupDelete'].forEach(id=>{ if($(id)) $(id).classList.add('hidden'); });
  }
  $('sheetMask').addEventListener('click',closeAll);
  // 横条下拉收起弹窗（所有底部 sheet 通用）
  document.querySelectorAll('.sheet').forEach(sheet=>{
    const handle=sheet.querySelector('.sheet-handle');
    if(!handle) return;
    let sy=0, dy=0, active=false;
    handle.addEventListener('touchstart',e=>{
      active=true; sy=e.touches[0].clientY; dy=0;
      sheet.style.transition='none';
    },{passive:true});
    handle.addEventListener('touchmove',e=>{
      if(!active) return;
      dy=Math.max(0,e.touches[0].clientY-sy);
      sheet.style.transform='translateY('+dy+'px)';
    },{passive:true});
    const end=()=>{
      if(!active) return;
      active=false;
      sheet.style.transition='transform .22s ease';
      if(dy>64){ sheet.style.transform='translateY(110%)'; setTimeout(closeAll,220); }
      else { sheet.style.transform='translateY(0)'; }
    };
    handle.addEventListener('touchend',end);
    handle.addEventListener('touchcancel',end);
  });
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeAll));
  $('dialogEdit').addEventListener('click',e=>{ if(e.target===$('dialogEdit')) closeAll(); });
  $('dialogDelete').addEventListener('click',e=>{ if(e.target===$('dialogDelete')) closeAll(); });

  // ---------- 地分选择（十二支底部弹窗；起课页改 st，结果页改 ctx） ----------
  function openDifengSheet(title){
    const a=activeCtx();
    $('difengSheetTitle').textContent = title || '更换地分';
    $('difengCurrent').textContent = a.difeng;
    buildDifengGrid();
    openSheet('sheetDifeng');
  }
  function buildDifengGrid(){
    const a=activeCtx();
    $('difengZhiGrid').innerHTML = ZHI.map(z=>
      '<button data-z="'+z+'" class="wx-'+WX[z]+(z===a.difeng?' on':'')+'">'+z+'</button>'
    ).join('');
    $('difengZhiGrid').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
      const cur=activeCtx();
      cur.difeng = b.dataset.z;
      if(onResultPage()) rerenderIfResult();
      else $('difengVal').textContent = cur.difeng;
      $('difengCurrent').textContent = cur.difeng;
      buildDifengGrid();
      closeAll();
    }));
  }
  $('difengField').addEventListener('click',()=>openDifengSheet('地分选择'));

  // ---------- 换将 ----------
  function buildJiangGrid(){
    const a=activeCtx();
    $('jiangZhiGrid').innerHTML=ZHI.map(z=>
      '<button data-z="'+z+'" class="wx-'+WX[z]+(z===a.yuejiang?' on':'')+'">'+z+'</button>').join('');
    $('jiangZhiGrid').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
      const cur=activeCtx();
      cur.yuejiang = (cur.yuejiang===b.dataset.z?'':b.dataset.z);
      $('jiangCurrent').textContent = boundaryText()+(cur.yuejiang?'·'+cur.yuejiang:'');
      buildJiangGrid();
      syncJiangLabel();
      rerenderIfResult();
      closeAll();
    }));
    document.querySelectorAll('#sheetJiang [data-boundary]').forEach(b=>b.addEventListener('click',()=>{
      const cur=activeCtx();
      cur.boundary=b.dataset.boundary;
      document.querySelectorAll('#sheetJiang [data-boundary]').forEach(x=>x.classList.toggle('on',x===b));
      $('jiangCurrent').textContent=boundaryText()+(cur.yuejiang?'·'+cur.yuejiang:'');
      syncJiangLabel();
      rerenderIfResult();
    }));
  }
  function boundaryText(){ return activeCtx().boundary==='jie'?'节气':'中气'; }
  $('jiangField').addEventListener('click',()=>{
    const a=activeCtx();
    document.querySelectorAll('#sheetJiang [data-boundary]').forEach(b=>b.classList.toggle('on',b.dataset.boundary===a.boundary));
    $('jiangCurrent').textContent=boundaryText()+(a.yuejiang?'·'+a.yuejiang:'');
    buildJiangGrid(); openSheet('sheetJiang');
  });
  // 换将弹窗里选了支后同步回起课页主栏显示（结果页不回写起课页）
  function syncJiangLabel(){
    if(onResultPage()) return;
    $('jiangVal').textContent=boundaryText()+(st.yuejiang?'·'+st.yuejiang:'');
  }
  $('sheetJiang').addEventListener('click',e=>{ if(e.target.closest('[data-close]')) syncJiangLabel(); });

  // ---------- 昼夜 ----------
  const DN_LABEL={maoyou:'卯酉',chenxu:'辰戌',day:'日贵',night:'夜贵'};
  $('daynightField').addEventListener('click',()=>{
    const a=activeCtx();
    $('daynightCurrent').textContent=DN_LABEL[a.daynight];
    document.querySelectorAll('#daynightChoices [data-dn]').forEach(b=>b.classList.toggle('on',b.dataset.dn===a.daynight));
    openSheet('sheetDaynight');
  });
  document.querySelectorAll('#daynightChoices [data-dn]').forEach(b=>b.addEventListener('click',()=>{
    const cur=activeCtx();
    cur.daynight=b.dataset.dn;
    document.querySelectorAll('#daynightChoices [data-dn]').forEach(x=>x.classList.toggle('on',x===b));
    $('daynightCurrent').textContent=DN_LABEL[cur.daynight];
    if(!onResultPage()) $('daynightVal').textContent=DN_LABEL[cur.daynight];
    closeAll();
  }));

  // ---------- 本命 ----------
  function buildBenmingGrid(){
    const a=activeCtx();
    $('benmingZhiGrid').innerHTML='<button data-z="" class="'+(a.benming?'':'on')+'">空</button>'+
      ZHI.map(z=>'<button data-z="'+z+'" class="wx-'+WX[z]+(z===a.benming?' on':'')+'">'+z+'</button>').join('');
    $('benmingZhiGrid').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
      const cur=activeCtx();
      cur.benming=b.dataset.z;
      if(!onResultPage()) $('benmingVal').textContent=cur.benming||'空';
      $('benmingCurrent').textContent=cur.benming||'空';
      buildBenmingGrid();
      closeAll();
    }));
  }
  $('benmingBtn').addEventListener('click',()=>{
    const a=activeCtx();
    $('benmingCurrent').textContent=a.benming||'空'; buildBenmingGrid(); openSheet('sheetBenming');
  });

  // ---------- 性别 ----------
  $('genderBtn').addEventListener('click',()=>{
    const a=activeCtx();
    $('genderCurrent').textContent=a.gender||'空';
    document.querySelectorAll('#genderChoices [data-gender]').forEach(b=>b.classList.toggle('on',(b.dataset.gender||'')===(a.gender||'')));
    openSheet('sheetGender');
  });
  document.querySelectorAll('#genderChoices [data-gender]').forEach(b=>b.addEventListener('click',()=>{
    const cur=activeCtx();
    cur.gender=b.dataset.gender;
    document.querySelectorAll('#genderChoices [data-gender]').forEach(x=>x.classList.toggle('on',x===b));
    if(!onResultPage()) $('genderVal').textContent=cur.gender||'空';
    $('genderCurrent').textContent=cur.gender||'空';
    closeAll();
  }));

  // ---------- 重置：双击底部「起课」也走这里，状态等同首次打开 APP ----------
  function resetFormToInitial(showToast){
    st.question=''; st.difeng='子'; st.boundary='jie'; st.yuejiang='';
    st.daynight='maoyou'; st.benming=''; st.gender='';
    $('question').value=''; updateQCount();
    $('difengVal').textContent='子'; $('difengCurrent').textContent='子';
    $('jiangVal').textContent='节气'; $('jiangCurrent').textContent='节气';
    $('daynightVal').textContent='卯酉'; $('daynightCurrent').textContent='卯酉';
    $('benmingVal').textContent='空'; $('benmingCurrent').textContent='空';
    $('genderVal').textContent='空'; $('genderCurrent').textContent='空';
    $('numberInput').value='';
    closeAll();
    setNow();
    if(showToast) toast('已重置');
  }
  $('resetBtn').addEventListener('click',()=>resetFormToInitial(true));

  // ---------- 排盘 ----------
  function daytimeParam(){
    if(ctx.daynight==='day') return 'day';
    if(ctx.daynight==='night') return 'night';
    // 卯酉/辰戌：按起课时间自动判定，交界线分别为卯/辰起昼
    const m=ctx.time.match(/(\d{2}):(\d{2})/);
    const h=m?+m[1]:0;
    const start=ctx.daynight==='chenxu'?4:3, end=ctx.daynight==='chenxu'?9:8;
    // 用内核按四柱时支判断（这里先用小时近似），最终仍交给内核 auto
    return 'auto';
  }
  let lastResult=null;

  function buildOpts(){
    return {
      time:ctx.time, difeng:ctx.difeng, boundary:ctx.boundary,
      daytime:daytimeParam(), jiangGan:'yuejiang', convention:'classic',
      question:ctx.question||'（未提供）', yuejiang:ctx.yuejiang
    };
  }
  function renderResultInfo(){
    const m=(ctx.time||'').match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
    const dateStr = m ? (m[1]+'年'+m[2]+'月'+m[3]+'日 '+m[4]+':'+m[5]+':00') : (ctx.time||'');
    $('resultInfo').innerHTML=
      '<div class="info-date">日期：'+esc(dateStr)+'</div>'+
      '<div class="info-q">占问：'+esc(ctx.question||'（未填写占问）')+'</div>';
  }
  function updateResultTools(){
    $('toolDifengVal').textContent=ctx.difeng;
  }
  function rerenderResult(){
    if(!lastResult) return;
    try{
      const opts=buildOpts();
      const r=J.build(opts);
      lastResult={opts:opts, result:r};
      renderResultInfo(); updateResultTools(); updateAiBtn();
      $('resultKe').innerHTML=renderKe(r);
      $('duankeBody').innerHTML=renderDuanke(r);
    }catch(e){ toast('重排失败：'+e.message); }
  }
  function doPai(){
    if(!st.time){ toast('请选择起课时间'); return; }
    try{
      snapshotFormToCtx(); // 起课表单 → 当前课式上下文，绝不反向写 st
      const opts=buildOpts();
      const r=J.build(opts);
      lastResult={opts:opts, result:r};
      currentRecordId=null;
      resultReturnPage='tool'; // 由起课页排盘进入
      renderResultInfo(); updateResultTools(); renderRecordInfo(); updateAiBtn();
      $('resultKe').innerHTML=renderKe(r);
      $('duankeBody').innerHTML=renderDuanke(r);
      closeDuanke();
      showPage('result');
    }catch(e){ toast('排盘失败：'+e.message); }
  }
  $('paiBtn').addEventListener('click',doPai);
  $('resultBack').addEventListener('click',()=>showPage(resultReturnPage));

  // 课式页工具按钮
  $('toolDifeng').addEventListener('click',()=>openDifengSheet('更换地分'));

  // 课式页内嵌日历（仅月历视图，复用 JKJCalendar 的月历渲染与日期选择弹窗）
  const calEmbed = (()=>{
    const d=new Date();
    return {
      sel:{y:d.getFullYear(),m:d.getMonth()+1,d:d.getDate(),h:d.getHours(),mi:d.getMinutes()},
      view:{y:d.getFullYear(),m:d.getMonth()+1,d:1,h:0,mi:0},
      open:false
    };
  })();
  function renderResultCal(){
    if(!window.JKJCalendar) return;
    $('rcTitle').textContent=calEmbed.view.y+'年'+calEmbed.view.m+'月';
    $('rcGrid').innerHTML=window.JKJCalendar.buildMonthHtml(calEmbed.view, calEmbed.sel);
    $('rcGrid').querySelectorAll('.cal-cell').forEach(b=>b.addEventListener('click',()=>{
      calEmbed.sel={y:+b.dataset.y,m:+b.dataset.m,d:+b.dataset.d,h:calEmbed.sel.h,mi:calEmbed.sel.mi};
      calEmbed.view={y:calEmbed.sel.y,m:calEmbed.sel.m,d:1,h:0,mi:0};
      renderResultCal();
    }));
  }
  $('toolCalendar').addEventListener('click',()=>{
    calEmbed.open=!calEmbed.open;
    $('resultCal').classList.toggle('hidden',!calEmbed.open);
    if(calEmbed.open) renderResultCal();
  });
  $('rcTitleBtn').addEventListener('click',()=>{
    if(window.JKJCalendar) window.JKJCalendar.openPicker(calEmbed.sel, p=>{
      calEmbed.sel=p; calEmbed.view={y:p.y,m:p.m,d:1,h:0,mi:0};
      renderResultCal();
    });
  });
  $('rcPrev').addEventListener('click',()=>{
    calEmbed.view.m--; if(calEmbed.view.m<1){calEmbed.view.m=12;calEmbed.view.y--;}
    renderResultCal();
  });
  $('rcNext').addEventListener('click',()=>{
    calEmbed.view.m++; if(calEmbed.view.m>12){calEmbed.view.m=1;calEmbed.view.y++;}
    renderResultCal();
  });
  // 复制：优先 execCommand（WebView/本地预览里 Clipboard API 常被拒绝），失败再回退 Clipboard API
  function copyTextSync(text){
    try{
      const ta=document.createElement('textarea');
      ta.value=text;
      ta.style.position='fixed'; ta.style.top='0'; ta.style.left='-9999px'; ta.style.opacity='0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      try{ ta.setSelectionRange(0, text.length); }catch(e){}
      const ok=document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    }catch(e){ return false; }
  }
  $('toolCopy').addEventListener('click',()=>{
    // 只复制占问内容 + 课式内容（含空亡/四位/五动三动等），不含断课参考模块
    const q='占问：'+(ctx.question||'（未填写占问）');
    const m=(ctx.time||'').match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
    const date=m?(m[1]+'年'+m[2]+'月'+m[3]+'日 '+m[4]+':'+m[5]+':00'):(ctx.time||'');
    let keText='';
    if(lastResult){
      keText=J.fmtText(lastResult.result);
      const cut=keText.indexOf('断课参考');
      if(cut>=0) keText=keText.slice(0,cut).replace(/\s+$/,'');
    }
    const text=q+'\n日期：'+date+'\n\n'+keText;
    if(copyTextSync(text)){ toast('课式已复制'); return; }
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(()=>toast('课式已复制')).catch(()=>manualCopy(text));
    }else{
      manualCopy(text);
    }
  });
  // 兜底：两条自动路径都失败时，显示可选中文本框，提示长按复制
  function manualCopy(text){
    let ta=document.getElementById('manualCopyTa');
    if(!ta){
      ta=document.createElement('textarea');
      ta.id='manualCopyTa';
      ta.style.cssText='position:fixed;left:12px;right:12px;bottom:70px;width:calc(100% - 24px);height:120px;'
        +'z-index:9999;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:14px;background:#fff;color:var(--ink)';
      document.body.appendChild(ta);
      ta.addEventListener('blur',()=>{ setTimeout(()=>ta.remove(),300); });
    }
    ta.value=text; ta.style.display='block'; ta.focus(); ta.select();
    try{ ta.setSelectionRange(0, text.length); }catch(e){}
    toast('请长按选择复制');
  }
  // ---------- 全宫：十二宫位，每格以该地支起一课 ----------
  // 方位：巳午未申 / 辰…酉 / 卯…戌 / 寅丑子亥，中心 2×2 为说明
  const QG_LAYOUT=[
    ['巳',1,1],['午',1,2],['未',1,3],['申',1,4],
    ['辰',2,1],['酉',2,4],
    ['卯',3,1],['戌',3,4],
    ['寅',4,1],['丑',4,2],['子',4,3],['亥',4,4]
  ];
  function qgWangCls(v){
    // 仅旺、死标红，其余（相/休/囚）用中性黑
    return (v==='旺'||v==='死')?'qg-wang-bad':'qg-wang-ok';
  }
  function qgCellHtml(z,cIdx,rIdx){
    const opts=buildOpts(); opts.difeng=z;
    const r=J.build(opts), f=r['四位'], w=r['旺衰'];
    // 每格一个标准课式竖列：天干/核心支拆开落列，人元·贵神支·将神支·地分竖直对齐同一列
    // 行：c-gan 天干 | c-zhi 核心支 | c-shen 神名 | c-wang 旺衰
    const line=(gan,zhi,shen,wang)=>
      '<span class="qg-gan">'+(gan?wxSpan(gan,false):'')+'</span>'+
      '<span class="qg-zhi">'+wxSpan(zhi,false)+'</span>'+
      '<span class="qg-shen">'+col(shen)+'</span>'+
      '<span class="qg-wang '+qgWangCls(wang)+'">'+col(wang)+'</span>';
    const guiShen=(f['贵神']['支']==='丑')?'贵人':(f['贵神']['全名']||f['贵神']['简称']);
    const jiangShen=J.JIANG_NAMES[f['将神']['支']]||'';
    return '<div class="qg-cell'+(z===ctx.difeng?' on':'')+'" data-z="'+z+'" style="grid-column:'+cIdx+';grid-row:'+rIdx+'">'+
      line('',f['人元'],'',w['人元']['旺衰'])+
      line(f['贵神']['干'],f['贵神']['支'],guiShen,w['贵神']['旺衰'])+
      line(f['将神']['干'],f['将神']['支'],jiangShen,w['将神']['旺衰'])+
      line('',f['地分'],'',w['地分']['旺衰'])+
      '</div>';
  }
  function renderQuangong(){
    let html='';
    // QG_LAYOUT 每项为 [地支, 行, 列]；qgCellHtml 参数是 (z, 列, 行)，须传 x[2],x[1]
    QG_LAYOUT.forEach(x=>{ html+=qgCellHtml(x[0],x[2],x[1]); });
    html+='<div class="qg-note"><div class="qg-note-inner">点击对应【十二宫位】<br>可以切换地分显示</div></div>';
    $('qgGrid').innerHTML=html;
  }
  $('toolQuangong').addEventListener('click',()=>{
    if(!lastResult){ toast('请先排盘'); return; }
    renderQuangong();
    closeAll(); $('dialogQuangong').classList.remove('hidden');
  });
  $('dialogQuangong').addEventListener('click',e=>{ if(e.target===$('dialogQuangong')) closeAll(); });
  $('qgGrid').addEventListener('click',e=>{
    const cell=e.target.closest && e.target.closest('.qg-cell');
    if(!cell) return;
    const z=cell.dataset.z;
    ctx.difeng=z; // 只改当前课式，不动起课表单 st 与起课页 DOM
    closeAll(); rerenderResult(); toast('地分已切换为 '+z);
  });

  // ---------- 断课参考折叠 ----------
  function closeDuanke(){
    $('duankeCard').classList.remove('open');
    $('duankeBody').classList.add('hidden');
    $('duankeArrow').textContent='▾';
  }
  $('duankeHead').addEventListener('click',()=>{
    const open=$('duankeCard').classList.toggle('open');
    $('duankeBody').classList.toggle('hidden',!open);
    $('duankeArrow').textContent=open?'▴':'▾';
  });

  // ---------- 歌诀详情蒙版（贵神/将神/动象） ----------
  // 无序列表：把以 · / • 开头的行渲染成真正的 <ul><li>（浏览器圆点），不再用手打 · 字符
  function bulletItems(text){
    return String(text||'').split('\n').map(function(s){return s.trim();})
      .filter(function(s){return /^[·•]/.test(s);})
      .map(function(s){return s.replace(/^[·•]\s*/,'');});
  }
  function appendBullets(parent, items){
    if(!items.length) return false;
    const ul=document.createElement('ul'); ul.className='gj-ul';
    items.forEach(function(it){ const li=document.createElement('li'); li.textContent=it; ul.appendChild(li); });
    parent.appendChild(ul);
    return true;
  }
  function openGejue(title,text,center,tail,spaced,core){
    $('gejueTitle').textContent=title;
    // 标题为单个天干字时按五行着色（点丙→火红、点辛→金黄），其余（神将名/动象名）保持默认红色
    const wx = (title && title.length===1) ? (J.GAN_WX[title]||'') : '';
    const wxVar = {木:'--wood',火:'--fire',土:'--earth',金:'--metal',水:'--water'};
    $('gejueTitle').style.color = wx ? 'var('+(wxVar[wx]||'--red')+')' : '';
    const box=$('gejueText');
    box.textContent=text;
    box.classList.toggle('wd-center',!!center);
    // 有歌诀的神煞/神将：歌诀居中，尾部「主事」段左对齐；spaced=神将，主事前再空一行
    const old=box.querySelector('.gj-tail'); if(old) old.remove();
    if(tail){
      const d=document.createElement('div'); d.className='gj-tail'+(spaced?' gj-main':'');
      // 将神主事：首行【主事】作为标题，· 开头的条目改为无序列表
      var lines=String(tail).split('\n');
      var headLine=lines[0]||'';
      if(/^【主事】/.test(headLine)){
        var h=document.createElement('div'); h.textContent=headLine; d.appendChild(h);
        appendBullets(d, bulletItems(lines.slice(1).join('\n')));
      } else {
        d.textContent=tail;  // 神煞起法/主事等保持原文本
      }
      box.appendChild(d);
    }
    // 贵神核心所主：彩色圆角标签 + 无序列表（核心/辅助），不再用手打 •
    const oldCore=box.querySelector('.gj-core'); if(oldCore) oldCore.remove();
    if(core){
      const parts=core.split('|');
      const wrap=document.createElement('div'); wrap.className='gj-core';
      const tag=document.createElement('span'); tag.className='gj-core-tag cat-'+parts[3]; tag.textContent=parts[0];
      const list=document.createElement('div'); list.className='gj-core-list';
      appendBullets(list, ['核心：'+parts[1], '辅助：'+parts[2]]);
      wrap.appendChild(tag); wrap.appendChild(list);
      box.appendChild(wrap);
    }
    $('dialogGejue').classList.remove('hidden');
  }
  function closeGejue(){ $('dialogGejue').classList.add('hidden'); }
  $('dialogGejue').addEventListener('click',e=>{ if(e.target===$('dialogGejue')) closeGejue(); });
  $('resultKe').addEventListener('click',e=>{
    // 神煞点击：只加 data 属性、不加样式类，字体/颜色与原来完全一致
    const shaEl=e.target.closest && e.target.closest('[data-sha]');
    if(shaEl){
      const name=shaEl.dataset.sha, text=SHENSHA_INFO[name];
      if(text){
        // 有歌诀/顺口溜：歌诀（或「诀」）段居中，起法与主事左对齐；无歌诀仍整体左对齐
        if(SHENSHA_VERSE.has(name)){
          const m=text.match(/\n(?:起法|主事)：/);
          if(m) openGejue(name,text.slice(0,m.index),true,text.slice(m.index+1));
          else openGejue(name,text,true);
        } else openGejue(name,text,false);
      }
      return;
    }
    // 天干点击（比 data-gj 整行更具体，必须先判断）
    const ganEl=e.target.closest && e.target.closest('[data-gan]');
    if(ganEl){
      const ch=ganEl.dataset.gan, text=GAN_INFO[ch];
      if(text) openGejue(ch,text,false); // 参考三动：左对齐
      return;
    }
    // 神名点击：弹贵神/将神歌诀（行内其他位置留给四位生克主事）
    const row=e.target.closest && e.target.closest('[data-gj]');
    if(row){
      if(!lastResult) return;
      const f=lastResult.result['四位'];
      if(row.dataset.gj==='gui'){
        const g=f['贵神'];
        const name=(g['支']==='丑')?'贵人':(g['全名']||g['简称']);
        const text=J.GUI_GEJUE[g['简称']]||'（暂无该贵神歌诀）';
        // 贵神：歌诀居中 + 彩色标签核心所主（旧【主事】已取消，主事段不再显示）
        openGejue(name,text,true,null,false,J.GUI_CORE[name]||'');
      }else{
        const j=f['将神'], name=J.JIANG_NAMES[j['支']]||j['支'];
        const text=J.JIANG_GEJUE[j['支']]||'（暂无该将神歌诀）';
        // 将神歌诀居中，【主事】段左对齐、与前段空一行
        const m=text.match(/\n\n【主事】/);
        if(m) openGejue(name,text.slice(0,m.index),true,text.slice(m.index+2),true);
        else openGejue(name,text,true);
      }
      return;
    }
    // 四位点击：弹「人元/贵神/将神/地分生克主事」，只列命中关系
    const weiEl=e.target.closest && e.target.closest('[data-wei]');
    if(weiEl){
      if(!lastResult) return;
      const wei=weiEl.dataset.wei, r=lastResult.result, text=weiPopupText(wei,r);
      if(text) openGejue(WEI_TITLE[wei]||wei+'生克主事',text,false);
      return;
    }
    const dong=e.target.closest && e.target.closest('[data-dong]');
    if(dong){
      const name=dong.dataset.dong, info=DONG_INFO[name];
      if(!info) return;
      const isWuDong=['妻动','官动','贼动','财动','鬼动'].indexOf(name)>=0;
      openGejue(name,info.full,isWuDong);
    }
  });

  // 断课参考·入式歌点击：弹「歌诀／解曰／白话」三段
  function openRushi(name){
    if(!lastResult) return;
    const list=lastResult.result['入式歌']||[];
    const hit=list.find(x=>x['歌诀']===name);
    if(!hit) return;
    const jie=hit['解曰']||'', bai=hit['白话']||'';
    if(!jie && !bai) return;
    const text=(jie?'解曰：'+jie:'')+(jie&&bai?'\n\n':'')+(bai?'白话：'+bai:'');
    openGejue(name,text,false);
  }
  $('duankeBody').addEventListener('click',e=>{
    const el=e.target.closest && e.target.closest('[data-rushi]');
    if(el){ openRushi(el.dataset.rushi); }
  });

  // ---------- 课式渲染（干支五行着色，断课参考纯文本） ----------
  // clickable=false 时只着色不加 data-gan：用于起课时间四柱行，天干不弹所主
  function wxSpan(text, clickable){
    let out='';
    for(const ch of text){
      const w=J.GAN_WX[ch]||J.ZHI_WX[ch];
      const isGan=(clickable!==false) && !!GAN_INFO[ch]; // 十天干可点击弹所主
      out+= '<span'+(w?' class="wx-'+w+'"':'')+(isGan?' data-gan="'+ch+'"':'')+'>'+esc(ch)+'</span>';
    }
    return out;
  }
  function col(text){ return esc(text); }
  // 五动：标准古诀全文（每行两句，共四行八句）；三动无歌诀，直接列所主内容
  const DONG_INFO={
    '妻动':{cond:'干克方', full:'妻动于妻妾，官财防损折\n测人人在家，访人人不悦\n外边来索取，卑下有口舌\n论物多翻正，下旁或有缺'},
    '官动':{cond:'神克干', full:'官动利求官，相逢禄位迁\n常人公府事，有位望财难\n合得官中物，休从外处干\n得财防暗损，问病在喉咽'},
    '贼动':{cond:'神克将', full:'贼动内贼生，勾连诈不明\n损财卑幼病，谋望必无成\n架媾奸私意，偷攘婉转移\n卦爻终暗昧，病恐亦非轻'},
    '财动':{cond:'将克神', full:'财动利求财，占官定不谐\n家中人出外，妻妾并身灾\n疾病忧难瘥，营求喜自来\n财物终有损，职位恐多乖'},
    '鬼动':{cond:'方克干', full:'鬼动忧灾怪，官亨人出外\n争讼带他人，乖戾因间外\n口舌共喧争，冤仇皆损害\n痊病物仰合，家宅未安泰'},
    '父母动':{cond:'方生干', full:'方生干为父母动，主文书、书信、职称可得。\n问入职、调动、录取、资质、职称等，主有正式文书下来；\n与聚管吉格并见，能成之象更实；\n落空则文书虚、手续迟，须待出空。'},
    '子孙动':{cond:'干生方', full:'干生方为子孙动，主添人进口、外来财物。'},
    '兄弟动':{cond:'干方同气', full:'干方同气为兄弟动，事在比肩朋友，多争执不成。'}
  };
  // 十天干所主（课式中天干点击弹窗展示，效果参考三动）
  const GAN_INFO={
    '甲':'甲为天福星，宜行恩施惠，成功赏德，吉庆喜美，婚姻可成，升官发财，喜乐康宁，家长、领导、文字、老翁、荣华富贵，金榜题名，旺相一生禄位清闲，眉清目秀富豪称，品德高尚受尊。',
    '乙':'乙为天德星，宜施恩尚德，敛恤抚告，旺相求财有德，交易合成，门户兴旺，受克时盗贼损害，斗讼官司，损车损人伤四肢。',
    '丙':'丙为天威星：宜发号施令，以显雄威，又主暴躁、火光、血光，受克时被外人剑伤或有水灾、烫伤、凶伤、头痛、头晕、斗讼官司、文字争执、忧愁伤残。',
    '丁':'丁为阴火：主烟光、鬼怪、血灾、凶伤、火光伤残，因妇女发生斗讼和牢狱之灾，虚惊及被外人谋害；受克时灾可减轻。',
    '戊':'戊为天武：宜发号施令，受克，外来官讼，家宅损破，究穷及破产，如旺相主先贫后富，出访有得。斗打官司，伤灾、胃病，田宅斗讼及邻居口角，及亲属发生斗打。',
    '己':'己为六合：宜修疆理域，阴私事，得酒食，得阴人田宅，或因田土而斗讼官司，受克主伤身损财。',
    '庚':'庚为天狱：主官灾伤残，凶祸、军人、凶丧、凶死在外，血光，车祸被火克主凶伤残致命。见水土无事，见木主刑狱，斗打事。',
    '辛':'辛为天庭：宜正法治囚，不利吉事，见火主外丧凶事，天灾人祸，伤动骨，被暗箭所伤，有肺病及呼吸道之病，又主更改门户数次，有克时主外贼伤身。',
    '壬':'壬为盗贼：毒药、水灾、伤骨、伤腰、肾病、尿道病、寡妇孤儿、丢失、冤屈、邪淫、奸私、暗昧婚姻、情外有遇。',
    '癸':'癸为积蓄锐气：乞索之物、田宅房屋、斗讼事、水灾伤人、走失四足动物、婚姻斗讼、争婚姻事。'
  };
  // 四位生克所主：点击人元/贵神/将神/地分，只展示本课命中的关系
  const WEI_SHENGKE={
    '人元':[
      {rel:'人元克神',text:'主伤家长、外人谋害、外来斗打及外来口舌'},
      {rel:'人元生神',text:'主外求内，外财可得，外来将财物送于我'},
      {rel:'人元克将',text:'求财不得，常人破财，忧病。将也不是主本身，将阴主妻室'},
      {rel:'人元生将',text:'内外和顺，人将物来送我，或有人干预我'}
    ],
    '贵神':[
      {rel:'神生干',text:'主内求外，我求于人，我将财物送于人，寻人必见，在外名扬四海，威振四方'},
      {rel:'神克干',text:'主犯上，父子不睦，不得祖业，祖父在外凶伤'},
      {rel:'神克将',text:'主损家内财产，求财不得反损财'},
      {rel:'神生将',text:'主夫妻和睦，内外和谐，谋望有成，所谋顺遂，人将财物助我，行人将至'},
      {rel:'神生方',text:'宛转和合，贵人有怜小人之意，更得贵人之力'},
      {rel:'神克方',text:'隔手求财虽难得，事主晚成'}
    ],
    '将神':[
      {rel:'将生干',text:'自己将财与别人，内外和畅，父子亲，夫妇别，富贵之兆，百事有成'},
      {rel:'将克干',text:'喜事重重，求财必得，求名必遂，科举上榜，宣远行'},
      {rel:'将生方',text:'名日天覆，主家内和美，有人助我，财帛有喜，主亲人分别远行，子孙有名利并至高官'},
      {rel:'将克方',text:'主伤小口，小口不安，六畜损失，家宅不宁，财帛破散'},
      {rel:'将克神',text:'主损家长，欠孝顺，财迷心窍'},
      {rel:'将生神',text:'妻贤子孝，贤妻良母，家中妇女掌权，家财兴旺'}
    ],
    '地分':[
      {rel:'方生将',text:'名日地载，家人和合，喜庆富贵，协顺之兆，婚姻喜美，子孝孙贤，子孙在外成才'},
      {rel:'方克将',text:'钱财散失，出外损财，先失后得，又主伤妻，人欲出外失财'},
      {rel:'方生神',text:'内外和合，人广财丰，求事不隔手'},
      {rel:'方克神',text:'出外损财，因隔位相克，故主下犯上，民告官'}
    ]
  };
  const WEI_TITLE={'人元':'人元生克主事','贵神':'贵神生克主事','将神':'将神生克主事','地分':'地分生克主事'};
  const WX_SHENG={木:'火',火:'土',土:'金',金:'水',水:'木'};
  const WX_KE={木:'土',土:'水',水:'火',火:'金',金:'木'};
  const WEI_ALIAS={'人元':'人元','干':'人元','神':'贵神','贵神':'贵神','将':'将神','将神':'将神','方':'地分','地分':'地分'};
  function weiShengkeText(wei,wx){
    const hits=(WEI_SHENGKE[wei]||[]).filter(it=>{
      const m=it.rel.match(/^(.+?)(生|克)(.+)$/);
      if(!m) return false;
      const sub=WEI_ALIAS[m[1]], obj=WEI_ALIAS[m[3]];
      if(sub!==wei||!wx[sub]||!wx[obj]) return false;
      return m[2]==='生' ? WX_SHENG[wx[sub]]===wx[obj] : WX_KE[wx[sub]]===wx[obj];
    }).map(it=>it.rel+'：'+it.text);
    return hits.join('\n');
  }
  // 贵神干支 / 将神干支五行关系：命中才展示
  const GANZHI_SHENGKE={
    '干克支':'自我矛盾，压力大，自卑，不自信，自身损财，不是个好项目，自身财运不好',
    '干生支':'自信，乐天派，贵人多，自身财运好，生财有道，事业顺利，轻而易举',
    '支克干':'做事积极主动，但是劳累，控制欲强',
    '支生干':'付出，自信，主动，花钱多，名声好，气馁，消耗',
    '干支比':'做事磨叽、朋友多、事情平稳、花钱给朋友、五行能量被放大'
  };
  // 四位各自关联的三动五动（按动象条件精确匹配，纯文本展示不挂点击）
  const WEI_DONG_COND={
    '人元':{'五动':['干克方','神克干','方克干'],'五动天干':['神干克人元'],'三动':['方生干','干生方','干方同气']},
    '贵神':{'五动':['神克干','神克将','将克神'],'五动天干':['神干克将干','将干克神干','神干克人元'],'三动':[]},
    '将神':{'五动':['神克将','将克神'],'五动天干':['神干克将干','将干克神干'],'三动':[]},
    '地分':{'五动':['干克方','方克干'],'五动天干':[],'三动':['方生干','干生方','干方同气']}
  };
  function weiGanzhiText(wei,f){
    if(wei!=='贵神'&&wei!=='将神') return '';
    const obj=f[wei], gan=obj['干']||(obj['干支']||'').substring(0,1), zhi=obj['支'];
    const a=J.GAN_WX[gan], b=J.ZHI_WX[zhi];
    if(!a||!b) return '';
    let rel='干支比';
    if(WX_KE[a]===b) rel='干克支';
    else if(WX_SHENG[a]===b) rel='干生支';
    else if(WX_KE[b]===a) rel='支克干';
    else if(WX_SHENG[b]===a) rel='支生干';
    return rel+'：'+GANZHI_SHENGKE[rel];
  }
  function weiDongText(wei,r){
    const d=r['动象']||{}, parts=[];
    [['五动','五动'],['五动天干','五动(天干)'],['三动','三动']].forEach(([key,label])=>{
      const allow=(WEI_DONG_COND[wei]||{})[key]||[];
      const names=(d[key]||[]).filter(x=>{
        const m=String(x).match(/\(([^)]+)\)/);
        return m && allow.indexOf(m[1])>=0;
      }).map(x=>String(x).split('(')[0]);
      if(names.length) parts.push(label+'：'+names.join('、'));
    });
    return parts.join('\n');
  }
  function weiPopupText(wei,r){
    const w=r['旺衰'], wx={};
    ['人元','贵神','将神','地分'].forEach(k=>wx[k]=w[k]['五行']);
    const lines=[], sk=weiShengkeText(wei,wx);
    if(sk) lines.push(sk);
    const gz=weiGanzhiText(wei,r['四位']);
    if(gz) lines.push(gz);
    const dong=weiDongText(wei,r);
    if(dong) { if(lines.length) lines.push(''); lines.push(dong); }
    return lines.join('\n');
  }
  // 有歌诀/顺口溜的神煞：歌诀段居中，「起法」「主事」段左对齐
  const SHENSHA_VERSE=new Set(['飞符','劫煞','五鬼','丧门','天罗','地网','禄倒','马倒']);
  // 课内神煞弹窗文案：有歌诀的列歌诀，其余列「起法/诀/主事」
  const SHENSHA_INFO={
    '飞符':"若说飞符日上推，便于甲巳乙辰知\n丁寅丙卯须当起，戊丑己午庚未期\n壬酉辛申癸戌上，其神一干上居之\n倘遇斯辰同一位，居然横祸有危疑\n主事：行人道路凶，损车损财，盗侵人害，横祸危疑",
    '五鬼':"甲己巳午癸未存，乙庚寅卯守黄昏\n丙辛子丑来冲位，丁壬戌亥墓临门\n戊癸忌占申西位，若逢辰土道路区\n主事：主出行办事损财、损车、车祸等，逢月建旺相主凶恶之神，须以君子问之为吉，小人问之则祸",
    '丧门':"正五九当未，二六十辰推\n三七十一丑，四八腊戌知\n主事：死丧、孝服、病灾；看临何位定内外孝，占病不宜",
    '天罗':"日前一辰为天罗，对冲地网更无他\n若加年月日辰上，囚讼灾殃病必多\n主事：牢狱官司、失物难还、行人不通；冲破则通",
    '地网':"日前一辰为天罗，对冲地网更无他\n若加年月日辰上，囚讼灾殃病必多\n主事：牢狱官司、失物难还、行人不通；冲破则通",
    '天旋':"起法（支组法）：课内外戌、亥两支同现即天旋（天罗），居西北乾位天门，六阴之终\n主事：迷惑、晕头转向、出行难归、是非纠缠；用爻临之尤验，逢冲破空则解\n注：与「日前一辰」起例法并存，断课须声明口径，勿混算成一条",
    '地结':"起法（支组法）：课内外辰、巳两支同现即地结（地网），居东南巽位地户，六阳之终\n主事：结滞、牵绊阻滞、难伸展；用爻临之尤验，逢冲破空则解\n注：与「日前一辰」起例法并存，断课须声明口径，勿混算成一条",
    '禄倒':"诀：禄倒入课官职损，办事难成无功名\n起法：太岁年干——甲卯、乙辰、丙戊午、丁己未、庚酉、辛戌、壬子、癸丑；如甲年起课见卯\n主事：官职损、办事难成、无功名",
    '马倒':"诀：马倒主事多不顺，多病灾\n起法：太岁年支三合——寅午戌见酉、申子辰见卯、巳酉丑见子、亥卯未见午；如寅年起课见酉\n主事：病灾、不顺",
    '驿马':"起法：日支三合——寅午戌见申，申子辰见寅，巳酉丑见亥，亥卯未见巳\n主事：出行、迁职、变动、消息快；旺相更速，受克则滞",
    '天马':"起法：月支——正七午、二八申、三九戌、四十子、五十一寅、六十二辰\n主事：事速、逃亡远去、失物难寻；本身无吉凶",
    '劫煞':"劫煞君子权在手，政法军令和头领\n狠毒服众会指挥，常人凶伤有官司\n起法：日支三合中墓库后一位（只会是寅申巳亥）——寅午戌见亥，申子辰见巳，巳酉丑见寅，亥卯未见申\n主事：课中见，有大权、官禄法令、政法军权头领、领导权和指挥才能，狠毒能服众。常人主伤灾，凶灾，斗打凶伤，他人谋害，产生官司",
    '天德':"起法：月——正丁、二申庚、三壬、四辛、五亥癸、六甲、七癸、八寅甲、九丙、十乙、子巳、丑庚\n主事：逢凶化吉、课无忧患",
    '月德':"起法：月支三合——寅午戌见丙，亥卯未见甲，申子辰见壬，巳酉丑见庚\n主事：和睦顺达、化凶为吉",
    '天德合':"起法：月——正壬、二乙、三丁、四丙、五丁、六己、七戊、八己、九辛、十庚、十一辛、十二乙（天德之干合）\n主事：吉，次天德，解灾吉庆",
    '月德合':"起法：月支三合——寅午戌见辛，亥卯未见己，申子辰见丁，巳酉丑见庚（月德之合）\n主事：和合解忧，次月德",
    '天医':"起法：月支起戌顺行——正月戌、二月亥、三月子、四月丑\n主事：占病危中有安、九死一生",
    '地医':"起法：天医对冲之辰\n主事：医药、医治之力；占病参看",
    '生气':"起法：正月子、二月丑顺行十二位\n主事：绝处逢生、凶变吉",
    '死气':"起法：生气对冲之辰\n主事：事体已尽、凶象难回",
    '六甲':"起法：课中三干（人元、神干、将干）见甲\n主事：和合喜庆、不测之喜",
    '六丁':"起法：课中三干见丁\n主事：门户不安、虚惊火光",
    '天喜':"起法：春戌亥子、夏丑寅卯、秋辰巳午、冬未申酉；月支在季内第几位就取季组第几位为真，余两支为假\n主事：真主喜庆、婚姻进财、升学参军；假主不喜、空喜或他人有喜与己无关；逢冲破空亡则喜不成",
    '真天喜':"起法：春寅月戌、卯月亥、辰月子；夏巳月丑、午月寅、未月卯；秋申月辰、酉月巳、戌月午；冬亥月未、子月申、丑月酉\n主事：喜庆、婚姻进财、酒食宴会添人口、升学参军；贵神见喜在外，将神见喜在内；外生内喜从外来，内生外喜从内出；逢冲破空亡则喜不成",
    '假天喜':"起法：季组三支中除当月真天喜外的余两支（如春寅月亥子、卯月戌子、辰月戌亥）\n主事：不喜、空欢喜一场，或主他人有喜事与己无关",
    '桃花':"起法：日支三合——寅午戌见卯，申子辰见酉，巳酉丑见午，亥卯未见子\n主事：情感姻缘人际；吉则人缘，凶则酒色",
    '四丘':"起法：季——春丑、夏辰、秋未、冬戌\n主事：丘库为囚死之地，主坟墓、丧事、争讼田土；问病主凶",
    '地煞':"起法：日支三合劫煞再前五辰（如寅午戌劫煞亥，前五辰为辰）\n主事：阻隔不通、行人不到、失物可寻、求财办事不顺",
    '吊客':"起法：年支后二辰（年支-2）\n主事：病灾、孝服、凶",
    '病符':"起法：年支后一辰（年支-1）\n主事：疾病、旧病复发",
    '飞廉':"起法：月——正戌、二巳、三午、四未、五申、六酉、七辰、八亥、九子、十丑、十一寅、十二卯\n主事：非常之事、惊或喜、来得急速、行人立至",
    '灾煞':"起法：日支三合——寅午戌见子，申子辰见午，巳酉丑见卯，亥卯未见酉（劫煞前一位，又名白虎煞）\n主事：血光、横死、重病，大凶",
    '截命灾煞':"起法：日干——甲己申酉、乙庚午未、丙辛辰巳、丁壬寅卯、戊癸子丑\n主事：谋事中途夭折、生产阻隔，不宜占病",
    '丧车':"起法：季——春酉、夏子、秋卯、冬午\n主事：病死之兆，克人元尤凶",
    '天赦':"起法：春戊寅、夏甲午、秋戊申、冬甲子；干支须同时见于课内六字\n主事：皇恩赦免，解刑禁危难，诸事皆利",
  };
  // 贵神/将神行是否可点：整行点击弹对应歌诀
  function renderKe(r){
    const p=r['四柱'], f=r['四位'], w=r['旺衰'];
    const yy={'阳':'+','阴':'-'};
    const kong=new Set(r['旬空']||[]), big=new Set(r['四大空亡']||[]);
    const nw=w['人元']['课内旺行'];
    const bigShort=({ '庚辛申酉':'金','壬癸亥子':'水' })[r['四大空亡'].join('')] || (r['四大空亡'].join('、')||'无');
    function mark(text){
      const tags=[];
      if([...text].some(c=>kong.has(c))) tags.push('空');
      if([...text].some(c=>big.has(c))) tags.push('大空（'+bigShort+'）');
      return tags.length?'<span class="kong">'+tags.join(' ')+'</span>':'';
    }
    function yySym(v){ return (v==='阳'||v==='+')?'+':'-'; }
    // 固定点位：9 列网格。核心干支两字拆开：天干落 c-gan，地支落 c-zhi；
    // 人元/地分只有单字，天干格留空、字落 c-zhi，与贵神支、将神支、地分同一竖列。
    function line(label,gan,zhi,shen,yin,wxv,wang,isYong,kongMark,gj,wei){
      // 点击分区：标签→生克主事；天干→天干信息；地支/神名→神将歌诀
      const gzAttr=gj?' data-gj="'+col(gj)+'"':'';
      return '<div class="ke-line">'+
        '<span class="c-label" data-wei="'+col(wei)+'">'+col(label+'：')+'</span>'+
        '<span class="c-gan ke-strong">'+(gan?wxSpan(gan):'')+'</span>'+
        '<span class="c-zhi ke-strong"'+gzAttr+'>'+wxSpan(zhi)+'</span>'+
        '<span class="c-shen"'+gzAttr+'>'+col(shen)+'</span>'+
        '<span class="c-yong">'+(isYong?'<span class="ke-strong">用</span>':'')+'</span>'+
        '<span class="c-yy">'+yySym(yin)+'</span>'+
        '<span class="c-wx">'+col(wxv)+'</span>'+
        '<span class="c-wang">'+wang+'</span>'+
        '<span class="c-mark">'+mark(kongMark)+'</span>'+
        '</div>';
    }
    const yw=r['用爻']['位置'];
    const L=[];
    // 四柱行：干支与「年月日时」均加粗，禁止换行；起课时间天干不弹所主，仅着色
    L.push('<div class="ke-pillars"><span class="ke-strong">'+wxSpan(p['年'],false)+'年 '+wxSpan(p['月'],false)+'月 '+wxSpan(p['日'],false)+'日 '+wxSpan(p['时'],false)+'时</span></div>');
    // 空亡行：旬空支、四大空亡五行、月将、课内旺行标红，禁止换行
    L.push('<div class="ke-kong-row">空亡:'+(r['旬空'].length?'<span class="kong">'+esc(r['旬空'].join('、'))+'</span>':'无')+
      ' / 四大空亡:'+(bigShort!=='无'?'<span class="kong">'+esc(bigShort)+'</span>':'无')+
      ' / 月将:'+'<span class="kong">'+esc(r['月将']['支'])+'</span>'+
      ' / 课内:'+'<span class="kong">'+esc(nw)+'旺</span>'+'</div>');
    L.push('<div class="ke-spacer"></div>');
    // 人元：单字，天干格空；贵神落丑（天乙贵人）显示为「贵人」
    L.push(line('人元','',f['人元'],'',J.GAN_YY[f['人元']],w['人元']['五行'],w['人元']['旺衰'],yw==='人元',f['人元'],null,'人元'));
    const guiShen = f['贵神']['支']==='丑' ? '贵人' : (f['贵神']['全名']||f['贵神']['简称']);
    L.push(line('贵神',f['贵神']['干'],f['贵神']['支'],guiShen,f['贵神']['阴阳'],w['贵神']['五行'],w['贵神']['旺衰'],yw==='贵神',f['贵神']['干支'],'gui','贵神'));
    L.push(line('将神',f['将神']['干'],f['将神']['支'],J.JIANG_NAMES[f['将神']['支']]||'',J.ZHI_YY[f['将神']['支']],w['将神']['五行'],w['将神']['旺衰'],yw==='将神',f['将神']['干支'],'jiang','将神'));
    L.push(line('地分','',f['地分'],'',J.ZHI_YY[f['地分']],w['地分']['五行'],w['地分']['旺衰'],yw==='地分',f['地分'],null,'地分'));
    L.push('<div class="ke-spacer"></div>');
    ['人煞','贵煞','将煞','地煞'].forEach(wei=>{
      const vals=r['神煞分位'][wei]||[];
      // 神煞名可点击弹歌诀：只用 data-sha 挂事件，不加 class/样式，字号颜色下划线一律不变
      const items=vals.map(x=>'<span data-sha="'+col(x)+'">'+col(x)+'</span>').join('、');
      L.push('<div>'+col(wei+'：')+items+'</div>'); // 无神煞则留空，不写「无」
    });
    L.push('<div class="ke-spacer"></div>');
    // 五动/三动：只显示动名（不带括号说明），动名可点击弹歌诀与所主
    const dongLine=(label,arr)=>{
      const items=arr.length?arr.map(x=>{
        const name=x.split('(')[0], cond=x.match(/\(([^)]+)\)/);
        return '<span class="dong-link" data-dong="'+col(name)+'"'+(cond?' data-dong-cond="'+col(cond[1])+'"':'')+'>'+col(name)+'</span>';
      }).join('、'):'无';
      return '<div>'+col(label)+'：'+items+'</div>';
    };
    L.push(dongLine('五动',r['动象']['五动']));
    const wdg=r['动象']['五动天干']||[];
    if(wdg.length) L.push(dongLine('五动(天干)',wdg));
    L.push(dongLine('三动',r['动象']['三动']));
    return L.join('');
  }

  // 断课参考：独立模块，默认折叠（用爻/入式歌/格局/聚管）
  function renderDuanke(r){
    const yw=r['用爻']['位置'];
    const L=[];
    L.push('<div>'+col('用爻：'+yw+'（'+r['用爻']['rule']+'）')+'</div>');
    const rushi=r['入式歌']||[];
    const mainR=rushi.filter(x=>(x['层']||'主')==='主'), ganR=rushi.filter(x=>x['层']==='天干');
    if(mainR.length){ L.push('<div>'+col('入式歌：')+'</div>'); mainR.forEach(x=>L.push('<div class="rushi-line" data-rushi="'+esc(x['歌诀'])+'">'+col('· '+x['歌诀'])+'</div>')); }
    if(ganR.length){ L.push('<div>'+col('入式歌·天干：')+'</div>'); ganR.forEach(x=>L.push('<div class="rushi-line" data-rushi="'+esc(x['歌诀'])+'">'+col('· '+x['歌诀'])+'</div>')); }
    if(r['格局'] && r['格局'].length){
      L.push('<div>'+col('格局：')+'</div>');
      r['格局'].forEach(g=>L.push('<div>'+col('· '+g['格局']+'：'+g['依据']+'，'+g['主断'])+'</div>'));
    }
    const jg=r['五行聚管'];
    if(jg && jg['主断'] && jg['主断'].indexOf('古诀未载')<0)
      L.push('<div>'+col('五行聚管：'+jg['组合']+'（'+jg['依据']+'）：'+jg['主断'])+'</div>');
    return L.join('');
  }

  // ---------- 记录信息 ----------
  function renderRecordInfo(){
    const n=getNotes();
    $('recordSummary').textContent=noteSummary(n);
    $('recordFeedback').value=n.feedback||'';
    $('recordDuanke').value=n.duanke||'';
  }
  function saveRecordNotes(){
    const n={feedback:$('recordFeedback').value, duanke:$('recordDuanke').value};
    setNotes(n);
    if(currentRecordId){
      const rec=records.find(x=>x.id===currentRecordId);
      if(rec){ rec.feedback=n.feedback; rec.duanke=n.duanke; save(K_RECORDS,records); }
    }
    $('recordSummary').textContent=noteSummary(n);
  }
  $('recordHead').addEventListener('click',()=>{
    const card=$('recordCard');
    const open=card.classList.toggle('open');
    $('recordBody').classList.toggle('hidden',!open);
    $('recordArrow').textContent=open?'▴':'▾';
  });
  $('recordSave').addEventListener('click',()=>{ saveRecordNotes(); toast('记录已保存'); });
  ['recordFeedback','recordDuanke'].forEach(id=>$(id).addEventListener('change',saveRecordNotes));

  // ---------- 保存课式 ----------
  function saveRecord(){
    if(!lastResult){ toast('请先排盘'); return; }
    const g=groups.find(x=>x.id===st.groupId)||groups[0];
    const n=getNotes();
    const rec={
      id:'r_'+Date.now(), gid:g.id, gname:g.name,
      question:ctx.question, time:ctx.time, difeng:ctx.difeng,
      boundary:boundaryText(), yuejiang:ctx.yuejiang, daynight:DN_LABEL[ctx.daynight],
      benming:ctx.benming, gender:ctx.gender,
      opts:lastResult.opts,
      keText:J.fmtText(lastResult.result),
      feedback:n.feedback||'', duanke:n.duanke||'',
      created:Date.now()
    };
    records.unshift(rec); save(K_RECORDS,records);
    currentRecordId=rec.id; updateQCount();
    toast('已保存到分组「'+g.name+'」');
  }
  $('saveBtn').addEventListener('click',saveRecord);
  $('saveToGroupBtn').addEventListener('click',saveRecord);

  // ---------- 档案页 ----------
  // 档案分组筛选弹窗：列出全部分组，点选后筛选
  function openArchiveGroupPick(){
    $('archiveGroupList').innerHTML=groups.map(g=>
      '<button class="move-group-item'+(g.id===st.archiveGroup?' on':'')+'" data-ag="'+g.id+'">'+esc(g.name)+(g.id===st.archiveGroup?' ✓':'')+'</button>').join('');
    $('archiveGroupList').querySelectorAll('.move-group-item').forEach(b=>b.addEventListener('click',()=>{
      st.archiveGroup=b.dataset.ag; closeAll(); renderArchive();
    }));
    openDialog('dialogArchiveGroup');
  }
  // 档案搜索弹窗
  function openArchiveSearch(){
    $('archiveSearchInput').value=st.archiveQuery;
    openDialog('dialogArchiveSearch');
    setTimeout(()=>{ try{ $('archiveSearchInput').focus(); }catch(e){} },50);
  }
  // 档案排序弹窗
  function openArchiveSort(){
    const opts=[['created','创建时间'],['paipan','排盘时间']];
    $('archiveSortCurrent').textContent='当前：'+(st.archiveSort==='paipan'?'排盘时间':'创建时间');
    $('archiveSortList').innerHTML=opts.map(([v,label])=>
      '<button class="sort-option'+(st.archiveSort===v?' on':'')+'" data-sv="'+v+'">'+label+'</button>').join('');
    $('archiveSortList').querySelectorAll('.sort-option').forEach(b=>b.addEventListener('click',()=>{
      st.archiveSort=b.dataset.sv; lsSet('jkj_archive_sort',st.archiveSort);
      closeAll(); renderArchive(); toast('已按'+(st.archiveSort==='paipan'?'排盘时间':'创建时间')+'排序');
    }));
    openDialog('dialogArchiveSort');
  }

  // ---------- 设置页 ----------
  $('settingsBack').addEventListener('click',()=>showPage('archive'));
  $('settingGroup').addEventListener('click',()=>showPage('groupmanage'));
  $('settingTransfer').addEventListener('click',()=>openDialog('dialogTransfer'));

  // ---------- 导入/导出（设置页）----------
  // 导出：把 groups/records/notes 打成 JSON 触发下载（原生 WebView 落到下载目录）。
  $('transferExport').addEventListener('click',()=>{
    try{
      const data={app:'jkj',version:1,exportedAt:new Date().toISOString(),groups:groups,records:records,notes:notes};
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      const d=new Date();
      a.href=url; a.download='金口诀档案_'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'_'+pad(d.getHours())+pad(d.getMinutes())+'.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      closeAll(); toast('已导出到下载目录');
    }catch(e){ toast('导出失败：'+e.message); }
  });
  // 导入：隐藏 file input，读取 JSON 后合并档案/分组。
  $('transferImport').addEventListener('click',()=>{
    let inp=$('transferFileInput');
    if(!inp){
      inp=document.createElement('input'); inp.type='file'; inp.id='transferFileInput';
      inp.accept='application/json,.json'; inp.style.display='none';
      document.body.appendChild(inp);
      inp.addEventListener('change',()=>{
        const f=inp.files&&inp.files[0]; inp.value='';
        if(!f) return;
        const rd=new FileReader();
        rd.onload=()=>{
          try{
            const data=JSON.parse(rd.result);
            const incoming=Array.isArray(data.records)?data.records:(Array.isArray(data.archives)?data.archives:null);
            if(!incoming) throw new Error('文件缺少 records');
            // 按 id 去重合并：已有 id 保留原档，新 id 追加。
            const ids=new Set(records.map(r=>r.id));
            let added=0;
            incoming.forEach(r=>{ if(r&&r.id&&!ids.has(r.id)){ records.push(r); ids.add(r.id); added++; } });
            if(Array.isArray(data.groups)){
              const gids=new Set(groups.map(g=>g.id));
              data.groups.forEach(g=>{ if(g&&g.id&&!gids.has(g.id)){ groups.push(g); gids.add(g.id); } });
            }
            save(K_RECORDS,records); save(K_GROUPS,groups);
            updateQCount(); renderGroups(); closeAll();
            toast('已导入 '+added+' 条档案');
          }catch(e){ toast('导入失败：'+e.message); }
        };
        rd.readAsText(f,'utf-8');
      });
    }
    inp.click();
  });

  // ---------- 档案分组管理页 ----------
  let groupEditId=null, groupDeleteId=null, groupDragBound=false;
  function renderGroupManage(){
    const list=$('groupManageList');
    const custom=groups.filter(g=>g.id!=='g_all');
    if(!custom.length){ list.innerHTML='<div class="empty-tip">暂无分组<br><small>点下方 ＋ 新增分组</small></div>'; return; }
    list.innerHTML=custom.map(g=>
      '<div class="gm-item swipe-item" data-gid="'+g.id+'">'+
        '<div class="swipe-actions">'+
          '<button class="swipe-edit" data-act="edit" aria-label="编辑"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'+
          '<button class="swipe-del" data-act="del" aria-label="删除"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg></button>'+
        '</div>'+
        '<div class="gm-card"><span class="gm-name">'+esc(g.name)+'</span><span class="gm-handle" aria-label="拖动排序">⠿</span></div>'+
      '</div>').join('');
    bindGroupSwipe();
    bindGroupDrag();
  }
  // 分组项左划：复用档案页手势，露出编辑/删除
  function bindGroupSwipe(){
    $('groupManageList').querySelectorAll('.gm-item').forEach(item=>{
      const front=item.querySelector('.gm-card');
      let sx=0,sy=0,dx=0,dragging=false,decided=false,horizontal=false,opened=false;
      const start=(x,y)=>{ sx=x; sy=y; dx=0; dragging=true; decided=false; horizontal=false; };
      const move=(x,y,ev)=>{
        if(!dragging) return;
        const ddx=x-sx,ddy=y-sy;
        if(!decided&&(Math.abs(ddx)>8||Math.abs(ddy)>8)){ decided=true; horizontal=Math.abs(ddx)>Math.abs(ddy); }
        if(!horizontal) return;
        if(ev&&ev.cancelable) ev.preventDefault();
        const base=opened?-128:0; let t=base+ddx;
        if(t>0)t=0; if(t<-128)t=-128;
        front.style.transition='none'; front.style.transform='translateX('+t+'px)'; dx=t;
      };
      const end=()=>{
        if(!dragging) return; dragging=false; front.style.transition='';
        if(horizontal){ const shouldOpen=dx<-64; opened=shouldOpen; item.classList.toggle('open',shouldOpen); front.style.transform=''; }
        else front.style.transform='';
      };
      front.addEventListener('touchstart',e=>{ if(e.target.closest('.gm-handle'))return; start(e.touches[0].clientX,e.touches[0].clientY); },{passive:true});
      front.addEventListener('touchmove',e=>move(e.touches[0].clientX,e.touches[0].clientY,e),{passive:false});
      front.addEventListener('touchend',end); front.addEventListener('touchcancel',end);
      front.addEventListener('mousedown',e=>{ if(e.target.closest('.gm-handle'))return; start(e.clientX,e.clientY); });
      window.addEventListener('mousemove',e=>{ if(dragging) move(e.clientX,e.clientY); });
      window.addEventListener('mouseup',end);
      item.querySelectorAll('.swipe-actions button').forEach(b=>b.addEventListener('click',e=>{
        e.stopPropagation();
        const gid=item.dataset.gid;
        opened=false; item.classList.remove('open'); front.style.transform='';
        if(b.dataset.act==='edit'){
          const g=groups.find(x=>x.id===gid); if(!g) return;
          groupEditId=gid; $('groupEditInput').value=g.name; openDialog('dialogGroupEdit');
        }else{
          groupDeleteId=gid;
          const g=groups.find(x=>x.id===gid);
          document.querySelector('#dialogGroupDelete .ios-dlg-text').textContent='仅删除分组「'+(g?g.name:'')+'」，组内的档案会保留并移到「全部」。';
          openDialog('dialogGroupDelete');
        }
      }));
    });
  }
  // 分组拖拽排序（标准手感）：整行纵向拖动即可排序，横向滑动仍是左滑；
  // 被拖卡片浮起跟手，列表留出虚线占位框显示落点，松手落框并保存。与原生版交互一致。
  function bindGroupDrag(){
    const list=$('groupManageList');
    if(groupDragBound) return;
    groupDragBound=true;
    let dragEl=null, ph=null, startX=0, startY=0, offX=0, offY=0, moved=false;
    let pending=null; // {x,y,target}：已按下、尚未判定方向

    const begin=(x,y,target)=>{
      const item=target.closest('.gm-item');
      if(!item) return false;
      const r=item.getBoundingClientRect();
      dragEl=item; moved=false;
      startX=x; startY=y; offX=x-r.left; offY=y-r.top;
      // 若该项正处于左滑打开状态，先复位，避免卡片带着位移浮起
      item.classList.remove('open');
      const card=item.querySelector('.gm-card');
      if(card){ card.style.transform=''; card.style.transition=''; }

      // 占位框：高度与原项一致，放在原位置，明确「松手落这里」
      ph=document.createElement('div');
      ph.className='gm-drop-ph';
      ph.style.height=r.height+'px';
      list.insertBefore(ph,item);

      // 被拖卡片脱离列表、固定定位浮起跟手
      item.classList.add('dragging');
      item.style.position='fixed';
      item.style.width=r.width+'px';
      item.style.left=r.left+'px';
      item.style.top=r.top+'px';
      item.style.margin='0';
      return true;
    };
    const drag=(x,y,e)=>{
      if(!dragEl) return;
      if(!moved && Math.abs(x-startX)+Math.abs(y-startY)<4) return;
      moved=true;
      if(e&&e.cancelable) e.preventDefault();
      dragEl.style.left=(x-offX)+'px';
      dragEl.style.top=(y-offY)+'px';
      // 占位框跟随指针换到目标项的上/下半区（排除被拖卡片本身）
      const others=[...list.querySelectorAll('.gm-item')].filter(it=>it!==dragEl);
      const over=others.find(it=>{const b=it.getBoundingClientRect();return y>=b.top&&y<=b.bottom;});
      if(over){
        const b=over.getBoundingClientRect();
        if(y<(b.top+b.bottom)/2){ if(ph.nextElementSibling!==over) list.insertBefore(ph,over); }
        else { if(over.nextElementSibling!==ph) list.insertBefore(ph,over.nextElementSibling); }
      }else if(y<list.getBoundingClientRect().top){ const f=list.firstElementChild; if(f&&f!==ph) list.insertBefore(ph,f); }
      else if(list.lastElementChild!==ph){ list.appendChild(ph); }
    };
    const finish=()=>{
      pending=null;
      if(!dragEl) return;
      const wasMoved=moved;
      // 卡片落回占位框位置，清理浮起样式
      list.insertBefore(dragEl,ph);
      dragEl.classList.remove('dragging');
      dragEl.style.position=''; dragEl.style.width=''; dragEl.style.left='';
      dragEl.style.top=''; dragEl.style.margin='';
      ph.remove();
      dragEl=null; ph=null; moved=false;
      if(!wasMoved){ renderGroupManage(); return; }
      const order=[...list.querySelectorAll('.gm-item')].map(it=>it.dataset.gid);
      groups.sort((a,b)=>{
        if(a.id==='g_all') return -1; if(b.id==='g_all') return 1;
        return order.indexOf(a.id)-order.indexOf(b.id);
      });
      save(K_GROUPS,groups); renderGroups(); renderGroupManage();
    };

    const handleOf=t=>t&&t.closest?t.closest('.gm-handle'):null;
    const cardOf=t=>t&&t.closest?t.closest('.gm-card'):null;

    // 按下：手柄立即进入拖动（touch-action:none，不会被页面滚动抢走）；
    // 卡片其它位置先按住不放，等移动方向判定后再决定是拖动排序还是交给左滑。
    const press=(x,y,target,e)=>{
      if(target.closest('.swipe-actions')) return;
      const h=handleOf(target);
      if(h){ if(e&&e.cancelable) e.preventDefault(); begin(x,y,h); return; }
      const c=cardOf(target); if(!c) return;
      pending={x:x,y:y,target:c};
    };
    // 移动：判定方向。纵向 → 接管为拖动排序（先阻止页面滚动）；横向 → 交回左滑手势。
    // 若事件已不可取消（浏览器已接管为页面滚动），则放弃拖动，避免又滚又拖。
    const movePending=(x,y,e)=>{
      if(!pending) return;
      const dx=x-pending.x, dy=y-pending.y;
      if(Math.abs(dx)<=8&&Math.abs(dy)<=8) return;
      if(Math.abs(dy)>Math.abs(dx)){
        if(e&&e.cancelable){
          e.preventDefault();
          const p=pending; pending=null;
          if(begin(p.x,p.y,p.target)) drag(x,y,e);
        }else pending=null;
      }else pending=null;
    };

    list.addEventListener('touchstart',e=>{
      if(!e.touches[0]) return;
      press(e.touches[0].clientX,e.touches[0].clientY,e.target,e);
    },{passive:false});
    list.addEventListener('mousedown',e=>{
      press(e.clientX,e.clientY,e.target,e);
      if(!pending&&!dragEl) e.preventDefault();
    });
    window.addEventListener('touchmove',e=>{
      if(!e.touches[0]) return;
      const x=e.touches[0].clientX, y=e.touches[0].clientY;
      if(dragEl){ drag(x,y,e); return; }
      movePending(x,y,e);
    },{passive:false});
    window.addEventListener('touchend',finish);
    window.addEventListener('touchcancel',finish);
    window.addEventListener('mousemove',e=>{
      if(dragEl){ drag(e.clientX,e.clientY,e); return; }
      movePending(e.clientX,e.clientY,e);
    });
    window.addEventListener('mouseup',finish);
  }
  $('groupManageBack').addEventListener('click',()=>showPage('settings'));
  $('groupManageAdd').addEventListener('click',()=>{
    groupFrom='groupmanage'; $('groupInput').value=''; openDialog('dialogGroup');
  });
  // 编辑分组确定
  $('groupEditConfirm').addEventListener('click',()=>{
    const name=$('groupEditInput').value.trim();
    if(!name){ toast('请输入分组名称'); return; }
    if(name.length>4){ toast('最多4个字'); return; }
    if(groups.some(g=>g.id!==groupEditId&&g.name===name)){ toast('分组已存在'); return; }
    const g=groups.find(x=>x.id===groupEditId);
    if(g){ g.name=name; save(K_GROUPS,groups);
      // 同步已归档档案的组名
      records.forEach(r=>{ if(r.gid===g.id) r.gname=name; }); save(K_RECORDS,records);
      renderGroups(); renderArchive(); renderGroupManage(); toast('已修改分组');
    }
    closeAll();
  });
  // 删除分组确定：只删分组，组内档案移到「全部」
  $('groupDeleteConfirm').addEventListener('click',()=>{
    const g=groups.find(x=>x.id===groupDeleteId);
    if(g){
      groups=groups.filter(x=>x.id!==groupDeleteId);
      records.forEach(r=>{ if(r.gid===groupDeleteId){ r.gid='g_all'; r.gname='全部'; } });
      if(st.groupId===groupDeleteId) st.groupId='g_all';
      if(st.archiveGroup===groupDeleteId) st.archiveGroup='g_all';
      save(K_GROUPS,groups); save(K_RECORDS,records);
      renderGroups(); renderArchive(); renderGroupManage(); updateQCount();
      toast('已删除分组「'+g.name+'」');
    }
    closeAll();
  });

  function renderArchive(){
    updateQCount();
    // 分组双交互：横向胶囊快速点选 + 右侧胶囊弹窗查看
    const curG=groups.find(g=>g.id===st.archiveGroup)||groups[0];
    $('archiveGroupPickName').textContent=curG?curG.name:'全部';
    const bar=$('archiveGroupScroll');
    if(bar){
      bar.innerHTML=groups.map(g=>
        '<button class="group-chip'+(g.id===st.archiveGroup?' on':'')+'" data-gid="'+g.id+'">'+esc(g.name)+'</button>'
      ).join('');
      bar.querySelectorAll('.group-chip').forEach(b=>b.addEventListener('click',()=>{
        st.archiveGroup=b.dataset.gid; renderArchive();
      }));
    }

    // 筛选：分组 + 搜索关键词（匹配占问/分组名/课式文本）
    let list=records.filter(r=>st.archiveGroup==='g_all'||r.gid===st.archiveGroup);
    if(st.archiveQuery){
      const q=st.archiveQuery.toLowerCase();
      list=list.filter(r=>((r.question||'')+' '+(r.gname||'')+' '+(r.keText||'')+' '+(r.time||'')).toLowerCase().indexOf(q)>=0);
    }
    // 排序：created=创建时间（保存时刻）/ paipan=排盘时间（起课时刻），均倒序；旧记录无 created 时用时间字符串兜底
    list=list.slice().sort((a,b)=>{
      if(st.archiveSort==='paipan') return String(b.time||'').localeCompare(String(a.time||''));
      return (b.created||0)-(a.created||0);
    });
    // 需求4：不再展示「共 X 条」
    if(!list.length){ $('archiveList').innerHTML='<div class="empty-tip">暂无课式<br><small>排盘后点击「保存」即可归档</small></div>'; return; }
    $('archiveList').innerHTML=list.map(r=>
      '<div class="swipe-item" data-id="'+r.id+'">'+
        '<div class="swipe-actions">'+
          '<button class="swipe-edit" data-act="edit" aria-label="编辑"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'+
          '<button class="swipe-del" data-act="del" aria-label="删除"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg></button>'+
        '</div>'+
        '<div class="archive-item">'+
          '<div class="ai-title"><span class="ai-q">'+esc(r.question||'（未填写占问）')+'</span><button class="ai-tag" data-act="group" aria-label="切换分组">'+esc(r.gname)+' <span class="ai-tag-caret">▾</span></button></div>'+
          '<div class="ai-meta">'+esc(r.time)+' · 地分'+esc(r.difeng)+' · '+esc(r.boundary)+(r.yuejiang?'·'+esc(r.yuejiang):'')+'</div>'+
        '</div>'+
      '</div>').join('');
    bindSwipeItems();
  }
  // 档案项左滑编辑/删除：触摸与鼠标拖拽顺滑，右滑恢复原样
  function bindSwipeItems(){
    $('archiveList').querySelectorAll('.swipe-item').forEach(item=>{
      const front=item.querySelector('.archive-item');
      let sx=0, sy=0, dx=0, dragging=false, decided=false, horizontal=false, opened=false;
      const start=(x,y)=>{ sx=x; sy=y; dx=0; dragging=true; decided=false; horizontal=false; };
      const move=(x,y,ev)=>{
        if(!dragging) return;
        const ddx=x-sx, ddy=y-sy;
        if(!decided && (Math.abs(ddx)>8||Math.abs(ddy)>8)){
          decided=true; horizontal=Math.abs(ddx)>Math.abs(ddy);
        }
        if(!horizontal) return;
        if(ev&&ev.cancelable) ev.preventDefault();
        const base=opened?-128:0;
        let t=base+ddx;
        if(t>0) t=0; if(t<-128) t=-128;
        front.style.transition='none';
        front.style.transform='translateX('+t+'px)';
        dx=t;
      };
      const end=()=>{
        if(!dragging) return;
        dragging=false;
        front.style.transition='';
        if(horizontal){
          const shouldOpen=dx<-64;
          opened=shouldOpen;
          item.classList.toggle('open',shouldOpen);
          front.style.transform='';
        }else if(!decided){
          // 视为点击：若已展开则先收起，否则打开详情
          if(opened){ opened=false; item.classList.remove('open'); front.style.transform=''; return; }
          const r=records.find(x=>x.id===item.dataset.id); if(r) showArchiveDetail(r);
        }else{ front.style.transform=''; }
      };
      front.addEventListener('touchstart',e=>start(e.touches[0].clientX,e.touches[0].clientY),{passive:true});
      front.addEventListener('touchmove',e=>move(e.touches[0].clientX,e.touches[0].clientY,e),{passive:false});
      front.addEventListener('touchend',end);
      front.addEventListener('touchcancel',end);
      // 鼠标拖拽（方便桌面预览）
      front.addEventListener('mousedown',e=>{ start(e.clientX,e.clientY); });
      window.addEventListener('mousemove',e=>{ if(dragging) move(e.clientX,e.clientY); });
      window.addEventListener('mouseup',end);
      // 编辑/删除按钮
      item.querySelectorAll('.swipe-actions button').forEach(b=>b.addEventListener('click',e=>{
        e.stopPropagation();
        const r=records.find(x=>x.id===item.dataset.id); if(!r) return;
        opened=false; item.classList.remove('open'); front.style.transform='';
        if(b.dataset.act==='edit') openEditDialog(r);
        else openDeleteDialog(r);
      }));
      // 分组标签：点开「移到分组」弹窗。必须掐断 touch/mouse 冒泡，
      // 否则 front 的手势监听会把点击当成"打开详情"。
      const tag=item.querySelector('.ai-tag');
      if(tag){
        const stop=e=>e.stopPropagation();
        tag.addEventListener('touchstart',stop,{passive:true});
        tag.addEventListener('mousedown',stop);
        tag.addEventListener('click',e=>{
          e.stopPropagation();
          const r=records.find(x=>x.id===item.dataset.id); if(!r) return;
          opened=false; item.classList.remove('open'); front.style.transform='';
          openMoveGroup(r);
        });
      }
    });
  }
  // 移到分组弹窗：列出全部自定义分组，点选后更新该档案 gid/gname
  let moveTargetId=null;
  function openMoveGroup(r){
    moveTargetId=r.id;
    $('moveGroupList').innerHTML=groups.map(g=>
      '<button class="move-group-item'+(r.gid===g.id?' on':'')+'" data-gid="'+g.id+'">'+esc(g.name)+(r.gid===g.id?' ✓':'')+'</button>'
    ).join('');
    $('moveGroupList').querySelectorAll('.move-group-item').forEach(b=>b.addEventListener('click',()=>{
      const rec=records.find(x=>x.id===moveTargetId); if(!rec) return;
      const g=groups.find(x=>x.id===b.dataset.gid); if(!g) return;
      rec.gid=g.id; rec.gname=g.name; save(K_RECORDS,records);
      closeAll(); renderArchive(); toast('已移到分组「'+g.name+'」');
    }));
    openDialog('dialogMoveGroup');
  }
  function openEditDialog(r){
    editTargetId=r.id;
    $('editQuestionInput').value=r.question||'';
    closeAll(); $('dialogEdit').classList.remove('hidden');
    // 不自动 focus：与分组/数字地分弹窗一致，避免软键盘弹出顶错居中弹窗。
  }
  function openDeleteDialog(r){
    deleteTargetId=r.id;
    closeAll(); $('dialogDelete').classList.remove('hidden');
  }
  let editTargetId=null, deleteTargetId=null;
  function showArchiveDetail(r){
    resultReturnPage='archive'; // 由档案页进入
    showPage('result');
    currentRecordId=r.id;
    // 只写当前课式上下文 ctx；绝不动起课表单 st，档案与起课彻底独立
    ctx.time=r.time||''; ctx.question=r.question||'';
    ctx.difeng=r.difeng||'子';
    ctx.boundary=(r.boundary==='节气')?'jie':'zhongqi';
    ctx.yuejiang=r.yuejiang||'';
    ctx.daynight = r.daynight==='日贵'?'day' : r.daynight==='夜贵'?'night' : (r.daynight==='辰戌'?'chenxu':'maoyou');
    ctx.benming=r.benming||''; ctx.gender=r.gender||'';
    renderResultInfo();
    updateResultTools();
    const rr=J.build(r.opts);
    lastResult={opts:r.opts, result:rr};
    updateAiBtn();
    $('resultKe').innerHTML=renderKe(rr);
    $('duankeBody').innerHTML=renderDuanke(rr);
    closeDuanke();
    // 记录信息（优先用记录里保存的内容）
    const n={feedback:r.feedback||'', duanke:r.duanke||''};
    $('recordSummary').textContent=noteSummary(n);
    $('recordFeedback').value=n.feedback;
    $('recordDuanke').value=n.duanke;
    $('recordCard').classList.remove('open');
    $('recordBody').classList.add('hidden');
    $('recordArrow').textContent='▾';
  }

  // ---------- 编辑/删除弹窗按钮 ----------
  $('editCancel').addEventListener('click',closeAll);
  $('editConfirm').addEventListener('click',()=>{
    const r=records.find(x=>x.id===editTargetId);
    if(r){ r.question=$('editQuestionInput').value.trim(); save(K_RECORDS,records); toast('已修改占问'); }
    closeAll(); renderArchive();
  });
  $('deleteCancel').addEventListener('click',closeAll);
  $('deleteConfirm').addEventListener('click',()=>{
    if(deleteTargetId){
      records=records.filter(x=>x.id!==deleteTargetId); save(K_RECORDS,records);
      if(currentRecordId===deleteTargetId){ lastResult=null; currentRecordId=null; updateAiBtn(); }
      toast('已删除');
    }
    closeAll(); renderArchive();
  });

  // ---------- 课式页：截图按钮占位 + 左右滑动返回起课页 ----------
  $('shotBtn').addEventListener('click',()=>toast('截图保存功能待规划'));
  (function bindBackSwipe(){
    const pg=$('page-result');
    let sx=0, sy=0, active=false;
    pg.addEventListener('touchstart',e=>{
      if(!onResultPage()) return;
      sx=e.touches[0].clientX; sy=e.touches[0].clientY; active=true;
    },{passive:true});
    pg.addEventListener('touchmove',e=>{
      if(!active) return;
      const dx=e.touches[0].clientX-sx, dy=e.touches[0].clientY-sy;
      // 横向为主时阻止 WebView 默认的「滑动返回历史」手势，避免滑到旧页面
      if(Math.abs(dx)>10 && Math.abs(dx)>Math.abs(dy)*1.4 && e.cancelable) e.preventDefault();
    },{passive:false});
    pg.addEventListener('touchend',e=>{
      if(!active) return; active=false;
      const dx=e.changedTouches[0].clientX-sx, dy=e.changedTouches[0].clientY-sy;
      if(Math.abs(dx)>80 && Math.abs(dx)>Math.abs(dy)*1.4) showPage(resultReturnPage);
    },{passive:true});
    pg.addEventListener('touchcancel',()=>{ active=false; });
  })();

  // ---------- 原生返回键/系统侧滑统一入口 ----------
  // 供 Android MainActivity.onBackPressed 通过 evaluateJavascript 调用。
  // 返回 true 表示网页已处理（不退出）；false 表示可退出。
  window.__appBack = function(){
    if(onResultPage()){ showPage(resultReturnPage); return true; }
    if(!$('page-groupmanage').classList.contains('hidden')){ showPage('settings'); return true; }
    if(!$('page-settings').classList.contains('hidden')){ showPage('archive'); return true; }
    if(!$('page-tool').classList.contains('hidden')) return false; // 起课页：交给原生退出
    showPage('tool'); return true; // 档案页：回起课页，不退出
  };

  // ---------- AI 断课入口（SPEC §5：iframe 宿主，按钮在 .result-head，不在 topbarActions） ----------
  let aiIframe=null, aiPayload=null, aiLastText='', aiMsgHandler=null, aiEscHandler=null, aiToastTimer=null;

  function updateAiBtn(){
    const b=$('aiAnswerBtn'); if(!b) return;
    b.classList.toggle('disabled', !lastResult);
    b.setAttribute('aria-disabled', lastResult ? 'false' : 'true');
    const label = aiIframe ? '解答中…' : 'AI解答';
    b.setAttribute('aria-label', label);
    b.setAttribute('title', label);
    b.classList.toggle('busy', !!aiIframe);
  }

  // 按 SPEC §4.2 取值：occasion 三件套 + course=lastResult.result + courseText=J.fmtText(...)
  function buildDuankePayload(){
    if(!lastResult) return null;
    return {
      schemaVersion:1,
      occasion:{ question:ctx.question||'', time:ctx.time||'', difeng:ctx.difeng||'' },
      course:lastResult.result,
      courseText:J.fmtText(lastResult.result)
    };
  }

  function panelToast(level, message){
    const t=$('aiPanelToast');
    const ok=['success','danger','info','warning'].indexOf(level)>=0;
    t.setAttribute('data-level', ok?level:'info');
    t.textContent=String(message||'').slice(0,200); // 纯文本，禁止 HTML 解析
    t.classList.remove('hidden');
    clearTimeout(aiToastTimer);
    aiToastTimer=setTimeout(()=>t.classList.add('hidden'),1800);
  }

  function getOrCreateIframe(){
    let f=$('aiIframe');
    if(f) return f;
    f=document.createElement('iframe');
    f.id='aiIframe'; f.className='ai-iframe'; f.title='智能断课';
    f.setAttribute('allow','clipboard-write');
    $('aiPanel').querySelector('.ai-panel-wrap').insertBefore(f, $('aiPanelToast'));
    return f;
  }

  function showAiPanel(payload){
    if(aiIframe){ try{ aiIframe.focus(); }catch(e){} return; } // 重复点击只聚焦，不开第二个 iframe
    aiPayload=payload; aiLastText='';
    $('aiAdoptToRecord').classList.add('hidden');
    $('aiPanelToast').classList.add('hidden');
    $('aiPanel').classList.remove('hidden');
    const frame=getOrCreateIframe();
    aiIframe=frame;

    aiMsgHandler=function(e){
      try{
        if(!aiIframe || e.source!==aiIframe.contentWindow) return; // 只信本 iframe
        const d=e.data;
        if(!d || d.source!=='jkj-ai') return;
        const p=d.payload;
        if(d.type==='result'){
          if(p && p.ok===true && typeof p.text==='string'){
            aiLastText=p.text;
            $('aiAdoptToRecord').classList.remove('hidden'); // 显式采用，不自动覆盖记录
          }
        }else if(d.type==='toast'){
          panelToast(p && p.level, p && p.message);
        }else if(d.type==='state'){
          const busy=(p==='loading'||p==='streaming');
          $('aiAnswerBtn').setAttribute('aria-busy', busy?'true':'false');
        }else if(d.type==='error'){
          // H5 已就地渲染错误卡；宿主只报短反馈，不重复播报正文
          if(p && p.message) panelToast('danger','断课未完成');
        }else if(d.type==='close'){
          closeAiPanel();
        }
      }catch(err){} // 单个坏监听器不得破坏课式页主流程
    };
    window.addEventListener('message', aiMsgHandler);

    frame.addEventListener('load', function onLoad(){
      frame.removeEventListener('load', onLoad);
      try{
        const w=frame.contentWindow;
        if(w && w.JKJAI && typeof w.JKJAI.open==='function'){
          w.JKJAI.open(aiPayload, {autoStart:true});
        }
      }catch(err){ panelToast('danger','断课模块加载失败'); }
    });
    frame.src='ai-duanke/index.html';

    aiEscHandler=function(e){ if(e.key==='Escape'){ e.preventDefault(); closeAiPanel(); } };
    document.addEventListener('keydown', aiEscHandler);
    $('aiPanelClose').focus();
    updateAiBtn();
  }

  function closeAiPanel(){
    if($('aiPanel').classList.contains('hidden') && !aiIframe) return;
    if(aiMsgHandler){ window.removeEventListener('message', aiMsgHandler); aiMsgHandler=null; } // 先摘监听
    if(aiEscHandler){ document.removeEventListener('keydown', aiEscHandler); aiEscHandler=null; }
    clearTimeout(aiToastTimer);
    try{
      const w=aiIframe && aiIframe.contentWindow;
      if(w && w.JKJAI && typeof w.JKJAI.close==='function') w.JKJAI.close();
    }catch(e){}
    if(aiIframe){ aiIframe.src='about:blank'; try{ aiIframe.remove(); }catch(e){} aiIframe=null; } // 再销毁 iframe
    $('aiPanel').classList.add('hidden');
    $('aiAdoptToRecord').classList.add('hidden');
    $('aiPanelToast').classList.add('hidden');
    aiPayload=null; aiLastText='';
    updateAiBtn();
    try{ $('aiAnswerBtn').focus(); }catch(e){} // 焦点归还
  }

  function onAiAnswerActivate(){
    if(!lastResult){ toast('请先排盘'); return; }
    const p=buildDuankePayload();
    if(!p){ toast('请先排盘'); return; }
    showAiPanel(p);
  }
  $('aiAnswerBtn').addEventListener('click', onAiAnswerActivate);
  $('aiAnswerBtn').addEventListener('keydown', e=>{
    if(e.key==='Enter'||e.key===' '){ e.preventDefault(); onAiAnswerActivate(); }
  });
  $('aiPanelClose').addEventListener('click', closeAiPanel);
  $('aiPanel').addEventListener('click', e=>{ if(e.target===$('aiPanel')) closeAiPanel(); }); // 点 H5 区外
  $('aiAdoptToRecord').addEventListener('click', ()=>{
    if(!aiLastText) return;
    $('recordDuanke').value=aiLastText; // 仅在用户显式点击时写入，不自动覆盖
    saveRecordNotes();
    toast('已采用到记录');
    panelToast('success','已采用到记录');
  });

  // ---------- 初始化 ----------
  setNow();
  updateAiBtn();
  window.JKJToast=toast;
  if(window.JKJCalendar) window.JKJCalendar.init();
  $('difengVal').textContent=st.difeng; $('jiangVal').textContent=boundaryText();
  // 数据从原生存储异步加载完成后再渲染分组/档案，避免用默认值闪一下。
  bootstrap().then(()=>{
    renderGroups(); updateQCount();
    if(!$('page-archive').classList.contains('hidden')) renderArchive();
    if(onResultPage()) rerenderResult();
  });
})();
