import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  Users, LayoutGrid, Shuffle, Download, Lock, Unlock, 
  AlertTriangle, Ticket, Dices, Wand2, Ban, Save, Info, Plus, Trash2, Loader2, MousePointer2, Check, RotateCcw, UserMinus
} from 'lucide-react';

// Firebase Imports
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, increment, onSnapshot } from 'firebase/firestore';

// --- Firebase 配置 ---
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);
const db = getFirestore(app);

/** 核心工具：html2canvas 載入器 **/
const loadHtml2Canvas = () => {
  return new Promise((resolve) => {
    if (window.html2canvas) return resolve(window.html2canvas);
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    script.onload = () => resolve(window.html2canvas);
    document.head.appendChild(script);
  });
};

const shuffleArray = (array) => {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
};

const SeatingChartApp = () => {
  const [user, setUser] = useState(null);
  const [classInfo, setClassInfo] = useState({ year: '', group: '', date: new Date().toISOString().split('T')[0] });
  const [gridSize, setGridSize] = useState({ rows: 6, cols: 7 }); 
  const [viewMode, setViewMode] = useState('teacher'); 
  const [students, setStudents] = useState([]);
  const [rawNames, setRawNames] = useState('');
  const [assignments, setAssignments] = useState([]); 
  const [invalidSeats, setInvalidSeats] = useState([]);
  const [constraints, setConstraints] = useState([]); 
  const [newConstraint, setNewConstraint] = useState({ studentA: '', studentB: '' });
  const [toast, setToast] = useState(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [draggedSeatIdx, setDraggedSeatIdx] = useState(null);
  const [isEditLayoutMode, setIsEditLayoutMode] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false); 
  const [visitorCount, setVisitorCount] = useState(0); 

  // --- 賓果相關狀態 ---
  const [isBingoMode, setIsBingoMode] = useState(false);
  const [bingoType, setBingoType] = useState('computer'); 
  const [bingoMapping, setBingoMapping] = useState({}); 
  const [studentBingoPicks, setStudentBingoPicks] = useState({});
  const [teacherBingoStep, setTeacherBingoStep] = useState('assigning'); 

  const gridContainerRef = useRef(null);
  const totalGridCells = useMemo(() => gridSize.rows * gridSize.cols, [gridSize]);
  const participants = useMemo(() => students.filter(s => !s.isLocked), [students]);
  const participantsCount = participants.length;
  const availableSeatsCount = totalGridCells - invalidSeats.length;
  const totalStudentsCount = students.length;
  const isSeatShortage = availableSeatsCount < totalStudentsCount;

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => (a.isLocked === b.isLocked ? 0 : a.isLocked ? -1 : 1));
  }, [students]);

  const pickedNumbers = useMemo(() => {
    return Object.values(studentBingoPicks).filter(v => v !== undefined && v !== 0 && v !== "");
  }, [studentBingoPicks]);

  // --- 訪客計數與登入 ---
  useEffect(() => {
    signInAnonymously(auth).catch(err => console.error("Firebase Login Error", err));
    onAuthStateChanged(auth, (u) => setUser(u));

    const statsRef = doc(db, 'stats', 'visitor_tracker');
    setDoc(statsRef, { count: increment(1) }, { merge: true });
    const unsub = onSnapshot(statsRef, (docSnap) => {
      if (docSnap.exists()) setVisitorCount(docSnap.data().count);
    });
    return () => unsub();
  }, []);

  // --- 關鍵修正：賓果號碼動態校正與防崩潰邏輯 ---
  useEffect(() => {
    if (!isBingoMode) return;
    
    const nextPicks = { ...studentBingoPicks };
    let hasChanged = false;
    
    students.forEach(s => {
      if (s.isLocked) {
        // 如果學生被鎖定，他的號碼必須為 0
        if (nextPicks[s.id] !== 0) { nextPicks[s.id] = 0; hasChanged = true; }
      } else {
        // 如果學生選的號碼大於目前參加人數(因有人被鎖定而減少)，則清除該號碼以防空位
        if (nextPicks[s.id] > participantsCount) { delete nextPicks[s.id]; hasChanged = true; }
      }
    });

    if (hasChanged && JSON.stringify(nextPicks) !== JSON.stringify(studentBingoPicks)) {
      setStudentBingoPicks(nextPicks);
    }
  }, [participantsCount, isBingoMode, students]);

  useEffect(() => {
    const local = localStorage.getItem('seating_v18_data');
    if (local) {
      try {
        const d = JSON.parse(local);
        if (d.classInfo) setClassInfo(d.classInfo);
        if (d.gridSize) setGridSize(d.gridSize);
        if (d.students) setStudents(d.students);
        if (d.assignments) setAssignments(d.assignments);
        if (d.invalidSeats) setInvalidSeats(d.invalidSeats || []);
        if (d.constraints) setConstraints(d.constraints || []);
        if (d.rawNames) setRawNames(d.rawNames);
      } catch (e) {}
    }
  }, []);

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(null), 2500); };

  // 距離檢查
  const checkConflict = (idx, sid, currentAssignments) => {
    if (!sid || constraints.length === 0) return false;
    const forbidden = constraints.filter(c => c.a === sid || c.b === sid).map(c => (c.a === sid ? c.b : c.a));
    const r = Math.floor(idx / gridSize.cols), c = idx % gridSize.cols;
    const neighbors = [{ dr:-1, dc:0 }, { dr:1, dc:0 }, { dr:0, dc:-1 }, { dr:0, dc:1 }, { dr:-1, dc:-1 }, { dr:-1, dc:1 }, { dr:1, dc:-1 }, { dr:1, dc:1 }];
    return neighbors.some(n => {
      const nr = r + n.dr, nc = c + n.dc;
      if (nr >= 0 && nr < gridSize.rows && nc >= 0 && nc < gridSize.cols) {
        return forbidden.includes(currentAssignments[nr * gridSize.cols + nc]);
      }
      return false;
    });
  };

  const toggleLock = (id) => {
    const student = students.find(s => s.id === id);
    if (!student) return;
    const isNowLocked = !student.isLocked;
    setStudents(prev => prev.map(s => s.id === id ? { ...s, isLocked: isNowLocked } : s));
    if (isNowLocked) {
        if (!assignments.includes(id)) {
            setAssignments(prev => {
                const next = [...prev];
                const emptyIdx = next.findIndex((sid, i) => sid === null && !invalidSeats.includes(i));
                if (emptyIdx !== -1) next[emptyIdx] = id;
                return next;
            });
        }
        // 如果賓果模式下鎖定，立即重設該生號碼為 0，避免佔用正常號碼池
        if (isBingoMode) setStudentBingoPicks(prev => ({...prev, [id]: 0}));
    } else {
        setAssignments(prev => prev.map(sid => sid === id ? null : sid));
        if (isBingoMode) setStudentBingoPicks(prev => { const n = {...prev}; delete n[id]; return n; });
    }
  };

  const handleProcessNames = () => {
    const names = rawNames.split(/[\n,、\t]+/).map(n => n.trim()).filter(n => n);
    const newStudents = names.map((name, idx) => ({ id: Math.random().toString(36).substr(2, 9), name, isLocked: false, no: (idx + 1).toString().padStart(2, '0') }));
    setStudents(newStudents);
    setAssignments(Array(totalGridCells).fill(null));
    showToast("名單更新完成");
  };

  const handleShuffle = () => {
    let next; let attempts = 0; let success = false;
    while (attempts < 30 && !success) {
      next = Array(totalGridCells).fill(null);
      assignments.forEach((sid, i) => {
          const s = students.find(st => st.id === sid);
          if (s?.isLocked && i < totalGridCells) next[i] = sid;
      });
      const pool = shuffleArray(students.filter(s => !next.includes(s.id)));
      let pIdx = 0; let conflicts = 0;
      for (let i = 0; i < totalGridCells; i++) {
          if (!next[i] && !invalidSeats.includes(i) && pIdx < pool.length) {
              const sid = pool[pIdx].id;
              if (checkConflict(i, sid, next)) conflicts++;
              next[i] = sid; pIdx++;
          }
      }
      if (conflicts === 0) success = true;
      attempts++;
    }
    setAssignments(next);
    showToast("隨機排位完成");
  };

  const initBingoMode = () => {
    if (participantsCount === 0) return showToast("無參與抽籤的學生");
    setBingoMapping({});
    setStudentBingoPicks({});
    setTeacherBingoStep('assigning');
    setBingoType('computer');
    setIsBingoMode(true);
    showToast("賓果模式啟動");
  };

  // 手動設置賓果：點擊賦予號碼
  const handleTeacherAssignNum = useCallback((seatIdx) => {
    if (bingoType !== 'teacher' || teacherBingoStep !== 'assigning') return;
    const occupant = students.find(st => st.id === assignments[seatIdx]);
    if (occupant && occupant.isLocked) return;
    if (invalidSeats.includes(seatIdx)) return;
    setBingoMapping(prev => {
        const nextMap = { ...prev };
        if (nextMap[seatIdx]) { delete nextMap[seatIdx]; } 
        else {
            const used = new Set(Object.values(nextMap));
            let n = 1;
            while (used.has(n)) n++;
            if (n <= participantsCount) nextMap[seatIdx] = n;
            else showToast("號碼已全部分配完畢");
        }
        return nextMap;
    });
  }, [bingoType, teacherBingoStep, assignments, students, participantsCount, invalidSeats]);

  const revealBingo = () => {
    const studentPicksCount = Object.values(studentBingoPicks).filter(v => v !== 0 && v !== "").length;
    if (studentPicksCount < participantsCount) return showToast("還有學生未選號碼");

    const nextAssignments = Array(totalGridCells).fill(null);
    // 1. 鎖定生固定
    assignments.forEach((sid, idx) => {
        const s = students.find(st => st.id === sid);
        if (s && s.isLocked) nextAssignments[idx] = sid;
    });
    // 2. 賓果者入座
    participants.forEach(p => {
        const myPick = Number(studentBingoPicks[p.id]);
        const targetIdxStr = Object.keys(bingoMapping).find(idx => Number(bingoMapping[idx]) === myPick);
        if (targetIdxStr !== undefined) {
            const tIdx = parseInt(targetIdxStr);
            if (nextAssignments[tIdx] === null) nextAssignments[tIdx] = p.id;
        }
    });
    setAssignments(nextAssignments);
    setIsBingoMode(false);
    showToast("賓果開獎成功！");
  };

  const handleAutoFillPicks = () => {
    const nextPicks = { ...studentBingoPicks };
    const usedNums = new Set(Object.values(nextPicks).map(Number).filter(n => n > 0));
    const availablePool = [];
    for (let i = 1; i <= participantsCount; i++) {
        if (!usedNums.has(i)) availablePool.push(i);
    }
    const shuffledPool = shuffleArray(availablePool);
    let fillCount = 0;
    participants.forEach(s => {
        if (!nextPicks[s.id] || nextPicks[s.id] === 0) {
            if (shuffledPool.length > 0) {
                nextPicks[s.id] = shuffledPool.shift();
                fillCount++;
            }
        }
    });
    setStudentBingoPicks(nextPicks);
    showToast(`已補齊 ${fillCount} 位學生的選號`);
  };

  const clearBingoData = () => {
    setBingoMapping({});
    setStudentBingoPicks({});
    setTeacherBingoStep('assigning');
    showToast("號碼設定已清除");
  };

  const clearCurrentSeats = () => {
    setAssignments(Array(totalGridCells).fill(null));
    setStudents(prev => prev.map(s => ({ ...s, isLocked: false })));
    setStudentBingoPicks({});
    showToast("座位與保留狀態已清空");
  };

  const handleResetEverything = () => {
    setAssignments(Array(totalGridCells).fill(null));
    setStudents(prev => prev.map(s => ({ ...s, isLocked: false })));
    setStudentBingoPicks({});
    setBingoMapping({});
    setShowResetConfirm(false);
    showToast("狀態已全面重置");
  };

  const handleDownload = async () => {
    if (!gridContainerRef.current) return;
    setIsDownloading(true);
    showToast("正在產生圖片...");
    try {
      const h2c = await loadHtml2Canvas();
      await new Promise(r => setTimeout(r, 600));
      const canvas = await h2c(gridContainerRef.current, {
        scale: 3, useCORS: true, backgroundColor: '#ffffff',
        onclone: (clonedDoc) => {
          const area = clonedDoc.querySelector('[data-capture-box]');
          if (area) {
            area.style.height = 'auto'; area.style.maxHeight = 'none'; area.style.width = '1200px'; 
            area.style.overflow = 'visible'; area.style.padding = '60px'; area.style.background = '#ffffff';
            area.querySelectorAll('.seat-cell-box').forEach(cell => {
              cell.style.display = 'flex'; cell.style.alignItems = 'center'; cell.style.justifyContent = 'center'; cell.style.boxShadow = 'none';
              const nameText = cell.querySelector('.student-name-display');
              if (nameText) {
                nameText.style.display = 'flex'; nameText.style.alignItems = 'center'; nameText.style.justifyContent = 'center';
                nameText.style.width = '100%'; nameText.style.height = '100%'; nameText.style.lineHeight = '1'; nameText.style.paddingTop = '8px';
              }
            });
            area.querySelectorAll('*').forEach(el => {
              const s = window.getComputedStyle(el);
              if (s.color.includes('oklch')) el.style.color = '#1e293b';
              if (s.backgroundColor.includes('oklch')) el.style.backgroundColor = 'transparent';
              if (s.borderColor.includes('oklch')) el.style.borderColor = '#e2e8f0';
            });
          }
        }
      });
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png', 1.0);
      link.download = `${classInfo.year || '0'}年${classInfo.group || '0'}班-座位表.png`;
      link.click();
      showToast("下載成功", "success");
    } catch (err) { showToast("下載失敗"); } finally { setIsDownloading(false); }
  };

  return (
    <div className="flex h-screen w-full bg-[#f1f5f9] font-sans text-[#1e293b] overflow-hidden">
      {toast && <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] px-8 py-3 bg-[#4f46e5] text-white font-black rounded-full shadow-2xl animate-bounce">{toast}</div>}

      <div className="w-[320px] bg-white border-r border-[#e2e8f0] h-full flex flex-col shadow-xl z-10 shrink-0">
        <div className="p-5 border-b border-[#f1f5f9] flex justify-between items-center bg-[#fafafa]">
          <h1 className="text-xl font-bold flex items-center gap-2"><LayoutGrid size={22} color="#4f46e5"/> 排位系統</h1>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
          {!isBingoMode ? (
            <>
              <div className="flex gap-3 text-lg font-black">
                <div className="relative flex-1"><input type="text" value={classInfo.year} onChange={e=>setClassInfo({...classInfo, year:e.target.value})} className="w-full border-2 border-[#e2e8f0] p-2.5 rounded-xl text-center outline-none focus:border-[#4f46e5]"/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] font-bold text-xs pointer-events-none">年</span></div>
                <div className="relative flex-1"><input type="text" value={classInfo.group} onChange={e=>setClassInfo({...classInfo, group:e.target.value})} className="w-full border-2 border-[#e2e8f0] p-2.5 rounded-xl text-center outline-none focus:border-[#4f46e5]"/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94a3b8] font-bold text-xs pointer-events-none">班</span></div>
              </div>

              <div className={`p-4 rounded-2xl border-2 flex flex-col gap-2 ${isSeatShortage ? 'bg-[#fff1f2] border-[#fecaca]' : 'bg-[#f8fafc] border-[#e2e8f0]'}`}>
                <div className="flex justify-between items-center text-[10px] font-black text-[#94a3b8] uppercase tracking-tighter"><span>可用座位</span><span>全班人數</span></div>
                <div className="flex justify-between items-end"><span className={`text-xl font-black ${isSeatShortage ? 'text-[#e11d48]' : 'text-[#4f46e5]'}`}>{availableSeatsCount}席</span><span className="text-xl font-black text-[#1e293b]">{totalStudentsCount}人</span></div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="relative group"><label className="text-[10px] font-black text-[#94a3b8] ml-1 mb-1 block uppercase tracking-tighter">排 (直)</label><input type="number" value={gridSize.cols} onChange={e=>setGridSize({...gridSize, cols: parseInt(e.target.value)||1})} className="w-full border-2 border-[#e2e8f0] p-2.5 rounded-xl text-center font-black bg-[#fcfcfc] outline-none focus:border-[#4f46e5]"/></div>
                <div className="relative group"><label className="text-[10px] font-black text-[#94a3b8] ml-1 mb-1 block uppercase tracking-tighter">列 (橫)</label><input type="number" value={gridSize.rows} onChange={e=>setGridSize({...gridSize, rows: parseInt(e.target.value)||1})} className="w-full border-2 border-[#e2e8f0] p-2.5 rounded-xl text-center font-black bg-[#fcfcfc] outline-none focus:border-[#4f46e5]"/></div>
              </div>

              <section className="space-y-3 pt-2">
                <div className="flex justify-between items-center text-[11px] font-black text-[#64748b]"><span>名單管理</span><button onClick={()=>setIsEditLayoutMode(!isEditLayoutMode)} className={`px-2 py-1 rounded text-[10px] transition-all ${isEditLayoutMode?'bg-[#ef4444] text-white border-[#ef4444] shadow-inner animate-pulse':'bg-white text-[#64748b] border-[#e2e8f0]'}`}>{isEditLayoutMode?'停止編輯':'編輯座位格式'}</button></div>
                <textarea value={rawNames} onChange={e=>setRawNames(e.target.value)} className="w-full h-24 border-2 border-[#e2e8f0] p-3 rounded-xl text-xs font-bold resize-none focus:border-[#4f46e5] outline-none bg-[#fcfcfc]" placeholder="輸入姓名 (換行隔開)..."/>
                <button onClick={handleProcessNames} className="w-full bg-[#1e293b] text-white py-2.5 rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:bg-black transition-all shadow-md"><Save size={16}/> 更新名單</button>
              </section>

              <section className="space-y-3 pt-2 border-t border-[#f1f5f9]">
                <label className="text-[11px] font-black text-[#64748b] uppercase flex items-center gap-1.5"><Ban size={14}/> 距離就是美（九宮格）</label>
                <div className="flex gap-2">
                   <select className="flex-1 text-[10px] font-bold border-2 border-[#e2e8f0] rounded-lg p-1 outline-none" value={newConstraint.studentA} onChange={e=>setNewConstraint({...newConstraint, studentA: e.target.value})}><option value="">學生 A</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
                   <select className="flex-1 text-[10px] font-bold border-2 border-[#e2e8f0] rounded-lg p-1 outline-none" value={newConstraint.studentB} onChange={e=>setNewConstraint({...newConstraint, studentB: e.target.value})}>
                     <option value="">學生 B</option>
                     {students.filter(s => {
                       if (s.id === newConstraint.studentA) return false;
                       return !constraints.some(c => (c.a === newConstraint.studentA && c.b === s.id) || (c.b === newConstraint.studentA && c.a === s.id));
                     }).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                   </select>
                   <button onClick={()=>{
                     if(!newConstraint.studentA||!newConstraint.studentB) return;
                     setConstraints([...constraints, { a: newConstraint.studentA, b: newConstraint.studentB, id: Date.now() }]);
                     setNewConstraint({studentA:'',studentB:''});
                   }} className="bg-[#4f46e5] text-white p-2 rounded-lg hover:bg-[#4338ca] active:scale-90 transition-all shadow-md"><Plus size={16}/></button>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto px-1 custom-scrollbar">
                  {constraints.map(c => (
                    <div key={c.id} className="flex items-center justify-between bg-white border border-[#e2e8f0] p-2 rounded-lg shadow-sm">
                      <span className="text-[10px] font-black text-[#64748b]">{students.find(x=>x.id===c.a)?.name} ⇄ {students.find(x=>x.id===c.b)?.name}</span>
                      <button onClick={()=>setConstraints(constraints.filter(x=>x.id!==c.id))} className="text-[#ef4444] hover:text-[#dc2626]"><Trash2 size={12}/></button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <div className="bg-[#f5f3ff] border-2 border-[#ddd6fe] p-5 rounded-3xl space-y-4 shadow-sm animate-in zoom-in">
                <h3 className="text-lg font-black text-[#5b21b6] flex items-center gap-2"><Ticket size={20}/> 賓果模式</h3>
                <div className="flex bg-white/50 p-1 rounded-xl border border-[#ddd6fe] gap-1">
                    <button onClick={()=>{setBingoType('computer'); setBingoMapping({}); setTeacherBingoStep('picking');}} className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-all ${bingoType==='computer'?'bg-[#7c3aed] text-white shadow-md':'text-[#7c3ae3]'}`}>電腦隨機</button>
                    <button onClick={()=>{setBingoType('teacher'); setBingoMapping({}); setTeacherBingoStep('assigning');}} className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-all ${bingoType==='teacher'?'bg-[#7c3aed] text-white shadow-md':'text-[#7c3ae3]'}`}>手動設置</button>
                </div>
                <div className="space-y-3">
                   {bingoType === 'teacher' ? (
                     teacherBingoStep === 'assigning' ? (
                       <div className="p-3 bg-white rounded-2xl border-2 border-[#7c3aed] space-y-2">
                          <p className="text-[11px] font-black text-[#7c3aed] flex items-center gap-1"><MousePointer2 size={12}/> 點按右側空格設定號碼</p>
                          <div className="flex justify-between items-center"><span className="text-xs font-bold text-slate-400">已設：{Object.keys(bingoMapping).length} / {participantsCount}</span></div>
                          <button onClick={()=>{if(Object.keys(bingoMapping).length < participantsCount) return showToast(`還差 ${participantsCount - Object.keys(bingoMapping).length} 個號碼`); setTeacherBingoStep('picking');}} className="w-full py-2 bg-[#7c3aed] text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all active:scale-95"><Check size={14}/> 設定完成，開始蓋牌</button>
                       </div>
                     ) : (
                       <div className="p-3 bg-[#f5f3ff] rounded-2xl border-2 border-dashed border-[#ddd6fe] text-center">
                          <p className="text-[11px] font-black text-[#5b21b6]">號碼已隱藏，請學生選號</p>
                          <button onClick={()=>setTeacherBingoStep('assigning')} className="mt-2 text-[10px] font-bold text-[#7c3aed] underline transition-all">重新佈置號碼位置</button>
                       </div>
                     )
                   ) : (
                     <div className="p-3 bg-white rounded-2xl border border-[#ddd6fe] space-y-2 text-center">
                        <button onClick={()=>{
                           const availIdx = []; const reserved = new Set();
                           assignments.forEach((sid, idx) => { if (students.find(st => st.id === sid)?.isLocked) reserved.add(idx); });
                           for (let i = 0; i < totalGridCells; i++) { if (!reserved.has(i) && !invalidSeats.includes(i)) availIdx.push(i); }
                           const finalSeats = shuffleArray(availIdx).slice(0, participantsCount);
                           const numbers = shuffleArray(Array.from({length: participantsCount}, (_, i) => i + 1));
                           const newMap = {}; finalSeats.forEach((seatIdx, i) => { newMap[seatIdx] = numbers[i]; });
                           setBingoMapping(newMap); showToast("電腦分配完成");
                        }} className="w-full py-2 bg-[#7c3aed] text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"><Shuffle size={14}/> 隨機分配號碼位置</button>
                     </div>
                   )}
                   <button onClick={handleAutoFillPicks} className="w-full bg-[#7c3aed] text-white py-2.5 rounded-xl font-black text-xs shadow-lg hover:bg-[#6d28d9] transition-all active:scale-95">補齊未選號學生號碼</button>
                </div>
            </div>
          )}

          <div className="border-2 border-[#e2e8f0] rounded-2xl divide-y-2 bg-white overflow-hidden max-h-[400px] overflow-y-auto mt-auto shadow-sm">
              <div className="bg-[#f8fafc] px-3 py-2 border-b border-[#f1f5f9]">
                  <div className="text-[10px] font-black text-[#94a3b8] uppercase flex justify-between mb-1">
                      <span>學生名單 (鎖定者置頂)</span>
                      <span>{students.filter(s=>s.isLocked).length} 位已固定</span>
                  </div>
                  {isBingoMode && (
                    <div className="bg-[#fff1f2] border border-[#fecaca] p-2 rounded-lg flex items-start gap-1.5 animate-pulse">
                        <AlertTriangle size={12} className="text-[#e11d48] mt-0.5 shrink-0"/>
                        <p className="text-[9px] font-bold text-[#e11d48] leading-tight">請先點擊鎖頭固定保留位學生，再進行選號，以確保號碼與座位數量對齊。</p>
                    </div>
                  )}
              </div>
              
              {sortedStudents.map(s => {
                  const myPick = studentBingoPicks[s.id];
                  const availableOptions = Array.from({length: participantsCount}, (_, i) => i + 1).filter(n => n === myPick || !pickedNumbers.includes(n));
                  return (
                    <div key={s.id} className={`flex items-center justify-between p-3 transition-colors ${s.isLocked ? 'bg-[#fffbeb]' : 'hover:bg-[#f8fafc]'}`}>
                        <div className="flex flex-col">
                          <span className="text-sm font-black text-[#1e293b]">{s.no} {s.name}</span>
                          {s.isLocked && <span className="text-[9px] font-bold text-[#d97706] uppercase tracking-tighter">座位已固定</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => toggleLock(s.id)} className={`p-2 rounded-lg border-2 transition-all ${s.isLocked ? 'text-[#d97706] border-[#fcd34d] bg-[#fef3c7] shadow-sm' : 'text-[#e2e8f0] border-[#f1f5f9]'}`}>{s.isLocked ? <Lock size={18}/> : <Unlock size={18}/>}</button>
                          {isBingoMode && (
                            s.isLocked ? (
                              <div className="w-14 py-1 border-2 border-amber-200 bg-amber-50 text-amber-600 rounded-lg text-xs font-black text-center">0</div>
                            ) : (
                              <select value={myPick || ''} onChange={e=>setStudentBingoPicks({...studentBingoPicks, [s.id]: Number(e.target.value)})} className="border-2 border-[#ddd6fe] rounded-lg p-1 text-xs font-black text-[#7c3aed] bg-[#f5f3ff] w-14 text-center">
                                    <option value="">號碼</option>
                                    {availableOptions.map(n => <option key={n} value={n}>{n}</option>)}
                              </select>
                            )
                          )}
                        </div>
                    </div>
                  );
              })}
          </div>
        </div>

        <div className="p-5 border-t-2 border-[#f1f5f9] space-y-3 shrink-0 bg-white">
           {isBingoMode ? (
              <div className="flex flex-col gap-3">
                  <button onClick={revealBingo} disabled={Object.keys(bingoMapping).length < participantsCount} className="w-full bg-[#7c3aed] text-white py-4 rounded-2xl font-black text-lg shadow-xl active:scale-95 disabled:opacity-30">確認開獎入座</button>
                  <div className="flex wrap gap-x-4 gap-y-2 justify-center items-center">
                      <button onClick={clearCurrentSeats} className="text-xs font-black text-[#4f46e5] hover:text-[#4338ca] flex items-center gap-1 transition-all"><UserMinus size={12}/> 清除座位</button>
                      <button onClick={clearBingoData} className="text-xs font-black text-red-400 hover:text-red-600 flex items-center gap-1 transition-all"><RotateCcw size={12}/> 清除號碼</button>
                      <button onClick={()=>setIsBingoMode(false)} className="text-xs font-black text-[#94a3b8] hover:text-[#64748b] underline transition-all">取消賓果</button>
                  </div>
              </div>
           ) : (
              <div className="grid grid-cols-2 gap-2">
                <button onClick={handleShuffle} disabled={isSeatShortage} className="h-20 bg-[#4f46e5] text-white rounded-2xl font-black shadow-lg flex flex-col items-center justify-center gap-1 active:scale-95 transition-all shadow-indigo-100 disabled:opacity-50"><Shuffle size={20}/>隨機排位</button>
                <button onClick={initBingoMode} className="h-20 bg-[#7c3aed] text-white rounded-2xl font-black shadow-lg flex flex-col items-center justify-center gap-1 active:scale-95 shadow-purple-100"><Dices size={20}/>賓果模式</button>
                <button onClick={()=>setShowResetConfirm(true)} className="py-3 border-2 border-[#e2e8f0] rounded-xl font-black text-xs text-[#94a3b8] hover:bg-slate-50 transition-all">清空全部</button>
                <button onClick={handleDownload} disabled={isDownloading} className="py-3 border-2 border-[#e2e8f0] rounded-xl font-black text-xs text-[#1e293b] flex items-center justify-center gap-2 hover:bg-slate-50 transition-all">
                    {isDownloading ? <Loader2 size={12} className="animate-spin"/> : <Download size={12}/>} 下載圖片
                </button>
              </div>
           )}
           <div className="space-y-1">
             <p className="text-center text-[9px] text-[#94a3b8] font-bold mt-2 leading-relaxed print:hidden">座位排位系統 由高師大胡凱閔教授、鳳山高中曾耀毅老師合作開發</p>
             <p className="text-center text-[10px] text-[#4f46e5] font-black uppercase tracking-widest print:hidden">累積使用人次：{visitorCount}</p>
           </div>
        </div>
      </div>

      <main className="flex-1 flex flex-col p-6 overflow-hidden relative bg-[#f8fafc]">
        <div className="absolute top-6 right-10 z-20 bg-white p-1 rounded-2xl flex gap-1 border border-[#e2e8f0] shadow-md font-black text-[10px] print:hidden">
            <button onClick={()=>setViewMode('teacher')} className={`px-4 py-2 rounded-xl transition-all ${viewMode==='teacher'?'bg-[#4f46e5] text-white shadow-sm':'text-[#94a3b8] hover:text-[#64748b]'}`}>教師視角</button>
            <button onClick={()=>setViewMode('student')} className={`px-4 py-2 rounded-xl transition-all ${viewMode==='student'?'bg-[#4f46e5] text-white shadow-sm':'text-[#94a3b8] hover:text-[#64748b]'}`}>學生視角</button>
        </div>

        <div ref={gridContainerRef} data-capture-box="true" className="bg-white shadow-2xl rounded-[3rem] p-10 m-auto flex flex-col border-[8px] border-white w-full h-full max-w-[95%] max-h-[95%] overflow-hidden transition-all duration-500 relative">
          <div className="text-center mb-6 shrink-0">
            <h2 className="text-4xl lg:text-5xl font-black text-[#0f172a] tracking-tighter uppercase text-center w-full">
              {isBingoMode ? (bingoType === 'teacher' ? (teacherBingoStep === 'assigning' ? '🎲 手動設置：請設定號碼位置 🎲' : '🎲 賓果模式：號碼已覆蓋 🎲') : '🎲 賓果模式：選號入座中 🎲') : `${classInfo.year || ''} 年 ${classInfo.group || ''} 班 座位表`}
            </h2>
            <div className="mt-2 text-[10px] font-black text-[#94a3b8] tracking-[0.4em] uppercase">{classInfo.date} • {viewMode === 'teacher' ? '教師面向學生' : '學生面向講台'}</div>
          </div>
          
          <div className={`flex flex-1 min-h-0 gap-6 ${viewMode === 'student' ? 'flex-col' : 'flex-col-reverse'}`}>
            <div className="w-full h-10 bg-[#0f172a] text-white mx-auto rounded-xl flex items-center justify-center text-sm tracking-[1.5em] font-black shadow-inner shrink-0">講台 / 黑板</div>

            <div className="grid gap-3 flex-1 min-h-0" style={{ gridTemplateColumns: `repeat(${gridSize.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${gridSize.rows}, minmax(0, 1fr))` }} onDragOver={(e)=>e.preventDefault()}>
              {Array.from({ length: totalGridCells }).map((_, i) => {
                const r = Math.floor(i / gridSize.cols), c = i % gridSize.cols;
                let idx = viewMode === 'student' ? (r * gridSize.cols + c) : ((gridSize.rows - 1 - r) * gridSize.cols + (gridSize.cols - 1 - c));
                const sid = assignments[idx], s = students.find(x => x.id === sid);
                const isInvalid = invalidSeats.includes(idx), luckyNum = bingoMapping[idx];
                const hasConflict = s ? checkConflict(idx, sid, assignments) : false;
                const isTeacherAssigning = isBingoMode && bingoType === 'teacher' && teacherBingoStep === 'assigning';
                const isBingoHidden = isBingoMode && (bingoType === 'computer' || (bingoType === 'teacher' && teacherBingoStep === 'picking')) && luckyNum && !s;

                return (
                  <div key={i} 
                      onClick={() => {
                        if (isEditLayoutMode) setInvalidSeats(prev => prev.includes(idx) ? prev.filter(x=>x!==idx) : [...prev, idx]);
                        if (isTeacherAssigning) handleTeacherAssignNum(idx);
                      }} 
                      onDragOver={(e) => e.preventDefault()}
                      draggable={!!s && !isEditLayoutMode} 
                      onDragStart={() => setDraggedSeatIdx(idx)} 
                      onDrop={() => { 
                          if(isEditLayoutMode || draggedSeatIdx === null || isInvalid) return; 
                          const n = [...assignments]; [n[draggedSeatIdx], n[idx]] = [n[idx], n[draggedSeatIdx]]; setAssignments(n); setDraggedSeatIdx(null); 
                      }}
                      className={`seat-cell-box relative rounded-2xl border-[3px] flex items-center justify-center transition-all duration-300
                      ${isInvalid ? 'bg-[#e2e8f0] border-transparent opacity-40' : (s ? 'bg-white border-[#cbd5e1] shadow-sm' : 'bg-[#f8fafc] border-dashed border-[#e2e8f0]')} 
                      ${isTeacherAssigning && !s && !isInvalid ? 'hover:border-[#7c3aed] cursor-pointer' : ''}
                      ${luckyNum && isTeacherAssigning ? 'bg-[#f5f3ff] border-[#7c3aed] border-solid scale-[1.02]' : ''}
                      ${isBingoHidden ? 'bg-[#7c3aed] border-[#5b21b6] shadow-lg scale-[1.05]' : ''}
                      ${s?.isLocked ? 'ring-[4px] ring-[#f59e0b] border-[#f59e0b] z-10' : ''}
                      ${hasConflict ? 'border-[#ef4444] bg-[#fef2f2] animate-pulse ring-4 ring-[#fee2e2] z-20' : ''}
                      ${isEditLayoutMode ? 'cursor-pointer hover:border-[#ef4444]' : (s && !isBingoMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-default')}`}
                  >
                    {isInvalid ? <Ban className="text-[#94a3b8]" size={20}/> : 
                     isTeacherAssigning && luckyNum && !s ? (
                       <div className="text-2xl font-black text-[#7c3aed] animate-in fade-in zoom-in duration-200">{luckyNum}</div>
                     ) : isTeacherAssigning && !luckyNum && !s ? (
                       <Plus size={20} className="text-[#ddd6fe] hover:text-[#7c3aed] transition-colors"/>
                     ) : isBingoHidden ? (
                       <div className="text-white text-3xl font-black animate-in fade-in zoom-in duration-300">?</div>
                     ) : s ? (
                      <div className="student-name-display w-full h-full flex flex-col items-center justify-center relative select-none">
                        <span className="font-black leading-normal text-center" style={{ fontSize: `calc(100% + ${Math.max(0, 24 - Math.max(gridSize.rows, gridSize.cols) * 1.5)}px)` }}>{s.name}</span>
                        {s.isLocked && !isDownloading && <div className="absolute top-1.5 left-1.5 text-[#f59e0b]"><Lock size={12} strokeWidth={4}/></div>}
                        {hasConflict && <div className="absolute top-1 right-1 text-[#ef4444]"><AlertTriangle size={14} strokeWidth={3}/></div>}
                      </div>
                    ) : <span className="text-[#e2e8f0] text-xs font-black italic opacity-20">{idx + 1}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {showResetConfirm && (
        <div className="fixed inset-0 bg-[#0f172a]/60 z-[250] flex items-center justify-center p-4 backdrop-blur-sm print:hidden">
            <div className="bg-white p-8 rounded-[2.5rem] max-w-xs w-full text-center shadow-2xl animate-in zoom-in">
                <AlertTriangle className="w-16 h-16 text-[#ef4444] mx-auto mb-4"/>
                <h3 className="font-black text-xl mb-6 text-[#1e293b]">確定要清空所有座位與鎖定狀態？</h3>
                <div className="flex gap-4">
                    <button onClick={()=>setShowResetConfirm(false)} className="flex-1 py-3 bg-[#f1f5f9] rounded-2xl font-black text-[#64748b] hover:bg-[#e2e8f0] transition-all">取消</button>
                    <button onClick={handleResetEverything} className="flex-1 py-3 bg-[#ef4444] text-white rounded-2xl font-black hover:bg-[#dc2626] transition-all">確定清空</button>
                </div>
            </div>
        </div>
      )}
    </div>
  );
};

export default SeatingChartApp;