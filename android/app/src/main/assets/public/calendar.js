/* 金口诀 APP · 本地日历页（lunar-javascript v1.7.9，纯离线） */
(function(){
  'use strict';
  const $ = id => document.getElementById(id);
  const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
  const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
  const DAY_START = {甲:0, 己:0, 乙:2, 庚:2, 丙:4, 辛:4, 丁:6, 壬:6, 戊:8, 癸:8};
  const WX = {甲:'木',乙:'木',丙:'火',丁:'火',戊:'土',己:'土',庚:'金',辛:'金',壬:'水',癸:'水',
    子:'水',丑:'土',寅:'木',卯:'木',辰:'土',巳:'火',午:'火',未:'土',申:'金',酉:'金',戌:'土',亥:'水'};
  const WX_CLASS = {'木':'wx-木','火':'wx-火','土':'wx-土','金':'wx-金','水':'wx-水'};

  function pad(n){ return String(n).padStart(2,'0'); }
  function nowParts(){
    const d=new Date();
    return {y:d.getFullYear(),m:d.getMonth()+1,d:d.getDate(),h:d.getHours(),mi:d.getMinutes()};
  }
  function daysInMonth(y,m){ return new Date(y,m,0).getDate(); }
  function ymd(p){ return p.y+'-'+pad(p.m)+'-'+pad(p.d); }
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function solarOf(p){ return Solar.fromYmdHms(p.y,p.m,p.d,p.h||0,p.mi||0,0); }
  function lunarOf(p){ return solarOf(p).getLunar(); }
  function colorText(t){
    return String(t).split('').map(c=>'<span class="'+WX_CLASS[WX[c]]+'">'+esc(c)+'</span>').join('');
  }
  function sameDay(a,b){ return a.y===b.y && a.m===b.m && a.d===b.d; }

  const st = {
    sel: nowParts(),
    view: nowParts(),
    mode: 'solar',
    wheel: null
  };

  function renderHeader(){
    $('calTitle').textContent=st.view.y+'年'+st.view.m+'月';
    $('calToday').classList.toggle('hidden', sameDay(st.sel,nowParts()));
  }

  function cellLabel(s,l){
    const sf=s.getFestivals(), lf=l.getFestivals(), jq=l.getJieQi();
    const label=sf[0]||lf[0]||jq||l.getDayInChinese();
    return {label:label, marked:!!(sf.length||lf.length||jq)};
  }

  // 月历 42 格 HTML：底部日历页与课式页内嵌日历共用，保证视觉与数据完全一致
  function buildGridHtml(view, sel){
    const first=new Date(view.y,view.m-1,1);
    // JS 周日=0；月历按周一起始：周一=0
    const lead=(first.getDay()+6)%7;
    const start=new Date(view.y,view.m-1,1-lead);
    const out=[];
    for(let i=0;i<42;i++){
      const dt=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);
      const p={y:dt.getFullYear(),m:dt.getMonth()+1,d:dt.getDate(),h:sel.h||0,mi:sel.mi||0};
      const s=solarOf(p), l=s.getLunar(), info=cellLabel(s,l);
      const wk=dt.getDay()===0||dt.getDay()===6;
      const other=dt.getMonth()!==view.m-1;
      const on=sameDay(p,sel);
      out.push('<button class="cal-cell'+(wk?' wk':'')+(other?' other':'')+(on?' sel':'')+'" data-y="'+p.y+'" data-m="'+p.m+'" data-d="'+p.d+'">'+
        '<span class="d">'+p.d+'</span><span class="l">'+esc(info.label)+'</span>'+
        '<span class="g">'+esc(l.getDayInGanZhi())+'</span>'+(info.marked?'<span class="dot"></span>':'')+'</button>');
    }
    return out.join('');
  }

  function renderGrid(){
    $('calGrid').innerHTML=buildGridHtml(st.view,st.sel);
    $('calGrid').querySelectorAll('.cal-cell').forEach(b=>b.addEventListener('click',()=>{
      st.sel={y:+b.dataset.y,m:+b.dataset.m,d:+b.dataset.d,h:st.sel.h,mi:st.sel.mi};
      st.view={y:st.sel.y,m:st.sel.m,d:1,h:0,mi:0};
      renderAll();
    }));
  }

  function hourGanzhi(dayGan, zhi){
    const start=DAY_START[dayGan];
    if(start==null) return zhi;
    return GAN[(start+ZHI.indexOf(zhi))%10]+zhi;
  }

  function infoCard(items,cols){
    return '<div class="cal-card cal-info-card">'+
      '<div class="cal-info-grid info-'+cols+'">'+items.map(x=>
        '<div class="cal-info-item"><div class="k">'+esc(x[0])+'</div><div class="v">'+esc(x[1]).replace(/\n/g,'<br>')+'</div></div>'
      ).join('')+'</div></div>';
  }

  function renderDetail(){
    const s=solarOf(st.sel), l=s.getLunar();
    const yi=l.getDayYi()||[], ji=l.getDayJi()||[];
    const js=l.getDayJiShen()||[], xs=l.getDayXiongSha()||[];
    const title=l.getMonthInChinese()+'月'+l.getDayInChinese();
    const sub=[l.getHou(),l.getWuHou()].filter(Boolean).join(' ');

    const pillars=[
      [l.getYearInGanZhi(),'年',l.getYearNaYin()],
      [l.getMonthInGanZhi(),'月',l.getMonthNaYin()],
      [l.getDayInGanZhi(),'日',l.getDayNaYin()],
      [l.getTimeInGanZhi(),'时',l.getTimeNaYin()]
    ];
    const pillarCells=pillars.map(x=>'<div class="cal-pillar">'+colorText(x[0])+'<span class="suffix">'+x[1]+'</span></div>').join('');
    const nayinCells=pillars.map(x=>'<div class="cal-nayin-cell">'+esc(x[2])+'</div>').join('');

    // 时辰栏固定为子→子（早子到晚子）13 格，顺序不随选择变化；当前时辰红框
    const curIdx=ZHI.indexOf(ZHI[((st.sel.h+1)/2|0)%12]);
    const onIdx=st.sel.h===23?12:curIdx; // 23 点为晚子，高亮第 13 格；其余按地支序
    const hours=Array.from({length:13},(_,i)=>{
      const z=ZHI[i%12];
      return {g:hourGanzhi(l.getDayGan(),z), z:z, on:i===onIdx};
    }).map(x=>'<div class="cal-hour-col'+(x.on?' on':'')+'"><span>'+esc(x.g.charAt(0))+'</span><span>'+esc(x.z)+'</span></div>').join('');

    const infoCards=
      infoCard([
        ['财神',l.getDayPositionCaiDesc()],
        ['喜神',l.getDayPositionXiDesc()],
        ['福神',l.getDayPositionFuDesc()],
        ['阳贵',l.getDayPositionYangGuiDesc()],
        ['阴贵',l.getDayPositionYinGuiDesc()]
      ],5)+
      infoCard([
        ['值神',l.getDayTianShen()+'['+String(l.getDayTianShenType()||'').charAt(0)+']'],
        ['冲煞','冲'+l.getChongShengXiao()+' 煞'+l.getSha()],
        ['星宿',l.getXiu()+l.getZheng()+l.getAnimal()],
        ['建除',l.getZhiXing()]
      ],4)+
      infoCard([
        ['胎神',l.getDayPositionTai()],
        ['彭祖百忌',l.getPengZuGan()+'\n'+l.getPengZuZhi()]
      ],2);

    $('calDetail').innerHTML=
      '<div class="cal-summary">'+
        '<div class="cs-title">'+esc(title)+'</div>'+
        '<div class="cal-pillar-grid">'+pillarCells+'</div>'+
        '<div class="cal-nayin-grid">'+nayinCells+'</div>'+
        '<div class="cs-sub">'+esc(sub)+'</div>'+
      '</div>'+
      '<div class="cal-card">'+
        '<div class="cal-yj-row"><span class="cal-yj-tag yi">宜</span><div class="cal-yj-body">'+
          esc(yi.join(' '))+
          (js.length?'<div class="cal-yj-extra"><span class="lbl">吉神</span><span>'+esc(js.join(' '))+'</span></div>':'')+
        '</div></div>'+
        '<div class="cal-yj-divider"></div>'+
        '<div class="cal-yj-row"><span class="cal-yj-tag ji">忌</span><div class="cal-yj-body">'+
          esc(ji.join(' '))+
          (xs.length?'<div class="cal-yj-extra"><span class="lbl">凶煞</span><span>'+esc(xs.join(' '))+'</span></div>':'')+
        '</div></div>'+
      '</div>'+
      '<div class="cal-card cal-hours-card"><div class="cal-hours">'+
        '<div class="cal-hour-label"><span>时</span><span>辰</span></div>'+
        '<div class="cal-hour-strip">'+hours+'</div>'+
      '</div></div>'+
      infoCards;
  }

  function renderAll(){ renderHeader(); renderGrid(); renderDetail(); }

  // ---------- 日期选择弹窗 ----------
  function monthValues(y){
    const months=LunarYear.fromYear(y).getMonths().filter(m=>m.getYear()===y);
    return months.map(m=>{
      const v=m.isLeap()?-m.getMonth():m.getMonth();
      const label=(m.isLeap()?'闰':'')+LunarUtil.MONTH[Math.abs(v)]+'月';
      return {v:v,label:label,count:m.getDayCount()};
    });
  }
  function dayValues(y,m){
    // lunar-java/lunar-javascript 均以负月表示闰月，fromYm 可直接接收负数。
    const count=LunarMonth.fromYm(y,m).getDayCount();
    return Array.from({length:count},(_,i)=>({v:i+1,label:LunarUtil.DAY[i+1]}));
  }
  function rangeValues(a,b,fmt){ return Array.from({length:b-a+1},(_,i)=>({v:a+i,label:fmt?fmt(a+i):pad(a+i)})); }
  function selSolar(p){
    return Solar.fromYmdHms(p.y,p.m,p.d,p.h||0,p.mi||0,0);
  }
  function syncWheelFromSelected(base){
    const p=base||st.sel;
    if(st.mode==='solar'){
      st.wheel={y:p.y,m:p.m,d:p.d,h:p.h,mi:p.mi};
    }else{
      const l=solarOf(p).getLunar();
      st.wheel={y:l.getYear(),m:l.getMonth(),d:l.getDay(),h:p.h,mi:p.mi};
    }
    st.wheel.jump=(st.wheel.jump||0)+1;
    buildWheels();
  }
  function wheelSets(){
    const w=st.wheel, nowY=nowParts().y;
    if(st.mode==='solar'){
      return {
        year:rangeValues(1950,nowY+10,String),
        month:rangeValues(1,12,pad),
        day:rangeValues(1,daysInMonth(w.y,w.m),pad),
        hour:rangeValues(0,23,pad),
        minute:rangeValues(0,59,pad)
      };
    }
    const ms=monthValues(w.y);
    let mo=ms.find(x=>x.v===w.m)||ms[0]||{v:1,count:30};
    return {
      year:rangeValues(1950,nowY+10,String),
      month:ms.map(x=>({v:x.v,label:x.label})),
      day:dayValues(w.y,mo.v),
      hour:rangeValues(0,23,String),
      minute:rangeValues(0,59,String)
    };
  }
  const WHEEL_ROW=44;
  function dayMax(y,m){
    if(st.mode==='solar') return daysInMonth(y,m);
    const mo=monthValues(y).find(x=>x.v===m);
    return mo?mo.count:30;
  }
  function markWheel(wrap,v){
    const items=Array.from(wrap.querySelectorAll('.wheel-item'));
    const idx=items.findIndex(it=>+it.dataset.v===v);
    items.forEach((it,i)=>{
      it.classList.toggle('sel',i===idx);
      it.classList.toggle('on',i===idx);
      it.classList.toggle('near',idx>=0&&Math.abs(i-idx)<=1);
    });
  }
  function buildWheels(){
    const sets=wheelSets();
    Object.keys(sets).forEach(unit=>{
      const wrap=$('calWheelRow').querySelector('[data-unit="'+unit+'"] .wheel-items');
      const items=sets[unit], sel=st.wheel[unit];
      let idx=items.findIndex(x=>x.v===sel); if(idx<0) idx=0;
      wrap.innerHTML='<div class="wheel-pad"></div>'+items.map((x,i)=>
        '<div class="wheel-item'+(Math.abs(i-idx)<=1?' near':'')+(i===idx?' on sel':'')+'" data-v="'+x.v+'">'+esc(x.label)+'</div>'
      ).join('')+'<div class="wheel-pad"></div>';
      wrap.scrollTop=idx*WHEEL_ROW;
      wrap.querySelectorAll('.wheel-item').forEach(it=>it.addEventListener('click',()=>{
        const v=+it.dataset.v;
        if(v===sel){ markWheel(wrap,v); return; }
        st.wheel[unit]=v;
        if(unit==='year'&&st.mode==='lunar'){
          const ms=monthValues(v);
          if(!ms.some(x=>x.v===st.wheel.m)) st.wheel.m=ms[0]?ms[0].v:1;
        }
        if(unit==='year'||unit==='month') st.wheel.d=Math.min(st.wheel.d,dayMax(st.wheel.y,st.wheel.m));
        buildWheels();
      }));
      // 滚动监听只绑定一次；回调里实时取当前列，避免闭包保留旧年/月的日列。
      if(!wrap._bound){
        wrap._bound=true;
        let timer=null;
        wrap.addEventListener('scroll',()=>{
          if(timer) clearTimeout(timer);
          timer=setTimeout(()=>{
            const cur=wheelSets()[unit];
            let i=Math.round(wrap.scrollTop/WHEEL_ROW);
            i=Math.max(0,Math.min(cur.length-1,i));
            const v=cur[i].v;
            if(v===st.wheel[unit]){ markWheel(wrap,v); return; }
            st.wheel[unit]=v;
            if(unit==='year'&&st.mode==='lunar'){
              const ms=monthValues(v);
              if(!ms.some(x=>x.v===st.wheel.m)) st.wheel.m=ms[0]?ms[0].v:1;
            }
            if(unit==='year'||unit==='month'){
              st.wheel.d=Math.min(st.wheel.d,dayMax(st.wheel.y,st.wheel.m));
              buildWheels();
            } else {
              markWheel(wrap,v);
            }
          },140);
        });
      }
    });
  }
  function openSheetLocal(id){
    document.querySelectorAll('.sheet').forEach(s=>s.classList.add('hidden'));
    $('sheetMask').classList.remove('hidden');
    const el=$(id);
    el.style.transition='';
    el.style.transform='';
    el.classList.remove('hidden');
  }
  function closeSheetLocal(){
    $('sheetMask').classList.add('hidden');
    $('sheetCalendarDate').classList.add('hidden');
  }
  // 支持传入外部基准日期与回调：课式页内嵌日历复用同一日期选择弹窗，不改写日历页自身状态
  let pickerOnPick=null;
  function openPicker(base, onPick){
    pickerOnPick = typeof onPick==='function' ? onPick : null;
    if(pickerOnPick) st.mode='solar';
    syncWheelFromSelected(pickerOnPick ? base : null);
    document.querySelectorAll('#calDateTabs [data-cal-mode]').forEach(b=>b.classList.toggle('on',b.dataset.calMode===st.mode));
    $('calDateInput').value='';
    openSheetLocal('sheetCalendarDate');
    // 隐藏元素上设置 scrollTop 不生效，显示后再定位一次。
    requestAnimationFrame(buildWheels);
  }
  function applyWheel(){
    const w=st.wheel;
    if(w.d<1||w.d>dayMax(w.y,w.m)||w.h>23||w.h<0||w.mi>59||w.mi<0){
      window.JKJToast && window.JKJToast('日期时间不合法');
      return;
    }
    let p;
    if(st.mode==='solar'){
      p={y:w.y,m:w.m,d:w.d,h:w.h,mi:w.mi};
    }else{
      const s=Lunar.fromYmdHms(w.y,w.m,w.d,w.h,w.mi,0).getSolar();
      p={y:s.getYear(),m:s.getMonth(),d:s.getDay(),h:w.h,mi:w.mi};
    }
    if(pickerOnPick){
      const cb=pickerOnPick; pickerOnPick=null;
      closeSheetLocal(); cb(p); return;
    }
    st.sel=p; st.view={y:p.y,m:p.m,d:1,h:0,mi:0};
    renderAll(); closeSheetLocal();
  }

  function init(){
    $('calTitleBtn').addEventListener('click',()=>openPicker());
    $('calPrev').addEventListener('click',()=>{
      st.view.m--; if(st.view.m<1){st.view.m=12;st.view.y--;} renderHeader(); renderGrid();
    });
    $('calNext').addEventListener('click',()=>{
      st.view.m++; if(st.view.m>12){st.view.m=1;st.view.y++;} renderHeader(); renderGrid();
    });
    $('calToday').addEventListener('click',()=>{
      st.sel=nowParts(); st.view={y:st.sel.y,m:st.sel.m,d:st.sel.d,h:st.sel.h,mi:st.sel.mi};
      renderAll();
    });
    document.querySelectorAll('#calDateTabs [data-cal-mode]').forEach(b=>b.addEventListener('click',()=>{
      st.mode=b.dataset.calMode;
      document.querySelectorAll('#calDateTabs [data-cal-mode]').forEach(x=>x.classList.toggle('on',x===b));
      syncWheelFromSelected();
    }));
    $('calDateToday').addEventListener('click',()=>{
      const n=nowParts();
      if(st.mode==='solar') st.wheel={y:n.y,m:n.m,d:n.d,h:n.h,mi:n.mi};
      else { const l=solarOf(n).getLunar(); st.wheel={y:l.getYear(),m:l.getMonth(),d:l.getDay(),h:n.h,mi:n.mi}; }
      st.wheel.jump=(st.wheel.jump||0)+1; buildWheels();
    });
    $('calDateQuery').addEventListener('click',()=>{
      const s=$('calDateInput').value.replace(/\D/g,'');
      if(s.length<10){ window.JKJToast && window.JKJToast('请输入年月日时分，如 199003270255'); return; }
      const y=+s.slice(0,4), mo=+s.slice(4,6), d=+s.slice(6,8), h=+s.slice(8,10), mi=+(s.slice(10,12)||0);
      if(y<1950||y>nowParts().y+10||h>23||mi>59){ window.JKJToast && window.JKJToast('日期时间不合法'); return; }
      if(st.mode==='solar'){
        if(mo<1||mo>12||d<1||d>daysInMonth(y,mo)){ window.JKJToast && window.JKJToast('日期不合法'); return; }
      }else{
        const ms=monthValues(y);
        const found=ms.find(x=>x.v===mo);
        if(!found||d<1||d>found.count){ window.JKJToast && window.JKJToast('农历日期不合法'); return; }
      }
      st.wheel={y:y,m:mo,d:d,h:h,mi:mi}; st.wheel.jump=(st.wheel.jump||0)+1; buildWheels();
    });
    $('calDateConfirm').addEventListener('click',applyWheel);
    renderAll();
  }

  function goToday(){
    st.sel=nowParts();
    st.view={y:st.sel.y,m:st.sel.m,d:st.sel.d,h:0,mi:0};
    renderAll();
  }
  window.JKJCalendar={ init:init, onShow:renderAll, goToday:goToday,
    buildMonthHtml:buildGridHtml, openPicker:openPicker };
})();
