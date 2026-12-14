import { useState } from "react";
import { fmtPeople } from "../engine/math.js";

const UNIT_LABEL = {
  engine: "Engine",
  squad: "Rescue truck",
  ambulance: "Ambulance",
  boat: "Rescue boat",
};
const UNIT_ICON = { engine: "🚒", squad: "🛻", ambulance: "🚑", boat: "🚤" };
const KIND = {
  fire: { icon: "🔥", label: "Fire" },
  rescue: { icon: "🧱", label: "People trapped" },
  casualty: { icon: "🩹", label: "Casualties" },
  flood: { icon: "🌊", label: "Stranded by water" },
};
const STATE = {
  idle: "At base",
  enroute: "On the way",
  onscene: "Working",
  loading: "Loading people",
  transport: "Taking people",
  handover: "Handing over",
  return: "Going back",
  lost: "Lost",
  outside: "Not here yet",
};

/** Seconds as "45 s", "12 min" or "2 h 05". */
function dur(s) {
  if (s == null) return "";
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/**
 * The response: open incidents (most urgent first) and the units. Clicking
 * one moves the camera to it.
 */
export default function OpsPanel({ s, game, onClose }) {
  const [tab, setTab] = useState("incidents");
  const ops = s.sim.ops;
  if (!ops) return null;
  const busy = ops.units.filter(
    (u) => !["idle", "lost", "outside"].includes(u.state),
  ).length;
  const free = ops.units.filter((u) => u.state === "idle").length;
  const tabBtn = (k, label) => (
    <button
      onClick={() => setTab(k)}
      className={`rounded px-2 py-1 text-xs ${tab === k ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"}`}
    >
      {label}
    </button>
  );
  return (
    <div className="panel fadein p-3">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-bold text-white">Response</span>
        {onClose && (
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white"
            aria-label="Close the response panel"
          >
            ✕
          </button>
        )}
      </div>
      <div className="mb-2 text-[11px] text-slate-400">
        {busy} out · {free} at base · {ops.incidents.length} open incident
        {ops.incidents.length === 1 ? "" : "s"}
      </div>
      <div className="mb-2 flex gap-1">
        {tabBtn("incidents", `Incidents (${ops.incidents.length})`)}
        {tabBtn("units", `Units (${ops.units.length})`)}
      </div>
      {tab === "incidents" ? (
        <Incidents ops={ops} game={game} />
      ) : (
        <Units ops={ops} game={game} />
      )}
    </div>
  );
}

function Incidents({ ops, game }) {
  if (!ops.incidents.length)
    return <div className="text-[12px] text-slate-400">No open incidents.</div>;
  return (
    <ul className="space-y-1">
      {ops.incidents.map((i) => {
        const k = KIND[i.kind] ?? { icon: "❗", label: i.kind };
        return (
          <li key={i.key}>
            <button
              onClick={() => {
                game.lookAt(i.x, i.z);
                game.select(i.bid);
              }}
              className="w-full rounded-md bg-slate-800/60 px-2 py-1.5 text-left hover:bg-slate-700/70"
            >
              <div className="flex items-baseline justify-between gap-2 text-[12px]">
                <span className="truncate text-slate-100">
                  {k.icon} {k.label} · {i.name}
                </span>
                <span className="font-mono whitespace-nowrap text-slate-300">
                  {fmtPeople(i.people)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span
                  className={i.reached ? "text-emerald-300" : "text-orange-300"}
                >
                  {i.reached
                    ? `help there · open ${dur(i.waiting)}`
                    : `waiting ${dur(i.waiting)}`}
                </span>
                <span className="whitespace-nowrap text-slate-400">
                  {Object.entries(i.need)
                    .filter(([, n]) => n > 0)
                    .map(
                      ([t, n]) =>
                        `${UNIT_ICON[t] ?? ""} ${i.have[t] ?? 0}/${n}`,
                    )
                    .join("  ")}
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Units({ ops, game }) {
  const order = {
    enroute: 0,
    onscene: 1,
    loading: 2,
    transport: 3,
    handover: 4,
    return: 5,
    idle: 6,
    outside: 7,
    lost: 8,
  };
  const list = [...ops.units].sort(
    (a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9) || a.id - b.id,
  );
  return (
    <ul className="space-y-1">
      {list.map((u) => (
        <li key={u.id}>
          <button
            onClick={() => game.lookAt(u.x, u.z)}
            disabled={u.x == null}
            className="w-full rounded-md bg-slate-800/60 px-2 py-1.5 text-left hover:bg-slate-700/70 disabled:opacity-60"
          >
            <div className="flex items-baseline justify-between gap-2 text-[12px]">
              <span className="truncate text-slate-100">
                {UNIT_ICON[u.type]} {UNIT_LABEL[u.type] ?? u.type} {u.id + 1}
              </span>
              <span
                className={`whitespace-nowrap ${u.state === "lost" ? "text-red-300" : u.state === "idle" ? "text-slate-400" : "text-sky-300"}`}
              >
                {STATE[u.state] ?? u.state}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate">
                {u.aid ? "Help from outside" : u.home}
                {u.target && u.state !== "idle" && u.state !== "return"
                  ? ` → ${u.target}`
                  : ""}
              </span>
              {u.eta != null && (
                <span className="whitespace-nowrap">in {dur(u.eta)}</span>
              )}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
