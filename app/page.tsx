"use client";

import { useEffect, useMemo, useState } from "react";
import Header from "./components/Header";
import Transport from "./components/Transport";
import StemPanel from "./components/StemPanel";
import KeyPanel from "./components/KeyPanel";
import TempoPanel from "./components/TempoPanel";
import HarmonyPanel from "./components/HarmonyPanel";
import SpectrumPanel from "./components/SpectrumPanel";
import FlowPanel from "./components/FlowPanel";
import { loadChords, loadChromaSync, type Chords, type ChromaSync } from "./lib/chords";
import { buildVocalFlow, loadFlowprintRaw, tempoInfo, type FlowprintRaw } from "./lib/flowprint";
import { loadKeyReport, type KeyReport } from "./lib/keyReport";
import { player } from "./lib/player";
import { loadStems, type Stems } from "./lib/stems";
import { loadTracks, type TrackEntry } from "./lib/tracks";

interface TrackData {
  stems: Stems | null;
  flowprint: FlowprintRaw | null;
  key: KeyReport | null;
  chords: Chords | null;
  chroma: ChromaSync | null;
}

const EMPTY: TrackData = { stems: null, flowprint: null, key: null, chords: null, chroma: null };

export default function Home() {
  const [tracks, setTracks] = useState<TrackEntry[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [data, setData] = useState<TrackData>(EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadTracks().then((t) => {
      setTracks(t);
      if (t.length) setCurrentId(t[0].id);
    });
  }, []);

  const current = useMemo(() => tracks.find((t) => t.id === currentId) ?? null, [tracks, currentId]);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    setLoading(true);
    player.load({ id: current.id, src: current.audio, title: current.title });
    Promise.all([
      loadStems(current.analysis),
      loadFlowprintRaw(current.analysis),
      loadKeyReport(current.analysis),
      loadChords(current.analysis),
      loadChromaSync(current.analysis),
    ]).then(([stems, flowprint, key, chords, chroma]) => {
      if (cancelled) return;
      setData({ stems, flowprint, key, chords, chroma });
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [current]);

  const tempo = useMemo(() => (data.flowprint ? tempoInfo(data.flowprint) : null), [data.flowprint]);
  const flow = useMemo(() => {
    if (!data.flowprint) return null;
    const vocal = data.stems?.stems["vocals"]?.energy;
    return buildVocalFlow(data.flowprint, vocal);
  }, [data.flowprint, data.stems]);

  return (
    <div className="shell">
      <Header tracks={tracks} currentId={currentId} onSelect={setCurrentId} />
      <main className="grid" aria-busy={loading}>
        <StemPanel stems={data.stems} />
        <KeyPanel report={data.key} chords={data.chords} />
        <TempoPanel info={tempo} />
        <HarmonyPanel chords={data.chords} chroma={data.chroma} />
        <SpectrumPanel ready={!!current} />
        <FlowPanel flow={flow} />
      </main>
      <Transport title={current?.title ?? null} />
    </div>
  );
}
