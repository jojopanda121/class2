import React, { useState, useMemo } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
  PieChart, Pie,
} from "recharts";
import {
  Plus, Trash2, Printer, RotateCcw, Building2, FlaskConical,
  Briefcase, Users, Landmark, TrendingUp, ScrollText, ShieldAlert, GitBranch,
} from "lucide-react";

/* ----------------------------- 配置 ----------------------------- */
// 三本账模型（专家修订版）：
//  ① 技术资产账：高校职务成果 IP 经转让/许可/作价投资定价；作价路径由高校资产经营公司持股
//    （科研人员法定奖励由校规另行处理，本工具不建模）。
//  ② 创始人劳动账：下列权重只分"创始人未来服务股权池"，不含 IP 法律所有权价值（已入①），
//    避免对同一贡献重复计价。方法论参考 Demmler Founders' Pie，权重按专家意见校准。
//  ③ 融资与激励账：投资人按估值入股（融资模拟），员工激励池单独预留。
const DIMS = [
  { key: "fulltime", label: "全职持续投入", note: "是否全职、持续年限、机会成本" },
  { key: "futureTech", label: "未来技术领导/持续研发", note: "强调未来研发责任，非专利法律所有权（IP 已入技术资产账）" },
  { key: "mgmt", label: "CEO/经营管理担当", note: "融资、招聘、现金流、经营结果责任" },
  { key: "product", label: "产品化/工程化/注册认证", note: "deep-tech 最易被低估的环节" },
  { key: "resource", label: "BD/客户/产业资源", note: "须可验证可量化；建议另配里程碑归属，勿一次性给足" },
  { key: "capital", label: "创始阶段现金出资", note: "仅适用小额且各方接近；大额出资应拆为投资人身份按估值入股" },
  { key: "idea", label: "最初想法", note: "想法不能代替执行与风险承担" },
];

// 专家建议权重（创始人服务股权池专用，合计100）
const DEFAULT_WEIGHTS = { fulltime: 25, futureTech: 22, mgmt: 20, product: 10, resource: 8, capital: 10, idea: 5 };

const ROLE_TYPES = [
  { key: "scientist", label: "科学家/技术创始人", icon: FlaskConical },
  { key: "ceo", label: "经营合伙人/CEO", icon: Briefcase },
  { key: "cofounder", label: "联合创始人/核心", icon: Users },
];

// 高校成果转化三路径（技术资产账）
const UNI_MODES = [
  { key: "license", label: "长期独占许可＋购买权（高校不持股）" },
  { key: "transfer", label: "技术转让给公司（高校不持股）" },
  { key: "invest", label: "作价投资（高校资产经营公司持股）" },
];

const PALETTE = [
  "#b23a28", "#2c4a6e", "#b5852f", "#5f7350", "#7d5a8c",
  "#3f7d7a", "#a8553c", "#6b6f76", "#94703a", "#4a6a52",
  "#8c4a4a", "#3a5a8c",
];

let _id = 100;
const nid = () => ++_id;

const seedRoles = [
  { id: 1, name: "张教授", type: "scientist", scores: { fulltime: 3, futureTech: 5, mgmt: 2, product: 3, resource: 2, capital: 2, idea: 5 }, direct: 35 },
  { id: 2, name: "李总", type: "ceo", scores: { fulltime: 5, futureTech: 1, mgmt: 5, product: 2, resource: 4, capital: 3, idea: 2 }, direct: 25 },
  { id: 3, name: "王工", type: "cofounder", scores: { fulltime: 5, futureTech: 3, mgmt: 2, product: 5, resource: 1, capital: 2, idea: 2 }, direct: 20 },
];

const seedRounds = [
  { id: 11, name: "天使轮", pre: 8000, inv: 2000, newPool: 0 },
  { id: 12, name: "A轮", pre: 30000, inv: 10000, newPool: 5 },
];

/* ----------------------------- 计算 ----------------------------- */
function weightedScore(scores, weights) {
  return DIMS.reduce((s, d) => s + (Number(scores[d.key]) || 0) * (Number(weights[d.key]) || 0), 0);
}

function computeInitial(roles, uni, pool, scoreMode, weights) {
  // ① 技术资产账：仅"作价投资"路径产生股权，高校资产经营公司持作价全额。
  //   （作价股份的科研人员奖励为法定义务，由校规另行处理，本工具不建模。）
  const uniPct = uni.enabled && uni.mode === "invest" ? Number(uni.techPct) || 0 : 0;
  // ③ 激励账
  const poolPct = Number(pool) || 0;
  // ② 劳动账：创始人服务股权池
  const founderRoom = Math.max(0, 100 - uniPct - poolPct);

  let founders;
  if (scoreMode) {
    const totalScore = roles.reduce((s, r) => s + weightedScore(r.scores, weights), 0) || 1;
    founders = roles.map((r) => ({
      id: r.id, name: r.name, type: r.type, kind: "founder",
      pct: (weightedScore(r.scores, weights) / totalScore) * founderRoom,
    }));
  } else {
    const totalDirect = roles.reduce((s, r) => s + (Number(r.direct) || 0), 0) || 1;
    founders = roles.map((r) => ({
      id: r.id, name: r.name, type: r.type, kind: "founder",
      pct: ((Number(r.direct) || 0) / totalDirect) * founderRoom,
    }));
  }

  const holders = [...founders];
  if (uniPct > 0)
    holders.push({ id: "uni", name: uni.name || "高校资产经营公司", type: "uni", kind: "uni", pct: uniPct, uniMode: uni.mode });
  if (poolPct > 0)
    holders.push({ id: "pool", name: "员工持股平台", type: "pool", kind: "pool", pct: poolPct });
  return holders;
}

function simulate(initial, rounds) {
  const snaps = [{ label: "初始", holders: initial.map((h) => ({ ...h })) }];
  let cur = initial.map((h) => ({ ...h }));
  rounds.forEach((r) => {
    const pre = Number(r.pre) || 0;
    const inv = Number(r.inv) || 0;
    const post = pre + inv;
    const invPct = post > 0 ? (inv / post) * 100 : 0;
    const dil = post > 0 ? pre / post : 1;
    cur = cur.map((h) => ({ ...h, pct: h.pct * dil }));
    cur.push({ id: "inv-" + r.id, name: r.name + "·投资人", kind: "investor", pct: invPct });
    const np = Number(r.newPool) || 0;
    if (np > 0) {
      const scale = (100 - np) / 100;
      cur = cur.map((h) => ({ ...h, pct: h.pct * scale }));
      const pi = cur.findIndex((h) => h.kind === "pool");
      if (pi >= 0) cur[pi].pct += np;
      else cur.push({ id: "pool", name: "员工持股平台", kind: "pool", pct: np });
    }
    snaps.push({ label: r.name + "后", holders: cur.map((h) => ({ ...h })) });
  });
  return snaps;
}

/* ----------------------------- 样式 ----------------------------- */
const CSS = `
.ed-root{--paper:#f3efe6;--panel:#fbf9f3;--ink:#211c17;--ink2:#4a4239;--muted:#8c8475;
  --line:#ddd6c7;--line2:#cfc6b3;--verm:#b23a28;--verm2:#c75a47;--blue:#2c4a6e;
  --font-serif:"Songti SC","STSong","SimSun",Georgia,serif;
  --font-sans:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  --font-mono:"SF Mono",ui-monospace,Menlo,monospace;
  background:var(--paper);color:var(--ink);font-family:var(--font-sans);
  font-size:14px;line-height:1.55;padding:28px 22px 60px;min-height:100%;
  background-image:linear-gradient(rgba(180,170,150,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(180,170,150,.06) 1px,transparent 1px);
  background-size:26px 26px;}
.ed-wrap{max-width:1080px;margin:0 auto;}
.ed-head{display:flex;align-items:flex-start;gap:16px;border-bottom:2px solid var(--ink);padding-bottom:16px;margin-bottom:26px;}
.ed-seal{flex:none;width:54px;height:54px;border:2px solid var(--verm);border-radius:9px;color:var(--verm);
  font-family:var(--font-serif);font-weight:700;font-size:13px;display:grid;place-content:center;text-align:center;
  letter-spacing:1px;line-height:1.15;transform:rotate(-3deg);box-shadow:inset 0 0 0 2px rgba(178,58,40,.12);}
.ed-title{font-family:var(--font-serif);font-size:25px;font-weight:700;letter-spacing:1px;margin:0;}
.ed-sub{color:var(--muted);font-size:12.5px;margin-top:3px;letter-spacing:.3px;}
.ed-panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:20px 20px 22px;margin-bottom:22px;
  box-shadow:0 1px 0 rgba(0,0,0,.02),0 12px 28px -22px rgba(40,30,20,.35);}
.ed-sec-h{display:flex;align-items:center;gap:9px;font-family:var(--font-serif);font-size:17px;font-weight:700;margin:0 0 4px;}
.ed-sec-h .n{color:var(--verm);font-size:13px;border:1px solid var(--verm);border-radius:50%;width:21px;height:21px;
  display:grid;place-content:center;flex:none;font-family:var(--font-mono);}
.ed-sec-d{color:var(--muted);font-size:12.5px;margin:0 0 16px;}
.ed-grid{display:grid;gap:13px;}
.ed-card{background:#fff;border:1px solid var(--line);border-radius:9px;padding:13px 14px;position:relative;}
.ed-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.ed-inp{font-family:var(--font-sans);font-size:13.5px;border:1px solid var(--line2);background:#fff;border-radius:6px;
  padding:6px 9px;color:var(--ink);outline:none;}
.ed-inp:focus{border-color:var(--blue);}
.ed-name{font-weight:600;width:120px;}
.ed-sel{font-family:var(--font-sans);font-size:12.5px;border:1px solid var(--line2);background:#fff;border-radius:6px;padding:6px 8px;color:var(--ink2);}
.ed-dims{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 12px;margin-top:11px;}
.ed-dim{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;color:var(--ink2);}
.ed-dim input{width:46px;text-align:center;}
.ed-num{font-family:var(--font-mono);}
.ed-btn{font-family:var(--font-sans);font-size:13px;border:1px solid var(--line2);background:#fff;border-radius:7px;
  padding:7px 13px;cursor:pointer;color:var(--ink2);display:inline-flex;align-items:center;gap:6px;transition:.15s;}
.ed-btn:hover{border-color:var(--ink);color:var(--ink);}
.ed-btn-p{background:var(--ink);color:var(--paper);border-color:var(--ink);}
.ed-btn-p:hover{background:#000;color:#fff;}
.ed-icbtn{border:none;background:none;cursor:pointer;color:var(--muted);padding:3px;display:grid;place-content:center;border-radius:5px;}
.ed-icbtn:hover{color:var(--verm);background:rgba(178,58,40,.07);}
.ed-toggle{display:inline-flex;border:1px solid var(--line2);border-radius:7px;overflow:hidden;}
.ed-toggle button{border:none;background:#fff;padding:7px 14px;font-size:13px;cursor:pointer;color:var(--muted);font-family:var(--font-sans);}
.ed-toggle button.on{background:var(--ink);color:var(--paper);}
.ed-tag{font-size:11px;padding:2px 7px;border-radius:20px;border:1px solid currentColor;font-weight:600;letter-spacing:.2px;}
.ed-tbl{width:100%;border-collapse:collapse;font-size:13px;}
.ed-tbl th{text-align:left;font-weight:600;color:var(--muted);font-size:11.5px;letter-spacing:.5px;
  border-bottom:1px solid var(--line2);padding:7px 9px;}
.ed-tbl td{border-bottom:1px solid var(--line);padding:8px 9px;}
.ed-tbl td.r,.ed-tbl th.r{text-align:right;font-family:var(--font-mono);}
.ed-bar{height:9px;border-radius:5px;background:var(--line);overflow:hidden;}
.ed-bar>i{display:block;height:100%;}
.ed-callout{border-left:3px solid var(--verm);background:rgba(178,58,40,.05);padding:11px 14px;border-radius:0 7px 7px 0;font-size:13px;color:var(--ink2);}
.ed-list{margin:0;padding:0;list-style:none;}
.ed-list li{padding:9px 0;border-bottom:1px dashed var(--line2);display:flex;gap:10px;align-items:flex-start;font-size:13px;}
.ed-list li:last-child{border-bottom:none;}
.ed-list .k{flex:none;color:var(--verm);font-family:var(--font-serif);font-weight:700;}
.ed-mini{font-size:11.5px;color:var(--muted);}
.ed-foot{text-align:center;color:var(--muted);font-size:11.5px;margin-top:30px;line-height:1.7;}
.ed-pillrow{display:flex;gap:7px;flex-wrap:wrap;}
.ed-pill{font-size:11.5px;background:#fff;border:1px solid var(--line2);border-radius:20px;padding:3px 10px;color:var(--ink2);font-family:var(--font-mono);}
@media print{.ed-root{background:#fff;}.ed-noprint{display:none!important;}.ed-panel{box-shadow:none;break-inside:avoid;}}
@media(max-width:720px){.ed-dims{grid-template-columns:repeat(2,1fr);}}
`;

/* ----------------------------- 组件 ----------------------------- */
function SectionH({ n, icon: Icon, title, desc }) {
  return (
    <>
      <h2 className="ed-sec-h"><span className="n">{n}</span>{Icon && <Icon size={18} strokeWidth={1.7} />}{title}</h2>
      {desc && <p className="ed-sec-d">{desc}</p>}
    </>
  );
}

function colorFor(name, map) {
  if (!(name in map)) map[name] = PALETTE[Object.keys(map).length % PALETTE.length];
  return map[name];
}

function typeMeta(t) {
  if (t === "uni") return { label: "高校资产经营公司", color: "#2c4a6e" };
  if (t === "pool") return { label: "员工持股平台", color: "#5f7350" };
  if (t === "investor") return { label: "投资人", color: "#8c8475" };
  const r = ROLE_TYPES.find((x) => x.key === t);
  return { label: r ? r.label : "创始人", color: "#b23a28" };
}

/* 股权架构图 SVG */
function StructureSVG({ holders, uni }) {
  const list = [...holders].sort((a, b) => b.pct - a.pct);
  const W = 980, n = list.length;
  const top = 70, boxW = Math.min(150, (W - 40) / n - 14), gap = (W - 40 - boxW * n) / Math.max(1, n - 1);
  const cmap = {};
  const compX = W / 2, compY = 26, compW = 250, compH = 50;
  const rowY = 250;
  return (
    <svg viewBox={`0 0 ${W} 360`} style={{ width: "100%", height: "auto", fontFamily: "var(--font-sans)" }}>
      <rect x={compX - compW / 2} y={compY} width={compW} height={compH} rx="8" fill="#211c17" />
      <text x={compX} y={compY + 21} textAnchor="middle" fill="#f3efe6" fontSize="14" fontWeight="700">目标公司（拟上市主体）</text>
      <text x={compX} y={compY + 38} textAnchor="middle" fill="#cfc6b3" fontSize="10.5">同股同权 · 实控人通过协议/平台集中表决权</text>
      {list.map((h, i) => {
        const x = 20 + i * (boxW + gap), cx = x + boxW / 2;
        const c = colorFor(h.name, cmap);
        const tm = typeMeta(h.type || h.kind);
        const isPlat = h.kind === "pool", isUni = h.kind === "uni";
        const bh = isPlat || isUni ? 76 : 58;
        return (
          <g key={h.id || i}>
            <path d={`M ${compX} ${compY + compH} C ${compX} ${compY + compH + 55}, ${cx} ${rowY - 55}, ${cx} ${rowY}`}
              stroke="#b5ab95" strokeWidth="1.2" fill="none" />
            <rect x={(cx - 16)} y={(rowY - compH - 60) + 24} width="34" height="15" rx="7.5" fill="#f3efe6" stroke="#ddd6c7" opacity="0" />
            <text x={cx} y={(rowY + compY + compH) / 2 - 2} textAnchor="middle" fill={c} fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">
              {h.pct.toFixed(1)}%
            </text>
            <rect x={x} y={rowY} width={boxW} height={bh} rx="7" fill="#fff" stroke={c} strokeWidth="1.4" />
            <rect x={x} y={rowY} width={boxW} height="4" rx="2" fill={c} />
            <text x={cx} y={rowY + 22} textAnchor="middle" fill="#211c17" fontSize="12.5" fontWeight="600">{h.name}</text>
            <text x={cx} y={rowY + 38} textAnchor="middle" fill="#8c8475" fontSize="10">{tm.label}</text>
            {isPlat && <text x={cx} y={rowY + 56} textAnchor="middle" fill="#5f7350" fontSize="9.5">有限合伙·GP=实控人</text>}
            {isPlat && <text x={cx} y={rowY + 68} textAnchor="middle" fill="#5f7350" fontSize="9.5">分股不分权</text>}
            {isUni && <text x={cx} y={rowY + 56} textAnchor="middle" fill="#2c4a6e" fontSize="9.5">IP作价投资·单一主体持股</text>}
            {isUni && <text x={cx} y={rowY + 68} textAnchor="middle" fill="#2c4a6e" fontSize="9.5">定价/公示≥15日/集体决策/国资管理</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function App() {
  const [scoreMode, setScoreMode] = useState(true);
  const [roles, setRoles] = useState(seedRoles);
  const [pool, setPool] = useState(15);
  const [uni, setUni] = useState({ enabled: true, name: "高校资产经营公司", mode: "invest", techPct: 16 });
  const [rounds, setRounds] = useState(seedRounds);
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const wTotal = DIMS.reduce((s, d) => s + (Number(weights[d.key]) || 0), 0);

  const initial = useMemo(() => computeInitial(roles, uni, pool, scoreMode, weights), [roles, uni, pool, scoreMode, weights]);
  const snaps = useMemo(() => simulate(initial, rounds), [initial, rounds]);
  const cmap = useMemo(() => {
    const m = {}; snaps.forEach((s) => s.holders.forEach((h) => colorFor(h.name, m))); return m;
  }, [snaps]);

  // 控制权分析（专家规则：明确一名经营型创始人为实控人，≥30% 更易解释）
  const sorted = [...initial].sort((a, b) => b.pct - a.pct);
  const top = sorted[0];
  const founderSorted = initial.filter((h) => h.kind === "founder").sort((a, b) => b.pct - a.pct);
  const founderSum = founderSorted.reduce((s, h) => s + h.pct, 0);
  const platPct = (initial.find((h) => h.kind === "pool") || {}).pct || 0;
  // 核心表决权块 = 创始团队 + 平台(GP=实控人)
  const controlBlock = founderSum + platPct;
  const ctrlLevel = controlBlock >= 50 ? "稳固" : controlBlock >= 34 ? "可控（具否决权）" : "脆弱";
  const ceoTop = founderSorted[0] && founderSorted[0].type === "ceo";
  const nearTie = founderSorted.length >= 2 && Math.abs(founderSorted[0].pct - founderSorted[1].pct) < 5;

  const chartData = snaps.map((s) => {
    const row = { round: s.label };
    s.holders.forEach((h) => { row[h.name] = +(h.pct.toFixed(2)); });
    return row;
  });
  const allNames = Object.keys(cmap);

  const updRole = (id, fn) => setRoles((rs) => rs.map((r) => (r.id === id ? fn(r) : r)));
  const updScore = (id, k, v) => updRole(id, (r) => ({ ...r, scores: { ...r.scores, [k]: Math.max(0, Math.min(5, Number(v) || 0)) } }));

  const addRole = () => setRoles((rs) => [...rs, { id: nid(), name: "新成员", type: "cofounder", scores: { fulltime: 3, futureTech: 2, mgmt: 2, product: 2, resource: 1, capital: 1, idea: 1 }, direct: 10 }]);
  const addRound = () => setRounds((rs) => [...rs, { id: nid(), name: "新一轮", pre: 50000, inv: 15000, newPool: 0 }]);

  const reset = () => { setRoles(seedRoles); setPool(15); setUni({ enabled: true, name: "高校资产经营公司", mode: "invest", techPct: 16 }); setRounds(seedRounds); setScoreMode(true); setWeights(DEFAULT_WEIGHTS); };

  return (
    <div className="ed-root">
      <style>{CSS}</style>
      <div className="ed-wrap">
        <div className="ed-head">
          <div className="ed-seal">股权<br />架构</div>
          <div style={{ flex: 1 }}>
            <h1 className="ed-title">股权架构设计器</h1>
            <div className="ed-sub">高校成果转化·三本账模型 · 技术资产账（高校 IP 路径）/ 创始人劳动账（服务股权打分）/ 融资与激励账 · 适配中国法律体系</div>
          </div>
          <div className="ed-row ed-noprint" style={{ alignSelf: "center" }}>
            <button className="ed-btn" onClick={reset}><RotateCcw size={14} />重置</button>
            <button className="ed-btn ed-btn-p" onClick={() => window.print()}><Printer size={14} />打印/导出</button>
          </div>
        </div>

        {/* 1 角色 */}
        <div className="ed-panel">
          <SectionH n="1" icon={Users} title="创始人劳动账：服务股权池打分" desc="三本账模型：本节只分「创始人未来服务股权」。IP 法律所有权价值已入技术资产账（下方高校卡片），勿在打分中重复计入。每维 0–5 分 × 权重。" />
          <div className="ed-row ed-noprint" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <div className="ed-toggle">
              <button className={scoreMode ? "on" : ""} onClick={() => setScoreMode(true)}>按贡献打分</button>
              <button className={!scoreMode ? "on" : ""} onClick={() => setScoreMode(false)}>直接输入比例</button>
            </div>
            <button className="ed-btn" onClick={() => setWeights(DEFAULT_WEIGHTS)}>恢复建议权重</button>
          </div>
          {scoreMode && (
            <div className="ed-card ed-noprint" style={{ marginBottom: 14, background: "#fff" }}>
              <div className="ed-row" style={{ justifyContent: "space-between", marginBottom: 9 }}>
                <strong style={{ fontFamily: "var(--font-serif)", fontSize: 13.5 }}>维度权重（可改，合计 {wTotal}%）</strong>
                <span className="ed-mini">仅分创始人服务股权池；不含高校技术作价与投资人股份</span>
              </div>
              <div className="ed-dims">
                {DIMS.map((d) => (
                  <label className="ed-dim" key={d.key} title={d.note}>
                    <span>{d.label}</span>
                    <span className="ed-row" style={{ gap: 3 }}>
                      <input className="ed-inp ed-num" style={{ width: 48 }} type="number" min="0" value={weights[d.key]}
                        onChange={(e) => setWeights({ ...weights, [d.key]: Math.max(0, Number(e.target.value) || 0) })} />
                      <span className="ed-mini">%</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="ed-mini" style={{ marginTop: 9, lineHeight: 1.6 }}>
                要点：「未来技术领导」强调持续研发责任，不是专利所有权（后者属高校，经技术资产账定价）。「BD/资源」权重压低至 8%，且建议对资源型股权采用「时间＋业务里程碑」双重归属（首个付费客户、约定订单额、产品注册、产业投资到位等），勿因人脉一次性给足永久股权——上市审计可能认定股份支付或利益输送。大额现金出资者应拆为两个身份：创始人按服务取得创始股 + 投资人按统一估值取得投资股，避免重复计价。
              </div>
            </div>
          )}

          <div className="ed-grid">
            {roles.map((r) => {
              const Icon = (ROLE_TYPES.find((t) => t.key === r.type) || ROLE_TYPES[2]).icon;
              return (
                <div className="ed-card" key={r.id}>
                  <div className="ed-row" style={{ justifyContent: "space-between" }}>
                    <div className="ed-row">
                      <Icon size={17} strokeWidth={1.7} color="#b23a28" />
                      <input className="ed-inp ed-name" value={r.name} onChange={(e) => updRole(r.id, (x) => ({ ...x, name: e.target.value }))} />
                      <select className="ed-sel" value={r.type} onChange={(e) => updRole(r.id, (x) => ({ ...x, type: e.target.value }))}>
                        {ROLE_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                      </select>
                      {!scoreMode && (
                        <span className="ed-row" style={{ gap: 5 }}>
                          <input className="ed-inp ed-num" style={{ width: 60 }} type="number" value={r.direct}
                            onChange={(e) => updRole(r.id, (x) => ({ ...x, direct: e.target.value }))} />
                          <span className="ed-mini">相对权重</span>
                        </span>
                      )}
                    </div>
                    <button className="ed-icbtn ed-noprint" onClick={() => setRoles((rs) => rs.filter((x) => x.id !== r.id))}><Trash2 size={15} /></button>
                  </div>
                  {scoreMode && (
                    <div className="ed-dims">
                      {DIMS.map((d) => (
                        <label className="ed-dim" key={d.key}>
                          <span>{d.label}</span>
                          <input className="ed-inp ed-num" type="number" min="0" max="5" value={r.scores[d.key]}
                            onChange={(e) => updScore(r.id, d.key, e.target.value)} />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button className="ed-btn ed-noprint" style={{ marginTop: 13 }} onClick={addRole}><Plus size={14} />添加成员</button>

          <div className="ed-row" style={{ marginTop: 18, gap: 24, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div className="ed-card" style={{ flex: "1 1 320px" }}>
              <div className="ed-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <strong style={{ fontFamily: "var(--font-serif)", display: "flex", alignItems: "center", gap: 6 }}><Landmark size={16} color="#2c4a6e" />技术资产账：高校 IP 路径</strong>
                <label className="ed-mini ed-row" style={{ gap: 5 }}>
                  <input type="checkbox" checked={uni.enabled} onChange={(e) => setUni({ ...uni, enabled: e.target.checked })} />纳入
                </label>
              </div>
              {uni.enabled && (
                <div className="ed-grid" style={{ gap: 8 }}>
                  <input className="ed-inp" value={uni.name} onChange={(e) => setUni({ ...uni, name: e.target.value })} />
                  <select className="ed-sel" value={uni.mode} onChange={(e) => setUni({ ...uni, mode: e.target.value })}>
                    {UNI_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                  {uni.mode === "invest" && (
                    <>
                      <label className="ed-dim" style={{ justifyContent: "flex-start", gap: 8 }}>
                        <span>技术包作价持股</span>
                        <input className="ed-inp ed-num" style={{ width: 58 }} type="number" value={uni.techPct} onChange={(e) => setUni({ ...uni, techPct: e.target.value })} /> %
                      </label>
                      <div className="ed-mini">
                        以高校资产经营公司等<b>单一指定主体</b>持股，避免校院多层交叉。须履行定价/校内公示（≥15日）/集体决策/国有股权管理程序。注：作价股份中对科研人员的法定奖励（《促进科技成果转化法》第45条，提取比例不低于 50%）由学校按校规另行处理，本工具不建模、不拆分。
                      </div>
                    </>
                  )}
                  {uni.mode === "license" && (
                    <div className="ed-callout">长期独占许可＋分期许可费/销售提成＋里程碑购买权：高校<b>不持股</b>，公司初期现金压力小，适合技术早期、产业化不确定。许可期限、终止权、<b>改进技术归属</b>必须严格设计——公司命脉系于许可存续。</div>
                  )}
                  {uni.mode === "transfer" && (
                    <div className="ed-callout">一次性转让：核心 IP 完整入公司，<b>融资和上市最干净</b>，适合技术成熟、有资金、以 IPO 为长期目标的项目。须支付转让价款，履行定价、校内公示（≥15日）、审批程序；转让对价中对完成人的现金/股权奖励按校规执行。</div>
                  )}
                </div>
              )}
            </div>
            <div className="ed-card" style={{ flex: "1 1 220px" }}>
              <strong style={{ fontFamily: "var(--font-serif)", display: "flex", alignItems: "center", gap: 6 }}><Users size={16} color="#5f7350" />期权池（员工持股平台）</strong>
              <label className="ed-dim" style={{ justifyContent: "flex-start", gap: 8, marginTop: 10 }}>
                <span>融资前预留</span>
                <input className="ed-inp ed-num" style={{ width: 64 }} type="number" value={pool} onChange={(e) => setPool(e.target.value)} /> %
              </label>
              <div className="ed-mini" style={{ marginTop: 8 }}>建议 12–18%。单一有限合伙平台，GP=实控人（分股不分权）；勿多层嵌套、勿代持——证监会重点核查代持、隐名股东、多层嵌套与异常低价入股。</div>
            </div>
          </div>
        </div>

        {/* 2 初始股权 */}
        <div className="ed-panel">
          <SectionH n="2" icon={TrendingUp} title="初始股权与控制权" desc="按贡献分配剩余比例（已扣除大学持股与期权池），并给出控制权稳定性判断。" />
          <div className="ed-row" style={{ gap: 26, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ width: 230, height: 230, flex: "none" }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={sorted} dataKey="pct" nameKey="name" cx="50%" cy="50%" outerRadius={95} innerRadius={48} paddingAngle={1.5} stroke="#fbf9f3" strokeWidth={2}>
                    {sorted.map((h) => <Cell key={h.id} fill={colorFor(h.name, cmap)} />)}
                  </Pie>
                  <Tooltip formatter={(v) => v.toFixed(2) + "%"} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={{ flex: "1 1 380px" }}>
              <table className="ed-tbl">
                <thead><tr><th>股东</th><th>角色 / 构成</th><th className="r">比例</th><th style={{ width: 130 }}></th></tr></thead>
                <tbody>
                  {sorted.map((h) => (
                    <tr key={h.id}>
                      <td><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: colorFor(h.name, cmap), marginRight: 7 }} />{h.name}</td>
                      <td className="ed-mini">{typeMeta(h.type || h.kind).label}</td>
                      <td className="r" style={{ fontWeight: 600 }}>{h.pct.toFixed(2)}%</td>
                      <td><div className="ed-bar"><i style={{ width: h.pct + "%", background: colorFor(h.name, cmap) }} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="ed-callout" style={{ marginTop: 16, borderLeftColor: ctrlLevel === "脆弱" ? "#b23a28" : "#5f7350", background: ctrlLevel === "脆弱" ? "rgba(178,58,40,.05)" : "rgba(95,115,80,.07)" }}>
            <b>控制权研判：</b>第一大股东 <b>{top ? top.name : "—"}（{top ? top.pct.toFixed(1) : 0}%）</b>。
            核心表决权块（创始团队＋平台 GP）合计 <b>{controlBlock.toFixed(1)}%</b> → <b>{ctrlLevel}</b>。
            {!ceoTop && " 提示：第一大创始人非经营型（CEO）角色——应明确一名经营型创始人为实控人（经一致行动安排），避免高校、科学家、CEO 三方僵局。"}
            {nearTie && " 警告：前两位创始人比例接近（差距<5%），易形成僵局，必须确立单一开车人。"}
            {founderSorted[0] && founderSorted[0].pct < 30 && " 注意：最大创始人不足 30%——实控人直接或间接控制 30% 以上表决权更容易向审核解释。"}
            {" "}不依赖短期可解除的表决权委托维持控制；不为表面控制签与实际经营不符的一致行动协议。
          </div>

          <div style={{ marginTop: 18 }}>
            <strong style={{ fontFamily: "var(--font-serif)", fontSize: 14.5 }}>稳健初始结构示例（口径：首轮种子融资后完全摊薄）</strong>
            <div className="ed-mini" style={{ margin: "3px 0 10px" }}>
              假设高校技术包作价投资，由高校资产经营公司单一主体持股；科研人员法定奖励由学校按校规另行处理，不在本表建模。
            </div>
            <table className="ed-tbl">
              <thead><tr><th>股东/股权池</th><th className="r">示例</th><th className="r">建议区间</th><th>性质与理由</th></tr></thead>
              <tbody>
                <tr><td>CEO/经营型主创始人</td><td className="r">32%</td><td className="r">30–40%</td><td className="ed-mini">明确实控人；服务股权，附 4 年归属。</td></tr>
                <tr><td>科学家创始人</td><td className="r">20%</td><td className="r">15–25%</td><td className="ed-mini">服务股权，补偿未来全职研发/产品化，附归属与回购；非 IP 所有权对价。</td></tr>
                <tr><td>其他核心创始人（工程/产品/产业化）</td><td className="r">12%</td><td className="r">8–15%</td><td className="ed-mini">服务股权；deep-tech 最易低估产品化环节。</td></tr>
                <tr><td>高校资产经营公司（保留）</td><td className="r">8%</td><td className="r">5–12%</td><td className="ed-mini">单一主体持股，避免校院多层交叉；持股不高可给观察员席而非董事席。</td></tr>
                <tr><td>员工激励池</td><td className="r">15%</td><td className="r">12–18%</td><td className="ed-mini">单一有限合伙平台。</td></tr>
                <tr><td>种子投资人</td><td className="r">7%</td><td className="r">按真实估值</td><td className="ed-mini">融资账：按统一估值入股，不与贡献评分混算。</td></tr>
              </tbody>
            </table>
            <div className="ed-mini" style={{ marginTop: 8 }}>避免两种结构：高校持股过高却不实际经营（拖累市场化决策）；高校、科学家、CEO 三方各约 1/3（极易僵局）。区间为模板，非定论。</div>
          </div>
        </div>

        {/* 3 架构图 */}
        <div className="ed-panel">
          <SectionH n="3" icon={GitBranch} title="股权架构图" desc="拟上市主体在上，股东在下；高校经资产经营公司单一主体持股、员工经有限合伙平台持股。" />
          <StructureSVG holders={initial} uni={uni} />
        </div>

        {/* 4 权力 + 章程 */}
        <div className="ed-panel">
          <SectionH n="4" icon={ScrollText} title="权力分配与章程要点" desc="基于当前架构自动生成的落地建议（中国《公司法》框架）。具体条款请由律师定稿。" />
          <div className="ed-row" style={{ gap: 22, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 320px" }}>
              <strong style={{ fontFamily: "var(--font-serif)", fontSize: 15 }}>权力分配方案</strong>
              <ul className="ed-list" style={{ marginTop: 8 }}>
                <li><span className="k">实控人</span><span>明确一名<b>经营型创始人</b>为实际控制人{founderSorted[0] ? `（当前第一大创始人：${founderSorted[0].name}）` : ""}；其直接或间接控制 <b>30% 以上表决权</b>更容易向审核解释。不依赖短期可解除的表决权委托；不签与实际经营不符的一致行动协议。</span></li>
                <li><span className="k">董事会</span><span>先设 3 或 5 席。稳健 5 席：<b>创始团队 3 席 + 投资人 1 席 + 高校/产业方/独立行业人士 1 席</b>。高校持股不高时给<b>观察员席</b>而非董事席。</span></li>
                <li><span className="k">高校否决权</span><span>集中于<b>核心 IP 处置、关联交易、公司清算</b>等少数事项；不得对预算、招聘、产品定价、日常融资全面一票否决，否则削弱实控人认定与决策效率。</span></li>
                <li><span className="k">持股平台</span><span>员工经<b>单一</b>有限合伙平台间接持股，GP=实控人，分股不分权；勿多层嵌套、勿代持。</span></li>
                <li><span className="k">稳定窗口</span><span>科创板/创业板重点关注最近 2 年、主板最近 3 年实控人是否变化；核心技术、主要资产和股权不得存在重大权属纠纷。</span></li>
              </ul>
            </div>
            <div style={{ flex: "1 1 320px" }}>
              <strong style={{ fontFamily: "var(--font-serif)", fontSize: 15 }}>章程/协议必写条款（动态归属）</strong>
              <ul className="ed-list" style={{ marginTop: 8 }}>
                <li><span className="k">服务股</span><span>所有基于未来投入的股权<b>不得成立当天无条件全部成熟</b>：4 年归属期、1 年悬崖期、其后按月/季归属；全职研发与管理岗按服务时间归属。</span></li>
                <li><span className="k">里程碑</span><span>BD/资源型股权用<b>「时间＋业务里程碑」双重归属</b>：首个付费客户、约定订单额、产品注册/行业准入、产业投资到位、可持续渠道建立。</span></li>
                <li><span className="k">回购</span><span>未归属部分离职时由<b>指定创始人/持股平台/指定第三方按原始价格</b>受让回购；已归属部分按正常离职/违约离职分别定价。勿照搬美式"公司任意回购"——有限公司层面经创始股东受让、平台份额回购或依法减资实现（定向减资须章程/全体股东事先约定，《公司法》第224条）。</span></li>
                <li><span className="k">转让</span><span>股权转让限制、其他股东优先购买权（《公司法》第84条）、对外转让锁定、领售/随售权，与章程同步设计。</span></li>
              </ul>
            </div>
          </div>
          <div style={{ marginTop: 18 }}>
            <strong style={{ fontFamily: "var(--font-serif)", fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}><ShieldAlert size={17} color="#b23a28" />合规红线（证监会持续重点核查）</strong>
            <ul className="ed-list" style={{ marginTop: 8 }}>
              <li><span className="k">核查项</span><span><b>代持、隐名股东、多层嵌套平台、异常低价入股、临近上市突击入股</b>——一项都不要碰；客户/供应商/顾问低价取得股份可能被认定股份支付或利益输送。</span></li>
              <li><span className="k">高校程序</span><span>转让/许可/作价均须履行<b>定价、校内公示（≥15日）、集体决策、国有股权管理</b>程序；中央级高校可自主决定是否评估，地方高校另看地方规定。</span></li>
              <li><span className="k">婚姻/继承</span><span>创始人股权属夫妻共同财产，需配偶确认 + 婚内财产协议；章程预设继承人股东资格处理（《公司法》第90条）。</span></li>
              <li><span className="k">竞业/IP</span><span>竞业限制须付补偿金方有效（≤2年）+ 保密 + 职务发明与离职后 IP 归属写死（《专利法》第6条）。</span></li>
              <li><span className="k">税</span><span>符合条件的股权激励按财税〔2016〕101 号递延纳税；高校作价投资相关个税政策另行确认。</span></li>
            </ul>
          </div>
        </div>

        {/* 5 融资模拟 */}
        <div className="ed-panel">
          <SectionH n="5" icon={Building2} title="多轮融资稀释模拟" desc="单位：万元（人民币）。投后估值 = 投前估值 + 融资额；本轮新增期权池按比例稀释全体。" />
          <div className="ed-grid ed-noprint" style={{ marginBottom: 16 }}>
            {rounds.map((r, i) => (
              <div className="ed-card" key={r.id}>
                <div className="ed-row" style={{ justifyContent: "space-between" }}>
                  <div className="ed-row">
                    <input className="ed-inp ed-name" value={r.name} onChange={(e) => setRounds((rs) => rs.map((x) => x.id === r.id ? { ...x, name: e.target.value } : x))} />
                    <label className="ed-dim" style={{ gap: 6 }}><span className="ed-mini">投前估值</span><input className="ed-inp ed-num" style={{ width: 80 }} type="number" value={r.pre} onChange={(e) => setRounds((rs) => rs.map((x) => x.id === r.id ? { ...x, pre: e.target.value } : x))} /></label>
                    <label className="ed-dim" style={{ gap: 6 }}><span className="ed-mini">融资额</span><input className="ed-inp ed-num" style={{ width: 80 }} type="number" value={r.inv} onChange={(e) => setRounds((rs) => rs.map((x) => x.id === r.id ? { ...x, inv: e.target.value } : x))} /></label>
                    <label className="ed-dim" style={{ gap: 6 }}><span className="ed-mini">新增池%</span><input className="ed-inp ed-num" style={{ width: 56 }} type="number" value={r.newPool} onChange={(e) => setRounds((rs) => rs.map((x) => x.id === r.id ? { ...x, newPool: e.target.value } : x))} /></label>
                    <span className="ed-pill">投后 {(Number(r.pre) + Number(r.inv)).toLocaleString()} · 本轮释放 {((Number(r.inv) / (Number(r.pre) + Number(r.inv) || 1)) * 100).toFixed(1)}%</span>
                  </div>
                  <button className="ed-icbtn" onClick={() => setRounds((rs) => rs.filter((x) => x.id !== r.id))}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
            <button className="ed-btn" style={{ alignSelf: "flex-start" }} onClick={addRound}><Plus size={14} />添加一轮</button>
          </div>

          <div style={{ width: "100%", height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <XAxis dataKey="round" tick={{ fontSize: 12, fill: "#4a4239" }} axisLine={{ stroke: "#cfc6b3" }} tickLine={false} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: "#8c8475" }} axisLine={false} tickLine={false} domain={[0, 100]} />
                <Tooltip formatter={(v) => (v ? v.toFixed(2) + "%" : "—")} contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #ddd6c7" }} />
                {allNames.map((name) => (
                  <Bar key={name} dataKey={name} stackId="a" fill={cmap[name]} maxBarSize={64} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <table className="ed-tbl" style={{ marginTop: 16 }}>
            <thead>
              <tr><th>股东</th>{snaps.map((s) => <th key={s.label} className="r">{s.label}</th>)}</tr>
            </thead>
            <tbody>
              {allNames.map((name) => (
                <tr key={name}>
                  <td><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: cmap[name], marginRight: 7 }} />{name}</td>
                  {snaps.map((s) => {
                    const h = s.holders.find((x) => x.name === name);
                    return <td key={s.label} className="r">{h ? h.pct.toFixed(1) + "%" : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ed-foot">
          本工具为团队内部讨论/教学用的结构化测算器，所有比例、估值、条款建议均为示意。<br />
          最终股权方案、章程条款、国资评估与税务处理须由律师、会计师及保荐机构按实际情况定稿。
        </div>
      </div>
    </div>
  );
}
